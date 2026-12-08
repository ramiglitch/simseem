import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SOURCES_PATH = path.join(ROOT, "data", "algeria-geo", "sources.json");
const DATASET_PATH = path.join(ROOT, "data", "algeria-geo", "algeria-geo.dataset.json");
const REPORT_PATH = path.join(ROOT, "reports", "algeria-geo-validation-report.json");

function normalizeName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function validateDataset() {
  const sources = JSON.parse(fs.readFileSync(SOURCES_PATH, "utf8"));
  const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, "utf8"));

  const sourceIds = new Set(sources.map((s) => s.source_id));
  const errors = [];
  const warnings = [];
  const conflicts = [];

  // 1. Validate 69 distinct Wilayas
  const wilayaCodes = new Set();
  const wilayaNames = new Set();
  for (const w of dataset.wilayas) {
    if (!/^\d{2}$/.test(w.code)) errors.push(`Invalid wilaya code format: ${w.code}`);
    if (wilayaCodes.has(w.code)) errors.push(`Duplicate wilaya code: ${w.code}`);
    wilayaCodes.add(w.code);

    const norm = normalizeName(w.name_fr);
    if (wilayaNames.has(norm)) errors.push(`Duplicate normalized wilaya name: ${w.name_fr}`);
    wilayaNames.add(norm);

    if (!sourceIds.has(w.source_id)) errors.push(`Unknown source_id on wilaya ${w.code}: ${w.source_id}`);
  }
  if (wilayaCodes.size !== 69) {
    errors.push(`Expected exactly 69 distinct wilayas, found ${wilayaCodes.size}`);
  }

  // 2. Validate Communes
  const communeIds = new Set();
  const communeKeySet = new Set();
  for (const c of dataset.communes) {
    if (!wilayaCodes.has(c.wilaya_code)) {
      errors.push(`Commune ${c.id} references unknown wilaya ${c.wilaya_code}`);
    }
    if (communeIds.has(c.id)) errors.push(`Duplicate commune id: ${c.id}`);
    communeIds.add(c.id);

    const dedupKey = `${c.wilaya_code}::${normalizeName(c.name_fr)}`;
    if (communeKeySet.has(dedupKey)) {
      conflicts.push(`Potential duplicate commune spelling in wilaya ${c.wilaya_code}: ${c.name_fr}`);
    }
    communeKeySet.add(dedupKey);

    if (!sourceIds.has(c.source_id)) errors.push(`Unknown source_id on commune ${c.id}: ${c.source_id}`);
  }

  // 3. Validate Localities
  const localityIds = new Set();
  for (const l of dataset.localities) {
    if (!communeIds.has(l.commune_id)) {
      errors.push(`Locality ${l.id} references unknown commune ${l.commune_id}`);
    }
    if (localityIds.has(l.id)) errors.push(`Duplicate locality id: ${l.id}`);
    localityIds.add(l.id);
  }

  // 4. Validate Postal Codes (strings, 5 digits, leading zeros preserved, provenance)
  const validStatuses = new Set(["verified_official", "verified_secondary", "needs_review", "unknown"]);
  let verifiedPostalCount = 0;
  let unverifiedPostalCount = 0;
  for (const p of dataset.postal_codes) {
    if (typeof p.code !== "string" || !/^\d{5}$/.test(p.code)) {
      errors.push(`Malformed postal code (must be 5-digit string): ${JSON.stringify(p.code)}`);
    }
    if (!wilayaCodes.has(p.wilaya_code)) {
      errors.push(`Postal code ${p.code} references unknown wilaya ${p.wilaya_code}`);
    }
    if (p.commune_id && !communeIds.has(p.commune_id)) {
      errors.push(`Postal code ${p.code} references unknown commune ${p.commune_id}`);
    }
    if (p.locality_id && !localityIds.has(p.locality_id)) {
      errors.push(`Postal code ${p.code} references unknown locality ${p.locality_id}`);
    }
    if (!validStatuses.has(p.verification_status)) {
      errors.push(`Invalid verification_status on postal code ${p.code}: ${p.verification_status}`);
    }
    if (!sourceIds.has(p.source_id)) {
      errors.push(`Unknown source_id on postal code ${p.code}: ${p.source_id}`);
    }
    if (p.verification_status === "verified_official" || p.verification_status === "verified_secondary") {
      verifiedPostalCount += 1;
    } else {
      unverifiedPostalCount += 1;
    }
  }

  const wilayasWithCommunes = new Set(dataset.communes.map((c) => c.wilaya_code));
  const missingCommuneCoverageWilayas = dataset.wilayas
    .filter((w) => !wilayasWithCommunes.has(w.code))
    .map((w) => `${w.code} - ${w.name_fr}`);

  if (missingCommuneCoverageWilayas.length > 0) {
    warnings.push(
      `${missingCommuneCoverageWilayas.length} wilayas do not yet have imported commune rows and will use the customer-provided fallback policy until official commune datasets are imported.`
    );
  }

  const report = {
    validated_at: new Date().toISOString(),
    status: errors.length === 0 ? "PASS" : "FAIL",
    summary: {
      wilayas_discovered: dataset.wilayas.length,
      wilayas_verified: dataset.wilayas.filter((w) => w.verification_status === "verified_official").length,
      communes_discovered: dataset.communes.length,
      communes_verified: dataset.communes.filter((c) => c.verification_status === "verified_official" || c.verification_status === "verified_secondary").length,
      national_communes_total_law_26_06: 1541,
      localities_discovered: dataset.localities.length,
      postal_codes_discovered: dataset.postal_codes.length,
      postal_codes_verified: verifiedPostalCount,
      postal_codes_unverified_or_review: unverifiedPostalCount,
      conflicting_records: conflicts.length,
      wilayas_missing_commune_coverage: missingCommuneCoverageWilayas.length,
    },
    errors,
    conflicts,
    warnings,
    sources: sources.map((s) => ({ id: s.source_id, name: s.source_name, type: s.source_type, url: s.source_url })),
  };

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report.summary, null, 2));
  if (errors.length > 0) {
    console.error("Validation errors:", errors);
    process.exit(1);
  }
}

validateDataset();

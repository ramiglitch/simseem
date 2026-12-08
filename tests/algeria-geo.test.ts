import test from "node:test";
import assert from "node:assert/strict";
import {
  WILAYAS_69,
  VERIFIED_COMMUNES,
  POSTAL_CODES,
  findWilayaByCodeOrName,
  getCommunesForWilaya,
  getVerifiedPostalCodesForCommune,
  isEligibleForAutoAssign,
  normalizeGeoText,
  validateCheckoutGeoSelection,
} from "../src/lib/algeria-geo.ts";

test("administrative: contains exactly 69 distinct verified Wilayas (01-69)", () => {
  assert.equal(WILAYAS_69.length, 69);
  const codes = new Set(WILAYAS_69.map((w) => w.code));
  const names = new Set(WILAYAS_69.map((w) => normalizeGeoText(w.name_fr)));
  assert.equal(codes.size, 69);
  assert.equal(names.size, 69);
  assert.equal(codes.has("01"), true);
  assert.equal(codes.has("58"), true);
  assert.equal(codes.has("59"), true);
  assert.equal(codes.has("69"), true);
});

test("administrative: Arabic and French aliases resolve to the exact same Wilaya", () => {
  const byCode = findWilayaByCodeOrName("15");
  const byFr = findWilayaByCodeOrName("Tizi Ouzou");
  const byAr = findWilayaByCodeOrName("تيزي وزو");
  assert.equal(byCode?.code, "15");
  assert.equal(byFr?.code, "15");
  assert.equal(byAr?.code, "15");
});

test("administrative: every commune references a valid Wilaya without duplicates", () => {
  const wilayaCodes = new Set(WILAYAS_69.map((w) => w.code));
  const seen = new Set<string>();
  for (const c of VERIFIED_COMMUNES) {
    assert.equal(wilayaCodes.has(c.wilaya_code), true);
    const key = `${c.wilaya_code}::${normalizeGeoText(c.name_fr)}`;
    assert.equal(seen.has(key), false, `Duplicate commune ${key}`);
    seen.add(key);
  }
});

test("postal: all codes are 5-digit strings preserving leading zeros", () => {
  for (const p of POSTAL_CODES) {
    assert.equal(typeof p.code, "string");
    assert.match(p.code, /^\d{5}$/);
    assert.ok(p.source_id.length > 0);
  }
  assert.equal(POSTAL_CODES.some((p) => p.code === "01000"), true);
  assert.equal(POSTAL_CODES.some((p) => p.code === "06000"), true);
  assert.equal(POSTAL_CODES.some((p) => p.code === "09000"), true);
});

test("postal: needs_review records (e.g. new Wilaya 59 Aflou) never auto-assign", () => {
  assert.equal(isEligibleForAutoAssign("needs_review"), false);
  assert.equal(isEligibleForAutoAssign("unknown"), false);
  assert.equal(getVerifiedPostalCodesForCommune("dz-59-aflou").length, 0);
  assert.equal(getVerifiedPostalCodesForCommune("dz-60-barika").length, 0);
});

test("postal: multi-code communes return multiple verified options rather than guessing one", () => {
  const algerCentre = getVerifiedPostalCodesForCommune("dz-16-alger-centre");
  assert.ok(algerCentre.length >= 2);
  const tizi = getVerifiedPostalCodesForCommune("dz-15-tizi-ouzou");
  assert.ok(tizi.length >= 2);
});

test("checkout validation: filters communes by wilaya and rejects cross-wilaya mismatches", () => {
  const tiziCommunes = getCommunesForWilaya("15");
  assert.ok(tiziCommunes.every((c) => c.wilaya_code === "15"));

  const invalidWilaya = validateCheckoutGeoSelection({ wilaya: "99", commune: "Test" });
  assert.equal(invalidWilaya.valid, false);

  // Hydra belongs to Alger (16), NOT Tizi Ouzou (15)
  const crossWilaya = validateCheckoutGeoSelection({ wilaya: "15", commune: "Hydra" });
  assert.equal(crossWilaya.valid, false);
});

test("checkout validation: rejects missing, malformed, or incompatible postal codes and preserves valid manual fallback", () => {
  const missingPostal = validateCheckoutGeoSelection({
    wilaya: "15",
    commune: "Tizi Ouzou",
    postalCode: "",
  });
  assert.equal(missingPostal.valid, false);

  const shortPostal = validateCheckoutGeoSelection({
    wilaya: "59",
    commune: "Aflou",
    postalCode: "0340",
    postalCodeSource: "customer_manual",
  });
  assert.equal(shortPostal.valid, false);

  const incompatibleForVerifiedCommune = validateCheckoutGeoSelection({
    wilaya: "06",
    commune: "Béjaïa",
    postalCode: "99999",
    postalCodeSource: "customer_manual",
  });
  assert.equal(incompatibleForVerifiedCommune.valid, false);

  const spoofed = validateCheckoutGeoSelection({
    wilaya: "15",
    commune: "Tizi Ouzou",
    postalCode: "99999",
    postalCodeSource: "verified_autofill",
  });
  assert.equal(spoofed.valid, false);

  const validVerified = validateCheckoutGeoSelection({
    wilaya: "06",
    commune: "Béjaïa",
    postalCode: "06000",
    postalCodeSource: "verified_autofill",
  });
  assert.equal(validVerified.valid, true);
  if (validVerified.valid) {
    assert.equal(validVerified.postalCode, "06000");
    assert.equal(validVerified.postalCodeSource, "verified_autofill");
  }

  const manualFallback = validateCheckoutGeoSelection({
    wilaya: "59",
    commune: "Aflou",
    postalCode: "03400",
    postalCodeSource: "customer_manual",
  });
  assert.equal(manualFallback.valid, true);
  if (manualFallback.valid) {
    assert.equal(manualFallback.postalCodeSource, "customer_manual");
  }
});

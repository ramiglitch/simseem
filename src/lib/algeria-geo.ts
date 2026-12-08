import datasetJson from "../../data/algeria-geo/algeria-geo.dataset.json" with { type: "json" };

export type VerificationStatus =
  | "verified_official"
  | "verified_secondary"
  | "needs_review"
  | "unknown";

export type PostalCodeSource =
  | "verified_autofill"
  | "verified_selected"
  | "customer_manual";

export type WilayaRecord = {
  code: string;
  name_fr: string;
  name_ar: string;
  parent_wilaya_code: string | null;
  verification_status: VerificationStatus;
  source_id: string;
};

export type CommuneRecord = {
  id: string;
  wilaya_code: string;
  name_fr: string;
  name_ar: string;
  verification_status: VerificationStatus;
  source_id: string;
};

export type LocalityRecord = {
  id: string;
  commune_id: string;
  name_fr: string;
  name_ar: string;
};

export type PostalCodeRecord = {
  code: string;
  wilaya_code: string;
  commune_id: string;
  locality_id: string;
  verification_status: VerificationStatus;
  source_id: string;
  verified_at: string | null;
  notes: string;
};

export const WILAYAS_69: readonly WilayaRecord[] = datasetJson.wilayas as WilayaRecord[];
export const VERIFIED_COMMUNES: readonly CommuneRecord[] = datasetJson.communes as CommuneRecord[];
export const VERIFIED_LOCALITIES: readonly LocalityRecord[] = datasetJson.localities as LocalityRecord[];
export const POSTAL_CODES: readonly PostalCodeRecord[] = datasetJson.postal_codes as PostalCodeRecord[];

export function normalizeGeoText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function isEligibleForAutoAssign(status: VerificationStatus): boolean {
  return status === "verified_official" || status === "verified_secondary";
}

export function findWilayaByCodeOrName(input: string): WilayaRecord | undefined {
  const trimmed = input.trim();
  if (/^\d{2}$/.test(trimmed)) {
    return WILAYAS_69.find((w) => w.code === trimmed);
  }
  const norm = normalizeGeoText(trimmed);
  return WILAYAS_69.find(
    (w) => normalizeGeoText(w.name_fr) === norm || w.name_ar.trim() === trimmed
  );
}

export function getCommunesForWilaya(wilayaCode: string): CommuneRecord[] {
  return VERIFIED_COMMUNES.filter((c) => c.wilaya_code === wilayaCode);
}

export function getLocalitiesForCommune(communeId: string): LocalityRecord[] {
  return VERIFIED_LOCALITIES.filter((l) => l.commune_id === communeId);
}

export function getVerifiedPostalCodesForCommune(communeId: string): PostalCodeRecord[] {
  return POSTAL_CODES.filter(
    (p) => p.commune_id === communeId && isEligibleForAutoAssign(p.verification_status)
  );
}

export function getVerifiedPostalCodesForLocality(localityId: string): PostalCodeRecord[] {
  return POSTAL_CODES.filter(
    (p) => p.locality_id === localityId && isEligibleForAutoAssign(p.verification_status)
  );
}

export type GeoValidationResult =
  | {
      valid: true;
      wilaya: WilayaRecord;
      communeRecord: CommuneRecord | null;
      localityRecord: LocalityRecord | null;
      postalCode: string | null;
      postalCodeSource: PostalCodeSource | null;
    }
  | { valid: false; error: string };

/**
 * Server-side authoritative validation of Algerian administrative and postal relationships.
 * Rejects unknown wilayas, cross-wilaya commune mismatches, and invalid verified postal mappings.
 * Applies explicit customer-provided fallback policy when official postal data is incomplete.
 */
export function validateCheckoutGeoSelection(params: {
  wilaya: string;
  commune: string;
  locality?: string | null;
  postalCode?: string | null;
  postalCodeSource?: PostalCodeSource | null;
}): GeoValidationResult {
  const wilaya = findWilayaByCodeOrName(params.wilaya);
  if (!wilaya) {
    return { valid: false, error: `Wilaya inconnue : « ${params.wilaya} ». Sélectionnez l'une des 69 wilayas.` };
  }

  const communeNorm = normalizeGeoText(params.commune);
  const matchingCommuneAnyWilaya = VERIFIED_COMMUNES.find(
    (c) => normalizeGeoText(c.name_fr) === communeNorm || c.name_ar.trim() === params.commune.trim()
  );
  const communeInWilaya = VERIFIED_COMMUNES.find(
    (c) =>
      c.wilaya_code === wilaya.code &&
      (normalizeGeoText(c.name_fr) === communeNorm || c.name_ar.trim() === params.commune.trim())
  );

  // If the commune is known in our dataset but belongs to a DIFFERENT wilaya, reject cross-wilaya mismatch!
  if (matchingCommuneAnyWilaya && !communeInWilaya) {
    return {
      valid: false,
      error: `La commune « ${params.commune} » n'appartient pas à la wilaya ${wilaya.code} - ${wilaya.name_fr}.`,
    };
  }

  const communeRecord = communeInWilaya ?? null;
  let localityRecord: LocalityRecord | null = null;

  if (params.locality && params.locality.trim() && communeRecord) {
    const locNorm = normalizeGeoText(params.locality);
    const locs = getLocalitiesForCommune(communeRecord.id);
    if (locs.length > 0) {
      const matchedLoc = locs.find(
        (l) => l.id === params.locality || normalizeGeoText(l.name_fr) === locNorm || l.name_ar.trim() === params.locality?.trim()
      );
      if (!matchedLoc) {
        return {
          valid: false,
          error: `La localité « ${params.locality} » n'appartient pas à la commune ${communeRecord.name_fr}.`,
        };
      }
      localityRecord = matchedLoc;
    }
  }

  const rawPostal = params.postalCode?.trim() || "";
  if (!rawPostal) {
    return { valid: false, error: "Le code postal est obligatoire." };
  }
  if (!/^\d{5}$/.test(rawPostal)) {
    return { valid: false, error: "Le code postal algérien doit contenir exactement 5 chiffres (ex: 06000, 16000)." };
  }

  const verifiedOptions = localityRecord
    ? getVerifiedPostalCodesForLocality(localityRecord.id)
    : communeRecord
      ? getVerifiedPostalCodesForCommune(communeRecord.id)
      : [];

  // When verified postal codes exist for this commune/locality, reject incompatible codes
  if (verifiedOptions.length > 0 && !verifiedOptions.some((p) => p.code === rawPostal)) {
    return {
      valid: false,
      error: `Le code postal ${rawPostal} ne correspond pas aux codes vérifiés pour cette commune.`,
    };
  }

  if (params.postalCodeSource === "verified_autofill" || params.postalCodeSource === "verified_selected") {
    if (!verifiedOptions.some((p) => p.code === rawPostal)) {
      return {
        valid: false,
        error: "Le code postal sélectionné ne correspond pas à un code vérifié pour cette commune/localité.",
      };
    }
    return {
      valid: true,
      wilaya,
      communeRecord,
      localityRecord,
      postalCode: rawPostal,
      postalCodeSource: params.postalCodeSource,
    };
  }

  // Fallback policy: customer-provided manual entry is allowed when no verified mapping exists,
  // and is explicitly recorded as 'customer_manual' (never promoted to verified).
  return {
    valid: true,
    wilaya,
    communeRecord,
    localityRecord,
    postalCode: rawPostal,
    postalCodeSource: "customer_manual",
  };
}

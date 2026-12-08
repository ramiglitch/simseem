import { createHmac, timingSafeEqual } from "node:crypto";

export type PaymentProviderKey = "cash_on_delivery";

export type PaymentProviderStatus = {
  key: PaymentProviderKey;
  label: string;
  enabled: boolean;
  configured: boolean;
  mode: "live" | "unconfigured";
  notes: string;
};

export function getPaymentProvidersStatus(): PaymentProviderStatus[] {
  return [
    {
      key: "cash_on_delivery",
      label: "Paiement à la livraison (COD)",
      enabled: true,
      configured: true,
      mode: "live",
      notes: "Actif par défaut pour toutes les commandes en Algérie.",
    },
  ];
}

export function verifyWebhookHmacSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

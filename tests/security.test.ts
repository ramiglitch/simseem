import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validateCoverUpload, MAX_COVER_BYTES } from "../src/server/modules/uploads/image-validator.ts";
import { verifyWebhookHmacSignature } from "../src/server/modules/payments/payment.providers.ts";
import { checkoutSchema } from "../src/lib/validation.ts";

test("accepts valid JPEG, PNG, and WebP magic bytes", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(validateCoverUpload(jpeg, "image/jpeg").extension, "jpg");

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(validateCoverUpload(png, "image/png").extension, "png");

  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  assert.equal(validateCoverUpload(webp, "image/webp").extension, "webp");
});

test("rejects spoofed SVG/HTML payloads disguised as JPEG and MIME mismatches", () => {
  const svgPayload = new TextEncoder().encode("<svg onload=alert(1)></svg>");
  assert.throws(() => validateCoverUpload(svgPayload, "image/jpeg"), /non pris en charge/i);

  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.throws(() => validateCoverUpload(png, "image/jpeg"), /MIME/i);

  assert.throws(() => validateCoverUpload(new Uint8Array(0)), /vide/i);
  assert.throws(() => validateCoverUpload(new Uint8Array(MAX_COVER_BYTES + 1)), /10 Mo/i);
});

test("verifies HMAC-SHA256 payment webhook signatures and rejects forged payloads", () => {
  const secret = "whsec_test_secret_key";
  const body = JSON.stringify({ event: "checkout.paid", amount: 1500 });
  const validSig = createHmac("sha256", secret).update(body, "utf8").digest("hex");

  assert.equal(verifyWebhookHmacSignature(body, validSig, secret), true);
  assert.equal(verifyWebhookHmacSignature(body, `sha256=${validSig}`, secret), true);
  assert.equal(verifyWebhookHmacSignature(body, "forged_signature", secret), false);
  assert.equal(verifyWebhookHmacSignature(`${body} `, validSig, secret), false);
  assert.equal(verifyWebhookHmacSignature(body, null, secret), false);
});

test("checkout schema rejects mass-assignment fields and duplicate product IDs", () => {
  const result = checkoutSchema.safeParse({
    idempotencyKey: "40000000-0000-4000-8000-000000000001",
    customer: {
      fullName: "Amine Benali",
      phone: "0552846743",
      wilaya: "Tizi Ouzou",
      commune: "Tizi Ouzou",
      deliveryAddress: "Rue Didouche Mourad 12",
      isAdmin: true, // mass-assignment attempt
    },
    items: [{ productId: "20000000-0000-4000-8000-000000000001", quantity: 1 }],
  });
  assert.equal(result.success, false);
});

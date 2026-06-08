import { createPublicKey, verify as verifySignature } from "node:crypto";

const TELNYX_WEBHOOK_MAX_AGE_SECONDS = 300;
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function normalizeHeader(headers: Record<string, string | string[] | undefined>, name: string) {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function parseTelnyxPublicKey(input: string) {
  const trimmed = input.trim();

  if (trimmed.startsWith("-----BEGIN PUBLIC KEY-----")) {
    return createPublicKey(trimmed);
  }

  const rawKey =
    /^[A-Fa-f0-9]{64}$/.test(trimmed)
      ? Buffer.from(trimmed, "hex")
      : Buffer.from(trimmed, "base64");

  if (rawKey.length !== 32) {
    throw new Error("invalid_telnyx_public_key_format");
  }

  return createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, rawKey]),
    format: "der",
    type: "spki"
  });
}

export function verifyTelnyxWebhookSignature(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  env: Record<string, string | undefined> = process.env
) {
  const publicKeyValue = env.TELNYX_PUBLIC_KEY?.trim();
  if (!publicKeyValue) {
    throw new Error("telnyx_public_key_missing");
  }

  const signature = normalizeHeader(headers, "telnyx-signature-ed25519");
  const timestamp = normalizeHeader(headers, "telnyx-timestamp");

  if (!signature || !timestamp) {
    throw new Error("telnyx_signature_headers_missing");
  }

  const timestampSeconds = Number(timestamp);
  if (!Number.isFinite(timestampSeconds)) {
    throw new Error("telnyx_timestamp_invalid");
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds);
  if (ageSeconds > TELNYX_WEBHOOK_MAX_AGE_SECONDS) {
    throw new Error("telnyx_timestamp_expired");
  }

  const keyObject = parseTelnyxPublicKey(publicKeyValue);
  const verified = verifySignature(
    null,
    Buffer.from(`${timestamp}|${rawBody}`, "utf8"),
    keyObject,
    Buffer.from(signature, "base64")
  );

  if (!verified) {
    throw new Error("telnyx_signature_invalid");
  }

  return {
    verified: true as const,
    timestamp
  };
}

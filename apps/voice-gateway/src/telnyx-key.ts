export function hasTelnyxApiKey(value: string | undefined) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isTelnyxV2ApiKey(value: string | undefined) {
  return hasTelnyxApiKey(value) && value!.trim().startsWith("KEY_");
}

export function getTelnyxApiKeyMessage(value: string | undefined) {
  if (!hasTelnyxApiKey(value)) {
    return {
      level: "missing" as const,
      message: "TELNYX_API_KEY is missing."
    };
  }

  if (!isTelnyxV2ApiKey(value)) {
    return {
      level: "invalid_format" as const,
      message: "TELNYX_API_KEY is not a Telnyx V2 key. Expected a value starting with KEY_."
    };
  }

  return {
    level: "valid" as const,
    message: "TELNYX_API_KEY is configured."
  };
}

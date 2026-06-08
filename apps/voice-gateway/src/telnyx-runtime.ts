import { getLiveTelnyxRuntimeConfig } from "./config.js";
import { getTelnyxApiKeyMessage } from "./telnyx-key.js";

type FetchLike = typeof fetch;

export type TelnyxRuntimeValidationResult = {
  provider: "telnyx";
  status:
    | "ready"
    | "missing_api_key"
    | "invalid_key_format"
    | "missing_runtime_fields"
    | "invalid_credentials"
    | "resource_missing"
    | "provider_error";
  message: string;
  checkedAt: string;
  matchedConnection: boolean;
  matchedOutboundVoiceProfile: boolean;
  matchedCallerNumber: boolean;
  callerNumberSource: "phone_numbers" | "verified_numbers" | null;
  resourceCounts: {
    phoneNumbers: number;
    verifiedNumbers: number;
  };
};

type TelnyxListResponse<T> = {
  data?: T[];
  meta?: {
    total_results?: number;
  };
};

type TelnyxNumberRecord = {
  phone_number?: string;
};

function buildTelnyxHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "content-type": "application/json"
  };
}

async function fetchJson(
  path: string,
  apiKey: string,
  fetchImpl: FetchLike
) {
  let response: Response;
  try {
    response = await fetchImpl(`https://api.telnyx.com${path}`, {
      method: "GET",
      headers: buildTelnyxHeaders(apiKey),
      signal: AbortSignal.timeout(8_000)
    });
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: {
        error: error instanceof Error ? error.message : "network_error"
      }
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  return {
    ok: response.ok,
    status: response.status,
    body
  };
}

function getCount<T extends { meta?: { total_results?: number }; data?: unknown[] }>(payload: T) {
  return payload.meta?.total_results ?? payload.data?.length ?? 0;
}

export async function validateTelnyxRuntime(
  input: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = fetch,
  providerConfigs: unknown[] = []
): Promise<TelnyxRuntimeValidationResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = input.TELNYX_API_KEY?.trim();
  const telnyxRuntime = getLiveTelnyxRuntimeConfig(input, providerConfigs);
  const telnyxApiKey = getTelnyxApiKeyMessage(apiKey);

  if (telnyxApiKey.level === "missing") {
    return {
      provider: "telnyx",
      status: "missing_api_key",
      message: telnyxApiKey.message,
      checkedAt,
      matchedConnection: false,
      matchedOutboundVoiceProfile: false,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  if (telnyxApiKey.level === "invalid_format") {
    return {
      provider: "telnyx",
      status: "invalid_key_format",
      message: telnyxApiKey.message,
      checkedAt,
      matchedConnection: false,
      matchedOutboundVoiceProfile: false,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const resolvedApiKey = apiKey as string;

  if (!telnyxRuntime.liveRuntimeReady || !telnyxRuntime.providerConfig) {
    const authProbe = await fetchJson("/v2/credential_connections?page[size]=1", resolvedApiKey, fetchImpl);

    if (authProbe.status === 401 || authProbe.status === 403) {
      return {
        provider: "telnyx",
        status: "invalid_credentials",
        message: "Telnyx rejected the configured API key.",
        checkedAt,
        matchedConnection: false,
        matchedOutboundVoiceProfile: false,
        matchedCallerNumber: false,
        callerNumberSource: null,
        resourceCounts: {
          phoneNumbers: 0,
          verifiedNumbers: 0
        }
      };
    }

    if (!authProbe.ok) {
      return {
        provider: "telnyx",
        status: "provider_error",
        message: "Telnyx runtime validation failed while probing carrier credentials.",
        checkedAt,
        matchedConnection: false,
        matchedOutboundVoiceProfile: false,
        matchedCallerNumber: false,
        callerNumberSource: null,
        resourceCounts: {
          phoneNumbers: 0,
          verifiedNumbers: 0
        }
      };
    }

    return {
      provider: "telnyx",
      status: "missing_runtime_fields",
      message: `Missing runtime fields: ${telnyxRuntime.missingRuntimeFields.join(", ")}`,
      checkedAt,
      matchedConnection: false,
      matchedOutboundVoiceProfile: false,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const { connectionId, outboundVoiceProfileId, defaultFromNumber } = telnyxRuntime.providerConfig;

  const [connection, profile, phoneNumbers, verifiedNumbers] = await Promise.all([
    fetchJson(`/v2/credential_connections/${connectionId}`, resolvedApiKey, fetchImpl),
    fetchJson(`/v2/outbound_voice_profiles/${outboundVoiceProfileId}`, resolvedApiKey, fetchImpl),
    fetchJson("/v2/phone_numbers?page[size]=100", resolvedApiKey, fetchImpl),
    fetchJson("/v2/verified_numbers?page[size]=100", resolvedApiKey, fetchImpl)
  ]);

  const responses = [connection, profile, phoneNumbers, verifiedNumbers];
  if (responses.some((item) => item.status === 401 || item.status === 403)) {
    return {
      provider: "telnyx",
      status: "invalid_credentials",
      message: "Telnyx rejected the configured API key.",
      checkedAt,
      matchedConnection: false,
      matchedOutboundVoiceProfile: false,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  if (!connection.ok || !profile.ok || !phoneNumbers.ok || !verifiedNumbers.ok) {
    const missingResource =
      connection.status === 404
        ? `credential connection ${connectionId}`
        : profile.status === 404
          ? `outbound voice profile ${outboundVoiceProfileId}`
          : null;

    return {
      provider: "telnyx",
      status: missingResource ? "resource_missing" : "provider_error",
      message: missingResource
        ? `Telnyx resource missing: ${missingResource}.`
        : "Telnyx runtime validation failed while reading carrier resources.",
      checkedAt,
      matchedConnection: connection.ok,
      matchedOutboundVoiceProfile: profile.ok,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const phoneNumberPayload = phoneNumbers.body as TelnyxListResponse<TelnyxNumberRecord>;
  const verifiedNumberPayload = verifiedNumbers.body as TelnyxListResponse<TelnyxNumberRecord>;
  const phoneNumberMatch = phoneNumberPayload.data?.some((item) => item.phone_number === defaultFromNumber) ?? false;
  const verifiedNumberMatch =
    verifiedNumberPayload.data?.some((item) => item.phone_number === defaultFromNumber) ?? false;

  const matchedCallerNumber = phoneNumberMatch || verifiedNumberMatch;
  const callerNumberSource = phoneNumberMatch
    ? "phone_numbers"
    : verifiedNumberMatch
      ? "verified_numbers"
      : null;

  if (!matchedCallerNumber) {
    return {
      provider: "telnyx",
      status: "resource_missing",
      message: `Caller number ${defaultFromNumber} is not present in Telnyx phone numbers or verified numbers.`,
      checkedAt,
      matchedConnection: true,
      matchedOutboundVoiceProfile: true,
      matchedCallerNumber: false,
      callerNumberSource: null,
      resourceCounts: {
        phoneNumbers: getCount(phoneNumberPayload),
        verifiedNumbers: getCount(verifiedNumberPayload)
      }
    };
  }

  return {
    provider: "telnyx",
    status: "ready",
    message: "Telnyx runtime resources are valid for live outbound setup.",
    checkedAt,
    matchedConnection: true,
    matchedOutboundVoiceProfile: true,
    matchedCallerNumber: true,
    callerNumberSource,
    resourceCounts: {
      phoneNumbers: getCount(phoneNumberPayload),
      verifiedNumbers: getCount(verifiedNumberPayload)
    }
  };
}

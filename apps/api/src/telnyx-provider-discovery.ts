import { providerConfigSchema, type ProviderConfig } from "../../../packages/domain/src/index.js";
import { getTelnyxApiKeyMessage } from "../../voice-gateway/src/telnyx-key.js";

type FetchLike = typeof fetch;

type TelnyxDiscoveryStatus =
  | "ready"
  | "missing_api_key"
  | "invalid_key_format"
  | "invalid_credentials"
  | "missing_resources"
  | "ambiguous_resources"
  | "provider_error";

type TelnyxConnection = {
  id: string;
  connection_name?: string;
  outbound?: {
    outbound_voice_profile_id?: string;
  };
};

type TelnyxOutboundVoiceProfile = {
  id: string;
  name?: string;
  concurrent_call_limit?: number | null;
  daily_spend_limit?: string;
};

type TelnyxNumberRecord = {
  phone_number?: string;
};

type TelnyxListResponse<T> = {
  data?: T[];
};

type PickResult<T> =
  | {
      item: T;
    }
  | {
      error: string;
    };

export type TelnyxProviderDiscoveryResult = {
  status: TelnyxDiscoveryStatus;
  message: string;
  checkedAt: string;
  providerConfig?: ProviderConfig;
  resourceCounts: {
    credentialConnections: number;
    outboundVoiceProfiles: number;
    phoneNumbers: number;
    verifiedNumbers: number;
  };
};

export type TelnyxProviderBootstrapResult = TelnyxProviderDiscoveryResult & {
  createdResources?: {
    credentialConnectionId?: string;
    outboundVoiceProfileId?: string;
  };
};

function buildTelnyxHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "content-type": "application/json"
  };
}

async function fetchJson(path: string, apiKey: string, fetchImpl: FetchLike) {
  const response = await fetchImpl(`https://api.telnyx.com${path}`, {
    method: "GET",
    headers: buildTelnyxHeaders(apiKey)
  });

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

async function postJson(path: string, apiKey: string, body: unknown, fetchImpl: FetchLike) {
  const response = await fetchImpl(`https://api.telnyx.com${path}`, {
    method: "POST",
    headers: buildTelnyxHeaders(apiKey),
    body: JSON.stringify(body)
  });

  let responseBody: unknown = null;
  try {
    responseBody = await response.json();
  } catch {
    responseBody = null;
  }

  return {
    ok: response.ok,
    status: response.status,
    body: responseBody
  };
}

function pickExplicitOrSole<T extends { id: string }>(
  items: T[],
  explicitId: string | undefined,
  resourceLabel: string
): PickResult<T> {
  if (explicitId) {
    const match = items.find((item) => item.id === explicitId);
    if (match) {
      return { item: match };
    }

    return {
      error: `Configured ${resourceLabel} ${explicitId} was not found in the Telnyx account.`
    };
  }

  if (items.length === 0) {
    return {
      error: `No ${resourceLabel}s exist in the Telnyx account yet.`
    };
  }

  if (items.length > 1) {
    return {
      error: `Multiple ${resourceLabel}s found. Set the explicit ${resourceLabel} id before discovery.`
    };
  }

  return {
    item: items[0]
  };
}

function pickCallerNumber(
  phoneNumbers: TelnyxNumberRecord[],
  verifiedNumbers: TelnyxNumberRecord[],
  explicitNumber: string | undefined
): PickResult<string> {
  const candidates = [...phoneNumbers, ...verifiedNumbers]
    .map((item) => item.phone_number?.trim())
    .filter((item): item is string => Boolean(item));
  const uniqueCandidates = [...new Set(candidates)];

  if (explicitNumber) {
    if (uniqueCandidates.includes(explicitNumber)) {
      return { item: explicitNumber };
    }

    return {
      error: `Configured caller number ${explicitNumber} was not found in Telnyx phone numbers or verified numbers.`
    };
  }

  if (uniqueCandidates.length === 0) {
    return {
      error: "No Telnyx caller number is available in phone numbers or verified numbers."
    };
  }

  if (uniqueCandidates.length > 1) {
    return {
      error: "Multiple caller numbers found. Set TELNYX_DEFAULT_CALLER_NUMBER or save a provider first."
    };
  }

  return {
    item: uniqueCandidates[0]
  };
}

export async function discoverTelnyxProviderConfig(
  input: Record<string, string | undefined>,
  existingProviderConfig: ProviderConfig | undefined,
  fetchImpl: FetchLike = fetch
): Promise<TelnyxProviderDiscoveryResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = input.TELNYX_API_KEY?.trim();
  const telnyxApiKey = getTelnyxApiKeyMessage(apiKey);

  if (telnyxApiKey.level === "missing" || telnyxApiKey.level === "invalid_format") {
    return {
      status: telnyxApiKey.level === "missing" ? "missing_api_key" : "invalid_key_format",
      message: telnyxApiKey.message,
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const resolvedApiKey = apiKey as string;

  const [connectionsResponse, profilesResponse, phoneNumbersResponse, verifiedNumbersResponse] =
    await Promise.all([
      fetchJson("/v2/credential_connections?page[size]=100", resolvedApiKey, fetchImpl),
      fetchJson("/v2/outbound_voice_profiles?page[size]=100", resolvedApiKey, fetchImpl),
      fetchJson("/v2/phone_numbers?page[size]=100", resolvedApiKey, fetchImpl),
      fetchJson("/v2/verified_numbers?page[size]=100", resolvedApiKey, fetchImpl)
    ]);

  const responses = [
    connectionsResponse,
    profilesResponse,
    phoneNumbersResponse,
    verifiedNumbersResponse
  ];

  if (responses.some((item) => item.status === 401 || item.status === 403)) {
    return {
      status: "invalid_credentials",
      message: "Telnyx rejected the configured API key.",
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  if (responses.some((item) => !item.ok)) {
    return {
      status: "provider_error",
      message: "Telnyx discovery failed while reading account resources.",
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const connections = ((connectionsResponse.body as TelnyxListResponse<TelnyxConnection>).data ??
    []) as TelnyxConnection[];
  const profiles = ((profilesResponse.body as TelnyxListResponse<TelnyxOutboundVoiceProfile>).data ??
    []) as TelnyxOutboundVoiceProfile[];
  const phoneNumbers = ((phoneNumbersResponse.body as TelnyxListResponse<TelnyxNumberRecord>).data ??
    []) as TelnyxNumberRecord[];
  const verifiedNumbers =
    ((verifiedNumbersResponse.body as TelnyxListResponse<TelnyxNumberRecord>).data ?? []) as TelnyxNumberRecord[];

  const resourceCounts = {
    credentialConnections: connections.length,
    outboundVoiceProfiles: profiles.length,
    phoneNumbers: phoneNumbers.length,
    verifiedNumbers: verifiedNumbers.length
  };

  const existingTelnyxProviderConfig =
    existingProviderConfig?.provider === "telnyx" ? existingProviderConfig : undefined;

  const explicitConnectionId = input.TELNYX_CONNECTION_ID ?? existingTelnyxProviderConfig?.connectionId;
  const connectionPick = pickExplicitOrSole(connections, explicitConnectionId, "credential connection");
  if ("error" in connectionPick) {
    const errorMessage = connectionPick.error;
    return {
      status: connections.length > 1 ? "ambiguous_resources" : "missing_resources",
      message: errorMessage,
      checkedAt,
      resourceCounts
    };
  }

  const connection = connectionPick.item;

  const explicitProfileId =
    input.TELNYX_OUTBOUND_VOICE_PROFILE_ID ??
    connection.outbound?.outbound_voice_profile_id ??
    existingTelnyxProviderConfig?.outboundVoiceProfileId;
  const profilePick = pickExplicitOrSole(profiles, explicitProfileId, "outbound voice profile");
  if ("error" in profilePick) {
    const errorMessage = profilePick.error;
    return {
      status: profiles.length > 1 ? "ambiguous_resources" : "missing_resources",
      message: errorMessage,
      checkedAt,
      resourceCounts
    };
  }

  const profile = profilePick.item;

  const explicitCallerNumber =
    input.TELNYX_DEFAULT_CALLER_NUMBER ?? existingTelnyxProviderConfig?.defaultFromNumber;
  const callerNumberPick = pickCallerNumber(phoneNumbers, verifiedNumbers, explicitCallerNumber);
  if ("error" in callerNumberPick) {
    const callerCount = [...phoneNumbers, ...verifiedNumbers].filter((item) => item.phone_number).length;
    const errorMessage = callerNumberPick.error;
    return {
      status: callerCount > 1 ? "ambiguous_resources" : "missing_resources",
      message: errorMessage,
      checkedAt,
      resourceCounts
    };
  }

  const providerConfig = providerConfigSchema.parse({
    provider: "telnyx",
    connectionId: connection.id,
    outboundVoiceProfileId: profile.id,
    defaultFromNumber: callerNumberPick.item,
    dailySpendLimit:
      existingTelnyxProviderConfig?.dailySpendLimit ??
      Number(input.TELNYX_DAILY_SPEND_LIMIT ?? profile.daily_spend_limit ?? "20"),
    concurrentCallLimit:
      existingTelnyxProviderConfig?.concurrentCallLimit ??
      Number(input.TELNYX_CONCURRENT_CALL_LIMIT ?? profile.concurrent_call_limit ?? 2)
  });

  return {
    status: "ready",
    message: "Discovered a usable Telnyx provider configuration and saved it to the control plane.",
    checkedAt,
    providerConfig,
    resourceCounts
  };
}

type BootstrapInput = {
  connectionName?: string;
  profileName?: string;
};

export async function bootstrapTelnyxProviderConfig(
  input: Record<string, string | undefined>,
  existingProviderConfig: ProviderConfig | undefined,
  bootstrapInput: BootstrapInput,
  fetchImpl: FetchLike = fetch
): Promise<TelnyxProviderBootstrapResult> {
  const checkedAt = new Date().toISOString();
  const apiKey = input.TELNYX_API_KEY?.trim();
  const telnyxApiKey = getTelnyxApiKeyMessage(apiKey);

  if (telnyxApiKey.level === "missing" || telnyxApiKey.level === "invalid_format") {
    return {
      status: telnyxApiKey.level === "missing" ? "missing_api_key" : "invalid_key_format",
      message: telnyxApiKey.message,
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  const resolvedApiKey = apiKey as string;

  const existingTelnyxProviderConfig =
    existingProviderConfig?.provider === "telnyx" ? existingProviderConfig : undefined;

  const discovered = await discoverTelnyxProviderConfig(input, existingProviderConfig, fetchImpl);
  if (
    discovered.status === "ready" ||
    discovered.status === "invalid_credentials" ||
    discovered.status === "invalid_key_format"
  ) {
    return discovered;
  }

  const createdResources: NonNullable<TelnyxProviderBootstrapResult["createdResources"]> = {};

  const connectionsResponse = await fetchJson("/v2/credential_connections?page[size]=100", resolvedApiKey, fetchImpl);
  const profilesResponse = await fetchJson("/v2/outbound_voice_profiles?page[size]=100", resolvedApiKey, fetchImpl);
  const phoneNumbersResponse = await fetchJson("/v2/phone_numbers?page[size]=100", resolvedApiKey, fetchImpl);
  const verifiedNumbersResponse = await fetchJson("/v2/verified_numbers?page[size]=100", resolvedApiKey, fetchImpl);

  const responses = [connectionsResponse, profilesResponse, phoneNumbersResponse, verifiedNumbersResponse];
  if (responses.some((item) => item.status === 401 || item.status === 403)) {
    return {
      status: "invalid_credentials",
      message: "Telnyx rejected the configured API key.",
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  if (responses.some((item) => !item.ok)) {
    return {
      status: "provider_error",
      message: "Telnyx bootstrap failed while reading account resources.",
      checkedAt,
      resourceCounts: {
        credentialConnections: 0,
        outboundVoiceProfiles: 0,
        phoneNumbers: 0,
        verifiedNumbers: 0
      }
    };
  }

  let connections = ((connectionsResponse.body as TelnyxListResponse<TelnyxConnection>).data ?? []) as TelnyxConnection[];
  let profiles =
    ((profilesResponse.body as TelnyxListResponse<TelnyxOutboundVoiceProfile>).data ?? []) as TelnyxOutboundVoiceProfile[];
  const phoneNumbers = ((phoneNumbersResponse.body as TelnyxListResponse<TelnyxNumberRecord>).data ?? []) as TelnyxNumberRecord[];
  const verifiedNumbers =
    ((verifiedNumbersResponse.body as TelnyxListResponse<TelnyxNumberRecord>).data ?? []) as TelnyxNumberRecord[];

  if (
    !input.TELNYX_CONNECTION_ID &&
    !existingTelnyxProviderConfig?.connectionId &&
    connections.length === 0
  ) {
    const connectionCreate = await postJson(
      "/v2/credential_connections",
      resolvedApiKey,
      {
        connection_name: bootstrapInput.connectionName ?? "voice-sales-os-sip",
        user_name: "voicesalesos",
        password: "VoiceSalesOsBootstrap2026",
        active: true
      },
      fetchImpl
    );

    if (connectionCreate.status === 401 || connectionCreate.status === 403) {
      return {
        status: "invalid_credentials",
        message: "Telnyx rejected the configured API key.",
        checkedAt,
        resourceCounts: {
          credentialConnections: connections.length,
          outboundVoiceProfiles: profiles.length,
          phoneNumbers: phoneNumbers.length,
          verifiedNumbers: verifiedNumbers.length
        }
      };
    }

    if (!connectionCreate.ok) {
      return {
        status: "provider_error",
        message: "Telnyx bootstrap failed while creating a credential connection.",
        checkedAt,
        resourceCounts: {
          credentialConnections: connections.length,
          outboundVoiceProfiles: profiles.length,
          phoneNumbers: phoneNumbers.length,
          verifiedNumbers: verifiedNumbers.length
        }
      };
    }

    const createdConnection = (connectionCreate.body as { data?: TelnyxConnection }).data;
    if (createdConnection) {
      createdResources.credentialConnectionId = createdConnection.id;
      connections = [createdConnection];
    }
  }

  if (
    !input.TELNYX_OUTBOUND_VOICE_PROFILE_ID &&
    !existingTelnyxProviderConfig?.outboundVoiceProfileId &&
    profiles.length === 0
  ) {
    const profileCreate = await postJson(
      "/v2/outbound_voice_profiles",
      resolvedApiKey,
      {
        name: bootstrapInput.profileName ?? "voice-sales-os-outbound",
        concurrent_call_limit: Number(input.TELNYX_CONCURRENT_CALL_LIMIT ?? 2),
        daily_spend_limit: String(input.TELNYX_DAILY_SPEND_LIMIT ?? "20.00"),
        daily_spend_limit_enabled: true,
        enabled: true,
        traffic_type: "conversational",
        service_plan: "global"
      },
      fetchImpl
    );

    if (profileCreate.status === 401 || profileCreate.status === 403) {
      return {
        status: "invalid_credentials",
        message: "Telnyx rejected the configured API key.",
        checkedAt,
        resourceCounts: {
          credentialConnections: connections.length,
          outboundVoiceProfiles: profiles.length,
          phoneNumbers: phoneNumbers.length,
          verifiedNumbers: verifiedNumbers.length
        }
      };
    }

    if (!profileCreate.ok) {
      return {
        status: "provider_error",
        message: "Telnyx bootstrap failed while creating an outbound voice profile.",
        checkedAt,
        resourceCounts: {
          credentialConnections: connections.length,
          outboundVoiceProfiles: profiles.length,
          phoneNumbers: phoneNumbers.length,
          verifiedNumbers: verifiedNumbers.length
        }
      };
    }

    const createdProfile = (profileCreate.body as { data?: TelnyxOutboundVoiceProfile }).data;
    if (createdProfile) {
      createdResources.outboundVoiceProfileId = createdProfile.id;
      profiles = [createdProfile];
    }
  }

  const explicitConnectionId =
    input.TELNYX_CONNECTION_ID ??
    existingTelnyxProviderConfig?.connectionId ??
    createdResources.credentialConnectionId;
  const connectionPick = pickExplicitOrSole(connections, explicitConnectionId, "credential connection");
  if ("error" in connectionPick) {
    return {
      status: connections.length > 1 ? "ambiguous_resources" : "missing_resources",
      message: connectionPick.error,
      checkedAt,
      resourceCounts: {
        credentialConnections: connections.length,
        outboundVoiceProfiles: profiles.length,
        phoneNumbers: phoneNumbers.length,
        verifiedNumbers: verifiedNumbers.length
      },
      createdResources
    };
  }

  const connection = connectionPick.item;

  const explicitProfileId =
    input.TELNYX_OUTBOUND_VOICE_PROFILE_ID ??
    connection.outbound?.outbound_voice_profile_id ??
    existingTelnyxProviderConfig?.outboundVoiceProfileId ??
    createdResources.outboundVoiceProfileId;
  const profilePick = pickExplicitOrSole(profiles, explicitProfileId, "outbound voice profile");
  if ("error" in profilePick) {
    return {
      status: profiles.length > 1 ? "ambiguous_resources" : "missing_resources",
      message: profilePick.error,
      checkedAt,
      resourceCounts: {
        credentialConnections: connections.length,
        outboundVoiceProfiles: profiles.length,
        phoneNumbers: phoneNumbers.length,
        verifiedNumbers: verifiedNumbers.length
      },
      createdResources
    };
  }

  const profile = profilePick.item;
  const explicitCallerNumber =
    input.TELNYX_DEFAULT_CALLER_NUMBER ?? existingTelnyxProviderConfig?.defaultFromNumber;
  const callerNumberPick = pickCallerNumber(phoneNumbers, verifiedNumbers, explicitCallerNumber);
  if ("error" in callerNumberPick) {
    const callerCount = [...phoneNumbers, ...verifiedNumbers].filter((item) => item.phone_number).length;
    return {
      status: callerCount > 1 ? "ambiguous_resources" : "missing_resources",
      message: callerNumberPick.error,
      checkedAt,
      resourceCounts: {
        credentialConnections: connections.length,
        outboundVoiceProfiles: profiles.length,
        phoneNumbers: phoneNumbers.length,
        verifiedNumbers: verifiedNumbers.length
      },
      createdResources
    };
  }

  const providerConfig = providerConfigSchema.parse({
    provider: "telnyx",
    connectionId: connection.id,
    outboundVoiceProfileId: profile.id,
    defaultFromNumber: callerNumberPick.item,
    dailySpendLimit:
      existingTelnyxProviderConfig?.dailySpendLimit ??
      Number(input.TELNYX_DAILY_SPEND_LIMIT ?? profile.daily_spend_limit ?? "20"),
    concurrentCallLimit:
      existingTelnyxProviderConfig?.concurrentCallLimit ??
      Number(input.TELNYX_CONCURRENT_CALL_LIMIT ?? profile.concurrent_call_limit ?? 2)
  });

  return {
    status: "ready",
    message: "Bootstrapped Telnyx runtime resources and saved a usable provider configuration.",
    checkedAt,
    providerConfig,
    resourceCounts: {
      credentialConnections: connections.length,
      outboundVoiceProfiles: profiles.length,
      phoneNumbers: phoneNumbers.length,
      verifiedNumbers: verifiedNumbers.length
    },
    createdResources
  };
}

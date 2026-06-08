import { buildPublicRoutingManifest } from "./config.js";

type FetchLike = typeof fetch;

export type PublicRoutingAuditLevel = "PASS" | "WARN" | "FAIL";

export type PublicRoutingAuditCheck = {
  id: string;
  level: PublicRoutingAuditLevel;
  message: string;
  details?: Record<string, unknown>;
};

export type PublicRoutingAuditReport = {
  startedAt: string;
  finishedAt: string;
  overall: PublicRoutingAuditLevel;
  checks: PublicRoutingAuditCheck[];
};

function getOverallLevel(checks: PublicRoutingAuditCheck[]): PublicRoutingAuditLevel {
  if (checks.some((item) => item.level === "FAIL")) {
    return "FAIL";
  }

  if (checks.some((item) => item.level === "WARN")) {
    return "WARN";
  }

  return "PASS";
}

async function probePublicUrl(
  fetchImpl: FetchLike,
  id: string,
  label: string,
  url: string | null
): Promise<PublicRoutingAuditCheck> {
  if (!url) {
    return {
      id,
      level: "FAIL",
      message: `${label} is unresolved.`
    };
  }

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        accept: "application/json"
      }
    });

    return {
      id,
      level: response.ok ? "PASS" : "FAIL",
      message: response.ok
        ? `${label} responded with ${response.status}.`
        : `${label} returned ${response.status}.`,
      details: {
        url,
        statusCode: response.status
      }
    };
  } catch (error) {
    return {
      id,
      level: "FAIL",
      message: `${label} request failed: ${error instanceof Error ? error.message : "unknown_error"}`,
      details: {
        url
      }
    };
  }
}

export async function runPublicRoutingAudit(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: FetchLike = fetch,
  providerConfigs: unknown[] = []
): Promise<PublicRoutingAuditReport> {
  const startedAt = new Date().toISOString();
  const manifest = buildPublicRoutingManifest(env, providerConfigs);

  const checks: PublicRoutingAuditCheck[] = [
    {
      id: "routing.openai-sip-uri",
      level: manifest.openAi.sipUri ? "PASS" : "FAIL",
      message: manifest.openAi.sipUri
        ? "OpenAI SIP URI is derivable from the current runtime."
        : "OpenAI SIP URI cannot be derived yet."
    },
    {
      id: "routing.openai-webhook-url",
      level: manifest.openAi.webhookEventUrl ? "PASS" : "FAIL",
      message: manifest.openAi.webhookEventUrl
        ? "OpenAI webhook URL is configured."
        : "OpenAI webhook URL is missing."
    },
    {
      id: "routing.telnyx-events-webhook-url",
      level: manifest.telnyx.eventsWebhookUrl ? "PASS" : "FAIL",
      message: manifest.telnyx.eventsWebhookUrl
        ? "Telnyx events webhook URL is configured."
        : "Telnyx events webhook URL is missing."
    },
    {
      id: "routing.telnyx-connection-id",
      level: manifest.telnyx.connectionId ? "PASS" : "FAIL",
      message: manifest.telnyx.connectionId
        ? "Telnyx connection ID is configured."
        : "Telnyx connection ID is missing."
    },
    {
      id: "routing.telnyx-voice-profile-id",
      level: manifest.telnyx.outboundVoiceProfileId ? "PASS" : "FAIL",
      message: manifest.telnyx.outboundVoiceProfileId
        ? "Telnyx outbound voice profile ID is configured."
        : "Telnyx outbound voice profile ID is missing."
    },
    {
      id: "routing.telnyx-caller-number",
      level: manifest.telnyx.defaultCallerNumber ? "PASS" : "FAIL",
      message: manifest.telnyx.defaultCallerNumber
        ? "Telnyx default caller number is configured."
        : "Telnyx default caller number is missing."
    },
    await probePublicUrl(
      fetchImpl,
      "routing.openai-webhook-reachability",
      "OpenAI webhook URL",
      manifest.openAi.webhookEventUrl
    ),
    await probePublicUrl(
      fetchImpl,
      "routing.telnyx-events-webhook-reachability",
      "Telnyx events webhook URL",
      manifest.telnyx.eventsWebhookUrl
    )
  ];

  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    overall: getOverallLevel(checks),
    checks
  };
}

import WebSocket from "ws";

type SidebandSocket = {
  addEventListener: (
    event: "open" | "error",
    listener: (...args: unknown[]) => void,
    options?: { once?: boolean }
  ) => void;
  send: (data: string) => void;
  close: () => void;
};

export type OpenAiSidebandConnector = (
  url: string,
  apiKey: string
) => SidebandSocket;

const DEFAULT_INITIAL_RESPONSE =
  "Greet the callee in German, identify yourself as a digital sales agent, and ask for a short moment to explain the offer.";

function createDefaultConnector(url: string, apiKey: string): SidebandSocket {
  const socket = new WebSocket(url, {
    headers: {
      Authorization: `Bearer ${apiKey}`
    }
  } as never);

  return socket as unknown as SidebandSocket;
}

export async function connectOpenAiSidebandSession(
  callId: string,
  env: Record<string, string | undefined> = process.env,
  connector: OpenAiSidebandConnector = createDefaultConnector
) {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("openai_api_key_missing");
  }

  const initialResponse =
    env.VOICE_INITIAL_RESPONSE?.trim() || DEFAULT_INITIAL_RESPONSE;
  const url = `wss://api.openai.com/v1/realtime?call_id=${callId}`;
  const socket = connector(url, apiKey);

  await new Promise<void>((resolve, reject) => {
    socket.addEventListener(
      "open",
      () => {
        socket.send(
          JSON.stringify({
            type: "response.create",
            response: {
              instructions: initialResponse
            }
          })
        );
        resolve();
      },
      { once: true }
    );
    socket.addEventListener(
      "error",
      () => {
        reject(new Error("openai_sideband_connect_failed"));
      },
      { once: true }
    );
  });

  socket.close();

  return {
    url,
    initialResponse
  };
}

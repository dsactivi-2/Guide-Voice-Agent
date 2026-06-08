import { buildVoiceGateway } from "./index.js";

const port = Number(process.env.PORT_VOICE_GATEWAY ?? "3002");
const app = buildVoiceGateway();

app.listen({ host: "0.0.0.0", port }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});

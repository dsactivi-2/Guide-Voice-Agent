import { buildServer } from "./index.js";

const port = Number(process.env.PORT_API ?? "3001");
const app = buildServer();

app.listen({ host: "0.0.0.0", port }).catch((error) => {
  app.log.error(error);
  process.exit(1);
});

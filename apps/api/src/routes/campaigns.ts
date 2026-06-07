import type { FastifyPluginAsync } from "fastify";
import { campaignSchema } from "../../../../packages/domain/src/campaigns.js";

export const campaignRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", async () => ({
    items: []
  }));

  app.post("/", async (request, reply) => {
    const result = campaignSchema.safeParse(request.body);

    if (!result.success) {
      return reply.code(400).send({
        error: "invalid_campaign_payload",
        issues: result.error.issues
      });
    }

    return reply.code(201).send(result.data);
  });
};

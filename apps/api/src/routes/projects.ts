import type { FastifyPluginAsync } from "fastify";
import { projectSchema } from "../../../../packages/domain/src/projects.js";

export const projectRoutes: FastifyPluginAsync = async (app) => {
  app.get("/", async () => ({
    items: []
  }));

  app.post("/", async (request, reply) => {
    const result = projectSchema.safeParse(request.body);

    if (!result.success) {
      return reply.code(400).send({
        error: "invalid_project_payload",
        issues: result.error.issues
      });
    }

    return reply.code(201).send(result.data);
  });
};

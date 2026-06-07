import { z } from "zod";
import { marketSchema } from "./projects.js";

export const leadSchema = z.object({
  phone: z.string().min(5),
  market: marketSchema,
  status: z.enum(["new", "valid", "dnc", "blocked", "callback", "converted", "failed"]).default("new")
});

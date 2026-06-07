import { z } from "zod";
export const flowTypeSchema = z.enum(["b2b_closing", "b2c_closing"]);
export const campaignSchema = z.object({
    name: z.string().min(1),
    flowType: flowTypeSchema
});
//# sourceMappingURL=campaigns.js.map
import { z } from "zod";
export const marketSchema = z.enum(["DE", "AT", "CH", "BA", "RS", "HR"]);
export const projectSchema = z.object({
    name: z.string().min(1),
    defaultMarket: marketSchema
});
//# sourceMappingURL=projects.js.map
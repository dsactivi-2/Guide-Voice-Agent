import { z } from "zod";
export declare const marketSchema: z.ZodEnum<{
    DE: "DE";
    AT: "AT";
    CH: "CH";
    BA: "BA";
    RS: "RS";
    HR: "HR";
}>;
export declare const projectSchema: z.ZodObject<{
    name: z.ZodString;
    defaultMarket: z.ZodEnum<{
        DE: "DE";
        AT: "AT";
        CH: "CH";
        BA: "BA";
        RS: "RS";
        HR: "HR";
    }>;
}, z.core.$strip>;

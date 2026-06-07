import { z } from "zod";
export declare const flowTypeSchema: z.ZodEnum<{
    b2b_closing: "b2b_closing";
    b2c_closing: "b2c_closing";
}>;
export declare const campaignSchema: z.ZodObject<{
    name: z.ZodString;
    flowType: z.ZodEnum<{
        b2b_closing: "b2b_closing";
        b2c_closing: "b2c_closing";
    }>;
}, z.core.$strip>;

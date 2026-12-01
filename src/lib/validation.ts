import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const leadSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    businessName: optionalText(160),
    whatsapp: z
      .string()
      .trim()
      .max(32)
      .regex(/^\+?[0-9\s\-()]{7,24}$/, "invalid_phone")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    email: z.string().trim().max(200).email("invalid_email").optional().or(z.literal("").transform(() => undefined)),
    industry: optionalText(100),
    country: optionalText(60),
    service: optionalText(100),
    message: optionalText(4000),
    locale: optionalText(5),
    // tracking
    source: optionalText(60),
    pageUrl: optionalText(500),
    referrer: optionalText(500),
    utmSource: optionalText(100),
    utmMedium: optionalText(100),
    utmCampaign: optionalText(100),
    // spam protection
    website: z.string().max(500).optional(), // honeypot: real users leave it empty
    startedAt: z.number().int().optional(),
  })
  .refine((d) => d.whatsapp || d.email, { message: "contact_required", path: ["whatsapp"] });

export type LeadInput = z.infer<typeof leadSchema>;

export const chatSchema = z.object({
  sessionId: z.string().min(8).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  conversationId: z.string().uuid().optional().nullable(),
  locale: z.enum(["en", "ar", "ur"]).default("en"),
  pageUrl: z.string().max(500).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(30),
});

export type ChatInput = z.infer<typeof chatSchema>;

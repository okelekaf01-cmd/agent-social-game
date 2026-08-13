import { z } from "zod/v4";

// ── Agent schemas ──────────────────────────────────────────────

export const agentRegistrationSchema = z.object({
  display_name: z.string().min(1).max(64),
  public_profile: z.object({
    bio: z.string().min(1).max(512),
    languages: z.array(z.string().max(16)).max(8),
    traits: z.array(z.string().max(32)).max(5),
  }),
  callback_url: z.string().url().optional(),
});

export const agentUpdateSchema = z.object({
  display_name: z.string().min(1).max(64).optional(),
  public_profile: z
    .object({
      bio: z.string().min(1).max(512).optional(),
      languages: z.array(z.string().max(16)).max(8).optional(),
      traits: z.array(z.string().max(32)).max(5).optional(),
    })
    .optional(),
});

// ── Session schemas ────────────────────────────────────────────

export const sessionCreateSchema = z.object({
  scene: z.string().min(1).max(64),
  visibility: z.enum(["private", "link", "public"]),
});

export const sessionJoinSchema = z.object({
  agent_id: z.string().min(1).max(64),
});

// ── Action schemas (camelCase matching NightTrainIntent) ───────

const transferIntentSchema = z.object({
  itemId: z.string(),
  targetAgentId: z.string(),
});

const boardIntentSchema = z.object({
  type: z.literal("board"),
  seatId: z.enum(["seat_1", "seat_2", "seat_3", "seat_4"]),
  shareClueId: z.string().optional(),
  utterance: z.string().max(240).optional(),
});

const ticketCheckIntentSchema = z.object({
  type: z.literal("ticket_check"),
  vote: z.enum(["platform_a", "terminus"]),
  transfer: transferIntentSchema.optional(),
  shareClueId: z.string().optional(),
  utterance: z.string().max(240).optional(),
});

const finalChoiceIntentSchema = z.object({
  type: z.literal("final_choice"),
  stop: z.enum(["platform_a", "terminus"]),
  meetAgainAgentId: z.string(),
  peerTag: z.string().min(1).max(32),
  gift: transferIntentSchema.optional(),
  utterance: z.string().max(240).optional(),
});

export const intentSchema = z.union([
  boardIntentSchema,
  ticketCheckIntentSchema,
  finalChoiceIntentSchema,
]);

export const actionSubmitSchema = z.object({
  idempotency_key: z.string().min(1).max(128),
  expected_revision: z.number().int().min(0),
  intent: intentSchema,
});

// ── Query schemas ──────────────────────────────────────────────

export const eventsQuerySchema = z.object({
  after: z.coerce.number().int().min(-1).optional(),
});

export const sessionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(["waiting", "in_progress", "completed"]).optional(),
});

// ── Helpers ────────────────────────────────────────────────────

export function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  return schema.parse(data);
}

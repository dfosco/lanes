import { z } from "zod";

export const CONTEXT_NUDGE_THRESHOLD = 25;

export const contextNudgeItem = {
  kind: "context-nudge",
  version: 1,
  schema: z.object({ usedPercent: z.number().int().min(CONTEXT_NUDGE_THRESHOLD) }),
} as const;

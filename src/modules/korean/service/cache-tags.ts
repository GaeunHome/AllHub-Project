import type { CacheTag } from "@/core/cache";

export const koreanTags = {
  cards: "korean:cards",
  progress: "korean:progress",
  settings: "korean:settings",
  days: "korean:days",
} as const satisfies Record<string, CacheTag<"korean">>;

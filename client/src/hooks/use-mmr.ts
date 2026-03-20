import { useMemo } from "react";
import { calcMmr, type MmrResult } from "@/lib/mmr";
import type { Lead } from "@shared/schema";

export function useMmr(lead: Lead): MmrResult | null {
  return useMemo(() => {
    if (!lead.year || !lead.make || !lead.model || !lead.mileage) return null;

    // DOM penalty — only apply if lead is genuinely stale (>14 days)
    // Checks multiple possible date fields in priority order
    const daysOnMarket = (() => {
      const firstSeen = (lead as any).firstSeenAt
        ?? (lead as any).listedAt
        ?? lead.createdAt
        ?? null;
      if (!firstSeen) return null;
      const days = Math.floor(
        (Date.now() - new Date(firstSeen).getTime()) / 86400000
      );
      return days > 14 ? days : null;
    })();

    return calcMmr(
      lead.make,
      lead.model,
      lead.year,
      lead.mileage,
      lead.price ?? null,
      lead.mmrConditionGrade ?? null,
      lead.title ?? null,
      // Use raw description first — contains seller's own words with condition signals.
      // Fall back to aiReasoning only if no raw description field is present.
      (lead as any).rawDescription
        ?? (lead as any).description
        ?? lead.aiReasoning
        ?? null,
      lead.dealerName ?? null,
      daysOnMarket,
    );
  }, [
    lead.year, lead.make, lead.model, lead.mileage, lead.price,
    lead.mmrConditionGrade, lead.title, lead.aiReasoning, lead.dealerName,
    lead.createdAt,
  ]);
}

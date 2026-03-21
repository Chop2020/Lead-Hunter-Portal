import { useMemo } from "react";
import { calcMmr, type MmrResult } from "@/lib/mmr";
import type { Lead } from "@shared/schema";

export function useMmr(lead: Lead): MmrResult | null {
  return useMemo(() => {
    if (!lead.year || !lead.make || !lead.model || !lead.mileage) return null;

    // DOM penalty — only apply if lead is genuinely stale (>14 days)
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
      // Include trim in title scan for condition signals
      [lead.title, (lead as any).trim, (lead as any).features]
        .filter(Boolean)
        .join(" ") || null,
      // Priority: raw listing text → scraped description → AI summary
      (lead as any).rawDescription
        ?? (lead as any).listingDescription
        ?? (lead as any).description
        ?? (lead as any).bodyText
        ?? lead.aiReasoning
        ?? null,
      (lead as any).location
        ?? lead.dealerName
        ?? null,
      daysOnMarket,
      (lead as any).trim ?? null,
      // Live regional data — from DB, stamped at scrape time
      (lead as any).regionalMarketValue  ?? null,
      (lead as any).regionalRetailValue  ?? null,
      (lead as any).regionalDataSource   ?? null,
      (lead as any).zipCode              ?? null,
      (lead as any).regionalConfidence   ?? null,
      // Recall data — from DB, stamped at scrape time
      (lead as any).recallOpenCount      ?? null,
      (lead as any).recallCriticalCount  ?? null,
      (lead as any).recallMmrImpact      ?? null,
    );
  }, [
    lead.year, lead.make, lead.model, lead.mileage, lead.price,
    lead.mmrConditionGrade, lead.title, lead.aiReasoning, lead.dealerName,
    lead.createdAt, (lead as any).trim,
    (lead as any).regionalMarketValue, (lead as any).regionalConfidence,
    (lead as any).zipCode,
    (lead as any).recallOpenCount, (lead as any).recallMmrImpact,
  ]);
}

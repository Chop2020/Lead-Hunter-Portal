import { useMemo } from "react";
import { calcMmr, type MmrResult } from "@/lib/mmr";
import type { Lead } from "@shared/schema";

export function useMmr(lead: Lead): MmrResult | null {
  return useMemo(() => {
    if (!lead.year || !lead.make || !lead.model || !lead.mileage) return null;
    return calcMmr(
      lead.make,
      lead.model,
      lead.year,
      lead.mileage,
      lead.price ?? null,
      lead.mmrConditionGrade ?? null,
      lead.title ?? null,
      lead.aiReasoning ?? null,
      lead.dealerName ?? null,
    );
  }, [
    lead.year, lead.make, lead.model, lead.mileage, lead.price,
    lead.mmrConditionGrade, lead.title, lead.aiReasoning, lead.dealerName,
  ]);
}

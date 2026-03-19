import { useQuery } from "@tanstack/react-query";
import type { Lead } from "@shared/schema";

export interface CompsResult {
  count: number;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  medianPrice: number;
  comps: Array<{
    id: number;
    title: string;
    price: number;
    mileage: number;
    year: number;
    source: string;
    listingUrl: string;
  }>;
}

export function useComps(lead: Lead | null): CompsResult | null {
  const { data } = useQuery<CompsResult>({
    queryKey: ["/api/leads", lead?.id, "comps", lead?.make, lead?.model, lead?.year],
    queryFn: async () => {
      if (!lead?.make || !lead?.model || !lead?.year) return { count: 0 } as CompsResult;
      const params = new URLSearchParams({
        make: lead.make,
        model: lead.model,
        yearMin: String((lead.year ?? 2020) - 2),
        yearMax: String((lead.year ?? 2020) + 2),
        mileageMin: String(Math.max(0, (lead.mileage ?? 50000) - 30000)),
        mileageMax: String((lead.mileage ?? 50000) + 30000),
      });
      const res = await fetch(`/api/leads/${lead.id}/comps?${params}`);
      return res.json();
    },
    enabled: !!lead?.make && !!lead?.model && !!lead?.year,
    staleTime: 5 * 60 * 1000,
  });
  return data?.count ? data : null;
}

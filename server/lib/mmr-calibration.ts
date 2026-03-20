export interface CalibrationStats {
  totalRecorded: number;
  avgMmrAccuracy: number;
  avgNetProfit: number;
  totalProfit: number;
  bestDeal: { title: string; profit: number } | null;
  worstDeal: { title: string; profit: number } | null;
  byMake: Record<string, { count: number; avgProfit: number; avgAccuracy: number }>;
  bySource: Record<string, { count: number; avgProfit: number }>;
  deals: Array<{
    id: number;
    title: string;
    make: string | null;
    source: string | null;
    mmrAtTimeOfLead: number | null;
    actualPurchasePrice: number | null;
    actualSalePrice: number | null;
    actualReconCost: number | null;
    actualNetProfit: number | null;
    mmrAccuracyPct: number | null;
    outcomeRecordedAt: string | null;
  }>;
}

export function calcMmrAccuracy(mmrPredicted: number, actualPrice: number): number {
  if (!mmrPredicted || !actualPrice) return 0;
  return Math.round((1 - Math.abs(mmrPredicted - actualPrice) / mmrPredicted) * 100);
}

export function buildCalibrationStats(leads: any[]): CalibrationStats {
  if (!leads.length) {
    return {
      totalRecorded: 0, avgMmrAccuracy: 0, avgNetProfit: 0, totalProfit: 0,
      bestDeal: null, worstDeal: null, byMake: {}, bySource: {}, deals: [],
    };
  }

  const totalRecorded = leads.length;
  const withAccuracy = leads.filter(l => l.mmrAccuracyPct != null);
  const avgMmrAccuracy = withAccuracy.length
    ? Math.round(withAccuracy.reduce((s, l) => s + (l.mmrAccuracyPct ?? 0), 0) / withAccuracy.length)
    : 0;

  const profits = leads.map(l => l.actualNetProfit ?? 0);
  const totalProfit = profits.reduce((s, p) => s + p, 0);
  const avgNetProfit = Math.round(totalProfit / totalRecorded);

  const sorted = [...leads].sort((a, b) => (b.actualNetProfit ?? 0) - (a.actualNetProfit ?? 0));
  const bestDeal = sorted[0] ? { title: sorted[0].title, profit: sorted[0].actualNetProfit ?? 0 } : null;
  const worstDeal = sorted[sorted.length - 1] ? { title: sorted[sorted.length - 1].title, profit: sorted[sorted.length - 1].actualNetProfit ?? 0 } : null;

  const byMake: CalibrationStats["byMake"] = {};
  for (const l of leads) {
    const make = l.make ?? "Unknown";
    if (!byMake[make]) byMake[make] = { count: 0, avgProfit: 0, avgAccuracy: 0 };
    byMake[make].count++;
    byMake[make].avgProfit += l.actualNetProfit ?? 0;
    byMake[make].avgAccuracy += l.mmrAccuracyPct ?? 0;
  }
  for (const make of Object.keys(byMake)) {
    byMake[make].avgProfit = Math.round(byMake[make].avgProfit / byMake[make].count);
    byMake[make].avgAccuracy = Math.round(byMake[make].avgAccuracy / byMake[make].count);
  }

  const bySource: CalibrationStats["bySource"] = {};
  for (const l of leads) {
    const src = l.source ?? "unknown";
    if (!bySource[src]) bySource[src] = { count: 0, avgProfit: 0 };
    bySource[src].count++;
    bySource[src].avgProfit += l.actualNetProfit ?? 0;
  }
  for (const src of Object.keys(bySource)) {
    bySource[src].avgProfit = Math.round(bySource[src].avgProfit / bySource[src].count);
  }

  const deals = leads.map(l => ({
    id: l.id,
    title: l.title,
    make: l.make,
    source: l.source,
    mmrAtTimeOfLead: l.mmrAtTimeOfLead,
    actualPurchasePrice: l.actualPurchasePrice,
    actualSalePrice: l.actualSalePrice,
    actualReconCost: l.actualReconCost,
    actualNetProfit: l.actualNetProfit,
    mmrAccuracyPct: l.mmrAccuracyPct,
    outcomeRecordedAt: l.outcomeRecordedAt,
  }));

  return { totalRecorded, avgMmrAccuracy, avgNetProfit, totalProfit, bestDeal, worstDeal, byMake, bySource, deals };
}

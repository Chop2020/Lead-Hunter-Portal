export interface RecallCheckResult {
  source: string;
  totalCount: number;
  openCount: number;
  criticalCount: number;
  completedCount: number;
  hasCritical: boolean;
  mmrImpact: number;
  impactPct: number;
  summary: string;
  recalls: {
    id: string;
    component: string;
    summary: string;
    severity: string | null;
    completed: boolean;
    campaignNumber: string;
  }[];
  checkedAt: string;
}

export function calcRecallMmrImpact(
  openCount: number,
  criticalCount: number,
  vehicleValue: number,
): { impact: number; impactPct: number } {
  if (openCount === 0) return { impact: 0, impactPct: 0 };

  let impactPct = 0;
  if (criticalCount >= 1) impactPct += criticalCount * 8;
  const nonCritical = openCount - criticalCount;
  if (nonCritical >= 1) impactPct += nonCritical * 3;
  impactPct = Math.min(25, impactPct);

  const impact = Math.round((vehicleValue * impactPct) / 100 / 25) * 25;
  return { impact, impactPct };
}

function classifyNhtsaSeverity(component: string): string {
  const c = component.toLowerCase();
  const CRITICAL = [
    "airbag", "air bag", "srs", "frontal", "side curtain",
    "brake", "brakes", "steering", "fuel system", "fuel tank",
    "fire", "engine stall", "loss of control", "rollover",
    "seat belt", "seatbelt", "child restraint", "accelerat",
  ];
  const MODERATE = [
    "electrical", "wiring", "power window", "door latch",
    "hood latch", "suspension", "wheel", "tire",
    "transmission", "drivetrain",
  ];
  if (CRITICAL.some(k => c.includes(k))) return "critical";
  if (MODERATE.some(k => c.includes(k))) return "moderate";
  return "minor";
}

function buildRecallSummary(
  openCount: number,
  criticalCount: number,
  completedCount: number,
  recalls: any[],
): string {
  if (openCount === 0 && completedCount === 0) return "No recalls on record";
  if (openCount === 0) return `${completedCount} recall(s) — all completed ✓`;

  const parts: string[] = [];
  if (criticalCount > 0) parts.push(`${criticalCount} CRITICAL open`);
  const nonCritical = openCount - criticalCount;
  if (nonCritical > 0) parts.push(`${nonCritical} standard open`);
  if (completedCount > 0) parts.push(`${completedCount} completed`);

  const components = recalls
    .filter(r => !r.completed)
    .slice(0, 2)
    .map(r => r.component)
    .filter(Boolean);
  if (components.length > 0) parts.push(`(${components.join(", ")})`);

  return parts.join(" · ");
}

export function shouldUpdateRecalls(lead: any): boolean {
  if (!lead.recallCheckedAt) return true;
  const age = Date.now() - new Date(lead.recallCheckedAt).getTime();
  return age > 7 * 24 * 60 * 60 * 1000;
}

export async function checkRecalls(
  vin: string | null,
  make?: string | null,
  model?: string | null,
  year?: number | null,
): Promise<RecallCheckResult | null> {
  const empty: RecallCheckResult = {
    source: "none",
    totalCount: 0,
    openCount: 0,
    criticalCount: 0,
    completedCount: 0,
    hasCritical: false,
    mmrImpact: 0,
    impactPct: 0,
    summary: "No recall data",
    recalls: [],
    checkedAt: new Date().toISOString(),
  };

  // Try NHTSA VIN-based lookup first if VIN available
  if (vin && vin.length === 17) {
    try {
      const vinDecodeRes = await fetch(
        `https://vpic.nhtsa.dot.gov/api/vehicles/decodevin/${encodeURIComponent(vin)}?format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (vinDecodeRes.ok) {
        const vinData = await vinDecodeRes.json();
        const results = vinData?.Results || [];
        const getMake = results.find((r: any) => r.Variable === "Make")?.Value;
        const getModel = results.find((r: any) => r.Variable === "Model")?.Value;
        const getYear = results.find((r: any) => r.Variable === "Model Year")?.Value;
        if (getMake && getModel && getYear) {
          make = make || getMake;
          model = model || getModel;
          year = year || parseInt(getYear);
        }
      }
    } catch {}
  }

  // Fetch recalls from NHTSA by make/model/year
  if (make && model && year) {
    try {
      const nhtsaUrl =
        `https://api.nhtsa.gov/recalls/recallsByVehicle` +
        `?make=${encodeURIComponent(make)}` +
        `&model=${encodeURIComponent(model)}` +
        `&modelYear=${year}`;

      const res = await fetch(nhtsaUrl, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return empty;

      const data = await res.json();
      const results: any[] = data?.results || [];

      if (results.length === 0) {
        return {
          ...empty,
          source: "nhtsa",
          totalCount: 0,
          openCount: 0,
          summary: "No recalls on record (NHTSA)",
          checkedAt: new Date().toISOString(),
        };
      }

      const recalls = results.map((r: any) => ({
        id: r.NHTSACampaignNumber || "",
        component: r.Component || "",
        summary: r.Summary || r.Consequence || "",
        severity: classifyNhtsaSeverity(r.Component || ""),
        completed: false,
        campaignNumber: r.NHTSACampaignNumber || "",
      }));

      const criticalCount = recalls.filter(r => r.severity === "critical").length;
      const summary = buildRecallSummary(recalls.length, criticalCount, 0, recalls);

      return {
        source: "nhtsa",
        totalCount: recalls.length,
        openCount: recalls.length,
        criticalCount,
        completedCount: 0,
        hasCritical: criticalCount > 0,
        mmrImpact: 0,
        impactPct: 0,
        summary,
        recalls,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      console.error("NHTSA recall error:", err);
    }
  }

  return empty;
}

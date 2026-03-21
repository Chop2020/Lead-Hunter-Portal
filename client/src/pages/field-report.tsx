import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { ArrowLeft, BarChart2, TrendingUp, TrendingDown, Send } from "lucide-react";

interface LogEntry {
  id: number;
  vehicle: string;
  mileage?: number;
  yourMmr: number;
  yourRetail: number;
  yourMaxBid: number;
  askingPrice?: number | null;
  actualSalePrice?: number | null;
  mmrVariance?: number | null;
  verdict?: string;
  flip?: { netProfit: number; verdict: string } | null;
  loggedAt: string;
}

function getGrade(variance: number | null | undefined): { grade: string; color: string; label: string } {
  if (variance === null || variance === undefined) return { grade: "–", color: "text-muted-foreground", label: "No sale price" };
  if (variance >= -5 && variance <= 5)  return { grade: "A", color: "text-emerald-400", label: "Accurate (within 5%)" };
  if (variance > 5  && variance <= 10) return { grade: "B", color: "text-blue-400",    label: "Conservative (5–10% high)" };
  if (variance > 10 && variance <= 20) return { grade: "C", color: "text-amber-400",   label: "Too conservative (10–20% high)" };
  if (variance < -5 && variance >= -20) return { grade: "D", color: "text-orange-400", label: "Undervalued (MMR below sale)" };
  if (variance < -20) return { grade: "F", color: "text-red-500", label: "Significantly off (20%+ below sale)" };
  return { grade: "B", color: "text-blue-400", label: "Conservative" };
}

export default function FieldReport() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [log, setLog] = useState<LogEntry[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const today = new Date().toDateString();
    const stored = localStorage.getItem(`field_log_${today}`);
    if (stored) {
      try { setLog(JSON.parse(stored)); } catch {}
    }
  }, []);

  const withSale = log.filter(e => e.mmrVariance !== null && e.mmrVariance !== undefined);
  const avgVariance = withSale.length > 0
    ? Math.round(withSale.reduce((s, e) => s + (e.mmrVariance ?? 0), 0) / withSale.length)
    : null;
  const mmrHighCount  = withSale.filter(e => (e.mmrVariance ?? 0) >= 0).length;
  const mmrLowCount   = withSale.filter(e => (e.mmrVariance ?? 0) < 0).length;

  const bestPrediction = withSale.length > 0
    ? withSale.reduce((best, e) => Math.abs(e.mmrVariance ?? 999) < Math.abs(best.mmrVariance ?? 999) ? e : best)
    : null;
  const biggestMiss = withSale.length > 0
    ? withSale.reduce((worst, e) => Math.abs(e.mmrVariance ?? 0) > Math.abs(worst.mmrVariance ?? 0) ? e : worst)
    : null;

  const insights: string[] = [];
  if (bestPrediction && bestPrediction.actualSalePrice) {
    const diff = Math.abs(bestPrediction.yourMmr - bestPrediction.actualSalePrice);
    insights.push(`Best prediction: ${bestPrediction.vehicle} — only $${diff.toLocaleString()} off`);
  }
  if (biggestMiss && biggestMiss !== bestPrediction && biggestMiss.actualSalePrice) {
    const diff = Math.abs(biggestMiss.yourMmr - biggestMiss.actualSalePrice);
    insights.push(`Biggest miss: ${biggestMiss.vehicle} — $${diff.toLocaleString()} off`);
  }
  if (avgVariance !== null) {
    if (avgVariance > 10) insights.push("Your MMR is running consistently high — consider tightening estimates");
    else if (avgVariance < -5) insights.push("Market is paying above your MMR — you may be undervaluing these vehicles");
    else insights.push("Your MMR is well-calibrated against today's hammer prices");
  }

  const handleSendToCalibration = async () => {
    const eligible = withSale.filter(e => e.actualSalePrice);
    if (eligible.length === 0) {
      toast({ title: "Nothing to send", description: "No entries have sale prices recorded", variant: "destructive" });
      return;
    }
    setSending(true);
    let sent = 0;
    for (const entry of eligible) {
      try {
        await apiRequest("POST", "/api/leads/manual", {
          title: entry.vehicle,
          price: entry.askingPrice || entry.yourMaxBid,
          source: "field-log",
          status: "new",
          mmrAtTimeOfLead: entry.yourMmr,
          actualPurchasePrice: entry.actualSalePrice,
          actualSalePrice: entry.actualSalePrice,
          actualNetProfit: 0,
          outcomeRecordedAt: new Date().toISOString(),
          mmrAccuracyPct: entry.mmrVariance !== null ? (100 - Math.abs(entry.mmrVariance ?? 0)) : null,
        });
        sent++;
      } catch {}
    }
    setSending(false);
    toast({ title: "Sent to calibration", description: `${sent} vehicles added to MMR Calibration dashboard` });
  };

  const today = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="max-w-lg mx-auto px-3 py-4 space-y-5">

        {/* Header */}
        <div className="flex items-center gap-3">
          <Button size="icon" variant="ghost" onClick={() => setLocation("/quick-scan")} data-testid="button-back">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-base font-bold flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-primary" />
              Auction Day Report
            </h1>
            <p className="text-xs text-muted-foreground">{today}</p>
          </div>
        </div>

        {log.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <BarChart2 className="w-12 h-12 mx-auto mb-3 opacity-20" />
            <p className="text-sm">No vehicles logged today</p>
            <p className="text-xs mt-1">Go to Quick Scan and log some vehicles at auction</p>
            <Button variant="outline" className="mt-4" onClick={() => setLocation("/quick-scan")}>
              Open Field Valuation Tool
            </Button>
          </div>
        ) : (
          <>
            {/* Section 1: Day Summary */}
            <div className="rounded-lg border border-border bg-card p-4 space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Day Summary</h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs">Vehicles logged</span>
                  <p className="text-2xl font-bold font-mono">{log.length}</p>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs">With sale prices</span>
                  <p className="text-2xl font-bold font-mono">{withSale.length}</p>
                </div>
                {avgVariance !== null && (
                  <>
                    <div>
                      <span className="text-muted-foreground text-xs">Avg MMR variance</span>
                      <p className={`text-2xl font-bold font-mono ${avgVariance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {avgVariance >= 0 ? "+" : ""}{avgVariance}%
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground text-xs">MMR vs sale</span>
                      <p className="text-sm font-medium mt-1">
                        <span className="text-emerald-400">{mmrHighCount} high</span>
                        {" · "}
                        <span className="text-red-400">{mmrLowCount} low</span>
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Section 2: Accuracy Chart */}
            {withSale.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Accuracy Chart</h2>
                <div className="space-y-2">
                  {withSale.map(entry => {
                    const pct = Math.min(Math.abs(entry.mmrVariance ?? 0), 30);
                    const isHigh = (entry.mmrVariance ?? 0) >= 0;
                    return (
                      <div key={entry.id} className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span className="truncate max-w-[60%]">{entry.vehicle}</span>
                          <span className={isHigh ? "text-emerald-400" : "text-red-400"}>
                            {isHigh ? "+" : ""}{entry.mmrVariance}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${isHigh ? "bg-emerald-500" : "bg-red-500"}`}
                            style={{ width: `${Math.max(pct / 30 * 100, 3)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Green = your MMR was above sale price (conservative). Red = market paid more than your estimate.
                </p>
              </div>
            )}

            {/* Section 3: Vehicle-by-vehicle table */}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Vehicle Breakdown</h2>
              </div>
              <div className="divide-y divide-border">
                {log.map(entry => {
                  const gradeInfo = getGrade(entry.mmrVariance);
                  return (
                    <div key={entry.id} className="px-4 py-3" data-testid={`report-row-${entry.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{entry.vehicle}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {entry.mileage?.toLocaleString()} mi ·{" "}
                            {new Date(entry.loggedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                        <div className={`text-2xl font-bold ${gradeInfo.color}`}>{gradeInfo.grade}</div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-2 text-xs text-center">
                        <div>
                          <div className="text-[10px] text-muted-foreground">Your MMR</div>
                          <div className="font-mono font-bold text-primary">${entry.yourMmr.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground">Sold For</div>
                          {entry.actualSalePrice ? (
                            <div className={`font-mono font-bold ${entry.actualSalePrice <= entry.yourMmr ? "text-emerald-400" : "text-red-400"}`}>
                              ${entry.actualSalePrice.toLocaleString()}
                            </div>
                          ) : (
                            <div className="text-muted-foreground font-mono">—</div>
                          )}
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground">Variance</div>
                          {entry.mmrVariance !== null && entry.mmrVariance !== undefined ? (
                            <div className={`font-mono font-bold ${(entry.mmrVariance ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                              {(entry.mmrVariance ?? 0) >= 0 ? "+" : ""}{entry.mmrVariance}%
                            </div>
                          ) : (
                            <div className="text-muted-foreground font-mono">—</div>
                          )}
                        </div>
                      </div>

                      {entry.mmrVariance !== null && (
                        <p className={`text-[10px] mt-1.5 ${gradeInfo.color}`}>{gradeInfo.label}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 4: Key Insights */}
            {insights.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Key Insights</h2>
                <div className="space-y-2">
                  {insights.map((insight, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm">
                      {i === 0
                        ? <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        : <TrendingDown className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                      <span>{insight}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Section 5: Send to calibration */}
            {withSale.length > 0 && (
              <Button
                className="w-full"
                onClick={handleSendToCalibration}
                disabled={sending}
                data-testid="button-send-calibration"
              >
                <Send className="w-4 h-4 mr-2" />
                {sending ? "Sending..." : `Send ${withSale.length} Results to MMR Calibration`}
              </Button>
            )}

            <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setLocation("/quick-scan")}>
              ← Back to Field Tool
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

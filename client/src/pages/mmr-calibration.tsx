import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { queryClient } from "@/lib/queryClient";
import {
  BarChart2, TrendingUp, DollarSign, Award, Database,
  Loader2, CheckCircle, AlertTriangle, ArrowUpRight, ArrowDownRight,
  RefreshCw, MapPin, Shield,
} from "lucide-react";

interface RecentDeal {
  id: number;
  title: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  source: string | null;
  stampedMmr: number | null;
  stampedRetail: number | null;
  purchasePrice: number | null;
  salePrice: number | null;
  reconCost: number | null;
  netProfit: number | null;
  mmrAccuracy: number | null;
  paidVsWholesale: number | null;
  outcomeDate: string | null;
}

interface CalibrationData {
  totalRecorded: number;
  avgMmrAccuracy: number;
  avgNetProfit: number;
  totalProfit: number;
  message?: string;
  bestDeal: { id: number; title: string | null; profit: number; make: string | null; source: string | null; mmrAccuracy: number | null; purchasePrice: number | null; salePrice: number | null } | null;
  worstDeal: { id: number; title: string | null; profit: number; make: string | null; source: string | null; mmrAccuracy: number | null } | null;
  byMake: Record<string, { count: number; avgProfit: number; avgAccuracy: number; totalProfit: number }>;
  bySource: Record<string, { count: number; avgProfit: number; totalProfit: number }>;
  recentDeals: RecentDeal[];
}

function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: any; label: string; value: string; sub?: string; color: string;
}) {
  return (
    <Card className="p-4 space-y-1">
      <div className="flex items-center gap-2">
        <Icon className={`w-4 h-4 ${color}`} />
        <span className="text-xs text-muted-foreground uppercase tracking-wider">{label}</span>
      </div>
      <div className={`text-2xl font-bold font-mono ${color}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

function SourceBadge({ source }: { source: string | null }) {
  const s = (source || "unknown").toLowerCase();
  const map: Record<string, string> = {
    craigslist: "CL", facebook: "FB", offerup: "OU", hibid: "HiBid",
    carsandbids: "C&B", auction_import: "AUC", manual: "Manual",
  };
  return (
    <Badge variant="outline" className="text-[10px] font-mono">
      {map[s] || source?.slice(0, 4).toUpperCase() || "?"}
    </Badge>
  );
}

function AccuracyColor(pct: number | null): string {
  if (pct == null) return "text-muted-foreground";
  if (pct >= 90) return "text-emerald-400";
  if (pct >= 75) return "text-amber-400";
  return "text-red-400";
}

export default function MmrCalibration() {
  const { data, isLoading } = useQuery<CalibrationData>({ queryKey: ["/api/mmr/calibration"] });
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<string | null>(null);
  const [rescoring, setRescoring] = useState(false);
  const [rescoreResult, setRescoreResult] = useState<string | null>(null);

  const handleRescore = async () => {
    setRescoring(true);
    setRescoreResult(null);
    try {
      const res = await fetch("/api/admin/rescore-leads", { method: "POST" });
      const d = await res.json();
      setRescoreResult(d.message);
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
    } catch {
      setRescoreResult("Rescore failed — check console");
    } finally {
      setRescoring(false);
    }
  };

  const [backfillingRegional, setBackfillingRegional] = useState(false);
  const [regionalResult, setRegionalResult] = useState<string | null>(null);
  const [backfillingRecalls, setBackfillingRecalls] = useState(false);
  const [recallsResult, setRecallsResult] = useState<string | null>(null);

  const handleBackfillRecalls = async () => {
    setBackfillingRecalls(true);
    setRecallsResult(null);
    try {
      const res = await fetch("/api/admin/backfill-recalls", { method: "POST" });
      const d = await res.json();
      setRecallsResult(d.message);
    } catch {
      setRecallsResult("Backfill failed");
    } finally {
      setBackfillingRecalls(false);
    }
  };

  const handleBackfillRegional = async () => {
    setBackfillingRegional(true);
    setRegionalResult(null);
    try {
      const res = await fetch("/api/admin/backfill-regional", { method: "POST" });
      const d = await res.json();
      setRegionalResult(d.message);
    } catch {
      setRegionalResult("Backfill failed");
    } finally {
      setBackfillingRegional(false);
    }
  };

  const handleBackfill = async () => {
    setBackfilling(true);
    setBackfillResult(null);
    try {
      const res = await fetch("/api/admin/backfill-mmr", { method: "POST" });
      const d = await res.json();
      setBackfillResult(d.message);
      queryClient.invalidateQueries({ queryKey: ["/api/mmr/calibration"] });
    } catch {
      setBackfillResult("Backfill failed — check console");
    } finally {
      setBackfilling(false);
    }
  };

  const isEmpty = !isLoading && data?.totalRecorded === 0;

  return (
    <div className="flex flex-col h-full" data-testid="mmr-calibration-page">
      <div className="shrink-0 pl-12 pr-4 lg:px-4 py-3 border-b flex items-center gap-3 flex-wrap">
        <BarChart2 className="w-5 h-5 text-primary" />
        <h1 className="text-base font-bold tracking-tight">MMR Calibration Dashboard</h1>
        <div className="ml-auto flex items-center gap-3 flex-wrap">
          <Button variant="outline" size="sm" onClick={handleBackfill} disabled={backfilling} data-testid="button-backfill-mmr">
            {backfilling
              ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Backfilling...</>
              : <><Database className="w-3.5 h-3.5 mr-1.5" />Backfill MMR on Existing Leads</>}
          </Button>
          {backfillResult && <span className="text-xs text-emerald-400">{backfillResult}</span>}
          <Button variant="outline" size="sm" onClick={handleRescore} disabled={rescoring} data-testid="button-rescore-leads">
            {rescoring
              ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Rescoring...</>
              : <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />Rescore All Leads (New Formula)</>}
          </Button>
          {rescoreResult && <span className="text-xs text-emerald-400">{rescoreResult}</span>}
          <Button variant="outline" size="sm" onClick={handleBackfillRegional} disabled={backfillingRegional} data-testid="button-backfill-regional">
            {backfillingRegional
              ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Backfilling Regional...</>
              : <><MapPin className="w-3.5 h-3.5 mr-1.5" />Backfill Regional Data</>}
          </Button>
          {regionalResult && <span className="text-xs text-emerald-400">{regionalResult}</span>}
          <Button variant="outline" size="sm" onClick={handleBackfillRecalls} disabled={backfillingRecalls} data-testid="button-backfill-recalls">
            {backfillingRecalls
              ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Backfilling Recalls...</>
              : <><Shield className="w-3.5 h-3.5 mr-1.5" />Backfill Recall Data</>}
          </Button>
          {recallsResult && <span className="text-xs text-emerald-400">{recallsResult}</span>}
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-5">

          {/* Hero stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)
            ) : (
              <>
                <StatCard
                  icon={Award}
                  label="Total Deals"
                  value={String(data?.totalRecorded ?? 0)}
                  sub="with outcome recorded"
                  color="text-primary"
                />
                <StatCard
                  icon={TrendingUp}
                  label="Avg MMR Accuracy"
                  value={data?.totalRecorded ? `${data.avgMmrAccuracy}%` : "—"}
                  sub={(data?.avgMmrAccuracy ?? 0) >= 90 ? "Excellent" : (data?.avgMmrAccuracy ?? 0) >= 75 ? "Good" : data?.totalRecorded ? "Needs data" : "No data yet"}
                  color={data?.totalRecorded
                    ? ((data.avgMmrAccuracy ?? 0) >= 90 ? "text-emerald-400" : (data.avgMmrAccuracy ?? 0) >= 75 ? "text-amber-400" : "text-red-400")
                    : "text-muted-foreground"}
                />
                <StatCard
                  icon={DollarSign}
                  label="Avg Net Profit"
                  value={data?.totalRecorded ? `$${data.avgNetProfit.toLocaleString()}` : "—"}
                  sub={`${data?.totalRecorded ?? 0} deals recorded`}
                  color={data?.totalRecorded
                    ? (data.avgNetProfit >= 2000 ? "text-emerald-400" : data.avgNetProfit >= 500 ? "text-amber-400" : "text-red-400")
                    : "text-muted-foreground"}
                />
                <StatCard
                  icon={CheckCircle}
                  label="Total Profit"
                  value={data?.totalRecorded ? `$${data.totalProfit.toLocaleString()}` : "—"}
                  sub="all time"
                  color={data?.totalProfit && data.totalProfit > 0 ? "text-emerald-400" : "text-muted-foreground"}
                />
              </>
            )}
          </div>

          {/* Empty state */}
          {isEmpty && (
            <Card className="p-8">
              <div className="text-center space-y-4 max-w-md mx-auto">
                <BarChart2 className="w-12 h-12 text-muted-foreground/30 mx-auto" />
                <h3 className="text-lg font-semibold">No Outcomes Recorded Yet</h3>
                <p className="text-sm text-muted-foreground">
                  Every time you buy and sell a vehicle, go back to that lead and click Record Outcome.
                  After 10+ deals the calibration dashboard will show exactly how accurate your MMR predictions are
                  and which makes, models, and sources produce the best returns.
                </p>
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>1. Find the lead in Lead Hunter or Pipeline</p>
                  <p>2. Open the lead detail view</p>
                  <p>3. Click "Record Outcome" button</p>
                  <p>4. Enter what you paid, sold for, and recon cost</p>
                </div>
                <Button variant="outline" size="sm" onClick={handleBackfill} disabled={backfilling}>
                  {backfilling ? "Backfilling..." : "Backfill MMR on Existing Leads First"}
                </Button>
              </div>
            </Card>
          )}

          {/* Deal accuracy table */}
          {!isEmpty && (
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <span className="text-sm font-medium">Deal Accuracy History</span>
                <Badge variant="secondary">{data?.recentDeals.length ?? 0} records</Badge>
              </div>
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/30">
                      <tr>
                        <th className="text-left px-4 py-2 text-muted-foreground font-medium">Vehicle</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Stamped MMR</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">You Paid</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Accuracy</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Net Profit</th>
                        <th className="text-center px-3 py-2 text-muted-foreground font-medium">Source</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {(data?.recentDeals ?? []).map((deal) => (
                        <tr key={deal.id} className="hover:bg-muted/20 transition-colors" data-testid={`row-deal-${deal.id}`}>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-foreground truncate max-w-[160px]">
                              {deal.year} {deal.make} {deal.model}
                            </div>
                            <div className="text-muted-foreground text-[10px] truncate">{deal.title}</div>
                          </td>
                          <td className="text-right px-3 py-2.5 font-mono text-emerald-400 font-semibold">
                            {deal.stampedMmr ? `$${deal.stampedMmr.toLocaleString()}` : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="text-right px-3 py-2.5 font-mono font-semibold">
                            {deal.purchasePrice ? `$${deal.purchasePrice.toLocaleString()}` : "—"}
                          </td>
                          <td className="text-right px-3 py-2.5">
                            {deal.mmrAccuracy != null ? (
                              <div className="space-y-0.5">
                                <div className={`font-bold font-mono ${AccuracyColor(deal.mmrAccuracy)}`}>
                                  {deal.mmrAccuracy}%
                                </div>
                                {deal.paidVsWholesale != null && (
                                  <div className={`text-[10px] flex items-center justify-end gap-0.5 ${deal.paidVsWholesale > 0 ? "text-emerald-400" : "text-red-400"}`}>
                                    {deal.paidVsWholesale > 0
                                      ? <><ArrowDownRight className="w-2.5 h-2.5" />{deal.paidVsWholesale}% below MMR</>
                                      : <><ArrowUpRight className="w-2.5 h-2.5" />{Math.abs(deal.paidVsWholesale)}% over MMR</>}
                                  </div>
                                )}
                              </div>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="text-right px-3 py-2.5">
                            <span className={`font-bold font-mono ${(deal.netProfit ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                              {deal.netProfit != null ? `${deal.netProfit >= 0 ? "+" : ""}$${deal.netProfit.toLocaleString()}` : "—"}
                            </span>
                          </td>
                          <td className="text-center px-3 py-2.5">
                            <SourceBadge source={deal.source} />
                          </td>
                          <td className="text-right px-3 py-2.5 text-muted-foreground">
                            {deal.outcomeDate ? new Date(deal.outcomeDate).toLocaleDateString() : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* By Make & By Source side by side */}
          {!isEmpty && data && Object.keys(data.byMake).length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* By Make */}
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b">
                  <span className="text-sm font-medium">Performance by Make</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/30">
                      <tr>
                        <th className="text-left px-4 py-2 text-muted-foreground font-medium">Make</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Deals</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Avg Profit</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">MMR Acc.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {Object.entries(data.byMake)
                        .sort(([, a], [, b]) => b.totalProfit - a.totalProfit)
                        .map(([make, stats]) => (
                          <tr key={make} className="hover:bg-muted/20">
                            <td className="px-4 py-2.5 font-medium">{make}</td>
                            <td className="text-right px-3 py-2.5 text-muted-foreground">{stats.count}</td>
                            <td className="text-right px-3 py-2.5">
                              <span className={`font-mono font-semibold ${stats.avgProfit >= 2500 ? "text-emerald-400" : stats.avgProfit >= 1000 ? "text-amber-400" : "text-red-400"}`}>
                                ${stats.avgProfit.toLocaleString()}
                              </span>
                            </td>
                            <td className={`text-right px-3 py-2.5 font-mono font-semibold ${AccuracyColor(stats.avgAccuracy || null)}`}>
                              {stats.avgAccuracy ? `${stats.avgAccuracy}%` : "—"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* By Source */}
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b">
                  <span className="text-sm font-medium">Performance by Source</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/30">
                      <tr>
                        <th className="text-left px-4 py-2 text-muted-foreground font-medium">Source</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Deals</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Avg Profit</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Total Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {Object.entries(data.bySource)
                        .sort(([, a], [, b]) => b.totalProfit - a.totalProfit)
                        .map(([src, stats]) => (
                          <tr key={src} className="hover:bg-muted/20">
                            <td className="px-4 py-2.5"><SourceBadge source={src} /></td>
                            <td className="text-right px-3 py-2.5 text-muted-foreground">{stats.count}</td>
                            <td className="text-right px-3 py-2.5">
                              <span className={`font-mono font-semibold ${stats.avgProfit >= 2500 ? "text-emerald-400" : stats.avgProfit >= 1000 ? "text-amber-400" : "text-red-400"}`}>
                                ${stats.avgProfit.toLocaleString()}
                              </span>
                            </td>
                            <td className="text-right px-3 py-2.5 font-mono text-muted-foreground">
                              ${stats.totalProfit.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* Best & Worst deals */}
          {!isEmpty && data && (data.bestDeal || data.worstDeal) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.bestDeal && (
                <Card className="p-4 space-y-2 border-emerald-500/20">
                  <div className="flex items-center gap-2">
                    <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Best Deal</span>
                  </div>
                  <div className="font-semibold truncate">{data.bestDeal.title}</div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-emerald-400 font-mono font-bold text-base">+${data.bestDeal.profit.toLocaleString()}</span>
                    {data.bestDeal.mmrAccuracy != null && (
                      <span className={`font-mono ${AccuracyColor(data.bestDeal.mmrAccuracy)}`}>{data.bestDeal.mmrAccuracy}% accuracy</span>
                    )}
                    <SourceBadge source={data.bestDeal.source} />
                  </div>
                  {data.bestDeal.purchasePrice && data.bestDeal.salePrice && (
                    <div className="text-xs text-muted-foreground">
                      Bought ${data.bestDeal.purchasePrice.toLocaleString()} → Sold ${data.bestDeal.salePrice.toLocaleString()}
                    </div>
                  )}
                </Card>
              )}
              {data.worstDeal && data.worstDeal.id !== data.bestDeal?.id && (
                <Card className="p-4 space-y-2 border-red-500/20">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Worst Deal</span>
                  </div>
                  <div className="font-semibold truncate">{data.worstDeal.title}</div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className={`font-mono font-bold text-base ${data.worstDeal.profit >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {data.worstDeal.profit >= 0 ? "+" : ""}${data.worstDeal.profit.toLocaleString()}
                    </span>
                    {data.worstDeal.mmrAccuracy != null && (
                      <span className={`font-mono ${AccuracyColor(data.worstDeal.mmrAccuracy)}`}>{data.worstDeal.mmrAccuracy}% accuracy</span>
                    )}
                    <SourceBadge source={data.worstDeal.source} />
                  </div>
                </Card>
              )}
            </div>
          )}

        </div>
      </ScrollArea>
    </div>
  );
}

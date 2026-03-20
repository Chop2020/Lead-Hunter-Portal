import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { BarChart2, TrendingUp, DollarSign, Award, AlertTriangle, CheckCircle, Target } from "lucide-react";

interface CalibrationRecord {
  id: number;
  title: string;
  make: string | null;
  model: string | null;
  year: number | null;
  mileage: number | null;
  listingPrice: number | null;
  actualPurchasePrice: number | null;
  actualSalePrice: number | null;
  actualReconCost: number | null;
  actualNetProfit: number | null;
  mmrAtTimeOfLead: number | null;
  mmrAccuracyPct: number | null;
  outcomeRecordedAt: string | null;
}

interface CalibrationData {
  records: CalibrationRecord[];
  avgAccuracy: number | null;
  totalDeals: number;
  profitableDeals: number;
  avgProfit: number | null;
}

function StatCard({ icon: Icon, label, value, sub, color }: { icon: any; label: string; value: string; sub?: string; color: string }) {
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

export default function MmrCalibration() {
  const { data, isLoading } = useQuery<CalibrationData>({
    queryKey: ["/api/mmr/calibration"],
  });

  const winRate = data && data.totalDeals > 0
    ? Math.round((data.profitableDeals / data.totalDeals) * 100)
    : null;

  return (
    <div className="flex flex-col h-full" data-testid="mmr-calibration-page">
      <div className="shrink-0 px-4 py-3 border-b flex items-center gap-2">
        <BarChart2 className="w-5 h-5 text-primary" />
        <h1 className="text-base font-bold tracking-tight">MMR Calibration Dashboard</h1>
        <Badge variant="outline" className="ml-auto text-xs">Historical Accuracy</Badge>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-5">

          {/* Summary stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-lg" />)
            ) : (
              <>
                <StatCard
                  icon={Target}
                  label="Avg MMR Accuracy"
                  value={data?.avgAccuracy != null ? `${data.avgAccuracy > 0 ? "+" : ""}${data.avgAccuracy}%` : "—"}
                  sub={data?.avgAccuracy != null ? (Math.abs(data.avgAccuracy) <= 5 ? "Very accurate" : Math.abs(data.avgAccuracy) <= 15 ? "Slightly off" : "Needs calibration") : "No data yet"}
                  color={data?.avgAccuracy != null ? (Math.abs(data.avgAccuracy) <= 5 ? "text-emerald-400" : Math.abs(data.avgAccuracy) <= 15 ? "text-amber-400" : "text-red-400") : "text-muted-foreground"}
                />
                <StatCard
                  icon={DollarSign}
                  label="Avg Deal Profit"
                  value={data?.avgProfit != null ? `$${data.avgProfit.toLocaleString()}` : "—"}
                  sub={`${data?.totalDeals ?? 0} deals recorded`}
                  color={data?.avgProfit != null && data.avgProfit >= 0 ? "text-emerald-400" : "text-red-400"}
                />
                <StatCard
                  icon={CheckCircle}
                  label="Win Rate"
                  value={winRate != null ? `${winRate}%` : "—"}
                  sub={`${data?.profitableDeals ?? 0} of ${data?.totalDeals ?? 0} profitable`}
                  color={winRate != null && winRate >= 60 ? "text-emerald-400" : winRate != null && winRate >= 40 ? "text-amber-400" : "text-red-400"}
                />
                <StatCard
                  icon={Award}
                  label="Total Deals"
                  value={String(data?.totalDeals ?? 0)}
                  sub="with outcome recorded"
                  color="text-primary"
                />
              </>
            )}
          </div>

          {/* Accuracy guide */}
          <Card className="p-4 space-y-2">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-primary" />
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">MMR Accuracy Guide</span>
            </div>
            <div className="space-y-1.5 text-xs">
              {[
                { label: "−5% to +5%", desc: "MMR is dialed in — your buy targets are reliable", color: "text-emerald-400", icon: CheckCircle },
                { label: "±5%–15%", desc: "Slight variance — adjust bid targets by 5–10%", color: "text-amber-400", icon: AlertTriangle },
                { label: "> ±15%", desc: "Significant drift — review segment or regional settings", color: "text-red-400", icon: AlertTriangle },
              ].map(r => (
                <div key={r.label} className="flex items-start gap-2">
                  <r.icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${r.color}`} />
                  <span><span className={`font-mono font-bold ${r.color}`}>{r.label}</span> · {r.desc}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Deal table */}
          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between">
              <span className="text-sm font-medium">Deal History</span>
              {data?.records && data.records.length > 0 && (
                <Badge variant="secondary">{data.records.length} records</Badge>
              )}
            </div>

            {isLoading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 rounded" />)}
              </div>
            ) : !data?.records.length ? (
              <div className="p-8 text-center">
                <BarChart2 className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="font-medium text-sm mb-1">No deals recorded yet</p>
                <p className="text-xs text-muted-foreground">Open any lead in the Lead Hunter and click "Record Outcome" to start tracking your MMR accuracy.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-muted/30">
                    <tr>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium">Vehicle</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">List $</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Bought</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Sold</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Recon</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Net Profit</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">MMR Acc.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {data.records.map((rec) => (
                      <tr key={rec.id} className="hover:bg-muted/20 transition-colors" data-testid={`row-calibration-${rec.id}`}>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-foreground truncate max-w-[160px]">
                            {rec.year} {rec.make} {rec.model}
                          </div>
                          {rec.mileage && <div className="text-muted-foreground">{rec.mileage.toLocaleString()} mi</div>}
                        </td>
                        <td className="text-right px-3 py-2.5 font-mono">
                          {rec.listingPrice ? `$${rec.listingPrice.toLocaleString()}` : "—"}
                        </td>
                        <td className="text-right px-3 py-2.5 font-mono font-semibold">
                          {rec.actualPurchasePrice ? `$${rec.actualPurchasePrice.toLocaleString()}` : "—"}
                        </td>
                        <td className="text-right px-3 py-2.5 font-mono font-semibold text-emerald-400">
                          {rec.actualSalePrice ? `$${rec.actualSalePrice.toLocaleString()}` : "—"}
                        </td>
                        <td className="text-right px-3 py-2.5 font-mono text-muted-foreground">
                          {rec.actualReconCost ? `-$${rec.actualReconCost.toLocaleString()}` : "—"}
                        </td>
                        <td className="text-right px-3 py-2.5">
                          <span className={`font-bold font-mono ${(rec.actualNetProfit ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {rec.actualNetProfit != null
                              ? `${rec.actualNetProfit >= 0 ? "+" : ""}$${rec.actualNetProfit.toLocaleString()}`
                              : "—"}
                          </span>
                        </td>
                        <td className="text-right px-3 py-2.5">
                          {rec.mmrAccuracyPct != null ? (
                            <span className={`font-bold font-mono ${Math.abs(rec.mmrAccuracyPct) <= 5 ? "text-emerald-400" : Math.abs(rec.mmrAccuracyPct) <= 15 ? "text-amber-400" : "text-red-400"}`}>
                              {rec.mmrAccuracyPct > 0 ? "+" : ""}{rec.mmrAccuracyPct}%
                            </span>
                          ) : <span className="text-muted-foreground">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </ScrollArea>
    </div>
  );
}

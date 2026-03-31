import { useState } from "react";
import { AlertTriangle, CheckCircle, Shield, RotateCcw, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface RecallBadgeProps {
  recallOpenCount: number;
  hasCriticalRecall?: boolean;
  recallMmrImpact?: number;
  "data-testid"?: string;
}

export function RecallBadge({ recallOpenCount, hasCriticalRecall, recallMmrImpact = 0, ...rest }: RecallBadgeProps) {
  if (!recallOpenCount || recallOpenCount === 0) return null;

  if (hasCriticalRecall) {
    return (
      <Badge
        variant="outline"
        className="text-[10px] px-1.5 py-0 bg-red-500/20 text-red-300 border-red-500/40 font-bold animate-pulse shrink-0"
        title={`${recallOpenCount} CRITICAL open recall(s)${recallMmrImpact > 0 ? ` — MMR -$${recallMmrImpact.toLocaleString()}` : ""}`}
        data-testid={(rest as any)["data-testid"] || "badge-recall-critical"}
      >
        <AlertTriangle className="w-2.5 h-2.5 mr-0.5 inline" />
        CRITICAL RECALL
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className="text-[10px] px-1.5 py-0 bg-amber-500/20 text-amber-300 border-amber-500/30 font-bold shrink-0"
      title={`${recallOpenCount} open recall(s)${recallMmrImpact > 0 ? ` — MMR -$${recallMmrImpact.toLocaleString()}` : ""}`}
      data-testid={(rest as any)["data-testid"] || "badge-recall-open"}
    >
      <AlertTriangle className="w-2.5 h-2.5 mr-0.5 inline" />
      {recallOpenCount} Open Recall{recallOpenCount > 1 ? "s" : ""}
    </Badge>
  );
}

interface RecallCardProps {
  recallCount?: number;
  recallOpenCount: number;
  recallCriticalCount: number;
  recallCompletedCount: number;
  recallSummary?: string | null;
  recallCheckedAt?: string | null;
  recallMmrImpact?: number;
  hasCriticalRecall?: boolean;
  vin?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | string | null;
  onRefresh?: () => void;
  refreshing?: boolean;
  loading?: boolean;
}

export function RecallCard({
  recallOpenCount, recallCriticalCount, recallCompletedCount,
  recallSummary, recallCheckedAt, recallMmrImpact = 0, hasCriticalRecall,
  vin, make, model, year, onRefresh, refreshing, loading,
}: RecallCardProps) {
  const [expandedRecall, setExpandedRecall] = useState<number | null>(null);

  let parsedRecalls: any[] = [];
  try {
    parsedRecalls = typeof recallSummary === "string" ? JSON.parse(recallSummary) : recallSummary || [];
  } catch {}

  const totalCount = recallOpenCount + recallCompletedCount;

  const borderClass =
    (hasCriticalRecall || recallCriticalCount > 0) ? "border-red-500/30 bg-red-500/5" :
    recallOpenCount > 0                            ? "border-amber-500/30 bg-amber-500/5" :
    totalCount > 0                                 ? "border-emerald-500/20 bg-emerald-500/5" :
    "border-border bg-muted/10";

  if (loading) {
    return (
      <div className="rounded-md border border-border bg-muted/10 p-3 flex items-center gap-2" data-testid="card-recall-loading">
        <Shield className="w-4 h-4 text-muted-foreground animate-pulse" />
        <span className="text-xs text-muted-foreground">Checking recall & safety status…</span>
        <Loader2 className="w-3 h-3 ml-auto animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className={`rounded-md border p-3 space-y-3 ${borderClass}`} data-testid="card-recall-safety">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className={`w-4 h-4 ${(hasCriticalRecall || recallCriticalCount > 0) ? "text-red-400" : recallOpenCount > 0 ? "text-amber-400" : "text-emerald-400"}`} />
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Recall &amp; Safety Status
          </span>
        </div>
        <div className="flex items-center gap-2">
          {recallCheckedAt && (
            <span className="text-[10px] text-muted-foreground">
              {new Date(recallCheckedAt).toLocaleDateString()}
            </span>
          )}
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
              data-testid="button-recheck-recalls"
            >
              {refreshing ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
              {refreshing ? "Checking…" : "Re-check"}
            </button>
          )}
        </div>
      </div>

      {totalCount === 0 ? (
        <div className="flex items-center gap-2 text-sm text-emerald-400">
          <CheckCircle className="w-4 h-4" />
          <span>No recalls on record</span>
          {!vin && (
            <span className="text-xs text-muted-foreground">(make/model lookup — VIN more accurate)</span>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { label: "Open Recalls", val: recallOpenCount, color: recallOpenCount > 0 ? ((hasCriticalRecall || recallCriticalCount > 0) ? "text-red-400" : "text-amber-400") : "text-emerald-400" },
            { label: "Critical", val: recallCriticalCount, color: recallCriticalCount > 0 ? "text-red-400" : "text-muted-foreground" },
            { label: "Completed", val: recallCompletedCount, color: "text-emerald-400" },
          ].map(item => (
            <div key={item.label} className="rounded bg-background/40 p-2">
              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{item.label}</div>
              <div className={`text-lg font-bold font-mono ${item.color}`}>{item.val}</div>
            </div>
          ))}
        </div>
      )}

      {recallMmrImpact > 0 && (
        <div className="flex items-center justify-between text-xs border-t border-white/10 pt-2">
          <span className="text-muted-foreground">MMR deduction applied:</span>
          <span className="font-bold text-red-400 font-mono">
            -${recallMmrImpact.toLocaleString()} from wholesale value
          </span>
        </div>
      )}

      {parsedRecalls.length > 0 && (
        <div className="space-y-2 border-t border-white/10 pt-2">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
            {recallOpenCount > 0 ? "Open Recalls" : "All Recalls"}
          </p>
          {parsedRecalls
            .sort((a, b) => {
              if (a.severity === "critical" && b.severity !== "critical") return -1;
              if (!a.completed && b.completed) return -1;
              return 0;
            })
            .slice(0, 5)
            .map((recall, i) => (
              <div
                key={i}
                className={`rounded border p-2 space-y-1 cursor-pointer transition-all ${
                  !recall.completed && recall.severity === "critical"
                    ? "border-red-500/30 bg-red-500/5"
                    : !recall.completed
                    ? "border-amber-500/20 bg-amber-500/5"
                    : "border-emerald-500/20 bg-emerald-500/5"
                }`}
                onClick={() => setExpandedRecall(expandedRecall === i ? null : i)}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${recall.severity === "critical" ? "text-red-300" : "text-amber-300"}`}>
                    {recall.component || "Unknown Component"}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {recall.severity && (
                      <span className={`text-[10px] px-1.5 rounded border font-bold uppercase ${
                        recall.severity === "critical"
                          ? "text-red-300 border-red-500/40 bg-red-500/10"
                          : recall.severity === "moderate"
                          ? "text-orange-300 border-orange-500/40 bg-orange-500/10"
                          : "text-sky-300 border-sky-500/40 bg-sky-500/10"
                      }`}>
                        {recall.severity === "critical" ? "Critical"
                         : recall.severity === "moderate" ? "Moderate"
                         : "Minor"}
                      </span>
                    )}
                    <span className={`text-[10px] px-1.5 rounded border font-medium ${
                      recall.completed
                        ? "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"
                        : "text-red-300 border-red-500/30 bg-red-500/10"
                    }`}>
                      {recall.completed ? "✓ Done" : "OPEN"}
                    </span>
                  </div>
                </div>
                {recall.summary && (
                  <p className="text-[10px] text-muted-foreground leading-relaxed">
                    {expandedRecall === i
                      ? recall.summary
                      : recall.summary.length > 150
                      ? recall.summary.slice(0, 150) + "…"
                      : recall.summary
                    }
                  </p>
                )}

                {/* Campaign number + expand indicator */}
                <div className="flex items-center justify-between">
                  {recall.campaignNumber && (
                    <p className="text-[10px] text-muted-foreground/50">
                      Campaign: {recall.campaignNumber}
                    </p>
                  )}
                  <span className="text-[10px] text-muted-foreground/50 ml-auto">
                    {expandedRecall === i ? "▲ less" : "▼ more"}
                  </span>
                </div>

                {/* Expanded detail section */}
                {expandedRecall === i && (
                  <div className="mt-2 pt-2 border-t border-border/40 space-y-2">

                    {/* REMEDY — shown first and prominent */}
                    {recall.remedy && (
                      <div className="rounded border border-emerald-500/30 bg-emerald-500/10 p-2">
                        <p className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                          ✓ Fix / Remedy
                        </p>
                        <p className="text-[10px] text-emerald-300/80 leading-relaxed">
                          {recall.remedy}
                        </p>
                      </div>
                    )}

                    {/* Consequence */}
                    {recall.consequence && (
                      <div>
                        <p className="text-[10px] font-semibold text-red-400/70 uppercase tracking-wider mb-0.5">
                          Consequence
                        </p>
                        <p className="text-[10px] text-muted-foreground leading-relaxed">
                          {recall.consequence}
                        </p>
                      </div>
                    )}

                    {/* Full description */}
                    {recall.description && recall.description !== recall.summary && (
                      <div>
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider mb-0.5">
                          Description
                        </p>
                        <p className="text-[10px] text-muted-foreground leading-relaxed">
                          {recall.description}
                        </p>
                      </div>
                    )}

                    {/* NHTSA link */}
                    {recall.campaignNumber && (
                      <a
                        href={`https://www.nhtsa.gov/vehicle/recalls#${recall.campaignNumber}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="text-[10px] text-primary hover:underline flex items-center gap-1"
                      >
                        View on NHTSA.gov →
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          {parsedRecalls.length > 5 && (
            <p className="text-[10px] text-muted-foreground text-center">
              +{parsedRecalls.length - 5} more recalls — check NHTSA.gov for full list
            </p>
          )}
        </div>
      )}

      {(vin || (make && model && year)) && (
        <div className="flex gap-3 text-xs border-t border-white/10 pt-2">
          {vin && (
            <a href={`https://www.nhtsa.gov/vehicle/${vin}`} target="_blank" rel="noreferrer"
              className="text-primary hover:underline flex items-center gap-0.5">
              NHTSA full report ↗
            </a>
          )}
          {make && model && year && (
            <a href="https://www.nhtsa.gov/vehicle-safety/recalls#recalls-by-vehicle" target="_blank" rel="noreferrer"
              className="text-primary hover:underline flex items-center gap-0.5">
              Search by make/model ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function RecallInline({ recallOpenCount, recallCriticalCount, recallMmrImpact }: {
  recallOpenCount: number;
  recallCriticalCount: number;
  recallMmrImpact: number;
}) {
  if (!recallOpenCount || recallOpenCount === 0) return null;
  return (
    <span className={`text-[10px] font-bold ${recallCriticalCount > 0 ? "text-red-400" : "text-amber-400"}`}>
      {recallCriticalCount > 0
        ? `⚠ ${recallCriticalCount} CRITICAL RECALL`
        : `⚠ ${recallOpenCount} recall${recallOpenCount > 1 ? "s" : ""}`}
      {recallMmrImpact > 0 && (
        <span className="font-normal text-muted-foreground ml-1">(-${recallMmrImpact.toLocaleString()})</span>
      )}
    </span>
  );
}

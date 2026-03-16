
/**
 * MarginMeter — Deal Heat Visual Indicator
 *
 * Calculates deal heat: percentage = (buyPrice / retailValue) * 100
 *
 * Color zones (standard):
 *   < 70%  → #27ae60 Emerald Green  "🎯 SNIPER DEAL"
 *   70–78% → #f1c40f Sun Yellow     "⚖️ TIGHT MARGIN"
 *   > 78%  → #e74c3c Alizarin Red   "❌ OVERPRICED"
 *
 * CLASSIC override: green zone extends to 80% (enthusiast margins are wider):
 *   < 80%  → #27ae60 Emerald Green  "🎯 SNIPER DEAL"
 *   80–88% → #f1c40f Sun Yellow     "⚖️ TIGHT MARGIN"
 *   > 88%  → #e74c3c Alizarin Red   "❌ OVERPRICED"
 *
 * Fixed white vertical notch always at 70% — the universal Target Buy marker.
 */

export function calculateDealHeat(buyPrice: number, retailValue: number): number {
  if (!retailValue || retailValue === 0) return 0;
  return Math.min(100, (buyPrice / retailValue) * 100);
}

type Zone = {
  color: string;
  label: string;
};

function getZone(pct: number, isClassic: boolean): Zone {
  const greenCeiling = isClassic ? 80 : 70;
  const yellowCeiling = isClassic ? 88 : 78;

  if (pct < greenCeiling) return { color: "#27ae60", label: "🎯 SNIPER DEAL" };
  if (pct <= yellowCeiling) return { color: "#f1c40f", label: "⚖️ TIGHT MARGIN" };
  return { color: "#e74c3c", label: "❌ OVERPRICED" };
}

interface MarginMeterProps {
  buyPrice: number;
  retailValue: number;
  isClassic?: boolean;
  compact?: boolean;
}

export function MarginMeter({
  buyPrice,
  retailValue,
  isClassic = false,
  compact = false,
}: MarginMeterProps) {
  if (!buyPrice || !retailValue || retailValue === 0) return null;

  const pct = calculateDealHeat(buyPrice, retailValue);
  const score = Math.round(pct);
  const zone = getZone(pct, isClassic);

  return (
    <div className="w-full select-none" data-testid={`margin-meter-${buyPrice}`}>
      {!compact && (
        <div className="flex items-center justify-between mb-1">
          <span className="text-[9px] text-muted-foreground uppercase tracking-wider font-medium">
            Margin Meter
          </span>
          <span
            className="text-[10px] font-bold tabular-nums"
            style={{ color: zone.color }}
          >
            {score}%
          </span>
        </div>
      )}

      {/* Progress bar */}
      <div className="relative h-2 w-full rounded-full overflow-visible bg-white/10">
        {/* Filled portion */}
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${score}%`, backgroundColor: zone.color }}
        />
        {/* Fixed white notch at 70% — universal Target Buy marker */}
        <div
          className="absolute top-0 h-full w-[2px] bg-white shadow-[0_0_4px_rgba(255,255,255,0.9)]"
          style={{ left: "70%" }}
          title="Target Buy @ 70%"
        />
      </div>

      {/* Bottom label row */}
      <div className="flex items-center justify-between mt-0.5">
        <span
          className="text-[8px] font-bold leading-none"
          style={{ color: zone.color }}
        >
          {zone.label}
        </span>
        {compact ? (
          <span className="text-[8px] tabular-nums text-muted-foreground/40">
            {score}%<span className="text-muted-foreground/30">/{isClassic ? 80 : 70}%</span>
          </span>
        ) : (
          <span className="text-[8px] text-muted-foreground/50">
            {isClassic ? "🏆 Classic · Sniper @80%" : "Target Buy @70%"}
          </span>
        )}
      </div>
    </div>
  );
}

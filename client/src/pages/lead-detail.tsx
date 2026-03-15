import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ArrowLeft,
  Camera,
  TrendingDown,
  DollarSign,
  Wrench,
  Truck,
  Calculator,
  MessageSquare,
  Clock,
  Send,
  Trash2,
  ImageOff,
  FileText,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Info,
  Paintbrush,
  CircleDot,
  Eye,
  EyeOff,
  Sparkles,
  RefreshCw,
  Pencil,
  Check,
  X,
  MapPin,
  BarChart2,
  Trophy,
  Star,
  Gavel,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface LeadData {
  id: number;
  title: string;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  vin: string | null;
  mileage: number | null;
  price: number | null;
  source: string;
  photos: string[] | null;
  estimateHigh: number | null;
  estimateLow: number | null;
  marketValue: number | null;
  retailCeiling: number | null;
  adjMmrManual: number | null;
  sellerName: string | null;
  sellerPhone: string | null;
  sellerEmail: string | null;
  exteriorColor: string | null;
  interiorColor: string | null;
  engine: string | null;
  transmission: string | null;
  driveType: string | null;
  fuelType: string | null;
  pipelineStatus: string | null;
  isHot: number;
  deductions: string | null;
  aiDamageFindings: string | null;
  imageUrl: string | null;
  listingPhotos: string[] | null;
  listingUrl: string | null;
  createdAt: string;
  valuationTier: string | null;
  classicConsensusValue: number | null;
  classicEnthusiastValue: number | null;
  classicAuctionAvg: number | null;
}

interface ProfitGuard {
  bestInstantExit: number;
  purchasePrice: number;
  reconBuffer: number;
  transportFee: number;
  finalNetProfit: number;
}

interface DepreciationData {
  msrp: number;
  curve: { age: number; year: number; value: number }[];
  currentValue: number;
  vehicleAge: number;
}

interface LeadDetailResponse {
  lead: LeadData;
  profitGuard: ProfitGuard;
  depreciation: DepreciationData;
}

interface LeadNote {
  id: number;
  leadId: number;
  note: string;
  followUpDate: string | null;
  followUpCompleted: number;
  createdAt: string;
}

interface RecallItem {
  campaignNumber: string | null;
  component: string | null;
  summary: string | null;
  consequence: string | null;
  remedy: string | null;
  reportDate: string | null;
  manufacturer: string | null;
  severity: "Critical" | "Standard" | "Information";
}

interface RecallsResponse {
  recalls: RecallItem[];
  critical: RecallItem[];
  standard: RecallItem[];
  information: RecallItem[];
  totalCount: number;
}

interface DeductionItem {
  key: string;
  label: string;
  amount: number;
  category: "mechanical" | "cosmetic";
}

interface AiFinding {
  position: string;
  issues: string[];
}

interface AiDamageData {
  photoPositions?: string[];
  findings?: AiFinding[] | null;
  analyzedAt?: string;
}

interface CityPricePoint {
  city: string;
  avgPrice: number;
  count: number;
  minPrice: number;
  maxPrice: number;
}

interface LocalPulseData {
  localAnchor: number | null;
  avgSoldPrice: number | null;
  sampleSize: number;
  byCity: CityPricePoint[];
  priceMin?: number;
  priceMax?: number;
  message?: string;
}

interface ConsensusValuation {
  sources: {
    a: { label: string; value: number; sampleSize: number; status: "live" | "estimated" };
    b: { label: string; value: number; status: "estimated" };
    c: { label: string; value: number; status: "estimated" };
  };
  rawAverage: number;
  regionalCorrection: number;
  consensusValue: number;
  localDealerAvg: number;
  safeBuyOffer: number;
  marginPct: number;
  noMarginAlert: boolean;
  costs: { recon: number; transport: number; targetProfit: number };
}

function RegionalHeatMap({ data, vehicleName }: { data: LocalPulseData; vehicleName: string }) {
  if (!data.avgSoldPrice || data.sampleSize === 0) {
    return (
      <Card className="p-5 border-dashed">
        <div className="flex items-center gap-2 mb-1">
          <MapPin className="w-4 h-4 text-muted-foreground/50" />
          <span className="text-sm font-semibold text-muted-foreground">Regional Market — No Data</span>
        </div>
        <p className="text-xs text-muted-foreground/60 ml-6">
          {data.message || "No local sales found for this vehicle in the FL region."}
        </p>
      </Card>
    );
  }

  const maxBar = Math.max(...(data.byCity.length > 0 ? data.byCity.map(c => c.avgPrice) : [data.avgSoldPrice]));
  const overallAvg = data.avgSoldPrice;

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Regional Price Heat Map
          </span>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">FL Avg</p>
          <p className="text-base font-bold text-blue-400">{formatCurrency(overallAvg)}</p>
          <p className="text-[10px] text-muted-foreground/60">{data.sampleSize} sale{data.sampleSize !== 1 ? "s" : ""}</p>
        </div>
      </div>

      {data.byCity.length > 0 ? (
        <div className="space-y-2.5">
          {data.byCity.map((c, i) => {
            const barPct = Math.round((c.avgPrice / maxBar) * 100);
            const isAboveAvg = c.avgPrice >= overallAvg;
            const barColor = isAboveAvg ? "bg-green-500/70" : "bg-orange-500/60";
            const textColor = isAboveAvg ? "text-green-400" : "text-orange-400";
            return (
              <div key={c.city} className="group" data-testid={`heatmap-city-${i}`}>
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3 h-3 text-muted-foreground/50 shrink-0" />
                    <span className="text-xs font-medium text-foreground/90 truncate max-w-[120px]">{c.city}</span>
                    <span className="text-[10px] text-muted-foreground/50">({c.count})</span>
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-bold ${textColor}`}>{formatCurrency(c.avgPrice)}</span>
                    {c.minPrice !== c.maxPrice && (
                      <span className="text-[9px] text-muted-foreground/50 ml-1">
                        {formatCurrency(c.minPrice)}–{formatCurrency(c.maxPrice)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full bg-muted/30 rounded-full h-2 relative">
                  <div
                    className={`${barColor} h-2 rounded-full transition-all duration-500`}
                    style={{ width: `${barPct}%` }}
                  />
                  <div
                    className="absolute top-0 h-2 border-r-2 border-blue-400/60 border-dashed"
                    style={{ left: `${Math.round((overallAvg / maxBar) * 100)}%` }}
                    title={`FL Avg: ${formatCurrency(overallAvg)}`}
                  />
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-muted-foreground/50 pt-1 flex items-center gap-1">
            <span className="inline-block w-4 border-t-2 border-dashed border-blue-400/60" /> = FL Average
            · <span className="inline-block w-3 h-2 rounded bg-green-500/70" /> Above avg
            · <span className="inline-block w-3 h-2 rounded bg-orange-500/60" /> Below avg
          </p>
        </div>
      ) : (
        <div className="text-center py-3">
          <p className="text-sm font-bold text-blue-400">{formatCurrency(overallAvg)}</p>
          <p className="text-xs text-muted-foreground/60">avg across {data.sampleSize} FL sales</p>
          {data.priceMin && data.priceMax && (
            <p className="text-[10px] text-muted-foreground/50 mt-0.5">
              Range: {formatCurrency(data.priceMin)} – {formatCurrency(data.priceMax)}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 pt-3 border-t border-border/50 flex items-center justify-between">
        <p className="text-[10px] text-muted-foreground/60">
          <span className="font-semibold text-muted-foreground">Local Cash Anchor:</span> {formatCurrency(data.localAnchor)}
        </p>
        <p className="text-[10px] text-muted-foreground/50">MarketCheck · Central FL</p>
      </div>
    </Card>
  );
}

const DEDUCTION_OPTIONS: DeductionItem[] = [
  { key: "tires", label: "Tires", amount: 800, category: "mechanical" },
  { key: "brakes", label: "Brakes", amount: 400, category: "mechanical" },
  { key: "ac_service", label: "AC Service", amount: 600, category: "mechanical" },
  { key: "paint_panel", label: "Paint Panel", amount: 250, category: "cosmetic" },
  { key: "full_detail", label: "Full Detail", amount: 150, category: "cosmetic" },
];

function mapIssueToDeductionKey(issue: string): string | null {
  const lower = issue.toLowerCase();
  if (lower.includes("scratch") || lower.includes("dent") || lower.includes("rust") ||
      lower.includes("faded") || lower.includes("paint") || lower.includes("clearcoat") ||
      lower.includes("oxidation") || lower.includes("chip") || lower.includes("cracked bumper") ||
      lower.includes("body damage") || lower.includes("collision") || lower.includes("ding")) {
    return "paint_panel";
  }
  if (lower.includes("seat") || lower.includes("carpet") || lower.includes("interior wear") ||
      lower.includes("stain") || lower.includes("dashboard") || lower.includes("console") ||
      lower.includes("torn") || lower.includes("ripped") || lower.includes("dirty interior")) {
    return "full_detail";
  }
  if (lower.includes("tire") || lower.includes("tyre") || lower.includes("bald") || lower.includes("flat")) {
    return "tires";
  }
  if (lower.includes("brake")) return "brakes";
  if (lower.includes("ac ") || lower.includes("a/c") || lower.includes("air condition") || lower.includes("hvac")) {
    return "ac_service";
  }
  return null;
}

function formatCurrency(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function timeAgo(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function DepreciationGraph({
  data, vehicleYear, retailValue, wholesaleValue, adjustedBuy,
}: {
  data: DepreciationData;
  vehicleYear: number;
  retailValue?: number;
  wholesaleValue?: number;
  adjustedBuy?: number;
}) {
  const maxVal = data.msrp;
  const graphHeight = 240;
  const graphWidth = 500;
  const padding = { top: 28, right: 20, bottom: 44, left: 60 };
  const plotW = graphWidth - padding.left - padding.right;
  const plotH = graphHeight - padding.top - padding.bottom;

  const valToY = (val: number) => padding.top + (1 - Math.min(val, maxVal) / maxVal) * plotH;

  const points = data.curve.map((pt, i) => {
    const displayYear = vehicleYear + pt.age;
    const x = padding.left + (i / (data.curve.length - 1)) * plotW;
    const y = valToY(pt.value);
    return { x, y, age: pt.age, year: displayYear, value: pt.value };
  });

  const todayPoint = points.find(p => p.age === data.vehicleAge);
  const todayIndex = data.vehicleAge;

  const historyD = points.slice(0, todayIndex + 1).map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const futureD = todayPoint
    ? points.slice(todayIndex).map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
    : "";

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(frac => ({
    value: Math.round(maxVal * frac),
    y: padding.top + (1 - frac) * plotH,
  }));

  const labelPoints = points.filter((p, i) => i === 0 || i % 3 === 0 || p.age === data.vehicleAge || i === points.length - 1);

  const xLeft = padding.left;
  const xRight = graphWidth - padding.right;

  const refLine = (val: number | undefined, color: string, label: string, labelAnchor: "start" | "end" = "end") => {
    if (!val || val <= 0 || val > maxVal) return null;
    const y = valToY(val);
    return (
      <g key={label}>
        <line x1={xLeft} y1={y} x2={xRight} y2={y} stroke={color} strokeWidth="1.5" strokeDasharray="6,4" strokeOpacity={0.85} />
        <rect
          x={labelAnchor === "end" ? xLeft : xRight - 52}
          y={y - 9}
          width={52} height={14} rx="2"
          fill={color} fillOpacity={0.15}
        />
        <text
          x={labelAnchor === "end" ? xLeft + 3 : xRight - 2}
          y={y + 1}
          textAnchor={labelAnchor === "end" ? "start" : "end"}
          fontSize="8" fill={color} fontWeight="bold"
        >
          {label} ${(val / 1000).toFixed(1)}K
        </text>
      </g>
    );
  };

  return (
    <svg viewBox={`0 0 ${graphWidth} ${graphHeight}`} className="w-full h-auto" data-testid="svg-depreciation-graph">
      <defs>
        <linearGradient id="depGradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22c55e" />
          <stop offset="40%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#ef4444" />
        </linearGradient>
      </defs>

      {/* Grid lines + Y labels */}
      {yTicks.map(tick => (
        <g key={tick.value}>
          <line x1={padding.left} y1={tick.y} x2={graphWidth - padding.right} y2={tick.y} stroke="currentColor" strokeOpacity={0.08} strokeDasharray="3,3" />
          <text x={padding.left - 6} y={tick.y + 4} textAnchor="end" className="fill-muted-foreground" fontSize="9">
            ${(tick.value / 1000).toFixed(0)}K
          </text>
        </g>
      ))}

      {/* X-axis year labels */}
      {labelPoints.map(p => (
        <text key={p.year} x={p.x} y={graphHeight - 6} textAnchor="middle" className="fill-muted-foreground" fontSize="9">{p.year}</text>
      ))}

      {/* PROJECTED label */}
      {todayPoint && todayIndex < points.length - 1 && (
        <text x={(todayPoint.x + xRight) / 2} y={padding.top - 10} textAnchor="middle" fontSize="8" fill="#6b7280" fontStyle="italic">← projected →</text>
      )}

      {/* Reference lines: retail, wholesale, adjusted buy */}
      {refLine(retailValue, "#22c55e", "RETAIL", "start")}
      {refLine(wholesaleValue, "#60a5fa", "WHOLESALE", "end")}
      {refLine(adjustedBuy, "#f97316", "BUY MAX", "start")}

      {/* Historical curve */}
      {historyD && <path d={historyD} fill="none" stroke="url(#depGradient)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

      {/* Future projection */}
      {futureD && <path d={futureD} fill="none" stroke="#ef4444" strokeOpacity={0.4} strokeWidth="1.5" strokeDasharray="5,4" strokeLinecap="round" />}

      <text x={padding.left + 2} y={padding.top - 10} textAnchor="start" fontSize="8" fill="#22c55e" fontWeight="bold">NEW</text>

      {/* TODAY marker */}
      {todayPoint && (
        <>
          <line x1={todayPoint.x} y1={padding.top} x2={todayPoint.x} y2={padding.top + plotH} stroke="#f97316" strokeWidth="1" strokeDasharray="4,3" strokeOpacity={0.5} />
          <circle cx={todayPoint.x} cy={todayPoint.y} r="6" fill="#f97316" stroke="white" strokeWidth="2" />
          <rect x={todayPoint.x - 34} y={todayPoint.y - 24} width="68" height="16" rx="3" fill="#f97316" />
          <text x={todayPoint.x} y={todayPoint.y - 13} textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">
            TODAY · ${(todayPoint.value / 1000).toFixed(1)}K
          </text>
        </>
      )}
    </svg>
  );
}

function InteractiveStrategySyncSection({
  depreciation, profitGuard, vehicleYear,
}: {
  depreciation: DepreciationData;
  profitGuard: ProfitGuard;
  vehicleYear: number;
}) {
  const retailValue = profitGuard.bestInstantExit || depreciation.currentValue;
  const baseCosts = profitGuard.reconBuffer + profitGuard.transportFee;

  const [deductions, setDeductions] = useState({
    mechanical: profitGuard.reconBuffer,
    body: 0,
    interior: 0,
    tires: 0,
    transport: profitGuard.transportFee,
    other: 0,
  });

  const setField = (key: keyof typeof deductions, raw: string) => {
    const val = parseFloat(raw) || 0;
    setDeductions(prev => ({ ...prev, [key]: val }));
  };

  const totalDeductions = Object.values(deductions).reduce((a, b) => a + b, 0);
  const wholesaleValue = Math.round(retailValue * 0.82);
  const adjustedBuy = Math.max(0, profitGuard.purchasePrice + baseCosts - totalDeductions);
  const projectedProfit = retailValue - totalDeductions - adjustedBuy;

  const deductionRows: { key: keyof typeof deductions; label: string; icon: string }[] = [
    { key: "mechanical", label: "Mechanical / Recon", icon: "🔧" },
    { key: "body",       label: "Body & Paint",        icon: "🎨" },
    { key: "interior",   label: "Interior",             icon: "🪑" },
    { key: "tires",      label: "Tires & Wheels",       icon: "⚙️" },
    { key: "transport",  label: "Transport / Tow",       icon: "🚛" },
    { key: "other",      label: "Other",                icon: "📋" },
  ];

  return (
    <Card className="p-5 space-y-5">
      {/* Header stats */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">Original MSRP</p>
          <p className="text-lg font-bold" data-testid="text-msrp">{formatCurrency(depreciation.msrp)}</p>
        </div>
        <div className="text-center">
          <p className="text-xs text-muted-foreground">Depreciated Value</p>
          <p className="text-lg font-bold text-orange-400" data-testid="text-current-dep-value">{formatCurrency(depreciation.currentValue)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Vehicle Age</p>
          <p className="text-lg font-bold" data-testid="text-vehicle-age">{depreciation.vehicleAge} yrs</p>
        </div>
      </div>

      {/* Enhanced graph */}
      <DepreciationGraph
        data={depreciation}
        vehicleYear={vehicleYear}
        retailValue={retailValue}
        wholesaleValue={wholesaleValue}
        adjustedBuy={adjustedBuy}
      />

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" /> Low Dep.</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500" /> Moderate</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> High Dep.</span>
        <span className="flex items-center gap-1"><span className="inline-block w-6 border-t-2 border-dashed border-green-500" /> Retail</span>
        <span className="flex items-center gap-1"><span className="inline-block w-6 border-t-2 border-dashed border-blue-400" /> Wholesale</span>
        <span className="flex items-center gap-1"><span className="inline-block w-6 border-t-2 border-dashed border-orange-400" /> Buy Max</span>
      </div>

      {/* Interactive deductions */}
      <div className="border-t border-border/50 pt-4 space-y-3">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <span>⚖️</span> Deal Calculator — Enter Costs &amp; Deductions
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {deductionRows.map(row => (
            <div key={row.key} className="flex items-center gap-2 bg-muted/30 rounded-lg px-3 py-2">
              <span className="text-base w-5 shrink-0">{row.icon}</span>
              <label className="text-xs text-muted-foreground flex-1 min-w-0 truncate">{row.label}</label>
              <div className="relative shrink-0">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">$</span>
                <input
                  type="number"
                  min={0}
                  value={deductions[row.key] || ""}
                  onChange={e => setField(row.key, e.target.value)}
                  placeholder="0"
                  data-testid={`input-deduction-${row.key}`}
                  className="w-24 pl-5 pr-2 py-1 text-sm text-right rounded border border-border bg-background focus:outline-none focus:ring-1 focus:ring-orange-500/50"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Summary row */}
        <div className="rounded-xl border border-border bg-card p-4 mt-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Retail Value</p>
              <p className="text-base font-bold text-green-400" data-testid="text-retail-value">{formatCurrency(retailValue)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Wholesale Value</p>
              <p className="text-base font-bold text-blue-400" data-testid="text-wholesale-value">{formatCurrency(wholesaleValue)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Total Deductions</p>
              <p className="text-base font-bold text-red-400" data-testid="text-total-deductions">{formatCurrency(totalDeductions)}</p>
            </div>
            <div className="bg-orange-500/10 rounded-lg px-2 py-1 border border-orange-500/30">
              <p className="text-[10px] uppercase tracking-wider text-orange-400 mb-1 font-bold">Max Buy Price</p>
              <p className="text-xl font-bold text-orange-400" data-testid="text-adjusted-buy">{formatCurrency(adjustedBuy)}</p>
              <p className="text-[9px] text-muted-foreground mt-0.5">
                {projectedProfit >= 0 ? `~${formatCurrency(projectedProfit)} projected profit` : "⚠️ Deal underwater"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  if (severity === "Critical") return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-400 uppercase tracking-wider" data-testid="badge-severity-critical">
      <ShieldAlert className="w-3 h-3" /> Critical
    </span>
  );
  if (severity === "Information") return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/20 text-blue-400 uppercase tracking-wider" data-testid="badge-severity-info">
      <Info className="w-3 h-3" /> Info
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-400 uppercase tracking-wider" data-testid="badge-severity-standard">
      <AlertTriangle className="w-3 h-3" /> Standard
    </span>
  );
}

export default function LeadDetail() {
  const [, params] = useRoute("/lead/:id");
  const leadId = params?.id;
  const { toast } = useToast();
  const [noteText, setNoteText] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState(0);
  const [checkedDeductions, setCheckedDeductions] = useState<Record<string, boolean>>({});
  const [aiOverrides, setAiOverrides] = useState<Record<string, boolean>>({});
  const [deductionsLoaded, setDeductionsLoaded] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const { data, isLoading, refetch: refetchLead } = useQuery<LeadDetailResponse>({
    queryKey: ["/api/leads", leadId],
    enabled: !!leadId,
  });

  const { data: notes = [], isLoading: notesLoading } = useQuery<LeadNote[]>({
    queryKey: ["/api/leads", leadId, "notes"],
    enabled: !!leadId,
  });

  const vin = data?.lead?.vin;
  const { data: recallsData, isLoading: recallsLoading } = useQuery<RecallsResponse>({
    queryKey: ["/api/recalls", vin],
    enabled: !!vin && vin.length >= 11,
  });

  const lead0 = data?.lead;
  const { data: localPulse, isLoading: pulseLoading } = useQuery<LocalPulseData>({
    queryKey: ["/api/local-pulse", lead0?.make, lead0?.model, lead0?.year],
    enabled: !!(lead0?.make && lead0?.model),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (lead0?.make) params.set("make", lead0.make);
      if (lead0?.model) params.set("model", lead0.model);
      if (lead0?.year) params.set("year", String(lead0.year));
      const res = await fetch(`/api/local-pulse?${params.toString()}`);
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: consensusData, isLoading: consensusLoading } = useQuery<ConsensusValuation>({
    queryKey: ["/api/consensus-valuation", lead0?.make, lead0?.model, lead0?.year, lead0?.mileage],
    enabled: !!(lead0?.make && lead0?.model && lead0?.year),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (lead0?.make) params.set("make", lead0.make);
      if (lead0?.model) params.set("model", lead0.model);
      if (lead0?.year) params.set("year", String(lead0.year));
      if (lead0?.mileage) params.set("mileage", String(lead0.mileage));
      const res = await fetch(`/api/consensus-valuation?${params.toString()}`);
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });

  const [editMode, setEditMode] = useState(false);
  const [editFields, setEditFields] = useState<{
    year: string; make: string; model: string; trim: string;
    mileage: string; vin: string; price: string;
    exteriorColor: string; interiorColor: string;
  }>({ year: "", make: "", model: "", trim: "", mileage: "", vin: "", price: "", exteriorColor: "", interiorColor: "" });

  const openEditMode = useCallback(() => {
    const l = data?.lead;
    if (!l) return;
    setEditFields({
      year: l.year ? String(l.year) : "",
      make: l.make || "",
      model: l.model || "",
      trim: l.trim || "",
      mileage: l.mileage ? String(l.mileage) : "",
      vin: l.vin || "",
      price: l.price ? String(l.price) : "",
      exteriorColor: l.exteriorColor || "",
      interiorColor: l.interiorColor || "",
    });
    setEditMode(true);
  }, [data?.lead]);

  const saveLeadMutation = useMutation({
    mutationFn: async (fields: typeof editFields) => {
      const payload: Record<string, any> = {};
      if (fields.year) payload.year = parseInt(fields.year);
      if (fields.make) payload.make = fields.make.trim();
      if (fields.model) payload.model = fields.model.trim();
      payload.trim = fields.trim.trim() || null;
      payload.mileage = fields.mileage ? parseInt(fields.mileage) : null;
      payload.vin = fields.vin.trim() || null;
      payload.price = fields.price ? parseFloat(fields.price) : null;
      payload.exteriorColor = fields.exteriorColor.trim() || null;
      payload.interiorColor = fields.interiorColor.trim() || null;
      return apiRequest("PATCH", `/api/leads/${leadId}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId] });
      queryClient.invalidateQueries({ queryKey: ["/api/local-pulse"] });
      setEditMode(false);
      toast({ title: "Vehicle details updated", description: "All values have been recalculated." });
    },
    onError: (err: any) => {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    },
  });

  const vinDecodeAttempted = useRef(false);
  useEffect(() => {
    const lead = data?.lead;
    if (!lead || vinDecodeAttempted.current) return;
    const hasVin = lead.vin && /^[A-HJ-NPR-Z0-9]{17}$/.test(lead.vin.trim());
    const missingSpec = !lead.engine && !lead.transmission && !lead.driveType && !lead.fuelType;
    if (hasVin && missingSpec) {
      vinDecodeAttempted.current = true;
      fetch(`/api/leads/${leadId}/decode-vin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) })
        .then(r => r.ok ? refetchLead() : null)
        .catch(() => null);
    }
  }, [data?.lead?.id, data?.lead?.vin]);

  const aiDamageData: AiDamageData | null = useMemo(() => {
    try {
      return data?.lead?.aiDamageFindings ? JSON.parse(data.lead.aiDamageFindings) : null;
    } catch { return null; }
  }, [data?.lead?.aiDamageFindings]);

  const aiFindings: AiFinding[] = aiDamageData?.findings || [];

  useEffect(() => {
    if (data?.lead && !deductionsLoaded) {
      let saved: Record<string, boolean> = {};
      let savedOverrides: Record<string, boolean> = {};

      if (data.lead.deductions) {
        try {
          const parsed = JSON.parse(data.lead.deductions);
          savedOverrides = parsed.aiOverrides || {};
          const { aiOverrides: _o, ...rest } = parsed;
          saved = rest;
        } catch {}
      }

      if (aiFindings.length > 0) {
        for (const finding of aiFindings) {
          for (const issue of finding.issues) {
            const key = mapIssueToDeductionKey(issue);
            if (key && !(key in saved)) {
              saved[key] = true;
            }
          }
        }
      }

      setCheckedDeductions(saved);
      setAiOverrides(savedOverrides);
      setDeductionsLoaded(true);
    }
  }, [data, deductionsLoaded, aiFindings]);

  const saveDeductionsMutation = useMutation({
    mutationFn: async (payload: { deductions: Record<string, boolean>; overrides: Record<string, boolean> }) => {
      const combined = { ...payload.deductions, aiOverrides: payload.overrides };
      return apiRequest("PATCH", `/api/leads/${leadId}/deductions`, { deductions: combined });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId] });
    },
  });

  const toggleDeduction = useCallback((key: string) => {
    setCheckedDeductions(prev => {
      const updated = { ...prev, [key]: !prev[key] };
      saveDeductionsMutation.mutate({ deductions: updated, overrides: aiOverrides });
      return updated;
    });
  }, [saveDeductionsMutation, aiOverrides]);

  const toggleAiOverride = useCallback((deductionKey: string) => {
    setAiOverrides(prev => {
      const updated = { ...prev, [deductionKey]: !prev[deductionKey] };
      saveDeductionsMutation.mutate({ deductions: checkedDeductions, overrides: updated });
      return updated;
    });
  }, [saveDeductionsMutation, checkedDeductions]);

  const runAiAnalysis = useCallback(async () => {
    if (!leadId) return;
    setIsAnalyzing(true);
    try {
      await apiRequest("POST", `/api/analyze-damage/${leadId}`, {});
      await refetchLead();
      setDeductionsLoaded(false);
      toast({ title: "AI scan complete", description: "Vision findings have been updated." });
    } catch (e: any) {
      toast({ title: "AI scan failed", description: e.message, variant: "destructive" });
    } finally {
      setIsAnalyzing(false);
    }
  }, [leadId, refetchLead, toast]);

  const totalDeductions = useMemo(() => {
    return DEDUCTION_OPTIONS.reduce((sum, d) => {
      if (!checkedDeductions[d.key]) return sum;
      if (aiOverrides[d.key]) return sum;
      return sum + d.amount;
    }, 0);
  }, [checkedDeductions, aiOverrides]);

  const addNoteMutation = useMutation({
    mutationFn: async (note: string) => {
      return apiRequest("POST", `/api/leads/${leadId}/notes`, { note });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes"] });
      setNoteText("");
      toast({ title: "Note saved" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save note", description: err.message, variant: "destructive" });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      return apiRequest("DELETE", `/api/notes/${noteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes"] });
      toast({ title: "Note deleted" });
    },
  });

  const [classicResult, setClassicResult] = useState<{
    enthusiastEstimate: number;
    enthusiastLabel: string;
    enthusiastMultiplier: number;
    auctionAvg: number;
    auctionCompsUsed: number;
    classicConsensus: number;
    classicSafeBuy: number;
    era: string;
    weights: { enthusiast: number; auction: number };
  } | null>(null);

  const promoteToClassicMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/leads/${leadId}/promote-to-classic`).then((r) => r.json()),
    onSuccess: (res: any) => {
      setClassicResult(res.classicValuation);
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId] });
      toast({
        title: "🏆 Promoted to Classic Appraiser!",
        description: `Classic Consensus: $${res.classicValuation.classicConsensus.toLocaleString()}`,
      });
    },
    onError: (err: any) => toast({ title: "Promotion failed", description: err.message, variant: "destructive" }),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Loading lead details...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center flex-col gap-4">
        <div className="text-muted-foreground">Lead not found</div>
        <Link href="/dashboard">
          <Button variant="outline" data-testid="button-back-to-dashboard">Back to Dashboard</Button>
        </Link>
      </div>
    );
  }

  const { lead, profitGuard, depreciation } = data;
  const photos = lead.photos || [];

  const currentOffer = profitGuard.bestInstantExit - profitGuard.purchasePrice - profitGuard.reconBuffer - profitGuard.transportFee;
  const netOffer = currentOffer - totalDeductions;
  const netColor = netOffer >= 3000 ? "text-green-400" : netOffer >= 1500 ? "text-yellow-400" : "text-red-400";
  const netBg = netOffer >= 3000 ? "bg-green-500/10 border-green-500/30" : netOffer >= 1500 ? "bg-yellow-500/10 border-yellow-500/30" : "bg-red-500/10 border-red-500/30";

  const mechanicalDeductions = DEDUCTION_OPTIONS.filter(d => d.category === "mechanical");
  const cosmeticDeductions = DEDUCTION_OPTIONS.filter(d => d.category === "cosmetic");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold" data-testid="text-lead-title">{lead.title}</h1>
                {lead.valuationTier === "CLASSIC" && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border border-amber-500/60 bg-amber-500/10 text-amber-400 uppercase tracking-wider" data-testid="badge-classic-tier">
                    <Trophy className="w-3 h-3" /> Classic
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {lead.vin && <span className="font-mono" data-testid="text-lead-vin">{lead.vin}</span>}
                {lead.mileage && <span>• {lead.mileage.toLocaleString()} mi</span>}
                {lead.source && <span>• {lead.source.toUpperCase()}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="w-3.5 h-3.5" />
              <span data-testid="text-lead-age">{timeAgo(lead.createdAt)}</span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => promoteToClassicMutation.mutate()}
              disabled={promoteToClassicMutation.isPending}
              className={`gap-1.5 text-xs font-bold px-3 ${lead.valuationTier === "CLASSIC" ? "border-amber-500 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20" : "border-amber-500/40 text-amber-500/70 hover:border-amber-500 hover:text-amber-400 hover:bg-amber-500/10"}`}
              data-testid="button-promote-classic"
            >
              <Trophy className="w-3.5 h-3.5" />
              {promoteToClassicMutation.isPending ? "Calculating…" : lead.valuationTier === "CLASSIC" ? "Classic Active ✓" : "Move to Classic Appraiser"}
            </Button>
            <Link href={`/inspect/${lead.id}`}>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5 text-xs font-bold px-3"
                data-testid="button-open-inspect"
              >
                <Wrench className="w-3.5 h-3.5" /> Live Inspect
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          <div className="flex-1 space-y-6 min-w-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section data-testid="section-visual-triage">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <Camera className="w-4 h-4" /> Visual Triage
                </h2>
                {photos.length > 0 ? (
                  <div className="space-y-3">
                    <div className="relative aspect-[4/3] rounded-lg overflow-hidden border border-border bg-muted/20" data-testid="photo-main">
                      <img src={photos[selectedPhoto]} alt={`Vehicle photo ${selectedPhoto + 1}`} className="w-full h-full object-cover" data-testid={`img-photo-${selectedPhoto}`} />
                      <div className="absolute bottom-2 right-2 bg-black/60 px-2 py-1 rounded text-xs text-white">{selectedPhoto + 1} / {photos.length}</div>
                    </div>
                    <div className={`grid gap-2 ${photos.length <= 4 ? "grid-cols-4" : "grid-cols-5"}`} data-testid="photo-thumbnails">
                      {photos.map((photo, i) => (
                        <button key={i} onClick={() => setSelectedPhoto(i)} className={`aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${selectedPhoto === i ? "border-orange-500 ring-1 ring-orange-500/50" : "border-border hover:border-muted-foreground/40"}`} data-testid={`button-thumbnail-${i}`}>
                          <img src={photo} alt={`Thumb ${i + 1}`} className="w-full h-full object-cover" />
                        </button>
                      ))}
                      {photos.length < 4 && Array.from({ length: 4 - photos.length }).map((_, i) => (
                        <div key={`empty-${i}`} className="aspect-square rounded-lg border-2 border-border/30 bg-muted/30 flex items-center justify-center opacity-30">
                          <ImageOff className="w-5 h-5 text-muted-foreground/30" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Card className="p-8 text-center border-dashed" data-testid="no-photos-placeholder">
                    <ImageOff className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground">No photos uploaded for this lead</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">Photos submitted via FLCarbuys.com will appear here</p>
                  </Card>
                )}
              </section>

              <section data-testid="section-vehicle-info">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4" /> Vehicle Details
                  <button
                    onClick={editMode ? () => setEditMode(false) : openEditMode}
                    className="ml-auto flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md transition-colors text-muted-foreground hover:text-orange-400 hover:bg-orange-500/10"
                    data-testid="button-edit-vehicle-details"
                  >
                    {editMode ? <><X className="w-3 h-3" />Cancel</> : <><Pencil className="w-3 h-3" />Edit</>}
                  </button>
                </h2>
                <Card className="p-4 space-y-3">
                  {editMode ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        {([
                          ["Year", "year", "number"],
                          ["Make", "make", "text"],
                          ["Model", "model", "text"],
                          ["Trim", "trim", "text"],
                          ["Mileage", "mileage", "number"],
                          ["VIN", "vin", "text"],
                          ["Ask Price", "price", "number"],
                          ["Ext. Color", "exteriorColor", "text"],
                          ["Int. Color", "interiorColor", "text"],
                        ] as [string, keyof typeof editFields, string][]).map(([label, field, type]) => (
                          <div key={field} className="space-y-1">
                            <label className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</label>
                            <Input
                              type={type}
                              value={editFields[field]}
                              onChange={e => setEditFields(prev => ({ ...prev, [field]: e.target.value }))}
                              placeholder={label}
                              className="h-7 text-xs"
                              data-testid={`input-edit-${field}`}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2 pt-1">
                        <Button
                          size="sm"
                          onClick={() => saveLeadMutation.mutate(editFields)}
                          disabled={saveLeadMutation.isPending}
                          className="flex-1 bg-orange-600 hover:bg-orange-700 text-white h-8 text-xs"
                          data-testid="button-save-vehicle-details"
                        >
                          <Check className="w-3 h-3 mr-1" />
                          {saveLeadMutation.isPending ? "Saving…" : "Save & Recalculate"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      {[
                        ["Year", lead.year], ["Make", lead.make], ["Model", lead.model], ["Trim", lead.trim],
                        ["Mileage", lead.mileage ? `${lead.mileage.toLocaleString()} mi` : null],
                        ["Ext. Color", lead.exteriorColor], ["Int. Color", lead.interiorColor],
                        ["Engine", lead.engine], ["Transmission", lead.transmission],
                        ["Drivetrain", lead.driveType], ["Fuel", lead.fuelType], ["VIN", lead.vin],
                      ].map(([label, value]) => (
                        <div key={label as string} className="flex justify-between">
                          <span className="text-muted-foreground">{label}</span>
                          <span className={`font-medium text-right ${!value ? "text-muted-foreground/40 italic text-xs" : ""}`} data-testid={`text-detail-${(label as string).toLowerCase().replace(/[^a-z]/g, "")}`}>{value || "—"}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!editMode && (lead.sellerName || lead.sellerPhone) && (
                    <div className="border-t border-border pt-3 mt-3">
                      <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Seller</p>
                      <div className="flex items-center justify-between text-sm">
                        <span data-testid="text-seller-name">{lead.sellerName || "Unknown"}</span>
                        {lead.sellerPhone && (
                          <a href={`tel:${lead.sellerPhone}`} className="text-orange-400 hover:underline" data-testid="link-seller-phone">{lead.sellerPhone}</a>
                        )}
                      </div>
                    </div>
                  )}
                  {!editMode && !lead.year && !lead.mileage && !lead.vin && (
                    <div className="pt-2 border-t border-border/50">
                      <p className="text-xs text-muted-foreground/60 text-center">
                        Some details are missing.{" "}
                        <button onClick={openEditMode} className="text-orange-400 hover:underline font-semibold" data-testid="button-fill-details">
                          Click Edit to fill them in
                        </button>
                      </p>
                    </div>
                  )}
                </Card>
              </section>
            </div>

            {/* ─── Regional Price Heat Map ─────────────────────────────────────── */}
            <section data-testid="section-regional-heatmap">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-blue-400" /> Regional Market — {lead.year} {lead.make} {lead.model}
              </h2>
              {pulseLoading ? (
                <Card className="p-5">
                  <div className="flex items-center gap-2 text-muted-foreground/60">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span className="text-sm">Fetching regional price data…</span>
                  </div>
                </Card>
              ) : localPulse ? (
                <RegionalHeatMap data={localPulse} vehicleName={`${lead.year} ${lead.make} ${lead.model}`} />
              ) : (
                <Card className="p-5 border-dashed">
                  <p className="text-sm text-muted-foreground/60">No make/model data available to search regional prices.</p>
                </Card>
              )}
            </section>

            {/* ─── Listing Image Wall ─────────────────────────────────────────────── */}
            {(lead.listingPhotos?.length > 0 || lead.listingUrl) && (
              <section data-testid="section-listing-image-wall">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                  <Camera className="w-4 h-4" /> Listing Photos
                  <span className="text-xs font-normal normal-case text-muted-foreground/70">
                    ({(lead.listingPhotos ?? []).length} scraped from {lead.source || "marketplace"})
                  </span>
                  <div className="ml-auto flex items-center gap-2">
                    {lead.listingUrl && (
                      <button
                        data-testid="button-fetch-listing-photos"
                        onClick={async () => {
                          const btn = document.querySelector('[data-testid="button-fetch-listing-photos"]') as HTMLButtonElement;
                          if (btn) { btn.disabled = true; btn.textContent = "Fetching…"; }
                          try {
                            const r = await fetch(`/api/leads/${leadId}/fetch-listing-photos`, { method: "POST" });
                            const d = await r.json();
                            if (r.ok && d.photos?.length > 0) {
                              refetchLead();
                            } else {
                              if (btn) btn.textContent = d.message?.includes("expired") ? "Listing expired" : "No photos found";
                              setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = "Fetch from listing"; } }, 3000);
                            }
                          } catch {
                            if (btn) { btn.disabled = false; btn.textContent = "Fetch from listing"; }
                          }
                        }}
                        className="text-xs text-blue-400 hover:text-blue-300 hover:underline cursor-pointer bg-transparent border-0 p-0"
                      >
                        {(lead.listingPhotos ?? []).length === 0 ? "Fetch from listing" : "Refresh photos"}
                      </button>
                    )}
                    {lead.listingUrl && (
                      <a href={lead.listingUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-orange-400 hover:underline flex items-center gap-1">
                        View original →
                      </a>
                    )}
                  </div>
                </h2>
                {(lead.listingPhotos ?? []).length === 0 && lead.listingUrl ? (
                  <Card className="p-6 text-center border-dashed" data-testid="no-listing-photos-placeholder">
                    <Camera className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground mb-3">No listing photos captured during scrape</p>
                    <button
                      data-testid="button-fetch-listing-photos-empty"
                      onClick={async () => {
                        const btn = document.querySelector('[data-testid="button-fetch-listing-photos-empty"]') as HTMLButtonElement;
                        if (btn) { btn.disabled = true; btn.textContent = "Fetching photos from listing…"; }
                        try {
                          const r = await fetch(`/api/leads/${leadId}/fetch-listing-photos`, { method: "POST" });
                          const d = await r.json();
                          if (r.ok && d.photos?.length > 0) {
                            refetchLead();
                          } else {
                            if (btn) btn.textContent = d.message || "No photos found";
                            setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = "Try fetching listing photos"; } }, 3000);
                          }
                        } catch {
                          if (btn) { btn.disabled = false; btn.textContent = "Try fetching listing photos"; }
                        }
                      }}
                      className="text-xs bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-600/30 rounded px-3 py-1.5 cursor-pointer transition-colors"
                    >
                      Try fetching listing photos
                    </button>
                  </Card>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2" data-testid="listing-image-wall-grid">
                    {(lead.listingPhotos ?? []).map((photo, i) => (
                      <a
                        key={i}
                        href={photo}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="aspect-[4/3] rounded-lg overflow-hidden block border border-border bg-muted/20 hover:border-orange-400/40 transition-colors"
                        data-testid={`img-listing-${i}`}
                      >
                        <img
                          src={photo}
                          alt={`Listing photo ${i + 1}`}
                          loading="lazy"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.src.includes("/api/proxy-image")) {
                              img.src = `/api/proxy-image?url=${encodeURIComponent(photo)}`;
                            }
                          }}
                        />
                      </a>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section data-testid="section-red-flag-scanner">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Red Flag Scanner — NHTSA Recalls
              </h2>
              {!lead.vin || lead.vin.length < 11 ? (
                <Card className="p-6 text-center border-dashed">
                  <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No VIN available — recall check requires a valid VIN</p>
                </Card>
              ) : recallsLoading ? (
                <Card className="p-6 text-center">
                  <p className="text-sm text-muted-foreground">Checking NHTSA recalls for {lead.vin}...</p>
                </Card>
              ) : !recallsData || recallsData.totalCount === 0 ? (
                <Card className="p-6 text-center border-green-500/20 bg-green-500/5">
                  <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-green-400" />
                  <p className="text-sm text-green-400 font-semibold">No Open Recalls Found</p>
                  <p className="text-xs text-muted-foreground mt-1">NHTSA returned zero recalls for this VIN</p>
                </Card>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="flex items-center gap-1 px-2 py-1 rounded bg-red-500/10 text-red-400 font-bold">{recallsData.critical.length} Critical</span>
                    <span className="flex items-center gap-1 px-2 py-1 rounded bg-yellow-500/10 text-yellow-400 font-bold">{recallsData.standard.length} Standard</span>
                    <span className="flex items-center gap-1 px-2 py-1 rounded bg-blue-500/10 text-blue-400 font-bold">{recallsData.information.length} Info</span>
                    <span className="text-muted-foreground ml-auto">{recallsData.totalCount} total recall(s)</span>
                  </div>

                  {[
                    { label: "Critical", items: recallsData.critical, border: "border-red-500/30" },
                    { label: "Standard", items: recallsData.standard, border: "border-yellow-500/30" },
                    { label: "Information", items: recallsData.information, border: "border-blue-500/30" },
                  ].filter(g => g.items.length > 0).map(group => (
                    <div key={group.label} className="space-y-2">
                      {group.items.map((recall, idx) => (
                        <Card key={`${group.label}-${idx}`} className={`p-4 border ${group.border}`} data-testid={`recall-${group.label.toLowerCase()}-${idx}`}>
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div className="flex items-center gap-2">
                              <SeverityBadge severity={recall.severity} />
                              <span className="text-xs font-semibold text-muted-foreground">{recall.component}</span>
                            </div>
                            {recall.campaignNumber && <span className="text-[10px] font-mono text-muted-foreground/60">#{recall.campaignNumber}</span>}
                          </div>
                          {recall.summary && <p className="text-sm text-foreground/90 mb-1">{recall.summary}</p>}
                          {recall.consequence && <p className="text-xs text-red-400/80"><span className="font-semibold">Risk:</span> {recall.consequence}</p>}
                          {recall.remedy && <p className="text-xs text-green-400/80 mt-1"><span className="font-semibold">Fix:</span> {recall.remedy}</p>}
                        </Card>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ── Market Consensus (Consensus of 3) ── */}
            <section data-testid="section-market-consensus">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-cyan-400" /> Market Consensus — Consensus of 3
              </h2>
              {!lead.make || !lead.model || !lead.year ? (
                <Card className="p-5 border-dashed text-center">
                  <p className="text-xs text-muted-foreground/60">Set make, model, and year to load consensus valuation.</p>
                </Card>
              ) : consensusLoading ? (
                <Card className="p-5 animate-pulse">
                  <div className="h-4 bg-muted/30 rounded mb-2 w-1/2" />
                  <div className="h-20 bg-muted/20 rounded" />
                </Card>
              ) : consensusData ? (
                <Card className="p-5 border-cyan-500/20 bg-cyan-500/5 space-y-4" data-testid="card-market-consensus">
                  {/* NO MARGIN Alert */}
                  {consensusData.noMarginAlert && (
                    <div className="flex items-center gap-2 rounded-md px-3 py-2 bg-red-500/15 border border-red-500/40" data-testid="alert-no-margin">
                      <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-red-400">⚠️ NO MARGIN — Safe Buy is within 10% of Dealer Retail</p>
                        <p className="text-xs text-red-300/70 mt-0.5">The safe buy offer is too close to what dealers are retailing for. Walk away or negotiate harder.</p>
                      </div>
                    </div>
                  )}

                  {/* 3 Sources Grid */}
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 font-semibold">The 3 Sources</p>
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        {
                          src: consensusData.sources.a,
                          tag: "A",
                          short: "MarketCheck FL Retail",
                          color: "border-cyan-500/40 bg-cyan-500/8",
                          textColor: "text-cyan-300",
                          badge: consensusData.sources.a.status === "live"
                            ? `${consensusData.sources.a.sampleSize} live listings`
                            : "estimated",
                          badgeColor: consensusData.sources.a.status === "live" ? "text-emerald-400" : "text-muted-foreground/50",
                        },
                        {
                          src: consensusData.sources.b,
                          tag: "B",
                          short: "NADA Clean Trade-In",
                          color: "border-purple-500/40 bg-purple-500/8",
                          textColor: "text-purple-300",
                          badge: "estimated",
                          badgeColor: "text-muted-foreground/50",
                        },
                        {
                          src: consensusData.sources.c,
                          tag: "C",
                          short: "Black Book Wholesale",
                          color: "border-amber-500/40 bg-amber-500/8",
                          textColor: "text-amber-300",
                          badge: "estimated",
                          badgeColor: "text-muted-foreground/50",
                        },
                      ].map(({ src, tag, short, color, textColor, badge, badgeColor }) => (
                        <div key={tag} className={`rounded-lg border ${color} p-3 text-center`} data-testid={`card-source-${tag.toLowerCase()}`}>
                          <div className="text-[9px] font-bold text-muted-foreground/60 mb-1">SOURCE {tag}</div>
                          <div className="text-[10px] text-muted-foreground/80 mb-2 leading-tight">{short}</div>
                          <div className={`text-xl font-bold font-mono ${textColor}`} data-testid={`text-source-${tag.toLowerCase()}-value`}>
                            ${src.value.toLocaleString()}
                          </div>
                          <div className={`text-[9px] mt-1 ${badgeColor}`}>{badge}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Consensus Calculation */}
                  <div className="rounded-lg bg-muted/20 border border-border/50 p-3 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Raw Average (A+B+C ÷ 3)</span>
                      <span className="font-mono font-semibold">${consensusData.rawAverage.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">FL Regional Correction (−12% heavy supply)</span>
                      <span className="font-mono text-orange-400">−${(consensusData.rawAverage - consensusData.consensusValue).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold border-t border-border/50 pt-1.5">
                      <span className="text-cyan-400">Consensus Market Value</span>
                      <span className="font-mono text-cyan-400" data-testid="text-consensus-value">${consensusData.consensusValue.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Reality Check: Local Dealer Avg vs Safe Buy */}
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 font-semibold">Reality Check</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-zinc-500/40 bg-zinc-800/40 p-3 text-center">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 mb-1">Local Dealer Average</p>
                        <p className="text-2xl font-bold font-mono text-foreground" data-testid="text-detail-dealer-avg">
                          ${consensusData.localDealerAvg.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-muted-foreground/50 mt-1">What dealers are retailing for</p>
                      </div>
                      <div className={`rounded-lg border p-3 text-center ${consensusData.noMarginAlert ? "border-red-500/50 bg-red-500/10" : "border-emerald-500/40 bg-emerald-500/8"}`}>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70 mb-1">Safe Buy Offer</p>
                        <p className={`text-2xl font-bold font-mono ${consensusData.noMarginAlert ? "text-red-400" : "text-emerald-400"}`} data-testid="text-detail-safe-buy">
                          ${consensusData.safeBuyOffer.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-muted-foreground/50 mt-1">
                          {consensusData.noMarginAlert ? "⚠️ Too close to retail" : `${consensusData.marginPct}% below dealer retail`}
                        </p>
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground/50 text-center mt-2">
                      Safe Buy = Consensus − ${consensusData.costs.recon.toLocaleString()} recon − ${consensusData.costs.transport.toLocaleString()} transport − ${consensusData.costs.targetProfit.toLocaleString()} profit target
                    </p>
                  </div>
                </Card>
              ) : null}
            </section>

            {/* ── Classic Appraiser Panel ── */}
            {(lead.valuationTier === "CLASSIC" || classicResult) && (
              <section data-testid="section-classic-appraiser">
                <h2 className="text-sm font-bold uppercase tracking-wider mb-3 flex items-center gap-2 text-amber-400">
                  <Trophy className="w-4 h-4" /> Classic Appraiser — Enthusiast Valuation
                </h2>
                {(() => {
                  const cv = classicResult || (lead.classicConsensusValue ? {
                    enthusiastEstimate: lead.classicEnthusiastValue || 0,
                    enthusiastLabel: "Hagerty-Style Index",
                    enthusiastMultiplier: 0,
                    auctionAvg: lead.classicAuctionAvg || 0,
                    auctionCompsUsed: lead.classicAuctionAvg ? 1 : 0,
                    classicConsensus: lead.classicConsensusValue,
                    classicSafeBuy: Math.round(lead.classicConsensusValue * 0.85 - 800),
                    era: "",
                    weights: { enthusiast: 0.7, auction: 0.3 },
                  } : null);
                  if (!cv) return null;
                  const fmt = (n: number) => n > 0 ? `$${n.toLocaleString()}` : "—";
                  return (
                    <Card className="p-5 border-amber-500/30 bg-amber-500/5 space-y-4" data-testid="card-classic-valuation">
                      {cv.era && (
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] uppercase tracking-wider font-bold text-amber-400/70">Era</span>
                          <span className="text-xs font-semibold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">{cv.era}</span>
                        </div>
                      )}

                      {/* Two Sources */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-center">
                          <div className="flex items-center justify-center gap-1 mb-1">
                            <Star className="w-3 h-3 text-amber-400" />
                            <p className="text-[10px] uppercase tracking-wider text-amber-400/80 font-semibold">Enthusiast Index</p>
                          </div>
                          <p className="text-lg font-bold text-amber-300" data-testid="text-classic-enthusiast">{fmt(cv.enthusiastEstimate)}</p>
                          <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                            {cv.enthusiastMultiplier > 0 ? `${cv.enthusiastMultiplier}× baseline` : "Hagerty-style"} · 70% weight
                          </p>
                        </div>
                        <div className="rounded-lg border border-border p-3 text-center">
                          <div className="flex items-center justify-center gap-1 mb-1">
                            <Gavel className="w-3 h-3 text-muted-foreground" />
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Auction Avg</p>
                          </div>
                          <p className="text-lg font-bold" data-testid="text-classic-auction">{fmt(cv.auctionAvg)}</p>
                          <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                            {cv.auctionCompsUsed > 0 ? `${cv.auctionCompsUsed} sold comp${cv.auctionCompsUsed !== 1 ? "s" : ""}` : "No comps in DB"} · 30% weight
                          </p>
                        </div>
                      </div>

                      {/* Classic Consensus */}
                      <div className="rounded-lg border border-amber-500/50 bg-gradient-to-r from-amber-500/10 to-yellow-500/5 p-4 flex items-center justify-between">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-amber-400/70 font-semibold mb-0.5">Classic Consensus Value</p>
                          <p className="text-2xl font-black text-amber-300" data-testid="text-classic-consensus">{fmt(cv.classicConsensus)}</p>
                          <p className="text-[10px] text-muted-foreground/50 mt-1">70% enthusiast + 30% auction</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-0.5">Safe Buy</p>
                          <p className="text-xl font-bold text-green-400" data-testid="text-classic-safe-buy">{fmt(cv.classicSafeBuy)}</p>
                          <p className="text-[10px] text-muted-foreground/50 mt-1">85% of consensus − $800 transport</p>
                        </div>
                      </div>

                      <p className="text-[10px] text-muted-foreground/40 text-center">
                        Classic model: appreciation-based. Profit comes from holding, not spread. Safe Buy reflects collector acquisition ceiling.
                      </p>
                    </Card>
                  );
                })()}
              </section>
            )}

            <section data-testid="section-strategy-sync">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <TrendingDown className="w-4 h-4" /> Strategy Sync — MSRP Depreciation &amp; Deal Calculator
              </h2>
              <InteractiveStrategySyncSection
                depreciation={depreciation}
                profitGuard={profitGuard}
                vehicleYear={lead.year ?? new Date().getFullYear()}
              />
            </section>

            <section data-testid="section-profit-guard">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <Calculator className="w-4 h-4" /> The Profit Guard
              </h2>
              <Card className={`p-5 border bg-card`}>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-center text-center">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Best Instant Exit</p>
                      <p className="text-xl font-bold text-green-400" data-testid="text-best-exit">{formatCurrency(profitGuard.bestInstantExit)}</p>
                    </div>
                    <div className="text-muted-foreground text-lg hidden sm:block">−</div>
                    <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1"><DollarSign className="w-3 h-3" /> Purchase</p>
                        <p className="text-sm font-bold" data-testid="text-purchase-price">{formatCurrency(profitGuard.purchasePrice)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1"><Wrench className="w-3 h-3" /> Recon</p>
                        <p className="text-sm font-bold" data-testid="text-recon-buffer">{formatCurrency(profitGuard.reconBuffer)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1"><Truck className="w-3 h-3" /> Transport</p>
                        <p className="text-sm font-bold" data-testid="text-transport-fee">{formatCurrency(profitGuard.transportFee)}</p>
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Base Profit</p>
                      <p className="text-xl font-bold text-foreground" data-testid="text-final-net-profit">{formatCurrency(currentOffer)}</p>
                    </div>
                  </div>
                  <div className="border-t border-border/50 pt-3">
                    <p className="text-xs text-muted-foreground text-center font-mono" data-testid="text-profit-formula">
                      {formatCurrency(profitGuard.bestInstantExit)} − {formatCurrency(profitGuard.purchasePrice)} − {formatCurrency(profitGuard.reconBuffer)} − {formatCurrency(profitGuard.transportFee)} = {formatCurrency(currentOffer)}
                    </p>
                  </div>
                </div>
              </Card>
            </section>

            <section data-testid="section-communication-log">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <MessageSquare className="w-4 h-4" /> Communication Log
              </h2>
              <Card className="p-5">
                <div className="flex gap-3 mb-4">
                  <Textarea placeholder="e.g., Spoke to owner, title is in hand, needs tires..." value={noteText} onChange={(e) => setNoteText(e.target.value)} className="min-h-[80px] resize-none flex-1" data-testid="input-note-text" />
                  <Button onClick={() => { if (noteText.trim()) addNoteMutation.mutate(noteText.trim()); }} disabled={!noteText.trim() || addNoteMutation.isPending} className="self-end bg-orange-600 hover:bg-orange-700 text-white" data-testid="button-add-note">
                    <Send className="w-4 h-4 mr-1" /> Log
                  </Button>
                </div>
                <div className="space-y-2" data-testid="notes-list">
                  {notesLoading && <p className="text-sm text-muted-foreground">Loading notes...</p>}
                  {!notesLoading && notes.length === 0 && (
                    <p className="text-sm text-muted-foreground/60 text-center py-4">No notes yet. Start logging communication and observations above.</p>
                  )}
                  {notes.map((note) => (
                    <div key={note.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/50" data-testid={`note-${note.id}`}>
                      <div className="w-1 self-stretch rounded-full bg-orange-500/60 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm whitespace-pre-wrap" data-testid={`text-note-content-${note.id}`}>{note.note}</p>
                        <p className="text-[10px] text-muted-foreground/60 mt-1 flex items-center gap-1"><Clock className="w-3 h-3" />{formatDate(note.createdAt)}</p>
                      </div>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-red-400/60 hover:text-red-400 hover:bg-red-500/10 transition-colors" onClick={() => deleteNoteMutation.mutate(note.id)} data-testid={`button-delete-note-${note.id}`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </Card>
            </section>
          </div>

          <div className="lg:w-72 shrink-0 space-y-4" data-testid="sidebar-condition-ledger">
            <div className="lg:sticky lg:top-20">
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
                <CircleDot className="w-4 h-4" /> Condition Ledger
              </h2>

              {/* ── Vision AI Scan ── */}
              <Card className="p-4 mb-4 border-purple-500/20 bg-purple-500/5" data-testid="card-vision-ai">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[10px] uppercase tracking-wider font-bold text-purple-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Vision AI Scan
                  </p>
                  {photos.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={runAiAnalysis}
                      disabled={isAnalyzing}
                      className="h-6 px-2 text-[10px] text-purple-400 hover:text-purple-300 hover:bg-purple-500/10"
                      data-testid="button-run-ai-scan"
                    >
                      {isAnalyzing ? <><RefreshCw className="w-3 h-3 mr-1 animate-spin" />Scanning...</> : <><RefreshCw className="w-3 h-3 mr-1" />Re-scan</>}
                    </Button>
                  )}
                </div>

                {photos.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground/60 text-center py-1">No photos — upload from /sell to enable AI scan</p>
                ) : aiDamageData === null ? (
                  <div className="text-center py-2">
                    <p className="text-[11px] text-muted-foreground/60 mb-2">No AI scan yet</p>
                    <Button variant="outline" size="sm" onClick={runAiAnalysis} disabled={isAnalyzing} className="h-7 text-xs border-purple-500/40 text-purple-400 hover:bg-purple-500/10" data-testid="button-start-ai-scan">
                      {isAnalyzing ? <><RefreshCw className="w-3 h-3 mr-1 animate-spin" />Scanning...</> : <><Sparkles className="w-3 h-3 mr-1" />Run AI Scan</>}
                    </Button>
                  </div>
                ) : aiDamageData.findings === null ? (
                  <div className="text-center py-1">
                    <RefreshCw className="w-4 h-4 mx-auto mb-1 text-purple-400 animate-spin" />
                    <p className="text-[11px] text-purple-300/80">Analysis in progress...</p>
                  </div>
                ) : aiFindings.length === 0 ? (
                  <div className="text-center py-2">
                    <ShieldCheck className="w-5 h-5 mx-auto mb-1 text-green-400" />
                    <p className="text-[11px] text-green-400 font-semibold">No damage detected</p>
                    {aiDamageData.analyzedAt && <p className="text-[10px] text-muted-foreground/50 mt-0.5">{new Date(aiDamageData.analyzedAt).toLocaleDateString()}</p>}
                  </div>
                ) : (
                  <div className="space-y-3" data-testid="ai-findings-list">
                    {aiDamageData.analyzedAt && <p className="text-[10px] text-muted-foreground/50">Scanned {new Date(aiDamageData.analyzedAt).toLocaleDateString()}</p>}
                    {aiFindings.map((finding, fi) => (
                      <div key={fi}>
                        <p className="text-[10px] font-bold text-purple-300/70 uppercase tracking-wider mb-1.5">{finding.position}</p>
                        <div className="space-y-1.5">
                          {finding.issues.map((issue, ii) => {
                            const mappedKey = mapIssueToDeductionKey(issue);
                            const isOverridden = mappedKey ? !!aiOverrides[mappedKey] : false;
                            return (
                              <div key={ii} className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ${isOverridden ? "opacity-50" : ""}`} style={{ background: "rgba(168,85,247,0.08)", border: "1px solid rgba(168,85,247,0.15)" }} data-testid={`ai-finding-${fi}-${ii}`}>
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`text-[11px] font-medium truncate ${isOverridden ? "line-through text-muted-foreground" : "text-foreground"}`}>{issue}</span>
                                  {mappedKey && !isOverridden && (
                                    <Badge variant="outline" className="text-[9px] px-1 h-4 border-red-500/30 text-red-400 shrink-0">
                                      -{formatCurrency(DEDUCTION_OPTIONS.find(d => d.key === mappedKey)?.amount)}
                                    </Badge>
                                  )}
                                </div>
                                {mappedKey && (
                                  <button
                                    onClick={() => toggleAiOverride(mappedKey)}
                                    className={`shrink-0 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md transition-all ${isOverridden ? "bg-green-500/15 text-green-400 hover:bg-green-500/25" : "bg-slate-500/15 text-muted-foreground hover:bg-orange-500/15 hover:text-orange-400"}`}
                                    title={isOverridden ? "Remove override" : "Ignore this deduction"}
                                    data-testid={`button-override-${fi}-${ii}`}
                                  >
                                    {isOverridden ? <><Eye className="w-3 h-3" />Active</> : <><EyeOff className="w-3 h-3" />Ignore</>}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <div className="border-t border-purple-500/20 pt-2 mt-2">
                      <p className="text-[10px] text-muted-foreground/50 text-center">
                        {aiFindings.reduce((t, f) => t + f.issues.length, 0)} AI-detected issue{aiFindings.reduce((t, f) => t + f.issues.length, 0) !== 1 ? "s" : ""} across {aiFindings.length} photo{aiFindings.length !== 1 ? "s" : ""}
                      </p>
                    </div>
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1">
                    <Wrench className="w-3 h-3" /> Mechanical
                  </p>
                  <div className="space-y-2">
                    {mechanicalDeductions.map(d => {
                      const isAiAutoChecked = checkedDeductions[d.key] && aiFindings.some(f => f.issues.some(i => mapIssueToDeductionKey(i) === d.key));
                      const isOverridden = !!aiOverrides[d.key];
                      return (
                        <label key={d.key} className="flex items-center justify-between gap-2 cursor-pointer" data-testid={`deduction-${d.key}`}>
                          <div className="flex items-center gap-2 min-w-0">
                            <Checkbox checked={!!checkedDeductions[d.key]} onCheckedChange={() => toggleDeduction(d.key)} data-testid={`checkbox-${d.key}`} />
                            <div className="min-w-0">
                              <span className={`text-sm transition-colors ${checkedDeductions[d.key] && !isOverridden ? "text-red-400" : checkedDeductions[d.key] && isOverridden ? "text-muted-foreground line-through" : "text-foreground"}`}>{d.label}</span>
                              {isAiAutoChecked && <span className="ml-1 text-[9px] text-purple-400 font-bold">AI</span>}
                            </div>
                          </div>
                          <span className={`text-xs font-mono shrink-0 ${isOverridden ? "text-muted-foreground/40 line-through" : "text-red-400/80"}`}>-${d.amount.toLocaleString()}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border pt-3">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1">
                    <Paintbrush className="w-3 h-3" /> Cosmetic
                  </p>
                  <div className="space-y-2">
                    {cosmeticDeductions.map(d => {
                      const isAiAutoChecked = checkedDeductions[d.key] && aiFindings.some(f => f.issues.some(i => mapIssueToDeductionKey(i) === d.key));
                      const isOverridden = !!aiOverrides[d.key];
                      return (
                        <label key={d.key} className="flex items-center justify-between gap-2 cursor-pointer" data-testid={`deduction-${d.key}`}>
                          <div className="flex items-center gap-2 min-w-0">
                            <Checkbox checked={!!checkedDeductions[d.key]} onCheckedChange={() => toggleDeduction(d.key)} data-testid={`checkbox-${d.key}`} />
                            <div className="min-w-0">
                              <span className={`text-sm transition-colors ${checkedDeductions[d.key] && !isOverridden ? "text-red-400" : checkedDeductions[d.key] && isOverridden ? "text-muted-foreground line-through" : "text-foreground"}`}>{d.label}</span>
                              {isAiAutoChecked && <span className="ml-1 text-[9px] text-purple-400 font-bold">AI</span>}
                            </div>
                          </div>
                          <span className={`text-xs font-mono shrink-0 ${isOverridden ? "text-muted-foreground/40 line-through" : "text-red-400/80"}`}>-${d.amount.toLocaleString()}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {totalDeductions > 0 && (
                  <div className="border-t border-border pt-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Total Deductions</span>
                      <span className="font-bold text-red-400" data-testid="text-total-deductions">-{formatCurrency(totalDeductions)}</span>
                    </div>
                    {Object.values(aiOverrides).some(Boolean) && (
                      <p className="text-[10px] text-muted-foreground/50 mt-1">{Object.values(aiOverrides).filter(Boolean).length} override(s) active — deduction zeroed</p>
                    )}
                  </div>
                )}
              </Card>

              <Card className={`p-4 mt-4 border ${netBg}`} data-testid="card-net-offer">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
                  <Calculator className="w-3 h-3" /> Net Offer Calculator
                </p>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Current Offer</span>
                    <span className="font-semibold" data-testid="text-current-offer">{formatCurrency(currentOffer)}</span>
                  </div>
                  {totalDeductions > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Deductions</span>
                      <span className="font-semibold text-red-400" data-testid="text-deductions-summary">-{formatCurrency(totalDeductions)}</span>
                    </div>
                  )}
                  <div className="border-t border-border/50 pt-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-bold">Final Net Cash</span>
                      <span className={`text-2xl font-black ${netColor}`} data-testid="text-net-cash-offer">{formatCurrency(netOffer)}</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground/60 text-center font-mono" data-testid="text-net-formula">
                    {formatCurrency(currentOffer)} − {formatCurrency(totalDeductions)} = {formatCurrency(netOffer)}
                  </p>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

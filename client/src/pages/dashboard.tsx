import { useState, useMemo, useEffect, useCallback, useRef, Fragment } from "react";
import { MarginMeter } from "@/components/MarginMeter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  LayoutDashboard,
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Clock,
  MessageSquare,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Timer,
  Car,
  Gavel,
  Wrench,
  DollarSign,
  ArrowUpDown,
  Phone,
  ChevronRight,
  Images,
  X,
  Eye,
  EyeOff,
  Sparkles,
  CheckSquare,
  Square,
  ZoomIn,
  ZoomOut,
  Flame,
  Gem,
  ShieldAlert,
  Banknote,
  Send,
  MessageCircle,
  Copy,
  Loader2,
  Truck,
  Search,
  Trophy,
} from "lucide-react";
import { Link, useLocation } from "wouter";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardLead {
  id: number;
  scrapeId: number;
  title: string;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  vin: string | null;
  mileage: number | null;
  price: number | null;
  source: string;
  pipelineStatus: string | null;
  estimateHigh: number | null;
  estimateLow: number | null;
  marketValue: number | null;
  retailCeiling: number | null;
  adjMmrManual: number | null;
  sellerName: string | null;
  sellerPhone: string | null;
  isHot: number;
  imageUrl: string | null;
  listingPhotos: string[] | null;
  createdAt: string;
  sentinelAddedAt: string | null;
  url: string | null;
  location: string | null;
  valuationTier: string | null;
}

interface AuctionComp {
  id: number;
  title: string;
  year: number | null;
  make: string | null;
  model: string | null;
  hammerPrice: number | null;
  buyersPremium: number | null;
  totalPrice: number | null;
  soldDate: string | null;
  auctionHouse: string | null;
  condition: string | null;
  createdAt: string;
}

interface DashboardData {
  streetLeads: DashboardLead[];
  auctionLeads: DashboardLead[];
  valuationLeads: DashboardLead[];
  auctionComps: AuctionComp[];
  generatedAt: string;
}

interface LeadDetail {
  id: number;
  photos: string[] | null;
  aiDamageFindings: string | null;
  deductions: string | null;
  estimateLow: number | null;
  estimateHigh: number | null;
}

interface AiFinding {
  position: string;
  issues: string[];
}

interface AiDamageData {
  photoPositions?: string[];
  findings?: AiFinding[] | null;
  damageTags?: string[];
  analyzedAt?: string;
}

// ─── Deduction config ─────────────────────────────────────────────────────────

interface DeductionDef {
  key: string;
  label: string;
  amount: number;
}

const DEDUCTIONS: DeductionDef[] = [
  { key: "paint_panel", label: "Paint Panel", amount: 250 },
  { key: "tires", label: "Set of Tires", amount: 800 },
  { key: "full_detail", label: "Interior Detail", amount: 150 },
  { key: "mechanical", label: "Mechanical Flag", amount: 1000 },
];

function mapTagToDeductionKey(tag: string): string | null {
  const t = tag.toLowerCase();
  if (t.includes("scratch") || t.includes("dent") || t.includes("scuff") || t.includes("rust") ||
      t.includes("paint") || t.includes("clearcoat") || t.includes("oxidation") || t.includes("chip") ||
      t.includes("bumper") || t.includes("body") || t.includes("collision") || t.includes("ding") ||
      t.includes("fog") || t.includes("lens") || t.includes("curb rash") || t.includes("crack")) {
    return "paint_panel";
  }
  if (t.includes("seat") || t.includes("carpet") || t.includes("interior") || t.includes("stain") ||
      t.includes("torn") || t.includes("ripped") || t.includes("console") || t.includes("dashboard")) {
    return "full_detail";
  }
  if (t.includes("tire") || t.includes("tyre") || t.includes("tread") || t.includes("bald") || t.includes("flat")) {
    return "tires";
  }
  if (t.includes("brake")) return "mechanical";
  if (t.includes("ac ") || t.includes("a/c") || t.includes("hvac") || t.includes("mechanic") ||
      t.includes("engine") || t.includes("transmission") || t.includes("suspension")) {
    return "mechanical";
  }
  return null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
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
  return `${Math.floor(hours / 24)}d ago`;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// ─── Offer countdown ──────────────────────────────────────────────────────────

function OfferCountdown({ createdAt }: { createdAt: string }) {
  const [timeLeft, setTimeLeft] = useState("");
  useEffect(() => {
    const update = () => {
      const expires = new Date(createdAt).getTime() + 72 * 60 * 60 * 1000;
      const diff = Math.max(0, expires - Date.now());
      if (diff === 0) { setTimeLeft("Expired"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      setTimeLeft(`${h}h ${m}m`);
    };
    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, [createdAt]);
  const isExpired = Date.now() > new Date(createdAt).getTime() + 72 * 60 * 60 * 1000;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-mono ${isExpired ? "text-red-400" : "text-orange-400"}`} data-testid="text-offer-countdown">
      <Timer className="w-3 h-3" />{timeLeft}
    </span>
  );
}

// ─── Profit color ─────────────────────────────────────────────────────────────

function getArbitrageColor(profit: number) {
  if (profit >= 3000) return { bg: "bg-green-500/10", border: "border-green-500/30", text: "text-green-400", label: "High" };
  if (profit >= 1500) return { bg: "bg-yellow-500/10", border: "border-yellow-500/30", text: "text-yellow-400", label: "Medium" };
  return { bg: "bg-red-500/10", border: "border-red-500/30", text: "text-red-400", label: "Low" };
}

function getRiskFactor(year: number | null | undefined, mileage: number | null | undefined): {
  label: "CRITICAL" | "HIGH" | "ELEVATED" | "MODERATE" | "LOW";
  color: string;
  isTier3: boolean;
} {
  const currentYear = new Date().getFullYear();
  const age = year ? currentYear - year : 0;
  const mi = mileage || 0;
  const isHighMileage = mi > 150000;
  const isOld = age > 15;
  const isTier3 = isHighMileage || isOld;
  if (isHighMileage && isOld) return { label: "CRITICAL", color: "text-red-400 border-red-500/40 bg-red-500/10", isTier3 };
  if (isHighMileage || isOld) return { label: "HIGH", color: "text-orange-400 border-orange-500/40 bg-orange-500/10", isTier3 };
  if (mi > 100000 && age > 10) return { label: "ELEVATED", color: "text-amber-400 border-amber-500/40 bg-amber-500/10", isTier3: false };
  if (mi > 75000) return { label: "MODERATE", color: "text-yellow-400 border-yellow-500/30 bg-yellow-500/5", isTier3: false };
  return { label: "LOW", color: "text-emerald-400 border-emerald-500/30 bg-emerald-500/5", isTier3: false };
}

// ─── Logistics Card ───────────────────────────────────────────────────────────

interface LogisticsData {
  fromZip: string; fromCity: string; toZip: string; toCity: string;
  distanceMiles: number; hookupFee: number; mileageCost: number;
  winchFee: number; towCost: number; isNonRunner: boolean;
}

function LogisticsCard({ leadLocation, leadId }: { leadLocation: string | null; leadId: number }) {
  const [zip, setZip] = useState(() => {
    const m = leadLocation?.match(/\b(\d{5})\b/);
    return m ? m[1] : "";
  });
  const [nonRunner, setNonRunner] = useState(false);
  const [fetchedZip, setFetchedZip] = useState<string | null>(null);
  const [fetchedNr, setFetchedNr] = useState(false);

  const { data, isFetching, isError } = useQuery<LogisticsData>({
    queryKey: ["/api/logistics", fetchedZip, fetchedNr, leadId],
    queryFn: () =>
      fetch(`/api/logistics?zip=${fetchedZip}&nonRunner=${fetchedNr}`).then(r => {
        if (!r.ok) throw new Error("Not found");
        return r.json();
      }),
    enabled: !!fetchedZip && fetchedZip.length === 5,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

  const handleCalculate = () => {
    if (zip.length === 5) { setFetchedZip(zip); setFetchedNr(nonRunner); }
  };

  return (
    <div className="rounded-md border border-blue-500/25 bg-blue-500/5 px-3 py-2.5 space-y-2" data-testid={`card-logistics-${leadId}`}>
      <div className="flex items-center gap-1.5">
        <Truck className="w-3.5 h-3.5 text-blue-400" />
        <span className="text-[10px] uppercase tracking-widest text-blue-400 font-semibold">Logistics — Pickup Cost (from Dundee)</span>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={5}
          placeholder="Lead ZIP (e.g. 33601)"
          value={zip}
          onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
          onKeyDown={(e) => e.key === "Enter" && handleCalculate()}
          className="flex-1 rounded border border-border bg-background text-xs px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-blue-500/50"
          data-testid={`input-logistics-zip-${leadId}`}
        />
        <label className="flex items-center gap-1 text-[10px] text-muted-foreground cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={nonRunner}
            onChange={(e) => setNonRunner(e.target.checked)}
            className="rounded"
            data-testid={`checkbox-logistics-nonrunner-${leadId}`}
          />
          Non-Runner (+$100)
        </label>
        <button
          onClick={handleCalculate}
          disabled={zip.length !== 5 || isFetching}
          className="text-[10px] px-2 py-1 rounded border border-blue-500/40 text-blue-400 hover:bg-blue-500/10 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap font-semibold"
          data-testid={`button-logistics-calc-${leadId}`}
        >
          {isFetching ? "…" : "Calculate"}
        </button>
      </div>

      {isError && (
        <div className="text-[10px] text-red-400">Zip code not found. Enter a valid US zip.</div>
      )}

      {data && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>{data.fromCity} → {data.toCity}</span>
            <span className="font-mono font-bold text-blue-400">{data.distanceMiles} miles</span>
          </div>
          <div className="grid grid-cols-3 gap-1 text-[10px]">
            <div className="rounded bg-muted/40 px-2 py-1 text-center">
              <div className="text-muted-foreground">Hook-up</div>
              <div className="font-bold font-mono">${data.hookupFee}</div>
            </div>
            <div className="rounded bg-muted/40 px-2 py-1 text-center">
              <div className="text-muted-foreground">Mileage</div>
              <div className="font-bold font-mono">${data.mileageCost}</div>
            </div>
            {data.isNonRunner ? (
              <div className="rounded bg-orange-500/10 border border-orange-500/30 px-2 py-1 text-center">
                <div className="text-orange-400">Winch</div>
                <div className="font-bold font-mono text-orange-400">+${data.winchFee}</div>
              </div>
            ) : (
              <div className="rounded bg-muted/40 px-2 py-1 text-center">
                <div className="text-muted-foreground">Winch</div>
                <div className="font-bold font-mono text-muted-foreground/40">—</div>
              </div>
            )}
          </div>
          <div
            className="flex items-center justify-between rounded border border-blue-500/30 bg-blue-500/10 px-2 py-1.5"
            title={`Estimated Logistics Cost: $${data.towCost} (based on ${data.distanceMiles} miles from Dundee)`}
            data-testid={`badge-logistics-cost-${leadId}`}
          >
            <span className="flex items-center gap-1 text-[10px] text-blue-400 font-semibold">
              <Truck className="w-3 h-3" /> Total Tow Cost
            </span>
            <span className="font-bold text-sm text-blue-400 font-mono">${data.towCost.toLocaleString()}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Scrap Guard Badge ────────────────────────────────────────────────────────

function ScrapFloorBadge({ model, safeBuy }: { model: string | null; safeBuy: number }) {
  const params = new URLSearchParams();
  if (model) params.set("model", model);
  if (safeBuy) params.set("safeBuy", String(safeBuy));

  const { data, isLoading } = useQuery<{
    found: boolean;
    curbWeight?: number;
    scrapFloor?: number;
    minimumOffer?: number;
    guardedSafeBuy?: number;
    wasGuarded?: boolean;
    scrapPricePerTon?: number;
    message?: string;
  }>({
    queryKey: ["/api/scrap-floor", model, safeBuy],
    queryFn: () => fetch(`/api/scrap-floor?${params.toString()}`).then(r => r.json()),
    enabled: !!model,
    staleTime: 5 * 60 * 1000,
  });

  if (!model || isLoading) return null;
  if (!data?.found) return null;

  const { scrapFloor, minimumOffer, guardedSafeBuy, wasGuarded, curbWeight, scrapPricePerTon } = data;

  return (
    <div className="rounded-md border border-zinc-500/30 bg-zinc-500/8 px-3 py-2 space-y-1.5" data-testid="card-scrap-floor">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-widest text-zinc-400 font-semibold">🔩 Scrap Floor (Zero-Risk Guard)</span>
        <span className="text-[10px] text-muted-foreground font-mono">{curbWeight?.toLocaleString()} lbs · ${scrapPricePerTon}/ton</span>
      </div>
      <div className="flex items-end gap-4 flex-wrap">
        <div>
          <div className="text-[10px] text-muted-foreground">Scrap Value</div>
          <div className="font-bold text-zinc-300 text-base">${scrapFloor?.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Min Offer (+$200 buffer)</div>
          <div className="font-bold text-amber-400 text-base">${minimumOffer?.toLocaleString()}</div>
        </div>
        {wasGuarded && (
          <div className="ml-auto">
            <div className="text-[10px] text-muted-foreground">Guarded Offer</div>
            <div className="font-bold text-orange-400 text-base">${guardedSafeBuy?.toLocaleString()}</div>
          </div>
        )}
      </div>
      {wasGuarded && (
        <div className="flex items-center gap-1.5 rounded px-2 py-1 bg-orange-500/10 border border-orange-500/30 text-[10px] text-orange-400 font-semibold" data-testid="badge-scrap-guard-triggered">
          ⚠️ GUARD TRIGGERED — Safe Buy raised to ${guardedSafeBuy?.toLocaleString()} (was below scrap min + $200)
        </div>
      )}
    </div>
  );
}

// ─── Reality Check Panel (Consensus of 3) ─────────────────────────────────────

interface ConsensusData {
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
}

function RealityCheckPanel({ make, model, year, mileage }: {
  make: string | null; model: string | null; year: number | null; mileage: number | null;
}) {
  const params = new URLSearchParams();
  if (make) params.set("make", make);
  if (model) params.set("model", model);
  if (year) params.set("year", String(year));
  if (mileage) params.set("mileage", String(mileage));

  const { data, isLoading } = useQuery<ConsensusData>({
    queryKey: ["/api/consensus-valuation", make, model, year, mileage],
    queryFn: () => fetch(`/api/consensus-valuation?${params.toString()}`).then(r => r.json()),
    enabled: !!(make && model && year),
    staleTime: 10 * 60 * 1000,
  });

  if (!make || !model || !year) return null;

  if (isLoading) {
    return (
      <div className="rounded-md border border-blue-500/20 bg-blue-500/5 px-3 py-2 animate-pulse">
        <div className="text-[10px] uppercase tracking-widest text-blue-400 font-semibold mb-2">📊 Consensus of 3 — Loading…</div>
        <div className="h-4 bg-blue-500/10 rounded w-3/4" />
      </div>
    );
  }
  if (!data) return null;

  const { sources, consensusValue, localDealerAvg, safeBuyOffer, marginPct, noMarginAlert } = data;

  return (
    <div className="rounded-md border border-cyan-500/30 bg-cyan-500/5 px-3 py-2.5 space-y-2.5" data-testid="card-reality-check">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-widest text-cyan-400 font-semibold">📊 Consensus of 3 — Reality Check</span>
        {noMarginAlert ? (
          <span className="flex items-center gap-1 text-[10px] font-bold text-red-400 bg-red-500/15 border border-red-500/40 rounded px-1.5 py-0.5" data-testid="badge-no-margin-alert">
            <ShieldAlert className="w-3 h-3" /> ⚠️ NO MARGIN
          </span>
        ) : (
          <span className="text-[10px] text-emerald-400 font-semibold">{marginPct}% margin</span>
        )}
      </div>

      {/* 3 Sources */}
      <div className="grid grid-cols-3 gap-2">
        {([
          { key: "a", src: sources.a, color: "text-cyan-300" },
          { key: "b", src: sources.b, color: "text-purple-300" },
          { key: "c", src: sources.c, color: "text-amber-300" },
        ] as const).map(({ key, src, color }) => (
          <div key={key} className="text-center">
            <div className={`text-[9px] uppercase tracking-wide text-muted-foreground/70 mb-0.5 leading-tight`}>
              {key === "a" ? "MC FL Retail" : key === "b" ? "NADA Trade-In" : "BB Wholesale"}
            </div>
            <div className={`font-bold text-sm font-mono ${color}`} data-testid={`text-consensus-source-${key}`}>
              ${src.value.toLocaleString()}
            </div>
            <div className="text-[9px] text-muted-foreground/50">
              {key === "a" && (src as any).status === "live" ? `${(src as any).sampleSize} live` : "est."}
            </div>
          </div>
        ))}
      </div>

      {/* Correction line */}
      <div className="flex items-center justify-between text-[10px] border-t border-cyan-500/20 pt-2">
        <span className="text-muted-foreground">Avg → −12% FL Correction</span>
        <span className="font-mono text-cyan-300 font-bold">${consensusValue.toLocaleString()} consensus</span>
      </div>

      {/* Side-by-side: Local Dealer Avg vs Safe Buy */}
      <div className="grid grid-cols-2 gap-2 border-t border-cyan-500/20 pt-2">
        <div className="rounded bg-zinc-800/60 px-2 py-1.5 text-center">
          <div className="text-[9px] uppercase tracking-wide text-muted-foreground/70 mb-0.5">Local Dealer Avg</div>
          <div className="font-bold text-base text-foreground font-mono" data-testid="text-local-dealer-avg">${localDealerAvg.toLocaleString()}</div>
          <div className="text-[9px] text-muted-foreground/50">MarketCheck FL</div>
        </div>
        <div className={`rounded px-2 py-1.5 text-center ${noMarginAlert ? "bg-red-500/15 border border-red-500/30" : "bg-emerald-500/10 border border-emerald-500/30"}`}>
          <div className="text-[9px] uppercase tracking-wide text-muted-foreground/70 mb-0.5">Safe Buy Offer</div>
          <div className={`font-bold text-base font-mono ${noMarginAlert ? "text-red-400" : "text-emerald-400"}`} data-testid="text-safe-buy-offer">${safeBuyOffer.toLocaleString()}</div>
          <div className="text-[9px] text-muted-foreground/50">−recon −transport −profit</div>
        </div>
      </div>
    </div>
  );
}

// ─── Local Pulse Badge ────────────────────────────────────────────────────────

function LocalPulseBadge({ make, model, year, mileage, compact = false }: {
  make: string | null;
  model: string | null;
  year: number | null;
  mileage: number | null;
  compact?: boolean;
}) {
  const isTier3 = (mileage && mileage > 150000) || (year && (new Date().getFullYear() - year) > 15);
  const params = new URLSearchParams();
  if (make) params.set("make", make);
  if (model) params.set("model", model);
  if (year) params.set("year", String(year));

  const { data, isLoading, isError } = useQuery<{
    localAnchor: number | null;
    avgSoldPrice: number | null;
    sampleSize: number;
    priceMin?: number;
    priceMax?: number;
    message?: string;
  }>({
    queryKey: ["/api/local-pulse", make, model, year],
    queryFn: () => fetch(`/api/local-pulse?${params.toString()}`).then(r => r.json()),
    enabled: !!(make && model && isTier3),
    staleTime: 5 * 60 * 1000,
  });

  if (!isTier3) return null;
  if (isLoading) return (
    <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/50 border border-border rounded px-1.5 py-0.5">
      <Loader2 className="w-2.5 h-2.5 animate-spin" /> Local Pulse…
    </span>
  );
  if (isError || !data?.localAnchor) return (
    <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/40 border border-border/40 rounded px-1.5 py-0.5" title="No local sales data available">
      📍 No local data
    </span>
  );

  if (compact) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 cursor-default"
        title={`Central FL Backyard Reality: Avg sold $${data.avgSoldPrice?.toLocaleString()} (${data.sampleSize} sales, >150K mi). Local Cash Anchor: $${data.localAnchor.toLocaleString()} (avg − $500 inconvenience fee)`}
        data-testid="badge-local-pulse-compact"
      >
        📍 ${data.localAnchor.toLocaleString()}
      </span>
    );
  }

  return (
    <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3 py-2.5 space-y-1" data-testid="card-local-pulse">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-widest text-cyan-400 font-semibold">📍 Backyard Reality (Central FL)</span>
        <span className="text-[10px] text-muted-foreground">{data.sampleSize} sales · &gt;150K mi</span>
      </div>
      <div className="flex items-end gap-4">
        <div>
          <div className="text-[10px] text-muted-foreground">Avg Sold Price</div>
          <div className="font-bold text-cyan-400 text-base">${data.avgSoldPrice?.toLocaleString()}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Local Cash Anchor</div>
          <div className="font-bold text-emerald-400 text-base">${data.localAnchor.toLocaleString()}</div>
          <div className="text-[10px] text-muted-foreground">avg − $500 inconvenience fee</div>
        </div>
        {data.priceMin && data.priceMax && (
          <div className="ml-auto text-right">
            <div className="text-[10px] text-muted-foreground">Range</div>
            <div className="text-xs text-muted-foreground font-mono">${data.priceMin.toLocaleString()} – ${data.priceMax.toLocaleString()}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Velocity Gauge Badge ─────────────────────────────────────────────────────
function VelocityBadge({
  make, model, year, mileage, vin,
}: {
  make: string | null; model: string | null; year: number | null;
  mileage?: number | null; vin?: string | null;
}) {
  const params = new URLSearchParams();
  if (vin)   params.set("vin",   vin);
  if (make)  params.set("make",  make);
  if (model) params.set("model", model);
  if (year)  params.set("year",  String(year));
  if (mileage) params.set("miles", String(mileage));

  const enabled = !!(vin || (make && model && year));

  const { data, isLoading } = useQuery<{
    mds: number | null;
    tier: string;
    multiplier: number;
    holdingCost: number;
    error: string | null;
  }>({
    queryKey: ["/api/velocity", vin, make, model, year],
    queryFn: () => fetch(`/api/velocity?${params.toString()}`).then(r => r.json()),
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });

  if (!enabled) return null;
  if (isLoading) return (
    <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/50 border border-border/40 rounded px-1.5 py-0.5 shrink-0">
      <Loader2 className="w-2.5 h-2.5 animate-spin" /> Velocity…
    </span>
  );
  if (!data || data.error || data.mds === null) return null;

  const { mds, tier, holdingCost } = data;
  const mdsRound = Math.round(mds);

  if (tier === "hot") return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border border-green-500/50 bg-green-500/10 text-green-400 shrink-0 cursor-default"
      title={`Market Days Supply: ${mdsRound}d · MDS < 30 → Hot market · Velocity multiplier ×1.05 · Holding cost $${holdingCost.toLocaleString()}`}
      data-testid={`badge-velocity-hot`}
    >
      🔥 High Velocity — {mdsRound}d Turn
    </span>
  );
  if (tier === "slow") return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border border-blue-500/50 bg-blue-500/10 text-blue-400 shrink-0 cursor-default"
      title={`Market Days Supply: ${mdsRound}d · MDS > 60 → Slow mover · Velocity multiplier ×0.90 · Holding cost $${holdingCost.toLocaleString()}`}
      data-testid={`badge-velocity-slow`}
    >
      🧊 Slow Mover — {mdsRound}d Turn
    </span>
  );
  return (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border border-yellow-500/40 bg-yellow-500/10 text-yellow-400 shrink-0 cursor-default"
      title={`Market Days Supply: ${mdsRound}d · Balanced market · Velocity multiplier ×1.00`}
      data-testid={`badge-velocity-normal`}
    >
      ⚡ {mdsRound}d Turn
    </span>
  );
}

// ─── Photo lightbox ───────────────────────────────────────────────────────────

function PhotoLightbox({ photos, positions, initialIndex, onClose }: {
  photos: string[];
  positions: string[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(initialIndex);
  const prev = () => setIdx((i) => (i - 1 + photos.length) % photos.length);
  const next = () => setIdx((i) => (i + 1) % photos.length);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") prev();
      if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center"
      onClick={onClose}
      data-testid="lightbox-overlay"
    >
      <div className="relative w-full max-w-4xl px-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-white font-semibold text-sm">{positions[idx] || `Photo ${idx + 1}`}</span>
            <span className="text-white/40 text-xs">{idx + 1} / {photos.length}</span>
          </div>
          <button onClick={onClose} className="text-white/60 hover:text-white transition-colors" data-testid="lightbox-close">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="relative bg-black rounded-xl overflow-hidden" style={{ maxHeight: "70vh" }}>
          <img
            src={photos[idx]}
            alt={positions[idx] || `Photo ${idx + 1}`}
            className="w-full h-full object-contain"
            style={{ maxHeight: "70vh" }}
            data-testid={`lightbox-photo-${idx}`}
          />
        </div>

        <div className="flex items-center justify-center gap-4 mt-4">
          <button
            onClick={prev}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
            data-testid="lightbox-prev"
          >
            <ChevronRight className="w-5 h-5 rotate-180" />
          </button>
          <div className="flex gap-1.5">
            {photos.map((_, i) => (
              <button
                key={i}
                onClick={() => setIdx(i)}
                className={`w-2 h-2 rounded-full transition-colors ${i === idx ? "bg-orange-400" : "bg-white/30 hover:bg-white/50"}`}
                data-testid={`lightbox-dot-${i}`}
              />
            ))}
          </div>
          <button
            onClick={next}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
            data-testid="lightbox-next"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 mt-4 overflow-x-auto pb-1 justify-center">
          {photos.map((photo, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={`shrink-0 w-16 h-12 rounded overflow-hidden border-2 transition-colors ${i === idx ? "border-orange-400" : "border-white/20 hover:border-white/50"}`}
              data-testid={`lightbox-thumb-${i}`}
            >
              <img src={photo} alt={positions[i]} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Triage Deal Sheet (per-lead expandable panel) ───────────────────────────

function TriageDealSheet({ lead, selected = false, onToggle, onDelete, selectMode = false }: { lead: DashboardLead; selected?: boolean; onToggle?: () => void; onDelete?: () => void; selectMode?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [mutedKeys, setMutedKeys] = useState<Record<string, boolean>>({});
  const [detailLoaded, setDetailLoaded] = useState(false);

  const { data: detail, isLoading } = useQuery<{ lead: LeadDetail }>({
    queryKey: ["/api/leads", String(lead.id)],
    enabled: expanded,
  });

  useEffect(() => {
    if (detail?.lead?.deductions && !detailLoaded) {
      try {
        const saved = JSON.parse(detail.lead.deductions);
        if (saved?.aiOverrides) {
          setMutedKeys(saved.aiOverrides);
        }
      } catch {}
      setDetailLoaded(true);
    }
  }, [detail, detailLoaded]);

  const aiData: AiDamageData | null = useMemo(() => {
    try {
      return detail?.lead?.aiDamageFindings ? JSON.parse(detail.lead.aiDamageFindings) : null;
    } catch { return null; }
  }, [detail?.lead?.aiDamageFindings]);

  const damageTags: string[] = useMemo(() => {
    if (!aiData) return [];
    if (aiData.damageTags?.length) return aiData.damageTags;
    return aiData.findings?.flatMap((f) => f.issues) ?? [];
  }, [aiData]);

  const photos: string[] = detail?.lead?.photos ?? [];
  const photoPositions: string[] = aiData?.photoPositions ?? photos.map((_, i) => ["Front", "Rear", "Left Side", "Right Side", "Interior"][i] ?? `Photo ${i + 1}`);

  const autoCheckedKeys = useMemo(() => {
    const result: Record<string, boolean> = {};
    for (const tag of damageTags) {
      const key = mapTagToDeductionKey(tag);
      if (key) result[key] = true;
    }
    return result;
  }, [damageTags]);

  const saveMutation = useMutation({
    mutationFn: async (overrides: Record<string, boolean>) => {
      const existing = (() => {
        try { return detail?.lead?.deductions ? JSON.parse(detail.lead.deductions) : {}; } catch { return {}; }
      })();
      await apiRequest("PATCH", `/api/leads/${lead.id}/deductions`, {
        deductions: { ...existing, aiOverrides: overrides },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/leads", String(lead.id)] }),
  });

  const toggleMute = useCallback((key: string) => {
    const next = { ...mutedKeys, [key]: !mutedKeys[key] };
    setMutedKeys(next);
    saveMutation.mutate(next);
  }, [mutedKeys, saveMutation]);

  const baseOffer = lead.estimateLow ?? 0;
  const totalDeductions = DEDUCTIONS.reduce((sum, d) => {
    if (autoCheckedKeys[d.key] && !mutedKeys[d.key]) return sum + d.amount;
    return sum;
  }, 0);
  const netOffer = Math.max(0, baseOffer - totalDeductions);

  const openLightbox = (i: number) => {
    setLightboxIndex(i);
    setLightboxOpen(true);
  };

  // ── Sniper-Vision computed values ──────────────────────────────────────────
  const retailExit   = lead.adjMmrManual ?? lead.retailCeiling ?? lead.marketValue ?? lead.estimateHigh ?? 0;
  const askPrice     = lead.estimateLow ?? lead.price ?? 0;
  const sniperTarget = Math.round(retailExit * 0.70);
  const wholesaleFloor = Math.round(retailExit * 0.73);
  const isSniper     = askPrice > 0 && retailExit > 0 && askPrice <= sniperTarget;

  const HIGH_MOTIVATION_KEYWORDS = ["moving","must sell","motivated","relocating","divorce","estate","need to sell","need cash","reduced","serious offer","price drop","negotiable","priced to sell","below market","fire sale","liquidat"];
  const isHighMotivation = HIGH_MOTIVATION_KEYWORDS.some(kw => (lead.title ?? "").toLowerCase().includes(kw));

  const pingMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/leads/${lead.id}/ping-wholesalers`, {}),
    onSuccess: (data: any) => {
      toast({
        title: data.demoMode ? "Demo Blast Simulated" : `📢 Blast sent to ${data.sentCount} dealers`,
        description: data.smsBody?.slice(0, 100),
      });
    },
    onError: () => toast({ title: "Blast failed", variant: "destructive" }),
  });

  // Card border / glow
  const cardClass = isSniper
    ? "border-green-500/50 bg-green-500/[0.04] shadow-[0_0_24px_rgba(39,174,96,0.12)]"
    : lead.valuationTier === "CLASSIC"
      ? "border-amber-500/60 bg-amber-500/5 shadow-[0_0_0_1px_rgba(245,158,11,0.15)]"
      : selected
        ? "border-blue-500/60 bg-blue-500/5"
        : "border-border";

  return (
    <div className={`border rounded-xl overflow-hidden transition-all ${cardClass}`} data-testid={`triage-sheet-${lead.id}`}>

      {/* ── Margin Meter — always at the very top ─────────────────────────── */}
      {retailExit > 0 && askPrice > 0 && (
        <div className="px-0 pt-0 border-b border-border/40">
          <MarginMeter
            buyPrice={askPrice}
            retailValue={retailExit}
            isClassic={lead.valuationTier === "CLASSIC"}
          />
        </div>
      )}

      {/* ── Sniper-Vision 3-Column Header ─────────────────────────────────── */}
      <div className="flex items-stretch min-h-[72px]">
        {/* Select checkbox */}
        {selectMode && (
          <button
            className="flex items-center justify-center px-3 bg-card hover:bg-muted/10 transition-colors border-r border-border shrink-0"
            onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
            data-testid={`checkbox-triage-select-${lead.id}`}
            aria-label={selected ? "Deselect lead" : "Select lead"}
          >
            {selected ? <CheckSquare className="w-4 h-4 text-blue-400" /> : <Square className="w-4 h-4 text-muted-foreground" />}
          </button>
        )}

        {/* Expand trigger — covers left + center columns */}
        <div
          className="flex-1 flex items-start gap-3 px-3 py-3 cursor-pointer hover:bg-white/[0.02] transition-colors min-w-0"
          onClick={() => setExpanded((e) => !e)}
          data-testid={`button-expand-triage-${lead.id}`}
        >
          {/* Chevron */}
          <div className="shrink-0 mt-1">
            {expanded
              ? <ChevronDown className="w-4 h-4 text-orange-400" />
              : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          </div>

          {/* LEFT COLUMN — The Asset */}
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm leading-snug" data-testid={`text-triage-title-${lead.id}`}>
                {[lead.year, lead.make, lead.model].filter(Boolean).join(" ") || lead.title}
              </span>
              {lead.valuationTier === "CLASSIC" && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-amber-500/50 bg-amber-500/10 text-amber-400 uppercase tracking-wider shrink-0" data-testid={`badge-classic-triage-${lead.id}`}>
                  <Trophy className="w-2.5 h-2.5" /> Classic
                </span>
              )}
              {isHighMotivation && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-red-500/50 bg-red-500/10 text-red-400 uppercase tracking-wider shrink-0" data-testid={`badge-motivation-${lead.id}`}>
                  🔥 High Motivation
                </span>
              )}
              {isSniper && (
                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-green-500/50 bg-green-500/10 text-green-400 uppercase tracking-wider shrink-0" data-testid={`badge-sniper-${lead.id}`}>
                  🎯 Below Sniper
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {[lead.vin && `VIN ${lead.vin}`, lead.mileage && `${lead.mileage.toLocaleString()} mi`, lead.location].filter(Boolean).join(" · ") || timeAgo(lead.createdAt)}
            </p>
            <VelocityBadge make={lead.make} model={lead.model} year={lead.year} mileage={lead.mileage} vin={lead.vin} />
          </div>

          {/* CENTER COLUMN — The Math */}
          {retailExit > 0 ? (
            <div className="shrink-0 text-right space-y-1 pr-1 hidden sm:block">
              <div className="flex items-center justify-end gap-2">
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Retail Exit</span>
                <span className="font-mono font-bold text-sm text-foreground">{formatCurrency(retailExit)}</span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">70% Sniper</span>
                <span className={`font-mono font-bold text-sm ${isSniper ? "text-green-400" : "text-orange-400"}`}>{formatCurrency(sniperTarget)}</span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Wholesale Floor</span>
                <span className="font-mono text-xs text-blue-400">{formatCurrency(wholesaleFloor)}</span>
              </div>
            </div>
          ) : askPrice > 0 ? (
            <div className="shrink-0 text-right hidden sm:block">
              <p className="text-[10px] text-muted-foreground">Asking Price</p>
              <p className="font-mono font-bold text-sm text-cyan-400">{formatCurrency(askPrice)}</p>
            </div>
          ) : null}
        </div>

        {/* RIGHT COLUMN — Action Buttons (do NOT propagate clicks to expand) */}
        <div
          className="shrink-0 flex flex-col items-end justify-center gap-1.5 px-3 py-3 border-l border-border/40"
          onClick={(e) => e.stopPropagation()}
        >
          {lead.sellerPhone && (
            <a href={`tel:${lead.sellerPhone}`} data-testid={`button-triage-call-${lead.id}`}>
              <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs border-green-500/40 text-green-400 hover:bg-green-500/10 whitespace-nowrap">
                📞 <span className="hidden sm:inline ml-1">Call Seller</span>
              </Button>
            </a>
          )}
          {lead.sellerPhone && (
            <a href={`sms:${lead.sellerPhone}`} data-testid={`button-triage-text-${lead.id}`}>
              <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/10 whitespace-nowrap">
                <MessageSquare className="w-3 h-3" /><span className="hidden sm:inline ml-1">Text</span>
              </Button>
            </a>
          )}
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 whitespace-nowrap"
            onClick={() => pingMutation.mutate()}
            disabled={pingMutation.isPending}
            data-testid={`button-triage-ping-${lead.id}`}
            title="Send D2D SMS blast to matched wholesalers"
          >
            {pingMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "📢"}<span className="hidden sm:inline ml-1">Ping Wholesalers</span>
          </Button>
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(); }}
              className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground/40 hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Delete listing"
              data-testid={`button-triage-delete-${lead.id}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expanded panel */}
      {expanded && (
        <div className="border-t border-border bg-background/50 p-3 sm:p-4 space-y-4 sm:space-y-5" data-testid={`triage-panel-${lead.id}`}>
          {isLoading && (
            <div className="text-center py-6 text-sm text-muted-foreground">Loading triage data…</div>
          )}

          {!isLoading && !lead.estimateLow && !lead.estimateHigh && (
            <div className="space-y-3">
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border border-cyan-500/50 bg-cyan-500/10 text-cyan-400 uppercase tracking-wider">📌 Imported Lead</span>
                  {lead.sentinelAddedAt && (
                    <span className="text-[10px] text-muted-foreground">imported {timeAgo(lead.sentinelAddedAt)}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {lead.price && (
                    <div>
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wider">Asking Price</p>
                      <p className="text-lg font-bold text-cyan-400 font-mono">{formatCurrency(lead.price)}</p>
                    </div>
                  )}
                  {lead.mileage && (
                    <div>
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wider">Mileage</p>
                      <p className="text-base font-semibold font-mono">{lead.mileage.toLocaleString()} mi</p>
                    </div>
                  )}
                  {lead.location && (
                    <div>
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wider">Location</p>
                      <p className="text-sm">{lead.location}</p>
                    </div>
                  )}
                  {lead.year && (
                    <div>
                      <p className="text-[10px] text-muted-foreground mb-0.5 uppercase tracking-wider">Year / Make / Model</p>
                      <p className="text-sm font-semibold">{lead.year} {lead.make} {lead.model}</p>
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-300">
                  ⚠️ No valuation yet — open Full Lead Detail to run an appraisal and unlock the deal breakdown.
                </div>
                {lead.url && (
                  <a href={lead.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="outline" className="w-full text-xs border-blue-500/40 text-blue-400 hover:bg-blue-500/10">
                      View Original Listing →
                    </Button>
                  </a>
                )}
                <Link href={`/lead/${lead.id}`}>
                  <Button size="sm" className="w-full text-xs bg-orange-500/20 border border-orange-500/40 text-orange-400 hover:bg-orange-500/30" data-testid={`button-open-lead-imported-${lead.id}`}>
                    Open Lead Detail &amp; Run Appraisal →
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {!isLoading && (lead.estimateLow || lead.estimateHigh) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

              {/* LEFT: AI Tags + Condition Ledger */}
              <div className="space-y-4">

                {/* AI damage tags */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-purple-400">AI Damage Scan</h4>
                    {aiData?.analyzedAt && (
                      <span className="text-[10px] text-muted-foreground/60 ml-auto">{timeAgo(aiData.analyzedAt)}</span>
                    )}
                  </div>
                  {damageTags.length === 0 ? (
                    <p className="text-xs text-muted-foreground/60 italic">
                      {aiData ? "No defects detected by AI." : "AI scan pending — no photos or analysis not yet complete."}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {damageTags.map((tag, i) => {
                        const deductKey = mapTagToDeductionKey(tag);
                        return (
                          <span
                            key={i}
                            className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                              deductKey
                                ? "bg-amber-500/15 text-amber-400 border border-amber-500/25"
                                : "bg-muted text-muted-foreground border border-border"
                            }`}
                            data-testid={`tag-damage-${lead.id}-${i}`}
                          >
                            {tag}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Condition Ledger */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Wrench className="w-3.5 h-3.5 text-primary" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">Condition Ledger</h4>
                  </div>
                  <div className="space-y-2">
                    {DEDUCTIONS.map((d) => {
                      const isAutoChecked = !!autoCheckedKeys[d.key];
                      const isMuted = !!mutedKeys[d.key];
                      const isActive = isAutoChecked && !isMuted;

                      return (
                        <div
                          key={d.key}
                          className={`px-3 py-2 rounded-lg border transition-colors ${
                            isActive ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-card/50"
                          }`}
                          data-testid={`deduction-row-${lead.id}-${d.key}`}
                        >
                          {/* Top line: checkbox + label + amount */}
                          <div className="flex items-center gap-2.5">
                            <div className={`shrink-0 ${isActive ? "text-amber-400" : "text-muted-foreground/30"}`}>
                              {isActive ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                            </div>
                            <span className={`flex-1 text-sm min-w-0 ${isMuted ? "line-through text-muted-foreground/50" : ""}`}>
                              {d.label}
                            </span>
                            <span className={`text-sm font-mono font-semibold shrink-0 ${isActive ? "text-red-400" : "text-muted-foreground/40"}`}>
                              {isActive ? `−${formatCurrency(d.amount)}` : "—"}
                            </span>
                          </div>
                          {/* Second line: AI badge + Mute button (only when AI detected) */}
                          {isAutoChecked && (
                            <div className="flex items-center justify-between mt-1.5 pl-6">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 uppercase tracking-wider">
                                AI detected
                              </span>
                              <button
                                onClick={() => toggleMute(d.key)}
                                className={`flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded border transition-colors ${
                                  isMuted
                                    ? "border-green-500/40 text-green-400 bg-green-500/10 hover:bg-green-500/20"
                                    : "border-muted-foreground/20 text-muted-foreground hover:border-amber-400 hover:text-amber-400"
                                }`}
                                data-testid={`button-mute-${lead.id}-${d.key}`}
                              >
                                {isMuted ? <><Eye className="w-3 h-3" /> Unmute</> : <><EyeOff className="w-3 h-3" /> Mute AI</>}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Net Offer Calculator */}
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-primary flex items-center gap-2">
                    <DollarSign className="w-3.5 h-3.5" /> Net Offer Calculator
                  </h4>
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Base Offer (Est. Low)</span>
                      <span className="font-mono font-semibold">{formatCurrency(baseOffer)}</span>
                    </div>
                    {DEDUCTIONS.filter((d) => autoCheckedKeys[d.key] && !mutedKeys[d.key]).map((d) => (
                      <div key={d.key} className="flex justify-between text-sm">
                        <span className="text-muted-foreground text-xs pl-2">− {d.label}</span>
                        <span className="font-mono text-red-400 text-xs">−{formatCurrency(d.amount)}</span>
                      </div>
                    ))}
                    {totalDeductions > 0 && (
                      <div className="flex justify-between text-sm border-t border-border pt-1 mt-1">
                        <span className="text-muted-foreground text-xs">Total Deductions</span>
                        <span className="font-mono text-red-400 text-xs font-semibold">−{formatCurrency(totalDeductions)}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-primary/20">
                    <span className="font-bold text-sm">Net Offer</span>
                    <span className="font-bold text-xl text-green-400 font-mono" data-testid={`text-net-offer-${lead.id}`}>
                      {formatCurrency(netOffer)}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground/60">
                    Updates live as deductions are muted/unmuted · Mute AI to exclude a deduction without losing the finding
                  </p>
                </div>
              </div>

              {/* RIGHT: Photos */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Images className="w-3.5 h-3.5 text-blue-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">Photo History</h4>
                    <span className="text-[10px] text-muted-foreground">({photos.length} photo{photos.length !== 1 ? "s" : ""})</span>
                  </div>
                  {photos.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-blue-500/30 text-blue-400 hover:bg-blue-500/10"
                      onClick={() => openLightbox(0)}
                      data-testid={`button-view-history-${lead.id}`}
                    >
                      <ZoomIn className="w-3 h-3 mr-1" /> View Full History
                    </Button>
                  )}
                </div>

                {photos.length === 0 ? (
                  <div className="rounded-xl border border-border bg-muted/10 py-10 text-center">
                    <Images className="w-8 h-8 mx-auto mb-2 text-muted-foreground/30" />
                    <p className="text-xs text-muted-foreground/60">No photos submitted with this lead.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {photos.map((photo, i) => (
                      <button
                        key={i}
                        onClick={() => openLightbox(i)}
                        className="relative group rounded-lg overflow-hidden aspect-video bg-muted border border-border hover:border-orange-400/50 transition-colors"
                        data-testid={`photo-thumb-${lead.id}-${i}`}
                      >
                        <img src={photo} alt={photoPositions[i]} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                          <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-1.5 py-0.5">
                          <p className="text-[10px] text-white/90 font-medium">{photoPositions[i] || `Photo ${i + 1}`}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Quick jump to full lead page */}
                <Link href={`/lead/${lead.id}`}>
                  <Button variant="ghost" size="sm" className="w-full text-xs text-muted-foreground hover:text-foreground" data-testid={`button-open-lead-${lead.id}`}>
                    Open Full Lead Detail →
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Lightbox */}
      {lightboxOpen && photos.length > 0 && (
        <PhotoLightbox
          photos={photos}
          positions={photoPositions}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}

// ─── Sort types ───────────────────────────────────────────────────────────────

type SortKey = "createdAt" | "year" | "profit" | "title";
type SortDir = "asc" | "desc";
type ProfitFilter = "all" | "high" | "medium" | "low" | "street" | "auction" | "valuation";

// ─── Inline Deal Calculator (expanded row) ────────────────────────────────────

function DashboardDealCalculator({ retailValue, askingPrice }: { retailValue: number; askingPrice: number }) {
  const [deductions, setDeductions] = useState({ mechanical: 0, body: 0, interior: 0, tires: 0, transport: 250, other: 0 });
  const set = (k: keyof typeof deductions, v: string) => setDeductions(p => ({ ...p, [k]: parseFloat(v) || 0 }));
  const total = Object.values(deductions).reduce((a, b) => a + b, 0);
  const wholesale = Math.round(retailValue * 0.82);
  const maxBuy = Math.max(0, retailValue - total - 1500);
  const profit = retailValue - total - maxBuy;

  const rows: { key: keyof typeof deductions; label: string; icon: string }[] = [
    { key: "mechanical", label: "Mechanical", icon: "🔧" },
    { key: "body",       label: "Body/Paint",  icon: "🎨" },
    { key: "interior",   label: "Interior",    icon: "🪑" },
    { key: "tires",      label: "Tires",       icon: "⚙️" },
    { key: "transport",  label: "Transport",   icon: "🚛" },
    { key: "other",      label: "Other",       icon: "📋" },
  ];

  return (
    <div className="mt-4 border-t border-border/40 pt-4 space-y-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">⚖️ Deal Calculator</p>
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {rows.map(r => (
          <div key={r.key} className="space-y-0.5">
            <label className="text-[9px] text-muted-foreground flex items-center gap-1">{r.icon} {r.label}</label>
            <div className="relative">
              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[10px]">$</span>
              <input
                type="number"
                min={0}
                value={deductions[r.key] || ""}
                onChange={e => set(r.key, e.target.value)}
                placeholder="0"
                data-testid={`input-dash-deduct-${r.key}`}
                className="w-full pl-4 pr-1 py-1 text-xs text-right rounded border border-border bg-background focus:outline-none focus:ring-1 focus:ring-orange-500/50"
              />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-border bg-card p-3 text-center">
        <div>
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Retail</p>
          <p className="text-sm font-bold text-green-400">{formatCurrency(retailValue)}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Wholesale</p>
          <p className="text-sm font-bold text-blue-400">{formatCurrency(wholesale)}</p>
        </div>
        <div>
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Deductions</p>
          <p className="text-sm font-bold text-red-400">−{formatCurrency(total)}</p>
        </div>
        <div className="bg-orange-500/10 rounded border border-orange-500/30 px-2 py-1">
          <p className="text-[9px] uppercase tracking-wider text-orange-400 font-bold">Max Buy</p>
          <p className="text-base font-bold text-orange-400" data-testid="text-dash-maxbuy">{formatCurrency(maxBuy)}</p>
          <p className="text-[8px] text-muted-foreground">{profit >= 0 ? `~${formatCurrency(profit)} profit` : "⚠️ underwater"}</p>
        </div>
      </div>
    </div>
  );
}

// ─── Dashboard page ───────────────────────────────────────────────────────────

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [nextRefresh, setNextRefresh] = useState(300);
  const [profitFilter, setProfitFilter] = useState<ProfitFilter>("all");
  const [expandedLeadId, setExpandedLeadId] = useState<number | null>(null);
  const gridRef = useRef<HTMLElement>(null);

  const [fastCashLead, setFastCashLead] = useState<DashboardLead | null>(null);
  const [fastCashMsg, setFastCashMsg] = useState("");
  const [fastCashSafeBuy, setFastCashSafeBuy] = useState(0);
  const [sentLeadIds, setSentLeadIds] = useState<Record<number, { sentAt: Date; followUpAt: Date }>>({});

  // ── Search ──────────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");

  // ── Multi-select state ──────────────────────────────────────────────────────
  const [selectMode, setSelectMode] = useState(false);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<number>>(new Set());
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showStatusDialog, setShowStatusDialog] = useState(false);
  const [bulkTargetStatus, setBulkTargetStatus] = useState("Passed");
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const toggleSelectMode = () => {
    setSelectMode((m) => !m);
    setSelectedLeadIds(new Set());
  };
  const toggleLeadSelect = (id: number) =>
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const selectAll = () => {
    const allIds = [...recentOffers.map((l) => l.id), ...displayLeads.map((l) => l.id)];
    setSelectedLeadIds(new Set(allIds));
  };
  const clearSelection = () => setSelectedLeadIds(new Set());

  const bulkDeleteMutation = useMutation({
    mutationFn: () => apiRequest("DELETE", "/api/leads/bulk", { ids: Array.from(selectedLeadIds) }),
    onSuccess: () => {
      toast({ title: `Deleted ${selectedLeadIds.size} leads` });
      setSelectedLeadIds(new Set());
      setShowDeleteConfirm(false);
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });

  const singleDeleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/leads/${id}`),
    onSuccess: () => {
      toast({ title: "Listing deleted" });
      setPendingDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
    },
    onError: (err: any) => toast({ title: "Delete failed", description: err.message, variant: "destructive" }),
  });

  const bulkStatusMutation = useMutation({
    mutationFn: () => apiRequest("PATCH", "/api/leads/bulk-status", { ids: Array.from(selectedLeadIds), pipelineStatus: bulkTargetStatus }),
    onSuccess: () => {
      toast({ title: `${selectedLeadIds.size} leads moved to "${bulkTargetStatus}"` });
      setSelectedLeadIds(new Set());
      setShowStatusDialog(false);
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
    },
    onError: () => toast({ title: "Status update failed", variant: "destructive" }),
  });

  const bulkExportMutation = useMutation({
    mutationFn: () => apiRequest("POST", "/api/sheets/export", { leadIds: Array.from(selectedLeadIds) }),
    onSuccess: (data: any) => {
      toast({ title: `Exported ${data.leadsExported} leads to Google Sheets` });
      if (data.spreadsheetUrl) window.open(data.spreadsheetUrl, "_blank");
    },
    onError: () => toast({ title: "Export failed", variant: "destructive" }),
  });

  const buildEmailBody = () => {
    const sel = [...recentOffers, ...displayLeads].filter((l) => selectedLeadIds.has(l.id));
    const lines = sel.map((l) =>
      `${l.title} | ${l.mileage ? l.mileage.toLocaleString() + " mi" : "?"} | $${l.price?.toLocaleString() ?? "—"} | ${l.source} | ${l.sellerPhone ?? ""}`
    );
    return encodeURIComponent("Selected Leads:\n\n" + lines.join("\n"));
  };

  const fastCashMutation = useMutation({
    mutationFn: (leadId: number) => apiRequest("POST", `/api/leads/${leadId}/fast-cash-sms`, {}),
    onSuccess: (data: any, leadId: number) => {
      const now = new Date();
      const followUpAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);
      setSentLeadIds(prev => ({ ...prev, [leadId]: { sentAt: now, followUpAt } }));
      setFastCashLead(null);
      toast({ title: "Cash offer sent!", description: `Message sent. Follow-up in 12 hours.` });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
    },
    onError: (error: any) => {
      toast({ title: "SMS failed", description: error.message, variant: "destructive" });
    },
  });

  const [pounceLead, setPounceLead] = useState<DashboardLead | null>(null);
  const [pounceMsg, setPounceMsg] = useState("");
  const [pounceSentIds, setPounceSentIds] = useState<Set<number>>(new Set());

  const pounceMutation = useMutation({
    mutationFn: (leadId: number) => apiRequest("POST", `/api/leads/${leadId}/pounce-sms`, {}),
    onSuccess: (_data: any, leadId: number) => {
      setPounceSentIds(prev => new Set([...prev, leadId]));
      setPounceLead(null);
      toast({ title: "🦅 Pounced!", description: "Message sent — lead tagged HOT CASH LEAD." });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
    },
    onError: (error: any) => {
      toast({ title: "Pounce failed", description: error.message, variant: "destructive" });
    },
  });

  const { data, isLoading, dataUpdatedAt, refetch, isFetching } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard/data"],
    refetchInterval: 300000,
  });

  const [showGoldenGap, setShowGoldenGap] = useState(true);
  const { data: arbitrageData } = useQuery<{
    leads: Array<{
      id: number; title: string; year?: number; make?: string; model?: string;
      spread: number; retailReality: number; landedCost: number;
      tag: "GOLDEN_GAP" | "UNICORN"; sellerPhone?: string; sellerName?: string;
      source?: string; marketValue?: number; pipelineStatus?: string;
    }>;
    minGap: number;
    count: number;
  }>({
    queryKey: ["/api/arbitrage/golden-gaps"],
    refetchInterval: 300000,
  });

  useEffect(() => {
    setNextRefresh(300);
    const interval = setInterval(() => setNextRefresh((p) => Math.max(0, p - 1)), 1000);
    return () => clearInterval(interval);
  }, [dataUpdatedAt]);

  const streetLeads = data?.streetLeads ?? [];
  const auctionLeads = data?.auctionLeads ?? [];
  const valuationLeads = data?.valuationLeads ?? [];

  const matchesSearch = (lead: { title?: string; make?: string | null; model?: string | null; trim?: string | null; vin?: string | null; source?: string; location?: string | null; year?: number | null }) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return [lead.title, lead.make, lead.model, lead.trim, lead.vin, lead.source, lead.location, lead.year?.toString()]
      .some((field) => field?.toLowerCase().includes(q));
  };

  const recentOffers = useMemo(() =>
    streetLeads
      .filter((l) => l.estimateHigh || l.estimateLow || l.sentinelAddedAt)
      .filter(matchesSearch)
      .sort((a, b) => {
        const aP = a.sentinelAddedAt ? new Date(a.sentinelAddedAt).getTime() : 0;
        const bP = b.sentinelAddedAt ? new Date(b.sentinelAddedAt).getTime() : 0;
        if (aP !== bP) return bP - aP;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .slice(0, 20),
    [streetLeads, searchQuery]
  );

  const allLeads = useMemo(() => {
    const combined = [
      ...streetLeads.map((l) => ({ ...l, dataSource: "street" as const })),
      ...auctionLeads.map((l) => ({ ...l, dataSource: "auction" as const })),
      ...valuationLeads.map((l) => ({ ...l, dataSource: "valuation" as const })),
    ];
    return combined.sort((a, b) => {
      // Promoted leads (with sentinelAddedAt) always sort to the top
      const aPromoted = a.sentinelAddedAt ? new Date(a.sentinelAddedAt).getTime() : 0;
      const bPromoted = b.sentinelAddedAt ? new Date(b.sentinelAddedAt).getTime() : 0;
      if (aPromoted !== bPromoted) return bPromoted - aPromoted;
      // Then apply the user's chosen sort
      let cmp = 0;
      if (sortKey === "createdAt") cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      else if (sortKey === "year") cmp = (a.year || 0) - (b.year || 0);
      else if (sortKey === "profit") cmp = getProfit(a) - getProfit(b);
      else if (sortKey === "title") cmp = (a.title || "").localeCompare(b.title || "");
      return sortDir === "desc" ? -cmp : cmp;
    });
  }, [streetLeads, auctionLeads, valuationLeads, sortKey, sortDir]);

  function getProfit(lead: DashboardLead): number {
    const bestExit = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
    const cost = lead.price || lead.estimateLow || 0;
    return bestExit - cost;
  }

  function getBestValue(lead: DashboardLead): number {
    return lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(sortDir === "desc" ? "asc" : "desc");
    else { setSortKey(key); setSortDir("desc"); }
  }

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return <ArrowUpDown className="w-3 h-3 text-muted-foreground/50" />;
    return sortDir === "desc" ? <ChevronDown className="w-3 h-3 text-orange-400" /> : <ChevronUp className="w-3 h-3 text-orange-400" />;
  };

  const totalLeads = allLeads.length;
  const highProfit = allLeads.filter((l) => getProfit(l) >= 3000).length;
  const medProfit = allLeads.filter((l) => getProfit(l) >= 1500 && getProfit(l) < 3000).length;
  const lowProfit = allLeads.filter((l) => getProfit(l) < 1500).length;

  const displayLeads = useMemo(() => {
    let filtered = allLeads;
    if (profitFilter === "high") filtered = filtered.filter((l) => getProfit(l) >= 3000);
    else if (profitFilter === "medium") filtered = filtered.filter((l) => getProfit(l) >= 1500 && getProfit(l) < 3000);
    else if (profitFilter === "low") filtered = filtered.filter((l) => getProfit(l) < 1500);
    else if (profitFilter === "street") filtered = filtered.filter((l) => l.dataSource === "street");
    else if (profitFilter === "auction") filtered = filtered.filter((l) => l.dataSource === "auction");
    else if (profitFilter === "valuation") filtered = filtered.filter((l) => l.dataSource === "valuation");
    return filtered.filter(matchesSearch);
  }, [allLeads, profitFilter, searchQuery]);

  function toggleFilter(f: ProfitFilter) {
    setProfitFilter((prev) => (prev === f ? "all" : f));
    setExpandedLeadId(null);
    setTimeout(() => {
      gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  const refreshMin = Math.floor(nextRefresh / 60);
  const refreshSec = nextRefresh % 60;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <LayoutDashboard className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-bold" data-testid="text-page-title">Dealer Command Dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            {data?.generatedAt && (
              <span className="text-xs text-muted-foreground flex items-center gap-1 hidden sm:flex">
                <Clock className="h-3.5 w-3.5" /> Updated {timeAgo(data.generatedAt)}
              </span>
            )}
            <span className="text-xs text-muted-foreground hidden sm:block" data-testid="text-refresh-timer">
              Auto in {refreshMin}:{String(refreshSec).padStart(2, "0")}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-3 text-xs gap-1.5 border-orange-500/30 text-orange-400 hover:bg-orange-500/10 hover:border-orange-500/50"
              onClick={() => {
                refetch();
                queryClient.invalidateQueries({ queryKey: ["/api/arbitrage/golden-gaps"] });
                setNextRefresh(300);
              }}
              disabled={isFetching}
              data-testid="button-refresh-now"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              {isFetching ? "Importing…" : "Refresh Now"}
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-8">

        {/* ─── Page Search ──────────────────────────────────────────────────────── */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search all listings… (make, model, trim, VIN, location)"
            data-testid="input-page-search"
            className="w-full pl-9 pr-9 py-2.5 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/50 focus:border-orange-500/60 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              data-testid="button-clear-search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Stat tiles */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3" data-testid="stats-grid">
          <Card
            onClick={() => toggleFilter("all")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "all" ? "bg-card border-foreground/40 ring-2 ring-foreground/20" : "bg-card border-border hover:border-foreground/20"}`}
            data-testid="stat-filter-all"
          >
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Total Leads</p>
            <p className="text-2xl font-bold" data-testid="stat-total">{totalLeads}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("street")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "street" ? "bg-orange-500/20 border-orange-500/60 ring-2 ring-orange-500/30" : "bg-orange-500/10 border-orange-500/20 hover:border-orange-500/40"}`}
            data-testid="stat-filter-street"
          >
            <p className="text-[10px] uppercase tracking-wider text-orange-400 mb-1 flex items-center gap-1"><Car className="w-3 h-3" /> Street</p>
            <p className="text-2xl font-bold text-orange-400" data-testid="stat-street">{streetLeads.length}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("auction")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "auction" ? "bg-blue-500/20 border-blue-500/60 ring-2 ring-blue-500/30" : "bg-blue-500/10 border-blue-500/20 hover:border-blue-500/40"}`}
            data-testid="stat-filter-auction"
          >
            <p className="text-[10px] uppercase tracking-wider text-blue-400 mb-1 flex items-center gap-1"><Gavel className="w-3 h-3" /> Auction</p>
            <p className="text-2xl font-bold text-blue-400" data-testid="stat-auction">{auctionLeads.length}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("valuation")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "valuation" ? "bg-purple-500/20 border-purple-500/60 ring-2 ring-purple-500/30" : "bg-purple-500/10 border-purple-500/20 hover:border-purple-500/40"}`}
            data-testid="stat-filter-valuation"
          >
            <p className="text-[10px] uppercase tracking-wider text-purple-400 mb-1 flex items-center gap-1"><Wrench className="w-3 h-3" /> Appraisals</p>
            <p className="text-2xl font-bold text-purple-400" data-testid="stat-appraisals">{valuationLeads.length}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("high")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "high" ? "bg-green-500/20 border-green-500/60 ring-2 ring-green-500/30" : "bg-green-500/10 border-green-500/20 hover:border-green-500/40"}`}
            data-testid="stat-filter-high"
          >
            <p className="text-[10px] uppercase tracking-wider text-green-400 mb-1">Profit &gt; $3K</p>
            <p className="text-2xl font-bold text-green-400" data-testid="stat-high-profit">{highProfit}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("medium")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "medium" ? "bg-yellow-500/20 border-yellow-500/60 ring-2 ring-yellow-500/30" : "bg-yellow-500/10 border-yellow-500/20 hover:border-yellow-500/40"}`}
            data-testid="stat-filter-medium"
          >
            <p className="text-[10px] uppercase tracking-wider text-yellow-400 mb-1">$1.5K–$3K</p>
            <p className="text-2xl font-bold text-yellow-400" data-testid="stat-med-profit">{medProfit}</p>
          </Card>
          <Card
            onClick={() => toggleFilter("low")}
            className={`p-4 cursor-pointer transition-all select-none ${profitFilter === "low" ? "bg-red-500/20 border-red-500/60 ring-2 ring-red-500/30" : "bg-red-500/10 border-red-500/20 hover:border-red-500/40"}`}
            data-testid="stat-filter-low"
          >
            <p className="text-[10px] uppercase tracking-wider text-red-400 mb-1">&lt; $1.5K</p>
            <p className="text-2xl font-bold text-red-400" data-testid="stat-low-profit">{lowProfit}</p>
          </Card>
        </div>

        {/* ─── Arbitrage Engine: High-Value Deals ──────────────────────────────── */}
        {arbitrageData && arbitrageData.count > 0 && (
          <section data-testid="section-golden-gap">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Flame className="w-5 h-5 text-amber-400" />
                High-Value Deals
                <span className="text-xs font-normal text-muted-foreground ml-1">
                  Spread &gt; ${arbitrageData.minGap.toLocaleString()} MIN_GAP
                </span>
              </h2>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-amber-400 border-amber-400/40 text-xs">
                  {arbitrageData.count} deal{arbitrageData.count !== 1 ? "s" : ""}
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowGoldenGap((v) => !v)}
                  data-testid="button-toggle-golden-gap"
                  className="text-xs text-muted-foreground h-7 px-2"
                >
                  {showGoldenGap ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </Button>
              </div>
            </div>

            {showGoldenGap && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {arbitrageData.leads.map((lead) => {
                  const isUnicorn = lead.tag === "UNICORN";
                  return (
                    <Link key={lead.id} href={`/lead/${lead.id}`}>
                      <Card
                        className={`p-4 cursor-pointer transition-all hover:border-amber-400/50 ${
                          isUnicorn
                            ? "border-purple-500/40 bg-purple-500/5"
                            : "border-amber-400/30 bg-amber-400/5"
                        }`}
                        data-testid={`card-golden-gap-${lead.id}`}
                      >
                        {/* Tag badge */}
                        <div className="flex items-center justify-between mb-2">
                          {isUnicorn ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 flex items-center gap-1">
                              <Gem className="w-3 h-3" /> UNICORN ARBITRAGE
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 flex items-center gap-1">
                              <Flame className="w-3 h-3" /> GOLDEN GAP
                            </span>
                          )}
                          <span className="text-[10px] text-muted-foreground uppercase">
                            {lead.source || "—"}
                          </span>
                        </div>

                        {/* Title */}
                        <p className="text-sm font-semibold leading-snug mb-2 line-clamp-2">
                          {lead.title || `${lead.year} ${lead.make} ${lead.model}`}
                        </p>

                        {/* Spread */}
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] text-muted-foreground">Spread</span>
                          <span className={`text-base font-bold ${isUnicorn ? "text-purple-300" : "text-amber-300"}`}>
                            +${lead.spread.toLocaleString()}
                          </span>
                        </div>

                        {/* Math breakdown */}
                        <div className="space-y-0.5 text-[11px] text-muted-foreground border-t border-border/50 pt-2 mt-1">
                          <div className="flex justify-between">
                            <span>Retail Reality</span>
                            <span className="text-foreground">${lead.retailReality.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Landed Cost</span>
                            <span className="text-foreground">${lead.landedCost.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Recon + Transport</span>
                            <span className="text-foreground">$1,700</span>
                          </div>
                          {lead.marketValue && (
                            <div className="flex justify-between text-blue-400/80">
                              <span>AI Value</span>
                              <span>${lead.marketValue.toLocaleString()}</span>
                            </div>
                          )}
                        </div>

                        {/* Seller */}
                        {lead.sellerName && (
                          <p className="text-[11px] text-muted-foreground mt-2">
                            Seller: {lead.sellerName}
                            {lead.sellerPhone && (
                              <span className="text-green-400 ml-1">· {lead.sellerPhone}</span>
                            )}
                          </p>
                        )}
                      </Card>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Recent Offers table */}
        <section data-testid="section-recent-offers">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-orange-400" /> Recent Offers
            </h2>
            <span className="text-xs text-muted-foreground">{recentOffers.length} street lead offers</span>
          </div>
          {recentOffers.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No street lead offers yet. Submissions from FLCarbuys.com will appear here.</p>
            </Card>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm" data-testid="table-recent-offers">
                <thead>
                  <tr className="bg-muted/30 text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="text-left px-4 py-3 font-semibold">Timestamp</th>
                    <th className="text-left px-4 py-3 font-semibold">Vehicle</th>
                    <th className="text-right px-4 py-3 font-semibold">Offer Amount</th>
                    <th className="text-center px-4 py-3 font-semibold">Expire Timer</th>
                    <th className="text-center px-4 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOffers.map((lead) => (
                    <tr key={lead.id} className="border-t border-border hover:bg-muted/10 transition-colors cursor-pointer" onClick={() => setLocation(`/lead/${lead.id}`)} data-testid={`row-offer-${lead.id}`}>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap" data-testid={`text-offer-time-${lead.id}`}>{formatDate(lead.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div>
                          <span className="font-semibold" data-testid={`text-offer-vehicle-${lead.id}`}>{lead.title}</span>
                          {lead.vin && <span className="text-[10px] text-muted-foreground font-mono ml-2">{lead.vin}</span>}
                        </div>
                        {lead.mileage && <span className="text-xs text-muted-foreground">{lead.mileage.toLocaleString()} mi</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-bold whitespace-nowrap" data-testid={`text-offer-amount-${lead.id}`}>
                        <span className="text-orange-400">{formatCurrency(lead.estimateLow)} — {formatCurrency(lead.estimateHigh)}</span>
                      </td>
                      <td className="px-4 py-3 text-center"><OfferCountdown createdAt={lead.createdAt} /></td>
                      <td className="px-4 py-3 text-center">
                        {lead.sellerPhone ? (
                          <a href={`sms:${lead.sellerPhone}`} data-testid={`button-text-owner-${lead.id}`}>
                            <Button size="sm" variant="outline" className="h-8 px-3 text-xs border-green-500/40 text-green-400 hover:bg-green-500/10">
                              <MessageSquare className="w-3 h-3 mr-1" /> Text
                            </Button>
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground/50">No phone</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Triage Deal Sheet */}
        <section data-testid="section-triage-sheet">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" /> Triage Deal Sheet
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{recentOffers.length} street lead{recentOffers.length !== 1 ? "s" : ""} · click to expand</span>
              <Button size="sm" variant={selectMode ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={toggleSelectMode} data-testid="button-toggle-select-mode">
                <CheckSquare className="w-3 h-3 mr-1" />{selectMode ? "Cancel" : "Select"}
              </Button>
            </div>
          </div>
          {recentOffers.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No street leads yet. Submitted vehicles will appear here with full triage details.</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {recentOffers.map((lead) => (
                <TriageDealSheet
                  key={lead.id}
                  lead={lead}
                  selectMode={selectMode}
                  selected={selectedLeadIds.has(lead.id)}
                  onToggle={() => toggleLeadSelect(lead.id)}
                  onDelete={() => setPendingDeleteId(lead.id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Evaluation Grid */}
        <section ref={gridRef} data-testid="section-evaluation-grid">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-green-400" /> Evaluation Grid
              {profitFilter !== "all" && (
                <span className="text-xs font-normal text-muted-foreground ml-1">
                  — showing {displayLeads.length} of {totalLeads}
                </span>
              )}
            </h2>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-[10px]">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-500" /> &gt; $3,000</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> $1,500–$3,000</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> &lt; $1,500</span>
              </div>
              <Button size="sm" variant={selectMode ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={toggleSelectMode} data-testid="button-toggle-select-grid">
                <CheckSquare className="w-3 h-3 mr-1" />{selectMode ? "Cancel" : "Select"}
              </Button>
            </div>
          </div>

          {isLoading && <div className="text-center py-12 text-muted-foreground">Loading dashboard data…</div>}
          {!isLoading && allLeads.length === 0 && (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No tracked vehicles yet. Street leads, auction scrapes, and appraisals will appear here.</p>
            </Card>
          )}
          {!isLoading && allLeads.length > 0 && displayLeads.length === 0 && (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No leads match this filter. Click the active tile again to show all.</p>
            </Card>
          )}

          {allLeads.length > 0 && displayLeads.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm" data-testid="table-evaluation-grid">
                <thead>
                  <tr className="bg-muted/30 text-xs uppercase tracking-wider text-muted-foreground">
                    {selectMode && (
                      <th className="px-3 py-3 w-10">
                        <button
                          onClick={selectedLeadIds.size === displayLeads.length ? clearSelection : selectAll}
                          className="flex items-center"
                          data-testid="checkbox-select-all-grid"
                          title="Select/deselect all"
                        >
                          {selectedLeadIds.size > 0 && selectedLeadIds.size === displayLeads.length
                            ? <CheckSquare className="w-4 h-4 text-blue-400" />
                            : <Square className="w-4 h-4 text-muted-foreground" />}
                        </button>
                      </th>
                    )}
                    <th className="text-left px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("title")} data-testid="sort-title">
                      <span className="inline-flex items-center gap-1">Vehicle <SortIcon column="title" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold">Source</th>
                    <th className="text-center px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("year")} data-testid="sort-year">
                      <span className="inline-flex items-center gap-1">Year <SortIcon column="year" /></span>
                    </th>
                    <th className="text-right px-4 py-3 font-semibold">Asking / Cost</th>
                    <th className="text-right px-4 py-3 font-semibold">Market Value</th>
                    <th className="text-center px-4 py-3 font-semibold w-44">Margin Meter</th>
                    <th className="text-right px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("profit")} data-testid="sort-profit">
                      <span className="inline-flex items-center gap-1">Arb. Spread <SortIcon column="profit" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("createdAt")} data-testid="sort-date">
                      <span className="inline-flex items-center gap-1">Added <SortIcon column="createdAt" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold">
                      <span className="inline-flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5" />Risk</span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold">Contact</th>
                    <th className="w-8 px-2 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {displayLeads.map((lead) => {
                    const profit = getProfit(lead);
                    const arbColor = getArbitrageColor(profit);
                    const sourceLabel = lead.dataSource === "street" ? "Street" : lead.dataSource === "auction" ? "Auction" : "Appraisal";
                    const sourceBg = lead.dataSource === "street" ? "bg-orange-500/20 text-orange-400" : lead.dataSource === "auction" ? "bg-blue-500/20 text-blue-400" : "bg-purple-500/20 text-purple-400";
                    const isExpanded = expandedLeadId === lead.id;
                    const bestExit = getBestValue(lead);
                    const cost = lead.price || lead.estimateLow || 0;
                    const risk = getRiskFactor(lead.year, lead.mileage);
                    return (
                      <Fragment key={`${lead.dataSource}-${lead.id}`}>
                        <tr
                          className={`border-t transition-colors cursor-pointer ${lead.valuationTier === "CLASSIC" ? "border-amber-500/20" : "border-border"} ${isExpanded ? "bg-muted/20" : "hover:bg-muted/10"} ${selectedLeadIds.has(lead.id) ? "bg-blue-500/5" : lead.valuationTier === "CLASSIC" ? "bg-amber-500/5" : ""}`}
                          onClick={() => selectMode ? toggleLeadSelect(lead.id) : setExpandedLeadId(isExpanded ? null : lead.id)}
                          data-testid={`row-eval-${lead.id}`}
                        >
                          {selectMode && (
                            <td className="px-3 py-3 w-10" onClick={(e) => { e.stopPropagation(); toggleLeadSelect(lead.id); }}>
                              {selectedLeadIds.has(lead.id)
                                ? <CheckSquare className="w-4 h-4 text-blue-400" />
                                : <Square className="w-4 h-4 text-muted-foreground" />}
                            </td>
                          )}
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground/50 transition-transform shrink-0 ${isExpanded ? "rotate-180" : ""}`} />
                              {(lead.imageUrl || (lead.listingPhotos && lead.listingPhotos[0])) && (
                                <img
                                  src={lead.imageUrl || lead.listingPhotos![0]}
                                  alt="thumb"
                                  loading="lazy"
                                  className="w-10 h-10 rounded object-cover shrink-0 border border-border/40"
                                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                                  data-testid={`img-eval-thumb-${lead.id}`}
                                />
                              )}
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-orange-400" data-testid={`text-eval-title-${lead.id}`}>{lead.title}</span>
                                  {lead.valuationTier === "CLASSIC" && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-amber-500/50 bg-amber-500/10 text-amber-400 uppercase tracking-wider shrink-0" data-testid={`badge-classic-eval-${lead.id}`}>
                                      <Trophy className="w-2.5 h-2.5" /> Classic
                                    </span>
                                  )}
                                  {lead.sentinelAddedAt && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded border border-cyan-500/50 bg-cyan-500/10 text-cyan-400 uppercase tracking-wider shrink-0" data-testid={`badge-pinned-eval-${lead.id}`}>
                                      📌 Imported
                                    </span>
                                  )}
                                  <VelocityBadge make={lead.make} model={lead.model} year={lead.year} mileage={lead.mileage} vin={lead.vin} />
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {lead.vin && <span className="font-mono mr-2">{lead.vin}</span>}
                                  {lead.mileage && <span>{lead.mileage.toLocaleString()} mi</span>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${sourceBg}`} data-testid={`badge-source-${lead.id}`}>
                              {sourceLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-muted-foreground">{lead.year || "—"}</td>
                          <td className="px-4 py-3 text-right text-muted-foreground" data-testid={`cell-cost-${lead.id}`}>
                            <div className="flex items-center justify-end gap-1">
                              {lead.price ? formatCurrency(lead.price) : lead.estimateLow ? formatCurrency(lead.estimateLow) : "—"}
                              <span
                                title="Expand row to calculate estimated pickup logistics cost from Dundee"
                                className="text-blue-400/60 hover:text-blue-400 cursor-help"
                                data-testid={`icon-truck-${lead.id}`}
                              >
                                <Truck className="w-3 h-3" />
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>{formatCurrency(bestExit)}</span>
                              <LocalPulseBadge make={lead.make} model={lead.model} year={lead.year} mileage={lead.mileage} compact />
                            </div>
                          </td>
                          <td className="px-3 py-2 w-44">
                            <MarginMeter
                              buyPrice={cost}
                              retailValue={bestExit}
                              isClassic={lead.valuationTier === "CLASSIC"}
                            />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className={`inline-flex items-center gap-1 font-bold ${arbColor.text}`} data-testid={`text-eval-profit-${lead.id}`}>
                              {profit >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                              {formatCurrency(profit)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center text-muted-foreground whitespace-nowrap">{timeAgo(lead.createdAt)}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border uppercase tracking-wider ${risk.color}`} data-testid={`badge-risk-${lead.id}`}>
                              {risk.isTier3 && <ShieldAlert className="w-2.5 h-2.5" />}
                              {risk.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {lead.sellerPhone ? (
                              <a href={`sms:${lead.sellerPhone}`} onClick={(e) => e.stopPropagation()} data-testid={`button-text-eval-${lead.id}`}>
                                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-green-400 hover:bg-green-500/10">
                                  <Phone className="w-3.5 h-3.5" />
                                </Button>
                              </a>
                            ) : (
                              <span className="text-muted-foreground/30">—</span>
                            )}
                          </td>
                          <td className="px-1 py-3 text-center">
                            <button
                              onClick={(e) => { e.stopPropagation(); setPendingDeleteId(lead.id); }}
                              className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground/30 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                              title="Delete listing"
                              data-testid={`button-delete-eval-${lead.id}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`expand-${lead.id}`} className="border-t border-orange-500/20 bg-muted/10">
                            <td colSpan={10} className="px-6 py-5">
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                                {/* Vehicle info */}
                                <div className="space-y-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Vehicle Details</p>
                                  <div className="space-y-1 text-sm">
                                    <div className="flex justify-between"><span className="text-muted-foreground">Year</span><span className="font-mono">{lead.year || "—"}</span></div>
                                    <div className="flex justify-between"><span className="text-muted-foreground">Make</span><span>{lead.make || "—"}</span></div>
                                    <div className="flex justify-between"><span className="text-muted-foreground">Model</span><span>{lead.model || "—"}</span></div>
                                    {lead.trim && <div className="flex justify-between"><span className="text-muted-foreground">Trim</span><span>{lead.trim}</span></div>}
                                    {lead.vin && <div className="flex justify-between"><span className="text-muted-foreground">VIN</span><span className="font-mono text-xs">{lead.vin}</span></div>}
                                    {lead.mileage && <div className="flex justify-between"><span className="text-muted-foreground">Mileage</span><span className="font-mono">{lead.mileage.toLocaleString()} mi</span></div>}
                                  </div>
                                </div>
                                {/* Profit breakdown */}
                                <div className="space-y-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Deal Breakdown</p>
                                  <div className="space-y-1 text-sm">
                                    <div className="flex justify-between"><span className="text-muted-foreground">Best Exit</span><span className="font-mono text-green-400">{formatCurrency(bestExit)}</span></div>
                                    <div className="flex justify-between"><span className="text-muted-foreground">Cost / Ask</span><span className="font-mono text-red-400">−{formatCurrency(cost)}</span></div>
                                    <div className="flex justify-between border-t border-border pt-1 mt-1">
                                      <span className="text-muted-foreground font-semibold">Arb Spread</span>
                                      <span className={`font-bold font-mono ${arbColor.text}`}>{formatCurrency(profit)}</span>
                                    </div>
                                    <div className="flex justify-between items-center mt-1">
                                      <span className="text-muted-foreground">Rating</span>
                                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${arbColor.bg} ${arbColor.border} ${arbColor.text}`}>{arbColor.label}</span>
                                    </div>
                                  </div>
                                  {risk.isTier3 && (
                                    <div className="mt-2">
                                      <LocalPulseBadge make={lead.make} model={lead.model} year={lead.year} mileage={lead.mileage} />
                                    </div>
                                  )}
                                  <div className="mt-2">
                                    <ScrapFloorBadge model={lead.model} safeBuy={cost} />
                                  </div>
                                  <div className="mt-2">
                                    <LogisticsCard leadLocation={lead.location} leadId={lead.id} />
                                  </div>
                                </div>
                                {/* Contact & status */}
                                <div className="space-y-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Contact & Status</p>
                                  <div className="space-y-1 text-sm">
                                    <div className="flex justify-between"><span className="text-muted-foreground">Source</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${sourceBg}`}>{sourceLabel}</span></div>
                                    <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="text-xs">{lead.pipelineStatus || "—"}</span></div>
                                    {lead.sellerName && <div className="flex justify-between"><span className="text-muted-foreground">Name</span><span>{lead.sellerName}</span></div>}
                                    {lead.sellerPhone && (
                                      <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground">Phone</span>
                                        <a href={`sms:${lead.sellerPhone}`} className="text-green-400 hover:underline font-mono text-xs">{lead.sellerPhone}</a>
                                      </div>
                                    )}
                                    <div className="flex justify-between"><span className="text-muted-foreground">Added</span><span className="text-xs">{timeAgo(lead.createdAt)}</span></div>
                                  </div>
                                </div>
                                {/* Actions */}
                                <div className="space-y-2">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Actions</p>
                                  <div className="space-y-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="w-full text-xs border-orange-500/40 text-orange-400 hover:bg-orange-500/10"
                                      onClick={(e) => { e.stopPropagation(); setLocation(`/lead/${lead.id}`); }}
                                      data-testid={`button-open-lead-${lead.id}`}
                                    >
                                      Open Full Lead Detail →
                                    </Button>
                                    {lead.sellerPhone && (
                                      <a href={`sms:${lead.sellerPhone}`} onClick={(e) => e.stopPropagation()}>
                                        <Button size="sm" variant="outline" className="w-full text-xs border-green-500/40 text-green-400 hover:bg-green-500/10">
                                          <Phone className="w-3 h-3 mr-1" /> Text Seller
                                        </Button>
                                      </a>
                                    )}
                                    {risk.isTier3 && (() => {
                                      const alreadySent = sentLeadIds[lead.id] || lead.pipelineStatus === "CashOfferSent";
                                      const followUpTime = sentLeadIds[lead.id]?.followUpAt;
                                      const mmr = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
                                      const roughTi = mmr > 0 ? Math.round(mmr * 0.20) : 0;
                                      const safeBuy = roughTi + 500;
                                      const modelLabel = [lead.year, lead.make, lead.model].filter(Boolean).join(" ") || lead.title;
                                      const sellerFirst = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";
                                      const previewMsg = `Hi ${sellerFirst}, this is Alex with FLCarbuys. I've reviewed the mileage/age of your ${modelLabel}. Based on local Central FL cash-buy rates, I can offer $${safeBuy.toLocaleString()} cash and pick it up today. No inspection, no hassle. Does that work for you?`;
                                      if (alreadySent) {
                                        return (
                                          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1.5 text-[10px] text-emerald-400 space-y-0.5" data-testid={`badge-cash-sent-${lead.id}`}>
                                            <div className="flex items-center gap-1 font-bold"><Banknote className="w-3 h-3" /> CASH OFFER SENT</div>
                                            {followUpTime && (
                                              <div className="flex items-center gap-1 text-muted-foreground">
                                                <Clock className="w-2.5 h-2.5" />
                                                Follow-up by {followUpTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      }
                                      return (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="w-full text-xs border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/10 font-bold"
                                          data-testid={`button-fast-cash-${lead.id}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setFastCashLead(lead);
                                            setFastCashMsg(previewMsg);
                                            setFastCashSafeBuy(safeBuy);
                                          }}
                                        >
                                          <Banknote className="w-3 h-3 mr-1" /> ⚡ Fast-Cash Offer
                                        </Button>
                                      );
                                    })()}

                                    {/* ─── Pounce Button ───────────────────── */}
                                    {(() => {
                                      const alreadyPounced = pounceSentIds.has(lead.id) || lead.pipelineStatus === "HotCashLead";
                                      const sellerFirst = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";
                                      const yearModel = [lead.year, lead.model].filter(Boolean).join(" ") || lead.title || "vehicle";
                                      const pouncePreview = `Hi ${sellerFirst}, I'm a local buyer in Dundee. I saw your ${yearModel}. Because of the high mileage, most dealers will turn this down, but I can do a $1,100 Cash Buy today. I'll bring the paperwork and a tow truck, no inspection needed. Interested?`;
                                      if (alreadyPounced) {
                                        return (
                                          <div className="rounded-md border border-orange-500/30 bg-orange-500/10 px-2 py-1.5 text-[10px] text-orange-400 font-bold flex items-center gap-1" data-testid={`badge-pounce-sent-${lead.id}`}>
                                            🦅 HOT CASH LEAD
                                          </div>
                                        );
                                      }
                                      return (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="w-full text-xs border-orange-500/50 text-orange-400 hover:bg-orange-500/10 font-bold"
                                          data-testid={`button-pounce-${lead.id}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPounceLead(lead);
                                            setPounceMsg(pouncePreview);
                                          }}
                                        >
                                          🦅 Pounce — $1,100 Cash
                                        </Button>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                              {/* ─── Deal Calculator ─────────────────────── */}
                              <DashboardDealCalculator retailValue={bestExit} askingPrice={cost} />
                              {/* ─── Consensus of 3 Reality Check ────────── */}
                              <RealityCheckPanel
                                make={lead.make}
                                model={lead.model}
                                year={lead.year}
                                mileage={lead.mileage}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="text-center text-xs text-muted-foreground/60 pt-4 pb-8" data-testid="text-footer-legend">
          Green = Profit &gt; $3,000 | Yellow = $1,500 – $3,000 | Red = &lt; $1,500 | Auto-refreshes every 5 minutes
        </footer>
      </main>

      {/* ─── Fast-Cash Offer Dialog ─────────────────────────────────────────── */}
      <Dialog open={!!fastCashLead} onOpenChange={(open) => { if (!open) setFastCashLead(null); }}>
        <DialogContent className="max-w-lg" data-testid="dialog-fast-cash">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-400">
              <Banknote className="w-5 h-5" />
              ⚡ Fast-Cash Offer — Tier 3 Lead
            </DialogTitle>
            <DialogDescription>
              {fastCashLead && (
                <span>
                  {[fastCashLead.year, fastCashLead.make, fastCashLead.model].filter(Boolean).join(" ")}
                  {fastCashLead.mileage ? ` · ${fastCashLead.mileage.toLocaleString()} mi` : ""}
                  {fastCashLead.sellerPhone ? ` · ${fastCashLead.sellerPhone}` : " · No phone on file"}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-muted/40 bg-muted/20 px-3 py-2 text-center">
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Rough Trade-In</div>
                <div className="font-bold text-muted-foreground">${(fastCashSafeBuy - 500).toLocaleString()}</div>
                <div className="text-[10px] text-muted-foreground">MMR × 20%</div>
              </div>
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-center">
                <div className="text-[10px] uppercase tracking-widest text-emerald-400 mb-1">✅ Safe Buy / Offer Price</div>
                <div className="font-bold text-emerald-400 text-lg">${fastCashSafeBuy.toLocaleString()}</div>
                <div className="text-[10px] text-muted-foreground">Trade-In + $500</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">SMS Message Preview</label>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-xs text-muted-foreground"
                  onClick={() => { navigator.clipboard.writeText(fastCashMsg); toast({ title: "Copied!" }); }}
                  data-testid="button-copy-fast-cash-msg"
                >
                  <Copy className="w-3 h-3 mr-1" /> Copy
                </Button>
              </div>
              <Textarea
                value={fastCashMsg}
                onChange={(e) => setFastCashMsg(e.target.value)}
                className="text-sm min-h-[100px] resize-none font-medium"
                data-testid="textarea-fast-cash-msg"
              />
              <p className="text-[10px] text-muted-foreground">Edit the message above before sending if needed.</p>
            </div>

            {fastCashLead && !fastCashLead.sellerPhone && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
                ⚠️ No phone number on file for this lead. Use the WhatsApp or iMessage links below.
              </div>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            {fastCashLead?.sellerPhone && (
              <>
                <a
                  href={`https://wa.me/${fastCashLead.sellerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(fastCashMsg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button size="sm" variant="outline" className="border-green-500/40 text-green-400 hover:bg-green-500/10 w-full" data-testid="button-whatsapp-fast-cash">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> WhatsApp
                  </Button>
                </a>
                <a
                  href={`sms:${fastCashLead.sellerPhone}&body=${encodeURIComponent(fastCashMsg)}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button size="sm" variant="outline" className="border-blue-500/40 text-blue-400 hover:bg-blue-500/10 w-full" data-testid="button-imessage-fast-cash">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> iMessage / SMS
                  </Button>
                </a>
              </>
            )}
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-500 text-white w-full sm:w-auto"
              disabled={fastCashMutation.isPending || !fastCashLead?.sellerPhone}
              onClick={() => fastCashLead && fastCashMutation.mutate(fastCashLead.id)}
              data-testid="button-send-twilio-fast-cash"
            >
              {fastCashMutation.isPending
                ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending…</>
                : <><Send className="w-3.5 h-3.5 mr-1.5" /> Send via Twilio</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── Pounce SMS Dialog ───────────────────────────────────────────────── */}
      <Dialog open={!!pounceLead} onOpenChange={(open) => { if (!open) setPounceLead(null); }}>
        <DialogContent className="max-w-lg" data-testid="dialog-pounce">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-400">
              🦅 Pounce — Simple & Urgent Cash Offer
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-xs">
              Local buyer angle · $1,100 flat cash · Tow truck included · No inspection
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {pounceLead && (
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-foreground">
                  {[pounceLead.year, pounceLead.make, pounceLead.model].filter(Boolean).join(" ")}
                  {pounceLead.mileage ? ` · ${pounceLead.mileage.toLocaleString()} mi` : ""}
                </span>
                <span className="text-muted-foreground text-xs">{pounceLead.sellerPhone || "No phone"}</span>
              </div>
            )}

            <div className="rounded-md border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-xs text-orange-300 space-y-0.5">
              <div className="font-bold text-orange-400">Tone: Simple & Urgent — Local Buyer</div>
              <div>Flat $1,100 cash · Paperwork + tow truck on arrival · No inspection</div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Message</p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => { navigator.clipboard.writeText(pounceMsg); toast({ title: "Copied!" }); }}
                  data-testid="button-copy-pounce-msg"
                >
                  Copy
                </Button>
              </div>
              <textarea
                className="w-full rounded-md border border-border bg-background text-sm p-2.5 min-h-[100px] resize-none font-medium focus:outline-none focus:ring-1 focus:ring-orange-500/50"
                value={pounceMsg}
                onChange={(e) => setPounceMsg(e.target.value)}
                data-testid="textarea-pounce-msg"
              />
              <p className="text-[10px] text-muted-foreground">Edit before sending if needed.</p>
            </div>

            {pounceLead && !pounceLead.sellerPhone && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
                ⚠️ No phone number on file. Use WhatsApp or iMessage links.
              </div>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            {pounceLead?.sellerPhone && (
              <>
                <a
                  href={`https://wa.me/${pounceLead.sellerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(pounceMsg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button size="sm" variant="outline" className="border-green-500/40 text-green-400 hover:bg-green-500/10 w-full" data-testid="button-whatsapp-pounce">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> WhatsApp
                  </Button>
                </a>
                <a
                  href={`sms:${pounceLead.sellerPhone}&body=${encodeURIComponent(pounceMsg)}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button size="sm" variant="outline" className="border-blue-500/40 text-blue-400 hover:bg-blue-500/10 w-full" data-testid="button-imessage-pounce">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> iMessage / SMS
                  </Button>
                </a>
              </>
            )}
            <Button
              size="sm"
              className="bg-orange-600 hover:bg-orange-500 text-white w-full sm:w-auto font-bold"
              disabled={pounceMutation.isPending || !pounceLead?.sellerPhone}
              onClick={() => pounceLead && pounceMutation.mutate(pounceLead.id)}
              data-testid="button-send-twilio-pounce"
            >
              {pounceMutation.isPending
                ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Sending…</>
                : <><Send className="w-3.5 h-3.5 mr-1.5" /> 🦅 Pounce via Twilio</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Bulk Action Floating Bar ─────────────────────────────────────────── */}
      {selectMode && (
        <div className="fixed bottom-0 left-0 right-0 z-50 flex justify-center pb-4 pointer-events-none" data-testid="bulk-action-bar">
          <div className="pointer-events-auto bg-card border border-border rounded-2xl shadow-2xl px-4 py-3 flex flex-wrap items-center gap-2 mx-4 max-w-3xl w-full">
            {/* Count + select all */}
            <div className="flex items-center gap-2 mr-2">
              <span className="text-sm font-semibold text-foreground" data-testid="text-selected-count">
                {selectedLeadIds.size} selected
              </span>
              <button onClick={selectAll} className="text-xs text-blue-400 hover:underline" data-testid="button-select-all">All</button>
              <button onClick={clearSelection} className="text-xs text-muted-foreground hover:underline" data-testid="button-clear-selection">Clear</button>
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-1">
              {/* Email details */}
              <a
                href={`mailto:?subject=Selected Leads&body=${buildEmailBody()}`}
                className={selectedLeadIds.size === 0 ? "pointer-events-none opacity-40" : ""}
                data-testid="button-bulk-email"
              >
                <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                  <Send className="w-3.5 h-3.5" /> Email Details
                </Button>
              </a>

              {/* SMS to sellers */}
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5 border-green-500/40 text-green-400 hover:bg-green-500/10"
                disabled={selectedLeadIds.size === 0}
                onClick={() => {
                  const sel = [...recentOffers, ...displayLeads].filter((l) => selectedLeadIds.has(l.id) && l.sellerPhone);
                  if (sel.length === 0) { toast({ title: "No selected leads have a phone number", variant: "destructive" }); return; }
                  const phones = sel.map((l) => l.sellerPhone).join(",");
                  window.location.href = `sms:${phones}`;
                }}
                data-testid="button-bulk-sms"
              >
                <MessageSquare className="w-3.5 h-3.5" /> SMS Sellers ({[...recentOffers, ...displayLeads].filter((l) => selectedLeadIds.has(l.id) && l.sellerPhone).length})
              </Button>

              {/* Export to Sheets */}
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={selectedLeadIds.size === 0 || bulkExportMutation.isPending}
                onClick={() => bulkExportMutation.mutate()}
                data-testid="button-bulk-export"
              >
                {bulkExportMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                Export to Sheets
              </Button>

              {/* Change Status */}
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={selectedLeadIds.size === 0}
                onClick={() => setShowStatusDialog(true)}
                data-testid="button-bulk-status"
              >
                <ArrowUpDown className="w-3.5 h-3.5" /> Move to Stage
              </Button>

              {/* Delete */}
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5 border-red-500/40 text-red-400 hover:bg-red-500/10 ml-auto"
                disabled={selectedLeadIds.size === 0}
                onClick={() => setShowDeleteConfirm(true)}
                data-testid="button-bulk-delete"
              >
                <X className="w-3.5 h-3.5" /> Delete ({selectedLeadIds.size})
              </Button>
            </div>

            {/* Close select mode */}
            <button onClick={toggleSelectMode} className="text-muted-foreground hover:text-foreground ml-1" data-testid="button-close-select-mode" title="Exit select mode">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── Single Delete Confirm Dialog ─────────────────────────────────────── */}
      <Dialog open={pendingDeleteId !== null} onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}>
        <DialogContent data-testid="dialog-single-delete">
          <DialogHeader>
            <DialogTitle>Delete this listing?</DialogTitle>
            <DialogDescription>This permanently removes the listing and cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPendingDeleteId(null)} data-testid="button-cancel-single-delete">Cancel</Button>
            <Button
              variant="destructive"
              disabled={singleDeleteMutation.isPending}
              onClick={() => pendingDeleteId !== null && singleDeleteMutation.mutate(pendingDeleteId)}
              data-testid="button-confirm-single-delete"
            >
              {singleDeleteMutation.isPending ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Deleting…</> : "Delete Listing"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm Dialog ──────────────────────────────────────────────── */}
      <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <DialogContent data-testid="dialog-bulk-delete">
          <DialogHeader>
            <DialogTitle>Delete {selectedLeadIds.size} lead{selectedLeadIds.size !== 1 ? "s" : ""}?</DialogTitle>
            <DialogDescription>This permanently removes the selected leads and cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowDeleteConfirm(false)} data-testid="button-cancel-delete">Cancel</Button>
            <Button
              variant="destructive"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => bulkDeleteMutation.mutate()}
              data-testid="button-confirm-delete"
            >
              {bulkDeleteMutation.isPending ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Deleting…</> : `Delete ${selectedLeadIds.size} lead${selectedLeadIds.size !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Move to Stage Dialog ─────────────────────────────────────────────── */}
      <Dialog open={showStatusDialog} onOpenChange={setShowStatusDialog}>
        <DialogContent data-testid="dialog-bulk-status">
          <DialogHeader>
            <DialogTitle>Move {selectedLeadIds.size} lead{selectedLeadIds.size !== 1 ? "s" : ""} to stage</DialogTitle>
            <DialogDescription>Choose a pipeline stage to assign to all selected leads.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 py-2">
            {["New","Contacted","Negotiating","Purchased","Passed","Street Lead","Triage","CashOfferSent","HotCashLead","BoughtInventory"].map((status) => (
              <button
                key={status}
                onClick={() => setBulkTargetStatus(status)}
                className={`text-sm rounded-lg px-3 py-2 border text-left transition-colors ${bulkTargetStatus === status ? "border-orange-500 bg-orange-500/10 text-orange-400" : "border-border hover:bg-muted/20"}`}
                data-testid={`status-option-${status}`}
              >
                {status}
              </button>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowStatusDialog(false)} data-testid="button-cancel-status">Cancel</Button>
            <Button
              disabled={bulkStatusMutation.isPending}
              onClick={() => bulkStatusMutation.mutate()}
              data-testid="button-confirm-status"
              className="bg-orange-600 hover:bg-orange-500"
            >
              {bulkStatusMutation.isPending ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Updating…</> : `Move to "${bulkTargetStatus}"`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

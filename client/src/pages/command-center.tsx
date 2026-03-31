import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { VinScanButton } from "@/components/vin-scanner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
  Search,
  Camera,
  X,
  Loader2,
  MapPin,
  Truck,
  Zap,
  Eye,
  DollarSign,
  TrendingUp,
  TrendingDown,
  ArrowLeft,
  ScanLine,
  Activity,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  ExternalLink,
  Settings,
  Crosshair,
  LayoutDashboard,
  Map as MapIcon,
  Grid3X3,
  Gauge,
  Clock,
  Receipt,
  Building2,
  User,
  BadgeCheck,
  ClipboardCheck,
  BarChart3,
  Edit3,
  Check,
  Phone,
  RotateCcw,
  Calendar,
  FileText,
} from "lucide-react";
import { Link } from "wouter";
import { RecallBadge, RecallCard } from "@/components/recall-display";
import { sendToAppraisal } from "@/lib/send-to-appraisal";
import { calcMmr } from "@/lib/mmr";

interface VinScanResult {
  success: boolean;
  vin: string;
  check_digit_valid: boolean;
  decode: {
    year: string;
    make: string;
    model: string;
    trim: string;
    body_class: string;
    engine_liters: string;
    fuel_type: string;
    title: string;
  };
  valuation?: {
    wholesale_low: number;
    wholesale_mid: number;
    wholesale_high: number;
    retail_low: number;
    retail_mid: number;
    retail_high: number;
  };
  adjusted_mmr: number;
  max_bid: number;
  landed_cost: number;
  retail_price: number | null;
  retail_spread: number | null;
  quick_flip: boolean;
  title: string;
  error?: string;
}

interface TransportQuote {
  miles: number;
  rate_per_mile: number;
  quote: number;
  rate_tier: string;
}

interface SearchResult {
  success: boolean;
  targets: string[];
  raw_items: number;
  stored: number;
}

interface ArbitrageLead {
  id: number;
  lead_id: number | null;
  year: string;
  year_int: number;
  make: string;
  model: string;
  title?: string;
  source: string;
  auction_price: number;
  landed_cost: number;
  retail_offer: number;
  flip_margin: number;
  category: string;
  buy_score: number | null;
  vin: string;
  carmax_link: string;
  created_at: string;
  retail_ceiling: number | null;
  adj_mmr_manual: number | null;
  mmr_condition_grade: number | null;
  system_adjusted_mmr: number | null;
  liquidity_score: number | null;
  price?: number;
  mileage?: number | null;
  imageUrl?: string | null;
  listingUrl?: string | null;
  sellerPhone?: string | null;
  sellerName?: string | null;
  pipelineStatus?: string | null;
  isHot?: boolean | null;
  location?: string | null;
  scrapeId?: number | null;
  sentinelAddedAt?: string | null;
}

interface RetailEstimateRow {
  id: number;
  vin: string;
  source: string;
  retailPrice: number | null;
  retailLow: number | null;
  retailHigh: number | null;
  matchType: string | null;
  createdAt: string;
}

interface WsMessage {
  type: string;
  data?: any;
  leadId?: number;
}

const FL_STATE_TAX_RATE = 0.06;
const POLK_SURTAX_RATE = 0.01;
const POLK_SURTAX_CAP = 5000;
const TITLE_FEE = 75.75;
const DEFAULT_DEALER_FEE = 300;

function getAcquisitionCosts(hammerPrice: number, mode: "private" | "dealer", repFee: number): number {
  if (mode === "dealer") return repFee;
  const stateTax = hammerPrice * FL_STATE_TAX_RATE;
  const surtaxBase = Math.min(hammerPrice, POLK_SURTAX_CAP);
  const countySurtax = surtaxBase * POLK_SURTAX_RATE;
  return Math.round((stateTax + countySurtax + TITLE_FEE) * 100) / 100;
}

function fmt(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function isAnalogEra(yearInt: number): boolean {
  return yearInt >= 1995 && yearInt <= 2012;
}

interface AcquisitionCostResult {
  mode: string;
  is_dealer_rep: boolean;
  purchase_price: number;
  state_tax_rate: string;
  state_tax: number;
  county_surtax_rate: string;
  county_surtax_cap: number;
  county_surtax: number;
  sales_tax: number;
  title_transfer_fee: number;
  dealer_transaction_fee: number;
  total_acquisition_cost: number;
}

function AcquisitionCostPanel({
  purchasePrice,
  isDealerRep,
  dealerFee,
  onToggleDealer,
  onFeeChange,
}: {
  purchasePrice: number;
  isDealerRep: boolean;
  dealerFee: string;
  onToggleDealer: (v: boolean) => void;
  onFeeChange: (v: string) => void;
}) {
  const { data: costs, isLoading } = useQuery<AcquisitionCostResult>({
    queryKey: ["/api/acquisition-costs", purchasePrice, isDealerRep, dealerFee],
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/acquisition-costs", {
        purchasePrice,
        isDealerRep,
        dealerTransactionFee: isDealerRep ? parseFloat(dealerFee) || 300 : undefined,
      });
      return res.json();
    },
    enabled: purchasePrice > 0,
  });

  return (
    <div className="p-3 rounded-lg bg-muted/30 space-y-3" data-testid="acquisition-cost-panel">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        <Receipt className="w-3.5 h-3.5" /> Acquisition Costs
      </div>

      {isLoading && (
        <div className="text-xs text-muted-foreground flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" /> Calculating...
        </div>
      )}

      {costs && (
        <div className="space-y-1.5 text-sm">
          {!isDealerRep ? (
            <>
              <div className="flex justify-between">
                <span className="text-muted-foreground">FL State Tax ({costs.state_tax_rate})</span>
                <span>{fmt(costs.state_tax)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Polk Co. Surtax ({costs.county_surtax_rate})</span>
                <span>{fmt(costs.county_surtax)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Title Transfer</span>
                <span>{fmt(costs.title_transfer_fee)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Dealer Tx Fee</span>
              <span>{fmt(costs.dealer_transaction_fee)}</span>
            </div>
          )}
          <div className="border-t border-border pt-1.5 flex justify-between font-semibold">
            <span>Total Acquisition</span>
            <span className="text-primary">{fmt(costs.total_acquisition_cost)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function VinCameraScanner({ onScan, onClose }: { onScan: (vin: string) => void; onClose: () => void }) {
  const scannerRef = useRef<HTMLDivElement>(null);
  const html5QrCodeRef = useRef<any>(null);
  const hasScannedRef = useRef(false);
  const stoppedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    let mounted = true;
    const stopScanner = async (inst: any) => {
      if (stoppedRef.current) return;
      stoppedRef.current = true;
      try {
        const state = inst.getState();
        if (state === 2) await inst.stop();
      } catch {}
    };
    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (!mounted || !scannerRef.current) return;
        const scanner = new Html5Qrcode("cc-scan-region");
        html5QrCodeRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 15, qrbox: { width: 320, height: 80 }, aspectRatio: 16 / 9 },
          (decodedText: string) => {
            if (!mounted || hasScannedRef.current) return;
            const cleaned = decodedText.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
            if (cleaned.length === 17) {
              hasScannedRef.current = true;
              stopScanner(scanner).then(() => onScanRef.current(cleaned));
            }
          },
          () => {}
        );
        if (!mounted) await stopScanner(scanner);
      } catch (err: any) {
        if (mounted) setError(err?.message || "Unable to access camera.");
      }
    };
    startScanner();
    return () => {
      mounted = false;
      if (html5QrCodeRef.current) stopScanner(html5QrCodeRef.current);
    };
  }, []);

  return (
    <div className="space-y-3" data-testid="vin-camera-scanner">
      {error ? (
        <div className="text-sm text-destructive text-center py-8 bg-muted/30 rounded-md p-4">{error}</div>
      ) : (
        <div id="cc-scan-region" ref={scannerRef} className="rounded-lg overflow-hidden w-full" />
      )}
      <p className="text-xs text-muted-foreground text-center">
        Point camera at the VIN barcode on the dashboard or door frame
      </p>
      <Button variant="outline" size="sm" className="w-full" onClick={onClose} data-testid="button-close-scanner">
        <X className="w-4 h-4 mr-1" /> Cancel
      </Button>
    </div>
  );
}

const DUNDEE_LAT = 28.0247;
const DUNDEE_LNG = -81.6117;

function LeafletMap({ leads }: { leads: ArbitrageLead[] }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  useEffect(() => {
    if (!mapRef.current) return;

    let cancelled = false;

    const initMap = async () => {
      const L = (await import("leaflet")).default;

      if (cancelled || !mapRef.current) return;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapRef.current, {
        center: [DUNDEE_LAT, DUNDEE_LNG],
        zoom: 7,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
      }).addTo(map);

      const dundeeIcon = L.divIcon({
        html: `<div style="background:#3b82f6;width:14px;height:14px;border-radius:50%;border:2px solid white;box-shadow:0 0 6px rgba(59,130,246,0.6)"></div>`,
        className: "",
        iconSize: [14, 14],
        iconAnchor: [7, 7],
      });
      L.marker([DUNDEE_LAT, DUNDEE_LNG], { icon: dundeeIcon })
        .addTo(map)
        .bindPopup("<b>Dundee, FL (33838)</b><br/>Home Base");

      const greenLeads = leads.filter((l) => l.category === "instant_flip");

      const stateCoords: Record<string, [number, number]> = {
        FL: [28.5, -81.8], GA: [33.75, -84.39], TX: [29.76, -95.37],
        CA: [34.05, -118.24], NC: [35.79, -78.78], SC: [34.0, -81.03],
        AL: [33.52, -86.8], TN: [36.16, -86.78], VA: [37.54, -77.44],
        PA: [40.0, -75.17], OH: [39.96, -82.99], NY: [40.71, -74.01],
        NJ: [40.74, -74.17], MI: [42.33, -83.05], IL: [41.88, -87.63],
      };

      greenLeads.forEach((lead) => {
        const sourceUpper = (lead.source || "").toUpperCase();
        let coords: [number, number] | null = null;

        for (const [st, c] of Object.entries(stateCoords)) {
          if (sourceUpper.includes(st)) {
            coords = [c[0] + (Math.random() - 0.5) * 0.5, c[1] + (Math.random() - 0.5) * 0.5];
            break;
          }
        }
        if (!coords) {
          coords = [
            DUNDEE_LAT + (Math.random() - 0.5) * 3,
            DUNDEE_LNG + (Math.random() - 0.5) * 3,
          ];
        }

        const flipIcon = L.divIcon({
          html: `<div style="background:#22c55e;width:10px;height:10px;border-radius:50%;border:2px solid white;box-shadow:0 0 4px rgba(34,197,94,0.6)"></div>`,
          className: "",
          iconSize: [10, 10],
          iconAnchor: [5, 5],
        });

        L.marker(coords, { icon: flipIcon })
          .addTo(map)
          .bindPopup(
            `<b>${lead.year} ${lead.make} ${lead.model}</b><br/>` +
              `Flip: ${fmt(lead.flip_margin)}<br/>` +
              `Bid: ${fmt(lead.auction_price)} | Landed: ${fmt(lead.landed_cost)}`
          );
      });

      mapInstanceRef.current = map;
      setTimeout(() => map.invalidateSize(), 100);
    };

    initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [leads]);

  return <div ref={mapRef} className="w-full h-full rounded-lg" data-testid="leaflet-map" />;
}

function dealIntelLabel(score: number | null): {
  label: string; shortLabel: string; color: string;
  bgColor: string; borderColor: string; emoji: string;
} {
  if (score === null || score === undefined) return {
    label: "Scoring…", shortLabel: "—", color: "text-muted-foreground",
    bgColor: "bg-zinc-700/20", borderColor: "border-zinc-600/30", emoji: "⏳",
  };
  if (score >= 80) return {
    label: "Buy Now", shortLabel: "BUY", color: "text-emerald-300",
    bgColor: "bg-emerald-500/20", borderColor: "border-emerald-500/40", emoji: "🎯",
  };
  if (score >= 68) return {
    label: "Strong Buy", shortLabel: "STRONG", color: "text-blue-300",
    bgColor: "bg-blue-500/20", borderColor: "border-blue-500/40", emoji: "⚡",
  };
  if (score >= 55) return {
    label: "Consider", shortLabel: "CONSIDER", color: "text-amber-300",
    bgColor: "bg-amber-500/20", borderColor: "border-amber-500/40", emoji: "👀",
  };
  if (score >= 40) return {
    label: "Watch", shortLabel: "WATCH", color: "text-orange-300",
    bgColor: "bg-orange-500/20", borderColor: "border-orange-500/40", emoji: "⏸",
  };
  return {
    label: "Pass", shortLabel: "PASS", color: "text-red-400",
    bgColor: "bg-red-500/20", borderColor: "border-red-500/40", emoji: "❌",
  };
}

function FeedCard({ lead, isSelected, onClick, isDealerRep, glowId, onQuickAddVin, selected, onSelect }: {
  lead: ArbitrageLead;
  isSelected: boolean;
  onClick: () => void;
  isDealerRep: boolean;
  glowId: number | null;
  onQuickAddVin: (leadId: number, vin: string) => void;
  selected?: boolean;
  onSelect?: (id: number) => void;
}) {
  const isFlip = lead.category === "instant_flip";
  const isSafe = lead.category === "safe_buy";
  const analog = isAnalogEra(lead.year_int);
  const isGlowing = glowId === lead.id;
  const missingVin = !lead.vin;
  const [editingVin, setEditingVin] = useState(false);
  const [vinDraft, setVinDraft] = useState("");

  const feedMmr = useMemo(() => {
    if (!lead.make || !lead.model) return null;
    const mileage = lead.mileage || 0;
    const year    = lead.year || new Date().getFullYear() - 5;
    if (!year) return null;
    return calcMmr(
      lead.make, lead.model, year, mileage,
      lead.price ?? null,
      lead.mmr_condition_grade ?? null,
      lead.title ?? null,
      null, null, null,
      (lead as any).trim ?? null,
    );
  }, [lead.make, lead.model, lead.year, lead.mileage, lead.price, lead.mmr_condition_grade, lead.title, (lead as any).trim]);

  const feedMaxBid = feedMmr ? Math.round((feedMmr.mmr - 1200 - 1500) / 25) * 25 : null;

  const borderColor = isFlip
    ? "border-green-500/40"
    : isSafe
      ? "border-yellow-500/30"
      : "border-border";

  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

  return (
    <div
      className={`relative border-l-[3px] cursor-pointer transition-all ${borderColor} ${
        isSelected ? "bg-primary/10 border-l-primary" : "bg-card/50 hover:bg-card/80"
      } ${isGlowing ? "animate-pulse ring-1 ring-green-400/50" : ""}`}
      onClick={() => { if (!editingVin) onClick(); }}
      data-testid={`feed-card-${lead.id}`}
    >
      {onSelect && (
        <div className="absolute top-2 left-2 z-10" onClick={(e) => { e.stopPropagation(); onSelect(lead.id); }}>
          <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${selected ? "bg-primary border-primary" : "border-muted-foreground/40 hover:border-primary"}`}>
            {selected && (
              <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            )}
          </div>
        </div>
      )}
      {lead.imageUrl && (
        <img
          src={lead.imageUrl}
          alt={lead.title || `${lead.year} ${lead.make} ${lead.model}`}
          className="w-full h-28 object-cover"
          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
        />
      )}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate" data-testid={`text-title-${lead.id}`}>
              {lead.title || `${lead.year || ""} ${lead.make || ""} ${lead.model || ""}`.trim() || "Unknown Vehicle"}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span className="uppercase font-medium">{lead.source}</span>
              {lead.location && <span className="opacity-70">· {lead.location}</span>}
              {lead.mileage && <span className="opacity-70">· {lead.mileage.toLocaleString()} mi</span>}
              {lead.vin && <span className="font-mono opacity-50 truncate">{lead.vin.slice(0, 11)}…</span>}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {(() => {
              const intel = dealIntelLabel((lead as any).dealScore ?? null);
              return (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${intel.bgColor} ${intel.borderColor} ${intel.color}`}
                  title={`Deal Intelligence Score: ${(lead as any).dealScore ?? "—"}/100`}
                  data-testid={`badge-deal-intel-feed-${lead.id}`}
                >
                  {intel.emoji} {(lead as any).dealScore ?? "—"} {intel.shortLabel}
                </span>
              );
            })()}
            <Badge className={`text-[10px] ${
              isFlip ? "bg-green-500 text-white" : isSafe ? "bg-yellow-500 text-black" : "bg-red-500/80 text-white"
            }`}>
              {isFlip ? "FLIP" : isSafe ? "SAFE" : "PASS"}
            </Badge>
            {lead.sentinelAddedAt && (
              <Badge className="bg-primary text-white text-[10px]" data-testid={`badge-pinned-${lead.id}`}>📌 PINNED</Badge>
            )}
            {lead.isHot && (
              <Badge className="bg-orange-500 text-white text-[10px]" data-testid={`badge-hot-${lead.id}`}>🔥 HOT</Badge>
            )}
            {isDealerRep && (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 uppercase tracking-wider" data-testid={`badge-tax-exempt-${lead.id}`}>
                <BadgeCheck className="h-2.5 w-2.5" /> Tax Exempt
              </span>
            )}
            {analog && (
              <Badge className="bg-amber-500/90 text-black text-[10px]" data-testid={`badge-analog-${lead.id}`}>
                ANALOG
              </Badge>
            )}
            <RecallBadge
              recallOpenCount={(lead as any).recallOpenCount || 0}
              hasCriticalRecall={(lead as any).hasCriticalRecall === 1}
              recallMmrImpact={(lead as any).recallMmrImpact || 0}
              data-testid={`badge-recall-${lead.id}`}
            />
          </div>
        </div>

        <div className="flex items-center justify-between mt-2 text-[11px]">
          <div className="flex items-center gap-3">
            <div>
              <span className="text-[9px] text-muted-foreground uppercase block">Ask</span>
              <span className="font-semibold">{fmt(lead.auction_price)}</span>
            </div>
            <div>
              <span className="text-[9px] text-muted-foreground uppercase block">Landed</span>
              <span className="font-semibold">{fmt(lead.landed_cost)}</span>
            </div>
          </div>
          <span className={`text-xs font-bold ${marginColor}`}>
            {lead.flip_margin >= 0 ? "+" : ""}{fmt(lead.flip_margin)}
          </span>
        </div>

        {feedMmr && (
          <div className="flex items-center gap-2 flex-wrap mt-1">
            <span className="text-[10px] text-muted-foreground">MMR:</span>
            <span className="text-xs font-bold font-mono text-primary">
              ${((lead as any).mmrAtTimeOfLead || feedMmr.mmr).toLocaleString()}
            </span>
            {feedMaxBid && (
              <>
                <span className="text-muted-foreground text-[10px]">·</span>
                <span className="text-[10px] text-muted-foreground">Max:</span>
                <span className="text-xs font-bold font-mono text-amber-400">${feedMaxBid.toLocaleString()}</span>
              </>
            )}
            {feedMmr.verdictLabel && (
              <>
                <span className="text-muted-foreground text-[10px]">·</span>
                <span className={`text-[10px] font-bold uppercase ${feedMmr.verdictColor}`}>{feedMmr.verdictLabel}</span>
              </>
            )}
          </div>
        )}

        {((lead as any).crossListingAlert === 1 || (lead as any).relistCount > 0 || (lead as any).priceDropCount > 0 || (lead as any).inventoryPressure === "scarce" || (lead as any).inventoryPressure === "saturated") && (
          <div className="flex flex-wrap gap-1 mt-1">
            {(lead as any).crossListingAlert === 1 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded border bg-purple-500/20 text-purple-300 border-purple-500/30 font-bold">
                🔁 {(lead as any).crossListingCount} Platforms
              </span>
            )}
            {(lead as any).relistCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded border bg-rose-500/20 text-rose-300 border-rose-500/30 font-bold">
                ⚠ Relisted {(lead as any).relistCount}x
              </span>
            )}
            {(lead as any).priceDropCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded border bg-violet-500/20 text-violet-300 border-violet-500/30 font-bold">
                📉 -{(lead as any).priceDropPct}%
              </span>
            )}
            {(lead as any).inventoryPressure === "scarce" && (
              <span className="text-[10px] px-1.5 py-0.5 rounded border bg-emerald-500/20 text-emerald-300 border-emerald-500/30 font-bold">
                🟢 Low Supply
              </span>
            )}
            {(lead as any).inventoryPressure === "saturated" && (
              <span className="text-[10px] px-1.5 py-0.5 rounded border bg-red-500/20 text-red-300 border-red-500/30 font-bold">
                🔴 High Supply
              </span>
            )}
          </div>
        )}

      {missingVin && (
        <div className="mt-2">
          {editingVin ? (
            <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
              <Input
                placeholder="Enter 17-char VIN"
                value={vinDraft}
                onChange={(e) => setVinDraft(e.target.value.toUpperCase())}
                className="h-6 text-[10px] font-mono"
                maxLength={17}
                autoFocus
                data-testid={`input-quick-vin-${lead.id}`}
              />
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5"
                disabled={vinDraft.replace(/[^A-HJ-NPR-Z0-9]/gi, "").length !== 17}
                onClick={() => {
                  const cleaned = vinDraft.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
                  if (cleaned.length === 17) {
                    onQuickAddVin(lead.id, cleaned);
                    setEditingVin(false);
                    setVinDraft("");
                  }
                }}
                data-testid={`button-save-vin-${lead.id}`}
              >
                <Check className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-1.5"
                onClick={() => { setEditingVin(false); setVinDraft(""); }}
                data-testid={`button-cancel-vin-${lead.id}`}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <Badge variant="destructive" className="text-[9px] gap-1" data-testid={`badge-vin-required-${lead.id}`}>
                <AlertTriangle className="w-2.5 h-2.5" /> VIN REQUIRED
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 px-1.5 text-[9px]"
                onClick={(e) => { e.stopPropagation(); setEditingVin(true); }}
                data-testid={`button-add-vin-${lead.id}`}
              >
                <Edit3 className="w-2.5 h-2.5 mr-0.5" /> Add VIN
              </Button>
            </div>
          )}
        </div>
      )}

      {lead.buy_score !== null && (
        <div className="flex items-center gap-2 mt-2">
          <Gauge className="w-3 h-3 text-muted-foreground shrink-0" />
          <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                lead.buy_score >= 70 ? "bg-green-500" : lead.buy_score >= 40 ? "bg-yellow-500" : "bg-red-500"
              }`}
              style={{ width: `${lead.buy_score}%` }}
            />
          </div>
          <span className="text-[10px] text-muted-foreground">{lead.buy_score}</span>
        </div>
      )}
      <div className="mt-2 pt-2 border-t border-border/30" onClick={(e) => e.stopPropagation()}>
        <button
          data-testid={`button-appraise-feed-${lead.id}`}
          onClick={(e) => {
            e.stopPropagation();
            sendToAppraisal({
              vin:         lead.vin,
              year:        lead.year,
              make:        lead.make,
              model:       lead.model,
              mileage:     lead.mileage,
              askingPrice: lead.auction_price || lead.price,
              title:       lead.title,
            });
          }}
          className="text-[10px] text-primary hover:underline flex items-center gap-0.5 w-full justify-center py-0.5"
        >
          <FileText className="w-3 h-3" />
          Full Appraisal →
        </button>
      </div>
      </div>
    </div>
  );
}

function IntelPanel({ lead, isDealerRep, dealerFee, onToggleDealer, onFeeChange, retailEstimates, onGetLive, isCheckingVin, onGetMarketIntel, isCheckingMarketIntel, onUpdateLead }: {
  lead: ArbitrageLead;
  isDealerRep: boolean;
  dealerFee: string;
  onToggleDealer: (v: boolean) => void;
  onFeeChange: (v: string) => void;
  retailEstimates: RetailEstimateRow[];
  onGetLive: (vin: string, leadId: number, title: string) => void;
  isCheckingVin: string | null;
  onGetMarketIntel: (lead: ArbitrageLead) => void;
  isCheckingMarketIntel: number | null;
  onUpdateLead: (leadId: number, updates: { adjMmrManual?: number; mmrConditionGrade?: number }) => void;
  onConditionGradeChange?: (grade: number) => void;
}) {
  const isFlip = lead.category === "instant_flip";
  const isSafe = lead.category === "safe_buy";
  const margin = lead.flip_margin;
  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

  const [localMmr, setLocalMmr] = useState<string>(lead.adj_mmr_manual != null ? String(lead.adj_mmr_manual) : "");
  const [localGrade, setLocalGrade] = useState<string>(lead.mmr_condition_grade != null ? String(lead.mmr_condition_grade) : "3.0");

  useEffect(() => {
    setLocalMmr(lead.adj_mmr_manual != null ? String(lead.adj_mmr_manual) : "");
    setLocalGrade(lead.mmr_condition_grade != null ? String(lead.mmr_condition_grade) : "3.0");
  }, [lead.id, lead.adj_mmr_manual, lead.mmr_condition_grade]);

  const engineMmr = useMemo(() => {
    if (!lead.year || !lead.make || !lead.model || !lead.mileage) return null;
    return calcMmr(
      lead.make,
      lead.model,
      lead.year,
      lead.mileage,
      lead.price ?? null,
      lead.mmr_condition_grade ?? null,
      lead.title ?? null,
      null,
      (lead as any).dealerName ?? null,
      null,
      (lead as any).trim ?? null,
    );
  }, [lead.year, lead.make, lead.model, lead.mileage, lead.price, lead.mmr_condition_grade, lead.title, (lead as any).trim]);

  const { data: transport } = useQuery<TransportQuote>({
    queryKey: ["/api/search/transport-quote", lead.source],
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/search/transport-quote", {
        location: `${lead.source || "Orlando"}, FL`,
      });
      return res.json();
    },
    enabled: !!lead,
  });

  const vinEstimates = retailEstimates.filter(e => e.vin === lead.vin);
  const cvnaEst = vinEstimates.find(e => e.source === "carvana");
  const kmxEst = vinEstimates.find(e => e.source === "carmax");
  const fallbackEst = vinEstimates.find(e => e.source === "market_estimate");
  const cvnaPrice = cvnaEst?.retailPrice ?? fallbackEst?.retailPrice ?? null;
  const kmxPrice = kmxEst?.retailPrice ?? null;
  const isChecking = isCheckingVin === lead.vin;
  const isCheckingMI = isCheckingMarketIntel === lead.id;

  const FL_REGIONAL_ADJ = 200;
  const systemMmr = lead.system_adjusted_mmr || lead.retail_offer || 0;
  const liveAdjMmr = localMmr ? parseInt(localMmr) : null;
  const effectiveMmr = liveAdjMmr ?? systemMmr;
  const maxBidFloor = 1500;
  const autoMaxBid = effectiveMmr > 0 ? Math.max(0, effectiveMmr - maxBidFloor) : Math.max(0, systemMmr - lead.landed_cost + lead.auction_price - 2500);

  const cvnaAboveWholesale = cvnaPrice != null && effectiveMmr > 0 && cvnaPrice > effectiveMmr;

  const potentialSpread = lead.retail_ceiling
    ? lead.retail_ceiling - lead.landed_cost
    : null;

  return (
    <div className="space-y-4 p-4" data-testid={`intel-panel-${lead.id}`}>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold text-lg" data-testid="intel-title">{lead.year} {lead.make} {lead.model}</h3>
          <div className="flex items-center gap-2 mt-1">
            <Badge variant="secondary" className="text-[10px] uppercase">{lead.source}</Badge>
            {isAnalogEra(lead.year_int) && (
              <Badge className="bg-amber-500 text-black text-[10px]">ANALOG ERA</Badge>
            )}
            {lead.vin ? (
              <span className="text-xs font-mono text-muted-foreground">{lead.vin}</span>
            ) : (
              <Badge variant="destructive" className="text-[10px] gap-1">
                <AlertTriangle className="w-2.5 h-2.5" /> VIN REQUIRED
              </Badge>
            )}
          </div>
          {(lead as any).mmrAtTimeOfLead && engineMmr && (
            <div className="flex items-center gap-3 text-xs flex-wrap mt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">At lead time:</span>
                <span className="font-mono font-bold text-muted-foreground">${(lead as any).mmrAtTimeOfLead.toLocaleString()}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Now:</span>
                <span className="font-mono font-bold text-primary">${engineMmr.mmr.toLocaleString()}</span>
              </div>
              {engineMmr.mmr !== (lead as any).mmrAtTimeOfLead && (
                <span className={`font-bold font-mono text-xs ${engineMmr.mmr > (lead as any).mmrAtTimeOfLead ? "text-emerald-400" : "text-amber-400"}`}>
                  {engineMmr.mmr > (lead as any).mmrAtTimeOfLead
                    ? `↑ $${(engineMmr.mmr - (lead as any).mmrAtTimeOfLead).toLocaleString()} appreciation`
                    : `↓ $${((lead as any).mmrAtTimeOfLead - engineMmr.mmr).toLocaleString()} softening`}
                </span>
              )}
            </div>
          )}
        </div>
        <Badge className={`text-sm px-3 py-1 ${
          isFlip ? "bg-green-500 text-white" : isSafe ? "bg-yellow-500 text-black" : "bg-red-500/80 text-white"
        }`}>
          {isFlip ? "INSTANT FLIP" : isSafe ? "SAFE BUY" : "PASS"}
        </Badge>
      </div>

      <div className="p-3 rounded-lg bg-muted/30 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Eye className="w-3.5 h-3.5" /> Vision AI Report
        </div>
        <p className="text-xs text-muted-foreground">
          {lead.buy_score !== null && lead.buy_score >= 70
            ? "No critical damage flags detected. Vehicle presents well for its segment."
            : lead.buy_score !== null && lead.buy_score >= 40
              ? "Minor cosmetic concerns noted. Standard reconditioning expected."
              : "Inspection recommended. Score indicates potential issues."}
        </p>
        {lead.buy_score !== null && (
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  lead.buy_score >= 70 ? "bg-green-500" : lead.buy_score >= 40 ? "bg-yellow-500" : "bg-red-500"
                }`}
                style={{ width: `${lead.buy_score}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground" data-testid="text-buy-score">{lead.buy_score}/100</span>
          </div>
        )}
        {lead.buy_score !== null && (
          <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-border/50">
            <span className="text-muted-foreground">Suggested condition grade:</span>
            <div className="flex items-center gap-2">
              <span className={`font-bold font-mono ${lead.buy_score >= 80 ? "text-emerald-400" : lead.buy_score >= 60 ? "text-blue-400" : lead.buy_score >= 40 ? "text-amber-400" : "text-red-400"}`}>
                {lead.buy_score >= 80 ? "4.0 – 4.8" : lead.buy_score >= 60 ? "3.0 – 4.0" : lead.buy_score >= 40 ? "2.2 – 3.0" : "1.5 – 2.2"}
              </span>
              <button
                onClick={() => {
                  const suggestedGrade = lead.buy_score! >= 80 ? 4.0 : lead.buy_score! >= 60 ? 3.0 : lead.buy_score! >= 40 ? 2.2 : 1.5;
                  setLocalGrade(String(suggestedGrade));
                  onUpdateLead(lead.lead_id || lead.id, { mmrConditionGrade: suggestedGrade });
                  onConditionGradeChange?.(suggestedGrade);
                }}
                className="text-[10px] text-primary hover:underline px-2 py-0.5 rounded border border-primary/30 hover:bg-primary/10 transition-colors"
              >
                Apply
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Recall & Safety Card */}
      <RecallCard
        recallCount={(lead as any).recallCount || 0}
        recallOpenCount={(lead as any).recallOpenCount || 0}
        recallCriticalCount={(lead as any).recallCriticalCount || 0}
        recallCompletedCount={(lead as any).recallCompletedCount || 0}
        recallSummary={(lead as any).recallSummary}
        recallCheckedAt={(lead as any).recallCheckedAt}
        recallMmrImpact={(lead as any).recallMmrImpact || 0}
        hasCriticalRecall={(lead as any).hasCriticalRecall === 1}
      />

      <div className="p-3 rounded-lg bg-muted/30 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Truck className="w-3.5 h-3.5" /> Dundee Landed Cost
        </div>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Auction</span>
            <span className="font-semibold">{fmt(lead.auction_price)}</span>
          </div>
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Landed</span>
            <span className="font-bold text-primary">{fmt(lead.landed_cost)}</span>
          </div>
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Max Bid</span>
            <span className={`font-semibold ${liveAdjMmr != null ? "text-cyan-400" : ""}`} data-testid={`text-max-bid-intel-${lead.id}`}>{fmt(autoMaxBid)}</span>
            {liveAdjMmr != null && (
              <span className="block text-[8px] text-cyan-400/70 mt-0.5">MMR-adjusted</span>
            )}
          </div>
        </div>
        {transport && (
          <div className="text-xs text-muted-foreground mt-1">
            <MapPin className="w-3 h-3 inline mr-1" />
            {transport.miles} mi from Dundee | ${transport.rate_per_mile}/mi | {fmt(transport.quote)} transport
          </div>
        )}

        {engineMmr && !lead.adj_mmr_manual && (
          <div className="rounded border border-blue-500/20 bg-blue-500/5 p-2.5 space-y-1.5 mt-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">MMR Engine</span>
              <span className="text-[10px] text-blue-400">Auto-calculated</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] text-muted-foreground">Wholesale</div>
                <div className="text-sm font-bold font-mono text-primary">${engineMmr.mmr.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground">Retail</div>
                <div className="text-sm font-bold font-mono text-emerald-400">${engineMmr.retail.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground">Max Bid</div>
                <div className="text-sm font-bold font-mono text-amber-400">
                  ${(Math.round((engineMmr.mmr - 1200 - 1500) / 25) * 25).toLocaleString()}
                </div>
              </div>
            </div>
            {(engineMmr.trimBoost !== 1.0 || engineMmr.driveBoost !== 1.0 || engineMmr.engineBoost !== 1.0 || engineMmr.conditionGrade !== 3.0) && (
              <div className="flex flex-wrap gap-1 pt-1 border-t border-blue-500/10">
                {engineMmr.trimBoost !== 1.0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${engineMmr.trimBoost > 1.0 ? "text-emerald-400 border-emerald-500/30" : "text-red-400 border-red-500/30"}`}>
                    Trim {engineMmr.trimBoost > 1.0 ? "+" : ""}{Math.round((engineMmr.trimBoost - 1) * 100)}%
                  </span>
                )}
                {engineMmr.driveBoost !== 1.0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${engineMmr.driveBoost > 1.0 ? "text-emerald-400 border-emerald-500/30" : "text-red-400 border-red-500/30"}`}>
                    {engineMmr.driveBoost > 1.0 ? "4WD +" : "2WD "}{Math.round((engineMmr.driveBoost - 1) * 100)}%
                  </span>
                )}
                {engineMmr.engineBoost !== 1.0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${engineMmr.engineBoost > 1.0 ? "text-emerald-400 border-emerald-500/30" : "text-amber-400 border-amber-500/30"}`}>
                    Engine {engineMmr.engineBoost > 1.0 ? "+" : ""}{Math.round((engineMmr.engineBoost - 1) * 100)}%
                  </span>
                )}
                {engineMmr.conditionGrade !== 3.0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${engineMmr.conditionGrade >= 4.0 ? "text-emerald-400 border-emerald-500/30" : "text-red-400 border-red-500/30"}`}>
                    Cond {engineMmr.conditionGrade.toFixed(1)}
                  </span>
                )}
              </div>
            )}
            {(lead as any).mmrAtTimeOfLead && (
              <div className={`text-[10px] flex items-center justify-between border-t border-blue-500/10 pt-1.5 ${engineMmr.mmr > (lead as any).mmrAtTimeOfLead ? "text-emerald-400" : engineMmr.mmr < (lead as any).mmrAtTimeOfLead ? "text-amber-400" : "text-muted-foreground"}`}>
                <span>Market drift since lead found:</span>
                <span className="font-mono font-bold">
                  {engineMmr.mmr === (lead as any).mmrAtTimeOfLead ? "No change" : engineMmr.mmr > (lead as any).mmrAtTimeOfLead ? `↑ $${(engineMmr.mmr - (lead as any).mmrAtTimeOfLead).toLocaleString()}` : `↓ $${((lead as any).mmrAtTimeOfLead - engineMmr.mmr).toLocaleString()}`}
                </span>
              </div>
            )}
            <div className="text-[10px] text-muted-foreground italic">Enter ADJ MMR above to override with your own number</div>
          </div>
        )}
      </div>

      <div className="p-3 rounded-lg bg-muted/30 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <DollarSign className="w-3.5 h-3.5" /> Exit Prices
          </div>
          {lead.vin && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onGetLive(lead.vin, lead.id, `${lead.year} ${lead.make} ${lead.model}`)}
              disabled={isChecking}
              className="h-auto px-2 py-1 text-[10px] font-semibold"
              data-testid={`button-get-live-intel-${lead.id}`}
            >
              {isChecking ? <Loader2 className="w-3 h-3 animate-spin mr-0.5" /> : <Zap className="w-3 h-3 mr-0.5" />}
              {isChecking ? "Checking..." : "Get Live"}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">CVNA</span>
            <span className={`font-semibold ${cvnaPrice && cvnaPrice > lead.landed_cost ? "text-green-400" : "text-muted-foreground"}`} data-testid={`text-cvna-intel-${lead.id}`}>
              {cvnaPrice ? fmt(cvnaPrice) : "—"}
            </span>
          </div>
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">KMX</span>
            <span className={`font-semibold ${kmxPrice && kmxPrice > lead.landed_cost ? "text-green-400" : "text-muted-foreground"}`} data-testid={`text-kmx-intel-${lead.id}`}>
              {kmxPrice ? fmt(kmxPrice) : "—"}
            </span>
          </div>
          <div className="text-center p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Adj. MMR</span>
            <span className="font-semibold" data-testid={`text-mmr-intel-${lead.id}`}>
              {effectiveMmr ? fmt(effectiveMmr) : "—"}
            </span>
          </div>
        </div>

        {cvnaAboveWholesale && (
          <div className="flex items-center gap-2 p-2 rounded bg-green-500/10 border border-green-500/30" data-testid={`badge-arbitrage-${lead.id}`}>
            <TrendingUp className="w-4 h-4 text-green-400 shrink-0" />
            <div className="flex-1">
              <span className="text-xs font-bold text-green-400">Arbitrage Opportunity</span>
              <span className="text-[10px] text-muted-foreground block">
                Retail (CVNA {fmt(cvnaPrice!)}) &gt; Wholesale (ADJ MMR {fmt(effectiveMmr)}) — Spread: <span className="text-green-400 font-bold">{fmt(cvnaPrice! - effectiveMmr)}</span>
              </span>
            </div>
          </div>
        )}

        {!cvnaAboveWholesale && effectiveMmr > 0 && cvnaPrice != null && (
          <div className="flex items-center gap-2 p-2 rounded bg-muted/20 border border-border">
            <TrendingDown className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-[10px] text-muted-foreground">
              Wholesale vs. Retail: No arbitrage — CVNA ({fmt(cvnaPrice)}) ≤ ADJ MMR ({fmt(effectiveMmr)})
            </span>
          </div>
        )}
      </div>

      <div className="p-3 rounded-lg bg-muted/30 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <BarChart3 className="w-3.5 h-3.5" /> Market Intel
          </div>
          {lead.make && lead.model && lead.year_int > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onGetMarketIntel(lead)}
              disabled={isCheckingMI}
              className="h-auto px-2 py-1 text-[10px] font-semibold"
              data-testid={`button-market-intel-${lead.id}`}
            >
              {isCheckingMI ? <Loader2 className="w-3 h-3 animate-spin mr-0.5" /> : <BarChart3 className="w-3 h-3 mr-0.5" />}
              {isCheckingMI ? "Scanning..." : "Scan Market"}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Retail Ceiling</span>
            <span className={`font-semibold ${lead.retail_ceiling ? "text-blue-400" : "text-muted-foreground"}`} data-testid={`text-retail-ceiling-intel-${lead.id}`}>
              {lead.retail_ceiling ? fmt(lead.retail_ceiling) : "—"}
            </span>
          </div>
          <div className="p-2 rounded bg-background/50">
            <span className="block text-[9px] text-muted-foreground uppercase">Liquidity</span>
            <span className={`font-semibold ${
              lead.liquidity_score != null
                ? lead.liquidity_score >= 7 ? "text-green-400" : lead.liquidity_score >= 4 ? "text-yellow-400" : "text-red-400"
                : "text-muted-foreground"
            }`} data-testid={`text-liquidity-intel-${lead.id}`}>
              {lead.liquidity_score != null ? `${lead.liquidity_score}/10` : "—"}
            </span>
          </div>
        </div>

        {!lead.vin && lead.retail_ceiling && (
          <div className="p-2 rounded bg-blue-500/10 border border-blue-500/20 text-xs">
            <span className="text-blue-400 font-semibold">Model-Match Estimate: </span>
            <span className="text-muted-foreground">
              Potential Spread: <span className={potentialSpread && potentialSpread > 0 ? "text-green-400 font-bold" : "text-red-400 font-bold"}>
                {potentialSpread != null ? fmt(potentialSpread) : "N/A"}
              </span>
            </span>
          </div>
        )}

        {!lead.vin && !lead.retail_ceiling && (
          <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400">
            Tap "Scan Market" for a model-match price estimate
          </div>
        )}
      </div>

      <div className="p-3 rounded-lg bg-cyan-500/5 border border-cyan-500/20 space-y-3" data-testid={`adj-mmr-section-${lead.id}`}>
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Gauge className="w-3.5 h-3.5" /> ADJ MMR Override
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground uppercase">Live ADJ MMR</label>
            <div className="relative">
              <DollarSign className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                type="number"
                placeholder="Enter MMR"
                value={localMmr}
                onChange={(e) => setLocalMmr(e.target.value)}
                onBlur={() => {
                  const val = localMmr.trim() === "" ? null : parseInt(localMmr);
                  if (val === null || (!isNaN(val) && val >= 0)) {
                    onUpdateLead(lead.lead_id || lead.id, {
                      adjMmrManual: val === null ? undefined : val,
                      mmrConditionGrade: parseFloat(localGrade) || 3.0
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="pl-7 h-8 text-sm"
                data-testid={`input-adj-mmr-${lead.id}`}
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-muted-foreground uppercase">MMR Condition Grade</label>
            <select
              value={localGrade}
              onChange={(e) => {
                setLocalGrade(e.target.value);
                const mmrVal = parseInt(localMmr);
                if (!isNaN(mmrVal) && mmrVal > 0) {
                  onUpdateLead(lead.lead_id || lead.id, { adjMmrManual: mmrVal, mmrConditionGrade: parseFloat(e.target.value) });
                }
              }}
              className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
              data-testid={`select-mmr-grade-${lead.id}`}
            >
              <option value="1.0">1.0 — Rough</option>
              <option value="1.5">1.5</option>
              <option value="2.0">2.0 — Below Avg</option>
              <option value="2.5">2.5</option>
              <option value="3.0">3.0 — Average</option>
              <option value="3.5">3.5</option>
              <option value="4.0">4.0 — Above Avg</option>
              <option value="4.5">4.5</option>
              <option value="5.0">5.0 — Excellent</option>
            </select>
          </div>
        </div>

        {liveAdjMmr != null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Auto Max Bid</span>
              <span className="font-bold text-cyan-400" data-testid={`text-auto-max-bid-${lead.id}`}>{fmt(autoMaxBid)}</span>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Max Bid locked to ADJ MMR ({fmt(liveAdjMmr)}) minus ${maxBidFloor.toLocaleString()} downside protection
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 p-2 rounded bg-background/50 border border-border/50">
          <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <div className="text-[10px]">
            <span className="font-semibold text-blue-400">Florida Regional Adjustment</span>
            <span className="text-muted-foreground ml-1">±{fmt(FL_REGIONAL_ADJ)}</span>
            <span className="text-muted-foreground/60 ml-1">(Dundee / Orlando market area)</span>
          </div>
        </div>
      </div>

      <div className={`p-3 rounded-lg space-y-2 ${
        isFlip ? "bg-green-500/10 border border-green-500/20"
        : isSafe ? "bg-yellow-500/10 border border-yellow-500/20"
        : "bg-red-500/10 border border-red-500/20"
      }`}>
        <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <Zap className="w-3.5 h-3.5" /> Flip Signal
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Retail Offer</span>
          <span className="text-sm">{lead.retail_offer ? fmt(lead.retail_offer) : "N/A"}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Flip Margin</span>
          <span className={`text-sm font-bold ${marginColor}`}>
            {margin >= 0 ? <TrendingUp className="w-3.5 h-3.5 inline mr-1" /> : <TrendingDown className="w-3.5 h-3.5 inline mr-1" />}
            {fmt(margin)}
          </span>
        </div>
      </div>

      <AcquisitionCostPanel
        purchasePrice={lead.landed_cost}
        isDealerRep={isDealerRep}
        dealerFee={dealerFee}
        onToggleDealer={onToggleDealer}
        onFeeChange={onFeeChange}
      />

      {(lead as any).agentStatus === "Failed" && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <div className="flex-1 text-xs text-red-400">AI analysis failed — click to retry</div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs border-red-500/40 text-red-400 hover:bg-red-500/10"
            onClick={() => {
              apiRequest("POST", `/api/leads/${lead.lead_id || lead.id}/promote-to-command`).then(() => {
                queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
              });
            }}
          >
            <RotateCcw className="w-3 h-3 mr-1.5" /> Retry AI
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {isFlip && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" className="col-span-2" data-testid={`link-carmax-detail-${lead.id}`}>
            <Button className="w-full bg-green-600 text-white font-bold">
              <ExternalLink className="h-4 w-4 mr-2" /> GET CARMAX QUOTE
            </Button>
          </a>
        )}
        {isSafe && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" className="col-span-2" data-testid={`link-verify-detail-${lead.id}`}>
            <Button variant="outline" className="w-full border-yellow-500/40 text-yellow-400 font-semibold">
              <ExternalLink className="h-4 w-4 mr-2" /> VERIFY ON CARMAX
            </Button>
          </a>
        )}

        <button
          data-testid={`button-send-appraisal-${lead.id}`}
          className="col-span-2 flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg border border-primary/40 bg-primary/5 text-primary text-sm font-medium hover:bg-primary/10 transition-colors"
          onClick={() => sendToAppraisal({
            vin:         lead.vin,
            year:        lead.year,
            make:        lead.make,
            model:       lead.model,
            trim:        (lead as any).trim || null,
            mileage:     lead.mileage,
            askingPrice: lead.auction_price || lead.price,
            title:       lead.title,
          })}
        >
          <FileText className="w-4 h-4" /> Full Appraisal →
        </button>
      </div>
    </div>
  );
}

function SessionFeedGroup({ session, onSelectVehicle }: { session: any; onSelectVehicle: (v: any) => void }) {
  const [expanded, setExpanded] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["/api/auction-sessions", session?.id],
    enabled: expanded && !!session?.id,
  });
  return (
    <div className="rounded border border-border overflow-hidden">
      <button onClick={() => setExpanded(!expanded)} className="w-full flex items-center justify-between px-3 py-2 hover:bg-muted/30 transition-colors">
        <div className="text-left">
          <p className="text-xs font-medium truncate">{session?.name}</p>
          <p className="text-[10px] text-muted-foreground">
            {new Date(session?.sessionDate).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            {session?.vehicleCount > 0 && <span className="ml-1">· {session.vehicleCount} vehicles</span>}
          </p>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <div className="border-t border-border/50">
          {isLoading ? (
            <div className="p-3 text-xs text-center text-muted-foreground">Loading...</div>
          ) : (data as any)?.vehicles?.length === 0 ? (
            <div className="p-3 text-xs text-center text-muted-foreground">No vehicles in this session</div>
          ) : (
            (data as any)?.vehicles?.map((v: any) => (
              <button key={v.id} onClick={() => onSelectVehicle(v)} className="w-full text-left px-3 py-2 hover:bg-muted/30 border-t border-border/30 transition-colors first:border-t-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{v.year} {v.make} {v.model}{v.trim ? ` ${v.trim}` : ""}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {v.mileage?.toLocaleString()} mi
                      {v.mmrWholesale && <span className="ml-1 text-primary">· MMR ${v.mmrWholesale.toLocaleString()}</span>}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {v.mmrVerdictLabel && (
                      <span className={`text-[10px] font-bold uppercase ${v.mmrVerdict === "snipe" ? "text-emerald-400" : v.mmrVerdict === "good" ? "text-blue-400" : v.mmrVerdict === "fair" ? "text-amber-400" : "text-red-400"}`}>
                        {v.mmrVerdictLabel}
                      </span>
                    )}
                    {v.outcome && v.outcome !== "pending" && (
                      <p className={`text-[10px] capitalize ${v.outcome === "bought" ? "text-emerald-400" : v.outcome === "outbid" ? "text-amber-400" : "text-muted-foreground"}`}>
                        {v.outcome}
                      </p>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SessionsFeedTab({ onSelectVehicle }: { onSelectVehicle: (v: any) => void }) {
  const { data: sessions = [] } = useQuery({ queryKey: ["/api/auction-sessions"] });
  return (
    <div className="space-y-2 p-2">
      {(sessions as any[]).length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Calendar className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No auction sessions yet</p>
          <p className="text-xs mt-1">Use Quick Scan at an auction to add vehicles</p>
        </div>
      ) : (
        (sessions as any[]).map((s: any) => (
          <SessionFeedGroup key={s.session?.id || s.id} session={s.session || s} onSelectVehicle={onSelectVehicle} />
        ))
      )}
    </div>
  );
}

function FLCarbuysTab() {
  const { data: pipelineData } = useQuery<{ regularLeads: any[]; classicLeads: any[] }>({
    queryKey: ["/api/pipeline"],
    refetchInterval: 10000,
  });

  const allLeads = pipelineData?.regularLeads ?? [];
  const streetLeads = allLeads.filter((l: any) => l.pipelineStatus === "Street Lead" || l.source === "street");

  return (
    <ScrollArea className="flex-1">
      <div className="p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: "linear-gradient(135deg, #f97316, #ea580c)" }}>
              <Zap className="w-3 h-3 text-white" />
            </div>
            <span className="text-sm font-bold text-orange-400">FLCarbuys</span>
          </div>
          <Badge variant="secondary" className="bg-orange-500/20 text-orange-400 text-[10px]">
            {streetLeads.length} leads
          </Badge>
        </div>

        <a
          href="/sell"
          target="_blank"
          rel="noopener noreferrer"
          className="block w-full py-2.5 rounded-lg text-center text-sm font-bold text-white"
          style={{ background: "linear-gradient(135deg, #f97316, #ea580c)" }}
          data-testid="link-flcarbuys-public"
        >
          <ExternalLink className="w-3.5 h-3.5 inline mr-1.5" />
          Open Public Landing Page
        </a>

        {streetLeads.length === 0 ? (
          <div className="text-center py-8">
            <MapPin className="w-8 h-8 text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No street leads yet</p>
            <p className="text-xs text-muted-foreground mt-1">Share /sell to start collecting</p>
          </div>
        ) : (
          <div className="space-y-2">
            {streetLeads.map((lead: any) => (
              <Card key={lead.id} className="p-3 bg-card border-orange-500/20 hover:border-orange-500/40 transition-colors cursor-pointer" data-testid={`card-flcarbuys-${lead.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground truncate">
                      {lead.year} {lead.make} {lead.model}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-[10px] text-muted-foreground">
                      {lead.mileage && <span>{lead.mileage.toLocaleString()} mi</span>}
                      {lead.sellerPhone && (
                        <span className="flex items-center gap-0.5">
                          <Phone className="w-2.5 h-2.5" /> {lead.sellerPhone}
                        </span>
                      )}
                    </div>
                    {lead.vin && (
                      <p className="text-[9px] font-mono text-muted-foreground mt-0.5 truncate">{lead.vin}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    {lead.estimateHigh ? (
                      <div>
                        <p className="text-xs font-bold text-orange-400">${lead.estimateHigh.toLocaleString()}</p>
                        <p className="text-[9px] text-muted-foreground">${lead.estimateLow?.toLocaleString()} low</p>
                      </div>
                    ) : (
                      <Badge variant="secondary" className="text-[9px]">Pending</Badge>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 mt-2">
                  <Badge className="bg-orange-500/20 text-orange-400 text-[9px] px-1.5">STREET</Badge>
                  {lead.photos?.length > 0 && (
                    <Badge variant="secondary" className="text-[9px] px-1.5">
                      <Camera className="w-2.5 h-2.5 mr-0.5" /> {lead.photos.length} photos
                    </Badge>
                  )}
                  <span className="text-[9px] text-muted-foreground ml-auto">
                    {new Date(lead.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </ScrollArea>
  );
}

export default function CommandCenter() {
  const { toast } = useToast();
  const [searchLocation, setSearchLocation] = useState("");
  const [searchRadius, setSearchRadius] = useState(50);
  const [vinInput, setVinInput] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const [vinResult, setVinResult] = useState<VinScanResult | null>(null);
  const [selectedLead, setSelectedLead] = useState<ArbitrageLead | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");
  const [isDealerRep, setIsDealerRep] = useState(false);
  const [dealerFee, setDealerFee] = useState("300");
  const [sidebarTab, setSidebarTab] = useState<"feed" | "search" | "vin" | "flcarbuys" | "sessions">("feed");
  const [glowId, setGlowId] = useState<number | null>(null);
  const [sentinelSources, setSentinelSources] = useState<string[]>(["craigslist", "facebook", "offerup"]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkPromoting, setBulkPromoting] = useState(false);

  const { data: feedData } = useQuery<{ leads: ArbitrageLead[]; generated_at: string }>({
    queryKey: ["/api/arbitrage-report/data"],
    refetchInterval: 30000,
  });

  const rawLeads = feedData?.leads ?? [];
  const buyMode = isDealerRep ? "dealer" as const : "private" as const;
  const repFee = parseFloat(dealerFee) || DEFAULT_DEALER_FEE;

  const leads = useMemo(() => {
    return rawLeads.map((l) => {
      const acqCost = getAcquisitionCosts(l.auction_price, buyMode, repFee);
      const adjLanded = Math.round(l.landed_cost + acqCost);
      const adjMargin = Math.round(l.retail_offer - adjLanded);
      const adjCategory = adjMargin >= 2500 ? "instant_flip" : adjMargin >= 500 ? "safe_buy" : "pass";
      return { ...l, landed_cost: adjLanded, flip_margin: adjMargin, category: adjCategory };
    });
  }, [rawLeads, buyMode, repFee]);

  const greenLeads = leads.filter((l) => l.category === "instant_flip");
  const analogCount = leads.filter((l) => isAnalogEra(l.year_int)).length;

  const allVins = useMemo(() => leads.map(l => l.vin).filter(Boolean), [leads]);
  const retailVinsKey = useMemo(() => allVins.join(","), [allVins]);
  const { data: retailEstimatesData = [] } = useQuery<RetailEstimateRow[]>({
    queryKey: ["/api/retail-estimates/bulk", retailVinsKey],
    queryFn: async () => {
      if (allVins.length === 0) return [];
      const res = await fetch(`/api/retail-estimates/bulk?vins=${retailVinsKey}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: allVins.length > 0,
    refetchInterval: 60000,
  });

  const [checkingVin, setCheckingVin] = useState<string | null>(null);
  const getLiveMutation = useMutation({
    mutationFn: async ({ vin, leadId, title }: { vin: string; leadId: number; title: string }) => {
      setCheckingVin(vin);
      const res = await apiRequest("POST", "/api/retail-estimates/check", { vin, leadId, title });
      return res.json();
    },
    onSuccess: (data) => {
      setCheckingVin(null);
      queryClient.invalidateQueries({ queryKey: ["/api/retail-estimates/bulk", retailVinsKey] });
      if (data.retail_price) {
        toast({ title: "Retail Check Complete", description: `${data.source}: $${data.retail_price.toLocaleString()}` });
      } else {
        toast({ title: "No Retail Offer", description: data.error || "All sources failed", variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      setCheckingVin(null);
      toast({ title: "Retail Check Failed", description: err.message, variant: "destructive" });
    },
  });

  const [checkingMarketIntelId, setCheckingMarketIntelId] = useState<number | null>(null);
  const marketIntelMutation = useMutation({
    mutationFn: async (lead: ArbitrageLead) => {
      setCheckingMarketIntelId(lead.id);
      const res = await apiRequest("POST", "/api/market-intel", {
        make: lead.make,
        model: lead.model,
        year: lead.year_int,
        leadId: lead.id,
      });
      return res.json();
    },
    onSuccess: (data) => {
      setCheckingMarketIntelId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      if (data.retail_ceiling) {
        toast({
          title: "Market Intel Complete",
          description: `Retail Ceiling: $${data.retail_ceiling.toLocaleString()} | Liquidity: ${data.liquidity_score}/10`,
        });
      } else {
        toast({ title: "Market Intel", description: data.error || "No market data found", variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      setCheckingMarketIntelId(null);
      toast({ title: "Market Intel Failed", description: err.message, variant: "destructive" });
    },
  });

  const updateLeadMutation = useMutation({
    mutationFn: async ({ leadId, updates }: { leadId: number; updates: { adjMmrManual?: number; mmrConditionGrade?: number } }) => {
      const res = await apiRequest("PATCH", `/api/leads/${leadId}`, updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      toast({ title: "ADJ MMR Saved", description: "Max Bid has been auto-adjusted" });
    },
    onError: (err: Error) => {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    },
  });

  const searchMutation = useMutation({
    mutationFn: async (params: { location: string; radius: number; sources: string[] }) => {
      const res = await apiRequest("POST", "/api/search/initiate", params);
      return res.json() as Promise<SearchResult>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      if (data.success) {
        toast({
          title: "Search Complete",
          description: `Found ${data.stored} leads across ${data.targets.length} hub(s)`,
        });
        setSidebarTab("feed");
      }
    },
    onError: (err: Error) => {
      toast({ title: "Search Failed", description: err.message, variant: "destructive" });
    },
  });

  const vinMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/vin-scan", { vin });
      return res.json() as Promise<VinScanResult>;
    },
    onSuccess: (data) => {
      setVinResult(data);
    },
    onError: (err: Error) => {
      toast({ title: "VIN Scan Failed", description: err.message, variant: "destructive" });
    },
  });

  const quickAddVinMutation = useMutation({
    mutationFn: async ({ leadId, vin }: { leadId: number; vin: string }) => {
      const res = await apiRequest("PATCH", `/api/leads/${leadId}`, { vin });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      toast({ title: "VIN Added", description: "VIN has been saved to this lead" });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to Save VIN", description: err.message, variant: "destructive" });
    },
  });

  const handleBulkPromote = async () => {
    if (selectedIds.size === 0) return;
    setBulkPromoting(true);
    let promoted = 0;
    let failed = 0;
    for (const id of Array.from(selectedIds)) {
      try {
        await apiRequest("POST", `/api/leads/${id}/promote-to-command`);
        promoted++;
      } catch {
        failed++;
      }
    }
    setBulkPromoting(false);
    setSelectedIds(new Set());
    queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
    queryClient.invalidateQueries({ queryKey: ["/api/triage"] });
    toast({
      title: `${promoted} leads promoted`,
      description: failed > 0 ? `${failed} failed` : "AI analysis running in background",
    });
  };

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    ws.onmessage = (event) => {
      try {
        const msg: WsMessage = JSON.parse(event.data);
        if (msg.type === "scrape_progress" || msg.type === "lead_update" || msg.type === "new_lead" || msg.type === "lead_promoted") {
          queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
          if (msg.data?.leadId || msg.leadId) {
            const lid = msg.data?.leadId || msg.leadId;
            setGlowId(lid);
            setTimeout(() => setGlowId(null), 4000);
          }
        }
        if (msg.type === "retail_update") {
          queryClient.invalidateQueries({ queryKey: ["/api/retail-estimates/bulk", retailVinsKey] });
          if (msg.data?.leadId) {
            setGlowId(msg.data.leadId);
            setTimeout(() => setGlowId(null), 3000);
          }
        }
        if (msg.type === "session_vehicle_added") {
          queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] });
        }
      } catch {}
    };

    ws.onclose = () => {
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      }, 5000);
    };

    return () => ws.close();
  }, [retailVinsKey]);

  const handleSearch = () => {
    if (!searchLocation.trim()) {
      toast({ title: "Missing Location", description: "Enter a city, state, or ZIP", variant: "destructive" });
      return;
    }
    if (sentinelSources.length === 0) {
      toast({ title: "No Sources", description: "Select at least one source to search", variant: "destructive" });
      return;
    }
    searchMutation.mutate({ location: searchLocation, radius: searchRadius, sources: sentinelSources });
  };

  const handleVinScan = (vin: string) => {
    setShowCamera(false);
    setVinInput(vin);
    setVinResult(null);
    vinMutation.mutate(vin);
  };

  const handleVinSubmit = () => {
    const cleaned = vinInput.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
    if (cleaned.length !== 17) {
      toast({ title: "Invalid VIN", description: "VIN must be 17 characters", variant: "destructive" });
      return;
    }
    setVinResult(null);
    vinMutation.mutate(cleaned);
  };

  return (
    <div className="h-full flex flex-col bg-background text-foreground overflow-hidden">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm shrink-0 z-20">
        <div className="px-3 sm:px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back-home">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <Crosshair className="h-5 w-5 text-primary" />
            <h1 className="text-base sm:text-lg font-bold" data-testid="text-command-center-title">Sentinel</h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted/50 border border-border" data-testid="dealer-toggle-header">
              <User className="w-3.5 h-3.5 text-muted-foreground" />
              <span className={`text-xs ${!isDealerRep ? "font-semibold" : "text-muted-foreground"}`}>Private</span>
              <Switch
                checked={isDealerRep}
                onCheckedChange={(v) => setIsDealerRep(v)}
                data-testid="switch-dealer-rep-header"
              />
              <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
              <span className={`text-xs ${isDealerRep ? "font-semibold" : "text-muted-foreground"}`}>Dealer</span>
              {isDealerRep && (
                <div className="relative ml-1">
                  <DollarSign className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
                  <Input
                    type="number"
                    min="0"
                    max="10000"
                    value={dealerFee}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "" || (parseFloat(val) >= 0 && parseFloat(val) <= 10000)) {
                        setDealerFee(val);
                      }
                    }}
                    className="pl-5 h-6 w-20 text-xs"
                    data-testid="input-dealer-fee-header"
                  />
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-1">
              <Link href="/dashboard">
                <Button size="sm" variant="ghost" className="text-xs" data-testid="button-nav-dashboard">
                  <LayoutDashboard className="w-3.5 h-3.5 mr-1" /> Dashboard
                </Button>
              </Link>
              <Link href="/pipeline">
                <Button size="sm" variant="ghost" className="text-xs" data-testid="button-nav-pipeline">
                  <Grid3X3 className="w-3.5 h-3.5 mr-1" /> Pipeline
                </Button>
              </Link>
              <Link href="/settings">
                <Button size="icon" variant="ghost" data-testid="button-nav-settings">
                  <Settings className="w-4 h-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        <aside className="w-80 xl:w-96 border-r border-border flex flex-col shrink-0 bg-card/30" data-testid="feed-sidebar">
          <div className="border-b border-border p-2 flex items-center justify-between shrink-0">
            <Tabs value={sidebarTab} onValueChange={(v) => setSidebarTab(v as any)} className="w-full">
              <TabsList className="grid w-full grid-cols-5 h-8" data-testid="tabs-sidebar">
                <TabsTrigger value="feed" className="text-xs" data-testid="tab-feed">
                  <Activity className="w-3 h-3 mr-1" /> Feed
                </TabsTrigger>
                <TabsTrigger value="search" className="text-xs" data-testid="tab-search">
                  <Search className="w-3 h-3 mr-1" /> Hunt
                </TabsTrigger>
                <TabsTrigger value="vin" className="text-xs" data-testid="tab-vin">
                  <ScanLine className="w-3 h-3 mr-1" /> VIN
                </TabsTrigger>
                <TabsTrigger value="flcarbuys" className="text-xs text-orange-400" data-testid="tab-flcarbuys">
                  <Zap className="w-3 h-3 mr-1" /> FL
                </TabsTrigger>
                <TabsTrigger value="sessions" className="text-xs" data-testid="tab-sessions">
                  <Calendar className="w-3 h-3 mr-1" /> Auctions
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {sidebarTab === "feed" && (
            <>
              {selectedIds.size > 0 && (
                <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center gap-2 flex-wrap shrink-0">
                  <span className="text-xs font-medium text-primary">{selectedIds.size} selected</span>
                  <Button size="sm" className="h-7 text-xs" onClick={handleBulkPromote} disabled={bulkPromoting}>
                    {bulkPromoting ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />Promoting...</> : <>Promote All to Intel</>}
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelectedIds(new Set())}>
                    Clear
                  </Button>
                </div>
              )}
              <div className="px-3 py-2 border-b border-border flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary" className="text-[10px]">{leads.length} total</Badge>
                  {greenLeads.length > 0 && (
                    <Badge className="bg-green-500/20 text-green-400 text-[10px]">{greenLeads.length} flips</Badge>
                  )}
                  {analogCount > 0 && (
                    <Badge className="bg-amber-500/20 text-amber-400 text-[10px]">{analogCount} analog</Badge>
                  )}
                  <Button size="sm" variant="ghost" className="h-6 text-[10px] px-2" onClick={() => {
                    const hotIds = new Set(leads.filter((l: any) => l.isHot === 1 || l.isHot === true).map((l: any) => l.id));
                    setSelectedIds(hotIds);
                  }}>
                    ⚡ Select Hot ({leads.filter((l: any) => l.isHot === 1 || l.isHot === true).length})
                  </Button>
                </div>
                <div className="flex items-center gap-1">
                  {feedData?.generated_at && (
                    <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(feedData.generated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  )}
                  <div className="flex rounded-md border border-border overflow-hidden">
                    <Button
                      size="sm"
                      variant={viewMode === "grid" ? "default" : "ghost"}
                      className="rounded-none h-6 px-1.5"
                      onClick={() => setViewMode("grid")}
                      data-testid="button-view-grid"
                    >
                      <Grid3X3 className="w-3 h-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant={viewMode === "map" ? "default" : "ghost"}
                      className="rounded-none h-6 px-1.5"
                      onClick={() => setViewMode("map")}
                      data-testid="button-view-map"
                    >
                      <MapIcon className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </div>

              <ScrollArea className="flex-1">
                {leads.length === 0 ? (
                  <div className="p-8 text-center">
                    <Search className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      No leads yet. Switch to Hunt or VIN tab to get started.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/50">
                    {leads.map((lead) => (
                      <FeedCard
                        key={lead.id}
                        lead={lead}
                        isSelected={selectedLead?.id === lead.id}
                        onClick={() => setSelectedLead(lead)}
                        isDealerRep={isDealerRep}
                        glowId={glowId}
                        onQuickAddVin={(leadId, vin) => quickAddVinMutation.mutate({ leadId, vin })}
                        selected={selectedIds.has(lead.id)}
                        onSelect={(id) => setSelectedIds(prev => {
                          const next = new Set(prev);
                          next.has(id) ? next.delete(id) : next.add(id);
                          return next;
                        })}
                      />
                    ))}
                  </div>
                )}
              </ScrollArea>
            </>
          )}

          {sidebarTab === "search" && (
            <ScrollArea className="flex-1">
              <div className="p-3 space-y-4">
                <Card className="p-4 space-y-4 bg-card border-border" data-testid="card-search-form">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Location
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder="City/State, ZIP, or State name"
                        value={searchLocation}
                        onChange={(e) => setSearchLocation(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                        className="pl-10"
                        data-testid="input-search-location"
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      "FL", "Atlanta, GA", or "33838"
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Radius
                      </label>
                      <span className="text-xs font-mono text-muted-foreground">{searchRadius} mi</span>
                    </div>
                    <Slider
                      value={[searchRadius]}
                      onValueChange={([v]) => setSearchRadius(v)}
                      min={0}
                      max={500}
                      step={10}
                      data-testid="slider-radius"
                    />
                    <div className="flex justify-between text-[9px] text-muted-foreground/50">
                      <span>0</span><span>100</span><span>250</span><span>500</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Sources
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: "craigslist", label: "Craigslist" },
                        { id: "facebook", label: "Facebook" },
                        { id: "offerup", label: "OfferUp" },
                        { id: "reddit", label: "Reddit" },
                      ].map(({ id, label }) => (
                        <label key={id} className="flex items-center gap-2 cursor-pointer select-none" data-testid={`checkbox-source-${id}`}>
                          <input
                            type="checkbox"
                            checked={sentinelSources.includes(id)}
                            onChange={(e) =>
                              setSentinelSources((prev) =>
                                e.target.checked ? [...prev, id] : prev.filter((s) => s !== id)
                              )
                            }
                            className="w-3.5 h-3.5 accent-primary"
                          />
                          <span className="text-xs text-muted-foreground">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <Button
                    className="w-full"
                    onClick={handleSearch}
                    disabled={searchMutation.isPending}
                    data-testid="button-initiate-search"
                  >
                    {searchMutation.isPending ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Scanning...</>
                    ) : (
                      <><Search className="w-4 h-4 mr-2" /> Scan Now</>
                    )}
                  </Button>

                  {searchMutation.isPending && (
                    <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-center">
                      <Loader2 className="w-5 h-5 mx-auto mb-1 animate-spin text-primary" />
                      <p className="text-xs text-muted-foreground">Scanning listings...</p>
                      <p className="text-[10px] text-muted-foreground/70 mt-0.5">Results appear in the feed as they come in</p>
                    </div>
                  )}

                  {searchMutation.data?.success && !searchMutation.isPending && (
                    <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20 space-y-1" data-testid="search-result-summary">
                      <p className="text-sm font-medium text-green-400">Scrape Launched</p>
                      <p className="text-xs text-muted-foreground">
                        Scanning {searchMutation.data.targets[0]}. New leads will appear in the feed automatically.
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {searchMutation.data.targets.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px]">{t.replace(/_/g, " ")}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            </ScrollArea>
          )}

          {sidebarTab === "vin" && (
            <ScrollArea className="flex-1">
              <div className="p-3 space-y-4">
                <Card className="p-4 space-y-4 bg-card border-border" data-testid="card-vin-scout">
                  {showCamera ? (
                    <VinCameraScanner onScan={handleVinScan} onClose={() => setShowCamera(false)} />
                  ) : (
                    <>
                      <Button
                        size="lg"
                        className="w-full h-20 text-lg font-bold"
                        onClick={() => setShowCamera(true)}
                        data-testid="button-scan-vin-camera"
                      >
                        <Camera className="w-7 h-7 mr-3" />
                        UPLOAD / SCAN VIN
                      </Button>

                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <span className="w-full border-t border-border" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                          <span className="bg-card px-2 text-muted-foreground">or type it</span>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Input
                          placeholder="17-character VIN"
                          value={vinInput}
                          onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                          onKeyDown={(e) => e.key === "Enter" && handleVinSubmit()}
                          maxLength={17}
                          className="flex-1 font-mono text-xs"
                          data-testid="input-vin-manual"
                        />
                        <VinScanButton
                          onScan={(scannedVin) => {
                            setVinInput(scannedVin);
                            if (scannedVin.length === 17) {
                              vinMutation.mutate(scannedVin);
                            }
                          }}
                          size="sm"
                        />
                        <Button
                          onClick={handleVinSubmit}
                          disabled={vinMutation.isPending}
                          data-testid="button-vin-submit"
                        >
                          {vinMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Go"}
                        </Button>
                      </div>
                    </>
                  )}

                  {vinMutation.isPending && (
                    <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Decoding + Valuing...
                    </div>
                  )}

                  {vinResult?.success && (
                    <div className="space-y-3" data-testid="vin-result-panel">
                      <div className="p-3 rounded-lg bg-muted/30">
                        <p className="font-semibold text-sm">{vinResult.title}</p>
                        <p className="text-[11px] text-muted-foreground font-mono mt-1">{vinResult.vin}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <Badge variant={vinResult.check_digit_valid ? "default" : "destructive"} className="text-[10px]">
                            {vinResult.check_digit_valid ? "Valid VIN" : "Check Digit Fail"}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">{vinResult.decode.body_class}</Badge>
                          {vinResult.decode.year && isAnalogEra(parseInt(vinResult.decode.year)) && (
                            <Badge className="bg-amber-500 text-black text-[10px]">ANALOG ERA</Badge>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-lg bg-muted/30 text-center">
                          <p className="text-[9px] text-muted-foreground uppercase">Dundee Landed</p>
                          <p className="text-lg font-bold">{fmt(vinResult.landed_cost)}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-muted/30 text-center">
                          <p className="text-[9px] text-muted-foreground uppercase">Retail Exit</p>
                          <p className="text-lg font-bold text-primary">{vinResult.retail_price ? fmt(vinResult.retail_price) : "N/A"}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-lg bg-muted/30 text-center">
                          <p className="text-[9px] text-muted-foreground uppercase">Max Bid</p>
                          <p className="text-base font-bold">{fmt(vinResult.max_bid)}</p>
                        </div>
                        <div className="p-2.5 rounded-lg bg-muted/30 text-center">
                          <p className="text-[9px] text-muted-foreground uppercase">Adj. MMR</p>
                          <p className="text-base font-bold">{fmt(vinResult.adjusted_mmr)}</p>
                        </div>
                      </div>

                      {vinResult.retail_spread !== null && (
                        <div className={`p-3 rounded-lg text-center ${
                          vinResult.quick_flip ? "bg-green-500/10 border border-green-500/20" : "bg-muted/30"
                        }`}>
                          <p className="text-[9px] text-muted-foreground uppercase">Retail Spread</p>
                          <p className={`text-xl font-bold ${
                            vinResult.quick_flip ? "text-green-400" : vinResult.retail_spread > 0 ? "text-yellow-400" : "text-red-400"
                          }`}>
                            {fmt(vinResult.retail_spread)}
                          </p>
                          {vinResult.quick_flip && (
                            <Badge className="bg-green-500 text-white mt-1 text-xs">
                              <Zap className="w-3 h-3 mr-1" /> INSTANT FLIP
                            </Badge>
                          )}
                        </div>
                      )}

                      <Link href={(() => {
                        const p = new URLSearchParams();
                        if (vinResult) {
                          p.set("vin", vinResult.vin);
                          if (vinResult.decode.year) p.set("year", vinResult.decode.year);
                          if (vinResult.decode.make) p.set("make", vinResult.decode.make);
                          if (vinResult.decode.model) p.set("model", vinResult.decode.model);
                          if (vinResult.decode.trim) p.set("trim", vinResult.decode.trim);
                          if (vinResult.title) p.set("title", vinResult.title);
                        }
                        return `/appraisal?${p.toString()}`;
                      })()}>
                        <Button variant="outline" className="w-full text-sm" data-testid="button-full-appraisal">
                          Full Appraisal <ChevronRight className="w-4 h-4 ml-1" />
                        </Button>
                      </Link>
                    </div>
                  )}

                  {vinResult && !vinResult.success && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-center">
                      <AlertTriangle className="w-5 h-5 mx-auto mb-1 text-red-400" />
                      <p className="text-sm text-red-400">{vinResult.error || "Scan failed"}</p>
                    </div>
                  )}
                </Card>
              </div>
            </ScrollArea>
          )}

          {sidebarTab === "flcarbuys" && (
            <FLCarbuysTab />
          )}

          {sidebarTab === "sessions" && (
            <ScrollArea className="flex-1">
              <SessionsFeedTab
                onSelectVehicle={(vehicle) => {
                  const leadLike = {
                    id: vehicle.id,
                    lead_id: null,
                    title: `${vehicle.year} ${vehicle.make} ${vehicle.model}`,
                    make: vehicle.make,
                    model: vehicle.model,
                    year: vehicle.year,
                    year_int: parseInt(vehicle.year) || 0,
                    mileage: vehicle.mileage,
                    price: vehicle.askingPrice,
                    auction_price: vehicle.askingPrice || 0,
                    landed_cost: vehicle.askingPrice || 0,
                    retail_offer: vehicle.mmrRetail || 0,
                    flip_margin: (vehicle.mmrRetail || 0) - (vehicle.askingPrice || 0),
                    category: vehicle.mmrVerdict === "snipe" ? "instant_flip" : vehicle.mmrVerdict === "good" ? "safe_buy" : "pass",
                    buy_score: null,
                    vin: vehicle.vin,
                    carmax_link: "",
                    created_at: vehicle.createdAt || new Date().toISOString(),
                    retail_ceiling: vehicle.mmrRetail || null,
                    adj_mmr_manual: null,
                    mmr_condition_grade: null,
                    system_adjusted_mmr: vehicle.mmrWholesale || null,
                    liquidity_score: null,
                    source: "AUCTION_IMPORT",
                    mmrAtTimeOfLead: vehicle.mmrWholesale,
                    mmrRetailAtTime: vehicle.mmrRetail,
                  };
                  setSelectedLead(leadLike as any);
                }}
              />
            </ScrollArea>
          )}
        </aside>

        <main className="flex-1 overflow-hidden" data-testid="intel-main">
          {viewMode === "map" ? (
            <div className="h-full flex flex-col">
              <div className="flex-1">
                <LeafletMap leads={leads} />
              </div>
              <div className="p-2 border-t border-border flex items-center gap-3 text-[10px] text-muted-foreground shrink-0" data-testid="map-legend">
                <span className="flex items-center gap-1" data-testid="legend-dundee">
                  <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Dundee, FL
                </span>
                <span className="flex items-center gap-1" data-testid="legend-flips">
                  <span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Instant Flip ({greenLeads.length})
                </span>
              </div>
            </div>
          ) : selectedLead ? (
            <ScrollArea className="h-full">
              <div className="max-w-3xl mx-auto">
                <div className="px-4 pt-3 pb-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground"
                    onClick={() => setSelectedLead(null)}
                    data-testid="button-close-intel"
                  >
                    <ArrowLeft className="w-3 h-3 mr-1" /> Back to Feed
                  </Button>
                </div>
                <IntelPanel
                  lead={selectedLead}
                  isDealerRep={isDealerRep}
                  dealerFee={dealerFee}
                  onToggleDealer={setIsDealerRep}
                  onFeeChange={setDealerFee}
                  retailEstimates={retailEstimatesData}
                  onGetLive={(vin, leadId, title) => getLiveMutation.mutate({ vin, leadId, title })}
                  isCheckingVin={checkingVin}
                  onGetMarketIntel={(l) => marketIntelMutation.mutate(l)}
                  isCheckingMarketIntel={checkingMarketIntelId}
                  onUpdateLead={(leadId, updates) => updateLeadMutation.mutate({ leadId, updates })}
                  onConditionGradeChange={(grade) => {
                    if (selectedLead) {
                      updateLeadMutation.mutate({ leadId: selectedLead.lead_id || selectedLead.id, updates: { mmrConditionGrade: grade } });
                    }
                  }}
                />
              </div>
            </ScrollArea>
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="text-center space-y-3 max-w-xs">
                <Crosshair className="w-12 h-12 mx-auto text-muted-foreground/30" />
                <h2 className="text-lg font-semibold text-muted-foreground" data-testid="text-empty-intel">Select a Lead</h2>
                <p className="text-sm text-muted-foreground/70">
                  Click any lead in the feed to see full intel — Vision AI report, Dundee landed cost, and exit prices.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

import { useState, useRef, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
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
} from "lucide-react";
import { Link } from "wouter";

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
  title: string;
  adjusted_mmr: number;
  max_bid: number;
  buyer_premium: number;
  landed_cost: number;
  buy_score: number;
  retail_price: number | null;
  retail_spread: number | null;
  quick_flip: boolean;
  error?: string;
}

interface SearchResult {
  success: boolean;
  location: string;
  radius: number;
  loc_type: string;
  targets: string[];
  raw_items: number;
  stored: number;
  error?: string;
}

interface TransportQuote {
  from: string;
  to: string;
  miles: number;
  rate_per_mile: number;
  quote: number;
  rate_tier: string;
}

interface ArbitrageLead {
  id: number;
  year: string;
  year_int: number;
  make: string;
  model: string;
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
  liquidity_score: number | null;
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

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <User className="w-3.5 h-3.5 text-muted-foreground" />
          <span className={!isDealerRep ? "font-semibold" : "text-muted-foreground"}>Private</span>
        </div>
        <Switch
          checked={isDealerRep}
          onCheckedChange={onToggleDealer}
          data-testid="switch-dealer-rep"
        />
        <div className="flex items-center gap-2 text-sm">
          <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
          <span className={isDealerRep ? "font-semibold" : "text-muted-foreground"}>Dealer</span>
        </div>
      </div>

      {isDealerRep && (
        <div className="space-y-1">
          <label className="text-[10px] text-muted-foreground uppercase">Dealer Transaction Fee</label>
          <div className="relative">
            <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              type="number"
              min="0"
              max="10000"
              value={dealerFee}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "" || (parseFloat(val) >= 0 && parseFloat(val) <= 10000)) {
                  onFeeChange(val);
                }
              }}
              className="pl-8 text-sm"
              data-testid="input-dealer-fee"
            />
          </div>
        </div>
      )}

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

      greenLeads.forEach((lead, i) => {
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

function LeadDetailPanel({ lead, onClose }: { lead: ArbitrageLead; onClose: () => void }) {
  const isFlip = lead.category === "instant_flip";
  const isSafe = lead.category === "safe_buy";
  const margin = lead.flip_margin;
  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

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

  return (
    <Card className="p-4 space-y-4 bg-card border-border" data-testid={`detail-panel-${lead.id}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-sm">{lead.year} {lead.make} {lead.model}</h3>
          {isAnalogEra(lead.year_int) && (
            <Badge className="bg-amber-500 text-black text-[10px]">ANALOG ERA</Badge>
          )}
        </div>
        <Button size="icon" variant="ghost" onClick={onClose} data-testid="button-close-detail">
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="space-y-3">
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
              <span className="text-xs text-muted-foreground">{lead.buy_score}/100</span>
            </div>
          )}
        </div>

        <div className="p-3 rounded-lg bg-muted/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Truck className="w-3.5 h-3.5" /> Dundee Landed Cost
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Auction</span>
              <span>{fmt(lead.auction_price)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Landed</span>
              <span className="font-semibold">{fmt(lead.landed_cost)}</span>
            </div>
          </div>
          {transport && (
            <div className="text-xs text-muted-foreground mt-1">
              <MapPin className="w-3 h-3 inline mr-1" />
              {transport.miles} mi from Dundee | ${transport.rate_per_mile}/mi | {fmt(transport.quote)} transport
            </div>
          )}
        </div>

        <div className={`p-3 rounded-lg space-y-2 ${
          isFlip ? "bg-green-500/10 border border-green-500/20"
          : isSafe ? "bg-yellow-500/10 border border-yellow-500/20"
          : "bg-red-500/10 border border-red-500/20"
        }`}>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Zap className="w-3.5 h-3.5" /> Instant Flip Signal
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
          {isFlip && <Badge className="bg-green-500 text-white text-xs">INSTANT FLIP</Badge>}
          {isSafe && <Badge className="bg-yellow-500 text-black text-xs">SAFE BUY</Badge>}
          {!isFlip && !isSafe && <Badge variant="destructive" className="text-xs">PASS</Badge>}
        </div>

        {isFlip && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" data-testid={`link-carmax-detail-${lead.id}`}>
            <Button className="w-full bg-green-600 text-white font-bold">
              <ExternalLink className="h-4 w-4 mr-2" /> GET CARMAX QUOTE
            </Button>
          </a>
        )}
        {isSafe && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" data-testid={`link-verify-detail-${lead.id}`}>
            <Button variant="outline" className="w-full border-yellow-500/40 text-yellow-400 font-semibold">
              <ExternalLink className="h-4 w-4 mr-2" /> VERIFY ON CARMAX
            </Button>
          </a>
        )}

        <Link href={(() => {
          const p = new URLSearchParams();
          if (lead.vin) p.set("vin", lead.vin);
          if (lead.year) p.set("year", lead.year);
          if (lead.make) p.set("make", lead.make);
          if (lead.model) p.set("model", lead.model);
          if (lead.auction_price) p.set("askingPrice", String(lead.auction_price));
          return `/appraisal?${p.toString()}`;
        })()}>
          <Button variant="outline" className="w-full text-sm" data-testid={`button-send-appraisal-${lead.id}`}>
            <ClipboardCheck className="w-4 h-4 mr-1" /> Send to Appraisal
          </Button>
        </Link>
      </div>
    </Card>
  );
}

function LeadCard({ lead, isSelected, onClick, isDealerRep, retailEstimates, onGetLive, isCheckingVin, onGetMarketIntel, isCheckingMarketIntel }: {
  lead: ArbitrageLead;
  isSelected: boolean;
  onClick: () => void;
  isDealerRep: boolean;
  retailEstimates: RetailEstimateRow[];
  onGetLive: (vin: string, leadId: number, title: string) => void;
  isCheckingVin: string | null;
  onGetMarketIntel: (lead: ArbitrageLead) => void;
  isCheckingMarketIntel: number | null;
}) {
  const isFlip = lead.category === "instant_flip";
  const isSafe = lead.category === "safe_buy";
  const analog = isAnalogEra(lead.year_int);
  const borderColor = isFlip
    ? "border-green-500/40 hover:border-green-400"
    : isSafe
      ? "border-yellow-500/30 hover:border-yellow-400"
      : "border-border hover:border-muted-foreground/30";
  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

  const adjustedMmr = lead.retail_offer || 0;
  const maxBid = Math.max(0, adjustedMmr - lead.landed_cost + lead.auction_price - 2500);

  const vinEstimates = retailEstimates.filter(e => e.vin === lead.vin);
  const cvnaEst = vinEstimates.find(e => e.source === "carvana");
  const kmxEst = vinEstimates.find(e => e.source === "carmax");
  const fallbackEst = vinEstimates.find(e => e.source === "market_estimate");
  const cvnaPrice = cvnaEst?.retailPrice ?? fallbackEst?.retailPrice ?? null;
  const kmxPrice = kmxEst?.retailPrice ?? null;
  const isChecking = isCheckingVin === lead.vin;

  return (
    <Card
      className={`cursor-pointer transition-all border-2 ${borderColor} ${
        isSelected ? "ring-2 ring-primary" : ""
      } ${isFlip ? "shadow-[0_0_12px_rgba(34,197,94,0.15)]" : ""}`}
      onClick={onClick}
      data-testid={`feed-card-${lead.id}`}
    >
      <div className="p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{lead.year} {lead.make} {lead.model}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5">
              <span className="uppercase font-medium">{lead.source}</span>
              {lead.vin && <span className="font-mono opacity-50 truncate">{lead.vin.slice(0, 11)}...</span>}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0">
            {isDealerRep && (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 uppercase tracking-wider" data-testid={`badge-tax-exempt-${lead.id}`}>
                <BadgeCheck className="h-2.5 w-2.5" /> Tax Exempt
              </span>
            )}
            <Badge className={`text-[10px] ${
              isFlip ? "bg-green-500 text-white" : isSafe ? "bg-yellow-500 text-black" : "bg-red-500/80 text-white"
            }`}>
              {isFlip ? "FLIP" : isSafe ? "SAFE" : "PASS"}
            </Badge>
            {analog && (
              <Badge className="bg-amber-500/90 text-black text-[10px]" data-testid={`badge-analog-${lead.id}`}>
                ANALOG ERA
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[11px]">
          <div className="p-1.5 rounded bg-muted/40 text-center">
            <span className="block text-[9px] text-muted-foreground uppercase">Bid</span>
            <span className="font-semibold">{fmt(lead.auction_price)}</span>
          </div>
          <div className="p-1.5 rounded bg-muted/40 text-center">
            <span className="block text-[9px] text-muted-foreground uppercase">Adj. MMR</span>
            <span className="font-semibold">{lead.retail_offer ? fmt(lead.retail_offer) : "N/A"}</span>
          </div>
          <div className="p-1.5 rounded bg-muted/40 text-center">
            <span className="block text-[9px] text-muted-foreground uppercase">Max Bid</span>
            <span className="font-semibold text-primary">{fmt(maxBid)}</span>
          </div>
        </div>

        <div className="rounded bg-muted/30 border border-border/50 p-2 space-y-1.5" data-testid={`exit-strategy-${lead.id}`}>
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider">Exit Strategy</span>
            {lead.vin && (
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => { e.stopPropagation(); onGetLive(lead.vin, lead.id, `${lead.year} ${lead.make} ${lead.model}`); }}
                disabled={isChecking}
                className="h-auto px-1.5 py-0.5 text-[9px] font-semibold"
                data-testid={`button-get-live-${lead.id}`}
              >
                {isChecking ? (
                  <Loader2 className="w-3 h-3 animate-spin mr-0.5" />
                ) : (
                  <Zap className="w-3 h-3 mr-0.5" />
                )}
                {isChecking ? "Checking..." : "Get Live"}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="flex items-center justify-between p-1 rounded bg-background/50">
              <span className="text-[9px] text-muted-foreground font-medium">CVNA</span>
              <div className="flex items-center gap-1">
                <span className={`font-semibold ${cvnaPrice && cvnaPrice > lead.landed_cost ? "text-green-400" : "text-muted-foreground"}`} data-testid={`text-cvna-price-${lead.id}`}>
                  {cvnaPrice ? fmt(cvnaPrice) : "—"}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between p-1 rounded bg-background/50">
              <span className="text-[9px] text-muted-foreground font-medium">KMX</span>
              <div className="flex items-center gap-1">
                <span className={`font-semibold ${kmxPrice && kmxPrice > lead.landed_cost ? "text-green-400" : "text-muted-foreground"}`} data-testid={`text-kmx-price-${lead.id}`}>
                  {kmxPrice ? fmt(kmxPrice) : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded bg-muted/30 border border-border/50 p-2 space-y-1.5" data-testid={`market-intel-${lead.id}`}>
          <div className="flex items-center justify-between">
            <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider">Market Intel</span>
            {lead.make && lead.model && lead.year_int > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => { e.stopPropagation(); onGetMarketIntel(lead); }}
                disabled={isCheckingMarketIntel === lead.id}
                className="h-auto px-1.5 py-0.5 text-[9px] font-semibold"
                data-testid={`button-market-intel-${lead.id}`}
              >
                {isCheckingMarketIntel === lead.id ? (
                  <Loader2 className="w-3 h-3 animate-spin mr-0.5" />
                ) : (
                  <BarChart3 className="w-3 h-3 mr-0.5" />
                )}
                {isCheckingMarketIntel === lead.id ? "Scanning..." : "Scan Market"}
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="flex items-center justify-between p-1 rounded bg-background/50">
              <span className="text-[9px] text-muted-foreground font-medium">Retail Ceiling</span>
              <span className={`font-semibold ${lead.retail_ceiling ? "text-blue-400" : "text-muted-foreground"}`} data-testid={`text-retail-ceiling-${lead.id}`}>
                {lead.retail_ceiling ? fmt(lead.retail_ceiling) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between p-1 rounded bg-background/50">
              <span className="text-[9px] text-muted-foreground font-medium">Liquidity</span>
              <span className={`font-semibold ${
                lead.liquidity_score != null
                  ? lead.liquidity_score >= 7 ? "text-green-400" : lead.liquidity_score >= 4 ? "text-yellow-400" : "text-red-400"
                  : "text-muted-foreground"
              }`} data-testid={`text-liquidity-score-${lead.id}`}>
                {lead.liquidity_score != null ? `${lead.liquidity_score}/10` : "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Truck className="w-3 h-3" />
            <span>{fmt(lead.landed_cost)}</span>
            <span className="text-[9px]">landed</span>
          </div>
          <span className={`text-xs font-bold ${marginColor}`}>
            {lead.flip_margin >= 0 ? "+" : ""}{fmt(lead.flip_margin)}
          </span>
        </div>

        {lead.buy_score !== null && (
          <div className="flex items-center gap-2">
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
      </div>
    </Card>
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

  const searchMutation = useMutation({
    mutationFn: async (params: { location: string; radius: number }) => {
      const res = await apiRequest("POST", "/api/search/initiate", params);
      return res.json() as Promise<SearchResult>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      if (data.success) {
        toast({
          title: "Search Complete",
          description: `Found ${data.raw_items} items across ${data.targets.length} hub(s). ${data.stored} leads stored.`,
        });
      } else {
        toast({ title: "Search Failed", description: data.error, variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Search Error", description: err.message, variant: "destructive" });
    },
  });

  const vinMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/vin-scan", { vin });
      return res.json() as Promise<VinScanResult>;
    },
    onSuccess: (data) => {
      setVinResult(data);
      if (data.success) {
        toast({ title: "VIN Decoded", description: data.title });
      } else {
        toast({ title: "Scan Failed", description: data.error, variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Scan Error", description: err.message, variant: "destructive" });
    },
  });

  const handleSearch = () => {
    if (!searchLocation.trim()) {
      toast({ title: "Enter a location", variant: "destructive" });
      return;
    }
    searchMutation.mutate({ location: searchLocation, radius: searchRadius });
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
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back-home">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <Crosshair className="h-5 w-5 text-primary" />
            <h1 className="text-base sm:text-lg font-bold" data-testid="text-command-center-title">Sentinel</h1>
          </div>
          <div className="flex items-center gap-1">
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
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-4 xl:col-span-3 space-y-4">
            <Tabs defaultValue="hunt" className="w-full">
              <TabsList className="grid w-full grid-cols-2" data-testid="tabs-mode">
                <TabsTrigger value="hunt" data-testid="tab-lead-hunter">
                  <Crosshair className="w-3.5 h-3.5 mr-1" /> Lead Hunter
                </TabsTrigger>
                <TabsTrigger value="vin" data-testid="tab-vin-scout">
                  <ScanLine className="w-3.5 h-3.5 mr-1" /> VIN Scout
                </TabsTrigger>
              </TabsList>

              <TabsContent value="hunt" className="space-y-4 mt-3">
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

                  <Button
                    className="w-full"
                    onClick={handleSearch}
                    disabled={searchMutation.isPending}
                    data-testid="button-initiate-search"
                  >
                    {searchMutation.isPending ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Searching...</>
                    ) : (
                      <><Search className="w-4 h-4 mr-2" /> Search</>
                    )}
                  </Button>

                  {searchMutation.isPending && (
                    <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-center">
                      <Loader2 className="w-5 h-5 mx-auto mb-1 animate-spin text-primary" />
                      <p className="text-xs text-muted-foreground">Running background search...</p>
                      <p className="text-[10px] text-muted-foreground/70 mt-0.5">Scanning auction hubs</p>
                    </div>
                  )}

                  {searchMutation.data?.success && !searchMutation.isPending && (
                    <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20 space-y-1" data-testid="search-result-summary">
                      <p className="text-sm font-medium text-green-400">Search Complete</p>
                      <p className="text-xs text-muted-foreground">
                        {searchMutation.data.targets.length} hub(s) | {searchMutation.data.raw_items} raw | {searchMutation.data.stored} stored
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {searchMutation.data.targets.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px]">{t.replace(/_/g, " ")}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              </TabsContent>

              <TabsContent value="vin" className="space-y-4 mt-3">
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
                          className="font-mono text-xs"
                          data-testid="input-vin-manual"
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

                      <AcquisitionCostPanel
                        purchasePrice={vinResult.landed_cost}
                        isDealerRep={isDealerRep}
                        dealerFee={dealerFee}
                        onToggleDealer={setIsDealerRep}
                        onFeeChange={setDealerFee}
                      />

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
              </TabsContent>
            </Tabs>
          </div>

          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  Live Lead Grid
                </h2>
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary" className="text-[10px]">{leads.length} total</Badge>
                  {greenLeads.length > 0 && (
                    <Badge className="bg-green-500/20 text-green-400 text-[10px]">{greenLeads.length} flips</Badge>
                  )}
                  {analogCount > 0 && (
                    <Badge className="bg-amber-500/20 text-amber-400 text-[10px]">{analogCount} analog</Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {feedData?.generated_at && (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(feedData.generated_at).toLocaleTimeString()}
                  </span>
                )}
                <div className="flex rounded-md border border-border overflow-hidden">
                  <Button
                    size="sm"
                    variant={viewMode === "grid" ? "default" : "ghost"}
                    className="rounded-none"
                    onClick={() => setViewMode("grid")}
                    data-testid="button-view-grid"
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant={viewMode === "map" ? "default" : "ghost"}
                    className="rounded-none"
                    onClick={() => setViewMode("map")}
                    data-testid="button-view-map"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {selectedLead && (
              <>
                <LeadDetailPanel lead={selectedLead} onClose={() => setSelectedLead(null)} />
                <AcquisitionCostPanel
                  purchasePrice={selectedLead.landed_cost}
                  isDealerRep={isDealerRep}
                  dealerFee={dealerFee}
                  onToggleDealer={setIsDealerRep}
                  onFeeChange={setDealerFee}
                />
              </>
            )}

            {viewMode === "map" ? (
              <Card className="overflow-hidden border-border" data-testid="map-container">
                <div className="h-[calc(100vh-220px)] min-h-[400px]">
                  <LeafletMap leads={leads} />
                </div>
                <div className="p-2 border-t border-border flex items-center gap-3 text-[10px] text-muted-foreground" data-testid="map-legend">
                  <span className="flex items-center gap-1" data-testid="legend-dundee">
                    <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" /> Dundee, FL
                  </span>
                  <span className="flex items-center gap-1" data-testid="legend-flips">
                    <span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Instant Flip ({greenLeads.length})
                  </span>
                </div>
              </Card>
            ) : (
              <ScrollArea className="h-[calc(100vh-220px)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 pr-2">
                  {leads.length === 0 && (
                    <Card className="p-8 text-center col-span-full">
                      <Search className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">
                        No leads yet. Run a search or scan a VIN to get started.
                      </p>
                    </Card>
                  )}
                  {leads.map((lead) => (
                    <LeadCard
                      key={lead.id}
                      lead={lead}
                      isSelected={selectedLead?.id === lead.id}
                      onClick={() => setSelectedLead(lead)}
                      isDealerRep={isDealerRep}
                      retailEstimates={retailEstimatesData}
                      onGetLive={(vin, leadId, title) => getLiveMutation.mutate({ vin, leadId, title })}
                      isCheckingVin={checkingVin}
                      onGetMarketIntel={(l) => marketIntelMutation.mutate(l)}
                      isCheckingMarketIntel={checkingMarketIntelId}
                    />
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

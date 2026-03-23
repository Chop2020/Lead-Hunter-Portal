import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Search, Loader2, ArrowLeft, Car, Hash, DollarSign, Wrench, ChevronDown, ChevronUp, Gauge, MapPin, ExternalLink, BarChart3, ShieldAlert, Users, AlertTriangle, FileWarning, Calendar, Tag, Camera, X, ClipboardCheck, Printer, Download, Calculator, Gavel, Bookmark, Truck, ShieldCheck, Rocket, Zap, TrendingUp, Shield, TrendingDown, Activity, Info, Flag, TriangleAlert, Trash2, Share2, FileText, MessageSquare, Send } from "lucide-react";
import { Link, useLocation } from "wouter";
import { RecallCard } from "@/components/recall-display";
import {
  VEHICLE_YEARS,
  VEHICLE_MAKES,
  getModelsForMake,
  getTrimsForModel,
} from "@/lib/vehicle-data";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea, Area, AreaChart, ComposedChart, Scatter, BarChart, Bar, Cell } from "recharts";

const TRANSPORT_BUFFER = 600;
const PSI_FEE = 0;
const LOT_INSURANCE_DAILY_RATE = 15;

const TRANSPORT_DEFAULTS: Record<string, number> = {
  "hibid":        600,
  "hibid_local":  250,
  "cars_and_bids": 800,
  "manheim":      350,
  "adesa":        350,
  "wholesale":    150,
  "private":      0,
  "default":      600,
};

const PSI_BY_SOURCE: Record<string, number> = {
  "manheim":      150,
  "adesa":        150,
  "hibid":        0,
  "cars_and_bids": 0,
  "wholesale":    0,
  "private":      0,
  "default":      0,
};

function calculateAuctionFees(price: number, source: string) {
  let buyerPremium = 0;
  let premiumLabel = "";
  let premiumRate = 0;
  if (source === "hibid") {
    buyerPremium = price * 0.15;
    premiumLabel = "15%";
    premiumRate = 0.15;
  } else if (source === "cars_and_bids") {
    buyerPremium = Math.max(250, Math.min(price * 0.05, 7500));
    premiumLabel = "5% (min $250, max $7,500)";
    premiumRate = 0.05;
  } else if (source === "wholesale") {
    if (price < 5000) buyerPremium = 500;
    else if (price < 15000) buyerPremium = 750;
    else buyerPremium = 950;
    premiumLabel = "Tiered flat fee";
    premiumRate = 0;
  }
  return { buyerPremium, premiumLabel, premiumRate };
}

function r2(n: number) { return Math.round(n * 100) / 100; }

function calculateMaxBid(
  marketValue: number,
  source: string,
  targetProfit: number = 2000,
  transportCost: number = 600,
  reconCost: number = 0,
  psiFee: number = 0,
) {
  const fees = calculateAuctionFees(marketValue, source);
  const premiumRate = fees.premiumRate;
  const totalFixedCosts = transportCost + reconCost + psiFee + targetProfit;
  const maxBid = Math.max(0, (marketValue - totalFixedCosts) / (1 + premiumRate));
  const buyerPremium = maxBid * premiumRate;
  const totalDeductions = buyerPremium + totalFixedCosts;
  return {
    maxBid: r2(maxBid),
    buyerPremium: r2(buyerPremium),
    premiumLabel: fees.premiumLabel,
    premiumRate,
    transportBuffer: transportCost,
    psiFee,
    targetProfit,
    totalDeductions: r2(totalDeductions),
  };
}

function getFeeBreakdown(hammerPrice: number, source: string, transportCost: number = 600, psiFee: number = 0) {
  const { buyerPremium, premiumLabel, premiumRate } = calculateAuctionFees(hammerPrice, source);
  const totalFees = buyerPremium + transportCost + psiFee;
  return {
    hammerPrice,
    buyerPremium: r2(buyerPremium),
    premiumLabel,
    premiumRate,
    transportBuffer: transportCost,
    psiFee,
    totalFees: r2(totalFees),
    totalOutOfPocket: r2(hammerPrice + totalFees),
  };
}

interface NhtsaRecall {
  nhtsaCampaignNumber: string | null;
  component: string | null;
  summary: string | null;
  consequence: string | null;
  remedy: string | null;
  reportDate: string | null;
  manufacturer: string | null;
}

interface NhtsaComplaint {
  component: string | null;
  summary: string | null;
  crash: boolean;
  fire: boolean;
  injuries: number;
  dateOfComplaint: string | null;
  odiNumber: string | null;
}

interface NhtsaSafetyRating {
  overallRating: string | null;
  frontCrash: string | null;
  sideCrash: string | null;
  rollover: string | null;
}

interface NhtsaHistory {
  recalls: NhtsaRecall[];
  recallCount: number;
  complaints: NhtsaComplaint[];
  complaintCount: number;
  crashComplaints: number;
  fireComplaints: number;
  totalInjuries: number;
  safetyRating: NhtsaSafetyRating | null;
}

interface VinDecodeResult {
  success: boolean;
  vin: string;
  year: string | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  bodyStyle: string | null;
  engineType: string | null;
  driveType: string | null;
  transmission: string | null;
  fuelType: string | null;
  cylinders: string | null;
  displacement: string | null;
  doors: string | null;
  gvwr: string | null;
  plantCountry: string | null;
  vehicleType: string | null;
  msrp: string | null;
  estimatedValueLow: number | null;
  estimatedValueHigh: number | null;
  wholesaleValue: number | null;
  retailValue: number | null;
  valuationNote: string | null;
  conditionGrade: number;
  mileageUsed: number | null;
  mileageIsActual: boolean;
  nhtsaHistory?: NhtsaHistory;
}

interface ComparableResult {
  title: string;
  price: string;
  url: string;
  location: string;
}

interface ComparablesResponse {
  success: boolean;
  query: string;
  area: string;
  results: ComparableResult[];
  count: number;
}

interface ConditionItem {
  id: string;
  label: string;
  cost: number;
  category: string;
}

const CONDITION_ITEMS: ConditionItem[] = [
  { id: "tires_4", label: "Needs New Tires (Set of 4)", cost: 700, category: "Tires & Wheels" },
  { id: "tires_2", label: "Needs 2 Tires", cost: 350, category: "Tires & Wheels" },
  { id: "wheel_repair", label: "Wheel / Rim Repair", cost: 150, category: "Tires & Wheels" },
  { id: "alignment", label: "Alignment Needed", cost: 120, category: "Tires & Wheels" },

  { id: "full_paint", label: "Full Repaint Needed", cost: 3500, category: "Paint & Body" },
  { id: "partial_paint", label: "Panel Repaint (1-2 panels)", cost: 450, category: "Paint & Body" },
  { id: "paint_correction", label: "Paint Correction / Buff & Polish", cost: 300, category: "Paint & Body" },
  { id: "dent_repair", label: "Dent Repair (PDR)", cost: 250, category: "Paint & Body" },
  { id: "bumper_repair", label: "Bumper Repair / Replace", cost: 600, category: "Paint & Body" },
  { id: "rust_repair", label: "Rust Repair", cost: 800, category: "Paint & Body" },

  { id: "interior_deep_clean", label: "Interior Deep Clean / Detail", cost: 180, category: "Interior" },
  { id: "upholstery_repair", label: "Upholstery / Seat Repair", cost: 450, category: "Interior" },
  { id: "seat_reupholster", label: "Full Seat Reupholstery", cost: 800, category: "Interior" },
  { id: "carpet_replace", label: "Carpet Replacement", cost: 400, category: "Interior" },
  { id: "dash_repair", label: "Dashboard Repair / Replace", cost: 350, category: "Interior" },
  { id: "headliner_repair", label: "Headliner Repair", cost: 250, category: "Interior" },
  { id: "odor_removal", label: "Smoke / Odor Removal", cost: 200, category: "Interior" },

  { id: "brake_pads_rotors", label: "Brake Pads & Rotors", cost: 450, category: "Mechanical" },
  { id: "battery", label: "Battery Replacement", cost: 200, category: "Mechanical" },
  { id: "ac_service", label: "A/C Service / Recharge", cost: 250, category: "Mechanical" },
  { id: "ac_compressor", label: "A/C Compressor Replacement", cost: 900, category: "Mechanical" },
  { id: "engine_tuneup", label: "Engine Tune-Up", cost: 400, category: "Mechanical" },
  { id: "transmission_service", label: "Transmission Service / Flush", cost: 350, category: "Mechanical" },
  { id: "transmission_replace", label: "Transmission Replacement", cost: 3500, category: "Mechanical" },
  { id: "suspension", label: "Suspension / Struts", cost: 800, category: "Mechanical" },
  { id: "timing_belt", label: "Timing Belt / Chain", cost: 700, category: "Mechanical" },
  { id: "exhaust_repair", label: "Exhaust System Repair", cost: 500, category: "Mechanical" },
  { id: "fluid_leaks", label: "Fluid Leak Repair", cost: 600, category: "Mechanical" },
  { id: "engine_diagnostics", label: "Check Engine / Diagnostics Repair", cost: 500, category: "Mechanical" },
  { id: "alternator", label: "Alternator Replacement", cost: 450, category: "Mechanical" },
  { id: "starter", label: "Starter Replacement", cost: 400, category: "Mechanical" },
  { id: "water_pump", label: "Water Pump Replacement", cost: 500, category: "Mechanical" },

  { id: "windshield", label: "Windshield Replacement", cost: 350, category: "Glass & Lights" },
  { id: "headlight", label: "Headlight Assembly Replace", cost: 200, category: "Glass & Lights" },
  { id: "taillight", label: "Taillight Assembly Replace", cost: 150, category: "Glass & Lights" },
  { id: "window_regulator", label: "Window Regulator / Motor", cost: 300, category: "Glass & Lights" },
  { id: "mirror_replace", label: "Side Mirror Replacement", cost: 200, category: "Glass & Lights" },

  { id: "radio_infotainment", label: "Radio / Infotainment Repair", cost: 400, category: "Electronics" },
  { id: "sensors", label: "Sensor Replacement (O2, MAF, etc.)", cost: 250, category: "Electronics" },
  { id: "key_fob", label: "Key Fob Replacement & Programming", cost: 300, category: "Electronics" },
  { id: "backup_camera", label: "Backup Camera Repair", cost: 200, category: "Electronics" },
];

const CATEGORIES = Array.from(new Set(CONDITION_ITEMS.map(i => i.category)));

const CRAIGSLIST_AREAS = [
  { value: "newyork", label: "New York" },
  { value: "losangeles", label: "Los Angeles" },
  { value: "chicago", label: "Chicago" },
  { value: "houston", label: "Houston" },
  { value: "dallas", label: "Dallas" },
  { value: "phoenix", label: "Phoenix" },
  { value: "philadelphia", label: "Philadelphia" },
  { value: "sanantonio", label: "San Antonio" },
  { value: "sandiego", label: "San Diego" },
  { value: "austin", label: "Austin" },
  { value: "miami", label: "Miami" },
  { value: "atlanta", label: "Atlanta" },
  { value: "seattle", label: "Seattle" },
  { value: "denver", label: "Denver" },
  { value: "detroit", label: "Detroit" },
  { value: "sfbay", label: "San Francisco Bay Area" },
  { value: "boston", label: "Boston" },
  { value: "nashville", label: "Nashville" },
  { value: "portland", label: "Portland" },
  { value: "lasvegas", label: "Las Vegas" },
  { value: "charlotte", label: "Charlotte" },
  { value: "tampa", label: "Tampa" },
  { value: "orlando", label: "Orlando" },
  { value: "minneapolis", label: "Minneapolis" },
  { value: "raleigh", label: "Raleigh" },
  { value: "stlouis", label: "St. Louis" },
  { value: "sacramento", label: "Sacramento" },
  { value: "kansascity", label: "Kansas City" },
  { value: "indianapolis", label: "Indianapolis" },
  { value: "cleveland", label: "Cleveland" },
];

function getVehicleMultiplier(vehicleType: string | null, bodyStyle: string | null): number {
  const vt = (vehicleType || "").toUpperCase();
  const bs = (bodyStyle || "").toUpperCase();
  if (vt.includes("TRUCK") || bs.includes("PICKUP")) return 1.2;
  if (vt.includes("MULTIPURPOSE") || bs.includes("SUV") || bs.includes("SPORT UTILITY")) return 1.15;
  if (bs.includes("VAN") || bs.includes("MINIVAN")) return 1.1;
  if (bs.includes("CONVERTIBLE") || bs.includes("COUPE")) return 1.05;
  return 1.0;
}

function extractVin(text: string): string | null {
  const cleaned = text.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
  if (cleaned.length === 17) return cleaned;
  for (let i = 0; i <= cleaned.length - 17; i++) {
    const sub = cleaned.substring(i, i + 17);
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(sub)) return sub;
  }
  return null;
}

function VinScanner({ onScan, onClose }: { onScan: (vin: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasScannedRef = useRef(false);
  const busyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState("Starting camera...");
  const [lastDetected, setLastDetected] = useState("");
  const [method, setMethod] = useState("");
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const cleanup = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  }, []);

  const [ocrLoading, setOcrLoading] = useState(false);

  const handleSnap = useCallback(async () => {
    if (ocrLoading) return;
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0);

      setOcrLoading(true);
      setScanStatus("Reading VIN with AI...");

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);

      const response = await fetch("/api/vin-ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: dataUrl }),
      });
      const result = await response.json();

      if (result.vin) {
        hasScannedRef.current = true;
        cleanup();
        onScanRef.current(result.vin);
      } else {
        setScanStatus(result.error || "Could not read VIN. Try a different angle or get closer.");
        setLastDetected(result.raw ? `AI saw: "${result.raw}"` : "");
      }
    } catch (err: any) {
      setScanStatus("AI read failed. Check connection and try again.");
    } finally {
      setOcrLoading(false);
    }
  }, [cleanup, ocrLoading]);

  useEffect(() => {
    let mounted = true;
    let scanCount = 0;

    const startScanning = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (!mounted) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();
        if (mounted) setScanStatus("Scanning...");

        const hasBD = typeof (window as any).BarcodeDetector !== "undefined";
        if (hasBD) {
          if (mounted) setMethod("Native");
          try {
            const supportedFormats = await (window as any).BarcodeDetector.getSupportedFormats();
            const safeFormats = supportedFormats.filter((f: string) =>
              ["code_39", "code_128", "code_93", "codabar", "itf", "qr_code", "data_matrix", "pdf417", "ean_13", "ean_8", "upc_a", "upc_e"].includes(f)
            );
            if (safeFormats.length === 0) throw new Error("No supported barcode formats");
            const detector = new (window as any).BarcodeDetector({ formats: safeFormats });

            intervalRef.current = setInterval(async () => {
              if (hasScannedRef.current || !mounted || !video || video.readyState < 2 || busyRef.current) return;
              busyRef.current = true;
              scanCount++;

              try {
                const barcodes = await detector.detect(video);

                if (barcodes.length > 0 && mounted) {
                  for (const bc of barcodes) {
                    const vin = extractVin(bc.rawValue);
                    if (vin && !hasScannedRef.current) {
                      hasScannedRef.current = true;
                      cleanup();
                      onScanRef.current(vin);
                      return;
                    }
                    if (mounted) setLastDetected(`${bc.format}: ${bc.rawValue}`);
                  }
                }

                if (mounted && !hasScannedRef.current) {
                  setScanStatus(barcodes.length > 0
                    ? `Detected barcode (not VIN) - frame ${scanCount}`
                    : `Scanning... frame ${scanCount}`);
                }
              } catch {} finally {
                busyRef.current = false;
              }
            }, 150);
            return;
          } catch {}
        }

        if (mounted) {
          setMethod("Fallback");
          setScanStatus("Live scan unavailable. Tap SNAP in the top-right to read VIN.");
        }
      } catch (err: any) {
        if (!mounted) return;
        const msg = err?.message || err?.name || "";
        if (msg.includes("NotAllowedError") || msg.includes("Permission")) {
          setError("Camera access denied. Please allow camera permissions in your browser settings and try again.");
        } else if (msg.includes("NotFoundError") || msg.includes("Requested device not found")) {
          setError("No camera found on this device.");
        } else {
          setError(msg || "Unable to access camera. Please check permissions.");
        }
      }
    };

    startScanning();
    return () => { mounted = false; cleanup(); };
  }, [cleanup]);

  return (
    <div className="fixed inset-0 z-50 bg-black" data-testid="vin-scanner-modal">
      <div id="vin-scanner-hidden" className="hidden" />
      <canvas ref={canvasRef} className="hidden" />

      {error ? (
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="text-sm text-destructive text-center py-8 bg-background rounded-md p-6 max-w-sm" data-testid="text-scanner-error">
            <p>{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => { setError(null); hasScannedRef.current = false; }} data-testid="button-retry-scanner">
              Try Again
            </Button>
          </div>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            className="absolute inset-0 w-full h-full object-cover"
            playsInline
            muted
            autoPlay
            data-testid="video-scanner"
          />

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative" style={{ width: "80%", maxWidth: "500px" }}>
              <div className="border-2 border-green-400/80 rounded-lg bg-green-400/5" style={{ aspectRatio: "5/1", width: "100%" }}>
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full h-0.5 bg-red-500 animate-pulse" />
                </div>
              </div>
              <div className="absolute -top-1.5 -left-1.5 w-5 h-5 border-t-3 border-l-3 border-green-400 rounded-tl" />
              <div className="absolute -top-1.5 -right-1.5 w-5 h-5 border-t-3 border-r-3 border-green-400 rounded-tr" />
              <div className="absolute -bottom-1.5 -left-1.5 w-5 h-5 border-b-3 border-l-3 border-green-400 rounded-bl" />
              <div className="absolute -bottom-1.5 -right-1.5 w-5 h-5 border-b-3 border-r-3 border-green-400 rounded-br" />
            </div>
          </div>
        </>
      )}

      <button
        onClick={() => { cleanup(); onClose(); }}
        className="absolute z-20 w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white border border-white/20 active:bg-black/80"
        style={{ top: "max(1rem, env(safe-area-inset-top, 0px))", left: "max(1rem, env(safe-area-inset-left, 0px))" }}
        data-testid="button-close-scanner"
      >
        <X className="w-6 h-6" />
      </button>

      {!error && (
        <button
          onClick={handleSnap}
          disabled={ocrLoading}
          className="absolute z-20 w-20 h-20 rounded-full flex flex-col items-center justify-center gap-1 border-[3px] active:scale-95 transition-transform disabled:opacity-70"
          style={{
            top: "max(1rem, env(safe-area-inset-top, 0px))",
            right: "max(1rem, env(safe-area-inset-right, 0px))",
            background: ocrLoading
              ? "rgba(0,0,0,0.7)"
              : "linear-gradient(135deg, rgba(34,211,238,0.9), rgba(59,130,246,0.9))",
            borderColor: ocrLoading ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.8)",
            boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
          }}
          data-testid="button-snap-photo"
        >
          {ocrLoading ? (
            <Loader2 className="w-8 h-8 text-white animate-spin" />
          ) : (
            <>
              <Camera className="w-7 h-7 text-white" />
              <span className="text-[9px] font-bold text-white uppercase tracking-wide">SNAP</span>
            </>
          )}
        </button>
      )}

      <div className="absolute bottom-0 left-0 right-0 z-10 px-4 bg-gradient-to-t from-black/80 to-transparent" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}>
        <div className="text-center space-y-1 py-2">
          <p className="text-sm text-white font-medium" data-testid="text-scan-status">{scanStatus}</p>
          {lastDetected && <p className="text-[10px] text-amber-400/80 truncate" data-testid="text-last-detected">{lastDetected}</p>}
          <p className="text-[10px] text-white/50">Point at VIN plate or sticker, then tap SNAP in the top-right</p>
        </div>
      </div>
    </div>
  );
}

function AuctionCompsSection({ make, model, year }: { make: string; model: string; year?: number | string }) {
  const yearNum = year ? parseInt(String(year)) : undefined;
  const yearMin = yearNum ? yearNum - 3 : undefined;
  const yearMax = yearNum ? yearNum + 3 : undefined;
  const queryParams = new URLSearchParams({ make, model });
  if (yearMin) queryParams.set("yearMin", String(yearMin));
  if (yearMax) queryParams.set("yearMax", String(yearMax));

  const { data: comps = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/auction-comps", make, model, yearMin, yearMax],
    queryFn: async () => {
      const res = await fetch(`/api/auction-comps?${queryParams.toString()}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!make && !!model,
  });

  if (isLoading) {
    return (
      <Card className="p-4">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading auction comparables...</span>
        </div>
      </Card>
    );
  }

  if (comps.length === 0) return null;

  const avgPrice = Math.round(comps.reduce((sum: number, c: any) => sum + (c.soldPrice || 0), 0) / comps.length);

  return (
    <Card className="overflow-visible" data-testid="section-auction-comps">
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-1 border-b">
          <Gavel className="w-4 h-4 text-amber-500" />
          <div>
            <h3 className="text-sm font-semibold">Market Listings (Retail Asking Prices)</h3>
            <p className="text-[10px] text-muted-foreground">Retail asking prices from active listings — not auction transaction prices</p>
          </div>
          <span className="text-xs text-muted-foreground ml-auto">{comps.length} results</span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-xs text-muted-foreground">Avg Sold Price</p>
            <p className="text-lg font-bold text-green-400" data-testid="text-avg-auction-price">${avgPrice.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Low</p>
            <p className="text-sm font-semibold">${Math.min(...comps.map((c: any) => c.soldPrice || 0)).toLocaleString()}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">High</p>
            <p className="text-sm font-semibold">${Math.max(...comps.map((c: any) => c.soldPrice || 0)).toLocaleString()}</p>
          </div>
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {comps.slice(0, 10).map((comp: any, i: number) => (
            <div key={comp.id || i} className="flex items-center justify-between p-2 rounded bg-muted/30 text-sm" data-testid={`card-auction-comp-${i}`}>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{comp.title}</p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {comp.auctionHouse && <span>{comp.auctionHouse}</span>}
                  {comp.auctionDate && <span>{comp.auctionDate}</span>}
                  {comp.location && <span>{comp.location}</span>}
                </div>
              </div>
              <div className="text-right ml-2">
                <p className="font-bold text-green-400">${(comp.soldPrice || 0).toLocaleString()}</p>
                {comp.bidCount && <p className="text-xs text-muted-foreground">{comp.bidCount} bids</p>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function SimilarAppraisalsSection({ make, model, year }: { make: string; model: string; year: number }) {
  const { data } = useQuery({
    queryKey: ["/api/saved-appraisals/similar", make, model],
    queryFn: () => fetch(`/api/saved-appraisals?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&limit=5`).then(r => r.json()),
    enabled: !!make && !!model,
  });
  const appraisals = (data || []).filter((a: any) => Math.abs((parseInt(a.year) || 0) - year) <= 2);
  if (!appraisals.length) return null;
  return (
    <Card className="p-4 space-y-3" data-testid="section-similar-appraisals">
      <div className="flex items-center gap-2">
        <Bookmark className="w-4 h-4 text-primary" />
        <span className="text-sm font-medium">Similar Saved Appraisals</span>
        <span className="text-xs text-muted-foreground">(±2 years, same model)</span>
      </div>
      <div className="space-y-2">
        {appraisals.map((a: any) => (
          <div key={a.id} data-testid={`similar-appraisal-${a.id}`} className="flex items-center justify-between text-xs p-2 rounded border border-border hover:bg-muted/20">
            <div>
              <span className="font-medium">{a.year} {a.make} {a.model}{a.trim ? ` ${a.trim}` : ""}</span>
              <span className="text-muted-foreground ml-2">{a.mileage?.toLocaleString()} mi</span>
            </div>
            <div className="flex items-center gap-3 text-right">
              <div>
                <div className="text-muted-foreground">Wholesale</div>
                <div className="font-mono font-bold text-amber-400">${(a.adjustedWholesale || a.wholesaleValue || 0).toLocaleString()}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Max Bid</div>
                <div className="font-mono font-bold text-primary">${(a.maxBid || 0).toLocaleString()}</div>
              </div>
              {a.dealVerdict && (
                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${a.dealVerdict === "BUY" ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" : a.dealVerdict === "PASS" ? "text-red-400 border-red-500/30 bg-red-500/10" : "text-amber-400 border-amber-500/30 bg-amber-500/10"}`}>
                  {a.dealVerdict}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function AppraisalTool() {
  const { toast } = useToast();

  const saved = useRef<any>(null);
  if (!saved.current) {
    try {
      const raw = sessionStorage.getItem("appraisal_state");
      if (raw) saved.current = JSON.parse(raw);
    } catch { saved.current = null; }
  }
  const s = saved.current;

  const [searchTab, setSearchTab] = useState(s?.searchTab ?? "vin");
  const [vinInput, setVinInput] = useState(s?.vinInput ?? "");
  const [mmyYear, setMmyYear] = useState(s?.mmyYear ?? "");
  const [mmyMake, setMmyMake] = useState(s?.mmyMake ?? "");
  const [mmyModel, setMmyModel] = useState(s?.mmyModel ?? "");
  const [mmyTrim, setMmyTrim] = useState(s?.mmyTrim ?? "");
  const [mileageInput, setMileageInput] = useState(s?.mileageInput ?? "");
  const [conditionGrade, setConditionGrade] = useState(s?.conditionGrade ?? "3.0");
  const [decoded, setDecoded] = useState<VinDecodeResult | null>(s?.decoded ?? null);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set(s?.checkedItems ?? []));
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(CATEGORIES));
  const [compArea, setCompArea] = useState(s?.compArea ?? "newyork");
  const [comparables, setComparables] = useState<ComparableResult[]>(s?.comparables ?? []);
  const [numOwners, setNumOwners] = useState(s?.numOwners ?? "1");
  const [numAccidents, setNumAccidents] = useState(s?.numAccidents ?? "0");
  const [titleStatus, setTitleStatus] = useState(s?.titleStatus ?? "clean");
  const [hasFrameDamage, setHasFrameDamage] = useState(s?.hasFrameDamage ?? false);
  const [hasAirbagDeploy, setHasAirbagDeploy] = useState(s?.hasAirbagDeploy ?? false);
  const [hasFloodDamage, setHasFloodDamage] = useState(s?.hasFloodDamage ?? false);
  const [showScanner, setShowScanner] = useState(false);
  const [leadAskingPrice, setLeadAskingPrice] = useState<number | null>(s?.leadAskingPrice ?? null);
  const [leadListingUrl, setLeadListingUrl] = useState<string | null>(s?.leadListingUrl ?? null);
  const [leadTitle, setLeadTitle] = useState<string | null>(s?.leadTitle ?? null);
  const [leadPhotos, setLeadPhotos] = useState<string[]>(() => {
    try { return JSON.parse(sessionStorage.getItem("lead_listing_photos") || "[]"); } catch { return []; }
  });
  const [prefillApplied, setPrefillApplied] = useState(s?.prefillApplied ?? false);
  const [auctionSource, setAuctionSource] = useState(s?.auctionSource ?? "hibid");
  const [bidTargetProfit, setBidTargetProfit] = useState(s?.bidTargetProfit ?? "2000");
  const [hammerPriceInput, setHammerPriceInput] = useState(s?.hammerPriceInput ?? "");
  const [transportCostInput, setTransportCostInput] = useState<string>(s?.transportCostInput ?? "600");
  const [holdingDaysOverride, setHoldingDaysOverride] = useState<number | null>(null);
  const [spreadBidPrice, setSpreadBidPrice] = useState(s?.spreadBidPrice ?? "");
  const [spreadTransport, setSpreadTransport] = useState(s?.spreadTransport ?? "150");
  const [spreadDealerFee, setSpreadDealerFee] = useState(s?.spreadDealerFee ?? "300");
  const [isDealerRep, setIsDealerRep] = useState(s?.isDealerRep ?? false);
  const [spreadAdjMmr, setSpreadAdjMmr] = useState(s?.spreadAdjMmr ?? "");
  const [spreadMmrGrade, setSpreadMmrGrade] = useState(s?.spreadMmrGrade ?? "3.0");
  const [spreadVisionNotes, setSpreadVisionNotes] = useState(s?.spreadVisionNotes ?? "");
  const [reconBuffer, setReconBuffer] = useState(s?.reconBuffer ?? "");
  const [reliabilityData, setReliabilityData] = useState<{ categories: Array<{ category: string; issues: Array<{ title: string; description: string; estimatedCost: number; matchedKeyword: string | null }> }>; recalls: Array<{ campaignNumber: string; component: string; summary: string; consequence: string; remedy: string }>; issueSource: string; status?: string } | null>(s?.reliabilityData ?? null);
  const [reliabilityLoading, setReliabilityLoading] = useState(false);
  const [recallApiData, setRecallApiData] = useState<any>(null);
  const [recallApiLoading, setRecallApiLoading] = useState(false);
  const [checkedIssues, setCheckedIssues] = useState<Record<string, boolean>>(s?.checkedIssues ?? {});
  const [expandedRecalls, setExpandedRecalls] = useState<Record<number, boolean>>({});
  const [retailCeiling, setRetailCeiling] = useState<number | null>(s?.retailCeiling ?? null);
  const [marketIntelListings, setMarketIntelListings] = useState<number | null>(s?.marketIntelListings ?? null);
  const [showMmrOverlay, setShowMmrOverlay] = useState(false);
  const [regionalSaturation, setRegionalSaturation] = useState<{ cities: Array<{ city: string; count: number }>; warnings: string[]; maxCount: number; avgCount: number } | null>(s?.regionalSaturation ?? null);
  const [saturationLoading, setSaturationLoading] = useState(false);
  const [depIsOneOwner, setDepIsOneOwner] = useState(s?.depIsOneOwner ?? false);
  const [depHasAccident, setDepHasAccident] = useState(s?.depHasAccident ?? false);
  const [msrpOverride, setMsrpOverride] = useState(s?.msrpOverride ?? "");
  const [msrpSource, setMsrpSource] = useState<string>(s?.msrpSource ?? "");
  const [msrpLoading, setMsrpLoading] = useState(false);
  const [showVinWarning, setShowVinWarning] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [shareMode, setShareMode] = useState<"menu" | "sms">("menu");
  const [sharePhoneNumber, setSharePhoneNumber] = useState("");
  const [shareSending, setShareSending] = useState(false);
  const [, navigate] = useLocation();

  useEffect(() => {
    try {
      sessionStorage.setItem("appraisal_state", JSON.stringify({
        searchTab, vinInput, mmyYear, mmyMake, mmyModel, mmyTrim, mileageInput, conditionGrade,
        decoded, checkedItems: Array.from(checkedItems), compArea, comparables,
        numOwners, numAccidents, titleStatus, hasFrameDamage, hasAirbagDeploy, hasFloodDamage,
        leadAskingPrice, leadListingUrl, leadTitle, prefillApplied,
        auctionSource, bidTargetProfit, hammerPriceInput,
        spreadBidPrice, spreadTransport, spreadDealerFee, isDealerRep,
        spreadAdjMmr, spreadMmrGrade, spreadVisionNotes, reconBuffer,
        reliabilityData, checkedIssues, retailCeiling, marketIntelListings, msrpOverride, msrpSource,
        depIsOneOwner, depHasAccident, regionalSaturation,
      }));
    } catch {}
  }, [searchTab, vinInput, mmyYear, mmyMake, mmyModel, mmyTrim, mileageInput, conditionGrade,
    decoded, checkedItems, compArea, comparables,
    numOwners, numAccidents, titleStatus, hasFrameDamage, hasAirbagDeploy, hasFloodDamage,
    leadAskingPrice, leadListingUrl, leadTitle, prefillApplied,
    auctionSource, bidTargetProfit, hammerPriceInput,
    spreadBidPrice, spreadTransport, spreadDealerFee, isDealerRep,
    spreadAdjMmr, spreadMmrGrade, spreadVisionNotes, reconBuffer,
    reliabilityData, checkedIssues, retailCeiling, marketIntelListings, msrpOverride, msrpSource,
    depIsOneOwner, depHasAccident, regionalSaturation]);

  useEffect(() => {
    const defaultTransport = TRANSPORT_DEFAULTS[auctionSource] ?? TRANSPORT_DEFAULTS["default"];
    setTransportCostInput(String(defaultTransport));
  }, [auctionSource]);

  useEffect(() => {
    setMmyModel("");
    setMmyTrim("");
  }, [mmyMake]);

  useEffect(() => {
    setMmyTrim("");
  }, [mmyModel]);

  const handleClearAppraisal = useCallback(() => {
    sessionStorage.removeItem("appraisal_state");
    setSearchTab("vin");
    setVinInput("");
    setMmyYear("");
    setMmyMake("");
    setMmyModel("");
    setMmyTrim("");
    setMileageInput("");
    setConditionGrade("3.0");
    setDecoded(null);
    setCheckedItems(new Set());
    setComparables([]);
    setCompArea("newyork");
    setNumOwners("1");
    setNumAccidents("0");
    setTitleStatus("clean");
    setHasFrameDamage(false);
    setHasAirbagDeploy(false);
    setHasFloodDamage(false);
    setLeadAskingPrice(null);
    setLeadListingUrl(null);
    setLeadTitle(null);
    setPrefillApplied(false);
    setAuctionSource("hibid");
    setBidTargetProfit("2000");
    setHammerPriceInput("");
    setSpreadBidPrice("");
    setSpreadTransport("150");
    setSpreadDealerFee("300");
    setIsDealerRep(false);
    setSpreadAdjMmr("");
    setSpreadMmrGrade("3.0");
    setSpreadVisionNotes("");
    setReconBuffer("");
    setReliabilityData(null);
    setCheckedIssues({});
    setExpandedRecalls({});
    setRetailCeiling(null);
    setMarketIntelListings(null);
    setRegionalSaturation(null);
    setShowMmrOverlay(false);
    setDepIsOneOwner(false);
    setDepHasAccident(false);
    setExpandedCategories(new Set(CATEGORIES));
    setMsrpOverride("");
    setMsrpSource("");
    setShowScanner(false);
    setShowVinWarning(false);
    toast({ title: "Cleared", description: "Appraisal data has been reset." });
  }, [toast]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const year = params.get("year");
    const make = params.get("make");
    const model = params.get("model");
    const trim = params.get("trim");
    const mileage = params.get("mileage");
    const askingPrice = params.get("askingPrice");
    const listingUrl = params.get("listingUrl");
    const title = params.get("title");
    const vin = params.get("vin");

    if (vin) {
      setSearchTab("vin");
      setVinInput(vin);
      if (mileage) setMileageInput(mileage);
      if (askingPrice) setLeadAskingPrice(parseInt(askingPrice));
      if (listingUrl) setLeadListingUrl(listingUrl);
      if (title) setLeadTitle(title);
      setPrefillApplied(true);
    } else if (year || make || model) {
      setSearchTab("mmy");
      if (year) setMmyYear(year);
      if (make) setMmyMake(make);
      if (model) setMmyModel(model);
      if (trim) setMmyTrim(trim);
      if (mileage) setMileageInput(mileage);
      if (askingPrice) setLeadAskingPrice(parseInt(askingPrice));
      if (listingUrl) setLeadListingUrl(listingUrl);
      if (title) setLeadTitle(title);
      setPrefillApplied(true);
    }

    if (year || make || model || vin) {
      window.history.replaceState({}, "", "/appraisal");
    }
  }, []);

  const handleScanResult = useCallback((scannedVin: string) => {
    setVinInput(scannedVin);
    setShowScanner(false);
    toast({ title: "VIN Scanned", description: `Captured: ${scannedVin}` });
  }, [toast]);

  const decodeMutation = useMutation({
    mutationFn: async ({ vin, mileage, conditionGrade: cg, vehicleHistory }: { vin: string; mileage?: number; conditionGrade: number; vehicleHistory?: any }) => {
      const body: any = { vin, conditionGrade: cg };
      if (mileage) body.mileage = mileage;
      if (vehicleHistory) body.vehicleHistory = vehicleHistory;
      const res = await apiRequest("POST", "/api/vin/decode", body);
      return res.json() as Promise<VinDecodeResult>;
    },
    onSuccess: (data) => {
      setDecoded(data);
      setCheckedItems(new Set());
      setComparables([]);
      toast({
        title: "VIN Decoded",
        description: `${data.year || ""} ${data.make || ""} ${data.model || ""}`.trim() || "Vehicle information retrieved.",
      });
    },
    onError: (error: Error) => {
      setDecoded(null);
      let msg = "Invalid VIN - Please check and try again";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {
      }
      toast({ title: "Decode Failed", description: msg, variant: "destructive" });
    },
  });

  const mmyMutation = useMutation({
    mutationFn: async (params: { year: string; make: string; model: string; trim?: string; mileage?: number; conditionGrade: number; vehicleHistory?: any }) => {
      const res = await apiRequest("POST", "/api/vehicle/lookup", params);
      return res.json() as Promise<VinDecodeResult>;
    },
    onSuccess: (data) => {
      setDecoded(data);
      setCheckedItems(new Set());
      setComparables([]);
      toast({
        title: "Vehicle Found",
        description: `${data.year || ""} ${data.make || ""} ${data.model || ""}`.trim() || "Vehicle information retrieved.",
      });
    },
    onError: (error: Error) => {
      setDecoded(null);
      let msg = "Lookup failed - Please check your inputs and try again";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {
      }
      toast({ title: "Lookup Failed", description: msg, variant: "destructive" });
    },
  });

  const compMutation = useMutation({
    mutationFn: async (params: { make: string; model: string; year?: string; area: string }) => {
      const res = await apiRequest("POST", "/api/comparables/search", params);
      return res.json() as Promise<ComparablesResponse>;
    },
    onSuccess: (data) => {
      setComparables(data.results);
      toast({
        title: "Comparables Found",
        description: `Found ${data.count} similar listings in ${data.area}`,
      });
    },
    onError: (error: Error) => {
      let msg = "Search failed";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {
      }
      toast({ title: "Search Failed", description: msg, variant: "destructive" });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/saved-appraisals", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-appraisals"] });
      toast({ title: "Appraisal Saved", description: "You can revisit it from the Saved Appraisals page." });
    },
    onError: () => {
      toast({ title: "Save Failed", description: "Could not save appraisal.", variant: "destructive" });
    },
  });

  const retailQuery = useQuery<any>({
    queryKey: ["/api/retail-estimates", vinInput],
    queryFn: async () => {
      if (!vinInput || vinInput.length < 11) return null;
      const res = await fetch(`/api/retail-estimates/${vinInput.toUpperCase()}`);
      if (!res.ok) return null;
      const data = await res.json();
      return data;
    },
    enabled: !!vinInput && vinInput.length >= 11,
    staleTime: 60000,
  });

  const retailData = retailQuery.data;
  const carvanaOffer = retailData?.find?.((r: any) => r.source === "carvana")?.retailPrice ?? null;
  const carmaxOffer = retailData?.find?.((r: any) => r.source === "carmax")?.retailPrice ?? null;
  const bestRetailOffer = Math.max(carvanaOffer || 0, carmaxOffer || 0) || null;

  const fetchRetailMutation = useMutation({
    mutationFn: async () => {
      if (!vinInput || vinInput.length < 11) throw new Error("VIN required");
      const res = await apiRequest("POST", "/api/retail-estimates/check", {
        vin: vinInput.toUpperCase(),
        title: decoded ? `${decoded.year} ${decoded.make} ${decoded.model}` : null,
        mileage: decoded?.mileageUsed || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/retail-estimates", vinInput] });
      toast({ title: "Retail Lookup Complete", description: "CVNA/KMX offers updated." });
    },
    onError: () => {
      toast({ title: "Retail Lookup Failed", description: "Could not fetch retail offers.", variant: "destructive" });
    },
  });

  const marketIntelMutation = useMutation({
    mutationFn: async () => {
      if (!decoded?.make || !decoded?.model || !decoded?.year) throw new Error("Vehicle info required");
      const res = await apiRequest("POST", "/api/market-intel", {
        make: decoded.make,
        model: decoded.model,
        year: parseInt(decoded.year),
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      if (data.retail_ceiling) {
        setRetailCeiling(data.retail_ceiling);
        setMarketIntelListings(data.listings_found ?? data.listings_analyzed ?? 0);
        toast({ title: "Cars.com Data", description: `Retail ceiling: $${data.retail_ceiling.toLocaleString()} (${data.listings_analyzed || 0} listings)` });
      } else {
        setMarketIntelListings(data.listings_found ?? 0);
        toast({ title: "No Cars.com Data", description: "No matching listings found.", variant: "destructive" });
      }
    },
    onError: () => {
      toast({ title: "Market Intel Failed", description: "Could not fetch Cars.com data.", variant: "destructive" });
    },
  });

  const reliabilityReconTotal = useMemo(() => {
    if (!reliabilityData?.categories) return 0;
    let total = 0;
    for (const cat of reliabilityData.categories) {
      for (const issue of cat.issues) {
        const key = `${cat.category}::${issue.title}`;
        if (checkedIssues[key]) total += issue.estimatedCost;
      }
    }
    return total;
  }, [reliabilityData, checkedIssues]);

  const spreadCalcs = useMemo(() => {
    const bid = parseFloat(spreadBidPrice.replace(/,/g, "")) || 0;
    const transport = parseFloat(spreadTransport.replace(/,/g, "")) || 0;
    const baseRecon = parseFloat(reconBuffer.replace(/,/g, "")) || 0;
    const recon = baseRecon + reliabilityReconTotal;
    const adjMmr = parseFloat(spreadAdjMmr.replace(/,/g, "")) || 0;
    const crFactor = parseFloat(spreadMmrGrade) || 3.0;

    let taxTitleFees = 0;
    let dealerFee = 0;
    if (isDealerRep) {
      dealerFee = parseFloat(spreadDealerFee.replace(/,/g, "")) || 300;
      taxTitleFees = 0;
    } else if (bid > 0) {
      const taxableBase = Math.min(bid, 5000);
      const stateTax = bid * 0.06;
      const surtax = taxableBase * 0.01;
      const titleFee = 75.75;
      taxTitleFees = stateTax + surtax + titleFee;
      dealerFee = 0;
    }

    const landedCost = bid + transport + dealerFee + taxTitleFees;
    const bestExit = bestRetailOffer || 0;
    const netProfit = bestExit > 0 && landedCost > 0 ? bestExit - landedCost - recon : null;
    const marketBuffer = adjMmr > 0 && landedCost > 0 ? adjMmr - landedCost : null;

    // Recall deduction applied to max bid
    const rcOpenCount     = recallApiData?.openCount     || 0;
    const rcCriticalCount = recallApiData?.criticalCount || 0;
    let rcDeductPct = 0;
    if (rcCriticalCount >= 1) rcDeductPct += rcCriticalCount * 8;
    const rcNonCrit = rcOpenCount - rcCriticalCount;
    if (rcNonCrit > 0) rcDeductPct += rcNonCrit * 3;
    rcDeductPct = Math.min(25, rcDeductPct);
    const rcDeductAmt = adjMmr > 0 ? Math.round((adjMmr * rcDeductPct) / 100 / 25) * 25 : 0;

    const auctionTransport = parseInt(transportCostInput || "600");
    const psi = PSI_BY_SOURCE[auctionSource] ?? 0;
    const maxBid = adjMmr > 0 ? adjMmr - auctionTransport - psi - recon - rcDeductAmt : (bestExit > 0 ? bestExit - 2000 - recon - transport : 0);

    return { bid, transport, dealerFee, taxTitleFees, landedCost, bestExit, netProfit, adjMmr, marketBuffer, maxBid, recon, crFactor };
  }, [spreadBidPrice, spreadTransport, spreadDealerFee, bestRetailOffer, spreadAdjMmr, isDealerRep, reconBuffer, spreadMmrGrade, reliabilityReconTotal, recallApiData, transportCostInput, auctionSource]);

  const parsedMsrp = useMemo(() => {
    if (msrpOverride) return parseFloat(msrpOverride.replace(/[^0-9.]/g, "")) || 0;
    if (decoded?.msrp) return parseFloat(decoded.msrp.replace(/[^0-9.]/g, "")) || 0;
    return 0;
  }, [msrpOverride, decoded?.msrp]);

  useEffect(() => {
    if (!decoded) return;
    if (decoded.msrp) {
      const val = parseFloat(decoded.msrp.replace(/[^0-9.]/g, ""));
      if (val > 0) {
        setMsrpOverride(Math.round(val).toString());
        setMsrpSource("VIN Decode (NHTSA)");
        return;
      }
    }
    if (decoded.year && decoded.make && decoded.model) {
      const controller = new AbortController();
      setMsrpLoading(true);
      setMsrpSource("");
      fetch("/api/msrp-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: parseInt(decoded.year),
          make: decoded.make,
          model: decoded.model,
          trim: decoded.trim || undefined,
        }),
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.msrp && data.msrp > 0) {
            setMsrpOverride(Math.round(data.msrp).toString());
            setMsrpSource(data.source || "Auto Lookup");
          }
        })
        .catch(() => {})
        .finally(() => setMsrpLoading(false));
      return () => controller.abort();
    }
  }, [decoded?.year, decoded?.make, decoded?.model, decoded?.msrp]);

  useEffect(() => {
    if (!decoded?.year || !decoded?.make || !decoded?.model) return;
    const controller = new AbortController();
    setReliabilityLoading(true);
    setReliabilityData(null);
    setCheckedIssues({});
    fetch("/api/reliability-scout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        year: parseInt(decoded.year),
        make: decoded.make,
        model: decoded.model,
        vin: decoded.vin || undefined,
      }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => setReliabilityData(data))
      .catch(() => {})
      .finally(() => setReliabilityLoading(false));
    return () => controller.abort();
  }, [decoded?.year, decoded?.make, decoded?.model, decoded?.vin]);

  // Fetch recall data from NHTSA via new API route
  useEffect(() => {
    if (!decoded?.make || !decoded?.model || !decoded?.year) return;
    setRecallApiLoading(true);
    setRecallApiData(null);
    fetch(`/api/vehicle/recalls-by-ymmt?make=${encodeURIComponent(decoded.make)}&model=${encodeURIComponent(decoded.model)}&year=${decoded.year}`)
      .then(r => r.json())
      .then(d => setRecallApiData(d))
      .catch(() => {})
      .finally(() => setRecallApiLoading(false));
  }, [decoded?.year, decoded?.make, decoded?.model]);

  const depreciationData = useMemo(() => {
    if (!parsedMsrp || parsedMsrp <= 0 || !decoded?.year) return null;
    const currentYear = new Date().getFullYear();
    const vehicleYear = parseInt(decoded.year);
    const vehicleAge = currentYear - vehicleYear;

    const anchorValue = spreadCalcs.adjMmr > 0
      ? spreadCalcs.adjMmr
      : (decoded.wholesaleValue || decoded.estimatedValueLow || 0);
    const currentMarketValue = anchorValue;

    const titleStr = `${decoded?.make || ""} ${decoded?.model || ""} ${decoded?.trim || ""} ${decoded?.bodyStyle || ""} ${decoded?.engineType || ""}`.toLowerCase();
    const TRUCK_SUV_KW = ["truck", "pickup", "f-150", "f-250", "f-350", "silverado", "sierra", "ram", "tundra", "tacoma", "ranger", "colorado", "canyon", "frontier", "gladiator", "titan", "ridgeline", "maverick", "santa cruz", "suv", "4runner", "wrangler", "bronco", "tahoe", "suburban", "expedition", "sequoia", "land cruiser", "defender", "g-wagon", "g wagon", "gx", "lx"];
    const EV_KW = ["electric", " ev ", "bev", "tesla", "rivian", "lucid", "polestar", "ioniq", "mach-e", "bolt", "leaf", "id.4", "i4", "ix", "lightning"];
    const LUX_KW = ["mercedes", "benz", "bmw", "audi", "porsche", "lexus", "infiniti", "cadillac", "lincoln", "jaguar", "land rover", "maserati", "bentley", "rolls", "aston", "ferrari", "lamborghini", "mclaren", "genesis"];
    const ANALOG_KW = ["manual", "stick shift", "6-speed", "5-speed", "6 speed", "5 speed", "naturally aspirated", "v8", "v10", "v12", "flat six", "flat-6", "boxer"];

    const isTruckSuv = TRUCK_SUV_KW.some(kw => titleStr.includes(kw));
    const isEv = EV_KW.some(kw => titleStr.includes(kw));
    const isLux = LUX_KW.some(kw => titleStr.includes(kw));
    const isAnalog = ANALOG_KW.some(kw => titleStr.includes(kw));
    const isAnalogEra = (isLux || isAnalog) && vehicleAge >= 12;

    // Annual depreciation rates aligned with MMR DEP_CURVES
    // truck: 4%/yr | suv_premium: 5% | suv_standard: 7% | luxury: 9% | electric: 8% | sports: 7% | economy: 9%
    let backwardAppreciation: number;
    let forwardAnnualDep: number;
    if (isEv) {
      backwardAppreciation = 0.08;
      forwardAnnualDep = 0.08;
    } else if (isTruckSuv) {
      backwardAppreciation = 0.04;
      forwardAnnualDep = 0.04;
    } else if (isLux) {
      backwardAppreciation = 0.09;
      forwardAnnualDep = 0.09;
    } else if (isAnalog) {
      backwardAppreciation = 0.07;
      forwardAnnualDep = 0.07;
    } else {
      backwardAppreciation = 0.07;
      forwardAnnualDep = 0.07;
    }

    const effectiveAnchor = currentMarketValue > 0 ? currentMarketValue : Math.round(parsedMsrp * 0.5);
    const monthlyBurnRate = (effectiveAnchor * forwardAnnualDep) / 12;

    const mileage = parseInt(mileageInput) || 0;
    let mileageMultiplier = 1.0;
    if (mileage >= 150000) {
      mileageMultiplier = 0.72;
    } else if (mileage >= 100000) {
      mileageMultiplier = 0.85;
    }

    const accidentMultiplier = depHasAccident ? 0.85 : 1.0;
    const oneOwnerMultiplier = depIsOneOwner ? 1.05 : 1.0;

    const analogFloor = isAnalogEra ? Math.round(parsedMsrp * 0.15) : Math.round(parsedMsrp * 0.05);

    const projectionYears = 5;
    const endYear = currentYear + projectionYears;

    const yearValues: Record<number, number> = {};
    yearValues[currentYear] = effectiveAnchor;

    if (vehicleAge > 0 && effectiveAnchor < parsedMsrp) {
      for (let y = currentYear - 1; y >= vehicleYear; y--) {
        const nextVal = yearValues[y + 1];
        const extrapolated = Math.round(nextVal * (1 + backwardAppreciation));
        yearValues[y] = Math.min(extrapolated, parsedMsrp);
      }
      if (yearValues[vehicleYear] >= parsedMsrp) {
        yearValues[vehicleYear] = parsedMsrp;
        for (let y = vehicleYear + 1; y < currentYear; y++) {
          const t = (y - vehicleYear) / vehicleAge;
          yearValues[y] = Math.round(parsedMsrp + (effectiveAnchor - parsedMsrp) * t);
        }
      }
    } else if (vehicleAge > 0 && effectiveAnchor >= parsedMsrp) {
      for (let y = currentYear - 1; y >= vehicleYear; y--) {
        const t = (y - vehicleYear) / vehicleAge;
        yearValues[y] = Math.round(parsedMsrp + (effectiveAnchor - parsedMsrp) * t);
      }
      yearValues[vehicleYear] = parsedMsrp;
    }

    for (let y = currentYear + 1; y <= endYear; y++) {
      const yearsOut = y - currentYear;
      const monthsOut = yearsOut * 12;
      yearValues[y] = Math.max(
        Math.round(yearValues[currentYear] - (monthlyBurnRate * monthsOut)),
        analogFloor
      );
    }

    const applyModifiers = (val: number) => Math.round(val * mileageMultiplier * accidentMultiplier * oneOwnerMultiplier);

    const curveData: Array<{ year: number; value: number; wholesaleFloor: number; retailReality: number; intrinsicAI: number; depreciation: number; label: string; isProjected: boolean }> = [];
    let prevValue = parsedMsrp;
    for (let y = vehicleYear; y <= endYear; y++) {
      const rawVal = yearValues[y] ?? analogFloor;
      const value = y >= currentYear ? applyModifiers(rawVal) : rawVal;
      const wholesaleFloor = Math.round(value * 0.85);
      const retailReality = Math.round(value * 1.12);
      const intrinsicAI = value;
      const annualLoss = prevValue - value;
      curveData.push({
        year: y,
        value: Math.max(value, analogFloor),
        wholesaleFloor: Math.max(wholesaleFloor, Math.round(analogFloor * 0.85)),
        retailReality: Math.max(retailReality, Math.round(analogFloor * 1.12)),
        intrinsicAI: Math.max(intrinsicAI, analogFloor),
        depreciation: Math.max(annualLoss, 0),
        label: y === vehicleYear ? "MSRP" : y === currentYear ? "NOW" : y > currentYear ? `+${y - currentYear}yr` : `${y}`,
        isProjected: y > currentYear,
      });
      prevValue = Math.max(value, analogFloor);
    }

    const nowVal = applyModifiers(yearValues[currentYear] ?? effectiveAnchor);
    const nowWholesale = Math.round(nowVal * 0.85);
    const nowRetail = Math.round(nowVal * 1.12);
    const nowIntrinsic = nowVal;

    const tableData: Array<{ yearLabel: string; year: number; wholesaleFloor: number; retailReality: number; intrinsicAI: number; depFromNew: number; retainedPct: number }> = [];
    for (let i = 0; i <= projectionYears; i++) {
      const targetYear = currentYear + i;
      const rawVal = yearValues[targetYear] ?? analogFloor;
      const value = applyModifiers(rawVal);
      const ws = Math.round(value * 0.85);
      const rt = Math.round(value * 1.12);
      tableData.push({
        yearLabel: i === 0 ? "Now" : `+${i}yr (${targetYear})`,
        year: targetYear,
        wholesaleFloor: Math.max(ws, Math.round(analogFloor * 0.85)),
        retailReality: Math.max(rt, Math.round(analogFloor * 1.12)),
        intrinsicAI: Math.max(value, analogFloor),
        depFromNew: value - parsedMsrp,
        retainedPct: (value / parsedMsrp) * 100,
      });
    }

    const retainedPct = nowIntrinsic > 0 && parsedMsrp > 0
      ? (nowIntrinsic / parsedMsrp) * 100
      : 0;
    const depFromNew = nowIntrinsic > 0 ? nowIntrinsic - parsedMsrp : null;

    const retailScatter: Array<{ year: number; compPrice: number }> = [];
    if (comparables.length > 0) {
      for (const c of comparables) {
        const priceNum = parseInt(c.price.replace(/[^0-9]/g, ""));
        if (priceNum > 500 && priceNum < 500000) {
          retailScatter.push({ year: currentYear, compPrice: priceNum });
        }
      }
    }

    let visualFlag: { label: string; color: string } | null = null;
    if (nowIntrinsic > 0) {
      if (isAnalogEra) {
        visualFlag = { label: `Analog Flatline — Floor $${analogFloor.toLocaleString()}`, color: "text-blue-400" };
      } else if (retainedPct < 20 && vehicleAge >= 5) {
        visualFlag = { label: "Stabilized Value — Analog Era Classic", color: "text-blue-400" };
      } else if (retainedPct > 70 && vehicleAge >= 3) {
        visualFlag = { label: "High Premium / Short Supply", color: "text-amber-400" };
      }
    }

    const activeModifiers: string[] = [];
    if (mileage >= 100000) activeModifiers.push(mileage >= 150000 ? "150k+ Cliff (-28%)" : "100k Cliff (-15%)");
    if (depHasAccident) activeModifiers.push("Accident (-15%)");
    if (depIsOneOwner) activeModifiers.push("1-Owner (+5%)");
    if (isAnalogEra) activeModifiers.push(`Analog Floor ($${analogFloor.toLocaleString()})`);

    return {
      retainedPct, depFromNew, curveData, tableData, vehicleAge,
      currentMarketValue: nowIntrinsic, visualFlag, hasMarketValue: nowIntrinsic > 0,
      nowWholesale, nowRetail, nowIntrinsic, retailScatter, activeModifiers, analogFloor,
      mileageMultiplier, accidentMultiplier, oneOwnerMultiplier,
    };
  }, [parsedMsrp, decoded?.year, decoded?.wholesaleValue, decoded?.estimatedValueLow, decoded?.make, decoded?.model, decoded?.trim, decoded?.bodyStyle, decoded?.engineType, spreadCalcs.adjMmr, mileageInput, depHasAccident, depIsOneOwner, comparables]);

  const dataConfidence = useMemo(() => {
    const sources: string[] = [];
    if (decoded?.trim) sources.push("NHTSA Trim");
    if (decoded?.bodyStyle) sources.push("NHTSA Body");
    if (decoded?.driveType) sources.push("NHTSA Drive");
    if (decoded?.isAnalogEra !== undefined) sources.push("NHTSA Analog");
    if (msrpSource && msrpSource.startsWith("Google")) sources.push("SerpApi MSRP");
    else if (msrpSource === "Local Database" || msrpSource?.includes("Local")) sources.push("Local MSRP");
    if (regionalSaturation?.cities?.length) sources.push("Regional Saturation");

    const hasNhtsa = !!(decoded?.make && decoded?.model && decoded?.year);
    const hasSerp = !!(msrpSource && (msrpSource.startsWith("Google") || msrpSource.includes("Local")) && parsedMsrp > 0);

    let level: "HIGH" | "MEDIUM" | "LOW" = "LOW";
    if (hasNhtsa && hasSerp) level = "HIGH";
    else if (hasNhtsa || hasSerp) level = "MEDIUM";

    return { level, sources };
  }, [decoded?.trim, decoded?.bodyStyle, decoded?.driveType, decoded?.isAnalogEra, decoded?.make, decoded?.model, decoded?.year, msrpSource, parsedMsrp, regionalSaturation]);

  // FL DMA velocity map — based on observed MarketCheck listing turn rates by market
  // HIGH (1.4×): Miami, Fort Lauderdale, West Palm Beach — extreme demand, fast-turn luxury + mainstream
  // MODERATE (1.2×): Tampa, Orlando, Jacksonville — strong demand, healthy turnover
  // BASELINE (1.1×): Fort Myers, Sarasota, Gainesville, Tallahassee, Pensacola, Ocala, Lakeland, Daytona, Brevard
  // DEFAULT (1.05×): any unrecognized FL city (still above national baseline)
  const FL_HIGH_VELOCITY = new Set([
    "miami", "miami beach", "miami-dade", "north miami", "hialeah", "coral gables",
    "fort lauderdale", "pompano beach", "boca raton", "delray beach", "boynton beach",
    "west palm beach", "palm beach", "palm beach gardens", "jupiter", "deerfield beach",
    "hollywood", "miramar", "pembroke pines", "aventura", "hallandale", "weston",
    "key west", "homestead", "kendall", "doral",
  ]);
  const FL_MODERATE_VELOCITY = new Set([
    "tampa", "st. petersburg", "clearwater", "brandon", "sarasota", "bradenton",
    "orlando", "kissimmee", "sanford", "altamonte springs", "apopka", "winter park",
    "jacksonville", "orange park", "neptune beach", "ponte vedra",
    "fort myers", "cape coral", "naples", "bonita springs", "marco island",
  ]);

  const velocityMultiplier = useMemo(() => {
    // Priority 1: Use live Auto.dev DOM data when scan has run
    if (regionalSaturation?.cities?.length > 0) {
      const locationText = (decoded?.dealerName || mmyMake || "").toLowerCase();
      const relevantCity = regionalSaturation.cities.find((c: any) => locationText.includes((c.city || "").toLowerCase()))
        || regionalSaturation.cities.find((c: any) => c.city === "Tampa")
        || regionalSaturation.cities[0];

      if (relevantCity?.avgDOM) {
        const dom = relevantCity.avgDOM;
        if (dom <= 14) return { multiplier: 1.5, reason: `Live DOM: ${dom}d avg — very fast market (1.5×)` };
        if (dom <= 21) return { multiplier: 1.3, reason: `Live DOM: ${dom}d avg — fast market (1.3×)` };
        if (dom <= 30) return { multiplier: 1.1, reason: `Live DOM: ${dom}d avg — healthy market (1.1×)` };
        if (dom <= 45) return { multiplier: 1.0, reason: `Live DOM: ${dom}d avg — normal market (1.0×)` };
        return { multiplier: 0.85, reason: `Live DOM: ${dom}d avg — slow market (0.85×)` };
      }
    }

    // Priority 2: Fall back to static FL city lookup
    if (regionalSaturation?.cities?.length > 0) {
      const cities = regionalSaturation.cities;
      for (const c of cities) {
        const name = (c.city || "").toLowerCase().trim();
        if (FL_HIGH_VELOCITY.has(name)) return { multiplier: 1.4, reason: `${c.city} is a high-velocity FL market (1.4×)` };
      }
      for (const c of cities) {
        const name = (c.city || "").toLowerCase().trim();
        if (FL_MODERATE_VELOCITY.has(name)) return { multiplier: 1.2, reason: `${c.city} is a moderate-velocity FL market (1.2×)` };
      }
      return { multiplier: 1.1, reason: "FL market — 1.1× baseline velocity" };
    }

    return { multiplier: 1.0, reason: null as string | null };
  }, [regionalSaturation, decoded?.dealerName, mmyMake]);

  const velocityData = useMemo(() => {
    const currentMmr = spreadCalcs.adjMmr;
    if (!currentMmr || currentMmr <= 0 || !decoded?.year) return null;

    const currentYear = new Date().getFullYear();
    const vehicleAge = currentYear - parseInt(decoded.year);
    const titleStr = `${decoded?.make || ""} ${decoded?.model || ""} ${decoded?.trim || ""} ${decoded?.engineType || ""}`.toLowerCase();

    const EV_KW = ["electric", " ev ", "bev", "tesla", "rivian", "lucid", "polestar", "ioniq", "mach-e", "bolt", "leaf", "id.4", "i4", "ix", "lightning"];
    const LUX_KW = ["mercedes", "benz", "bmw", "audi", "porsche", "lexus", "infiniti", "cadillac", "lincoln", "jaguar", "land rover", "maserati", "bentley", "rolls", "aston", "ferrari", "lamborghini", "mclaren", "genesis"];
    const ANALOG_KW = ["manual", "stick shift", "6-speed", "5-speed", "6 speed", "5 speed", "naturally aspirated", "v8", "v10", "v12", "flat six", "flat-6", "boxer"];

    const isEv = EV_KW.some(kw => titleStr.includes(kw));
    const isLux = LUX_KW.some(kw => titleStr.includes(kw));
    const isAnalog = ANALOG_KW.some(kw => titleStr.includes(kw));

    let annualDepRate: number;
    if (isEv) {
      annualDepRate = 0.18;
    } else if (isLux || isAnalog) {
      annualDepRate = 0.08;
    } else if (vehicleAge <= 1) {
      annualDepRate = 0.20;
    } else if (vehicleAge <= 3) {
      annualDepRate = 0.12;
    } else if (vehicleAge <= 6) {
      annualDepRate = 0.08;
    } else {
      annualDepRate = 0.05;
    }

    const mmrForecast = Math.round(currentMmr * (1 - annualDepRate));
    const baseMonthlyBurn = Math.round(((currentMmr - mmrForecast) / 12) * 100) / 100;
    const monthlyBurn = Math.round(baseMonthlyBurn * velocityMultiplier.multiplier * 100) / 100;
    const dailyBurn = Math.round((monthlyBurn / 30) * 100) / 100;

    let velocityScore: number;
    if (monthlyBurn <= 0) {
      velocityScore = 1;
    } else {
      const burnPct = (monthlyBurn / currentMmr) * 100;
      if (burnPct <= 0.3) velocityScore = 1;
      else if (burnPct <= 0.5) velocityScore = 2;
      else if (burnPct <= 0.7) velocityScore = 3;
      else if (burnPct <= 0.9) velocityScore = 4;
      else if (burnPct <= 1.1) velocityScore = 5;
      else if (burnPct <= 1.3) velocityScore = 6;
      else if (burnPct <= 1.5) velocityScore = 7;
      else if (burnPct <= 1.8) velocityScore = 8;
      else if (burnPct <= 2.2) velocityScore = 9;
      else velocityScore = 10;
    }

    let exitStrategy: string;
    let exitColor: string;
    if (velocityScore <= 3) {
      exitStrategy = "Slow Burn \u2014 Hold for max profit";
      exitColor = "text-green-400";
    } else if (velocityScore <= 7) {
      exitStrategy = "Steady \u2014 Standard 30-day flip";
      exitColor = "text-amber-400";
    } else {
      exitStrategy = "High Velocity \u2014 Move immediately (Wholesale Exit)";
      exitColor = "text-red-400";
    }

    let daysToBreakeven: number | null = null;
    let profitExpiryDate: string | null = null;
    const bestOffer = spreadCalcs.bestExit;
    const landed = spreadCalcs.landedCost;
    if (dailyBurn > 0 && bestOffer > 0 && landed > 0) {
      const currentMargin = bestOffer - landed;
      if (currentMargin > 0) {
        daysToBreakeven = Math.round(currentMargin / dailyBurn);
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + daysToBreakeven);
        profitExpiryDate = expiry.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      }
    }

    return {
      mmrForecast,
      monthlyBurn,
      dailyBurn,
      velocityScore,
      exitStrategy,
      exitColor,
      daysToBreakeven,
      profitExpiryDate,
      annualDepRate,
      segment: isEv ? "EV" : (isLux || isAnalog) ? "Luxury/Analog" : "Standard",
      velocityMultiplierApplied: velocityMultiplier.multiplier > 1,
      velocityMultiplierReason: velocityMultiplier.reason,
    };
  }, [spreadCalcs.adjMmr, spreadCalcs.bestExit, spreadCalcs.landedCost, decoded?.year, decoded?.make, decoded?.model, decoded?.trim, decoded?.engineType, velocityMultiplier]);

  const LOT_INSURANCE_DAILY = 15;

  const strategyMapData = useMemo(() => {
    if (!velocityData || !spreadCalcs.adjMmr || spreadCalcs.adjMmr <= 0) return null;

    const { dailyBurn, monthlyBurn, mmrForecast, velocityScore, annualDepRate } = velocityData;
    const { adjMmr, landedCost } = spreadCalcs;

    const dailyHoldingCost = Math.round((dailyBurn + LOT_INSURANCE_DAILY) * 100) / 100;

    let mmr30day = Math.round(adjMmr - monthlyBurn);
    const mmr1year = mmrForecast;

    const isSaturated = (marketIntelListings ?? 0) > 15;
    const saturationPenalty = isSaturated ? 0.10 : 0;
    if (isSaturated) {
      mmr30day = Math.round(mmr30day * (1 - saturationPenalty));
    }

    let deathDate: string | null = null;
    let deathDays: number | null = null;
    if (dailyHoldingCost > 0 && landedCost > 0 && adjMmr > landedCost) {
      const margin = adjMmr - landedCost;
      deathDays = Math.floor(margin / dailyHoldingCost);
      const d = new Date();
      d.setDate(d.getDate() + deathDays);
      deathDate = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    }

    const retailAvg = retailCeiling ?? 0;
    const arbitrageSpread = retailAvg > 0 && adjMmr > 0 ? retailAvg - adjMmr : null;

    let strategy: "GREEN" | "YELLOW" | "RED";
    let strategyLabel: string;
    if (velocityScore >= 8 || (arbitrageSpread !== null && arbitrageSpread < 0)) {
      strategy = "RED";
      strategyLabel = "High Velocity. Execute Carvana/CarMax Exit IMMEDIATELY.";
    } else if (arbitrageSpread !== null && arbitrageSpread >= 3000) {
      strategy = "GREEN";
      strategyLabel = "High Arbitrage. Hold for Retail.";
    } else if (arbitrageSpread !== null && arbitrageSpread >= 1000) {
      strategy = "YELLOW";
      strategyLabel = "Low Spread. Recommend Quick-Flip/Wholesale Exit.";
    } else if (velocityScore <= 3) {
      strategy = "GREEN";
      strategyLabel = "High Arbitrage. Hold for Retail.";
    } else {
      strategy = "YELLOW";
      strategyLabel = "Low Spread. Recommend Quick-Flip/Wholesale Exit.";
    }

    const chartData: Array<{ month: number; label: string; value: number; mmrLine?: number; retailLine?: number; landedLine?: number }> = [];
    for (let m = 0; m <= 12; m++) {
      const monthlyDepRate = annualDepRate / 12;
      const projectedValue = Math.round(adjMmr * Math.pow(1 - monthlyDepRate, m));
      const point: any = {
        month: m,
        label: m === 0 ? "Now" : m === 1 ? "1mo" : `${m}mo`,
        value: projectedValue,
        landedLine: landedCost > 0 ? landedCost : undefined,
      };
      if (showMmrOverlay) {
        if (m <= 1) {
          point.mmrLine = m === 0 ? adjMmr : mmr30day;
        } else if (m === 12) {
          point.mmrLine = mmr1year;
        } else {
          const t = m / 12;
          point.mmrLine = Math.round(adjMmr + (mmr1year - adjMmr) * t);
        }
      }
      if (retailAvg > 0) {
        point.retailLine = retailAvg;
      }
      chartData.push(point);
    }

    let deathMonthIndex: number | null = null;
    if (deathDays !== null && landedCost > 0) {
      const deathMonth = deathDays / 30;
      if (deathMonth >= 0 && deathMonth <= 12) {
        deathMonthIndex = Math.round(deathMonth * 10) / 10;
      }
    }

    return {
      dailyHoldingCost,
      mmr30day,
      mmr1year,
      deathDate,
      deathDays,
      deathMonthIndex,
      arbitrageSpread,
      isSaturated,
      saturationPenalty,
      strategy,
      strategyLabel,
      chartData,
    };
  }, [velocityData, spreadCalcs.adjMmr, spreadCalcs.landedCost, retailCeiling, marketIntelListings, showMmrOverlay]);

  const pushPipelineMutation = useMutation({
    mutationFn: async (manualModelMatch: boolean) => {
      const reconVal = parseFloat(reconBuffer.replace(/,/g, "")) || 0;
      const crVal = parseFloat(spreadMmrGrade) || 3.0;
      const notes = [
        spreadVisionNotes,
        reconVal > 0 ? `Recon: $${reconVal}` : "",
        crVal !== 3.0 ? `CR: ${crVal}` : "",
        isDealerRep ? "Dealer Rep Mode" : "Private Party (FL Tax)",
      ].filter(Boolean).join(" | ");
      const res = await apiRequest("POST", "/api/appraisal/push-to-pipeline", {
        vin: vinInput || null,
        year: decoded?.year ? parseInt(decoded.year) : null,
        make: decoded?.make || null,
        model: decoded?.model || null,
        trim: decoded?.trim || null,
        mileage: decoded?.mileageUsed || null,
        bodyStyle: decoded?.bodyStyle || null,
        engine: decoded?.engineType || null,
        transmission: decoded?.transmission || null,
        driveType: decoded?.driveType || null,
        fuelType: decoded?.fuelType || null,
        conditionGrade: crVal,
        wholesaleValue: decoded?.wholesaleValue || decoded?.estimatedValueLow || null,
        retailValue: decoded?.retailValue || null,
        adjMmr: spreadCalcs.adjMmr || null,
        mmrConditionGrade: crVal,
        bidPrice: spreadCalcs.bid || null,
        transportCost: spreadCalcs.transport || null,
        dealerRepFee: isDealerRep ? spreadCalcs.dealerFee : null,
        carvanaOffer: carvanaOffer || null,
        carmaxOffer: carmaxOffer || null,
        landedCost: spreadCalcs.landedCost || null,
        netProfit: spreadCalcs.netProfit || null,
        marketBuffer: spreadCalcs.marketBuffer || null,
        visionNotes: notes || null,
        manualModelMatch,
      });
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      toast({ title: "Committed to Pipeline", description: `Lead #${data.leadId} — ${data.title} is now in the Sentinel feed.` });
    },
    onError: (error: Error) => {
      toast({ title: "Commit Failed", description: error.message, variant: "destructive" });
    },
  });

  const handlePushToPipeline = () => {
    if (!decoded) return;
    if (!vinInput || vinInput.length < 11) {
      setShowVinWarning(true);
      return;
    }
    pushPipelineMutation.mutate(false);
  };

  const handleSaveAppraisal = () => {
    if (!decoded) return;
    const ws = effectiveValues.wholesale || decoded.wholesaleValue || decoded.estimatedValueLow || 0;
    const bidCalc = calculateMaxBid(adjustedLow > 500 ? adjustedLow : ws, auctionSource, parseInt(bidTargetProfit) || 2000);
    // Compute deal verdict for save
    const saveVelocityScore = velocityData?.velocityScore || 5;
    const saveStrategyColor = strategyMapData?.strategy || "YELLOW";
    const saveHasCriticalRecall = (recallApiData?.criticalCount || 0) > 0;
    const saveRiskFactor = guardrail?.riskFactor || "LOW";
    const saveNetProfit = spreadCalcs?.netProfit || 0;
    let saveVerdict: string;
    if (saveHasCriticalRecall) saveVerdict = "CAUTION";
    else if (saveRiskFactor === "CRITICAL" || saveRiskFactor === "HIGH") saveVerdict = "CAUTION";
    else if (saveStrategyColor === "RED" || saveNetProfit < 500) saveVerdict = "PASS";
    else if (saveStrategyColor === "GREEN" && saveNetProfit >= 2000 && saveVelocityScore >= 6) saveVerdict = "BUY";
    else saveVerdict = "CONSIDER";
    saveMutation.mutate({
      vin: vinInput || null,
      year: decoded.year,
      make: decoded.make,
      model: decoded.model,
      trim: decoded.trim,
      bodyStyle: decoded.bodyStyle,
      mileage: decoded.mileageUsed,
      conditionGrade: decoded.conditionGrade,
      wholesaleValue: effectiveValues.wholesale || decoded.wholesaleValue || decoded.estimatedValueLow,
      privatePartyValue: effectiveValues.privateParty || decoded.estimatedValueHigh,
      retailValue: effectiveValues.retail || decoded.retailValue || (decoded.estimatedValueHigh ? Math.round(decoded.estimatedValueHigh * 1.22) : null),
      adjustedWholesale: adjustedLow,
      adjustedPrivateParty: adjustedHigh,
      adjustedRetail: adjustedRetail,
      totalDeductions: totalWholesaleDeductions,
      reconCosts: totalRepairDeductions,
      auctionSource,
      maxBid: bidCalc.maxBid,
      buyerPremium: bidCalc.buyerPremium,
      transportCost: TRANSPORT_BUFFER,
      psiCost: PSI_FEE,
      targetProfit: parseInt(bidTargetProfit) || 2000,
      historyDeductionPct: historyDeductions.totalPct,
      conditionDeductionAmt: totalRepairDeductions,
      reliabilityDeductionAmt: reliabilityReconTotal,
      recallDeductionAmt: recallDeduction,
      regionalAvgDom: regionalSaturation?.cities?.[0]?.avgDOM || null,
      regionalListingCount: regionalSaturation?.cities?.reduce((s: number, c: any) => s + (c.count || 0), 0) || null,
      nhtsaSafetyRating: parseInt(decoded?.nhtsaHistory?.safetyRating?.overallRating || "0") || null,
      recallOpenCount: recallApiData?.openCount || 0,
      recallCriticalCount: recallApiData?.criticalCount || 0,
      dealVerdict: saveVerdict,
      velocityScore: velocityData?.velocityScore || null,
      daysToBreakeven: strategyMapData?.deathDays || null,
    });
  };

  const getReportData = () => {
    if (!decoded) return null;
    return {
      vin: vinInput || "",
      year: decoded.year || "",
      make: decoded.make || "",
      model: decoded.model || "",
      trim: decoded.trim || "",
      bodyStyle: decoded.bodyStyle || "",
      driveType: decoded.driveType || "",
      mileage: decoded.mileageUsed || parseInt(mileageInput.replace(/,/g, "")) || 0,
      conditionGrade: parseFloat(conditionGrade) || 3,
      msrp: parsedMsrp || 0,
      wholesale: effectiveValues.wholesale || 0,
      privateParty: effectiveValues.privateParty || 0,
      dealerRetail: effectiveValues.retail || 0,
      adjMmr: spreadCalcs.adjMmr || 0,
      landedCost: spreadCalcs.landedCost || 0,
      netProfit: spreadCalcs.netProfit || null,
      marketBuffer: spreadCalcs.bestExit && spreadCalcs.landedCost ? spreadCalcs.bestExit - spreadCalcs.landedCost : null,
      maxBid: spreadCalcs.adjMmr ? spreadCalcs.adjMmr - 1500 - (parseInt(reconBuffer) || 0) : null,
      dataConfidence: dataConfidence || "LOW",
      velocityScore: velocityData?.velocityScore ?? null,
      exitStrategy: velocityData?.exitLabel ?? null,
      strategyColor: strategyMapData?.strategy ?? null,
      strategyLabel: strategyMapData?.strategyLabel ?? null,
      daysToBreakeven: strategyMapData?.deathDays ?? null,
      depreciationTable: depreciationData?.curveData?.filter((d: any) => d.isProjected || d.year === new Date().getFullYear()).slice(0, 6).map((d: any) => ({
        yearLabel: d.label || `${d.year}`,
        wholesaleFloor: d.wholesaleFloor || 0,
        retailReality: d.retailReality || 0,
        intrinsicAI: d.intrinsicAI || d.value || 0,
        retainedPct: parsedMsrp ? ((d.value || 0) / parsedMsrp) * 100 : 0,
      })) || [],
    };
  };

  const handleSharePdf = async () => {
    const reportData = getReportData();
    if (!reportData) return;
    setShareSending(true);
    try {
      const response = await fetch("/api/appraisal-report/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reportData),
      });
      if (!response.ok) throw new Error("PDF generation failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Sentinel_Appraisal_${reportData.year}_${reportData.make}_${reportData.model}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Report Downloaded", description: "PDF appraisal report saved." });
      setShowShareDialog(false);
    } catch (error: any) {
      toast({ title: "PDF Error", description: error.message, variant: "destructive" });
    } finally {
      setShareSending(false);
    }
  };

  const handleShareSms = async () => {
    if (!sharePhoneNumber.trim() || sharePhoneNumber.replace(/\D/g, "").length < 10) {
      toast({ title: "Invalid Number", description: "Enter a valid phone number.", variant: "destructive" });
      return;
    }
    const reportData = getReportData();
    if (!reportData) return;
    setShareSending(true);
    try {
      const response = await fetch("/api/appraisal-report/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: sharePhoneNumber.replace(/\D/g, ""), reportData }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "SMS send failed");
      toast({ title: "SMS Sent", description: `Summary sent to ${sharePhoneNumber}` });
      setShowShareDialog(false);
      setShareMode("menu");
    } catch (error: any) {
      toast({ title: "SMS Error", description: error.message, variant: "destructive" });
    } finally {
      setShareSending(false);
    }
  };

  const handleDecode = () => {
    const cleaned = vinInput.trim();
    if (!cleaned) {
      toast({ title: "VIN Required", description: "Please enter a VIN to decode.", variant: "destructive" });
      return;
    }
    const vinRegex = /^[A-HJ-NPR-Z0-9]{17}$/;
    if (!vinRegex.test(cleaned)) {
      toast({ title: "Invalid VIN", description: "Invalid VIN - Please check and try again", variant: "destructive" });
      return;
    }
    const mileage = mileageInput.trim() ? parseInt(mileageInput.replace(/,/g, "")) : undefined;
    const owners = parseInt(numOwners) || 1;
    const accidents = parseInt(numAccidents) || 0;
    const hasHistory = owners > 1 || accidents > 0 || titleStatus !== "clean" || hasFrameDamage || hasAirbagDeploy || hasFloodDamage;
    decodeMutation.mutate({
      vin: cleaned,
      mileage: mileage && mileage > 0 ? mileage : undefined,
      conditionGrade: parseFloat(conditionGrade) || 3,
      vehicleHistory: hasHistory ? {
        owners,
        accidents,
        titleStatus,
        frameDamage: hasFrameDamage,
        airbagDeploy: hasAirbagDeploy,
        floodDamage: hasFloodDamage,
      } : undefined,
    });
  };

  const handleMmySearch = () => {
    if (!mmyYear.trim() || !mmyMake.trim() || !mmyModel.trim()) {
      toast({ title: "Missing Fields", description: "Year, make, and model are required.", variant: "destructive" });
      return;
    }
    const mileage = mileageInput.trim() ? parseInt(mileageInput.replace(/,/g, "")) : undefined;
    const owners = parseInt(numOwners) || 1;
    const accidents = parseInt(numAccidents) || 0;
    const hasHistory = owners > 1 || accidents > 0 || titleStatus !== "clean" || hasFrameDamage || hasAirbagDeploy || hasFloodDamage;
    mmyMutation.mutate({
      year: mmyYear.trim(),
      make: mmyMake.trim(),
      model: mmyModel.trim(),
      trim: mmyTrim.trim() || undefined,
      mileage: mileage && mileage > 0 ? mileage : undefined,
      conditionGrade: parseFloat(conditionGrade) || 3,
      vehicleHistory: hasHistory ? {
        owners,
        accidents,
        titleStatus,
        frameDamage: hasFrameDamage,
        airbagDeploy: hasAirbagDeploy,
        floodDamage: hasFloodDamage,
      } : undefined,
    });
  };

  const handleMmyKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleMmySearch();
  };

  const handleSearchComps = () => {
    if (!decoded?.make || !decoded?.model) return;
    compMutation.mutate({
      make: decoded.make,
      model: decoded.model,
      year: decoded.year || undefined,
      area: compArea,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleDecode();
  };

  const toggleItem = (id: string) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };

  const multiplier = getVehicleMultiplier(decoded?.vehicleType || null, decoded?.bodyStyle || null);

  const { totalRepairDeductions, deductionDetails } = useMemo(() => {
    let total = 0;
    const details: { label: string; cost: number }[] = [];
    const checkedArray = Array.from(checkedItems);
    checkedArray.forEach(id => {
      const item = CONDITION_ITEMS.find(i => i.id === id);
      if (item) {
        const adjusted = Math.round(item.cost * multiplier);
        total += adjusted;
        details.push({ label: item.label, cost: adjusted });
      }
    });
    return { totalRepairDeductions: total, deductionDetails: details };
  }, [checkedItems, multiplier]);

  const historyDeductions = useMemo(() => {
    const items: { label: string; pct: number }[] = [];
    let totalPct = 0;

    const owners = parseInt(numOwners) || 1;
    if (owners === 2) { items.push({ label: "2 previous owners", pct: 3 }); totalPct += 3; }
    else if (owners === 3) { items.push({ label: "3 previous owners", pct: 7 }); totalPct += 7; }
    else if (owners >= 4) { items.push({ label: `${owners} previous owners`, pct: 12 }); totalPct += 12; }

    const accidents = parseInt(numAccidents) || 0;
    if (accidents === 1) { items.push({ label: "1 accident reported", pct: 12 }); totalPct += 12; }
    else if (accidents === 2) { items.push({ label: "2 accidents reported", pct: 23 }); totalPct += 23; }
    else if (accidents >= 3) { items.push({ label: `${accidents} accidents reported`, pct: 35 }); totalPct += 35; }

    if (titleStatus === "rebuilt") { items.push({ label: "Rebuilt title", pct: 28 }); totalPct += 28; }
    else if (titleStatus === "salvage") { items.push({ label: "Salvage title", pct: 48 }); totalPct += 48; }
    else if (titleStatus === "lemon") { items.push({ label: "Lemon / buyback title", pct: 38 }); totalPct += 38; }

    if (hasFrameDamage) { items.push({ label: "Frame / structural damage", pct: 32 }); totalPct += 32; }
    if (hasAirbagDeploy) { items.push({ label: "Airbag(s) deployed", pct: 18 }); totalPct += 18; }
    if (hasFloodDamage) { items.push({ label: "Flood damage reported", pct: 42 }); totalPct += 42; }

    // NHTSA Overall Safety Rating deduction
    const overallRating = parseInt(decoded?.nhtsaHistory?.safetyRating?.overallRating || "0");
    if (overallRating === 1) { items.push({ label: "NHTSA 1-Star Safety Rating", pct: 8 }); totalPct += 8; }
    else if (overallRating === 2) { items.push({ label: "NHTSA 2-Star Safety Rating", pct: 5 }); totalPct += 5; }
    else if (overallRating === 3) { items.push({ label: "NHTSA 3-Star Safety Rating", pct: 2 }); totalPct += 2; }

    // High NHTSA complaint volume deduction
    const complaintCount = decoded?.nhtsaHistory?.complaints?.length || 0;
    if (complaintCount >= 500) { items.push({ label: `High complaint volume (${complaintCount} NHTSA)`, pct: 4 }); totalPct += 4; }
    else if (complaintCount >= 200) { items.push({ label: `Elevated complaints (${complaintCount} NHTSA)`, pct: 2 }); totalPct += 2; }

    const cappedPct = Math.min(totalPct, 85);

    return {
      items,
      totalPct: cappedPct,
    };
  }, [numOwners, numAccidents, titleStatus, hasFrameDamage, hasAirbagDeploy, hasFloodDamage, decoded?.nhtsaHistory]);

  const effectiveValues = useMemo(() => {
    const aiWholesale = decoded?.wholesaleValue || decoded?.estimatedValueLow || 0;
    const aiPrivate = decoded?.estimatedValueHigh || 0;
    const aiRetail = decoded?.retailValue || (aiPrivate ? Math.round(aiPrivate * 1.22) : 0);

    const adjMmr = spreadCalcs.adjMmr;
    if (adjMmr > 0) {
      const ws = adjMmr;
      const pp = Math.round(adjMmr * 1.18); // Private party ~18% over wholesale
      const rt = Math.round(adjMmr * 1.35); // Dealer retail ~35% over wholesale (industry standard)
      return { wholesale: ws, privateParty: pp, retail: rt, source: "ADJ MMR" as const };
    }
    return { wholesale: aiWholesale, privateParty: aiPrivate, retail: aiRetail, source: "AI Estimate" as const };
  }, [decoded?.wholesaleValue, decoded?.estimatedValueLow, decoded?.estimatedValueHigh, decoded?.retailValue, spreadCalcs.adjMmr]);

  const { totalWholesaleDeductions, totalPrivateDeductions, totalRetailDeductions, adjustedLow, adjustedHigh, adjustedRetail, recallDeduction, recallDeductPct } = useMemo(() => {
    const wsVal = effectiveValues.wholesale || null;
    const ppVal = effectiveValues.privateParty || null;
    const rtVal = effectiveValues.retail || null;

    const repairTotal = totalRepairDeductions;
    const histPct = historyDeductions.totalPct / 100;
    const histWs = wsVal ? Math.round(wsVal * histPct) : 0;
    const histPP = ppVal ? Math.round(ppVal * histPct) : 0;
    const histRt = rtVal ? Math.round(rtVal * histPct) : 0;

    // Step 2: Apply history deductions first (% of clean value)
    const histAdjWholesale = wsVal !== null ? Math.max(0, wsVal - histWs) : null;
    const histAdjPrivate   = ppVal !== null ? Math.max(0, ppVal - histPP) : null;
    const histAdjRetail    = rtVal !== null ? Math.max(0, rtVal - histRt) : null;

    // Step 3: Apply condition repair deductions to history-adjusted value
    const condAdjWholesale = histAdjWholesale !== null ? Math.max(0, histAdjWholesale - repairTotal) : null;
    const condAdjPrivate   = histAdjPrivate   !== null ? Math.max(0, histAdjPrivate   - repairTotal) : null;
    const condAdjRetail    = histAdjRetail    !== null ? Math.max(0, histAdjRetail    - repairTotal) : null;

    // Step 4: Apply reliability recon last
    const low    = condAdjWholesale !== null ? Math.max(0, condAdjWholesale - reliabilityReconTotal) : null;
    const high   = condAdjPrivate   !== null ? Math.max(0, condAdjPrivate   - reliabilityReconTotal) : null;
    const retail = condAdjRetail    !== null ? Math.max(0, condAdjRetail    - reliabilityReconTotal) : null;

    // Recall deduction (for display and wiring into max bid)
    const recallOpenCount     = recallApiData?.openCount     || 0;
    const recallCriticalCount = recallApiData?.criticalCount || 0;
    let rDeductPct = 0;
    if (recallCriticalCount >= 1) rDeductPct += recallCriticalCount * 8;
    const nonCritRecalls = recallOpenCount - recallCriticalCount;
    if (nonCritRecalls > 0) rDeductPct += nonCritRecalls * 3;
    rDeductPct = Math.min(25, rDeductPct);
    const rDeduction = wsVal ? Math.round((wsVal * rDeductPct) / 100 / 25) * 25 : 0;

    const totalWs = histWs + repairTotal + reliabilityReconTotal;
    const totalPP = histPP + repairTotal + reliabilityReconTotal;
    const totalRt = histRt + repairTotal + reliabilityReconTotal;

    return { totalWholesaleDeductions: totalWs, totalPrivateDeductions: totalPP, totalRetailDeductions: totalRt, adjustedLow: low, adjustedHigh: high, adjustedRetail: retail, recallDeduction: rDeduction, recallDeductPct: rDeductPct };
  }, [effectiveValues, totalRepairDeductions, historyDeductions, reliabilityReconTotal, recallApiData]);

  const compPrices = useMemo(() => {
    const prices = comparables
      .map(c => {
        const match = c.price.replace(/[^0-9]/g, "");
        return match ? parseInt(match) : null;
      })
      .filter((p): p is number => p !== null && p > 500 && p < 500000);
    if (prices.length === 0) return null;
    prices.sort((a, b) => a - b);
    const avg = Math.round(prices.reduce((s, p) => s + p, 0) / prices.length);
    return { low: prices[0], high: prices[prices.length - 1], avg, count: prices.length };
  }, [comparables]);

  const guardrail = useMemo(() => {
    if (!decoded?.year) return null;
    const currentYear = new Date().getFullYear();
    const vehicleYear = parseInt(decoded.year);
    const vehicleAge = currentYear - vehicleYear;
    const mileageNum = parseInt(mileageInput.replace(/,/g, "")) || 0;

    const isHighMileage = mileageNum > 150000;
    const isOld = vehicleAge > 15;
    const isTier3 = isHighMileage || isOld;

    const mmr = spreadCalcs.adjMmr || effectiveValues.wholesale || 0;
    const roughTradeIn = mmr > 0 ? Math.round(mmr * 0.20) : null;
    const safeBuy = roughTradeIn !== null ? roughTradeIn + 500 : null;
    const algorithmBloat = roughTradeIn !== null && roughTradeIn > 0 && mmr > 0 && mmr > roughTradeIn * 2;

    let riskFactor: "CRITICAL" | "HIGH" | "ELEVATED" | "MODERATE" | "LOW" = "LOW";
    if (isHighMileage && isOld) riskFactor = "CRITICAL";
    else if (isHighMileage || isOld) riskFactor = "HIGH";
    else if (mileageNum > 100000 && vehicleAge > 10) riskFactor = "ELEVATED";
    else if (mileageNum > 75000) riskFactor = "MODERATE";

    return {
      vehicleAge,
      mileageNum,
      isHighMileage,
      isOld,
      isTier3,
      roughTradeIn,
      safeBuy,
      mmr,
      algorithmBloat,
      riskFactor,
    };
  }, [decoded?.year, mileageInput, effectiveValues.wholesale, spreadCalcs.adjMmr]);

  const primaryFields = [
    { label: "Year", value: decoded?.year || "" },
    { label: "Make", value: decoded?.make || "" },
    { label: "Model", value: decoded?.model || "" },
    { label: "Trim", value: decoded?.trim || "" },
    { label: "Body Style", value: decoded?.bodyStyle || "" },
    { label: "Vehicle Type", value: decoded?.vehicleType || "" },
  ];

  const engineFields = [
    { label: "Engine Type", value: decoded?.engineType || "" },
    { label: "Cylinders", value: decoded?.cylinders || "" },
    { label: "Displacement", value: decoded?.displacement || "" },
    { label: "Fuel Type", value: decoded?.fuelType || "" },
    { label: "Transmission", value: decoded?.transmission || "" },
    { label: "Drivetrain", value: decoded?.driveType || "" },
  ];

  const additionalFields = [
    { label: "Doors", value: decoded?.doors || "" },
    { label: "GVWR", value: decoded?.gvwr || "" },
    { label: "Country of Manufacture", value: decoded?.plantCountry || "" },
    { label: "MSRP (Original)", value: decoded?.msrp || "" },
  ];

  // ─── Lifted auction bid calculations (accessible by sticky header + auction IIFE) ───
  const _auctionTransportAmt = parseInt(transportCostInput || "600");
  const _auctionSourcePsiFee = PSI_BY_SOURCE[auctionSource] ?? 0;
  const _auctionWsVal = (adjustedLow !== null && adjustedLow > 0)
    ? adjustedLow
    : effectiveValues.wholesale || 0;
  const _auctionTp = parseInt(bidTargetProfit) || 2000;
  const _auctionBidResult = _auctionWsVal > 0
    ? calculateMaxBid(_auctionWsVal, auctionSource, _auctionTp, _auctionTransportAmt, reliabilityReconTotal || 0, _auctionSourcePsiFee)
    : { maxBid: 0, buyerPremium: 0, premiumLabel: "", premiumRate: 0, transportBuffer: 0, psiFee: 0, targetProfit: 0, totalDeductions: 0 };
  const _auctionDailyBurn = velocityData?.dailyBurn || 0;
  const _auctionDailyHolding = _auctionDailyBurn + LOT_INSURANCE_DAILY_RATE;
  const _auctionDaysToTurn = holdingDaysOverride ?? velocityData?.daysToBreakeven ?? 30;
  const _auctionTotalHoldingCost = Math.round(_auctionDailyHolding * _auctionDaysToTurn);
  const _auctionGrossMargin = _auctionWsVal > 0
    ? _auctionWsVal - (_auctionBidResult.maxBid * (1 + _auctionBidResult.premiumRate)) - _auctionTransportAmt - _auctionSourcePsiFee - (reliabilityReconTotal || 0)
    : 0;
  const _auctionTrueProfitAfterHolding = Math.round(_auctionGrossMargin - _auctionTotalHoldingCost);
  const _auctionAllInCost = Math.round(
    (_auctionBidResult.maxBid * (1 + _auctionBidResult.premiumRate)) + _auctionTransportAmt + _auctionSourcePsiFee + (reliabilityReconTotal || 0) + _auctionTotalHoldingCost
  );
  const _auctionBreakEvenSalePrice = _auctionAllInCost;
  const _auctionTargetSalePrice = _auctionAllInCost + _auctionTp;
  const _auctionWholesaleSalePrice = _auctionWsVal > 0 ? _auctionWsVal : _auctionBreakEvenSalePrice;
  // ─────────────────────────────────────────────────────────────────────────────

  const hasValuation = (decoded?.estimatedValueLow && decoded?.estimatedValueHigh) || spreadCalcs.adjMmr > 0;

  return (
    <div className="h-full bg-background overflow-y-auto">
      {showScanner && (
        <VinScanner onScan={handleScanResult} onClose={() => setShowScanner(false)} />
      )}
      <div className={`max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-8 pb-24 space-y-6 ${decoded ? 'pt-16' : ''}`}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/">
              <Button size="icon" variant="ghost" data-testid="button-back-home">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div className="space-y-1">
              <h1 data-testid="text-appraisal-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
                <Car className="w-6 h-6 text-primary" />
                Appraisal Tool
              </h1>
              <p className="text-sm text-muted-foreground">
                Search by VIN or Make / Model / Year to estimate value
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <Button
              size="sm"
              variant="outline"
              data-testid="button-print-appraisal"
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">Print</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-testid="button-download-pdf"
              onClick={() => {
                const title = decoded
                  ? `${decoded.year || ""} ${decoded.make || ""} ${decoded.model || ""} Appraisal`.trim()
                  : "Vehicle Appraisal";
                document.title = title;
                window.print();
                setTimeout(() => { document.title = "Appraisal Tool | Lead Hunter"; }, 1000);
              }}
            >
              <Download className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">Save PDF</span>
            </Button>
            {decoded && hasValuation && (
              <Button
                size="sm"
                variant="default"
                data-testid="button-save-appraisal"
                onClick={handleSaveAppraisal}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Bookmark className="w-4 h-4 mr-1.5" />}
                <span className="hidden sm:inline">Save</span>
              </Button>
            )}
            <Link href="/saved-appraisals">
              <Button size="sm" variant="ghost" data-testid="button-view-saved-appraisals">
                <Bookmark className="w-4 h-4 mr-1.5" />
                <span className="hidden sm:inline">Saved</span>
              </Button>
            </Link>
            <Button
              size="sm"
              variant="ghost"
              data-testid="button-clear-appraisal"
              onClick={handleClearAppraisal}
              className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
            >
              <Trash2 className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">Clear</span>
            </Button>
          </div>
        </div>

        {prefillApplied && (
          <div data-testid="lead-prefill-banner" className="rounded-lg border border-primary/30 bg-primary/5 overflow-hidden">
            <div className="p-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm">
                <ClipboardCheck className="w-4 h-4 text-primary shrink-0" />
                <span>
                  <span className="font-medium">Sent from Lead Hunter</span>
                  {leadTitle && <span className="text-muted-foreground"> — {leadTitle}</span>}
                  {leadAskingPrice && <span className="text-muted-foreground"> — Asking ${leadAskingPrice.toLocaleString()}</span>}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {leadListingUrl && (
                  <a
                    href={leadListingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="link-view-original-listing"
                  >
                    <Button size="sm" variant="outline" className="text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10">
                      <ExternalLink className="w-3 h-3" />
                      View Original Listing
                    </Button>
                  </a>
                )}
                <Button size="sm" variant="ghost" className="text-xs" onClick={() => {
                  setPrefillApplied(false);
                  setLeadAskingPrice(null);
                  setLeadListingUrl(null);
                  setLeadTitle(null);
                  setLeadPhotos([]);
                  try { sessionStorage.removeItem("lead_listing_photos"); } catch {}
                }}>
                  <X className="w-3 h-3 mr-1" /> Dismiss
                </Button>
              </div>
            </div>
            {leadPhotos.length > 0 && (
              <div className="border-t border-primary/20 px-3 py-2">
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                  {leadPhotos.map((src, i) => (
                    <a key={i} href={src} target="_blank" rel="noopener noreferrer" className="shrink-0">
                      <img
                        src={src}
                        alt={`Listing photo ${i + 1}`}
                        className="h-20 w-28 object-cover rounded border border-primary/20 hover:opacity-80 transition-opacity"
                        data-testid={`lead-photo-${i}`}
                        onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                      />
                    </a>
                  ))}
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">{leadPhotos.length} listing photo{leadPhotos.length !== 1 ? "s" : ""} — click any to open full size</p>
              </div>
            )}
          </div>
        )}

        {guardrail && guardrail.riskFactor !== "LOW" && (
          <div data-testid="guardrail-banner" className={`rounded-lg border p-4 space-y-3 ${
            guardrail.riskFactor === "CRITICAL" ? "border-red-500/60 bg-red-500/10" :
            guardrail.riskFactor === "HIGH" ? "border-orange-500/60 bg-orange-500/10" :
            guardrail.riskFactor === "ELEVATED" ? "border-amber-500/60 bg-amber-500/10" :
            "border-yellow-500/40 bg-yellow-500/5"
          }`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldAlert className={`w-5 h-5 shrink-0 ${
                  guardrail.riskFactor === "CRITICAL" ? "text-red-400" :
                  guardrail.riskFactor === "HIGH" ? "text-orange-400" :
                  "text-amber-400"
                }`} />
                <span className="font-bold text-sm tracking-wide">
                  {guardrail.isTier3 ? "TIER 3 — CASH / WHOLESALE ONLY" : "HIGH-MILEAGE ADVISORY"}
                </span>
              </div>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-full uppercase tracking-widest ${
                guardrail.riskFactor === "CRITICAL" ? "bg-red-500/20 text-red-400 border border-red-500/40" :
                guardrail.riskFactor === "HIGH" ? "bg-orange-500/20 text-orange-400 border border-orange-500/40" :
                guardrail.riskFactor === "ELEVATED" ? "bg-amber-500/20 text-amber-400 border border-amber-500/40" :
                "bg-yellow-500/20 text-yellow-400 border border-yellow-500/40"
              }`} data-testid="badge-risk-factor">
                ⚡ RISK: {guardrail.riskFactor}
              </span>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {guardrail.isHighMileage && (
                <span className="flex items-center gap-1 text-red-400">
                  <Gauge className="w-3.5 h-3.5" />
                  {guardrail.mileageNum.toLocaleString()} mi — exceeds 150K threshold
                </span>
              )}
              {guardrail.isOld && (
                <span className="flex items-center gap-1 text-orange-400">
                  <Calendar className="w-3.5 h-3.5" />
                  {guardrail.vehicleAge} years old — exceeds 15-year threshold
                </span>
              )}
            </div>

            {guardrail.roughTradeIn !== null && guardrail.roughTradeIn > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-1">
                <div className="rounded-md border border-muted/40 bg-muted/20 px-3 py-2.5">
                  <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-0.5">Rough Trade-In</div>
                  <div className="font-bold text-muted-foreground text-lg" data-testid="text-rough-trade-in">
                    ${guardrail.roughTradeIn.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">MMR × 20% — aged/high-mile floor</div>
                </div>
                {guardrail.safeBuy !== null && (
                  <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5">
                    <div className="text-[10px] uppercase tracking-widest text-emerald-400 font-semibold mb-0.5">✅ Safe Buy (Max Offer)</div>
                    <div className="font-bold text-emerald-400 text-lg" data-testid="text-safe-buy">
                      ${guardrail.safeBuy.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">Trade-In + $500 — never exceed this on Tier 3</div>
                  </div>
                )}
                {guardrail.mmr > 0 && (
                  <div className="rounded-md border border-muted/30 bg-muted/10 px-3 py-2.5">
                    <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-semibold mb-0.5">Optimistic Ceiling (MMR)</div>
                    <div className="font-bold text-muted-foreground text-lg" data-testid="text-guardrail-mmr">
                      ${guardrail.mmr.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">Do not anchor offers to MMR on aged/high-mile units</div>
                  </div>
                )}
              </div>
            )}

            {guardrail.algorithmBloat && (
              <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs text-red-400">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">⚠️ ALGORITHM BLOAT — </span>
                  MMR (${guardrail.mmr.toLocaleString()}) is more than 2× the Rough Trade-In (${guardrail.roughTradeIn?.toLocaleString()}). The algorithm is pulling clean low-mileage auction comps that do not represent this aged/high-mile unit. Trust the Safe Buy ceiling of ${guardrail.safeBuy?.toLocaleString()}, not the MMR.
                </div>
              </div>
            )}
          </div>
        )}

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-6">
            <Tabs value={searchTab} onValueChange={setSearchTab}>
              <TabsList className="w-full" data-testid="tabs-search-mode">
                <TabsTrigger value="vin" className="flex-1 gap-1.5" data-testid="tab-vin-search">
                  <Hash className="w-3.5 h-3.5" />
                  VIN Search
                </TabsTrigger>
                <TabsTrigger value="mmy" className="flex-1 gap-1.5" data-testid="tab-mmy-search">
                  <Car className="w-3.5 h-3.5" />
                  Make / Model / Year
                </TabsTrigger>
              </TabsList>

              <TabsContent value="vin" className="mt-4 space-y-3">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Vehicle Identification Number (VIN)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      data-testid="input-vin"
                      placeholder="Enter 17-character VIN"
                      value={vinInput}
                      onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                      onKeyDown={handleKeyDown}
                      className="pl-9 font-mono text-sm tracking-wider"
                      maxLength={17}
                      disabled={decodeMutation.isPending}
                    />
                  </div>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => setShowScanner(true)}
                    disabled={decodeMutation.isPending}
                    className="lg:hidden"
                    data-testid="button-scan-vin"
                  >
                    <Camera className="w-4 h-4" />
                  </Button>
                  <Button
                    data-testid="button-decode-vin"
                    onClick={handleDecode}
                    disabled={decodeMutation.isPending}
                  >
                    {decodeMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{decodeMutation.isPending ? "Decoding..." : "Decode VIN"}</span>
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="mmy" className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Year
                    </label>
                    <Select value={mmyYear} onValueChange={setMmyYear} disabled={mmyMutation.isPending}>
                      <SelectTrigger className="h-11 text-sm" data-testid="input-mmy-year">
                        <SelectValue placeholder="Year" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {VEHICLE_YEARS.map(y => (
                          <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Make
                    </label>
                    <Select value={mmyMake} onValueChange={setMmyMake} disabled={mmyMutation.isPending}>
                      <SelectTrigger className="h-11 text-sm" data-testid="input-mmy-make">
                        <SelectValue placeholder="Make" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {VEHICLE_MAKES.map(m => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Model
                    </label>
                    <Select value={mmyModel} onValueChange={setMmyModel} disabled={mmyMutation.isPending || !mmyMake}>
                      <SelectTrigger className={`h-11 text-sm ${!mmyMake ? "opacity-50" : ""}`} data-testid="input-mmy-model">
                        <SelectValue placeholder={mmyMake ? "Select model" : "Select make first"} />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {getModelsForMake(mmyMake).map(m => (
                          <SelectItem key={m} value={m}>{m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <div className="flex-1 space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Trim (optional)
                    </label>
                    {getTrimsForModel(mmyModel).length > 0 ? (
                      <Select
                        value={mmyTrim || "__none__"}
                        onValueChange={v => setMmyTrim(v === "__none__" ? "" : v)}
                        disabled={mmyMutation.isPending || !mmyModel}
                      >
                        <SelectTrigger className="h-11 text-sm" data-testid="input-mmy-trim">
                          <SelectValue placeholder="Trim (optional)" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          <SelectItem value="__none__">— No trim / Unknown —</SelectItem>
                          {getTrimsForModel(mmyModel).map(t => (
                            <SelectItem key={t} value={t}>{t}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="relative">
                        <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <Input
                          data-testid="input-mmy-trim"
                          placeholder="e.g. SE, XLE, Limited"
                          value={mmyTrim}
                          onChange={(e) => setMmyTrim(e.target.value)}
                          onKeyDown={handleMmyKeyDown}
                          className="pl-9 text-sm"
                          disabled={mmyMutation.isPending}
                        />
                      </div>
                    )}
                    {mmyModel && getTrimsForModel(mmyModel).length > 0 && (
                      <p className="text-[10px] text-emerald-400/70">
                        ✓ {getTrimsForModel(mmyModel).length} verified trims
                      </p>
                    )}
                  </div>
                  <div className="flex items-end">
                    <Button
                      data-testid="button-mmy-search"
                      onClick={handleMmySearch}
                      disabled={mmyMutation.isPending}
                    >
                      {mmyMutation.isPending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                      <span>{mmyMutation.isPending ? "Looking up..." : "Search"}</span>
                    </Button>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Odometer (optional)
                </label>
                <div className="relative">
                  <Gauge className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-testid="input-mileage"
                    placeholder="e.g. 85000"
                    value={mileageInput}
                    onChange={(e) => setMileageInput(e.target.value.replace(/[^0-9]/g, ""))}
                    onKeyDown={searchTab === "vin" ? handleKeyDown : handleMmyKeyDown}
                    className="pl-9 text-sm"
                    disabled={decodeMutation.isPending || mmyMutation.isPending}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Actual odometer reading. If blank, estimates ~12k/yr.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Condition Grade
                </label>
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    <Input
                      data-testid="input-condition-grade"
                      type="number"
                      min="1.0"
                      max="5.0"
                      step="0.1"
                      value={conditionGrade}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "") { setConditionGrade(""); return; }
                        const num = parseFloat(val);
                        if (!isNaN(num) && num >= 0 && num <= 6) setConditionGrade(val);
                      }}
                      onBlur={() => {
                        const num = parseFloat(conditionGrade);
                        if (isNaN(num) || num < 1) setConditionGrade("1.0");
                        else if (num > 5) setConditionGrade("5.0");
                        else setConditionGrade(Math.round(num * 10) / 10 + "");
                      }}
                      disabled={decodeMutation.isPending || mmyMutation.isPending}
                      className="w-20 text-center font-mono"
                    />
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {parseFloat(conditionGrade) <= 1.5 ? "Rough" :
                       parseFloat(conditionGrade) <= 2.5 ? "Below Avg" :
                       parseFloat(conditionGrade) <= 3.5 ? "Average" :
                       parseFloat(conditionGrade) <= 4.5 ? "Clean" : "Outstanding"}
                    </span>
                  </div>
                  <input
                    data-testid="slider-condition-grade"
                    type="range"
                    min="1.0"
                    max="5.0"
                    step="0.1"
                    value={conditionGrade || "3.0"}
                    onChange={(e) => setConditionGrade(e.target.value)}
                    disabled={decodeMutation.isPending || mmyMutation.isPending}
                    className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
                  />
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>1.0 Rough</span>
                    <span>2.0</span>
                    <span>3.0 Avg</span>
                    <span>4.0</span>
                    <span>5.0 Outstanding</span>
                  </div>
                </div>
              </div>
            </div>

            <div className={`space-y-5 transition-opacity duration-300 ${decoded ? "opacity-100" : "opacity-40"}`}>
              <div className="flex items-center gap-2 pb-1 border-b">
                <span className="text-sm font-medium">Vehicle Identification</span>
                {decoded && (
                  <span className="text-xs text-muted-foreground">
                    VIN: {decoded.vin}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {primaryFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
                      value={field.value}
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? "N/A" : "Awaiting decode"}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pb-1 border-b">
                <span className="text-sm font-medium">Powertrain</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {engineFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
                      value={field.value}
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? "N/A" : "Awaiting decode"}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pb-1 border-b">
                <span className="text-sm font-medium">Additional Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {additionalFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
                      value={field.value}
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? "N/A" : "Awaiting decode"}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pb-1 border-b">
                <DollarSign className="w-4 h-4 text-green-500" />
                <span className="text-sm font-medium">MMR-Style Valuation</span>
              </div>

              {decoded && hasValuation && (() => {
                const verdictSignals = {
                  velocityScore:     velocityData?.velocityScore || 5,
                  strategyColor:     strategyMapData?.strategy   || "YELLOW",
                  hasCriticalRecall: (recallApiData?.criticalCount || 0) > 0,
                  riskFactor:        guardrail?.riskFactor || "LOW",
                  confidenceLevel:   dataConfidence?.level || "MEDIUM",
                  netProfit:         spreadCalcs?.netProfit || 0,
                };
                let verdict: "BUY" | "CONSIDER" | "PASS" | "CAUTION";
                let verdictColor: string;
                let verdictReason: string;
                if (verdictSignals.hasCriticalRecall) {
                  verdict = "CAUTION"; verdictColor = "border-red-500/40 bg-red-500/10";
                  verdictReason = "Critical open recall — verify completion before bidding";
                } else if (verdictSignals.riskFactor === "CRITICAL" || verdictSignals.riskFactor === "HIGH") {
                  verdict = "CAUTION"; verdictColor = "border-red-500/40 bg-red-500/10";
                  verdictReason = "High risk vehicle — cash/wholesale buyers only";
                } else if (verdictSignals.strategyColor === "RED" || verdictSignals.netProfit < 500) {
                  verdict = "PASS"; verdictColor = "border-red-500/30 bg-red-500/5";
                  verdictReason = "Numbers don't work at current price";
                } else if (verdictSignals.strategyColor === "GREEN" && verdictSignals.netProfit >= 2000 && verdictSignals.velocityScore >= 6) {
                  verdict = "BUY"; verdictColor = "border-emerald-500/40 bg-emerald-500/10";
                  verdictReason = "Strong deal — good margins and fast-moving";
                } else {
                  verdict = "CONSIDER"; verdictColor = "border-amber-500/30 bg-amber-500/10";
                  verdictReason = "Viable deal — negotiate if possible";
                }
                return (
                  <div className={`rounded-lg border p-3 mb-4 ${verdictColor}`} data-testid="section-deal-verdict">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <span className={`text-2xl font-black tracking-tight ${verdict === "BUY" ? "text-emerald-400" : verdict === "CONSIDER" ? "text-amber-400" : verdict === "PASS" ? "text-red-400" : "text-red-300"}`} data-testid="text-deal-verdict">
                          {verdict === "BUY" ? "🎯 BUY" : verdict === "CONSIDER" ? "👀 CONSIDER" : verdict === "PASS" ? "❌ PASS" : "⚠ CAUTION"}
                        </span>
                        <div>
                          <p className="text-sm text-muted-foreground">{verdictReason}</p>
                          <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground flex-wrap">
                            {verdictSignals.netProfit > 0 && (
                              <span className={verdictSignals.netProfit >= 2000 ? "text-emerald-400" : verdictSignals.netProfit >= 1000 ? "text-amber-400" : "text-red-400"}>
                                Est. profit: ${verdictSignals.netProfit.toLocaleString()}
                              </span>
                            )}
                            <span>Velocity: {verdictSignals.velocityScore}/10</span>
                            <span className={verdictSignals.confidenceLevel === "HIGH" ? "text-emerald-400" : verdictSignals.confidenceLevel === "MEDIUM" ? "text-amber-400" : "text-red-400"}>
                              {verdictSignals.confidenceLevel} confidence
                            </span>
                          </div>
                        </div>
                      </div>
                      {spreadCalcs?.maxBid > 0 && (
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-muted-foreground">Max Bid</div>
                          <div className="text-xl font-bold font-mono text-primary">${spreadCalcs.maxBid.toLocaleString()}</div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {leadAskingPrice && decoded && hasValuation && (() => {
                const wholesale = effectiveValues.wholesale || 0;
                const spread = leadAskingPrice - wholesale;
                const spreadPct = wholesale > 0 ? Math.round((spread / wholesale) * 100) : 0;
                const isGoodDeal = spread < 0;
                const isFairDeal = spreadPct >= 0 && spreadPct <= 15;
                return (
                  <div data-testid="lead-price-comparison" className={`rounded-lg border-2 p-4 space-y-2 ${isGoodDeal ? "border-emerald-500/50 bg-emerald-500/5" : isFairDeal ? "border-amber-500/50 bg-amber-500/5" : "border-red-500/30 bg-red-500/5"}`}>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Tag className="w-4 h-4 text-muted-foreground" />
                        <span className="text-sm font-medium">Lead Hunter Price Analysis</span>
                      </div>
                      {leadListingUrl && (
                        <a href={leadListingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80">
                          View Listing <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    {leadTitle && <p className="text-xs text-muted-foreground truncate">{leadTitle}</p>}
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Asking Price</p>
                        <p className="text-base font-bold" data-testid="text-asking-price">${leadAskingPrice.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Wholesale</p>
                        <p className="text-base font-bold text-amber-500">${wholesale.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Spread</p>
                        <p className={`text-base font-bold ${isGoodDeal ? "text-emerald-500" : isFairDeal ? "text-amber-500" : "text-red-500"}`} data-testid="text-spread">
                          {spread >= 0 ? "+" : "-"}${Math.abs(spread).toLocaleString()} ({spreadPct >= 0 ? "+" : ""}{spreadPct}%)
                        </p>
                      </div>
                    </div>
                    <p className={`text-xs font-medium ${isGoodDeal ? "text-emerald-400" : isFairDeal ? "text-amber-400" : "text-red-400"}`}>
                      {isGoodDeal ? "Below wholesale — strong buy opportunity" : isFairDeal ? "Near wholesale — reasonable deal" : spreadPct <= 30 ? "Above wholesale — negotiate down" : "Significantly above wholesale — overpriced"}
                    </p>
                  </div>
                );
              })()}

              {hasValuation ? (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground font-medium">ADJ MMR ($)</label>
                    <div className="relative max-w-sm">
                      <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                      <Input
                        data-testid="input-spread-adj-mmr"
                        placeholder="Enter Adjusted MMR"
                        value={spreadAdjMmr}
                        onChange={(e) => setSpreadAdjMmr(e.target.value.replace(/[^0-9.]/g, ""))}
                        className="pl-9 text-lg h-11 font-semibold border-cyan-500/30 focus:border-cyan-500"
                      />
                    </div>
                    {spreadCalcs.adjMmr > 0 && spreadCalcs.landedCost > 0 && (
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[10px] text-muted-foreground">Market Buffer:</span>
                        <span data-testid="text-spread-market-buffer" className={`text-xs font-bold ${(spreadCalcs.marketBuffer ?? 0) >= 0 ? "text-green-400" : "text-red-400"}`}>
                          {(spreadCalcs.marketBuffer ?? 0) >= 0 ? "+" : "-"}${Math.abs(spreadCalcs.marketBuffer ?? 0).toLocaleString()}
                        </span>
                      </div>
                    )}
                    {spreadCalcs.adjMmr > 0 && totalRepairDeductions > 0 && (
                      <div className="flex items-start gap-2 p-2.5 rounded border border-amber-500/30 bg-amber-500/10 mt-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-300">
                          <span className="font-bold">Double-count warning:</span>{" "}Your ADJ MMR may already reflect this vehicle's condition. Condition deductions below will reduce your ADJ MMR further. Clear condition items if your ADJ MMR already accounts for them.
                        </div>
                      </div>
                    )}
                    {spreadCalcs.adjMmr > 0 && checkedItems.size > 0 && (
                      <button
                        onClick={() => setCheckedItems(new Set())}
                        className="text-xs text-amber-400 hover:underline flex items-center gap-1 mt-1"
                        data-testid="button-clear-condition-items"
                      >
                        <X className="w-3 h-3" />
                        Clear {checkedItems.size} condition item(s)
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Wholesale (Auction)
                      </label>
                      <div
                        data-testid="text-value-wholesale"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-amber-500"
                      >
                        ${effectiveValues.wholesale.toLocaleString()}
                      </div>
                      {dataConfidence.level !== "HIGH" && effectiveValues.wholesale > 0 && (
                        <div className="text-[10px] text-muted-foreground">
                          {dataConfidence.level === "LOW"
                            ? `Range: $${(Math.round(effectiveValues.wholesale * 0.85 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.wholesale * 1.15 / 100) * 100).toLocaleString()}`
                            : `Range: $${(Math.round(effectiveValues.wholesale * 0.92 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.wholesale * 1.08 / 100) * 100).toLocaleString()}`}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Private Party
                      </label>
                      <div
                        data-testid="text-value-private"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-green-500"
                      >
                        ${effectiveValues.privateParty.toLocaleString()}
                      </div>
                      {dataConfidence.level !== "HIGH" && effectiveValues.privateParty > 0 && (
                        <div className="text-[10px] text-muted-foreground">
                          {dataConfidence.level === "LOW"
                            ? `Range: $${(Math.round(effectiveValues.privateParty * 0.85 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.privateParty * 1.15 / 100) * 100).toLocaleString()}`
                            : `Range: $${(Math.round(effectiveValues.privateParty * 0.92 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.privateParty * 1.08 / 100) * 100).toLocaleString()}`}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Dealer Retail
                      </label>
                      <div
                        data-testid="text-value-retail"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-blue-500"
                      >
                        ${effectiveValues.retail.toLocaleString()}
                      </div>
                      {dataConfidence.level !== "HIGH" && effectiveValues.retail > 0 && (
                        <div className="text-[10px] text-muted-foreground">
                          {dataConfidence.level === "LOW"
                            ? `Range: $${(Math.round(effectiveValues.retail * 0.85 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.retail * 1.15 / 100) * 100).toLocaleString()}`
                            : `Range: $${(Math.round(effectiveValues.retail * 0.92 / 100) * 100).toLocaleString()} – $${(Math.round(effectiveValues.retail * 1.08 / 100) * 100).toLocaleString()}`}
                        </div>
                      )}
                    </div>
                  </div>
                  {dataConfidence.level === "LOW" && (
                    <div className="flex items-center gap-1.5 p-2 rounded border border-amber-500/30 bg-amber-500/10">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-xs text-amber-300">Low confidence estimate — decode a VIN for a more accurate valuation</span>
                    </div>
                  )}
                  {(totalRepairDeductions > 0 || historyDeductions.totalPct > 0 || reliabilityReconTotal > 0 || recallDeduction > 0) && (
                    <div className="rounded border border-border bg-muted/10 p-2.5 space-y-1.5 mt-2" data-testid="section-deduction-summary">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">All Deductions Applied</span>
                        <span className="text-xs font-bold text-red-400 font-mono">
                          -${(totalRepairDeductions + (historyDeductions.totalPct / 100 * (effectiveValues.wholesale || 0)) + reliabilityReconTotal + recallDeduction).toLocaleString()} total
                        </span>
                      </div>
                      <div className="space-y-1">
                        {historyDeductions.totalPct > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">History ({historyDeductions.totalPct}%)</span>
                            <span className="text-red-400 font-mono">-${Math.round(historyDeductions.totalPct / 100 * (effectiveValues.wholesale || 0)).toLocaleString()}</span>
                          </div>
                        )}
                        {totalRepairDeductions > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Condition repairs ({checkedItems.size} items)</span>
                            <span className="text-red-400 font-mono">-${totalRepairDeductions.toLocaleString()}</span>
                          </div>
                        )}
                        {reliabilityReconTotal > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Reliability recon</span>
                            <span className="text-red-400 font-mono">-${reliabilityReconTotal.toLocaleString()}</span>
                          </div>
                        )}
                        {recallDeduction > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground flex items-center gap-1"><AlertTriangle className="w-3 h-3 text-red-400" />Open recalls</span>
                            <span className="text-red-400 font-mono">-${recallDeduction.toLocaleString()}</span>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center border-t border-border pt-1.5">
                        <div>
                          <div className="text-[10px] text-muted-foreground">Adj Wholesale</div>
                          <div className="text-sm font-bold font-mono text-amber-400">${(adjustedLow || 0).toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground">Adj Private</div>
                          <div className="text-sm font-bold font-mono text-emerald-400">${(adjustedHigh || 0).toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground">Adj Retail</div>
                          <div className="text-sm font-bold font-mono text-blue-400">${(adjustedRetail || 0).toLocaleString()}</div>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                    <span data-testid="text-valuation-source" className={`flex items-center gap-1 px-2 py-0.5 rounded-full border ${effectiveValues.source === "ADJ MMR" ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-400" : "border-muted/30 bg-muted/10"}`}>
                      {effectiveValues.source === "ADJ MMR" ? <Activity className="w-3 h-3" /> : <Info className="w-3 h-3" />}
                      <span className="font-medium">{effectiveValues.source === "ADJ MMR" ? "Anchored to ADJ MMR" : "AI Estimate"}</span>
                      {effectiveValues.source === "ADJ MMR" && <span className="text-muted-foreground">(WS×1.18=PP, WS×1.35=RT)</span>}
                    </span>
                    {decoded && (
                      <>
                        <span data-testid="text-condition-grade-display" className="flex items-center gap-1">
                          Grade: <span className="font-medium text-foreground">{decoded.conditionGrade}/5</span>
                        </span>
                        <span className="flex items-center gap-1">
                          Miles: <span className="font-medium text-foreground">{decoded.mileageIsActual ? "" : "~"}{(decoded.mileageUsed || 0).toLocaleString()} {decoded.mileageIsActual ? "(actual)" : "(est.)"}</span>
                        </span>
                      </>
                    )}
                  </div>
                  {decoded!.valuationNote && (
                    <p data-testid="text-valuation-note" className="text-xs text-muted-foreground italic">
                      {decoded!.valuationNote}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Wholesale = auction/trade-in value. Private Party = owner-to-buyer sale. Dealer Retail = lot price with markup + reconditioning.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground font-medium">ADJ MMR ($)</label>
                    <div className="relative max-w-sm">
                      <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-400" />
                      <Input
                        data-testid="input-spread-adj-mmr-empty"
                        placeholder="Enter Adjusted MMR"
                        value={spreadAdjMmr}
                        onChange={(e) => setSpreadAdjMmr(e.target.value.replace(/[^0-9.]/g, ""))}
                        className="pl-9 text-lg h-11 font-semibold border-cyan-500/30 focus:border-cyan-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Wholesale (Auction)
                      </label>
                      <Input
                        value=""
                        readOnly
                        className="bg-muted/50 cursor-default"
                        placeholder={decoded ? (decodeMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Private Party
                      </label>
                      <Input
                        value=""
                        readOnly
                        className="bg-muted/50 cursor-default"
                        placeholder={decoded ? (decodeMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Dealer Retail
                      </label>
                      <Input
                        value=""
                        readOnly
                        className="bg-muted/50 cursor-default"
                        placeholder={decoded ? (decodeMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>

        {hasValuation && decoded?.make && decoded?.model && (
          <AuctionCompsSection make={decoded.make} model={decoded.model} year={decoded.year || undefined} />
        )}

        {/* Recall & Safety Card — fetches live from NHTSA via our API */}
        {decoded?.make && decoded?.model && decoded?.year && (
          <RecallCard
            recallCount={recallApiData?.totalCount || 0}
            recallOpenCount={recallApiData?.openCount || 0}
            recallCriticalCount={recallApiData?.criticalCount || 0}
            recallCompletedCount={recallApiData?.completedCount || 0}
            recallSummary={recallApiData?.recalls ? JSON.stringify(recallApiData.recalls.slice(0, 10)) : null}
            recallCheckedAt={recallApiData?.checkedAt || null}
            recallMmrImpact={recallDeduction}
            hasCriticalRecall={recallApiData?.hasCritical === true}
            loading={recallApiLoading}
          />
        )}

        {decoded && (
          <>
            <Card className="overflow-visible" data-testid="card-depreciation">
              <div className="p-4 sm:p-6 space-y-5">
                <div className="flex items-center gap-2 pb-1 border-b">
                  <TrendingDown className="w-4 h-4 text-orange-400" />
                  <span className="text-sm font-semibold text-orange-400">MSRP-Anchored Depreciation</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground font-medium">Original MSRP ($)</label>
                    <div className="relative">
                      <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      {msrpLoading ? (
                        <div className="flex items-center gap-2 h-9 px-3 pl-8 rounded-md border bg-muted/50 text-sm text-muted-foreground">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Looking up MSRP...</span>
                        </div>
                      ) : (
                        <Input
                          data-testid="input-msrp"
                          placeholder="Enter or auto-populated"
                          value={msrpOverride}
                          onChange={(e) => {
                            setMsrpOverride(e.target.value.replace(/[^0-9.]/g, ""));
                            if (msrpSource && !e.target.value.replace(/[^0-9.]/g, "").length) {
                              setMsrpSource("");
                            } else if (msrpSource && msrpSource !== "Manual Override") {
                              setMsrpSource("Manual Override");
                            }
                          }}
                          className="pl-8 text-sm h-9"
                        />
                      )}
                    </div>
                    {msrpSource && (
                      <div className={`flex items-center gap-1 text-[10px] ${msrpSource.startsWith("Google") ? "text-blue-400" : "text-muted-foreground"}`} data-testid="text-msrp-source">
                        {msrpSource.startsWith("Google") ? (
                          <Search className="w-3 h-3 shrink-0" title={`MSRP Source: ${msrpSource}`} />
                        ) : (
                          <Info className="w-3 h-3 shrink-0 cursor-help" title={`MSRP Source: ${msrpSource}`} />
                        )}
                        <span>{msrpSource.startsWith("Google") ? "Sourced from Google" : `Source: ${msrpSource}`}</span>
                      </div>
                    )}
                    {msrpSource === "VIN Decode (NHTSA)" && (
                      <div className="flex items-start gap-1.5 mt-1.5">
                        <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <p className="text-[10px] text-amber-300">
                          Base model MSRP only — does not include option packages. For loaded trims (Lariat 501A, TRD Pro, Rubicon etc) override with the actual window sticker MSRP for accurate depreciation curves.
                        </p>
                      </div>
                    )}
                    {msrpSource === "VIN Decode (NHTSA)" && decoded && (
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(`${decoded?.year} ${decoded?.make} ${decoded?.model} ${decoded?.trim || ""} window sticker MSRP`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-primary hover:underline flex items-center gap-0.5 mt-1"
                        data-testid="link-find-window-sticker"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Find window sticker MSRP
                      </a>
                    )}
                    {!msrpSource && !msrpLoading && (
                      <p className="text-[10px] text-muted-foreground">Enter the original MSRP when new</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground font-medium">Value Breakdown</label>
                    <div data-testid="text-current-market-value" className="rounded-md border bg-muted/50 px-3 py-2 text-xs space-y-1">
                      <div className="flex justify-between"><span className="text-red-400">Wholesale Floor</span><span className="font-bold text-red-400">{depreciationData?.nowWholesale ? `$${depreciationData.nowWholesale.toLocaleString()}` : "—"}</span></div>
                      <div className="flex justify-between"><span className="text-amber-400">Retail Reality</span><span className="font-bold text-amber-400">{depreciationData?.nowRetail ? `$${depreciationData.nowRetail.toLocaleString()}` : "—"}</span></div>
                      <div className="flex justify-between"><span className="text-emerald-400">Intrinsic AI Value</span><span className="font-bold text-emerald-400">{depreciationData?.nowIntrinsic ? `$${depreciationData.nowIntrinsic.toLocaleString()}` : "—"}</span></div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 py-2">
                  <label className="flex items-center gap-2 cursor-pointer" data-testid="toggle-one-owner">
                    <input type="checkbox" checked={depIsOneOwner} onChange={(e) => setDepIsOneOwner(e.target.checked)} className="rounded border-gray-600 bg-gray-800 text-emerald-500 focus:ring-emerald-500/30 w-4 h-4" />
                    <span className={`text-xs font-medium ${depIsOneOwner ? "text-emerald-400" : "text-muted-foreground"}`}>1-Owner (+5%)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer" data-testid="toggle-accident">
                    <input type="checkbox" checked={depHasAccident} onChange={(e) => setDepHasAccident(e.target.checked)} className="rounded border-gray-600 bg-gray-800 text-red-500 focus:ring-red-500/30 w-4 h-4" />
                    <span className={`text-xs font-medium ${depHasAccident ? "text-red-400" : "text-muted-foreground"}`}>Accident History (-15%)</span>
                  </label>
                  {depreciationData?.activeModifiers && depreciationData.activeModifiers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 ml-auto">
                      {depreciationData.activeModifiers.map((mod: string) => (
                        <span key={mod} className="text-[10px] px-2 py-0.5 rounded-full bg-muted/50 border border-white/10 text-muted-foreground">{mod}</span>
                      ))}
                    </div>
                  )}
                </div>

                {depreciationData && parsedMsrp > 0 && (
                  <>
                    {depreciationData.hasMarketValue && <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-8 py-3">
                      <div className="relative flex items-center justify-center" data-testid="retained-value-dial">
                        <svg viewBox="0 0 120 120" className="w-32 h-32">
                          <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="8" className="text-muted/30" />
                          <circle
                            cx="60" cy="60" r="52"
                            fill="none"
                            strokeWidth="8"
                            strokeLinecap="round"
                            strokeDasharray={`${Math.min(depreciationData.retainedPct, 100) * 3.267} 326.7`}
                            strokeDashoffset="0"
                            transform="rotate(-90 60 60)"
                            className={depreciationData.retainedPct >= 70 ? "stroke-green-400" : depreciationData.retainedPct >= 40 ? "stroke-amber-400" : depreciationData.retainedPct >= 20 ? "stroke-orange-400" : "stroke-blue-400"}
                          />
                          <text x="60" y="54" textAnchor="middle" className="fill-foreground text-xl font-bold" style={{ fontSize: '22px' }}>
                            {depreciationData.retainedPct.toFixed(1)}%
                          </text>
                          <text x="60" y="72" textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: '9px' }}>
                            RETAINED
                          </text>
                        </svg>
                      </div>
                      <div className="flex-1 space-y-2 text-center sm:text-left">
                        <div>
                          <span className="text-xs text-muted-foreground uppercase tracking-wider">Total Depreciation from New</span>
                          <div data-testid="text-dep-from-new" className={`text-2xl font-bold ${depreciationData.depFromNew !== null && depreciationData.depFromNew >= 0 ? "text-green-400" : "text-red-400"}`}>
                            {depreciationData.depFromNew !== null
                              ? depreciationData.depFromNew >= 0
                                ? `+$${depreciationData.depFromNew.toLocaleString()}`
                                : `-$${Math.abs(depreciationData.depFromNew).toLocaleString()}`
                              : "—"}
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          MSRP ${parsedMsrp.toLocaleString()} → Current ${depreciationData.currentMarketValue > 0 ? `$${depreciationData.currentMarketValue.toLocaleString()}` : "N/A"} ({depreciationData.vehicleAge} years)
                        </div>
                        {depreciationData.visualFlag && (
                          <div data-testid="depreciation-flag" className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${depreciationData.visualFlag.color} ${depreciationData.visualFlag.color.includes("blue") ? "bg-blue-500/10 border-blue-500/20" : "bg-amber-500/10 border-amber-500/20"}`}>
                            <Activity className="w-3 h-3" />
                            {depreciationData.visualFlag.label}
                          </div>
                        )}
                      </div>
                    </div>}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Depreciation Timeline</span>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-emerald-500" /><span className="text-[10px] text-muted-foreground">Intrinsic AI</span></div>
                          <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-red-400 opacity-50" /><span className="text-[10px] text-muted-foreground">Wholesale</span></div>
                          <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-amber-400 opacity-50" /><span className="text-[10px] text-muted-foreground">Retail</span></div>
                          {depreciationData.retailScatter.length > 0 && (
                            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-slate-400" /><span className="text-[10px] text-muted-foreground">Retail Asking (not sold prices)</span></div>
                          )}
                        </div>
                      </div>
                      <div className="h-80 w-full" data-testid="depreciation-chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart data={depreciationData.curveData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                            <defs>
                              <linearGradient id="valueGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#22c55e" stopOpacity={0.25} />
                                <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                              </linearGradient>
                              <linearGradient id="wsFloorGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.1} />
                                <stop offset="95%" stopColor="#ef4444" stopOpacity={0.01} />
                              </linearGradient>
                              <linearGradient id="rtRealGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.08} />
                                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.01} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis
                              dataKey="year"
                              tick={{ fill: '#888', fontSize: 11 }}
                              tickLine={false}
                              axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                            />
                            <YAxis
                              tick={{ fill: '#22c55e', fontSize: 10 }}
                              tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`}
                              tickLine={false}
                              axisLine={{ stroke: 'rgba(34,197,94,0.2)' }}
                              width={50}
                            />
                            <Tooltip
                              content={({ active, payload, label }: any) => {
                                if (!active || !payload?.length) return null;
                                const ws = payload.find((p: any) => p.dataKey === "wholesaleFloor")?.value as number | undefined;
                                const rt = payload.find((p: any) => p.dataKey === "retailReality")?.value as number | undefined;
                                const ai = payload.find((p: any) => p.dataKey === "intrinsicAI")?.value as number | undefined;
                                return (
                                  <div className="bg-[#1a1a2e] border border-white/10 rounded-lg px-3 py-2.5 text-xs space-y-1.5" data-testid="chart-tooltip">
                                    <div className="font-semibold text-white">Year {label}</div>
                                    {ws != null && <div className="flex justify-between gap-6"><span className="text-red-400">Wholesale Floor</span><span className="text-red-400 font-bold">${ws.toLocaleString()}</span></div>}
                                    {ai != null && <div className="flex justify-between gap-6"><span className="text-emerald-400">Intrinsic AI Value</span><span className="text-emerald-400 font-bold">${ai.toLocaleString()}</span></div>}
                                    {rt != null && <div className="flex justify-between gap-6"><span className="text-amber-400">Retail Reality</span><span className="text-amber-400 font-bold">${rt.toLocaleString()}</span></div>}
                                    {ai != null && <div className="flex justify-between gap-6 border-t border-white/10 pt-1"><span className="text-muted-foreground">% of MSRP</span><span className="font-semibold">{((ai / parsedMsrp) * 100).toFixed(1)}%</span></div>}
                                  </div>
                                );
                              }}
                            />
                            <ReferenceLine x={new Date().getFullYear()} stroke="#22d3ee" strokeDasharray="4 4" label={{ value: "NOW", position: "top", fill: "#22d3ee", fontSize: 10 }} />
                            {depreciationData.analogFloor > Math.round(parsedMsrp * 0.05) && (
                              <ReferenceLine y={depreciationData.analogFloor} stroke="#60a5fa" strokeDasharray="8 4" strokeWidth={1} label={{ value: `Analog Floor $${(depreciationData.analogFloor / 1000).toFixed(1)}k`, position: "right", fill: "#60a5fa", fontSize: 9 }} />
                            )}
                            <Area type="monotone" dataKey="retailReality" stroke="#f59e0b" fill="url(#rtRealGrad)" strokeWidth={1} strokeDasharray="4 2" strokeOpacity={0.5} dot={false} name="Retail Reality" />
                            <Area type="monotone" dataKey="wholesaleFloor" stroke="#ef4444" fill="url(#wsFloorGrad)" strokeWidth={1} strokeDasharray="4 2" strokeOpacity={0.5} dot={false} name="Wholesale Floor" />
                            <Area type="monotone" dataKey="intrinsicAI" stroke="#22c55e" fill="url(#valueGradient)" strokeWidth={2.5} dot={(props: any) => {
                              const { cx, cy, payload } = props;
                              if (payload.label === "MSRP" || payload.label === "NOW") {
                                return <circle key={`val-${payload.year}`} cx={cx} cy={cy} r={4} fill={payload.label === "MSRP" ? "#22d3ee" : "#22c55e"} stroke="none" />;
                              }
                              return <circle key={`val-${payload.year}`} cx={cx} cy={cy} r={2} fill="#22c55e" stroke="none" />;
                            }} name="Intrinsic AI Value" />
                            {depreciationData.retailScatter.length > 0 && (
                              <Scatter
                                data={depreciationData.retailScatter}
                                dataKey="compPrice"
                                fill="#94a3b8"
                                stroke="#94a3b8"
                                strokeWidth={1}
                                opacity={0.6}
                                name="Retail Asking (not sold prices)"
                                shape={(props: any) => <circle cx={props.cx} cy={props.cy} r={3.5} fill="#94a3b8" fillOpacity={0.5} stroke="#94a3b8" strokeWidth={1} />}
                              />
                            )}
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                      {depreciationData.retailScatter.length > 0 && (
                        <div className="text-[10px] text-muted-foreground italic mt-1 text-center">
                          ⚠ Gray dots are retail asking prices from Craigslist — actual sale prices are typically 8-15% lower
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">5-Year Depreciation Forecast</span>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm" data-testid="depreciation-table">
                          <thead>
                            <tr className="border-b border-muted/30">
                              <th className="text-left py-2 px-2 text-xs font-medium text-muted-foreground">Period</th>
                              <th className="text-right py-2 px-2 text-xs font-medium text-red-400/70">Wholesale Floor</th>
                              <th className="text-right py-2 px-2 text-xs font-medium text-amber-400/70">Retail Reality</th>
                              <th className="text-right py-2 px-2 text-xs font-medium text-emerald-400/70">Intrinsic AI</th>
                              <th className="text-right py-2 px-2 text-xs font-medium text-muted-foreground">% MSRP</th>
                            </tr>
                          </thead>
                          <tbody>
                            {depreciationData.tableData.map((row, i) => (
                              <tr key={row.year} className={`border-b border-muted/10 ${i === 0 ? "bg-muted/10" : ""}`}>
                                <td className="py-2 px-2 text-xs font-medium">{row.yearLabel}</td>
                                <td className="py-2 px-2 text-right text-xs font-semibold text-red-400">${row.wholesaleFloor.toLocaleString()}</td>
                                <td className="py-2 px-2 text-right text-xs font-semibold text-amber-400">${row.retailReality.toLocaleString()}</td>
                                <td className="py-2 px-2 text-right text-xs font-semibold text-emerald-400">${row.intrinsicAI.toLocaleString()}</td>
                                <td className="py-2 px-2 text-right text-xs font-semibold">
                                  <span className={row.retainedPct >= 50 ? "text-green-400" : row.retainedPct >= 25 ? "text-amber-400" : "text-red-400"}>
                                    {row.retainedPct.toFixed(1)}%
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}

                {!depreciationData && parsedMsrp <= 0 && decoded && (
                  <p className="text-xs text-muted-foreground py-2">Enter the Original MSRP above to see depreciation analysis.</p>
                )}
              </div>
            </Card>

            {strategyMapData && (
              <Card className="overflow-visible" data-testid="card-strategy-map">
                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2 pb-1 border-b">
                    <Flag className="w-4 h-4 text-cyan-400" />
                    <span className="text-sm font-medium">Advanced Strategy Map</span>
                  </div>

                  <div
                    data-testid="strategy-recommendation"
                    className={`rounded-lg border-2 p-4 flex items-center gap-3 ${
                      strategyMapData.strategy === "GREEN"
                        ? "border-green-500/40 bg-green-500/10"
                        : strategyMapData.strategy === "YELLOW"
                        ? "border-amber-500/40 bg-amber-500/10"
                        : "border-red-500/40 bg-red-500/10"
                    }`}
                  >
                    <div className={`w-4 h-4 rounded-full shrink-0 ${
                      strategyMapData.strategy === "GREEN" ? "bg-green-500" : strategyMapData.strategy === "YELLOW" ? "bg-amber-500" : "bg-red-500"
                    }`} />
                    <div>
                      <div className={`text-sm font-bold ${
                        strategyMapData.strategy === "GREEN" ? "text-green-400" : strategyMapData.strategy === "YELLOW" ? "text-amber-400" : "text-red-400"
                      }`}>
                        Strategy Recommendation
                      </div>
                      <div className="text-sm font-semibold mt-0.5" data-testid="text-strategy-label">
                        {strategyMapData.strategyLabel}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Daily Holding Cost</div>
                      <div className="text-base font-bold text-orange-400" data-testid="text-daily-holding-cost">
                        ${strategyMapData.dailyHoldingCost.toLocaleString()}/day
                      </div>
                      <div className="text-[10px] text-muted-foreground">Depreciation + $15 lot/ins</div>
                    </div>
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Death Date</div>
                      <div className={`text-base font-bold ${strategyMapData.deathDays !== null && strategyMapData.deathDays < 30 ? "text-red-400" : "text-cyan-400"}`} data-testid="text-death-date">
                        {strategyMapData.deathDate ?? "N/A"}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {strategyMapData.deathDays !== null ? `${strategyMapData.deathDays} days to zero profit` : "Need landed cost"}
                      </div>
                    </div>
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Arbitrage Spread</div>
                      <div className={`text-base font-bold ${strategyMapData.arbitrageSpread !== null && strategyMapData.arbitrageSpread >= 0 ? "text-green-400" : "text-red-400"}`} data-testid="text-arbitrage-spread">
                        {strategyMapData.arbitrageSpread !== null
                          ? `${strategyMapData.arbitrageSpread >= 0 ? "+" : "-"}$${Math.abs(strategyMapData.arbitrageSpread).toLocaleString()}`
                          : "N/A"}
                      </div>
                      <div className="text-[10px] text-muted-foreground">Retail − Wholesale</div>
                    </div>
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Local Saturation</div>
                      <div className={`text-base font-bold ${strategyMapData.isSaturated ? "text-red-400" : "text-green-400"}`} data-testid="text-saturation">
                        {marketIntelListings !== null ? `${marketIntelListings} listings` : "No data"}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {strategyMapData.isSaturated ? "10% saturation penalty applied" : marketIntelListings !== null ? "Market not saturated" : "Run Cars.com scan"}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">12-Month Strategy Projection</span>
                      <div className="flex items-center gap-4 flex-wrap">
                        <label className="flex items-center gap-1.5 cursor-pointer" data-testid="toggle-mmr-overlay">
                          <input
                            type="checkbox"
                            checked={showMmrOverlay}
                            onChange={(e) => setShowMmrOverlay(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-muted-foreground accent-cyan-500"
                          />
                          <span className="text-[10px] text-cyan-400">ADJ MMR Forecast</span>
                        </label>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-emerald-500" /><span className="text-[10px] text-muted-foreground">Value</span></div>
                          {showMmrOverlay && <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-cyan-400 border-dashed" /><span className="text-[10px] text-muted-foreground">MMR</span></div>}
                          <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-orange-500" style={{ borderTop: "2px dashed" }} /><span className="text-[10px] text-muted-foreground">Landed</span></div>
                          {retailCeiling && <div className="flex items-center gap-1.5"><div className="w-3 h-0.5 rounded bg-blue-400" /><span className="text-[10px] text-muted-foreground">Retail</span></div>}
                        </div>
                      </div>
                    </div>

                    <div className="h-72 w-full" data-testid="strategy-chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={strategyMapData.chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                          <defs>
                            <linearGradient id="stratValueGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.25} />
                              <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="arbitrageGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.15} />
                              <stop offset="95%" stopColor="#22c55e" stopOpacity={0.05} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: '#888', fontSize: 11 }}
                            tickLine={false}
                            axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                          />
                          <YAxis
                            tick={{ fill: '#22c55e', fontSize: 10 }}
                            tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`}
                            tickLine={false}
                            axisLine={{ stroke: 'rgba(34,197,94,0.2)' }}
                            width={55}
                          />
                          <Tooltip
                            content={({ active, payload, label }: any) => {
                              if (!active || !payload?.length) return null;
                              const val = payload.find((p: any) => p.dataKey === "value")?.value;
                              const mmrVal = payload.find((p: any) => p.dataKey === "mmrLine")?.value;
                              const retailVal = retailCeiling ?? payload.find((p: any) => p.dataKey === "retailLine")?.value;
                              const landedVal = payload.find((p: any) => p.dataKey === "landedLine")?.value;
                              return (
                                <div className="bg-[#1a1a2e] border border-white/10 rounded-lg px-3 py-2.5 text-xs space-y-1.5">
                                  <div className="font-semibold text-white">{label}</div>
                                  {val != null && <div className="flex justify-between gap-6"><span className="text-muted-foreground">Projected Value</span><span className="text-emerald-400 font-bold">${val.toLocaleString()}</span></div>}
                                  {mmrVal != null && <div className="flex justify-between gap-6"><span className="text-muted-foreground">ADJ MMR Forecast</span><span className="text-cyan-400 font-bold">${mmrVal.toLocaleString()}</span></div>}
                                  {retailVal != null && <div className="flex justify-between gap-6"><span className="text-muted-foreground">Retail Ceiling</span><span className="text-blue-400 font-bold">${retailVal.toLocaleString()}</span></div>}
                                  {landedVal != null && <div className="flex justify-between gap-6"><span className="text-muted-foreground">Landed Cost</span><span className="text-orange-400 font-bold">${landedVal.toLocaleString()}</span></div>}
                                  {val != null && landedVal != null && <div className="flex justify-between gap-6 border-t border-white/10 pt-1"><span className="text-muted-foreground">Margin</span><span className={`font-bold ${val - landedVal >= 0 ? "text-green-400" : "text-red-400"}`}>{val - landedVal >= 0 ? "+" : "-"}${Math.abs(val - landedVal).toLocaleString()}</span></div>}
                                </div>
                              );
                            }}
                          />
                          {retailCeiling && retailCeiling > 0 && spreadCalcs.adjMmr > 0 && (
                            <ReferenceArea
                              y1={spreadCalcs.adjMmr}
                              y2={retailCeiling}
                              fill="#22c55e"
                              fillOpacity={0.08}
                              stroke="#22c55e"
                              strokeOpacity={0.15}
                              strokeDasharray="4 2"
                              label={{ value: "Arbitrage Zone", position: "insideTop", fill: "#22c55e", fontSize: 9, opacity: 0.7 }}
                            />
                          )}
                          {retailCeiling && retailCeiling > 0 && (
                            <ReferenceLine
                              y={retailCeiling}
                              stroke="#60a5fa"
                              strokeDasharray="6 3"
                              strokeWidth={1.5}
                              label={{ value: `Retail $${(retailCeiling / 1000).toFixed(1)}k`, position: "left", fill: "#60a5fa", fontSize: 10 }}
                            />
                          )}
                          <Area
                            type="monotone"
                            dataKey="value"
                            stroke="#22c55e"
                            fill="url(#stratValueGrad)"
                            strokeWidth={2.5}
                            dot={(props: any) => {
                              const { cx, cy, payload } = props;
                              if (payload.label === "Now") return <circle key={`sv-${payload.month}`} cx={cx} cy={cy} r={4} fill="#22c55e" stroke="none" />;
                              return <circle key={`sv-${payload.month}`} cx={cx} cy={cy} r={2} fill="#22c55e" stroke="none" />;
                            }}
                            name="Projected Value"
                          />
                          {showMmrOverlay && (
                            <Line
                              type="monotone"
                              dataKey="mmrLine"
                              stroke="#22d3ee"
                              strokeWidth={2}
                              strokeDasharray="6 3"
                              dot={(props: any) => {
                                const { cx, cy, payload } = props;
                                if (payload?.label === "Now" || payload?.label === "1mo" || payload?.label === "12mo") {
                                  return <circle key={`mmr-${payload.month}`} cx={cx} cy={cy} r={5} fill="#22d3ee" stroke="#0e1530" strokeWidth={2} />;
                                }
                                return <circle key={`mmr-${payload.month}`} cx={cx} cy={cy} r={0} fill="none" stroke="none" />;
                              }}
                              name="ADJ MMR Forecast"
                            />
                          )}
                          {spreadCalcs.landedCost > 0 && (
                            <ReferenceLine
                              y={spreadCalcs.landedCost}
                              stroke="#f97316"
                              strokeDasharray="8 4"
                              strokeWidth={2}
                              label={{ value: `Landed $${(spreadCalcs.landedCost / 1000).toFixed(1)}k`, position: "right", fill: "#f97316", fontSize: 10 }}
                            />
                          )}
                          {strategyMapData.deathMonthIndex !== null && (() => {
                            const mo = Math.round(strategyMapData.deathMonthIndex);
                            const xLabel = mo === 0 ? "Now" : mo === 1 ? "1mo" : `${mo}mo`;
                            return (
                              <ReferenceLine
                                x={xLabel}
                                stroke="#ef4444"
                                strokeWidth={2}
                                strokeDasharray="3 3"
                                label={{ value: `☠ DEATH DATE`, position: "top", fill: "#ef4444", fontSize: 10, fontWeight: "bold" }}
                              />
                            );
                          })()}
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">30-Day Wholesale</div>
                      <div className="text-sm font-bold text-cyan-400" data-testid="text-mmr-30day">
                        ${strategyMapData.mmr30day.toLocaleString()}
                        {strategyMapData.isSaturated && <span className="text-red-400 text-[10px] ml-1">(-10% sat.)</span>}
                      </div>
                    </div>
                    <div className="rounded-md border px-3 py-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">1-Year Wholesale</div>
                      <div className="text-sm font-bold text-cyan-400" data-testid="text-mmr-1year">
                        ${strategyMapData.mmr1year.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {decoded && (decoded.make || decoded.model) && (
              <Card className="overflow-visible">
                <div className="p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between pb-1 border-b">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-medium">Regional Inventory Heatmap</span>
                      <span className="text-xs text-muted-foreground">Live dealer inventory via Auto.dev · Updated in real time</span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={saturationLoading}
                      data-testid="button-scan-saturation"
                      onClick={async () => {
                        setSaturationLoading(true);
                        setRegionalSaturation(null);
                        try {
                          const make = decoded?.make || mmyMake;
                          const model = decoded?.model || mmyModel;
                          const yearVal = parseInt(decoded?.year || mmyYear || "0");
                          if (!make || !model) {
                            toast({ title: "Missing vehicle info", description: "Decode a VIN or enter year/make/model first", variant: "destructive" });
                            setSaturationLoading(false);
                            return;
                          }
                          const FL_CITIES = [
                            { name: "Tampa",        state: "FL" },
                            { name: "Orlando",      state: "FL" },
                            { name: "Miami",        state: "FL" },
                            { name: "Jacksonville", state: "FL" },
                            { name: "Fort Myers",   state: "FL" },
                            { name: "Sarasota",     state: "FL" },
                          ];
                          const results = await Promise.allSettled(
                            FL_CITIES.map(city =>
                              fetch(
                                `/api/vehicle/local-inventory` +
                                `?make=${encodeURIComponent(make)}` +
                                `&model=${encodeURIComponent(model)}` +
                                (yearVal > 0 ? `&yearMin=${yearVal - 1}&yearMax=${yearVal + 1}` : "") +
                                `&state=${city.state}` +
                                `&radius=75`
                              ).then(r => r.json()).then(data => ({ ...data, city: city.name }))
                            )
                          );
                          const cities = results
                            .filter(r => r.status === "fulfilled")
                            .map((r: any) => ({
                              city:     r.value.city,
                              count:    r.value.count || 0,
                              avgPrice: r.value.avgPrice || null,
                              avgDOM:   r.value.avgDaysOnMarket || null,
                              pressure: r.value.pressure || "unknown",
                            }));
                          const maxCount = Math.max(...cities.map(c => c.count), 1);
                          const warnings: string[] = [];
                          cities.forEach(c => { if (c.count > 20) warnings.push(`${c.city}: High supply (${c.count} listings)`); });
                          setRegionalSaturation({ cities, totalListings: cities.reduce((s, c) => s + c.count, 0), maxCount, warnings, source: "autodev", fetchedAt: new Date().toISOString() });
                        } catch (err: any) {
                          toast({ title: "Saturation scan failed", description: err.message, variant: "destructive" });
                        } finally {
                          setSaturationLoading(false);
                        }
                      }}
                    >
                      {saturationLoading ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" /> Scanning...</> : "Scan FL Markets"}
                    </Button>
                  </div>

                  {!regionalSaturation && !saturationLoading && (
                    <div className="text-center py-6 text-muted-foreground text-xs">
                      Click "Scan FL Markets" to check inventory levels across Miami, Orlando, Tampa & Jacksonville
                    </div>
                  )}

                  {saturationLoading && (
                    <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground text-xs">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Querying Auto.dev live inventory across 6 FL markets...
                    </div>
                  )}

                  {regionalSaturation && regionalSaturation.cities?.length > 0 && (
                    <div className="space-y-3">
                      <div className="h-48 w-full" data-testid="chart-regional-saturation">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={regionalSaturation.cities} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis dataKey="city" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                            <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
                            <Tooltip
                              contentStyle={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "8px", fontSize: "12px" }}
                              labelStyle={{ color: "#e2e8f0", fontWeight: 600 }}
                              formatter={(value: number, name: string, props: any) => {
                                const city = regionalSaturation.cities.find((c: any) => c.city === props?.payload?.city);
                                const lines: string[] = [`${value.toLocaleString()} listings`];
                                if (city?.avgDOM) lines.push(`Avg DOM: ${city.avgDOM}d`);
                                if (city?.avgPrice) lines.push(`Avg Price: $${city.avgPrice.toLocaleString()}`);
                                return [lines.join(" · "), "Inventory"];
                              }}
                            />
                            <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={50}>
                              {regionalSaturation.cities.map((entry: any, index: number) => {
                                const maxCount = regionalSaturation.maxCount || 1;
                                const ratio = entry.count / maxCount;
                                const color = ratio >= 0.8 ? "#ef4444" : ratio >= 0.5 ? "#f59e0b" : "#22c55e";
                                return <Cell key={`cell-${index}`} fill={color} />;
                              })}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {regionalSaturation.cities.map((c: any) => {
                          const maxCount = regionalSaturation.maxCount || 1;
                          const ratio = c.count / maxCount;
                          const isSat = ratio >= 0.8;
                          const isMod = ratio >= 0.5;
                          return (
                            <div key={c.city} className={`rounded-md border px-2 py-2 text-center space-y-0.5 ${isSat ? "border-red-500/30 bg-red-500/5" : isMod ? "border-amber-500/30 bg-amber-500/5" : "border-emerald-500/30 bg-emerald-500/5"}`}>
                              <div className={`text-lg font-bold font-mono ${isSat ? "text-red-400" : isMod ? "text-amber-400" : "text-emerald-400"}`} data-testid={`text-saturation-${c.city.toLowerCase().replace(/\s/g, "-")}`}>
                                {c.count}
                              </div>
                              <div className="text-xs font-medium">{c.city}</div>
                              {c.avgDOM && <div className="text-[10px] text-muted-foreground">avg {c.avgDOM}d on market</div>}
                              {c.pressure && c.pressure !== "unknown" && (
                                <div className={`text-[10px] font-bold uppercase ${c.pressure === "scarce" ? "text-emerald-400" : c.pressure === "saturated" ? "text-red-400" : "text-muted-foreground"}`}>
                                  {c.pressure}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {regionalSaturation.warnings && regionalSaturation.warnings.length > 0 && (
                        <div className="space-y-1.5">
                          {regionalSaturation.warnings.map((w: string, i: number) => (
                            <div key={i} className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2" data-testid={`warning-saturation-${i}`}>
                              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                              <span className="text-xs text-red-300">{w}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {regionalSaturation.warnings?.length === 0 && (
                        <div className="flex items-center gap-2 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2">
                          <ShieldCheck className="w-4 h-4 text-green-400" />
                          <span className="text-xs text-green-300">Balanced inventory across FL markets — no saturation warnings</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            )}

            {decoded?.nhtsaHistory && (
              <Card className="overflow-visible">
                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2 pb-1 border-b">
                    <ShieldAlert className="w-4 h-4 text-blue-500" />
                    <span className="text-sm font-medium">NHTSA Vehicle History</span>
                    <span className="text-xs text-muted-foreground ml-auto">Government Records</span>
                  </div>

                  {decoded.nhtsaHistory.safetyRating && (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Safety Ratings (NCAP)
                      </label>
                      <div className="flex gap-3 flex-wrap">
                        {(() => {
                          const overall = parseInt(decoded.nhtsaHistory.safetyRating.overallRating || "0");
                          return overall > 0 ? (
                            <div className={`rounded border p-3 text-center min-w-[90px] ${overall >= 4 ? "border-emerald-500/30 bg-emerald-500/10" : overall >= 3 ? "border-amber-500/30 bg-amber-500/10" : "border-red-500/30 bg-red-500/10"}`}>
                              <div className={`text-2xl font-bold font-mono ${overall >= 4 ? "text-emerald-400" : overall >= 3 ? "text-amber-400" : "text-red-400"}`} data-testid="text-safety-overall">
                                {overall}/5 ⭐
                              </div>
                              <div className="text-[10px] text-muted-foreground mt-0.5">Overall Safety</div>
                              {overall <= 3 && (
                                <div className="text-[10px] text-red-400 mt-1 font-bold">
                                  {overall === 1 ? "-8% wholesale impact" : overall === 2 ? "-5% wholesale impact" : "-2% wholesale impact"}
                                </div>
                              )}
                            </div>
                          ) : null;
                        })()}
                        <div className="grid grid-cols-3 gap-2 flex-1 min-w-0">
                          {[
                            { label: "Front Crash", val: decoded.nhtsaHistory.safetyRating.frontCrash },
                            { label: "Side Crash",  val: decoded.nhtsaHistory.safetyRating.sideCrash },
                            { label: "Rollover",    val: decoded.nhtsaHistory.safetyRating.rollover },
                          ].map((r) => (
                            <div key={r.label} className="text-center rounded-md border px-2 py-2 space-y-1">
                              <div className="text-xs text-muted-foreground">{r.label}</div>
                              <div className="text-lg font-semibold" data-testid={`text-safety-${r.label.toLowerCase().replace(/\s/g, "-")}`}>
                                {r.val && r.val !== "Not Rated" ? `${r.val}/5` : "N/A"}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-md border px-3 py-3 space-y-1">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">Recalls</div>
                      <div className="text-xl font-semibold" data-testid="text-recall-count">
                        {decoded.nhtsaHistory.recallCount}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {decoded.nhtsaHistory.recallCount === 0 ? "No open recalls" : `${decoded.nhtsaHistory.recallCount} recall${decoded.nhtsaHistory.recallCount !== 1 ? "s" : ""} issued`}
                      </div>
                    </div>
                    <div className="rounded-md border px-3 py-3 space-y-1">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">NHTSA Complaints</div>
                      <div className="text-xl font-semibold" data-testid="text-complaint-count">
                        {decoded.nhtsaHistory.complaintCount}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {decoded.nhtsaHistory.crashComplaints > 0 && (
                          <span className="text-red-500">{decoded.nhtsaHistory.crashComplaints} crash-related </span>
                        )}
                        {decoded.nhtsaHistory.fireComplaints > 0 && (
                          <span className="text-orange-500">{decoded.nhtsaHistory.fireComplaints} fire-related </span>
                        )}
                        {decoded.nhtsaHistory.crashComplaints === 0 && decoded.nhtsaHistory.fireComplaints === 0 && (
                          decoded.nhtsaHistory.complaintCount === 0 ? "No complaints filed" : "No crash/fire reports"
                        )}
                      </div>
                    </div>
                    <div className="rounded-md border px-3 py-3 space-y-1">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">Injuries Reported</div>
                      <div className={`text-xl font-semibold ${decoded.nhtsaHistory.totalInjuries > 0 ? "text-red-500" : ""}`} data-testid="text-injury-count">
                        {decoded.nhtsaHistory.totalInjuries}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {decoded.nhtsaHistory.totalInjuries === 0 ? "No injuries reported" : "From filed complaints"}
                      </div>
                    </div>
                  </div>

                  {decoded.nhtsaHistory.recalls.length > 0 && (
                    <div className="space-y-2">
                      <button
                        onClick={() => setExpandedCategories(prev => {
                          const next = new Set(prev);
                          if (next.has("__recalls")) next.delete("__recalls"); else next.add("__recalls");
                          return next;
                        })}
                        className="flex items-center gap-2 w-full text-left text-xs font-medium text-muted-foreground uppercase tracking-wider"
                        data-testid="button-toggle-recalls"
                      >
                        {expandedCategories.has("__recalls") ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        View Recalls ({decoded.nhtsaHistory.recalls.length})
                      </button>
                      {expandedCategories.has("__recalls") && (
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {decoded.nhtsaHistory.recalls.map((r, i) => (
                            <div key={i} className="rounded-md border p-3 space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-medium">{r.component}</span>
                                {r.nhtsaCampaignNumber && <span className="text-muted-foreground">#{r.nhtsaCampaignNumber}</span>}
                              </div>
                              {r.summary && <p className="text-muted-foreground leading-relaxed">{r.summary}</p>}
                              {r.remedy && <p className="text-green-600 dark:text-green-400">Remedy: {r.remedy}</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {decoded.nhtsaHistory.complaints.length > 0 && (
                    <div className="space-y-2">
                      <button
                        onClick={() => setExpandedCategories(prev => {
                          const next = new Set(prev);
                          if (next.has("__complaints")) next.delete("__complaints"); else next.add("__complaints");
                          return next;
                        })}
                        className="flex items-center gap-2 w-full text-left text-xs font-medium text-muted-foreground uppercase tracking-wider"
                        data-testid="button-toggle-complaints"
                      >
                        {expandedCategories.has("__complaints") ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        View Complaints ({decoded.nhtsaHistory.complaints.length})
                      </button>
                      {expandedCategories.has("__complaints") && (
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {decoded.nhtsaHistory.complaints.slice(0, 20).map((c, i) => (
                            <div key={i} className="rounded-md border p-3 space-y-1 text-xs">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium">{c.component}</span>
                                {c.crash && <span className="text-red-500 font-medium">CRASH</span>}
                                {c.fire && <span className="text-orange-500 font-medium">FIRE</span>}
                              </div>
                              {c.summary && <p className="text-muted-foreground leading-relaxed line-clamp-3">{c.summary}</p>}
                            </div>
                          ))}
                          {decoded.nhtsaHistory.complaints.length > 20 && (
                            <p className="text-xs text-muted-foreground text-center py-1">
                              Showing 20 of {decoded.nhtsaHistory.complaints.length} complaints
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">
                    Data sourced from NHTSA (National Highway Traffic Safety Administration). Recalls and complaints are for the vehicle's make/model/year, not VIN-specific.
                  </p>
                </div>
              </Card>
            )}

            <Card className="overflow-visible">
              <div className="p-4 sm:p-6 space-y-5">
                <div className="flex items-center gap-2 pb-1 border-b">
                  <ShieldAlert className="w-4 h-4 text-red-500" />
                  <span className="text-sm font-medium">Vehicle History Report</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Enter details from the vehicle's AutoCheck, Carfax, or other history report. Each factor applies a percentage-based deduction to all valuation tiers.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      Previous Owners
                    </label>
                    <Select value={numOwners} onValueChange={setNumOwners}>
                      <SelectTrigger data-testid="select-num-owners">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 owner (no deduction)</SelectItem>
                        <SelectItem value="2">2 owners (-3%)</SelectItem>
                        <SelectItem value="3">3 owners (-7%)</SelectItem>
                        <SelectItem value="4">4 owners (-12%)</SelectItem>
                        <SelectItem value="5">5+ owners (-12%)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Accidents Reported
                    </label>
                    <Select value={numAccidents} onValueChange={setNumAccidents}>
                      <SelectTrigger data-testid="select-num-accidents">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">0 accidents (no deduction)</SelectItem>
                        <SelectItem value="1">1 accident (-12%)</SelectItem>
                        <SelectItem value="2">2 accidents (-23%)</SelectItem>
                        <SelectItem value="3">3+ accidents (-35%)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                    <FileWarning className="w-3 h-3" />
                    Title Status
                  </label>
                  <Select value={titleStatus} onValueChange={setTitleStatus}>
                    <SelectTrigger data-testid="select-title-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="clean">Clean title (no deduction)</SelectItem>
                      <SelectItem value="rebuilt">Rebuilt title (-28%)</SelectItem>
                      <SelectItem value="salvage">Salvage title (-48%)</SelectItem>
                      <SelectItem value="lemon">Lemon / buyback (-38%)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Damage Flags
                  </label>
                  <div className="space-y-1.5">
                    <label
                      data-testid="checkbox-frame-damage"
                      className="flex items-center gap-3 py-1.5 px-2 rounded-md hover-elevate cursor-pointer"
                    >
                      <Checkbox
                        checked={hasFrameDamage}
                        onCheckedChange={(v) => setHasFrameDamage(!!v)}
                      />
                      <span className="text-sm flex-1">Frame / structural damage reported</span>
                      <span className="text-sm font-mono text-red-500">-32%</span>
                    </label>
                    <label
                      data-testid="checkbox-airbag-deploy"
                      className="flex items-center gap-3 py-1.5 px-2 rounded-md hover-elevate cursor-pointer"
                    >
                      <Checkbox
                        checked={hasAirbagDeploy}
                        onCheckedChange={(v) => setHasAirbagDeploy(!!v)}
                      />
                      <span className="text-sm flex-1">Airbag(s) deployed</span>
                      <span className="text-sm font-mono text-red-500">-18%</span>
                    </label>
                    <label
                      data-testid="checkbox-flood-damage"
                      className="flex items-center gap-3 py-1.5 px-2 rounded-md hover-elevate cursor-pointer"
                    >
                      <Checkbox
                        checked={hasFloodDamage}
                        onCheckedChange={(v) => setHasFloodDamage(!!v)}
                      />
                      <span className="text-sm flex-1">Flood damage reported</span>
                      <span className="text-sm font-mono text-red-500">-42%</span>
                    </label>
                  </div>
                </div>

                {historyDeductions.items.length > 0 && (
                  <div className="border-t pt-4 space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        History Deduction Breakdown
                      </label>
                      <div className="space-y-0.5">
                        {historyDeductions.items.map((d, i) => (
                          <div key={i} className="flex items-center justify-between gap-4 text-xs">
                            <span className="text-muted-foreground">{d.label}</span>
                            <span className="font-mono text-red-500">-{d.pct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 py-2 border-y">
                      <span className="text-sm font-medium">Total History Deduction</span>
                      <span data-testid="text-history-total-pct" className="text-base font-semibold font-mono text-red-500">
                        -{historyDeductions.totalPct}%
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Wholesale</label>
                        <div data-testid="text-history-deduct-wholesale" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${(effectiveValues.wholesale ? Math.round(effectiveValues.wholesale * historyDeductions.totalPct / 100) : 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Private Party</label>
                        <div data-testid="text-history-deduct-private" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${(effectiveValues.privateParty ? Math.round(effectiveValues.privateParty * historyDeductions.totalPct / 100) : 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Retail</label>
                        <div data-testid="text-history-deduct-retail" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${(effectiveValues.retail ? Math.round(effectiveValues.retail * historyDeductions.totalPct / 100) : 0).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Deduction percentages are based on industry-standard AutoCheck Score impact factors. Total capped at 85%.
                    </p>
                  </div>
                )}
              </div>
            </Card>

            <Card className="overflow-visible">
              <div className="p-4 sm:p-6 space-y-5">
                <div className="flex items-center gap-2 pb-1 border-b">
                  <Wrench className="w-4 h-4 text-orange-500" />
                  <span className="text-sm font-medium">Condition Adjustments</span>
                  {multiplier !== 1.0 && (
                    <span className="text-xs text-muted-foreground ml-auto">
                      {decoded?.vehicleType || decoded?.bodyStyle} cost multiplier: {multiplier}x
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Check any repairs or reconditioning the vehicle needs. Costs are deducted from the estimated value to calculate the adjusted resale price.
                </p>

                <div className="space-y-3">
                  {CATEGORIES.map(category => {
                    const items = CONDITION_ITEMS.filter(i => i.category === category);
                    const isExpanded = expandedCategories.has(category);
                    const checkedCount = items.filter(i => checkedItems.has(i.id)).length;
                    const categoryCost = items
                      .filter(i => checkedItems.has(i.id))
                      .reduce((sum, i) => sum + Math.round(i.cost * multiplier), 0);

                    return (
                      <div key={category} className="border rounded-md">
                        <button
                          data-testid={`button-category-${category.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                          onClick={() => toggleCategory(category)}
                          className="flex items-center gap-2 w-full px-3 py-2 text-left text-sm font-medium hover-elevate rounded-md"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>{category}</span>
                          <span className="text-xs text-muted-foreground ml-auto flex items-center gap-3 flex-wrap">
                            {checkedCount > 0 && (
                              <span className="text-orange-500 font-medium">{checkedCount} selected &middot; -${categoryCost.toLocaleString()}</span>
                            )}
                            <span>{items.length} items</span>
                          </span>
                        </button>
                        {isExpanded && (
                          <div className="px-3 pb-3 space-y-1">
                            {items.map(item => {
                              const adjustedCost = Math.round(item.cost * multiplier);
                              return (
                                <label
                                  key={item.id}
                                  data-testid={`checkbox-condition-${item.id}`}
                                  className="flex items-center gap-3 py-1.5 px-2 rounded-md hover-elevate cursor-pointer"
                                >
                                  <Checkbox
                                    checked={checkedItems.has(item.id)}
                                    onCheckedChange={() => toggleItem(item.id)}
                                  />
                                  <span className="text-sm flex-1">{item.label}</span>
                                  <span className="text-sm font-mono text-muted-foreground">-${adjustedCost.toLocaleString()}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="border-t pt-4 space-y-4">
                  {deductionDetails.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Deduction Breakdown
                      </label>
                      <div className="space-y-0.5">
                        {deductionDetails.map((d, i) => (
                          <div key={i} className="flex items-center justify-between gap-4 text-xs">
                            <span className="text-muted-foreground">{d.label}</span>
                            <span className="font-mono text-orange-500">-${d.cost.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 py-2 border-y">
                    <span className="text-sm font-medium">Repair Deductions</span>
                    <span data-testid="text-repair-deductions" className="text-base font-semibold font-mono text-orange-500">
                      {totalRepairDeductions > 0 ? `-$${totalRepairDeductions.toLocaleString()}` : "$0"}
                    </span>
                  </div>
                  {historyDeductions.totalPct > 0 && effectiveValues.wholesale > 0 && (
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      <span>+ History deduction (wholesale, -{historyDeductions.totalPct}%)</span>
                      <span className="font-mono text-red-500">-${Math.round(effectiveValues.wholesale * historyDeductions.totalPct / 100).toLocaleString()}</span>
                    </div>
                  )}
                  {reliabilityReconTotal > 0 && (
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      <span>+ Critical Checkpoints recon</span>
                      <span className="font-mono text-red-400" data-testid="text-deduction-checkpoint-recon">-${reliabilityReconTotal.toLocaleString()}</span>
                    </div>
                  )}
                  {recallDeduction > 0 && (
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-red-400" />
                        Recall Deduction ({recallDeductPct > 0 && recallApiData?.criticalCount > 0 ? `${recallApiData.criticalCount} critical` : `${recallApiData?.openCount || 0} open`})
                      </span>
                      <span className="text-red-400 font-mono">-${recallDeduction.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Final Adjusted Values (repairs{historyDeductions.totalPct > 0 ? " + history" : ""}{reliabilityReconTotal > 0 ? " + checkpoints" : ""}{recallDeduction > 0 ? " + recalls" : ""})
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Wholesale
                        </label>
                        <div
                          data-testid="text-adjusted-wholesale"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalWholesaleDeductions > 0 ? "text-orange-500 bg-orange-500/5" : "text-amber-500 bg-muted/50"}`}
                        >
                          ${(adjustedLow ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Private Party
                        </label>
                        <div
                          data-testid="text-adjusted-private"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalPrivateDeductions > 0 ? "text-orange-500 bg-orange-500/5" : "text-green-500 bg-muted/50"}`}
                        >
                          ${(adjustedHigh ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Retail
                        </label>
                        <div
                          data-testid="text-adjusted-retail"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalRetailDeductions > 0 ? "text-orange-500 bg-orange-500/5" : "text-blue-500 bg-muted/50"}`}
                        >
                          ${(adjustedRetail ?? 0).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Repair cost estimates are averages.{multiplier !== 1.0 ? ` Costs adjusted ${multiplier}x for ${decoded?.vehicleType || decoded?.bodyStyle || "vehicle"} type.` : ""}{historyDeductions.totalPct > 0 ? ` History deduction of ${historyDeductions.totalPct}% applied to all tiers.` : ""} Actual costs may vary by region and shop.
                  </p>
                </div>
              </div>
            </Card>

            {(() => {
              const wsVal         = _auctionWsVal;
              const tp            = _auctionTp;
              const bidResult     = _auctionBidResult;
              const transportAmt  = _auctionTransportAmt;
              const sourcePsiFee  = _auctionSourcePsiFee;
              const dailyHolding  = _auctionDailyHolding;
              const daysToTurn    = _auctionDaysToTurn;
              const totalHoldingCost = _auctionTotalHoldingCost;
              const trueProfitAfterHolding = _auctionTrueProfitAfterHolding;
              const allInCost          = _auctionAllInCost;
              const breakEvenSalePrice = _auctionBreakEvenSalePrice;
              const targetSalePrice    = _auctionTargetSalePrice;
              const wholesaleSalePrice = _auctionWholesaleSalePrice;
              const reconAmt      = reliabilityReconTotal || 0;

              const hp = parseFloat(hammerPriceInput.replace(/,/g, "")) || 0;
              const feeResult = hp > 0 ? getFeeBreakdown(hp, auctionSource, transportAmt, sourcePsiFee) : null;
              const retailReadyCost = hp > 0 && feeResult
                ? Math.round(hp + feeResult.buyerPremium + transportAmt + sourcePsiFee + reconAmt)
                : 0;

              return (
                <Card className="overflow-visible" data-testid="card-auction-bid-calculator">
                  <div className="p-4 sm:p-6 space-y-5">
                    <div className="flex items-center gap-2 pb-1 border-b">
                      <Gavel className="w-4 h-4 text-amber-500" />
                      <span className="text-sm font-medium">Auction Bid Calculator</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Calculate your maximum bid based on market value, auction fees, transport, and target profit.
                    </p>

                    {/* Row 1: Source, Target Profit, Market Value */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Auction Source</label>
                        <Select value={auctionSource} onValueChange={setAuctionSource}>
                          <SelectTrigger data-testid="select-auction-source">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="hibid">HiBid (15% premium)</SelectItem>
                            <SelectItem value="cars_and_bids">Cars & Bids (5%)</SelectItem>
                            <SelectItem value="wholesale">Wholesale Auction</SelectItem>
                            <SelectItem value="manheim">Manheim (PSI applies)</SelectItem>
                            <SelectItem value="private">Private Party</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Target Profit ($)</label>
                        <div className="relative">
                          <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          <Input
                            data-testid="input-target-profit"
                            placeholder="2000"
                            value={bidTargetProfit}
                            onChange={(e) => setBidTargetProfit(e.target.value.replace(/[^0-9]/g, ""))}
                            className="pl-9 text-sm"
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Market Value (Wholesale)</label>
                        <div data-testid="text-bid-market-value" className="rounded-md border bg-muted/50 px-3 py-2">
                          {adjustedLow !== null && adjustedLow > 0 && adjustedLow !== effectiveValues.wholesale ? (
                            <div className="space-y-0.5">
                              <div className="text-base font-bold font-mono text-amber-400">${adjustedLow.toLocaleString()}</div>
                              <div className="text-[10px] text-muted-foreground">After deductions (was ${effectiveValues.wholesale.toLocaleString()})</div>
                            </div>
                          ) : (
                            <div className="text-base font-bold font-mono text-amber-400">${wsVal.toLocaleString()}</div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Transport (editable), Recon readonly, PSI readonly */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Transport Cost</label>
                        <div className="relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                          <Input
                            data-testid="input-transport-cost"
                            type="number"
                            value={transportCostInput}
                            onChange={e => setTransportCostInput(e.target.value)}
                            className="pl-5 text-sm"
                            placeholder="600"
                          />
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {auctionSource === "private" ? "Private pickup — enter actual distance cost"
                            : auctionSource === "wholesale" ? "Dealer-to-dealer transfer"
                            : "Edit for actual transport quote"}
                        </p>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Recon Estimate</label>
                        <div className={`rounded-md border px-3 py-2 text-sm font-semibold ${reconAmt > 0 ? "text-amber-400 bg-amber-500/5" : "bg-muted/50 text-muted-foreground"}`}>
                          {reconAmt > 0 ? `$${reconAmt.toLocaleString()}` : "—"}
                        </div>
                        <p className="text-[10px] text-muted-foreground">{reconAmt > 0 ? "from reliability scout" : "no issues flagged"}</p>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">PSI Fee</label>
                        <div className={`rounded-md border px-3 py-2 text-sm font-semibold ${sourcePsiFee > 0 ? "text-red-400 bg-red-500/5" : "bg-muted/50 text-muted-foreground"}`}>
                          {sourcePsiFee > 0 ? `$${sourcePsiFee}` : "—"}
                        </div>
                        <p className="text-[10px] text-muted-foreground">{sourcePsiFee > 0 ? "physical auction inspection" : "no PSI at this source"}</p>
                      </div>
                    </div>

                    <div className="border-t pt-4">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                            <Gavel className="w-3 h-3" /> Max Bid
                          </label>
                          <div data-testid="text-max-bid" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xl font-bold text-emerald-500">
                            ${bidResult.maxBid.toLocaleString()}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Buyer Premium</label>
                          <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm font-semibold">
                            ${bidResult.buyerPremium.toLocaleString()}
                            <span className="text-xs text-muted-foreground ml-1">({bidResult.premiumLabel})</span>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Deductions</label>
                          <div className="rounded-md border bg-muted/50 px-3 py-2 text-sm font-semibold text-red-400">
                            -${bidResult.totalDeductions.toLocaleString()}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-muted-foreground">
                        <span className="px-2 py-0.5 rounded bg-muted/30">🚛 Transport ${transportAmt.toLocaleString()}</span>
                        {sourcePsiFee > 0 && (
                          <span className="px-2 py-0.5 rounded bg-muted/30">🔍 PSI ${sourcePsiFee}</span>
                        )}
                        {reconAmt > 0 && (
                          <span className="px-2 py-0.5 rounded bg-muted/30 text-amber-400">🔧 Recon ${reconAmt.toLocaleString()}</span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-muted/30 text-emerald-400">💰 Profit Target ${tp.toLocaleString()}</span>
                      </div>
                    </div>

                    {/* Holding Cost Reality Check */}
                    {_auctionDailyHolding > 0 && (
                      <div className="rounded border border-border bg-muted/10 p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Holding Cost Reality Check</span>
                          {velocityData?.segment && (
                            <span className="text-[10px] text-muted-foreground">
                              {daysToTurn}d avg turn ({velocityData.segment})
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div>
                            <div className="text-[10px] text-muted-foreground">Daily Cost</div>
                            <div className="text-sm font-bold font-mono text-orange-400">${dailyHolding.toFixed(0)}/day</div>
                            <div className="text-[10px] text-muted-foreground">dep + insurance</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-muted-foreground">{daysToTurn}d Holding Cost</div>
                            <div className="text-sm font-bold font-mono text-red-400">-${totalHoldingCost.toLocaleString()}</div>
                            <div className="text-[10px] text-muted-foreground">est. time on lot</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-muted-foreground">True Profit</div>
                            <div className={`text-sm font-bold font-mono ${trueProfitAfterHolding >= tp ? "text-emerald-400" : trueProfitAfterHolding >= 0 ? "text-amber-400" : "text-red-400"}`}>
                              {trueProfitAfterHolding >= 0 ? `+$${trueProfitAfterHolding.toLocaleString()}` : `-$${Math.abs(trueProfitAfterHolding).toLocaleString()}`}
                            </div>
                            <div className="text-[10px] text-muted-foreground">after holding</div>
                          </div>
                        </div>
                        <div className="space-y-1 border-t border-border/50 pt-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Adjust expected days on lot:</span>
                            <span className="font-mono font-bold text-primary">{holdingDaysOverride ?? daysToTurn} days</span>
                          </div>
                          <input
                            type="range"
                            min="7"
                            max="90"
                            step="1"
                            value={holdingDaysOverride ?? daysToTurn}
                            onChange={e => setHoldingDaysOverride(parseInt(e.target.value))}
                            className="w-full h-1.5 rounded accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>7d (fast flip)</span>
                            <span>30d (normal)</span>
                            <span>90d (slow)</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Sale Price Targets */}
                    {wsVal > 0 && (
                      <div className="rounded border border-border bg-muted/10 p-2.5 space-y-2">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Sale Price Targets</span>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded border border-red-500/20 bg-red-500/5 p-2">
                            <div className="text-[10px] text-muted-foreground">Break-Even</div>
                            <div className="text-base font-bold font-mono text-red-400">${breakEvenSalePrice.toLocaleString()}</div>
                            <div className="text-[10px] text-muted-foreground">no profit / no loss</div>
                          </div>
                          <div className="rounded border border-emerald-500/20 bg-emerald-500/5 p-2">
                            <div className="text-[10px] text-muted-foreground">Target Sale</div>
                            <div className="text-base font-bold font-mono text-emerald-400">${targetSalePrice.toLocaleString()}</div>
                            <div className="text-[10px] text-muted-foreground">hits ${tp.toLocaleString()} profit</div>
                          </div>
                          <div className="rounded border border-blue-500/20 bg-blue-500/5 p-2">
                            <div className="text-[10px] text-muted-foreground">Wholesale Out</div>
                            <div className="text-base font-bold font-mono text-blue-400">${wholesaleSalePrice.toLocaleString()}</div>
                            <div className="text-[10px] text-muted-foreground">sell to dealer fast</div>
                          </div>
                        </div>
                        {(carvanaOffer > 0 || carmaxOffer > 0) && (
                          <div className="border-t border-border/50 pt-2 space-y-1">
                            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Instant Offer Comparison</p>
                            <div className="flex gap-4 text-xs">
                              {carvanaOffer > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-muted-foreground">Carvana:</span>
                                  <span className={`font-bold font-mono ${carvanaOffer >= targetSalePrice ? "text-emerald-400" : carvanaOffer >= breakEvenSalePrice ? "text-amber-400" : "text-red-400"}`}>
                                    ${carvanaOffer.toLocaleString()}
                                  </span>
                                  {carvanaOffer >= targetSalePrice && <span className="text-emerald-400 text-[10px]">✓ Hits target</span>}
                                </div>
                              )}
                              {carmaxOffer > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-muted-foreground">CarMax:</span>
                                  <span className={`font-bold font-mono ${carmaxOffer >= targetSalePrice ? "text-emerald-400" : carmaxOffer >= breakEvenSalePrice ? "text-amber-400" : "text-red-400"}`}>
                                    ${carmaxOffer.toLocaleString()}
                                  </span>
                                  {carmaxOffer >= targetSalePrice && <span className="text-emerald-400 text-[10px]">✓ Hits target</span>}
                                </div>
                              )}
                            </div>
                            {bestRetailOffer >= targetSalePrice && (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                                <Zap className="w-3.5 h-3.5" />
                                Instant offer meets target — consider selling immediately after purchase
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="border-t pt-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-blue-500" />
                        <span className="text-sm font-medium">Fee Breakdown (If Won)</span>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Hammer Price ($)</label>
                        <div className="relative max-w-xs">
                          <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          <Input
                            data-testid="input-hammer-price"
                            placeholder="Enter winning bid amount"
                            value={hammerPriceInput}
                            onChange={(e) => setHammerPriceInput(e.target.value.replace(/[^0-9.]/g, ""))}
                            className="pl-9 text-sm"
                          />
                        </div>
                      </div>
                      {feeResult && (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
                            <div className="space-y-1 text-center">
                              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Hammer</div>
                              <div className="rounded-md border bg-muted/50 px-2 py-2 text-sm font-semibold">${feeResult.hammerPrice.toLocaleString()}</div>
                            </div>
                            <div className="space-y-1 text-center">
                              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Premium</div>
                              <div className="rounded-md border bg-muted/50 px-2 py-2 text-sm font-semibold">${feeResult.buyerPremium.toLocaleString()}</div>
                            </div>
                            <div className="space-y-1 text-center">
                              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Total Fees</div>
                              <div className="rounded-md border bg-muted/50 px-2 py-2 text-sm font-semibold text-red-400">${feeResult.totalFees.toLocaleString()}</div>
                            </div>
                            <div className="space-y-1 text-center">
                              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Recon Est.</div>
                              <div className={`rounded-md border px-2 py-2 text-sm font-semibold ${reconAmt > 0 ? "text-amber-400 bg-amber-500/5" : "bg-muted/50 text-muted-foreground"}`}>
                                {reconAmt > 0 ? `+$${reconAmt.toLocaleString()}` : "—"}
                              </div>
                              <div className="text-[10px] text-muted-foreground">{reconAmt > 0 ? "condition scout" : "no issues"}</div>
                            </div>
                            <div className="space-y-1 text-center">
                              <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Retail-Ready Cost</div>
                              <div data-testid="text-total-out-of-pocket" className="rounded-md border border-blue-500/30 bg-blue-500/5 px-2 py-2 text-base font-bold text-blue-500">${retailReadyCost.toLocaleString()}</div>
                              <div className="text-[10px] text-muted-foreground">hammer + fees + recon</div>
                            </div>
                          </div>
                          {hp > 0 && wsVal > 0 && (
                            <div className={`rounded border p-2.5 mt-1 ${wsVal - retailReadyCost >= tp ? "border-emerald-500/30 bg-emerald-500/5" : wsVal - retailReadyCost >= 0 ? "border-amber-500/30 bg-amber-500/5" : "border-red-500/30 bg-red-500/5"}`}>
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium">At This Hammer Price:</span>
                                <span className={`text-sm font-bold font-mono ${wsVal - retailReadyCost >= tp ? "text-emerald-400" : wsVal - retailReadyCost >= 0 ? "text-amber-400" : "text-red-400"}`}>
                                  {wsVal - retailReadyCost >= 0
                                    ? `+$${(wsVal - retailReadyCost).toLocaleString()} gross margin`
                                    : `-$${(retailReadyCost - wsVal).toLocaleString()} underwater`}
                                </span>
                              </div>
                              <div className="flex items-center gap-4 mt-1.5 text-xs text-muted-foreground">
                                <span>Wholesale: ${wsVal.toLocaleString()}</span>
                                <span>All-In: ${retailReadyCost.toLocaleString()}</span>
                                <span className={wsVal - retailReadyCost >= tp ? "text-emerald-400 font-medium" : "text-red-400 font-medium"}>
                                  {wsVal - retailReadyCost >= tp
                                    ? `✓ Meets $${tp.toLocaleString()} target`
                                    : wsVal - retailReadyCost >= 0
                                    ? `⚠ Below $${tp.toLocaleString()} target`
                                    : "✗ Loss at this price"}
                                </span>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })()}

          </>
        )}

        {decoded && (
          <Card className="overflow-visible">
            <div className="p-4 sm:p-6 space-y-5">
              <div className="flex items-center gap-2 pb-1 border-b">
                <BarChart3 className="w-4 h-4 text-blue-500" />
                <span className="text-sm font-medium">Local Market Comparisons</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Search Craigslist for {decoded?.make} {decoded?.model} listings (all years) in your area to see what competitors are asking.
              </p>

              <div className="flex gap-2 items-end">
                <div className="flex-1 space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Search Area
                  </label>
                  <Select
                    value={compArea}
                    onValueChange={setCompArea}
                    disabled={compMutation.isPending}
                  >
                    <SelectTrigger data-testid="select-comp-area">
                      <SelectValue placeholder="Select area" />
                    </SelectTrigger>
                    <SelectContent>
                      {CRAIGSLIST_AREAS.map(a => (
                        <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  data-testid="button-search-comps"
                  onClick={handleSearchComps}
                  disabled={compMutation.isPending}
                >
                  {compMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{compMutation.isPending ? "Searching..." : "Search Comps"}</span>
                </Button>
              </div>

              {compMutation.isPending && (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Searching Craigslist for comparable listings... This may take 30-60 seconds.</span>
                </div>
              )}

              {comparables.length > 0 && (
                <div className="space-y-3">
                  {compPrices && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Lowest Asking</label>
                        <div data-testid="text-comp-low" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-blue-500">
                          ${compPrices.low.toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Average Asking</label>
                        <div data-testid="text-comp-avg" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-blue-500">
                          ${compPrices.avg.toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Highest Asking</label>
                        <div data-testid="text-comp-high" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-blue-500">
                          ${compPrices.high.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {comparables.length} Listings Found
                    </label>
                    <div className="border rounded-md divide-y max-h-64 overflow-y-auto">
                      {comparables.map((comp, i) => (
                        <div key={i} data-testid={`comp-listing-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                          <div className="flex-1 min-w-0">
                            <p className="truncate font-medium">{comp.title}</p>
                            <p className="text-xs text-muted-foreground flex items-center gap-1 flex-wrap">
                              <MapPin className="w-3 h-3" />
                              {comp.location}
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-blue-500 whitespace-nowrap">{comp.price}</span>
                          {comp.url && (
                            <a href={comp.url} target="_blank" rel="noopener noreferrer" data-testid={`link-comp-${i}`}>
                              <Button size="icon" variant="ghost">
                                <ExternalLink className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Prices shown are asking prices from Craigslist owner listings. Actual sale prices may be lower.
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

        {decoded && (
          <SimilarAppraisalsSection
            make={decoded.make || ""}
            model={decoded.model || ""}
            year={parseInt(decoded.year || "0")}
          />
        )}
      </div>

      {decoded && (
        <div className="fixed top-0 left-0 right-0 z-50 border-b bg-background/95 backdrop-blur-sm print:hidden" data-testid="sticky-header-live-spread">
          <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">Live Spread</span>
            </div>
            <div className="flex items-center gap-4 sm:gap-6 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Net Profit</span>
                <span data-testid="text-header-net-profit" className={`text-xl font-bold tabular-nums ${spreadCalcs.netProfit !== null && spreadCalcs.netProfit >= 0 ? "text-green-400" : spreadCalcs.netProfit !== null ? "text-red-400" : "text-muted-foreground"}`}>
                  {spreadCalcs.netProfit !== null
                    ? `${spreadCalcs.netProfit >= 0 ? "+" : "-"}$${Math.abs(spreadCalcs.netProfit).toLocaleString()}`
                    : "\u2014"}
                </span>
              </div>
              {velocityData && (
                <div className="flex items-center gap-1.5" data-testid="header-vscore">
                  <div className="relative w-7 h-7">
                    <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                      <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" className="text-muted/20" strokeWidth="10" />
                      <circle cx="60" cy="60" r="50" fill="none" strokeWidth="10" strokeLinecap="round"
                        strokeDasharray={`${(velocityData.velocityScore / 10) * 314} 314`}
                        className={velocityData.velocityScore <= 3 ? "stroke-green-400" : velocityData.velocityScore <= 7 ? "stroke-amber-400" : "stroke-red-400"}
                      />
                    </svg>
                    <span className={`absolute inset-0 flex items-center justify-center text-[10px] font-black ${velocityData.exitColor}`}>{velocityData.velocityScore}</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">V</span>
                </div>
              )}
              {velocityData?.daysToBreakeven !== null && velocityData?.daysToBreakeven !== undefined && (
                <div className="flex items-center gap-1.5" data-testid="header-breakeven">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Breakeven</span>
                  <span className={`text-sm font-bold tabular-nums ${velocityData.daysToBreakeven < 14 ? "text-red-500 animate-pulse" : velocityData.daysToBreakeven < 30 ? "text-red-400" : velocityData.daysToBreakeven < 60 ? "text-amber-400" : "text-green-400"}`}>
                    {velocityData.daysToBreakeven}d
                  </span>
                </div>
              )}
              <div className="flex flex-col items-end">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Max Bid</span>
                  <span data-testid="text-header-max-bid" className="text-xl font-bold text-cyan-400 tabular-nums">
                    {_auctionBidResult.maxBid > 0 ? `$${Math.round(_auctionBidResult.maxBid).toLocaleString()}` : "\u2014"}
                  </span>
                </div>
                {adjustedLow > 0 && effectiveValues.wholesale > 0 && (effectiveValues.wholesale - adjustedLow) > 1000 && (
                  <div className="text-[10px] text-red-400/70 text-right">
                    -{(effectiveValues.wholesale - adjustedLow).toLocaleString()} in deductions
                  </div>
                )}
              </div>
              {_auctionDailyHolding > 0 && velocityData?.daysToBreakeven && (
                <div className="text-center">
                  <div className="text-[10px] text-muted-foreground uppercase tracking-wider">True Profit</div>
                  <div className={`text-lg font-bold font-mono ${_auctionTrueProfitAfterHolding >= _auctionTp ? "text-emerald-400" : _auctionTrueProfitAfterHolding >= 0 ? "text-amber-400" : "text-red-400"}`}>
                    {_auctionTrueProfitAfterHolding >= 0
                      ? `+$${_auctionTrueProfitAfterHolding.toLocaleString()}`
                      : `-$${Math.abs(_auctionTrueProfitAfterHolding).toLocaleString()}`}
                  </div>
                  <div className="text-[10px] text-muted-foreground">after {_auctionDaysToTurn}d holding</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <Dialog open={showVinWarning} onOpenChange={setShowVinWarning}>
        <DialogContent data-testid="dialog-vin-warning">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              VIN Required for Live Offers
            </DialogTitle>
            <DialogDescription>
              Without a VIN, Carvana and CarMax offers cannot be fetched automatically. The lead will be pushed with manual model-match data only.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setShowVinWarning(false)} data-testid="button-vin-warning-cancel">
              Cancel
            </Button>
            <Button
              onClick={() => {
                setShowVinWarning(false);
                pushPipelineMutation.mutate(true);
              }}
              data-testid="button-vin-warning-proceed"
              className="bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white"
            >
              Proceed with Manual Model-Match
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Share2 className="w-5 h-5 text-cyan-400" />
              Share Appraisal Report
            </DialogTitle>
            <DialogDescription>
              {decoded ? `${decoded.year} ${decoded.make} ${decoded.model} ${decoded.trim || ""}`.trim() : "Vehicle Report"}
            </DialogDescription>
          </DialogHeader>

          {shareMode === "menu" ? (
            <div className="space-y-3 py-2">
              <Button
                data-testid="button-share-pdf-download"
                onClick={handleSharePdf}
                disabled={shareSending}
                variant="outline"
                className="w-full flex items-center justify-start gap-3 h-auto p-3 border-cyan-500/20"
              >
                {shareSending ? <Loader2 className="w-5 h-5 text-cyan-400 animate-spin shrink-0" /> : <FileText className="w-5 h-5 text-cyan-400 shrink-0" />}
                <div className="text-left">
                  <div className="text-sm font-semibold">Download PDF Report</div>
                  <div className="text-xs text-muted-foreground font-normal">Full appraisal with valuations, depreciation, and strategy</div>
                </div>
              </Button>
              <Button
                data-testid="button-share-sms-option"
                onClick={() => setShareMode("sms")}
                variant="outline"
                className="w-full flex items-center justify-start gap-3 h-auto p-3 border-cyan-500/20"
              >
                <MessageSquare className="w-5 h-5 text-cyan-400 shrink-0" />
                <div className="text-left">
                  <div className="text-sm font-semibold">Send via SMS</div>
                  <div className="text-xs text-muted-foreground font-normal">Quick summary text with key values and strategy</div>
                </div>
              </Button>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Phone Number</label>
                <Input
                  data-testid="input-share-phone"
                  type="tel"
                  placeholder="(555) 123-4567"
                  value={sharePhoneNumber}
                  onChange={(e) => setSharePhoneNumber(e.target.value)}
                />
              </div>
              <div data-testid="text-sms-preview" className="rounded-md bg-muted/30 p-3 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Preview:</span>{" "}
                {getReportData() ? `Sentinel Report: ${decoded?.year} ${decoded?.make} ${decoded?.model}. MSRP: $${parsedMsrp ? Math.round(parsedMsrp / 1000) + "k" : "N/A"}. Current MMR: $${spreadCalcs.adjMmr ? Math.round(spreadCalcs.adjMmr / 1000) + "k" : "N/A"}. Strategy: ${strategyMapData?.strategyLabel?.split(".")[0] || velocityData?.exitStrategy?.split(" — ")[0] || "EVALUATE"}.` : ""}
              </div>
              <DialogFooter className="flex gap-2 sm:justify-between">
                <Button variant="ghost" onClick={() => setShareMode("menu")} data-testid="button-share-back">
                  Back
                </Button>
                <Button
                  data-testid="button-share-send-sms"
                  onClick={handleShareSms}
                  disabled={shareSending}
                  className="bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white"
                >
                  {shareSending ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Send className="w-4 h-4 mr-1.5" />}
                  {shareSending ? "Sending..." : "Send SMS"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

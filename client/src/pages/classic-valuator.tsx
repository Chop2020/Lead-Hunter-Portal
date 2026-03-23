import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Search, Loader2, ArrowLeft, Car, Hash, DollarSign, Wrench, ChevronDown, ChevronUp, Gauge, MapPin, ExternalLink, BarChart3, ShieldAlert, Users, AlertTriangle, FileWarning, Calendar, Tag, Camera, X, ClipboardCheck, Printer, Download, Gavel, Crosshair, Settings, TrendingUp, Minus, Award, Star, Shield, ScrollText, Crown, Fingerprint, AlertCircle, CheckCircle2, Info, Skull, Activity, Timer, TrendingDown, Zap, Target, CircleDot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Link } from "wouter";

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

interface ClassicValuationResponse {
  success: boolean;
  vehicle: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  conditionGrade: number;
  conditionLabel: string;
  valuation: {
    baseAuctionAverage: number;
    adjustedValue: number;
    rangeLow: number;
    rangeHigh: number;
    confidence: number;
    marketHeat: "Rising" | "Stable" | "Cooling";
    marketHeatReason: string;
    conditionMultiplier: number;
    notableAuctionResults: Array<{venue: string; price: number; date: string; notes: string}>;
    appraisalNarrative: string;
    era: string;
    desirabilityFactors: string[];
    investmentOutlook: "Strong Buy" | "Buy" | "Hold" | "Sell";
    knownIssues?: Array<{
      issue: string;
      severity: "Critical" | "Major" | "Moderate" | "Minor";
      estimatedCost: number;
      question: string;
      context: string;
    }>;
    marketVelocity?: {
      auctionSellThroughPct: number;
      avgDaysOnMarket: number;
      priceDirection12Month: number;
      bubbleRisk: "Low" | "Medium" | "High";
      bubbleRiskReason: string;
      demandLevel: "Very High" | "High" | "Moderate" | "Low" | "Niche";
      buyerPool: string;
    };
  } | null;
  comparables: {
    listings: Array<{title: string; price: string; url: string; location: string}>;
    count: number;
    avgPrice: number | null;
    lowestPrice: number | null;
    highestPrice: number | null;
    area: string;
  };
}

interface ClassicVinDecodeResult {
  success: boolean;
  year: string;
  make: string;
  model: string;
  trim: string | null;
  bodyStyle: string | null;
  engineCode: string | null;
  engineDescription: string | null;
  factoryCode: string | null;
  sequenceNumber: string | null;
  isPerformanceModel: boolean;
  decodingNotes: string;
  warnings: string[];
  confidence: number;
}

interface ProvenanceItem {
  id: string;
  label: string;
  description: string;
  bonusMin: number;
  bonusMax: number;
  icon: "matching" | "paper" | "survivor";
}

const PROVENANCE_ITEMS: ProvenanceItem[] = [
  {
    id: "matching_numbers",
    label: "Matching Numbers",
    description: "Engine/transmission serial numbers match the VIN — original drivetrain intact",
    bonusMin: 10,
    bonusMax: 20,
    icon: "matching",
  },
  {
    id: "paper_trail",
    label: "Paper Trail / Documentation",
    description: "Original window sticker, Protect-O-Plate, build sheet, or continuous service history",
    bonusMin: 5,
    bonusMax: 10,
    icon: "paper",
  },
  {
    id: "survivor_status",
    label: "Survivor / Unrestored Original",
    description: "Original paint, interior, and trim — unrestored 'time capsule' condition",
    bonusMin: 10,
    bonusMax: 15,
    icon: "survivor",
  },
];

interface ConditionItem {
  id: string;
  label: string;
  cost: number;
  category: string;
}

const CONDITION_ITEMS: ConditionItem[] = [
  { id: "rechrome_bumpers", label: "Re-chrome bumpers (set)", cost: 2200, category: "Chrome & Trim" },
  { id: "rechrome_trim", label: "Re-chrome trim pieces", cost: 800, category: "Chrome & Trim" },
  { id: "stainless_trim", label: "Stainless trim polish/restore", cost: 400, category: "Chrome & Trim" },
  { id: "emblems_badges", label: "Emblems/badges replacement", cost: 300, category: "Chrome & Trim" },

  { id: "show_repaint", label: "Full show-quality repaint", cost: 8000, category: "Paint & Body" },
  { id: "driver_repaint", label: "Driver-quality repaint", cost: 4500, category: "Paint & Body" },
  { id: "panel_repaint", label: "Panel repaint (1-2 panels)", cost: 600, category: "Paint & Body" },
  { id: "rust_minor", label: "Rust repair (minor surface)", cost: 500, category: "Paint & Body" },
  { id: "rust_structural", label: "Rust repair (structural/floor pans)", cost: 3000, category: "Paint & Body" },
  { id: "bondo_repair", label: "Body filler/Bondo repair", cost: 800, category: "Paint & Body" },
  { id: "dent_repair", label: "Dent repair (PDR)", cost: 300, category: "Paint & Body" },

  { id: "full_reupholster", label: "Full interior reupholster", cost: 3500, category: "Interior" },
  { id: "seat_vinyl", label: "Seat recover (vinyl)", cost: 1200, category: "Interior" },
  { id: "seat_leather", label: "Seat recover (leather)", cost: 2500, category: "Interior" },
  { id: "carpet_kit", label: "Carpet kit replacement", cost: 500, category: "Interior" },
  { id: "headliner", label: "Headliner replacement", cost: 400, category: "Interior" },
  { id: "dash_pad", label: "Dash pad replacement", cost: 600, category: "Interior" },
  { id: "door_panels", label: "Door panel restoration", cost: 800, category: "Interior" },
  { id: "steering_wheel", label: "Steering wheel restoration", cost: 350, category: "Interior" },

  { id: "engine_rebuild", label: "Engine rebuild", cost: 5000, category: "Mechanical" },
  { id: "carb_rebuild", label: "Carburetor rebuild", cost: 400, category: "Mechanical" },
  { id: "trans_rebuild", label: "Transmission rebuild", cost: 2500, category: "Mechanical" },
  { id: "rear_end_rebuild", label: "Rear end rebuild", cost: 1200, category: "Mechanical" },
  { id: "brake_overhaul", label: "Brake system overhaul", cost: 800, category: "Mechanical" },
  { id: "suspension_front", label: "Suspension rebuild (front)", cost: 1500, category: "Mechanical" },
  { id: "exhaust_system", label: "Exhaust system (headers + pipes)", cost: 1200, category: "Mechanical" },
  { id: "cooling_system", label: "Cooling system overhaul", cost: 600, category: "Mechanical" },
  { id: "fuel_system", label: "Fuel system (tank + lines)", cost: 900, category: "Mechanical" },
  { id: "electrical_partial", label: "Electrical rewiring (partial)", cost: 800, category: "Mechanical" },
  { id: "electrical_complete", label: "Electrical rewiring (complete)", cost: 2500, category: "Mechanical" },

  { id: "windshield", label: "Windshield replacement", cost: 400, category: "Glass & Weather" },
  { id: "rear_glass", label: "Rear glass replacement", cost: 350, category: "Glass & Weather" },
  { id: "door_glass", label: "Door glass replacement (pair)", cost: 300, category: "Glass & Weather" },
  { id: "weatherstripping", label: "Weatherstripping kit (complete)", cost: 500, category: "Glass & Weather" },
  { id: "convertible_top", label: "Convertible top replacement", cost: 1500, category: "Glass & Weather" },

  { id: "period_tires", label: "Period-correct tires (set)", cost: 800, category: "Wheels & Tires" },
  { id: "wheel_refinish", label: "Wheel restoration/refinish (set)", cost: 600, category: "Wheels & Tires" },
  { id: "hubcap_restore", label: "Hubcap/wheel cover restoration", cost: 300, category: "Wheels & Tires" },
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

function VinScanner({ onScan, onClose }: { onScan: (vin: string) => void; onClose: () => void }) {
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
        if (state === 2) {
          await inst.stop();
        }
      } catch {}
    };

    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (!mounted || !scannerRef.current) return;

        const scanner = new Html5Qrcode("classic-vin-scanner-region");
        html5QrCodeRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 15,
            qrbox: { width: 320, height: 80 },
            aspectRatio: 16 / 9,
          },
          (decodedText: string) => {
            if (!mounted || hasScannedRef.current) return;
            const cleaned = decodedText.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
            if (cleaned.length === 17) {
              hasScannedRef.current = true;
              stopScanner(scanner).then(() => {
                onScanRef.current(cleaned);
              });
            }
          },
          () => {}
        );

        if (!mounted) {
          await stopScanner(scanner);
        }
      } catch (err: any) {
        if (mounted) {
          setError(err?.message || "Unable to access camera. Please check permissions.");
        }
      }
    };

    startScanner();

    return () => {
      mounted = false;
      if (html5QrCodeRef.current) {
        stopScanner(html5QrCodeRef.current);
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center" data-testid="classic-vin-scanner-modal">
      <div className="w-full max-w-lg px-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Scan VIN Barcode</h3>
          <Button size="icon" variant="ghost" onClick={onClose} className="text-white" data-testid="classic-button-close-scanner">
            <X className="w-5 h-5" />
          </Button>
        </div>
        {error ? (
          <div className="text-sm text-destructive text-center py-8 bg-background rounded-md p-4">{error}</div>
        ) : (
          <div id="classic-vin-scanner-region" ref={scannerRef} className="rounded-md overflow-hidden w-full" />
        )}
        <p className="text-xs text-white/60 text-center">
          Hold the barcode horizontally across the scanning line
        </p>
      </div>
    </div>
  );
}

export default function ClassicValuator() {
  const { toast } = useToast();
  const [searchTab, setSearchTab] = useState("vin");
  const [vinInput, setVinInput] = useState("");
  const [mmyYear, setMmyYear] = useState("");
  const [mmyMake, setMmyMake] = useState("");
  const [mmyModel, setMmyModel] = useState("");
  const [mmyTrim, setMmyTrim] = useState("");
  const [mileageInput, setMileageInput] = useState("");
  const [conditionGrade, setConditionGrade] = useState("3.0");
  const [decoded, setDecoded] = useState<VinDecodeResult | null>(null);
  const [classicValuation, setClassicValuation] = useState<ClassicValuationResponse | null>(null);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(CATEGORIES));
  const [compArea, setCompArea] = useState("newyork");
  const [comparables, setComparables] = useState<ComparableResult[]>([]);
  const [numOwners, setNumOwners] = useState("1");
  const [numAccidents, setNumAccidents] = useState("0");
  const [titleStatus, setTitleStatus] = useState("clean");
  const [hasFrameDamage, setHasFrameDamage] = useState(false);
  const [hasAirbagDeploy, setHasAirbagDeploy] = useState(false);
  const [hasFloodDamage, setHasFloodDamage] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [leadAskingPrice, setLeadAskingPrice] = useState<number | null>(null);
  const [leadListingUrl, setLeadListingUrl] = useState<string | null>(null);
  const [leadTitle, setLeadTitle] = useState<string | null>(null);
  const [prefillApplied, setPrefillApplied] = useState(false);
  const [provenanceChecked, setProvenanceChecked] = useState<Set<string>>(new Set());
  const [classicVinDecode, setClassicVinDecode] = useState<ClassicVinDecodeResult | null>(null);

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
      window.history.replaceState({}, "", "/classic-valuator");
    }
  }, []);

  const handleScanResult = useCallback((scannedVin: string) => {
    setVinInput(scannedVin);
    setShowScanner(false);
    toast({ title: "VIN Scanned", description: `Captured: ${scannedVin}` });
  }, [toast]);

  const classicValuationMutation = useMutation({
    mutationFn: async (params: { year: number; make: string; model: string; trim: string; conditionGrade: number; area: string; mileage?: number }) => {
      const res = await apiRequest("POST", "/api/classic-valuator", params);
      return res.json() as Promise<ClassicValuationResponse>;
    },
    onSuccess: (data) => {
      setClassicValuation(data);
      if (data.comparables?.listings) {
        setComparables(data.comparables.listings);
      }
      toast({
        title: "Classic Valuation Complete",
        description: data.valuation ? `Fair Market Value: $${data.valuation.adjustedValue.toLocaleString()}` : "Valuation data retrieved.",
      });
    },
    onError: (error: Error) => {
      let msg = "Classic valuation failed";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {}
      toast({ title: "Valuation Failed", description: msg, variant: "destructive" });
    },
  });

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
      setClassicValuation(null);
      toast({
        title: "VIN Decoded",
        description: `${data.year || ""} ${data.make || ""} ${data.model || ""}`.trim() || "Vehicle information retrieved.",
      });
      if (data.year && data.make && data.model) {
        const mil = mileageInput.trim() ? parseInt(mileageInput.replace(/,/g, "")) : undefined;
        classicValuationMutation.mutate({
          year: parseInt(data.year),
          make: data.make,
          model: data.model,
          trim: data.trim || "",
          conditionGrade: parseFloat(conditionGrade) || 3,
          area: compArea,
          mileage: mil && mil > 0 ? mil : undefined,
        });
      }
    },
    onError: (error: Error) => {
      setDecoded(null);
      setClassicValuation(null);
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

  const classicVinDecodeMutation = useMutation({
    mutationFn: async (params: { vin: string; year?: string; make?: string }) => {
      const res = await apiRequest("POST", "/api/vin/classic-decode", params);
      return res.json() as Promise<ClassicVinDecodeResult>;
    },
    onSuccess: (data) => {
      setClassicVinDecode(data);
      if (data.year && data.make && data.model) {
        setDecoded({
          success: true,
          vin: vinInput.trim().toUpperCase(),
          year: data.year,
          make: data.make,
          model: data.model,
          trim: data.trim,
          bodyStyle: data.bodyStyle,
          engineType: data.engineDescription || data.engineCode,
          driveType: null,
          transmission: null,
          fuelType: null,
          cylinders: null,
          displacement: null,
          doors: null,
          gvwr: null,
          plantCountry: data.factoryCode,
          vehicleType: null,
          msrp: null,
          estimatedValueLow: null,
          estimatedValueHigh: null,
          wholesaleValue: null,
          retailValue: null,
          valuationNote: data.decodingNotes,
          conditionGrade: parseFloat(conditionGrade) || 3,
          mileageUsed: null,
          mileageIsActual: false,
        });
        setCheckedItems(new Set());
        setComparables([]);
        setClassicValuation(null);
        setProvenanceChecked(new Set());
        const mil = mileageInput.trim() ? parseInt(mileageInput.replace(/,/g, "")) : undefined;
        classicValuationMutation.mutate({
          year: parseInt(data.year),
          make: data.make,
          model: data.model,
          trim: data.trim || "",
          conditionGrade: parseFloat(conditionGrade) || 3,
          area: compArea,
          mileage: mil && mil > 0 ? mil : undefined,
        });
      }
      if (!data.year || !data.make || !data.model) {
        toast({
          title: "Partial VIN Decode",
          description: "Could not fully decode this classic VIN. Try entering Year/Make/Model manually on the MMY tab for a full valuation.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Classic VIN Decoded",
          description: `${data.year || ""} ${data.make || ""} ${data.model || ""} ${data.trim || ""}`.trim(),
        });
      }
    },
    onError: (error: Error) => {
      setClassicVinDecode(null);
      let msg = "Classic VIN decode failed";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {}
      toast({ title: "Classic Decode Failed", description: msg, variant: "destructive" });
    },
  });

  const mmyMutation = useMutation({
    mutationFn: async (params: { year: string; make: string; model: string; trim?: string; conditionGrade: number; area: string; mileage?: number }) => {
      const body: any = {
        year: parseInt(params.year),
        make: params.make,
        model: params.model,
        trim: params.trim || "",
        conditionGrade: params.conditionGrade,
        area: params.area,
      };
      if (params.mileage) body.mileage = params.mileage;
      const res = await apiRequest("POST", "/api/classic-valuator", body);
      return res.json() as Promise<ClassicValuationResponse>;
    },
    onSuccess: (data) => {
      setClassicValuation(data);
      if (data.comparables?.listings) {
        setComparables(data.comparables.listings);
      }
      setDecoded({
        success: true,
        vin: "",
        year: String(data.year),
        make: data.make,
        model: data.model,
        trim: data.trim || null,
        bodyStyle: null,
        engineType: null,
        driveType: null,
        transmission: null,
        fuelType: null,
        cylinders: null,
        displacement: null,
        doors: null,
        gvwr: null,
        plantCountry: null,
        vehicleType: null,
        msrp: null,
        estimatedValueLow: data.valuation?.rangeLow || null,
        estimatedValueHigh: data.valuation?.rangeHigh || null,
        wholesaleValue: data.valuation?.adjustedValue || null,
        retailValue: data.valuation?.rangeHigh || null,
        valuationNote: data.valuation?.appraisalNarrative || null,
        conditionGrade: data.conditionGrade,
        mileageUsed: null,
        mileageIsActual: false,
      });
      setCheckedItems(new Set());
      toast({
        title: "Vehicle Found",
        description: data.valuation ? `Fair Market Value: $${data.valuation.adjustedValue.toLocaleString()}` : "Vehicle information retrieved.",
      });
    },
    onError: (error: Error) => {
      setDecoded(null);
      setClassicValuation(null);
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

  const handleDecode = () => {
    const cleaned = vinInput.trim().toUpperCase();
    if (!cleaned) {
      toast({ title: "VIN Required", description: "Please enter a VIN to decode.", variant: "destructive" });
      return;
    }
    if (cleaned.length < 5) {
      toast({ title: "VIN Too Short", description: "VIN must be at least 5 characters.", variant: "destructive" });
      return;
    }

    setClassicVinDecode(null);
    setProvenanceChecked(new Set());

    const isModernVin = /^[A-HJ-NPR-Z0-9]{17}$/.test(cleaned);

    if (isModernVin) {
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
    } else {
      classicVinDecodeMutation.mutate({
        vin: cleaned,
        year: mmyYear.trim() || undefined,
        make: mmyMake.trim() || undefined,
      });
    }
  };

  const handleMmySearch = () => {
    if (!mmyYear.trim() || !mmyMake.trim() || !mmyModel.trim()) {
      toast({ title: "Missing Fields", description: "Year, make, and model are required.", variant: "destructive" });
      return;
    }
    setClassicValuation(null);
    const mil = mileageInput.trim() ? parseInt(mileageInput.replace(/,/g, "")) : undefined;
    mmyMutation.mutate({
      year: mmyYear.trim(),
      make: mmyMake.trim(),
      model: mmyModel.trim(),
      trim: mmyTrim.trim() || undefined,
      conditionGrade: parseFloat(conditionGrade) || 3,
      area: compArea,
      mileage: mil && mil > 0 ? mil : undefined,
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

  const provenanceBonus = useMemo(() => {
    if (provenanceChecked.size === 0) return { totalPct: 0, items: [] as { label: string; pct: number }[] };
    const items: { label: string; pct: number }[] = [];
    let totalPct = 0;
    for (const item of PROVENANCE_ITEMS) {
      if (provenanceChecked.has(item.id)) {
        const avgBonus = Math.round((item.bonusMin + item.bonusMax) / 2);
        items.push({ label: item.label, pct: avgBonus });
        totalPct += avgBonus;
      }
    }
    return { totalPct, items };
  }, [provenanceChecked]);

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

    const cappedPct = Math.min(totalPct, 85);

    const wsVal = classicValuation?.valuation?.adjustedValue || decoded?.wholesaleValue || decoded?.estimatedValueLow;
    const ppVal = classicValuation?.valuation ? Math.round(classicValuation.valuation.adjustedValue * 1.18) : decoded?.estimatedValueHigh;
    const rtVal = classicValuation?.valuation?.rangeHigh || decoded?.retailValue;
    const historyDollar = wsVal ? Math.round(wsVal * cappedPct / 100) : 0;
    const historyDollarPP = ppVal ? Math.round(ppVal * cappedPct / 100) : 0;
    const historyDollarRetail = rtVal ? Math.round(rtVal * cappedPct / 100) : 0;

    return {
      items,
      totalPct: cappedPct,
      wholesaleDeduction: historyDollar,
      privateDeduction: historyDollarPP,
      retailDeduction: historyDollarRetail,
    };
  }, [numOwners, numAccidents, titleStatus, hasFrameDamage, hasAirbagDeploy, hasFloodDamage, decoded, classicValuation]);

  const { totalWholesaleDeductions, totalPrivateDeductions, totalRetailDeductions, adjustedLow, adjustedHigh, adjustedRetail, provenanceWsBonus, provenancePpBonus, provenanceRtBonus } = useMemo(() => {
    const wsVal = classicValuation?.valuation?.adjustedValue || decoded?.wholesaleValue || decoded?.estimatedValueLow;
    const ppVal = classicValuation?.valuation ? Math.round(classicValuation.valuation.adjustedValue * 1.18) : decoded?.estimatedValueHigh;
    const rtVal = classicValuation?.valuation?.rangeHigh || decoded?.retailValue;

    const provWsBonus = wsVal && provenanceBonus.totalPct > 0 ? Math.round(wsVal * provenanceBonus.totalPct / 100) : 0;
    const provPpBonus = ppVal && provenanceBonus.totalPct > 0 ? Math.round(ppVal * provenanceBonus.totalPct / 100) : 0;
    const provRtBonus = rtVal && provenanceBonus.totalPct > 0 ? Math.round(rtVal * provenanceBonus.totalPct / 100) : 0;

    const repairTotal = totalRepairDeductions;
    const histWs = historyDeductions.wholesaleDeduction;
    const histPP = historyDeductions.privateDeduction;
    const histRt = historyDeductions.retailDeduction;

    const totalWs = repairTotal + histWs;
    const totalPP = repairTotal + histPP;
    const totalRt = repairTotal + histRt;
    const low = wsVal ? Math.max(0, (wsVal + provWsBonus) - totalWs) : null;
    const high = ppVal ? Math.max(0, (ppVal + provPpBonus) - totalPP) : null;
    const retail = rtVal ? Math.max(0, (rtVal + provRtBonus) - totalRt) : null;
    return { totalWholesaleDeductions: totalWs, totalPrivateDeductions: totalPP, totalRetailDeductions: totalRt, adjustedLow: low, adjustedHigh: high, adjustedRetail: retail, provenanceWsBonus: provWsBonus, provenancePpBonus: provPpBonus, provenanceRtBonus: provRtBonus };
  }, [decoded, classicValuation, totalRepairDeductions, historyDeductions, provenanceBonus]);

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

  const hasValuation = classicValuation?.valuation || (decoded?.estimatedValueLow && decoded?.estimatedValueHigh);

  return (
    <div className="h-full bg-background overflow-y-auto">
      {showScanner && (
        <VinScanner onScan={handleScanResult} onClose={() => setShowScanner(false)} />
      )}
      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/classics">
              <Button size="icon" variant="ghost" data-testid="classic-button-back">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div className="space-y-1">
              <h1 data-testid="classic-text-valuator-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
                <Gavel className="w-6 h-6 text-amber-400" />
                Classic Valuation Tool
              </h1>
              <p className="text-sm text-muted-foreground">
                VIN or Make / Model / Year auction-based valuation
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <Link href="/">
              <Button size="sm" variant="ghost" data-testid="classic-button-lead-hunter">
                <Crosshair className="w-4 h-4 mr-1" /> Lead Hunter
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="icon" variant="ghost" data-testid="classic-button-settings">
                <Settings className="w-5 h-5" />
              </Button>
            </Link>
            <Button
              size="sm"
              variant="outline"
              data-testid="classic-button-print"
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">Print</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-testid="classic-button-download-pdf"
              onClick={() => {
                const title = decoded
                  ? `${decoded.year || ""} ${decoded.make || ""} ${decoded.model || ""} Classic Valuation`.trim()
                  : "Classic Car Valuation";
                document.title = title;
                window.print();
                setTimeout(() => { document.title = "Classic Valuation Tool"; }, 1000);
              }}
            >
              <Download className="w-4 h-4 mr-1.5" />
              <span className="hidden sm:inline">Save PDF</span>
            </Button>
          </div>
        </div>

        {prefillApplied && (
          <div data-testid="classic-lead-prefill-banner" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-sm">
              <ClipboardCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <span className="font-medium">Sent from Classic Hunter</span>
                {leadTitle && <span className="text-muted-foreground"> — {leadTitle}</span>}
                {leadAskingPrice && <span className="text-muted-foreground"> — Asking ${leadAskingPrice.toLocaleString()}</span>}
              </span>
            </div>
            <Button size="sm" variant="ghost" className="text-xs shrink-0" onClick={() => { setPrefillApplied(false); setLeadAskingPrice(null); setLeadListingUrl(null); setLeadTitle(null); }}>
              <X className="w-3 h-3 mr-1" /> Dismiss
            </Button>
          </div>
        )}

        <Card className="overflow-visible">
          <div className="p-4 sm:p-6 space-y-6">
            <Tabs value={searchTab} onValueChange={setSearchTab}>
              <TabsList className="w-full" data-testid="classic-tabs-search-mode">
                <TabsTrigger value="vin" className="flex-1 gap-1.5" data-testid="classic-tab-vin-search">
                  <Hash className="w-3.5 h-3.5" />
                  VIN Search
                </TabsTrigger>
                <TabsTrigger value="mmy" className="flex-1 gap-1.5" data-testid="classic-tab-mmy-search">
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
                      data-testid="classic-input-vin"
                      placeholder="Enter VIN (5-17 characters)"
                      value={vinInput}
                      onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                      onKeyDown={handleKeyDown}
                      className="pl-9 font-mono text-sm tracking-wider"
                      maxLength={17}
                      disabled={decodeMutation.isPending || classicVinDecodeMutation.isPending}
                    />
                  </div>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => setShowScanner(true)}
                    disabled={decodeMutation.isPending || classicVinDecodeMutation.isPending}
                    className="lg:hidden"
                    data-testid="classic-button-scan-vin"
                  >
                    <Camera className="w-4 h-4" />
                  </Button>
                  <Button
                    data-testid="classic-button-decode-vin"
                    onClick={handleDecode}
                    disabled={decodeMutation.isPending || classicVinDecodeMutation.isPending}
                  >
                    {(decodeMutation.isPending || classicVinDecodeMutation.isPending) ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{(decodeMutation.isPending || classicVinDecodeMutation.isPending) ? "Decoding..." : "Decode VIN"}</span>
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Info className="w-3 h-3 shrink-0" />
                  Supports both modern 17-character VINs and pre-1981 classic VINs (5-13 characters). Classic VINs are decoded using AI analysis.
                </p>
              </TabsContent>

              <TabsContent value="mmy" className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Year
                    </label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        data-testid="classic-input-mmy-year"
                        placeholder="e.g. 1969"
                        value={mmyYear}
                        onChange={(e) => setMmyYear(e.target.value.replace(/[^0-9]/g, ""))}
                        onKeyDown={handleMmyKeyDown}
                        className="pl-9 text-sm"
                        maxLength={4}
                        disabled={mmyMutation.isPending}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Make
                    </label>
                    <Input
                      data-testid="classic-input-mmy-make"
                      placeholder="e.g. Ford"
                      value={mmyMake}
                      onChange={(e) => setMmyMake(e.target.value)}
                      onKeyDown={handleMmyKeyDown}
                      className="text-sm"
                      disabled={mmyMutation.isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Model
                    </label>
                    <Input
                      data-testid="classic-input-mmy-model"
                      placeholder="e.g. Mustang"
                      value={mmyModel}
                      onChange={(e) => setMmyModel(e.target.value)}
                      onKeyDown={handleMmyKeyDown}
                      className="text-sm"
                      disabled={mmyMutation.isPending}
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <div className="flex-1 space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Trim (optional)
                    </label>
                    <div className="relative">
                      <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        data-testid="classic-input-mmy-trim"
                        placeholder="e.g. Mach 1, SS 396"
                        value={mmyTrim}
                        onChange={(e) => setMmyTrim(e.target.value)}
                        onKeyDown={handleMmyKeyDown}
                        className="pl-9 text-sm"
                        disabled={mmyMutation.isPending}
                      />
                    </div>
                  </div>
                  <div className="flex items-end">
                    <Button
                      data-testid="classic-button-mmy-search"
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
                    data-testid="classic-input-mileage"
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
                      data-testid="classic-input-condition-grade"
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
                    data-testid="classic-slider-condition-grade"
                    type="range"
                    min="1.0"
                    max="5.0"
                    step="0.1"
                    value={conditionGrade || "3.0"}
                    onChange={(e) => setConditionGrade(e.target.value)}
                    disabled={decodeMutation.isPending || mmyMutation.isPending}
                    className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-amber-500"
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
                      data-testid={`classic-input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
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
                      data-testid={`classic-input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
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
                      data-testid={`classic-input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
                      value={field.value}
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? "N/A" : "Awaiting decode"}
                    />
                  </div>
                ))}
              </div>

              {classicVinDecode && (
                <>
                  <div className="flex items-center gap-2 pb-1 border-b">
                    <Fingerprint className="w-4 h-4 text-amber-400" />
                    <span className="text-sm font-medium">Classic VIN Decode (AI Analysis)</span>
                    <Badge variant="secondary" className="ml-auto text-[10px]">
                      {classicVinDecode.confidence}% confidence
                    </Badge>
                  </div>

                  <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
                    {classicVinDecode.isPerformanceModel && (
                      <div data-testid="classic-vin-performance-badge" className="flex items-center gap-2 text-sm">
                        <Crown className="w-4 h-4 text-amber-500" />
                        <span className="font-medium text-amber-500">Performance / Special Model Verified</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {classicVinDecode.engineCode && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Engine Code</span>
                          <p className="text-sm font-mono font-medium" data-testid="classic-vin-engine-code">{classicVinDecode.engineCode}</p>
                        </div>
                      )}
                      {classicVinDecode.engineDescription && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Engine</span>
                          <p className="text-sm font-medium" data-testid="classic-vin-engine-desc">{classicVinDecode.engineDescription}</p>
                        </div>
                      )}
                      {classicVinDecode.factoryCode && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Assembly Plant</span>
                          <p className="text-sm font-medium" data-testid="classic-vin-factory">{classicVinDecode.factoryCode}</p>
                        </div>
                      )}
                      {classicVinDecode.sequenceNumber && (
                        <div className="space-y-0.5">
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Sequence #</span>
                          <p className="text-sm font-mono font-medium" data-testid="classic-vin-sequence">{classicVinDecode.sequenceNumber}</p>
                        </div>
                      )}
                    </div>

                    {classicVinDecode.decodingNotes && (
                      <p className="text-xs text-muted-foreground italic leading-relaxed" data-testid="classic-vin-notes">
                        {classicVinDecode.decodingNotes}
                      </p>
                    )}

                    {classicVinDecode.warnings && classicVinDecode.warnings.length > 0 && (
                      <div className="space-y-1.5">
                        {classicVinDecode.warnings.map((warning, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2" data-testid={`classic-vin-warning-${i}`}>
                            <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span className="text-amber-600 dark:text-amber-400">{warning}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 pb-1 border-b">
                <ScrollText className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-medium">Provenance & Paperwork</span>
                {provenanceBonus.totalPct > 0 && (
                  <Badge variant="secondary" className="ml-auto text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    +{provenanceBonus.totalPct}% bonus
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Documented provenance adds measurable value. Check all that apply — each factor adds a percentage bonus to the base valuation.
              </p>
              <div className="space-y-1.5">
                {PROVENANCE_ITEMS.map(item => {
                  const isChecked = provenanceChecked.has(item.id);
                  return (
                    <label
                      key={item.id}
                      data-testid={`classic-checkbox-provenance-${item.id}`}
                      className={`flex items-start gap-3 py-2.5 px-3 rounded-md border cursor-pointer transition-colors ${isChecked ? "border-emerald-500/50 bg-emerald-500/5" : "hover:bg-muted/50"}`}
                    >
                      <Checkbox
                        checked={isChecked}
                        onCheckedChange={() => {
                          setProvenanceChecked(prev => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
                            return next;
                          });
                        }}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {item.icon === "matching" && <Fingerprint className="w-3.5 h-3.5 text-emerald-500" />}
                          {item.icon === "paper" && <ScrollText className="w-3.5 h-3.5 text-emerald-500" />}
                          {item.icon === "survivor" && <Crown className="w-3.5 h-3.5 text-emerald-500" />}
                          <span className="text-sm font-medium">{item.label}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
                      </div>
                      <span className="text-sm font-mono text-emerald-500 whitespace-nowrap">+{item.bonusMin}–{item.bonusMax}%</span>
                    </label>
                  );
                })}
              </div>

              {provenanceBonus.totalPct > 0 && hasValuation && (
                <div className="border-t pt-3 space-y-2">
                  <div className="space-y-0.5">
                    {provenanceBonus.items.map((item, i) => (
                      <div key={i} className="flex items-center justify-between gap-4 text-xs">
                        <span className="text-muted-foreground">{item.label}</span>
                        <span className="font-mono text-emerald-500">+{item.pct}%</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2 border-y">
                    <span className="text-sm font-medium">Total Provenance Bonus</span>
                    <span data-testid="classic-text-provenance-total-pct" className="text-base font-semibold font-mono text-emerald-500">
                      +{provenanceBonus.totalPct}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Wholesale Bonus</label>
                      <div data-testid="classic-text-provenance-wholesale" className="rounded-md border bg-emerald-500/5 px-3 py-2 text-base font-semibold text-emerald-500 font-mono">
                        +${provenanceWsBonus.toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Private Party Bonus</label>
                      <div data-testid="classic-text-provenance-private" className="rounded-md border bg-emerald-500/5 px-3 py-2 text-base font-semibold text-emerald-500 font-mono">
                        +${provenancePpBonus.toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Dealer/Show Bonus</label>
                      <div data-testid="classic-text-provenance-retail" className="rounded-md border bg-emerald-500/5 px-3 py-2 text-base font-semibold text-emerald-500 font-mono">
                        +${provenanceRtBonus.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Provenance bonuses are calculated as a percentage of the base auction value. Midpoint of the range is used for calculations.
                  </p>
                </div>
              )}

              <div className="flex items-center gap-2 pb-1 border-b">
                <Gavel className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-medium">Auction-Based Valuation</span>
                {classicValuation?.valuation?.era && (
                  <Badge variant="secondary" className="ml-auto text-[10px]">{classicValuation.valuation.era}</Badge>
                )}
              </div>

              {classicValuationMutation.isPending && (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Running auction-based classic valuation...</span>
                </div>
              )}

              {leadAskingPrice && decoded && hasValuation && (() => {
                const adjustedVal = classicValuation?.valuation?.adjustedValue || decoded.wholesaleValue || decoded.estimatedValueLow || 0;
                const spread = leadAskingPrice - adjustedVal;
                const spreadPct = adjustedVal > 0 ? Math.round((spread / adjustedVal) * 100) : 0;
                const isGoodDeal = spread < 0;
                const isFairDeal = spreadPct >= 0 && spreadPct <= 15;
                return (
                  <div data-testid="classic-lead-price-comparison" className={`rounded-lg border-2 p-4 space-y-2 ${isGoodDeal ? "border-emerald-500/50 bg-emerald-500/5" : isFairDeal ? "border-amber-500/50 bg-amber-500/5" : "border-red-500/30 bg-red-500/5"}`}>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Tag className="w-4 h-4 text-muted-foreground" />
                        <span className="text-sm font-medium">Classic Hunter Price Analysis</span>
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
                        <p className="text-base font-bold" data-testid="classic-text-asking-price">${leadAskingPrice.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Fair Market</p>
                        <p className="text-base font-bold text-amber-500">${adjustedVal.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Spread</p>
                        <p className={`text-base font-bold ${isGoodDeal ? "text-emerald-500" : isFairDeal ? "text-amber-500" : "text-red-500"}`} data-testid="classic-text-spread">
                          {spread >= 0 ? "+" : "-"}${Math.abs(spread).toLocaleString()} ({spreadPct >= 0 ? "+" : ""}{spreadPct}%)
                        </p>
                      </div>
                    </div>
                    <p className={`text-xs font-medium ${isGoodDeal ? "text-emerald-400" : isFairDeal ? "text-amber-400" : "text-red-400"}`}>
                      {isGoodDeal ? "Below fair market — strong buy opportunity" : isFairDeal ? "Near fair market — reasonable deal" : spreadPct <= 30 ? "Above fair market — negotiate down" : "Significantly above fair market — overpriced"}
                    </p>
                  </div>
                );
              })()}

              {classicValuation?.valuation ? (
                <div className="space-y-4">
                  <div className="text-center py-3 rounded-md border bg-muted/30">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Fair Market Value</p>
                    <p className="text-3xl font-bold text-amber-500" data-testid="classic-text-fair-market-value">
                      ${classicValuation.valuation.adjustedValue.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Range: ${classicValuation.valuation.rangeLow.toLocaleString()} — ${classicValuation.valuation.rangeHigh.toLocaleString()}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Wholesale (Auction)
                      </label>
                      <div
                        data-testid="classic-text-value-wholesale"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-amber-500"
                      >
                        ${classicValuation.valuation.adjustedValue.toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Private Party
                      </label>
                      <div
                        data-testid="classic-text-value-private"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-green-500"
                      >
                        ${Math.round(classicValuation.valuation.adjustedValue * 1.15).toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Dealer/Show Value
                      </label>
                      <div
                        data-testid="classic-text-value-retail"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-blue-500"
                      >
                        ${classicValuation.valuation.rangeHigh.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <span data-testid="classic-text-condition-grade-display" className="flex items-center gap-1">
                      Grade: <span className="font-medium text-foreground">{classicValuation.conditionGrade}/5</span>
                      {classicValuation.conditionLabel && <span>({classicValuation.conditionLabel})</span>}
                    </span>
                    {classicValuation.valuation.conditionMultiplier && (
                      <span className="flex items-center gap-1">
                        Multiplier: <span className="font-medium text-foreground">{classicValuation.valuation.conditionMultiplier}x</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Market:</span>
                      <Badge
                        variant="secondary"
                        className={
                          classicValuation.valuation.marketHeat === "Rising"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : classicValuation.valuation.marketHeat === "Stable"
                            ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                            : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        }
                        data-testid="classic-badge-market-heat"
                      >
                        {classicValuation.valuation.marketHeat === "Rising" && <TrendingUp className="w-3 h-3 mr-1" />}
                        {classicValuation.valuation.marketHeat === "Stable" && <Minus className="w-3 h-3 mr-1" />}
                        {classicValuation.valuation.marketHeat === "Cooling" && <TrendingUp className="w-3 h-3 mr-1 rotate-180" />}
                        {classicValuation.valuation.marketHeat}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Outlook:</span>
                      <Badge
                        variant="secondary"
                        className={
                          classicValuation.valuation.investmentOutlook === "Strong Buy"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : classicValuation.valuation.investmentOutlook === "Buy"
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : classicValuation.valuation.investmentOutlook === "Hold"
                            ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400"
                            : "bg-red-500/10 text-red-600 dark:text-red-400"
                        }
                        data-testid="classic-badge-investment-outlook"
                      >
                        {classicValuation.valuation.investmentOutlook}
                      </Badge>
                    </div>
                  </div>

                  {classicValuation.valuation.marketHeatReason && (
                    <p className="text-xs text-muted-foreground">{classicValuation.valuation.marketHeatReason}</p>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Confidence</span>
                      <span className="text-xs font-mono text-foreground" data-testid="classic-text-confidence">{classicValuation.valuation.confidence}%</span>
                    </div>
                    <Progress value={classicValuation.valuation.confidence} className="h-2" />
                  </div>

                  {classicValuation.valuation.appraisalNarrative && (
                    <p data-testid="classic-text-valuation-note" className="text-xs text-muted-foreground italic leading-relaxed">
                      {classicValuation.valuation.appraisalNarrative}
                    </p>
                  )}

                  {classicValuation.valuation.desirabilityFactors && classicValuation.valuation.desirabilityFactors.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Desirability Factors</label>
                      <div className="flex flex-wrap gap-1.5">
                        {classicValuation.valuation.desirabilityFactors.map((factor, i) => (
                          <Badge key={i} variant="outline" className="text-[10px]" data-testid={`classic-badge-factor-${i}`}>
                            <Star className="w-2.5 h-2.5 mr-1 text-amber-400" />
                            {factor}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {classicValuation.valuation.notableAuctionResults && classicValuation.valuation.notableAuctionResults.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Notable Auction Results</label>
                      <div className="border rounded-md divide-y max-h-48 overflow-y-auto">
                        {classicValuation.valuation.notableAuctionResults.map((result, i) => (
                          <div key={i} className="flex items-center gap-3 px-3 py-2 text-xs" data-testid={`classic-auction-result-${i}`}>
                            <span className="font-medium whitespace-nowrap">{result.venue}</span>
                            <span className="font-mono font-semibold text-amber-500 whitespace-nowrap">${result.price.toLocaleString()}</span>
                            <span className="text-muted-foreground whitespace-nowrap">{result.date}</span>
                            <span className="text-muted-foreground truncate flex-1">{result.notes}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {classicValuation.valuation.knownIssues && classicValuation.valuation.knownIssues.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Skull className="w-4 h-4 text-red-500" />
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Known Issues & Value Killers</label>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Model-specific problems that experienced buyers always check. Ask these questions before making an offer.
                      </p>
                      <div className="space-y-2">
                        {classicValuation.valuation.knownIssues.map((issue, i) => (
                          <div key={i} data-testid={`classic-known-issue-${i}`} className={`rounded-lg border p-3 space-y-1.5 ${
                            issue.severity === "Critical" ? "border-red-500/40 bg-red-500/5" :
                            issue.severity === "Major" ? "border-amber-500/40 bg-amber-500/5" :
                            issue.severity === "Moderate" ? "border-yellow-500/30 bg-yellow-500/5" :
                            "border-muted"
                          }`}>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className={`text-[10px] ${
                                  issue.severity === "Critical" ? "border-red-500/50 text-red-500" :
                                  issue.severity === "Major" ? "border-amber-500/50 text-amber-500" :
                                  issue.severity === "Moderate" ? "border-yellow-500/50 text-yellow-500" :
                                  "text-muted-foreground"
                                }`}>
                                  {issue.severity}
                                </Badge>
                                <span className="text-sm font-medium">{issue.issue}</span>
                              </div>
                              <span className="text-xs font-mono text-red-500 whitespace-nowrap">
                                ~${issue.estimatedCost.toLocaleString()} to fix
                              </span>
                            </div>
                            <div className="flex items-start gap-2 rounded-md bg-muted/50 px-2.5 py-2">
                              <CircleDot className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                              <span className="text-xs font-medium">{issue.question}</span>
                            </div>
                            <p className="text-xs text-muted-foreground">{issue.context}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground italic">
                        Total potential risk if all issues are present: ${classicValuation.valuation.knownIssues.reduce((sum, i) => sum + i.estimatedCost, 0).toLocaleString()}
                      </p>
                    </div>
                  )}

                  {classicValuation.valuation.marketVelocity && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Activity className="w-4 h-4 text-blue-500" />
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Market Velocity & Demand</label>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-md border px-3 py-2.5 space-y-1 text-center">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Sell-Through</div>
                          <div className="text-lg font-semibold text-foreground" data-testid="classic-text-sell-through">
                            {classicValuation.valuation.marketVelocity.auctionSellThroughPct}%
                          </div>
                          <div className="text-[10px] text-muted-foreground">at auction</div>
                        </div>
                        <div className="rounded-md border px-3 py-2.5 space-y-1 text-center">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Avg Days Listed</div>
                          <div className="text-lg font-semibold text-foreground" data-testid="classic-text-days-on-market">
                            {classicValuation.valuation.marketVelocity.avgDaysOnMarket}
                          </div>
                          <div className="text-[10px] text-muted-foreground">to sell</div>
                        </div>
                        <div className="rounded-md border px-3 py-2.5 space-y-1 text-center">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">12-Month Trend</div>
                          <div className={`text-lg font-semibold ${classicValuation.valuation.marketVelocity.priceDirection12Month >= 0 ? "text-emerald-500" : "text-red-500"}`} data-testid="classic-text-price-trend">
                            {classicValuation.valuation.marketVelocity.priceDirection12Month >= 0 ? "+" : ""}{classicValuation.valuation.marketVelocity.priceDirection12Month}%
                          </div>
                          <div className="text-[10px] text-muted-foreground">price change</div>
                        </div>
                        <div className="rounded-md border px-3 py-2.5 space-y-1 text-center">
                          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Demand</div>
                          <div className={`text-sm font-semibold ${
                            classicValuation.valuation.marketVelocity.demandLevel === "Very High" || classicValuation.valuation.marketVelocity.demandLevel === "High"
                              ? "text-emerald-500"
                              : classicValuation.valuation.marketVelocity.demandLevel === "Moderate"
                              ? "text-amber-500"
                              : "text-muted-foreground"
                          }`} data-testid="classic-text-demand-level">
                            {classicValuation.valuation.marketVelocity.demandLevel}
                          </div>
                          <div className="text-[10px] text-muted-foreground">level</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">Bubble Risk:</span>
                          <Badge
                            variant="secondary"
                            className={
                              classicValuation.valuation.marketVelocity.bubbleRisk === "Low"
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : classicValuation.valuation.marketVelocity.bubbleRisk === "Medium"
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                : "bg-red-500/10 text-red-600 dark:text-red-400"
                            }
                            data-testid="classic-badge-bubble-risk"
                          >
                            {classicValuation.valuation.marketVelocity.bubbleRisk === "Low" && <CheckCircle2 className="w-3 h-3 mr-1" />}
                            {classicValuation.valuation.marketVelocity.bubbleRisk === "Medium" && <AlertTriangle className="w-3 h-3 mr-1" />}
                            {classicValuation.valuation.marketVelocity.bubbleRisk === "High" && <AlertCircle className="w-3 h-3 mr-1" />}
                            {classicValuation.valuation.marketVelocity.bubbleRisk}
                          </Badge>
                        </div>
                      </div>

                      {classicValuation.valuation.marketVelocity.bubbleRiskReason && (
                        <p className="text-xs text-muted-foreground">{classicValuation.valuation.marketVelocity.bubbleRiskReason}</p>
                      )}

                      <div className="flex items-start gap-2 text-xs rounded-md border bg-muted/30 px-3 py-2">
                        <Target className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-medium">Buyer Profile: </span>
                          <span className="text-muted-foreground">{classicValuation.valuation.marketVelocity.buyerPool}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-muted-foreground">
                    Valuations based on auction data from Bring a Trailer, Cars & Bids, Mecum, Barrett-Jackson, and Hagerty price guides.
                  </p>
                </div>
              ) : hasValuation && decoded ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Wholesale (Auction)
                      </label>
                      <div
                        data-testid="classic-text-value-wholesale"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-amber-500"
                      >
                        ${(decoded.wholesaleValue || decoded.estimatedValueLow || 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Private Party
                      </label>
                      <div
                        data-testid="classic-text-value-private"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-green-500"
                      >
                        ${(decoded.estimatedValueHigh || 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Dealer/Show Value
                      </label>
                      <div
                        data-testid="classic-text-value-retail"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-blue-500"
                      >
                        ${(decoded.retailValue || Math.round((decoded.estimatedValueHigh || 0) * 1.22)).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span data-testid="classic-text-condition-grade-display" className="flex items-center gap-1">
                      Grade: <span className="font-medium text-foreground">{decoded.conditionGrade}/5</span>
                    </span>
                  </div>
                  {decoded.valuationNote && (
                    <p data-testid="classic-text-valuation-note" className="text-xs text-muted-foreground italic">
                      {decoded.valuationNote}
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Wholesale (Auction)
                    </label>
                    <Input
                      value=""
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? (decodeMutation.isPending || classicValuationMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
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
                      placeholder={decoded ? (decodeMutation.isPending || classicValuationMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Dealer/Show Value
                    </label>
                    <Input
                      value=""
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? (decodeMutation.isPending || classicValuationMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>

        {hasValuation && (
          <>
            <Card className="overflow-visible">
              <div className="p-4 sm:p-6 space-y-5">
                <div className="flex items-center gap-2 pb-1 border-b">
                  <BarChart3 className="w-4 h-4 text-amber-500" />
                  <span className="text-sm font-medium">Local Market Comparisons</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {comparables.length > 0
                    ? `Showing ${comparables.length} comparable listings${classicValuation?.comparables?.area ? ` in ${classicValuation.comparables.area}` : ""}.`
                    : `Search Craigslist for ${decoded?.make} ${decoded?.model} listings (all years) in your area to see what competitors are asking.`
                  }
                </p>

                {classicValuation?.comparables && (classicValuation.comparables.avgPrice || classicValuation.comparables.lowestPrice || classicValuation.comparables.highestPrice) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    {classicValuation.comparables.lowestPrice && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Lowest Asking</label>
                        <div data-testid="classic-text-comp-low" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
                          ${classicValuation.comparables.lowestPrice.toLocaleString()}
                        </div>
                      </div>
                    )}
                    {classicValuation.comparables.avgPrice && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Average Asking</label>
                        <div data-testid="classic-text-comp-avg" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
                          ${classicValuation.comparables.avgPrice.toLocaleString()}
                        </div>
                      </div>
                    )}
                    {classicValuation.comparables.highestPrice && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Highest Asking</label>
                        <div data-testid="classic-text-comp-high" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
                          ${classicValuation.comparables.highestPrice.toLocaleString()}
                        </div>
                      </div>
                    )}
                  </div>
                )}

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
                      <SelectTrigger data-testid="classic-select-comp-area">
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
                    data-testid="classic-button-search-comps"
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
                          <div data-testid="classic-text-comp-low" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
                            ${compPrices.low.toLocaleString()}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Average Asking</label>
                          <div data-testid="classic-text-comp-avg" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
                            ${compPrices.avg.toLocaleString()}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Highest Asking</label>
                          <div data-testid="classic-text-comp-high" className="rounded-md border bg-muted/50 px-3 py-2 text-base font-semibold text-amber-500">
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
                          <div key={i} data-testid={`classic-comp-listing-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                            <div className="flex-1 min-w-0">
                              <p className="truncate font-medium">{comp.title}</p>
                              <p className="text-xs text-muted-foreground flex items-center gap-1 flex-wrap">
                                <MapPin className="w-3 h-3" />
                                {comp.location}
                              </p>
                            </div>
                            <span className="font-mono font-semibold text-amber-500 whitespace-nowrap">{comp.price}</span>
                            {comp.url && (
                              <a href={comp.url} target="_blank" rel="noopener noreferrer" data-testid={`classic-link-comp-${i}`}>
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

            {decoded?.nhtsaHistory && (
              <Card className="overflow-visible">
                <div className="p-4 sm:p-6 space-y-5">
                  <div className="flex items-center gap-2 pb-1 border-b">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    <span className="text-sm font-medium">NHTSA Vehicle History</span>
                    <span className="text-xs text-muted-foreground ml-auto">Government Records</span>
                  </div>

                  {decoded.nhtsaHistory.safetyRating && (
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Safety Ratings (NCAP)
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                          { label: "Overall", val: decoded.nhtsaHistory.safetyRating.overallRating },
                          { label: "Front Crash", val: decoded.nhtsaHistory.safetyRating.frontCrash },
                          { label: "Side Crash", val: decoded.nhtsaHistory.safetyRating.sideCrash },
                          { label: "Rollover", val: decoded.nhtsaHistory.safetyRating.rollover },
                        ].map((r) => (
                          <div key={r.label} className="text-center rounded-md border px-2 py-2 space-y-1">
                            <div className="text-xs text-muted-foreground">{r.label}</div>
                            <div className="text-lg font-semibold" data-testid={`classic-text-safety-${r.label.toLowerCase().replace(/\s/g, "-")}`}>
                              {r.val && r.val !== "Not Rated" ? `${r.val}/5` : "N/A"}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-md border px-3 py-3 space-y-1">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">Recalls</div>
                      <div className="text-xl font-semibold" data-testid="classic-text-recall-count">
                        {decoded.nhtsaHistory.recallCount}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {decoded.nhtsaHistory.recallCount === 0 ? "No open recalls" : `${decoded.nhtsaHistory.recallCount} recall${decoded.nhtsaHistory.recallCount !== 1 ? "s" : ""} issued`}
                      </div>
                    </div>
                    <div className="rounded-md border px-3 py-3 space-y-1">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">NHTSA Complaints</div>
                      <div className="text-xl font-semibold" data-testid="classic-text-complaint-count">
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
                      <div className={`text-xl font-semibold ${decoded.nhtsaHistory.totalInjuries > 0 ? "text-red-500" : ""}`} data-testid="classic-text-injury-count">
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
                        data-testid="classic-button-toggle-recalls"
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
                        data-testid="classic-button-toggle-complaints"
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
                      <SelectTrigger data-testid="classic-select-num-owners">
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
                      <SelectTrigger data-testid="classic-select-num-accidents">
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
                    <SelectTrigger data-testid="classic-select-title-status">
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
                      data-testid="classic-checkbox-frame-damage"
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
                      data-testid="classic-checkbox-airbag-deploy"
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
                      data-testid="classic-checkbox-flood-damage"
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
                      <span data-testid="classic-text-history-total-pct" className="text-base font-semibold font-mono text-red-500">
                        -{historyDeductions.totalPct}%
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Wholesale</label>
                        <div data-testid="classic-text-history-deduct-wholesale" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${historyDeductions.wholesaleDeduction.toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Private Party</label>
                        <div data-testid="classic-text-history-deduct-private" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${historyDeductions.privateDeduction.toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Dealer/Show</label>
                        <div data-testid="classic-text-history-deduct-retail" className="rounded-md border bg-red-500/5 px-3 py-2 text-base font-semibold text-red-500 font-mono">
                          -${historyDeductions.retailDeduction.toLocaleString()}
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
                  <Wrench className="w-4 h-4 text-amber-500" />
                  <span className="text-sm font-medium">Condition Adjustments</span>
                  {multiplier !== 1.0 && (
                    <span className="text-xs text-muted-foreground ml-auto">
                      {decoded?.vehicleType || decoded?.bodyStyle} cost multiplier: {multiplier}x
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Check any restoration or reconditioning the vehicle needs. Costs are deducted from the estimated value to calculate the adjusted resale price.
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
                          data-testid={`classic-button-category-${category.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                          onClick={() => toggleCategory(category)}
                          className="flex items-center gap-2 w-full px-3 py-2 text-left text-sm font-medium hover-elevate rounded-md"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>{category}</span>
                          <span className="text-xs text-muted-foreground ml-auto flex items-center gap-3 flex-wrap">
                            {checkedCount > 0 && (
                              <span className="text-amber-500 font-medium">{checkedCount} selected &middot; -${categoryCost.toLocaleString()}</span>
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
                                  data-testid={`classic-checkbox-condition-${item.id}`}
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
                            <span className="font-mono text-amber-500">-${d.cost.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 py-2 border-y">
                    <span className="text-sm font-medium">Repair Deductions</span>
                    <span data-testid="classic-text-repair-deductions" className="text-base font-semibold font-mono text-amber-500">
                      {totalRepairDeductions > 0 ? `-$${totalRepairDeductions.toLocaleString()}` : "$0"}
                    </span>
                  </div>
                  {historyDeductions.wholesaleDeduction > 0 && (
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      <span>+ History deduction (wholesale)</span>
                      <span className="font-mono text-red-500">-${historyDeductions.wholesaleDeduction.toLocaleString()}</span>
                    </div>
                  )}
                  {provenanceBonus.totalPct > 0 && (
                    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
                      <span>+ Provenance bonus (wholesale)</span>
                      <span className="font-mono text-emerald-500">+${provenanceWsBonus.toLocaleString()}</span>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Final Adjusted Values (repairs{historyDeductions.totalPct > 0 ? " + history" : ""}{provenanceBonus.totalPct > 0 ? " + provenance" : ""})
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Wholesale
                        </label>
                        <div
                          data-testid="classic-text-adjusted-wholesale"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalWholesaleDeductions > 0 ? "text-amber-500 bg-amber-500/5" : "text-amber-500 bg-muted/50"}`}
                        >
                          ${(adjustedLow ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Private Party
                        </label>
                        <div
                          data-testid="classic-text-adjusted-private"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalPrivateDeductions > 0 ? "text-amber-500 bg-amber-500/5" : "text-green-500 bg-muted/50"}`}
                        >
                          ${(adjustedHigh ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                          Dealer/Show
                        </label>
                        <div
                          data-testid="classic-text-adjusted-retail"
                          className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalRetailDeductions > 0 ? "text-amber-500 bg-amber-500/5" : "text-blue-500 bg-muted/50"}`}
                        >
                          ${(adjustedRetail ?? 0).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Restoration cost estimates are averages for classic/vintage vehicles.{multiplier !== 1.0 ? ` Costs adjusted ${multiplier}x for ${decoded?.vehicleType || decoded?.bodyStyle || "vehicle"} type.` : ""}{historyDeductions.totalPct > 0 ? ` History deduction of ${historyDeductions.totalPct}% applied to all tiers.` : ""}{provenanceBonus.totalPct > 0 ? ` Provenance bonus of +${provenanceBonus.totalPct}% applied to all tiers.` : ""} Actual costs may vary by region and shop.
                  </p>
                </div>
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

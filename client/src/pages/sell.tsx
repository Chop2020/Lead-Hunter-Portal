import { useState, useRef, useCallback, useEffect } from "react";
import { Camera, X, Loader2, Phone, ChevronRight, ChevronLeft, MapPin, Shield, Zap, Clock, CheckCircle, AlertTriangle, Car, DollarSign, TrendingUp, Timer, ImagePlus, Star, BadgeCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const PHOTO_POSITIONS = ["Front", "Rear", "Left Side", "Right Side", "Interior"] as const;
type PhotoPosition = typeof PHOTO_POSITIONS[number];

function PhotoSlot({ position, file, onSelect }: { position: PhotoPosition; file: File | null; onSelect: (f: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      className="relative aspect-square rounded-xl overflow-hidden flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 border-2"
      style={{ background: preview ? "transparent" : "#f8fafc", borderStyle: "dashed", borderColor: preview ? "#f97316" : "#cbd5e1" }}
      data-testid={`photo-slot-${position.toLowerCase().replace(/\s/g, "-")}`}
    >
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onSelect(f); }} />
      {preview ? (
        <img src={preview} alt={position} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <>
          <ImagePlus className="w-5 h-5 text-slate-400" />
          <span className="text-[10px] font-semibold text-center px-1 leading-tight text-slate-500">{position}</span>
        </>
      )}
      {preview && (
        <div className="absolute bottom-0 inset-x-0 py-1 text-center bg-black/50">
          <span className="text-[9px] font-bold text-orange-300 uppercase tracking-wider">{position}</span>
        </div>
      )}
    </button>
  );
}

function VinScannerInline({ onVinDetected, onClose }: { onVinDetected: (vin: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [scanStatus, setScanStatus] = useState("Starting camera...");
  const streamRef = useRef<MediaStream | null>(null);
  const cleanup = useCallback(() => {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  }, []);
  useEffect(() => {
    let mounted = true;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (!mounted) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
        if (mounted) setScanStatus("Camera ready — tap SNAP to read VIN");
      } catch (err: any) {
        if (!mounted) return;
        const msg = err?.message || "";
        if (msg.includes("NotAllowed") || msg.includes("Permission")) setError("Camera access denied. Please allow camera permissions.");
        else setError("Unable to access camera. You can type the VIN manually.");
      }
    };
    start();
    return () => { mounted = false; cleanup(); };
  }, [cleanup]);
  const handleSnap = async () => {
    const video = videoRef.current; const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;
    setOcrLoading(true); setScanStatus("Reading VIN from photo...");
    try {
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const res = await fetch("/api/vin-ocr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: dataUrl }) });
      const data = await res.json();
      if (data.vin) { cleanup(); onVinDetected(data.vin); }
      else setScanStatus("Could not read VIN. Try again or type it manually.");
    } catch { setScanStatus("Error reading VIN. Try again."); }
    finally { setOcrLoading(false); }
  };
  return (
    <div className="fixed inset-0 z-50 bg-black" data-testid="sell-vin-scanner">
      <canvas ref={canvasRef} className="hidden" />
      {error ? (
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <p className="text-slate-600 text-sm">{error}</p>
            <button className="mt-4 w-full py-3 rounded-xl font-bold text-white bg-orange-500" onClick={() => { cleanup(); onClose(); }} data-testid="button-close-sell-scanner">Close & Type VIN</button>
          </div>
        </div>
      ) : (
        <>
          <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted autoPlay data-testid="video-sell-scanner" />
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative" style={{ width: "80%", maxWidth: "500px" }}>
              <div className="border-2 border-orange-400/80 rounded-lg bg-orange-400/5" style={{ aspectRatio: "5/1", width: "100%" }}>
                <div className="absolute inset-0 flex items-center"><div className="w-full h-0.5 bg-orange-500 animate-pulse" /></div>
              </div>
            </div>
          </div>
        </>
      )}
      <button onClick={() => { cleanup(); onClose(); }} className="absolute z-20 w-12 h-12 rounded-full flex items-center justify-center text-white border border-white/20 bg-black/60" style={{ top: "max(1rem, env(safe-area-inset-top, 0px))", left: "max(1rem, env(safe-area-inset-left, 0px))" }} data-testid="button-close-sell-scanner"><X className="w-6 h-6" /></button>
      {!error && (
        <button onClick={handleSnap} disabled={ocrLoading} className="absolute z-20 w-20 h-20 rounded-full flex flex-col items-center justify-center gap-1 border-[3px] border-white/80 active:scale-95 transition-transform disabled:opacity-70 bg-orange-500" style={{ top: "max(1rem, env(safe-area-inset-top, 0px))", right: "max(1rem, env(safe-area-inset-right, 0px))", boxShadow: "0 4px 20px rgba(249,115,22,0.4)" }} data-testid="button-snap-sell-vin">
          {ocrLoading ? <Loader2 className="w-8 h-8 text-white animate-spin" /> : <><Camera className="w-7 h-7 text-white" /><span className="text-[9px] font-bold text-white uppercase">SNAP</span></>}
        </button>
      )}
      <div className="absolute bottom-0 left-0 right-0 z-10 px-4 bg-gradient-to-t from-black/80 to-transparent" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}>
        <div className="text-center py-2">
          <p className="text-sm text-white font-medium">{scanStatus}</p>
          <p className="text-[10px] text-white/50 mt-1">Point at VIN plate or sticker, then tap SNAP</p>
        </div>
      </div>
    </div>
  );
}

const LOADING_STEPS = [
  { text: "Scanning Manheim Market Data...", duration: 2500 },
  { text: "Checking Local Florida Demand...", duration: 2000 },
  { text: "Calculating Sentinel Value...", duration: 2500 },
];

function LoadingScreen() {
  const [stepIdx, setStepIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let cancelled = false; let totalElapsed = 0;
    const totalDuration = LOADING_STEPS.reduce((s, st) => s + st.duration, 0);
    const interval = setInterval(() => {
      if (cancelled) return;
      totalElapsed += 50;
      const pct = Math.min(95, (totalElapsed / totalDuration) * 100);
      setProgress(pct);
      let cumulative = 0;
      for (let i = 0; i < LOADING_STEPS.length; i++) {
        cumulative += LOADING_STEPS[i].duration;
        if (totalElapsed < cumulative) { setStepIdx(i); break; }
        if (i === LOADING_STEPS.length - 1) setStepIdx(i);
      }
    }, 50);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);
  return (
    <div className="h-full flex items-center justify-center p-6 bg-white overflow-y-auto">
      <div className="max-w-sm w-full text-center space-y-10">
        <div className="relative w-20 h-20 mx-auto">
          <div className="absolute inset-0 rounded-full border-[3px] border-slate-100" />
          <div className="absolute inset-0 rounded-full border-[3px] border-transparent" style={{ borderTopColor: "#f97316", borderRightColor: "#f97316", animation: "spin 1s linear infinite" }} />
          <div className="absolute inset-0 flex items-center justify-center">
            <Zap className="w-8 h-8 text-orange-500" />
          </div>
        </div>
        <div className="space-y-4">
          {LOADING_STEPS.map((step, i) => (
            <div key={i} className="flex items-center gap-3 justify-center">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center transition-all duration-300 ${i < stepIdx ? "bg-orange-500" : i === stepIdx ? "bg-orange-100 ring-2 ring-orange-400" : "bg-slate-100"}`}>
                {i < stepIdx && <CheckCircle className="w-3 h-3 text-white" />}
                {i === stepIdx && <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />}
              </div>
              <span className={`text-sm font-medium transition-colors duration-300 ${i <= stepIdx ? "text-slate-800" : "text-slate-300"}`} data-testid={`text-loading-step-${i}`}>{step.text}</span>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-orange-500 transition-all duration-200" style={{ width: `${progress}%` }} data-testid="progress-bar" />
          </div>
          <p className="text-xs text-slate-400">{Math.round(progress)}% Complete</p>
        </div>
      </div>
    </div>
  );
}

type EstimateResult = {
  year: number; make: string; model: string;
  estimateLow: number; estimateHigh: number; leadId: number;
  isPartial?: boolean; quickCashOffer?: number; adjMmr?: number;
  wholesaleMargin?: number; transportFee?: number; reconBuffer?: number;
  competitorOffer?: number; competitorBeat?: number | null;
  canBeatCompetitor?: boolean; landedCost?: number; offerExpiresAt?: string;
};
type EntryMode = "plate" | "vin" | "ymm";

const US_STATES = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC"];
const COMMON_MAKES = ["Acura","Alfa Romeo","Aston Martin","Audi","Bentley","BMW","Buick","Cadillac","Chevrolet","Chrysler","Dodge","Ferrari","Fiat","Ford","Genesis","GMC","Honda","Hyundai","Infiniti","Jaguar","Jeep","Kia","Lamborghini","Land Rover","Lexus","Lincoln","Lotus","Maserati","Mazda","McLaren","Mercedes-Benz","Mini","Mitsubishi","Nissan","Porsche","Ram","Rolls-Royce","Subaru","Tesla","Toyota","Volkswagen","Volvo"];

function CountdownTimer({ expiresAt }: { expiresAt: string }) {
  const [timeLeft, setTimeLeft] = useState({ hours: 0, minutes: 0, seconds: 0 });
  useEffect(() => {
    const target = new Date(expiresAt).getTime();
    const update = () => { const diff = Math.max(0, target - Date.now()); setTimeLeft({ hours: Math.floor(diff / 3600000), minutes: Math.floor((diff % 3600000) / 60000), seconds: Math.floor((diff % 60000) / 1000) }); };
    update(); const interval = setInterval(update, 1000); return () => clearInterval(interval);
  }, [expiresAt]);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="flex items-center justify-center gap-2" data-testid="countdown-timer">
      <Timer className="w-4 h-4 text-orange-500" />
      <div className="flex gap-1 font-mono text-lg font-black">
        <span className="px-2 py-1 rounded-lg text-slate-800 bg-orange-50 border border-orange-200">{pad(timeLeft.hours)}</span>
        <span className="text-orange-500">:</span>
        <span className="px-2 py-1 rounded-lg text-slate-800 bg-orange-50 border border-orange-200">{pad(timeLeft.minutes)}</span>
        <span className="text-orange-500">:</span>
        <span className="px-2 py-1 rounded-lg text-slate-800 bg-orange-50 border border-orange-200">{pad(timeLeft.seconds)}</span>
      </div>
    </div>
  );
}

function ResultsScreen({ result, onReset }: { result: EstimateResult; onReset: () => void }) {
  const hasQuickCash = !!result.quickCashOffer && result.quickCashOffer > 0;
  return (
    <div className="h-full bg-white flex flex-col overflow-y-auto">
      {/* Header */}
      <div className="bg-slate-900 px-5 py-4 flex items-center justify-between">
        <div>
          <span className="text-white font-black text-xl tracking-tight">FL<span className="text-orange-400">Car</span>buys</span>
        </div>
        <button onClick={onReset} className="text-xs text-slate-400 hover:text-white transition-colors" data-testid="button-submit-another">Start Over</button>
      </div>

      <div className="flex-1 px-5 py-8 max-w-lg mx-auto w-full space-y-6">
        {/* Vehicle */}
        <div className="text-center">
          <div className="inline-flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 text-xs font-bold px-3 py-1.5 rounded-full mb-3">
            <CheckCircle className="w-3.5 h-3.5" /> Offer Ready
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight" data-testid="text-estimate-title">
            {result.isPartial ? "Estimated Range" : "Your 72-Hour Cash Offer"}
          </h2>
          <p className="text-slate-500 mt-1 font-medium" data-testid="text-estimate-vehicle">
            {result.year} {result.make} {result.model}
          </p>
        </div>

        {/* Countdown */}
        {hasQuickCash && !result.isPartial && result.offerExpiresAt && (
          <div className="text-center space-y-1">
            <p className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">Offer expires in</p>
            <CountdownTimer expiresAt={result.offerExpiresAt} />
          </div>
        )}

        {/* Main Offer Card */}
        {hasQuickCash && !result.isPartial ? (
          <div className="rounded-2xl border-2 border-orange-200 overflow-hidden shadow-lg">
            <div className="bg-orange-500 py-3 px-5 text-center">
              <p className="text-white/80 text-xs font-bold uppercase tracking-widest">Guaranteed Cash Offer</p>
            </div>
            <div className="bg-white py-8 px-6 text-center">
              <span className="text-6xl font-black text-slate-900" data-testid="text-quick-cash-offer">${result.quickCashOffer!.toLocaleString()}</span>
              <div className="mt-6 space-y-2 text-left bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">ADJ MMR (Market Value)</span>
                  <span className="text-slate-700 font-semibold" data-testid="text-adj-mmr">${result.adjMmr?.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Wholesale Margin (12%)</span>
                  <span className="text-red-500 font-semibold" data-testid="text-wholesale-margin">−${result.wholesaleMargin?.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Central FL Transport</span>
                  <span className="text-red-500 font-semibold" data-testid="text-transport-fee">−$500</span>
                </div>
                {(result.reconBuffer ?? 0) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-500">Recon Buffer (Fair Condition)</span>
                    <span className="text-red-500 font-semibold" data-testid="text-recon-buffer">−${result.reconBuffer?.toLocaleString()}</span>
                  </div>
                )}
                <div className="h-px bg-slate-200 my-1" />
                <div className="flex justify-between font-bold">
                  <span className="text-slate-800">Your Cash Price</span>
                  <span className="text-orange-500">${result.quickCashOffer!.toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-slate-200 overflow-hidden shadow-sm">
            <div className="bg-slate-800 py-3 px-5 text-center">
              <p className="text-white/70 text-xs font-bold uppercase tracking-widest">Estimated Value Range</p>
            </div>
            <div className="bg-white py-8 px-6 text-center">
              <div className="flex items-end justify-center gap-4">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Low</p>
                  <span className="text-4xl font-black text-slate-700" data-testid="text-estimate-low">${result.estimateLow.toLocaleString()}</span>
                </div>
                <span className="text-2xl text-slate-300 pb-1">—</span>
                <div>
                  <p className="text-xs text-orange-500 uppercase tracking-wider mb-1">High</p>
                  <span className="text-4xl font-black text-orange-500" data-testid="text-estimate-high">${result.estimateHigh.toLocaleString()}</span>
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-4">Based on real-time Florida market data & Sentinel AI</p>
            </div>
          </div>
        )}

        {/* Competitor beat */}
        {result.canBeatCompetitor && result.competitorBeat != null && (
          <div className="flex items-start gap-3 rounded-xl p-4 bg-green-50 border border-green-200" data-testid="competitor-beat-banner">
            <TrendingUp className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-bold text-green-700">We beat their offer by ${result.competitorBeat.toLocaleString()}!</p>
              <p className="text-xs text-green-600/80 mt-0.5">Their offer: ${result.competitorOffer?.toLocaleString()} — Ours: ${result.quickCashOffer?.toLocaleString()}</p>
            </div>
          </div>
        )}
        {result.canBeatCompetitor === false && result.competitorOffer && (
          <div className="flex items-start gap-3 rounded-xl p-4 bg-amber-50 border border-amber-200" data-testid="competitor-no-beat-banner">
            <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700 leading-relaxed">Their offer of ${result.competitorOffer.toLocaleString()} is strong. Our best guaranteed cash price is ${result.quickCashOffer?.toLocaleString()}. We may find additional value in person.</p>
          </div>
        )}
        {result.isPartial && (
          <div className="flex items-start gap-3 rounded-xl p-4 bg-amber-50 border border-amber-200" data-testid="disclaimer-ymm">
            <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-xs text-amber-700 leading-relaxed">For a <span className="font-bold">72-Hour Guaranteed Cash Price</span>, please provide a VIN or Plate next time.</p>
          </div>
        )}

        {/* CTA */}
        <button
          className="w-full py-5 rounded-2xl font-black text-lg text-white tracking-wide flex items-center justify-center gap-3 active:scale-[0.98] transition-transform bg-orange-500 hover:bg-orange-600 shadow-lg shadow-orange-200"
          onClick={() => {
            const offerStr = hasQuickCash && !result.isPartial ? `Cash Offer: $${result.quickCashOffer!.toLocaleString()}` : `Est: $${result.estimateLow.toLocaleString()}-$${result.estimateHigh.toLocaleString()}`;
            const msg = encodeURIComponent(`I'd like to schedule a 15-minute inspection for my ${result.year} ${result.make} ${result.model} (${offerStr})`);
            window.open(`sms:?body=${msg}`, "_self");
          }}
          data-testid="button-schedule-inspection"
        >
          <MapPin className="w-5 h-5" />
          Schedule My Free Inspection
        </button>

        {/* Trust strip */}
        <div className="flex items-center justify-center gap-4 flex-wrap text-slate-400 text-xs">
          <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> 15-Minute Process</span>
          <span className="w-px h-3 bg-slate-200" />
          <span className="flex items-center gap-1"><Shield className="w-3 h-3" /> No Obligation</span>
          <span className="w-px h-3 bg-slate-200" />
          <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> Polk County, FL</span>
        </div>
      </div>

      <footer className="text-center py-4 border-t border-slate-100">
        <p className="text-[10px] text-slate-400">FLCarbuys — Powered by Sentinel AI</p>
      </footer>
    </div>
  );
}

export default function SellPage() {
  const [step, setStep] = useState(1);
  const [entryMode, setEntryMode] = useState<EntryMode>("plate");
  const [vin, setVin] = useState("");
  const [plate, setPlate] = useState("");
  const [plateState, setPlateState] = useState("FL");
  const [plateLookupLoading, setPlateLookupLoading] = useState(false);
  const [plateLookupResult, setPlateLookupResult] = useState<{ vin: string; year: string; make: string; model: string } | null>(null);
  const [plateLookupError, setPlateLookupError] = useState("");
  const [ymmYear, setYmmYear] = useState("");
  const [ymmMake, setYmmMake] = useState("");
  const [ymmModel, setYmmModel] = useState("");
  const [ymmTrim, setYmmTrim] = useState("");
  const [mileage, setMileage] = useState("");
  const [condition, setCondition] = useState<"excellent" | "good" | "fair">("good");
  const [competitorOffer, setCompetitorOffer] = useState("");
  const [phone, setPhone] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<EstimateResult | null>(null);
  const [labeledPhotos, setLabeledPhotos] = useState<Partial<Record<PhotoPosition, File>>>({});
  const { toast } = useToast();

  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 35 }, (_, i) => String(currentYear + 1 - i));

  const handlePlateLookup = async () => {
    if (!plate.trim() || !plateState) return;
    setPlateLookupLoading(true); setPlateLookupError(""); setPlateLookupResult(null);
    try {
      const res = await fetch("/api/sell/plate-lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plate: plate.trim().toUpperCase(), state: plateState }) });
      const data = await res.json();
      if (res.ok && data.vin) { setPlateLookupResult(data); setVin(data.vin); }
      else setPlateLookupError(data.message || "Could not find VIN for this plate. Try entering your VIN directly.");
    } catch { setPlateLookupError("Lookup failed. Please try VIN entry instead."); }
    finally { setPlateLookupLoading(false); }
  };

  const handleSubmit = async () => {
    if (entryMode === "ymm") {
      if (!ymmYear || !ymmMake || !ymmModel) { toast({ title: "Missing info", description: "Please select Year, Make, and Model.", variant: "destructive" }); return; }
    } else {
      const effectiveVin = vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
      if (effectiveVin.length !== 17) { toast({ title: "Invalid VIN", description: "Please enter a valid 17-character VIN.", variant: "destructive" }); return; }
    }
    if (!mileage || parseInt(mileage) < 0) { toast({ title: "Mileage required", description: "Please enter the current mileage.", variant: "destructive" }); return; }
    setSubmitting(true);
    try {
      const formData = new FormData();
      if (entryMode === "ymm") {
        formData.append("entryMode", "ymm"); formData.append("year", ymmYear); formData.append("make", ymmMake); formData.append("model", ymmModel);
        if (ymmTrim) formData.append("trim", ymmTrim);
      } else {
        formData.append("entryMode", "vin"); formData.append("vin", vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase());
      }
      formData.append("mileage", mileage); formData.append("condition", condition);
      if (competitorOffer) formData.append("competitorOffer", competitorOffer);
      formData.append("sellerPhone", phone); formData.append("sellerName", ""); formData.append("sellerEmail", "");
      const photoEntries = Object.entries(labeledPhotos) as [PhotoPosition, File][];
      const positionsUsed: string[] = [];
      for (const [position, file] of photoEntries) { formData.append("photos", file); positionsUsed.push(position); }
      if (positionsUsed.length > 0) formData.append("photoPositions", JSON.stringify(positionsUsed));
      const res = await fetch("/api/sell/submit", { method: "POST", body: formData });
      if (!res.ok) { const err = await res.json(); throw new Error(err.message || "Submission failed"); }
      const data = await res.json();
      setResult(data);
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Something went wrong. Please try again.", variant: "destructive" });
    } finally { setSubmitting(false); }
  };

  const handleReset = () => {
    setResult(null); setStep(1); setVin(""); setMileage(""); setPhone(""); setPlate(""); setPlateLookupResult(null);
    setPlateLookupError(""); setYmmYear(""); setYmmMake(""); setYmmModel(""); setYmmTrim("");
    setCondition("good"); setCompetitorOffer(""); setLabeledPhotos({});
  };

  if (showScanner) return <VinScannerInline onVinDetected={(v) => { setVin(v); setEntryMode("vin"); setShowScanner(false); }} onClose={() => setShowScanner(false)} />;
  if (submitting) return <LoadingScreen />;
  if (result) return <ResultsScreen result={result} onReset={handleReset} />;

  const isStep1Valid = entryMode === "plate" ? !!plateLookupResult?.vin : entryMode === "vin" ? vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").length === 17 : !!ymmYear && !!ymmMake && !!ymmModel;
  const canProceed = step === 1 ? isStep1Valid : step === 2 ? !!mileage && parseInt(mileage) >= 0 : step === 3;

  const STEP_LABELS = ["Your Vehicle", "Details", "Photos & Contact"];

  const inputClass = "w-full rounded-xl px-4 py-3.5 text-slate-900 placeholder:text-slate-400 outline-none border border-slate-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all text-base font-medium bg-white";

  return (
    <div className="h-full bg-slate-50 flex flex-col overflow-y-auto">

      {/* Top bar */}
      <div className="bg-white border-b border-slate-100 px-5 py-4">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <div>
            <span className="font-black text-xl text-slate-900 tracking-tight">FL<span className="text-orange-500">Car</span>buys</span>
            <p className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Powered by Sentinel AI</p>
          </div>
          <div className="flex items-center gap-1">
            {[1, 2, 3].map(n => n < 4 && (
              <div key={n} className="flex items-center gap-1">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition-all duration-300 ${
                  n < step ? "bg-orange-500 text-white" : n === step ? "bg-orange-100 text-orange-600 ring-2 ring-orange-400" : "bg-slate-100 text-slate-400"
                }`}>
                  {n < step ? <CheckCircle className="w-3.5 h-3.5" /> : n}
                </div>
                {n < 3 && <div className={`w-5 h-0.5 rounded-full transition-colors ${n < step ? "bg-orange-400" : "bg-slate-200"}`} />}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hero banner — only on step 1 */}
      {step === 1 && (
        <div className="bg-slate-900 px-5 pt-8 pb-10">
          <div className="max-w-lg mx-auto text-center space-y-3">
            <h1 className="text-3xl font-black text-white tracking-tight leading-tight" data-testid="text-sell-title">
              What's Your Car <span className="text-orange-400">Worth?</span>
            </h1>
            <p className="text-slate-400 text-sm">Get a real, guaranteed cash offer in under 60 seconds — no dealers, no games.</p>
            <div className="flex items-center justify-center gap-5 pt-2 flex-wrap">
              {[
                { icon: BadgeCheck, label: "No Obligation" },
                { icon: Zap, label: "60-Second Offer" },
                { icon: DollarSign, label: "Top Dollar Paid" },
                { icon: Star, label: "5-Star Rated" },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center gap-1.5 text-slate-400 text-xs">
                  <Icon className="w-3.5 h-3.5 text-orange-400" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Step label when not step 1 */}
      {step > 1 && (
        <div className="bg-white border-b border-slate-100 px-5 py-3">
          <div className="max-w-lg mx-auto">
            <h2 className="text-lg font-bold text-slate-900">Step {step}: {STEP_LABELS[step - 1]}</h2>
          </div>
        </div>
      )}

      {/* Form area */}
      <div className="flex-1 px-4 py-6 max-w-lg mx-auto w-full">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

          {/* Step 1 — Vehicle ID */}
          {step === 1 && (
            <div className="p-5 space-y-5" data-testid="step-1-vehicle">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">How would you like to identify your vehicle?</p>
                <div className="grid grid-cols-3 gap-2" data-testid="toggle-entry-mode">
                  {([
                    { mode: "plate" as EntryMode, label: "License Plate", icon: Car },
                    { mode: "vin" as EntryMode, label: "VIN Number", icon: Shield },
                    { mode: "ymm" as EntryMode, label: "Year/Make/Model", icon: CheckCircle },
                  ]).map(({ mode, label, icon: Icon }) => (
                    <button
                      key={mode}
                      onClick={() => { setEntryMode(mode); setPlateLookupError(""); }}
                      className={`py-3 px-2 rounded-xl text-xs font-bold flex flex-col items-center gap-1.5 border-2 transition-all ${
                        entryMode === mode ? "border-orange-400 bg-orange-50 text-orange-600" : "border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300"
                      }`}
                      data-testid={`toggle-mode-${mode}`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="leading-tight text-center">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Plate entry */}
              {entryMode === "plate" && (
                <div className="space-y-3" data-testid="entry-plate">
                  <div className="flex gap-2">
                    <input
                      value={plate}
                      onChange={(e) => { setPlate(e.target.value.toUpperCase()); setPlateLookupResult(null); setPlateLookupError(""); }}
                      placeholder="License Plate"
                      maxLength={8}
                      className={`flex-1 rounded-xl px-4 py-3.5 text-slate-900 text-lg font-mono font-bold tracking-widest placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 placeholder:text-base outline-none border ${plateLookupResult ? "border-orange-400 bg-orange-50" : "border-slate-200"} focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all`}
                      data-testid="input-sell-plate"
                    />
                    <select
                      value={plateState}
                      onChange={(e) => setPlateState(e.target.value)}
                      className="rounded-xl px-3 py-3.5 text-sm font-bold text-slate-700 border border-slate-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 outline-none bg-white"
                      data-testid="select-plate-state"
                    >
                      {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={handlePlateLookup}
                    disabled={!plate.trim() || plateLookupLoading}
                    className="w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 text-white bg-slate-800 hover:bg-slate-700 disabled:opacity-40 active:scale-[0.98] transition-all"
                    data-testid="button-plate-lookup"
                  >
                    {plateLookupLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> Looking up plate...</> : <><Car className="w-4 h-4" /> Look Up Plate</>}
                  </button>
                  {plateLookupResult && (
                    <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-4 py-3" data-testid="plate-lookup-success">
                      <CheckCircle className="w-4 h-4 text-green-600" />
                      Found: <span className="font-bold">{plateLookupResult.year} {plateLookupResult.make} {plateLookupResult.model}</span>
                    </div>
                  )}
                  {plateLookupError && (
                    <div className="flex items-start gap-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3" data-testid="plate-lookup-error">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                      <span>{plateLookupError}</span>
                    </div>
                  )}
                </div>
              )}

              {/* VIN entry */}
              {entryMode === "vin" && (
                <div className="space-y-3" data-testid="entry-vin">
                  <div className="relative">
                    <input
                      value={vin}
                      onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/gi, ""))}
                      placeholder="Enter 17-character VIN"
                      maxLength={17}
                      className={`w-full rounded-xl px-4 pr-16 py-4 text-base font-mono font-bold tracking-widest text-slate-900 placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 outline-none border ${vin.length === 17 ? "border-orange-400 bg-orange-50" : "border-slate-200"} focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all`}
                      data-testid="input-sell-vin"
                    />
                    <span className={`absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold tabular-nums ${vin.length === 17 ? "text-orange-500" : "text-slate-400"}`}>{vin.length}/17</span>
                  </div>
                  <button
                    onClick={() => setShowScanner(true)}
                    className="w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 text-white bg-slate-800 hover:bg-slate-700 active:scale-[0.98] transition-all"
                    data-testid="button-sell-scan-vin"
                  >
                    <Camera className="w-4 h-4" /> Scan VIN with Camera
                  </button>
                  {vin.length === 17 && (
                    <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
                      <CheckCircle className="w-4 h-4 text-green-600" /> VIN captured successfully
                    </div>
                  )}
                </div>
              )}

              {/* YMM entry */}
              {entryMode === "ymm" && (
                <div className="space-y-3" data-testid="entry-ymm">
                  <select value={ymmYear} onChange={(e) => setYmmYear(e.target.value)} className={inputClass + " appearance-none"} data-testid="input-ymm-year">
                    <option value="">Select Year</option>
                    {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select value={ymmMake} onChange={(e) => setYmmMake(e.target.value)} className={inputClass + " appearance-none"} data-testid="input-ymm-make">
                    <option value="">Select Make</option>
                    {COMMON_MAKES.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <input
                    value={ymmModel}
                    onChange={(e) => setYmmModel(e.target.value)}
                    placeholder="Model (e.g. Camry, F-150)"
                    className={inputClass}
                    data-testid="input-ymm-model"
                  />
                  <input
                    value={ymmTrim}
                    onChange={(e) => setYmmTrim(e.target.value)}
                    placeholder="Trim — optional (e.g. SE, XLT)"
                    className={inputClass}
                    data-testid="input-ymm-trim"
                  />
                  {ymmYear && ymmMake && ymmModel && (
                    <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5" data-testid="disclaimer-ymm-input">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                      <span>Year/Make/Model gives an estimated range. Provide a VIN or Plate for a <strong>guaranteed</strong> offer.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Step 2 — Details */}
          {step === 2 && (
            <div className="p-5 space-y-6" data-testid="step-2-mileage">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Current Mileage</label>
                <input
                  type="number"
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                  placeholder="e.g. 45000"
                  className="w-full rounded-xl px-4 py-4 text-2xl font-bold text-slate-900 placeholder:text-slate-300 placeholder:text-xl placeholder:font-normal outline-none border border-slate-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all"
                  data-testid="input-sell-mileage"
                />
                {mileage && <p className="text-sm text-slate-400 mt-1.5">{parseInt(mileage).toLocaleString()} miles</p>}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Vehicle Condition</label>
                <div className="grid grid-cols-3 gap-2" data-testid="toggle-condition">
                  {([
                    { val: "excellent" as const, label: "Excellent", desc: "No issues", color: "green" },
                    { val: "good" as const, label: "Good", desc: "Minor wear", color: "orange" },
                    { val: "fair" as const, label: "Fair", desc: "Needs work", color: "red" },
                  ]).map(({ val, label, desc, color }) => (
                    <button
                      key={val}
                      onClick={() => setCondition(val)}
                      className={`py-3 rounded-xl border-2 flex flex-col items-center gap-0.5 transition-all ${
                        condition === val
                          ? color === "green" ? "border-green-400 bg-green-50" : color === "orange" ? "border-orange-400 bg-orange-50" : "border-red-400 bg-red-50"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                      data-testid={`button-condition-${val}`}
                    >
                      <span className={`text-sm font-bold ${
                        condition === val
                          ? color === "green" ? "text-green-700" : color === "orange" ? "text-orange-700" : "text-red-700"
                          : "text-slate-600"
                      }`}>{label}</span>
                      <span className="text-[10px] text-slate-400">{desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Carvana / CarMax Offer? <span className="font-normal normal-case">(Optional — we'll try to beat it)</span></label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                  <input
                    type="number"
                    value={competitorOffer}
                    onChange={(e) => setCompetitorOffer(e.target.value)}
                    placeholder="Their offer amount"
                    className="w-full rounded-xl pl-8 pr-4 py-3.5 text-base font-bold text-slate-900 placeholder:text-slate-300 placeholder:font-normal outline-none border border-slate-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all"
                    data-testid="input-competitor-offer"
                  />
                </div>
                {competitorOffer && parseInt(competitorOffer) > 0 && (
                  <p className="text-xs text-orange-500 mt-1.5 font-medium">We'll try to beat ${parseInt(competitorOffer).toLocaleString()} by $100+</p>
                )}
              </div>
            </div>
          )}

          {/* Step 3 — Photos & Contact */}
          {step === 3 && (
            <div className="p-5 space-y-6" data-testid="step-3-phone">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Vehicle Photos <span className="font-normal normal-case text-slate-400">(optional — boosts accuracy)</span></label>
                <p className="text-xs text-slate-400 mb-3">Tap each slot to add a photo. Our AI scans for damage.</p>
                <div className="grid grid-cols-3 gap-2" data-testid="labeled-photo-grid">
                  {PHOTO_POSITIONS.map((pos) => (
                    <PhotoSlot key={pos} position={pos} file={labeledPhotos[pos] ?? null} onSelect={(f) => setLabeledPhotos((prev) => ({ ...prev, [pos]: f }))} />
                  ))}
                </div>
                {Object.keys(labeledPhotos).length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-orange-600 mt-2">
                    <CheckCircle className="w-3.5 h-3.5" />
                    {Object.keys(labeledPhotos).length} photo{Object.keys(labeledPhotos).length !== 1 ? "s" : ""} added
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-5">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Your Phone Number</label>
                <p className="text-xs text-slate-400 mb-3">We'll text your guaranteed offer directly to you.</p>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^0-9()-\s+]/g, ""))}
                    placeholder="(555) 123-4567"
                    className={`w-full rounded-xl pl-11 pr-4 py-4 text-lg font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-300 outline-none border ${phone.length >= 10 ? "border-orange-400 bg-orange-50" : "border-slate-200"} focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all`}
                    data-testid="input-sell-phone"
                  />
                </div>
                <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-2">
                  <Shield className="w-3 h-3" /> Private and secure — only used for your offer
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Navigation buttons */}
        <div className="mt-4 flex gap-3">
          {step > 1 && (
            <button
              onClick={() => setStep(step - 1)}
              className="w-12 h-12 rounded-xl flex items-center justify-center text-slate-500 border border-slate-200 bg-white hover:border-slate-300 transition-all"
              data-testid="button-step-back"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          {step < 3 ? (
            <button
              onClick={() => canProceed && setStep(step + 1)}
              disabled={!canProceed}
              className="flex-1 h-12 rounded-xl font-bold text-base text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-40 bg-orange-500 hover:bg-orange-600 shadow-md shadow-orange-200"
              data-testid="button-step-next"
            >
              Continue <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canProceed}
              className="flex-1 h-12 rounded-xl font-black text-base text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-40 uppercase tracking-wide bg-orange-500 hover:bg-orange-600 shadow-md shadow-orange-200"
              data-testid="button-get-estimate"
            >
              <Zap className="w-4 h-4" /> Get My Cash Offer
            </button>
          )}
        </div>

        {/* Bottom trust strip — step 1 only */}
        {step === 1 && (
          <div className="mt-6 flex items-center justify-center gap-4 flex-wrap text-slate-400 text-xs">
            <span className="flex items-center gap-1"><Shield className="w-3 h-3 text-slate-400" /> No Obligation</span>
            <span className="w-px h-3 bg-slate-300" />
            <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-slate-400" /> 60-Second Offer</span>
            <span className="w-px h-3 bg-slate-300" />
            <span className="flex items-center gap-1"><DollarSign className="w-3 h-3 text-slate-400" /> Top Market Rate</span>
            <span className="w-px h-3 bg-slate-300" />
            <span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-slate-400" /> Polk County, FL</span>
          </div>
        )}
      </div>

      <footer className="text-center py-4 border-t border-slate-100 bg-white">
        <p className="text-[10px] text-slate-400">FLCarbuys — Powered by Sentinel AI</p>
      </footer>
    </div>
  );
}

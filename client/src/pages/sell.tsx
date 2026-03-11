import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Camera, X, Loader2, Phone, ChevronRight, ChevronLeft, MapPin, Shield, Zap, Clock, CheckCircle, AlertTriangle, Car, DollarSign, TrendingUp, Timer, ImagePlus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const PHOTO_POSITIONS = ["Front", "Rear", "Left Side", "Right Side", "Interior"] as const;
type PhotoPosition = typeof PHOTO_POSITIONS[number];

function PhotoSlot({
  position,
  file,
  onSelect,
}: {
  position: PhotoPosition;
  file: File | null;
  onSelect: (f: File) => void;
}) {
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
      className="relative aspect-square rounded-xl overflow-hidden flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95"
      style={{
        background: preview ? "transparent" : "rgba(30,41,59,0.5)",
        border: preview ? "2px solid #f97316" : "2px dashed rgba(51,65,85,0.6)",
      }}
      data-testid={`photo-slot-${position.toLowerCase().replace(/\s/g, "-")}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onSelect(f); }}
      />
      {preview ? (
        <img src={preview} alt={position} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <>
          <ImagePlus className="w-5 h-5" style={{ color: "rgba(249,115,22,0.6)" }} />
          <span className="text-[10px] font-bold text-center px-1 leading-tight" style={{ color: "rgba(148,163,184,0.8)" }}>{position}</span>
        </>
      )}
      {preview && (
        <div className="absolute bottom-0 inset-x-0 py-1 text-center" style={{ background: "rgba(0,0,0,0.6)" }}>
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
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (!mounted) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (mounted) setScanStatus("Camera ready — tap SNAP to read VIN");
      } catch (err: any) {
        if (!mounted) return;
        const msg = err?.message || "";
        if (msg.includes("NotAllowed") || msg.includes("Permission")) {
          setError("Camera access denied. Please allow camera permissions.");
        } else {
          setError("Unable to access camera. You can type the VIN manually.");
        }
      }
    };
    start();
    return () => { mounted = false; cleanup(); };
  }, [cleanup]);

  const handleSnap = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return;
    setOcrLoading(true);
    setScanStatus("Reading VIN from photo...");
    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d")?.drawImage(video, 0, 0);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const res = await fetch("/api/vin-ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: dataUrl }),
      });
      const data = await res.json();
      if (data.vin) {
        cleanup();
        onVinDetected(data.vin);
      } else {
        setScanStatus("Could not read VIN. Try again or type it manually.");
      }
    } catch {
      setScanStatus("Error reading VIN. Try again.");
    } finally {
      setOcrLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black" data-testid="sell-vin-scanner">
      <canvas ref={canvasRef} className="hidden" />
      {error ? (
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="text-center py-8 rounded-2xl p-6 max-w-sm" style={{ background: "rgba(15,23,42,0.95)", border: "1px solid rgba(249,115,22,0.3)" }}>
            <p className="text-gray-300 text-sm">{error}</p>
            <button
              className="mt-4 w-full py-3 rounded-xl font-bold text-white"
              style={{ background: "linear-gradient(135deg, #f97316, #ea580c)" }}
              onClick={() => { cleanup(); onClose(); }}
              data-testid="button-close-sell-scanner"
            >
              Close & Type VIN
            </button>
          </div>
        </div>
      ) : (
        <>
          <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted autoPlay data-testid="video-sell-scanner" />
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative" style={{ width: "80%", maxWidth: "500px" }}>
              <div className="border-2 border-orange-400/80 rounded-lg bg-orange-400/5" style={{ aspectRatio: "5/1", width: "100%" }}>
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full h-0.5 bg-orange-500 animate-pulse" />
                </div>
              </div>
              <div className="absolute -top-1.5 -left-1.5 w-5 h-5 border-t-3 border-l-3 border-orange-400 rounded-tl" />
              <div className="absolute -top-1.5 -right-1.5 w-5 h-5 border-t-3 border-r-3 border-orange-400 rounded-tr" />
              <div className="absolute -bottom-1.5 -left-1.5 w-5 h-5 border-b-3 border-l-3 border-orange-400 rounded-bl" />
              <div className="absolute -bottom-1.5 -right-1.5 w-5 h-5 border-b-3 border-r-3 border-orange-400 rounded-br" />
            </div>
          </div>
        </>
      )}
      <button
        onClick={() => { cleanup(); onClose(); }}
        className="absolute z-20 w-12 h-12 rounded-full flex items-center justify-center text-white border border-white/20"
        style={{ top: "max(1rem, env(safe-area-inset-top, 0px))", left: "max(1rem, env(safe-area-inset-left, 0px))", background: "rgba(0,0,0,0.6)" }}
        data-testid="button-close-sell-scanner"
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
            background: ocrLoading ? "rgba(0,0,0,0.7)" : "linear-gradient(135deg, #f97316, #ea580c)",
            borderColor: ocrLoading ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.8)",
            boxShadow: "0 4px 20px rgba(249,115,22,0.4)",
          }}
          data-testid="button-snap-sell-vin"
        >
          {ocrLoading ? <Loader2 className="w-8 h-8 text-white animate-spin" /> : (
            <><Camera className="w-7 h-7 text-white" /><span className="text-[9px] font-bold text-white uppercase">SNAP</span></>
          )}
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
    let cancelled = false;
    let totalElapsed = 0;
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
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "linear-gradient(180deg, #0a0e1a 0%, #0f172a 50%, #0a0e1a 100%)" }}>
      <div className="max-w-md w-full text-center space-y-10">
        <div className="relative w-24 h-24 mx-auto">
          <div className="absolute inset-0 rounded-full border-[3px] border-slate-700" />
          <div
            className="absolute inset-0 rounded-full border-[3px] border-transparent"
            style={{
              borderTopColor: "#f97316",
              borderRightColor: "#f97316",
              animation: "spin 1s linear infinite",
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <Zap className="w-8 h-8 text-orange-400" />
          </div>
        </div>

        <div className="space-y-4">
          {LOADING_STEPS.map((step, i) => (
            <div key={i} className="flex items-center gap-3 justify-center">
              <div className={`w-5 h-5 rounded-full flex items-center justify-center transition-all duration-300 ${
                i < stepIdx ? "bg-orange-500" : i === stepIdx ? "bg-orange-500/30 ring-2 ring-orange-400" : "bg-slate-700"
              }`}>
                {i < stepIdx && <CheckCircle className="w-3 h-3 text-white" />}
                {i === stepIdx && <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />}
              </div>
              <span className={`text-sm font-medium transition-colors duration-300 ${
                i <= stepIdx ? "text-white" : "text-slate-600"
              }`} data-testid={`text-loading-step-${i}`}>
                {step.text}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{ width: `${progress}%`, background: "linear-gradient(90deg, #f97316, #fb923c)" }}
              data-testid="progress-bar"
            />
          </div>
          <p className="text-xs text-slate-500">{Math.round(progress)}% Complete</p>
        </div>
      </div>
    </div>
  );
}

type EstimateResult = {
  year: number;
  make: string;
  model: string;
  estimateLow: number;
  estimateHigh: number;
  leadId: number;
  isPartial?: boolean;
  quickCashOffer?: number;
  adjMmr?: number;
  wholesaleMargin?: number;
  transportFee?: number;
  reconBuffer?: number;
  competitorOffer?: number;
  competitorBeat?: number | null;
  canBeatCompetitor?: boolean;
  landedCost?: number;
  offerExpiresAt?: string;
};

type EntryMode = "plate" | "vin" | "ymm";

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
  "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
  "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC",
];

const COMMON_MAKES = [
  "Acura","Alfa Romeo","Aston Martin","Audi","Bentley","BMW","Buick","Cadillac","Chevrolet","Chrysler",
  "Dodge","Ferrari","Fiat","Ford","Genesis","GMC","Honda","Hyundai","Infiniti","Jaguar","Jeep","Kia",
  "Lamborghini","Land Rover","Lexus","Lincoln","Lotus","Maserati","Mazda","McLaren","Mercedes-Benz",
  "Mini","Mitsubishi","Nissan","Porsche","Ram","Rolls-Royce","Subaru","Tesla","Toyota","Volkswagen","Volvo",
];

function StyledSelect({ value, onChange, placeholder, options, testId }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { value: string; label: string }[];
  testId: string;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-14 rounded-2xl px-5 text-base font-bold text-white appearance-none outline-none transition-all cursor-pointer"
        style={{
          background: "rgba(30,41,59,0.5)",
          border: value ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)",
        }}
        data-testid={testId}
      >
        <option value="" disabled className="bg-slate-900 text-slate-400">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-slate-900 text-white">{o.label}</option>
        ))}
      </select>
      <ChevronRight className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 rotate-90 pointer-events-none" />
    </div>
  );
}

function CountdownTimer({ expiresAt }: { expiresAt: string }) {
  const [timeLeft, setTimeLeft] = useState({ hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    const target = new Date(expiresAt).getTime();
    const update = () => {
      const diff = Math.max(0, target - Date.now());
      setTimeLeft({
        hours: Math.floor(diff / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      });
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="flex items-center justify-center gap-1" data-testid="countdown-timer">
      <Timer className="w-4 h-4 text-orange-400" />
      <div className="flex gap-1 font-mono text-lg font-black">
        <span className="px-2 py-1 rounded-lg text-white" style={{ background: "rgba(249,115,22,0.15)" }}>{pad(timeLeft.hours)}</span>
        <span className="text-orange-400">:</span>
        <span className="px-2 py-1 rounded-lg text-white" style={{ background: "rgba(249,115,22,0.15)" }}>{pad(timeLeft.minutes)}</span>
        <span className="text-orange-400">:</span>
        <span className="px-2 py-1 rounded-lg text-white" style={{ background: "rgba(249,115,22,0.15)" }}>{pad(timeLeft.seconds)}</span>
      </div>
    </div>
  );
}

function ResultsScreen({ result, onReset }: { result: EstimateResult; onReset: () => void }) {
  const hasQuickCash = !!result.quickCashOffer && result.quickCashOffer > 0;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "linear-gradient(180deg, #0a0e1a 0%, #0f172a 50%, #0a0e1a 100%)" }}>
      <div className="flex-1 flex items-start justify-center p-6 pt-8">
        <div className="max-w-md w-full space-y-6 text-center">
          <div>
            <div className="w-20 h-20 mx-auto mb-4 rounded-full flex items-center justify-center" style={{ background: "linear-gradient(135deg, rgba(249,115,22,0.2), rgba(30,58,138,0.2))", border: "2px solid rgba(249,115,22,0.4)" }}>
              <DollarSign className="w-10 h-10 text-orange-400" />
            </div>
            <h2 className="text-2xl font-black text-white tracking-tight" data-testid="text-estimate-title">
              {result.isPartial ? "ESTIMATED RANGE" : "72-HOUR GUARANTEED CASH PRICE"}
            </h2>
            <p className="text-orange-400/80 mt-1 font-medium text-lg" data-testid="text-estimate-vehicle">
              {result.year} {result.make} {result.model}
            </p>
          </div>

          {hasQuickCash && !result.isPartial && result.offerExpiresAt && (
            <div className="space-y-1">
              <p className="text-[10px] text-slate-500 uppercase tracking-widest">Offer expires in</p>
              <CountdownTimer expiresAt={result.offerExpiresAt} />
            </div>
          )}

          {hasQuickCash && !result.isPartial ? (
            <div className="rounded-2xl p-1" style={{ background: "linear-gradient(135deg, #f97316, #1e3a8a)" }}>
              <div className="rounded-xl py-8 px-6" style={{ background: "#0f172a" }}>
                <p className="text-xs text-orange-400 uppercase tracking-widest mb-2 font-bold">Quick Cash Offer</p>
                <span className="text-5xl font-black text-white" data-testid="text-quick-cash-offer">
                  ${result.quickCashOffer!.toLocaleString()}
                </span>
                <div className="mt-4 space-y-1.5 text-left">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">ADJ MMR (Market Value)</span>
                    <span className="text-slate-400" data-testid="text-adj-mmr">${result.adjMmr?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Wholesale Margin (12%)</span>
                    <span className="text-red-400" data-testid="text-wholesale-margin">-${result.wholesaleMargin?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Central FL Transport</span>
                    <span className="text-red-400" data-testid="text-transport-fee">-$500</span>
                  </div>
                  {(result.reconBuffer ?? 0) > 0 && (
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-500">Recon Buffer (Fair Condition)</span>
                      <span className="text-red-400" data-testid="text-recon-buffer">-${result.reconBuffer?.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="h-px my-1" style={{ background: "rgba(51,65,85,0.5)" }} />
                  <div className="flex justify-between text-sm font-bold">
                    <span className="text-white">Your Cash Price</span>
                    <span className="text-orange-400">${result.quickCashOffer!.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl p-1" style={{ background: result.isPartial ? "linear-gradient(135deg, #eab308, #1e3a8a)" : "linear-gradient(135deg, #f97316, #1e3a8a)" }}>
              <div className="rounded-xl py-8 px-6" style={{ background: "#0f172a" }}>
                <div className="flex items-end justify-center gap-4">
                  <div>
                    <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">Low</p>
                    <span className="text-4xl font-black text-white" data-testid="text-estimate-low">
                      ${result.estimateLow.toLocaleString()}
                    </span>
                  </div>
                  <span className="text-2xl text-slate-600 pb-1">—</span>
                  <div>
                    <p className="text-xs text-orange-400 uppercase tracking-wider mb-1">High</p>
                    <span className="text-4xl font-black text-orange-400" data-testid="text-estimate-high">
                      ${result.estimateHigh.toLocaleString()}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-4">Based on real-time Florida market data & Sentinel AI</p>
              </div>
            </div>
          )}

          {result.canBeatCompetitor && result.competitorBeat != null && (
            <div className="flex items-start gap-2.5 rounded-xl p-4 text-left" style={{ background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.3)" }} data-testid="competitor-beat-banner">
              <TrendingUp className="w-5 h-5 text-green-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-bold text-green-400">We beat their offer by ${result.competitorBeat.toLocaleString()}!</p>
                <p className="text-xs text-green-400/70 mt-0.5">Your Carvana/CarMax offer: ${result.competitorOffer?.toLocaleString()} — Ours: ${result.quickCashOffer?.toLocaleString()}</p>
              </div>
            </div>
          )}

          {result.canBeatCompetitor === false && result.competitorOffer && (
            <div className="flex items-start gap-2.5 rounded-xl p-4 text-left" style={{ background: "rgba(234,179,8,0.1)", border: "1px solid rgba(234,179,8,0.25)" }} data-testid="competitor-no-beat-banner">
              <AlertTriangle className="w-4 h-4 text-yellow-500 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-400/90 leading-relaxed">
                Their offer of ${result.competitorOffer.toLocaleString()} is strong. Our best guaranteed cash price is ${result.quickCashOffer?.toLocaleString()}. Schedule an inspection — we may find additional value in person.
              </p>
            </div>
          )}

          {result.isPartial && (
            <div className="flex items-start gap-2.5 rounded-xl p-4 text-left" style={{ background: "rgba(234,179,8,0.1)", border: "1px solid rgba(234,179,8,0.25)" }} data-testid="disclaimer-ymm">
              <AlertTriangle className="w-4 h-4 text-yellow-500 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-400/90 leading-relaxed">
                Offers based on Year/Make/Model are estimated ranges. For a <span className="font-bold text-yellow-300">72-Hour Guaranteed Cash Price</span>, please provide a VIN or Plate.
              </p>
            </div>
          )}

          <button
            className="w-full py-5 rounded-2xl font-black text-lg text-white tracking-wide flex items-center justify-center gap-3 active:scale-[0.98] transition-transform"
            style={{ background: "linear-gradient(135deg, #f97316, #ea580c)", boxShadow: "0 8px 32px rgba(249,115,22,0.3)" }}
            onClick={() => {
              const offerStr = hasQuickCash && !result.isPartial
                ? `Cash Offer: $${result.quickCashOffer!.toLocaleString()}`
                : `Est: $${result.estimateLow.toLocaleString()}-$${result.estimateHigh.toLocaleString()}`;
              const msg = encodeURIComponent(`I'd like to schedule a 15-minute inspection for my ${result.year} ${result.make} ${result.model} (${offerStr})`);
              window.open(`sms:?body=${msg}`, "_self");
            }}
            data-testid="button-schedule-inspection"
          >
            <MapPin className="w-6 h-6" />
            Schedule My 15-Minute Inspection in Polk County
          </button>

          <div className="flex items-center gap-3 justify-center text-slate-500 text-xs">
            <div className="flex items-center gap-1"><Clock className="w-3 h-3" /> Fast Process</div>
            <div className="w-1 h-1 rounded-full bg-slate-700" />
            <div className="flex items-center gap-1"><Shield className="w-3 h-3" /> No Obligation</div>
            <div className="w-1 h-1 rounded-full bg-slate-700" />
            <div className="flex items-center gap-1"><MapPin className="w-3 h-3" /> Polk County, FL</div>
          </div>

          <button
            className="text-sm text-slate-500 hover:text-slate-400 underline underline-offset-4"
            onClick={onReset}
            data-testid="button-submit-another"
          >
            Submit Another Vehicle
          </button>
        </div>
      </div>

      <footer className="text-center py-4 px-4">
        <p className="text-[10px] text-slate-600">FLCarbuys — Powered by Sentinel AI</p>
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
  const yearOptions = Array.from({ length: 35 }, (_, i) => {
    const y = String(currentYear + 1 - i);
    return { value: y, label: y };
  });

  const handlePlateLookup = async () => {
    if (!plate.trim() || !plateState) return;
    setPlateLookupLoading(true);
    setPlateLookupError("");
    setPlateLookupResult(null);
    try {
      const res = await fetch("/api/sell/plate-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plate: plate.trim().toUpperCase(), state: plateState }),
      });
      const data = await res.json();
      if (res.ok && data.vin) {
        setPlateLookupResult(data);
        setVin(data.vin);
      } else {
        setPlateLookupError(data.message || "Could not find VIN for this plate. Try entering your VIN directly.");
      }
    } catch {
      setPlateLookupError("Lookup failed. Please try VIN entry instead.");
    } finally {
      setPlateLookupLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (entryMode === "ymm") {
      if (!ymmYear || !ymmMake || !ymmModel) {
        toast({ title: "Missing info", description: "Please select Year, Make, and Model.", variant: "destructive" });
        return;
      }
    } else {
      const effectiveVin = vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
      if (effectiveVin.length !== 17) {
        toast({ title: "Invalid VIN", description: "Please enter a valid 17-character VIN.", variant: "destructive" });
        return;
      }
    }
    if (!mileage || parseInt(mileage) < 0) {
      toast({ title: "Mileage required", description: "Please enter the current mileage.", variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      if (entryMode === "ymm") {
        formData.append("entryMode", "ymm");
        formData.append("year", ymmYear);
        formData.append("make", ymmMake);
        formData.append("model", ymmModel);
        if (ymmTrim) formData.append("trim", ymmTrim);
      } else {
        formData.append("entryMode", "vin");
        formData.append("vin", vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase());
      }
      formData.append("mileage", mileage);
      formData.append("condition", condition);
      if (competitorOffer) formData.append("competitorOffer", competitorOffer);
      formData.append("sellerPhone", phone);
      formData.append("sellerName", "");
      formData.append("sellerEmail", "");

      const photoEntries = Object.entries(labeledPhotos) as [PhotoPosition, File][];
      const positionsUsed: string[] = [];
      for (const [position, file] of photoEntries) {
        formData.append("photos", file);
        positionsUsed.push(position);
      }
      if (positionsUsed.length > 0) {
        formData.append("photoPositions", JSON.stringify(positionsUsed));
      }

      const res = await fetch("/api/sell/submit", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Submission failed");
      }

      const data = await res.json();
      setResult(data);
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Something went wrong. Please try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  if (showScanner) {
    return (
      <VinScannerInline
        onVinDetected={(v) => { setVin(v); setEntryMode("vin"); setShowScanner(false); }}
        onClose={() => setShowScanner(false)}
      />
    );
  }

  if (submitting) {
    return <LoadingScreen />;
  }

  if (result) {
    return <ResultsScreen result={result} onReset={() => { setResult(null); setStep(1); setVin(""); setMileage(""); setPhone(""); setPlate(""); setPlateLookupResult(null); setPlateLookupError(""); setYmmYear(""); setYmmMake(""); setYmmModel(""); setYmmTrim(""); setCondition("good"); setCompetitorOffer(""); setLabeledPhotos({}); }} />;
  }

  const isStep1Valid = (() => {
    if (entryMode === "plate") {
      return !!plateLookupResult?.vin;
    }
    if (entryMode === "vin") {
      return vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").length === 17;
    }
    return !!ymmYear && !!ymmMake && !!ymmModel;
  })();

  const canProceed = step === 1 ? isStep1Valid
    : step === 2 ? !!mileage && parseInt(mileage) >= 0
    : step === 3;

  const modeButtons: { mode: EntryMode; label: string; icon: any }[] = [
    { mode: "plate", label: "Plate", icon: Car },
    { mode: "vin", label: "VIN", icon: Shield },
    { mode: "ymm", label: "Year / Make / Model", icon: CheckCircle },
  ];

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "linear-gradient(180deg, #0a0e1a 0%, #0f172a 50%, #0a0e1a 100%)" }}>
      <header className="text-center pt-8 pb-4 px-4">
        <h1 className="text-4xl font-black tracking-tight" data-testid="text-sell-title">
          <span className="text-white">FL</span>
          <span className="text-orange-400">Car</span>
          <span className="text-white">buys</span>
        </h1>
        <p className="text-slate-400 text-sm mt-2 font-medium">Get your guaranteed offer in 60 seconds</p>
      </header>

      <div className="flex justify-center gap-2 px-8 py-4">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex-1 flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all duration-300 ${
              s < step ? "bg-orange-500 text-white" : s === step ? "text-white ring-2 ring-orange-400" : "text-slate-600"
            }`} style={s === step ? { background: "rgba(249,115,22,0.2)" } : s > step ? { background: "rgba(30,41,59,0.5)" } : {}}>
              {s < step ? <CheckCircle className="w-4 h-4" /> : s}
            </div>
            {s < 3 && <div className={`flex-1 h-0.5 rounded-full transition-colors duration-300 ${s < step ? "bg-orange-500" : "bg-slate-800"}`} />}
          </div>
        ))}
      </div>

      <div className="flex-1 flex items-start justify-center px-4 pt-4 pb-8">
        <div className="max-w-md w-full">
          {step === 1 && (
            <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300" data-testid="step-1-vehicle">
              <div>
                <h2 className="text-2xl font-bold text-white mb-1">Identify Your Vehicle</h2>
                <p className="text-sm text-slate-400">Choose how you'd like to enter your vehicle info</p>
              </div>

              <div className="flex rounded-2xl overflow-hidden" style={{ background: "rgba(30,41,59,0.3)", border: "1px solid rgba(51,65,85,0.5)" }} data-testid="toggle-entry-mode">
                {modeButtons.map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    onClick={() => { setEntryMode(mode); setPlateLookupError(""); }}
                    className={`flex-1 py-3 px-2 text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      entryMode === mode ? "text-white" : "text-slate-500 hover:text-slate-300"
                    }`}
                    style={entryMode === mode ? { background: "linear-gradient(135deg, rgba(249,115,22,0.3), rgba(30,58,138,0.3))", borderBottom: "2px solid #f97316" } : { borderBottom: "2px solid transparent" }}
                    data-testid={`toggle-mode-${mode}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {entryMode === "plate" && (
                <div className="space-y-3" data-testid="entry-plate">
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <input
                        value={plate}
                        onChange={(e) => { setPlate(e.target.value.toUpperCase()); setPlateLookupResult(null); setPlateLookupError(""); }}
                        placeholder="License Plate"
                        maxLength={8}
                        className="w-full h-14 rounded-2xl px-5 text-xl font-mono font-bold tracking-[0.15em] text-white placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-normal placeholder:text-base outline-none transition-all"
                        style={{ background: "rgba(30,41,59,0.5)", border: plateLookupResult ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                        data-testid="input-sell-plate"
                      />
                    </div>
                    <StyledSelect
                      value={plateState}
                      onChange={setPlateState}
                      placeholder="State"
                      options={US_STATES.map(s => ({ value: s, label: s }))}
                      testId="select-plate-state"
                    />
                  </div>

                  <button
                    onClick={handlePlateLookup}
                    disabled={!plate.trim() || plateLookupLoading}
                    className="w-full py-4 rounded-2xl font-bold text-base flex items-center justify-center gap-3 text-white active:scale-[0.98] transition-transform disabled:opacity-40"
                    style={{ background: plate.trim() ? "linear-gradient(135deg, rgba(30,58,138,0.6), rgba(30,58,138,0.4))" : "rgba(30,41,59,0.3)", border: "2px solid rgba(30,58,138,0.6)" }}
                    data-testid="button-plate-lookup"
                  >
                    {plateLookupLoading ? (
                      <><Loader2 className="w-5 h-5 animate-spin" /> Looking up plate...</>
                    ) : (
                      <><Car className="w-5 h-5 text-blue-400" /> Look Up Plate</>
                    )}
                  </button>

                  {plateLookupResult && (
                    <div className="flex items-center gap-2 text-sm text-orange-400 font-medium" data-testid="plate-lookup-success">
                      <CheckCircle className="w-4 h-4" />
                      Found: {plateLookupResult.year} {plateLookupResult.make} {plateLookupResult.model}
                    </div>
                  )}

                  {plateLookupError && (
                    <div className="flex items-start gap-2 text-sm text-yellow-400/80" data-testid="plate-lookup-error">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>{plateLookupError}</span>
                    </div>
                  )}
                </div>
              )}

              {entryMode === "vin" && (
                <div className="space-y-3" data-testid="entry-vin">
                  <div className="relative">
                    <input
                      value={vin}
                      onChange={(e) => setVin(e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/gi, ""))}
                      placeholder="Enter 17-digit VIN"
                      maxLength={17}
                      className="w-full h-16 rounded-2xl px-5 text-xl font-mono font-bold tracking-[0.15em] text-white placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-normal placeholder:text-base outline-none transition-all"
                      style={{ background: "rgba(30,41,59,0.5)", border: vin.length === 17 ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                      data-testid="input-sell-vin"
                    />
                    <span className={`absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold transition-colors ${
                      vin.length === 17 ? "text-orange-400" : "text-slate-600"
                    }`}>{vin.length}/17</span>
                  </div>

                  <button
                    onClick={() => setShowScanner(true)}
                    className="w-full py-4 rounded-2xl font-bold text-base flex items-center justify-center gap-3 text-white active:scale-[0.98] transition-transform"
                    style={{ background: "rgba(30,58,138,0.4)", border: "2px solid rgba(30,58,138,0.6)" }}
                    data-testid="button-sell-scan-vin"
                  >
                    <Camera className="w-5 h-5 text-blue-400" />
                    <span>Scan VIN with Camera</span>
                  </button>

                  {vin.length === 17 && (
                    <div className="flex items-center gap-2 text-sm text-orange-400 font-medium">
                      <CheckCircle className="w-4 h-4" /> VIN captured successfully
                    </div>
                  )}
                </div>
              )}

              {entryMode === "ymm" && (
                <div className="space-y-3" data-testid="entry-ymm">
                  <input
                    type="number"
                    value={ymmYear}
                    onChange={(e) => setYmmYear(e.target.value.slice(0, 4))}
                    placeholder="Year (e.g. 2021)"
                    className="w-full h-14 rounded-2xl px-5 text-base font-bold text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: ymmYear.length === 4 ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-ymm-year"
                  />
                  <input
                    value={ymmMake}
                    onChange={(e) => setYmmMake(e.target.value)}
                    placeholder="Make (e.g. Ford, Toyota, Honda)"
                    className="w-full h-14 rounded-2xl px-5 text-base font-bold text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: ymmMake ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-ymm-make"
                  />
                  <input
                    value={ymmModel}
                    onChange={(e) => setYmmModel(e.target.value)}
                    placeholder="Model (e.g. Camry, F-150, Model 3)"
                    className="w-full h-14 rounded-2xl px-5 text-base font-bold text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: ymmModel ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-ymm-model"
                  />
                  <input
                    value={ymmTrim}
                    onChange={(e) => setYmmTrim(e.target.value)}
                    placeholder="Trim (optional, e.g. SE, XLT, Limited)"
                    className="w-full h-14 rounded-2xl px-5 text-base text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-ymm-trim"
                  />

                  {ymmYear && ymmMake && ymmModel && (
                    <div className="flex items-start gap-2.5 rounded-xl p-3 text-left" style={{ background: "rgba(234,179,8,0.08)", border: "1px solid rgba(234,179,8,0.2)" }} data-testid="disclaimer-ymm-input">
                      <AlertTriangle className="w-3.5 h-3.5 text-yellow-500 mt-0.5 shrink-0" />
                      <p className="text-[11px] text-yellow-400/80 leading-relaxed">
                        Offers based on Year/Make/Model are estimated ranges. For a guaranteed <span className="font-bold text-yellow-300">Sentinel-Verified</span> offer, please provide a VIN or Plate.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300" data-testid="step-2-mileage">
              <div>
                <h2 className="text-2xl font-bold text-white mb-1">Vehicle Details</h2>
                <p className="text-sm text-slate-400">Mileage, condition, and any competing offers</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Current Mileage</label>
                <input
                  type="number"
                  value={mileage}
                  onChange={(e) => setMileage(e.target.value)}
                  placeholder="e.g. 45,000"
                  className="w-full h-16 rounded-2xl px-5 text-2xl font-bold text-white placeholder:text-slate-600 placeholder:text-xl placeholder:font-normal outline-none transition-all"
                  style={{ background: "rgba(30,41,59,0.5)", border: mileage ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                  data-testid="input-sell-mileage"
                />
                {mileage && (
                  <p className="text-sm text-slate-400">
                    {parseInt(mileage).toLocaleString()} miles
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Vehicle Condition</label>
                <div className="flex gap-2" data-testid="toggle-condition">
                  {(["excellent", "good", "fair"] as const).map((c) => (
                    <button
                      key={c}
                      onClick={() => setCondition(c)}
                      className={`flex-1 py-3 rounded-2xl text-sm font-bold capitalize transition-all ${
                        condition === c ? "text-white" : "text-slate-500 hover:text-slate-300"
                      }`}
                      style={{
                        background: condition === c
                          ? c === "excellent" ? "linear-gradient(135deg, rgba(34,197,94,0.3), rgba(22,163,74,0.2))" 
                          : c === "good" ? "linear-gradient(135deg, rgba(249,115,22,0.3), rgba(234,88,12,0.2))"
                          : "linear-gradient(135deg, rgba(239,68,68,0.3), rgba(220,38,38,0.2))"
                          : "rgba(30,41,59,0.5)",
                        border: condition === c
                          ? c === "excellent" ? "2px solid rgba(34,197,94,0.6)"
                          : c === "good" ? "2px solid rgba(249,115,22,0.6)"
                          : "2px solid rgba(239,68,68,0.6)"
                          : "2px solid rgba(51,65,85,0.5)",
                      }}
                      data-testid={`button-condition-${c}`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  {condition === "excellent" ? "No cosmetic or mechanical issues" : condition === "good" ? "Minor wear, everything works" : "Needs some repairs or has visible damage"}
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Got a Carvana / CarMax Offer? (Optional)</label>
                <div className="relative">
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 text-lg font-bold">$</span>
                  <input
                    type="number"
                    value={competitorOffer}
                    onChange={(e) => setCompetitorOffer(e.target.value)}
                    placeholder="Enter their offer to see if we can beat it"
                    className="w-full h-14 rounded-2xl pl-10 pr-5 text-base font-bold text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: competitorOffer ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-competitor-offer"
                  />
                </div>
                {competitorOffer && parseInt(competitorOffer) > 0 && (
                  <p className="text-[11px] text-orange-400/80">We'll try to beat ${parseInt(competitorOffer).toLocaleString()} by $100+</p>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300" data-testid="step-3-phone">
              <div>
                <h2 className="text-2xl font-bold text-white mb-1">Add Vehicle Photos</h2>
                <p className="text-sm text-slate-400">Tap each slot to add a labeled photo — boosts your offer accuracy</p>
              </div>

              <div className="grid grid-cols-3 gap-2.5" data-testid="labeled-photo-grid">
                {PHOTO_POSITIONS.map((pos) => (
                  <PhotoSlot
                    key={pos}
                    position={pos}
                    file={labeledPhotos[pos] ?? null}
                    onSelect={(f) => setLabeledPhotos((prev) => ({ ...prev, [pos]: f }))}
                  />
                ))}
              </div>

              {Object.keys(labeledPhotos).length > 0 && (
                <div className="flex items-center gap-2 text-xs" style={{ color: "rgba(249,115,22,0.8)" }}>
                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{Object.keys(labeledPhotos).length} photo{Object.keys(labeledPhotos).length !== 1 ? "s" : ""} added — AI will scan for damage</span>
                </div>
              )}

              <div className="border-t border-slate-800/60 pt-4">
                <h3 className="text-lg font-bold text-white mb-1">Your Phone Number</h3>
                <p className="text-sm text-slate-400 mb-4">We'll text your guaranteed offer to this number</p>

                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/[^0-9()-\s+]/g, ""))}
                    placeholder="(555) 123-4567"
                    className="w-full h-16 rounded-2xl pl-12 pr-5 text-xl font-bold text-white placeholder:text-slate-600 placeholder:font-normal outline-none transition-all"
                    style={{ background: "rgba(30,41,59,0.5)", border: phone.length >= 10 ? "2px solid #f97316" : "2px solid rgba(51,65,85,0.5)" }}
                    data-testid="input-sell-phone"
                  />
                </div>

                <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-3">
                  <Shield className="w-3 h-3" /> Your number is secure and will only be used for your offer
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pb-8 max-w-md mx-auto w-full space-y-3" style={{ paddingBottom: "max(2rem, env(safe-area-inset-bottom, 0px))" }}>
        <div className="flex gap-3">
          {step > 1 && (
            <button
              onClick={() => setStep(step - 1)}
              className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shrink-0"
              style={{ background: "rgba(30,41,59,0.5)", border: "1px solid rgba(51,65,85,0.5)" }}
              data-testid="button-step-back"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          )}

          {step < 3 ? (
            <button
              onClick={() => canProceed && setStep(step + 1)}
              disabled={!canProceed}
              className="flex-1 h-14 rounded-2xl font-bold text-lg text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-40"
              style={{ background: canProceed ? "linear-gradient(135deg, #f97316, #ea580c)" : "rgba(30,41,59,0.5)", boxShadow: canProceed ? "0 8px 32px rgba(249,115,22,0.3)" : "none" }}
              data-testid="button-step-next"
            >
              Continue <ChevronRight className="w-5 h-5" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canProceed}
              className="flex-1 h-14 rounded-2xl font-black text-lg text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-40 uppercase tracking-wide"
              style={{ background: canProceed ? "linear-gradient(135deg, #f97316, #ea580c)" : "rgba(30,41,59,0.5)", boxShadow: canProceed ? "0 8px 32px rgba(249,115,22,0.3)" : "none" }}
              data-testid="button-get-estimate"
            >
              <Zap className="w-5 h-5" /> Get My Offer
            </button>
          )}
        </div>
      </div>

      <footer className="text-center py-3">
        <p className="text-[10px] text-slate-600">FLCarbuys — Powered by Sentinel AI</p>
      </footer>
    </div>
  );
}

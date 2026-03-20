import { useState, useRef, useEffect, useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Link } from "wouter";
import {
  Camera,
  X,
  ArrowLeft,
  Loader2,
  Car,
  DollarSign,
  Zap,
  Hash,
  Gauge,
  ScanLine,
} from "lucide-react";

interface QuickScanResult {
  vin: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  bodyStyle: string;
  engineType: string;
  cylinders: string;
  displacement: string;
  transmission: string;
  driveType: string;
  wholesaleValue: number;
  retailValue: number;
  estimatedValueLow: number;
  estimatedValueHigh: number;
  summary: string;
}

function VinScanner({ onScan, onClose }: { onScan: (vin: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hasScannedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState("Starting camera...");
  const [ocrLoading, setOcrLoading] = useState(false);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const cleanup = useCallback(() => {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
  }, []);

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
      }
    } catch {
      setScanStatus("AI read failed. Check connection and try again.");
    } finally {
      setOcrLoading(false);
    }
  }, [cleanup, ocrLoading]);

  useEffect(() => {
    let mounted = true;

    const startCamera = async () => {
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
        if (mounted) setScanStatus("Point camera at VIN, then tap Snap & Read");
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

    startCamera();
    return () => { mounted = false; cleanup(); };
  }, [cleanup]);

  return (
    <div className="fixed inset-0 z-50 bg-black" data-testid="quick-vin-scanner">
      <canvas ref={canvasRef} className="hidden" />

      {error ? (
        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="text-sm text-destructive text-center py-8 bg-background rounded-md p-6 max-w-sm" data-testid="text-scanner-error">
            <p>{error}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => setError(null)} data-testid="button-retry-scanner">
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
        data-testid="button-close-quick-scanner"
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
          <p className="text-[10px] text-white/50">Point at VIN plate or sticker, then tap SNAP in the top-right</p>
        </div>
      </div>
    </div>
  );
}

export default function QuickScan() {
  const { toast } = useToast();
  const [vinInput, setVinInput] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [result, setResult] = useState<QuickScanResult | null>(null);

  const scanMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/quick-scan", { vin });
      return res.json() as Promise<QuickScanResult>;
    },
    onSuccess: (data) => {
      setResult(data);
      toast({ title: "Scan Complete", description: `${data.year} ${data.make} ${data.model}` });
    },
    onError: (err: any) => {
      toast({ title: "Scan Failed", description: err.message, variant: "destructive" });
    },
  });

  const handleScan = (vin: string) => {
    setShowScanner(false);
    setVinInput(vin);
    setResult(null);
    scanMutation.mutate(vin);
  };

  const handleManualSubmit = () => {
    const cleaned = vinInput.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
    if (cleaned.length !== 17) {
      toast({ title: "Invalid VIN", description: "VIN must be 17 characters", variant: "destructive" });
      return;
    }
    setResult(null);
    scanMutation.mutate(cleaned);
  };

  const handleNewScan = () => {
    setResult(null);
    setVinInput("");
    setShowScanner(true);
  };

  return (
    <div className="h-full bg-background overflow-y-auto">
      <div className="max-w-lg mx-auto px-3 py-4 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button size="icon" variant="ghost" data-testid="button-back-home">
                <ArrowLeft className="w-4 h-4" />
              </Button>
            </Link>
            <div>
              <h1 className="text-lg font-bold flex items-center gap-2">
                <ScanLine className="w-5 h-5 text-primary" />
                Quick Scan
              </h1>
              <p className="text-xs text-muted-foreground">Scan VIN, get instant value</p>
            </div>
          </div>
          <Link href="/appraisal">
            <Button size="sm" variant="outline" data-testid="link-full-appraisal">
              Full Appraisal
            </Button>
          </Link>
        </div>

        {!result && !scanMutation.isPending && (
          <Card className="p-4 space-y-4">
            {showScanner ? (
              <VinScanner onScan={handleScan} onClose={() => setShowScanner(false)} />
            ) : (
              <>
                <Button
                  className="w-full h-24 text-lg gap-3"
                  onClick={() => setShowScanner(true)}
                  data-testid="button-open-scanner"
                >
                  <Camera className="w-8 h-8" />
                  Scan VIN Barcode
                </Button>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <div className="flex-1 h-px bg-border" />
                  <span>or type it in</span>
                  <div className="flex-1 h-px bg-border" />
                </div>

                <div className="flex gap-2">
                  <Input
                    placeholder="Enter 17-digit VIN..."
                    value={vinInput}
                    onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                    className="font-mono text-sm"
                    maxLength={17}
                    data-testid="input-quick-vin"
                  />
                  <Button onClick={handleManualSubmit} disabled={vinInput.length < 17} data-testid="button-quick-decode">
                    <Zap className="w-4 h-4" />
                  </Button>
                </div>
              </>
            )}
          </Card>
        )}

        {scanMutation.isPending && (
          <Card className="p-8">
            <div className="flex flex-col items-center gap-3 text-center">
              <Loader2 className="w-10 h-10 animate-spin text-primary" />
              <div>
                <p className="text-sm font-medium">Decoding VIN & Estimating Value...</p>
                <p className="text-xs text-muted-foreground mt-1">This takes a few seconds</p>
              </div>
            </div>
          </Card>
        )}

        {result && (
          <div className="space-y-3">
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold" data-testid="text-quick-scan-title">
                  {result.year} {result.make} {result.model}
                </h2>
              </div>
              {result.trim && (
                <Badge variant="secondary" className="text-xs" data-testid="badge-quick-trim">{result.trim}</Badge>
              )}

              <div className="grid grid-cols-2 gap-2 text-sm">
                {result.bodyStyle && (
                  <div>
                    <span className="text-xs text-muted-foreground block">Body</span>
                    <span>{result.bodyStyle}</span>
                  </div>
                )}
                {result.engineType && (
                  <div>
                    <span className="text-xs text-muted-foreground block">Engine</span>
                    <span>{result.displacement} {result.cylinders && `${result.cylinders}cyl`}</span>
                  </div>
                )}
                {result.transmission && (
                  <div>
                    <span className="text-xs text-muted-foreground block">Trans</span>
                    <span>{result.transmission}</span>
                  </div>
                )}
                {result.driveType && (
                  <div>
                    <span className="text-xs text-muted-foreground block">Drive</span>
                    <span>{result.driveType}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 text-[10px] text-muted-foreground font-mono">
                <Hash className="w-3 h-3" />
                {result.vin}
              </div>
            </Card>

            {(result.wholesaleValue > 0 || result.retailValue > 0) && (
              <Card className="p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-emerald-500" />
                  <h3 className="text-sm font-semibold">Estimated Values</h3>
                  <Badge variant="secondary" className="text-[10px] ml-auto">Avg Condition</Badge>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border bg-amber-500/5 border-amber-500/20 p-3 text-center">
                    <span className="text-[10px] text-muted-foreground uppercase block">Wholesale</span>
                    <span className="text-xl font-bold text-amber-500" data-testid="text-quick-wholesale">
                      ${result.wholesaleValue.toLocaleString()}
                    </span>
                  </div>
                  <div className="rounded-lg border bg-blue-500/5 border-blue-500/20 p-3 text-center">
                    <span className="text-[10px] text-muted-foreground uppercase block">Retail</span>
                    <span className="text-xl font-bold text-blue-500" data-testid="text-quick-retail">
                      ${result.retailValue.toLocaleString()}
                    </span>
                  </div>
                </div>

                <p className="text-[10px] text-muted-foreground text-center">
                  Estimates assume average condition and mileage for this model year.
                  Use Full Appraisal for condition-adjusted values.
                </p>
              </Card>
            )}

            <div className="flex gap-2">
              <Button className="flex-1" onClick={handleNewScan} data-testid="button-scan-another">
                <Camera className="w-4 h-4 mr-2" />
                Scan Another
              </Button>
              <Link href={`/appraisal?vin=${result.vin}`} className="flex-1">
                <Button variant="outline" className="w-full" data-testid="button-full-appraisal">
                  <Gauge className="w-4 h-4 mr-2" />
                  Full Appraisal
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

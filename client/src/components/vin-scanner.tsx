import { useState, useRef, useEffect, useCallback } from "react";
import { X, Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

function extractVin(text: string): string | null {
  const cleaned = text.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
  if (cleaned.length === 17) return cleaned;
  for (let i = 0; i <= cleaned.length - 17; i++) {
    const sub = cleaned.substring(i, i + 17);
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(sub)) return sub;
  }
  return null;
}

interface VinScannerProps {
  onScan: (vin: string) => void;
  onClose: () => void;
  title?: string;
}

export function VinScanner({ onScan, onClose, title = "Scan VIN" }: VinScannerProps) {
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
    } catch {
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

interface VinScanButtonProps {
  onScan: (vin: string) => void;
  className?: string;
  size?: "sm" | "md";
}

export function VinScanButton({ onScan, className, size = "md" }: VinScanButtonProps) {
  const [showScanner, setShowScanner] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setShowScanner(true)}
        className={`flex items-center justify-center rounded border transition-colors text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5 ${
          size === "sm" ? "w-8 h-8 border-border" : "w-10 h-10 border-border"
        } ${className || ""}`}
        title="Scan VIN with camera"
        data-testid="button-vin-scan"
      >
        <Camera className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} />
      </button>

      {showScanner && (
        <VinScanner
          onScan={(vin) => {
            onScan(vin);
            setShowScanner(false);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </>
  );
}

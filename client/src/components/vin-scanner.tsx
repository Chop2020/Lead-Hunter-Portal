import { useState, useRef, useEffect, useCallback } from "react";
import { X, Camera, Loader2, Zap } from "lucide-react";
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
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showInstructions, setShowInstructions] = useState(true);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowInstructions(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  const unlockOrientation = () => {
    try {
      if (screen?.orientation?.unlock) {
        screen.orientation.unlock();
      }
    } catch (_) {}
  };

  const cleanup = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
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
      // Force landscape orientation for better barcode scanning
      // VIN barcodes are horizontal — landscape fills more frame
      const lockOrientation = async () => {
        try {
          if (screen?.orientation?.lock) {
            await screen.orientation.lock("landscape");
          }
        } catch (err) {
          console.log("Orientation lock not supported:", err);
        }
      };
      lockOrientation();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width:  { ideal: 1920 },
            height: { ideal: 1080 },
            aspectRatio: { ideal: 16 / 9 },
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
          if (mounted) setMethod("native");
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
          setMethod("snap");
          setScanStatus("Live scan unavailable. Position barcode in box, then tap SNAP.");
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
    return () => {
      mounted = false;
      cleanup();
      // Release orientation lock when scanner closes
      unlockOrientation();
    };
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
          {/* Camera feed */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover"
            style={{ minWidth: "100%", minHeight: "100%", objectFit: "cover" }}
            data-testid="video-scanner"
          />

          {/* Instructions overlay — fades out after 2.5s */}
          {showInstructions && (
            <div
              className="absolute inset-0 flex items-center justify-center bg-black/70 z-10"
              style={{ animation: "fadeOut 0.5s ease-in 2.5s forwards" }}
            >
              <div className="text-center space-y-3 px-8">
                <Camera className="w-12 h-12 text-emerald-400 mx-auto" />
                <p className="text-white text-lg font-bold">Point at VIN Barcode</p>
                <p className="text-white/70 text-sm">Align the barcode inside the green box</p>
                <p className="text-white/50 text-xs">
                  {method === "native" ? "Auto-detection active" : "Tap SNAP when aligned"}
                </p>
              </div>
            </div>
          )}

          {/* Status text — above targeting box */}
          <div
            className="absolute text-center pointer-events-none z-10"
            style={{
              width: "75vw",
              maxWidth: "520px",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -120px)",
            }}
          >
            <p className={`text-sm font-medium px-3 py-1 rounded-full backdrop-blur-sm inline-block ${
              scanStatus === "detected"
                ? "text-emerald-400 bg-black/60"
                : scanStatus === "error"
                ? "text-red-400 bg-black/60"
                : "text-white bg-black/40"
            }`} data-testid="text-scan-status">
              {scanStatus === "detected"
                ? "✓ VIN Detected"
                : scanStatus === "error"
                ? "⚠ Could not read — try SNAP"
                : method === "native"
                ? "Point at VIN barcode"
                : "Position barcode in box, then tap SNAP"
              }
            </p>
            {lastDetected && (
              <p className="text-[10px] text-amber-400/80 truncate mt-1" data-testid="text-last-detected">
                {lastDetected}
              </p>
            )}
          </div>

          {/* VIN targeting box — wide format for horizontal barcodes */}
          <div
            className="absolute border-2 border-emerald-400 rounded-sm pointer-events-none z-10"
            style={{
              width: "75vw",
              maxWidth: "520px",
              height: "80px",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -60%)",
            }}
          >
            {/* Corner brackets */}
            <div className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-4 border-l-4 border-emerald-400 rounded-tl" />
            <div className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-4 border-r-4 border-emerald-400 rounded-tr" />
            <div className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-4 border-l-4 border-emerald-400 rounded-bl" />
            <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-4 border-r-4 border-emerald-400 rounded-br" />
            {/* Scanning animation — horizontal red line */}
            <div
              className="absolute left-0 right-0 h-0.5 bg-red-500 opacity-80"
              style={{ animation: "scanline 2s linear infinite", top: "50%" }}
            />
          </div>

          {/* Bottom controls bar */}
          <div className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-between px-6 pt-4 bg-gradient-to-t from-black/80 to-transparent"
            style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))" }}
          >
            {/* Left — close button */}
            <button
              onClick={() => { unlockOrientation(); cleanup(); onClose(); }}
              className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
              data-testid="button-close-scanner"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Center — SNAP button (snap/ocr fallback mode) */}
            {(method === "snap" || method === "ocr") && (
              <button
                onClick={handleSnap}
                disabled={ocrLoading}
                className={`w-20 h-20 rounded-full border-4 border-white flex items-center justify-center transition-all active:scale-95 ${
                  ocrLoading ? "bg-white/20 opacity-50" : "bg-white/10 hover:bg-white/25"
                }`}
                data-testid="button-snap-photo"
              >
                {ocrLoading ? (
                  <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <div className="space-y-0.5 text-center">
                    <Camera className="w-7 h-7 text-white mx-auto" />
                    <span className="text-white text-[10px] font-bold uppercase tracking-wider">SNAP</span>
                  </div>
                )}
              </button>
            )}

            {/* Center — native BarcodeDetector mode indicator */}
            {method === "native" && (
              <div className="w-20 h-20 rounded-full border-4 border-emerald-400/40 flex items-center justify-center">
                <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
              </div>
            )}

            {/* Center — still initialising */}
            {method === "" && (
              <div className="w-20 h-20 rounded-full border-4 border-white/20 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-white/40 animate-spin" />
              </div>
            )}

            {/* Right — torch button */}
            <button
              onClick={async () => {
                try {
                  const track = streamRef.current?.getVideoTracks()[0];
                  if (track) {
                    const capabilities = track.getCapabilities();
                    if ((capabilities as any).torch) {
                      const settings = track.getSettings();
                      await track.applyConstraints({
                        advanced: [{ torch: !(settings as any).torch } as any],
                      });
                    }
                  }
                } catch (_) {}
              }}
              className="w-12 h-12 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
              title="Toggle flashlight"
              data-testid="button-torch"
            >
              <Zap className="w-5 h-5" />
            </button>
          </div>
        </>
      )}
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

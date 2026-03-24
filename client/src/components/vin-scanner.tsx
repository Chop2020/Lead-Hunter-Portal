import { useState, useRef, useEffect, useCallback } from "react";
import { X, Camera, Loader2 } from "lucide-react";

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
  onScan:  (vin: string) => void;
  onClose: () => void;
}

export function VinScanner({ onScan, onClose }: VinScannerProps) {
  const videoRef    = useRef<HTMLVideoElement>(null);
  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const streamRef   = useRef<MediaStream | null>(null);
  const intervalRef = useRef<any>(null);
  const hasScanned  = useRef(false);

  const [status,  setStatus]  = useState("Starting camera...");
  const [error,   setError]   = useState<string | null>(null);
  const [method,  setMethod]  = useState<"native" | "snap" | "">("");
  const [loading, setLoading] = useState(false);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    })
    .then(stream => {
      if (!active) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      if (typeof (window as any).BarcodeDetector !== "undefined") {
        setMethod("native");
        setStatus("Point at VIN barcode");
        const detector = new (window as any).BarcodeDetector({
          formats: ["code_39", "code_128", "data_matrix", "qr_code"],
        });
        intervalRef.current = setInterval(async () => {
          if (!active || hasScanned.current) return;
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            for (const code of codes) {
              const vin = extractVin(code.rawValue);
              if (vin) {
                hasScanned.current = true;
                stop();
                onScan(vin);
                return;
              }
            }
          } catch {}
        }, 150);
      } else {
        setMethod("snap");
        setStatus("Tap SNAP to capture VIN");
      }
    })
    .catch(err => {
      if (!active) return;
      if (err.name === "NotAllowedError") {
        setError("Camera permission denied. Please allow camera access and try again.");
      } else if (err.name === "NotFoundError") {
        setError("No camera found on this device.");
      } else {
        setError("Could not start camera: " + err.message);
      }
    });

    return () => {
      active = false;
      stop();
    };
  }, [stop, onScan]);

  const handleSnap = async () => {
    if (loading || hasScanned.current) return;
    if (!videoRef.current || !canvasRef.current) return;

    const video  = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width  = video.videoWidth  || 1280;
    canvas.height = video.videoHeight || 720;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);

    setLoading(true);
    setStatus("Reading VIN...");

    try {
      const res = await fetch("/api/vin-ocr", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ image: dataUrl }),
      });
      const data = await res.json();
      if (data.vin) {
        hasScanned.current = true;
        stop();
        onScan(data.vin);
      } else {
        setStatus("No VIN found — try again");
        setLoading(false);
      }
    } catch {
      setStatus("Error reading image — try again");
      setLoading(false);
    }
  };

  const handleClose = () => {
    stop();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center">
      <canvas ref={canvasRef} className="hidden" />

      {error ? (
        <div className="text-center px-8 space-y-4">
          <div className="text-red-400 text-sm">{error}</div>
          <button
            onClick={handleClose}
            className="px-6 py-2 rounded-lg bg-white/10 text-white text-sm border border-white/20"
          >
            Close
          </button>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover"
          />

          <div className="absolute inset-0 bg-black/30" />

          {/* Status text */}
          <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-16 z-10">
            <div className="bg-black/60 backdrop-blur-sm rounded-full px-4 py-1.5">
              <p className="text-white text-sm font-medium text-center whitespace-nowrap">
                {status}
              </p>
            </div>
          </div>

          {/* Targeting box */}
          <div
            className="absolute z-10 border-2 border-emerald-400 rounded-sm"
            style={{
              width:     "80vw",
              maxWidth:  "480px",
              height:    "80px",
              top:       "50%",
              left:      "50%",
              transform: "translate(-50%, -50%)",
            }}
          >
            <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-emerald-400" />
            <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-emerald-400" />
            <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-emerald-400" />
            <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-emerald-400" />
            <div
              className="absolute left-0 right-0 h-0.5 bg-red-500"
              style={{ animation: "scanline 2s linear infinite", top: "50%" }}
            />
          </div>

          {/* Bottom controls */}
          <div className="absolute bottom-0 left-0 right-0 z-10 flex items-center justify-between px-8 pb-10 pt-6 bg-gradient-to-t from-black/70 to-transparent">
            <button
              onClick={handleClose}
              className="w-12 h-12 rounded-full bg-white/10 border border-white/30 flex items-center justify-center text-white"
            >
              <X className="w-5 h-5" />
            </button>

            {method === "snap" && (
              <button
                onClick={handleSnap}
                disabled={loading}
                className="w-20 h-20 rounded-full border-4 border-white bg-white/10 flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform"
              >
                {loading ? (
                  <Loader2 className="w-7 h-7 text-white animate-spin" />
                ) : (
                  <>
                    <Camera className="w-6 h-6 text-white" />
                    <span className="text-white text-[10px] font-bold uppercase tracking-wider">SNAP</span>
                  </>
                )}
              </button>
            )}

            {method === "native" && (
              <div className="w-20 h-20 rounded-full border-4 border-emerald-400/50 flex items-center justify-center">
                <div className="w-4 h-4 rounded-full bg-emerald-400 animate-pulse" />
              </div>
            )}

            {method === "" && (
              <div className="w-20 h-20 rounded-full border-4 border-white/20 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-white/50 animate-spin" />
              </div>
            )}

            <div className="w-12 h-12" />
          </div>
        </>
      )}
    </div>
  );
}

interface VinScanButtonProps {
  onScan:     (vin: string) => void;
  className?: string;
  size?:      "sm" | "md";
}

export function VinScanButton({ onScan, className, size = "md" }: VinScanButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center justify-center rounded border border-border text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors ${
          size === "sm" ? "w-8 h-8" : "w-10 h-10"
        } ${className || ""}`}
        title="Scan VIN with camera"
        data-testid="button-vin-scan"
      >
        <Camera className={size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4"} />
      </button>

      {open && (
        <VinScanner
          onScan={(vin) => {
            setOpen(false);
            onScan(vin);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

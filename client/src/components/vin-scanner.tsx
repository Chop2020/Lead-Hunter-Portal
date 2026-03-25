import { useState, useEffect, useRef } from "react";
import { X, Camera, Loader2 } from "lucide-react";
import Quagga from "@ericblade/quagga2";

function extractVin(text: string): string | null {
  const cleaned = text.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
  if (cleaned.length === 17) return cleaned;
  for (let i = 0; i <= cleaned.length - 17; i++) {
    const sub = cleaned.substring(i, i + 17);
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(sub)) return sub;
  }
  return null;
}

// Apply continuous autofocus to a video track — works on Samsung/Android Chrome.
// Checks capabilities first, then does single-shot → continuous to unstick the lens.
async function applyAutofocus(track: MediaStreamTrack) {
  try {
    const cap = track.getCapabilities() as any;
    if (!cap?.focusMode) return;
    if (cap.focusMode.includes("single-shot")) {
      await (track as any).applyConstraints({ advanced: [{ focusMode: "single-shot" }] });
      await new Promise(r => setTimeout(r, 200));
    }
    if (cap.focusMode.includes("continuous")) {
      await (track as any).applyConstraints({ advanced: [{ focusMode: "continuous" }] });
    }
  } catch {
    // Focus control not available on this device — ignore
  }
}

interface VinScannerProps {
  onScan:  (vin: string) => void;
  onClose: () => void;
}

export function VinScanner({ onScan, onClose }: VinScannerProps) {
  // scannerRef is ALWAYS in the DOM — Quagga injects its video here
  const scannerRef = useRef<HTMLDivElement>(null);
  const hasScanned = useRef(false);
  const [status,  setStatus]  = useState("Starting camera...");
  const [error,   setError]   = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode,    setMode]    = useState<"quagga" | "snap" | "">(""); 
  const videoRef  = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Style all video/canvas elements Quagga injects into the container
  const fixQuaggaSizing = () => {
    const container = scannerRef.current;
    if (!container) return;
    ["video", "canvas"].forEach((tag) => {
      const el = container.querySelector(tag) as HTMLElement | null;
      if (el) {
        el.style.width     = "100%";
        el.style.height    = "100%";
        el.style.objectFit = "cover";
        el.style.position  = "absolute";
        el.style.top       = "0";
        el.style.left      = "0";
      }
    });
  };

  useEffect(() => {
    let active = true;

    const startSnapMode = (relaxed = false) => {
      const videoConstraints: MediaTrackConstraints = relaxed
        ? { facingMode: "environment" }
        : { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } };

      navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false })
      .then(async stream => {
        if (!active) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();

          // Force continuous autofocus on Samsung/Android
          try {
            const track = stream.getVideoTracks()[0];
            const capabilities = track.getCapabilities();
            if ((capabilities as any).focusMode?.includes("continuous")) {
              await track.applyConstraints({
                advanced: [{ focusMode: "continuous" } as any],
              });
            }
          } catch {
            // Focus control not supported — continue
          }
        }
        setMode("snap");
        setStatus("Tap SNAP to capture VIN");
      })
      .catch(err => {
        if (!active) return;
        // Retry with minimal constraints if the high-res request was rejected
        if (!relaxed && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
          startSnapMode(true);
          return;
        }
        if (err.name === "NotAllowedError") {
          setError("Camera permission denied. Please allow camera access and try again.");
        } else {
          setError("Could not start camera: " + err.message);
        }
      });
    };

    startSnapMode(); return; // Force SNAP mode — disable Quagga path

    Quagga.init({
      inputStream: {
        type:   "LiveStream",
        target: scannerRef.current!,
        constraints: {
          facingMode:  "environment",
          aspectRatio: { min: 1, max: 2 },
          width:       { min: 640, ideal: 1280, max: 1920 },
          height:      { min: 480, ideal: 720,  max: 1080 },
        },
        area: {
          top:    "30%",
          right:  "5%",
          left:   "5%",
          bottom: "30%",
        },
        singleChannel: false,
      },
      locator: {
        patchSize:  "medium",
        halfSample: true,
      },
      decoder: {
        readers: ["code_39_reader", "code_128_reader"],
        debug: {
          drawBoundingBox: false,
          showFrequency:   false,
          drawScanline:    false,
          showPattern:     false,
        },
        multiple: false,
      },
      locate:       true,
      numOfWorkers: 2,
      frequency:    8,
    }, (err) => {
      if (!active) return;

      if (err) {
        console.warn("Quagga init failed:", err);
        startSnapMode();
        return;
      }

      Quagga.start();
      setMode("quagga");
      setStatus("Point at VIN barcode");

      // Fix Quagga video sizing and apply autofocus directly to the track
      setTimeout(() => {
        const video = scannerRef.current?.querySelector("video");
        if (video) {
          video.style.width     = "100%";
          video.style.height    = "100%";
          video.style.objectFit = "cover";
          video.style.position  = "absolute";
          video.style.top       = "0";
          video.style.left      = "0";

          // Apply autofocus via shared helper — checks capabilities,
          // does single-shot → continuous to unstick Samsung/Android lens
          const stream = video.srcObject as MediaStream | null;
          if (stream) {
            const track = stream.getVideoTracks()[0];
            if (track) applyAutofocus(track);
          }
        }
        const canvas = scannerRef.current?.querySelector("canvas");
        if (canvas) {
          canvas.style.display = "none";
        }
      }, 500);

      Quagga.onDetected((result) => {
        if (!active || hasScanned.current) return;

        const code = result?.codeResult?.code;
        if (!code) return;

        console.log("Quagga detected:", code);

        const vin = extractVin(code);
        if (vin) {
          hasScanned.current = true;
          Quagga.stop();
          onScan(vin);
          return;
        }

        setStatus(`Scanning... (${code.slice(0, 8)}...)`);
      });

      Quagga.onProcessed((_result) => {
        // keeps scanner active between detections
      });
    });

    return () => {
      active = false;
      try { Quagga.stop(); } catch {}
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    };
  }, [onScan]);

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
      const res  = await fetch("/api/vin-ocr", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ image: dataUrl }),
      });
      const data = await res.json();
      if (data.vin) {
        hasScanned.current = true;
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
        }
        onScan(data.vin);
      } else {
        setStatus("No VIN found — reposition and try again");
        setLoading(false);
      }
    } catch {
      setStatus("Error reading image — try again");
      setLoading(false);
    }
  };

  const handleClose = () => {
    try { Quagga.stop(); } catch {}
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-black flex flex-col">
      {/* Hidden canvas for SNAP capture */}
      <canvas ref={canvasRef} className="hidden" />

      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 space-y-4">
          <p className="text-red-400 text-sm text-center">{error}</p>
          <button
            onClick={handleClose}
            className="px-6 py-2 rounded-lg bg-white/10 text-white text-sm border border-white/20"
          >
            Close
          </button>
        </div>
      ) : (
        <>
          {/*
            This div is ALWAYS in the DOM from first render.
            Quagga targets it on init and injects its <video> + <canvas> here.
            We only hide it when in SNAP fallback mode.
          */}
          <div
            ref={scannerRef}
            className="absolute inset-0 overflow-hidden"
            style={{ display: mode === "snap" ? "none" : "block" }}
          />

          {/* SNAP mode video — always in DOM so videoRef is never null when stream arrives */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover"
            style={{ display: mode === "snap" ? "block" : "none" }}
          />

          {/* Loading spinner while initializing */}
          {mode === "" && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white/50 animate-spin" />
            </div>
          )}

          {/* Dark overlay */}
          <div className="absolute inset-0 bg-black/20 pointer-events-none" />

          {/* Status pill */}
          <div
            className="absolute left-1/2 -translate-x-1/2 z-10"
            style={{ top: "calc(50% - 100px)" }}
          >
            <div className="bg-black/60 backdrop-blur-sm rounded-full px-4 py-1.5">
              <p className="text-white text-sm font-medium whitespace-nowrap">{status}</p>
            </div>
          </div>

          {/* Targeting box */}
          <div
            className="absolute z-10 border-2 border-emerald-400"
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
              className="w-12 h-12 rounded-full bg-white/10 border border-white/30 flex items-center justify-center text-white active:scale-95 transition-transform"
            >
              <X className="w-5 h-5" />
            </button>

            {mode === "snap" && (
              <button
                onClick={handleSnap}
                disabled={loading}
                className="w-20 h-20 rounded-full border-4 border-white bg-white/10 flex flex-col items-center justify-center gap-1 active:scale-95 transition-transform disabled:opacity-50"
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

            {mode === "quagga" && (
              <div className="flex flex-col items-center gap-1">
                <div className="w-16 h-16 rounded-full border-4 border-emerald-400/50 flex items-center justify-center">
                  <div className="w-4 h-4 rounded-full bg-emerald-400 animate-pulse" />
                </div>
                <span className="text-white/60 text-[10px]">Auto</span>
              </div>
            )}

            {mode === "" && (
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

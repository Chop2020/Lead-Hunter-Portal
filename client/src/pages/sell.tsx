import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Camera, X, Upload, Loader2, Car, DollarSign, CheckCircle, Phone, User, Mail } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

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
          setError("Unable to access camera. You can type the VIN manually below.");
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
          <div className="text-center py-8 bg-white rounded-xl p-6 max-w-sm shadow-2xl">
            <p className="text-gray-700 text-sm">{error}</p>
            <Button className="mt-4 w-full" onClick={() => { cleanup(); onClose(); }} data-testid="button-close-sell-scanner">
              Close & Type VIN
            </Button>
          </div>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            className="absolute inset-0 w-full h-full object-cover"
            playsInline muted autoPlay
            data-testid="video-sell-scanner"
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
        className="absolute z-20 w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center text-white border border-white/20"
        style={{ top: "max(1rem, env(safe-area-inset-top, 0px))", left: "max(1rem, env(safe-area-inset-left, 0px))" }}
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
            background: ocrLoading ? "rgba(0,0,0,0.7)" : "linear-gradient(135deg, rgba(34,211,238,0.9), rgba(59,130,246,0.9))",
            borderColor: ocrLoading ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.8)",
            boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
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

function PhotoUpload({ photos, onPhotosChange }: { photos: File[]; onPhotosChange: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const newFiles = Array.from(files).slice(0, 4 - photos.length);
    onPhotosChange([...photos, ...newFiles]);
  };

  const removePhoto = (idx: number) => {
    onPhotosChange(photos.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3">
      <label className="text-sm font-medium text-gray-700">Photos (up to 4)</label>
      <div className="grid grid-cols-2 gap-3">
        {photos.map((file, idx) => (
          <div key={idx} className="relative aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 border border-gray-200">
            <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
            <button
              onClick={() => removePhoto(idx)}
              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white"
              data-testid={`button-remove-photo-${idx}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
        {photos.length < 4 && (
          <button
            onClick={() => inputRef.current?.click()}
            className="aspect-[4/3] rounded-xl border-2 border-dashed border-gray-300 flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors bg-gray-50"
            data-testid="button-add-photo"
          >
            <Upload className="w-6 h-6" />
            <span className="text-xs font-medium">Add Photo</span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        onChange={(e) => addPhotos(e.target.files)}
        data-testid="input-photo-upload"
      />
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
};

export default function SellPage() {
  const [vin, setVin] = useState("");
  const [mileage, setMileage] = useState("");
  const [sellerName, setSellerName] = useState("");
  const [sellerPhone, setSellerPhone] = useState("");
  const [sellerEmail, setSellerEmail] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [showScanner, setShowScanner] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<EstimateResult | null>(null);
  const { toast } = useToast();

  const handleSubmit = async () => {
    const cleanVin = vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
    if (cleanVin.length !== 17) {
      toast({ title: "Invalid VIN", description: "Please enter a valid 17-character VIN.", variant: "destructive" });
      return;
    }
    if (!mileage || parseInt(mileage) < 0) {
      toast({ title: "Mileage required", description: "Please enter the current mileage.", variant: "destructive" });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("vin", cleanVin);
      formData.append("mileage", mileage);
      formData.append("sellerName", sellerName);
      formData.append("sellerPhone", sellerPhone);
      formData.append("sellerEmail", sellerEmail);
      photos.forEach((file) => formData.append("photos", file));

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
        onVinDetected={(v) => { setVin(v); setShowScanner(false); }}
        onClose={() => setShowScanner(false)}
      />
    );
  }

  if (result) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex items-center justify-center p-4">
        <div className="max-w-md w-full space-y-6 text-center">
          <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle className="w-9 h-9 text-emerald-600" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900" data-testid="text-estimate-title">Your Instant Estimate</h2>
            <p className="text-gray-500 mt-1" data-testid="text-estimate-vehicle">
              {result.year} {result.make} {result.model}
            </p>
          </div>

          <Card className="border-0 shadow-lg bg-gradient-to-br from-emerald-50 to-teal-50">
            <CardContent className="py-8 px-6">
              <p className="text-sm text-gray-600 mb-2 font-medium">Estimated Value Range</p>
              <div className="flex items-center justify-center gap-3">
                <span className="text-3xl font-bold text-gray-900" data-testid="text-estimate-low">
                  ${result.estimateLow.toLocaleString()}
                </span>
                <span className="text-gray-400 text-xl">—</span>
                <span className="text-3xl font-bold text-emerald-700" data-testid="text-estimate-high">
                  ${result.estimateHigh.toLocaleString()}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-3">Based on current market data and vehicle condition</p>
            </CardContent>
          </Card>

          <div className="bg-blue-50 rounded-xl p-4 text-sm text-blue-800">
            <p className="font-medium">What happens next?</p>
            <p className="mt-1 text-blue-600">Our team will review your submission and contact you shortly with a firm offer.</p>
          </div>

          <Button
            className="w-full h-12 text-base bg-gray-900 hover:bg-gray-800 text-white rounded-xl"
            onClick={() => { setResult(null); setVin(""); setMileage(""); setPhotos([]); setSellerName(""); setSellerPhone(""); setSellerEmail(""); }}
            data-testid="button-submit-another"
          >
            Submit Another Vehicle
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="max-w-md mx-auto px-4 py-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <Car className="w-7 h-7 text-blue-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900" data-testid="text-sell-title">Sell Your Car</h1>
          <p className="text-gray-500 text-sm">Get an instant estimate in seconds. No obligation.</p>
        </div>

        <Card className="border-0 shadow-md">
          <CardContent className="p-5 space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">VIN Number</label>
              <div className="flex gap-2">
                <Input
                  value={vin}
                  onChange={(e) => setVin(e.target.value.toUpperCase())}
                  placeholder="Enter 17-digit VIN"
                  className="flex-1 h-12 bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 rounded-xl"
                  maxLength={17}
                  data-testid="input-sell-vin"
                />
                <Button
                  variant="outline"
                  className="h-12 px-4 rounded-xl border-blue-200 text-blue-600 hover:bg-blue-50"
                  onClick={() => setShowScanner(true)}
                  data-testid="button-sell-scan-vin"
                >
                  <Camera className="w-5 h-5" />
                </Button>
              </div>
              {vin.length === 17 && <p className="text-xs text-emerald-600 font-medium">VIN looks good</p>}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Mileage</label>
              <Input
                type="number"
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
                placeholder="e.g. 45000"
                className="h-12 bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 rounded-xl"
                data-testid="input-sell-mileage"
              />
            </div>

            <PhotoUpload photos={photos} onPhotosChange={setPhotos} />

            <div className="border-t border-gray-100 pt-4 space-y-3">
              <p className="text-sm font-medium text-gray-700">Your Contact Info <span className="text-gray-400 font-normal">(optional)</span></p>
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <Input
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="Your name"
                  className="h-10 bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 rounded-lg text-sm"
                  data-testid="input-sell-name"
                />
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <Input
                  value={sellerPhone}
                  onChange={(e) => setSellerPhone(e.target.value)}
                  placeholder="Phone number"
                  className="h-10 bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 rounded-lg text-sm"
                  data-testid="input-sell-phone"
                />
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <Input
                  value={sellerEmail}
                  onChange={(e) => setSellerEmail(e.target.value)}
                  placeholder="Email address"
                  className="h-10 bg-gray-50 border-gray-200 text-gray-900 placeholder:text-gray-400 rounded-lg text-sm"
                  data-testid="input-sell-email"
                />
              </div>
            </div>

            <Button
              className="w-full h-14 text-base font-semibold bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white rounded-xl shadow-md"
              onClick={handleSubmit}
              disabled={submitting || vin.length !== 17 || !mileage}
              data-testid="button-get-estimate"
            >
              {submitting ? (
                <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Analyzing Your Vehicle...</>
              ) : (
                <><DollarSign className="w-5 h-5 mr-2" /> Get Instant Estimate</>
              )}
            </Button>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-gray-400">
          Your information is secure and will only be used to provide your estimate.
        </p>
      </div>
    </div>
  );
}

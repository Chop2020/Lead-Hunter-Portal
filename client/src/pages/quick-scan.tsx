import { useState, useRef, useEffect } from "react";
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
  Settings,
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

        const scanner = new Html5Qrcode("quick-scan-region");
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
    <div className="w-full space-y-3" data-testid="quick-vin-scanner">
      {error ? (
        <div className="text-sm text-destructive text-center py-8 bg-muted/30 rounded-md p-4">{error}</div>
      ) : (
        <div id="quick-scan-region" ref={scannerRef} className="rounded-lg overflow-hidden w-full" />
      )}
      <p className="text-xs text-muted-foreground text-center">
        Point camera at the VIN barcode on the dashboard or door frame
      </p>
      <Button variant="outline" size="sm" className="w-full" onClick={onClose} data-testid="button-close-quick-scanner">
        <X className="w-4 h-4 mr-1" />
        Cancel Scan
      </Button>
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
    <div className="min-h-screen bg-background">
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

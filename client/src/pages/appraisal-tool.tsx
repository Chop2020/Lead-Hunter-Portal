import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Search, Loader2, ArrowLeft, Car, Hash, DollarSign, TrendingUp } from "lucide-react";
import { Link } from "wouter";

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
  valuationNote: string | null;
}

export default function AppraisalTool() {
  const { toast } = useToast();
  const [vinInput, setVinInput] = useState("");
  const [decoded, setDecoded] = useState<VinDecodeResult | null>(null);

  const decodeMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/vin/decode", { vin });
      return res.json() as Promise<VinDecodeResult>;
    },
    onSuccess: (data) => {
      setDecoded(data);
      toast({
        title: "VIN Decoded",
        description: `${data.year || ""} ${data.make || ""} ${data.model || ""}`.trim() || "Vehicle information retrieved.",
      });
    },
    onError: (error: Error) => {
      setDecoded(null);
      let msg = "Invalid VIN - Please check and try again";
      try {
        const jsonPart = error.message.substring(error.message.indexOf("{"));
        const parsed = JSON.parse(jsonPart);
        if (parsed.message) msg = parsed.message;
      } catch {
      }
      toast({
        title: "Decode Failed",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleDecode = () => {
    const cleaned = vinInput.trim();
    if (!cleaned) {
      toast({
        title: "VIN Required",
        description: "Please enter a VIN to decode.",
        variant: "destructive",
      });
      return;
    }
    const vinRegex = /^[A-HJ-NPR-Z0-9]{17}$/;
    if (!vinRegex.test(cleaned)) {
      toast({
        title: "Invalid VIN",
        description: "Invalid VIN - Please check and try again",
        variant: "destructive",
      });
      return;
    }
    decodeMutation.mutate(cleaned);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleDecode();
    }
  };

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

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button size="icon" variant="ghost" data-testid="button-back-home">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div className="space-y-1">
            <h1 data-testid="text-appraisal-title" className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Car className="w-6 h-6 text-primary" />
              Appraisal Tool
            </h1>
            <p className="text-sm text-muted-foreground">
              Decode a VIN to auto-fill vehicle details
            </p>
          </div>
        </div>

        <Card className="overflow-visible">
          <div className="p-6 space-y-6">
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Vehicle Identification Number (VIN)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    data-testid="input-vin"
                    placeholder="Enter 17-character VIN"
                    value={vinInput}
                    onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                    onKeyDown={handleKeyDown}
                    className="pl-9 font-mono text-sm tracking-wider"
                    maxLength={17}
                    disabled={decodeMutation.isPending}
                  />
                </div>
                <Button
                  data-testid="button-decode-vin"
                  onClick={handleDecode}
                  disabled={decodeMutation.isPending}
                >
                  {decodeMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>{decodeMutation.isPending ? "Decoding..." : "Decode VIN"}</span>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Enter the full 17-character VIN found on the vehicle dashboard or door jamb
              </p>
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
              <div className="grid grid-cols-3 gap-4">
                {primaryFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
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
              <div className="grid grid-cols-3 gap-4">
                {engineFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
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
              <div className="grid grid-cols-3 gap-4">
                {additionalFields.map((field) => (
                  <div key={field.label} className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      {field.label}
                    </label>
                    <Input
                      data-testid={`input-decoded-${field.label.toLowerCase().replace(/\s+/g, "-")}`}
                      value={field.value}
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? "N/A" : "Awaiting decode"}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pb-1 border-b">
                <DollarSign className="w-4 h-4 text-green-500" />
                <span className="text-sm font-medium">Estimated Market Value</span>
              </div>
              {decoded?.estimatedValueLow && decoded?.estimatedValueHigh ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        Low Estimate
                      </label>
                      <div
                        data-testid="text-value-low"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-green-500"
                      >
                        ${decoded.estimatedValueLow.toLocaleString()}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                        High Estimate
                      </label>
                      <div
                        data-testid="text-value-high"
                        className="rounded-md border bg-muted/50 px-3 py-2 text-lg font-semibold text-green-500"
                      >
                        ${decoded.estimatedValueHigh.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  {decoded.valuationNote && (
                    <p data-testid="text-valuation-note" className="text-xs text-muted-foreground italic">
                      {decoded.valuationNote}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Based on ~{((new Date().getFullYear() - parseInt(decoded.year || "0")) * 12000).toLocaleString()} estimated miles, good condition. Low = wholesale/trade-in, High = private-party sale.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Low Estimate
                    </label>
                    <Input
                      value=""
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? (decodeMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      High Estimate
                    </label>
                    <Input
                      value=""
                      readOnly
                      className="bg-muted/50 cursor-default"
                      placeholder={decoded ? (decodeMutation.isPending ? "Estimating..." : "N/A") : "Awaiting decode"}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

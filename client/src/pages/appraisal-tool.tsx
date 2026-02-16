import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Search, Loader2, ArrowLeft, Car, Hash, DollarSign, Wrench, ChevronDown, ChevronUp } from "lucide-react";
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

interface ConditionItem {
  id: string;
  label: string;
  cost: number;
  category: string;
}

const CONDITION_ITEMS: ConditionItem[] = [
  { id: "tires_4", label: "Needs New Tires (Set of 4)", cost: 700, category: "Tires & Wheels" },
  { id: "tires_2", label: "Needs 2 Tires", cost: 350, category: "Tires & Wheels" },
  { id: "wheel_repair", label: "Wheel / Rim Repair", cost: 150, category: "Tires & Wheels" },
  { id: "alignment", label: "Alignment Needed", cost: 120, category: "Tires & Wheels" },

  { id: "full_paint", label: "Full Repaint Needed", cost: 3500, category: "Paint & Body" },
  { id: "partial_paint", label: "Panel Repaint (1-2 panels)", cost: 450, category: "Paint & Body" },
  { id: "paint_correction", label: "Paint Correction / Buff & Polish", cost: 300, category: "Paint & Body" },
  { id: "dent_repair", label: "Dent Repair (PDR)", cost: 250, category: "Paint & Body" },
  { id: "bumper_repair", label: "Bumper Repair / Replace", cost: 600, category: "Paint & Body" },
  { id: "rust_repair", label: "Rust Repair", cost: 800, category: "Paint & Body" },

  { id: "interior_deep_clean", label: "Interior Deep Clean / Detail", cost: 180, category: "Interior" },
  { id: "upholstery_repair", label: "Upholstery / Seat Repair", cost: 450, category: "Interior" },
  { id: "seat_reupholster", label: "Full Seat Reupholstery", cost: 800, category: "Interior" },
  { id: "carpet_replace", label: "Carpet Replacement", cost: 400, category: "Interior" },
  { id: "dash_repair", label: "Dashboard Repair / Replace", cost: 350, category: "Interior" },
  { id: "headliner_repair", label: "Headliner Repair", cost: 250, category: "Interior" },
  { id: "odor_removal", label: "Smoke / Odor Removal", cost: 200, category: "Interior" },

  { id: "brake_pads_rotors", label: "Brake Pads & Rotors", cost: 450, category: "Mechanical" },
  { id: "battery", label: "Battery Replacement", cost: 200, category: "Mechanical" },
  { id: "ac_service", label: "A/C Service / Recharge", cost: 250, category: "Mechanical" },
  { id: "ac_compressor", label: "A/C Compressor Replacement", cost: 900, category: "Mechanical" },
  { id: "engine_tuneup", label: "Engine Tune-Up", cost: 400, category: "Mechanical" },
  { id: "transmission_service", label: "Transmission Service / Flush", cost: 350, category: "Mechanical" },
  { id: "transmission_replace", label: "Transmission Replacement", cost: 3500, category: "Mechanical" },
  { id: "suspension", label: "Suspension / Struts", cost: 800, category: "Mechanical" },
  { id: "timing_belt", label: "Timing Belt / Chain", cost: 700, category: "Mechanical" },
  { id: "exhaust_repair", label: "Exhaust System Repair", cost: 500, category: "Mechanical" },
  { id: "fluid_leaks", label: "Fluid Leak Repair", cost: 600, category: "Mechanical" },
  { id: "engine_diagnostics", label: "Check Engine / Diagnostics Repair", cost: 500, category: "Mechanical" },
  { id: "alternator", label: "Alternator Replacement", cost: 450, category: "Mechanical" },
  { id: "starter", label: "Starter Replacement", cost: 400, category: "Mechanical" },
  { id: "water_pump", label: "Water Pump Replacement", cost: 500, category: "Mechanical" },

  { id: "windshield", label: "Windshield Replacement", cost: 350, category: "Glass & Lights" },
  { id: "headlight", label: "Headlight Assembly Replace", cost: 200, category: "Glass & Lights" },
  { id: "taillight", label: "Taillight Assembly Replace", cost: 150, category: "Glass & Lights" },
  { id: "window_regulator", label: "Window Regulator / Motor", cost: 300, category: "Glass & Lights" },
  { id: "mirror_replace", label: "Side Mirror Replacement", cost: 200, category: "Glass & Lights" },

  { id: "radio_infotainment", label: "Radio / Infotainment Repair", cost: 400, category: "Electronics" },
  { id: "sensors", label: "Sensor Replacement (O2, MAF, etc.)", cost: 250, category: "Electronics" },
  { id: "key_fob", label: "Key Fob Replacement & Programming", cost: 300, category: "Electronics" },
  { id: "backup_camera", label: "Backup Camera Repair", cost: 200, category: "Electronics" },
];

const CATEGORIES = [...new Set(CONDITION_ITEMS.map(i => i.category))];

function getVehicleMultiplier(vehicleType: string | null, bodyStyle: string | null): number {
  const vt = (vehicleType || "").toUpperCase();
  const bs = (bodyStyle || "").toUpperCase();
  if (vt.includes("TRUCK") || bs.includes("PICKUP")) return 1.2;
  if (vt.includes("MULTIPURPOSE") || bs.includes("SUV") || bs.includes("SPORT UTILITY")) return 1.15;
  if (bs.includes("VAN") || bs.includes("MINIVAN")) return 1.1;
  if (bs.includes("CONVERTIBLE") || bs.includes("COUPE")) return 1.05;
  return 1.0;
}

export default function AppraisalTool() {
  const { toast } = useToast();
  const [vinInput, setVinInput] = useState("");
  const [decoded, setDecoded] = useState<VinDecodeResult | null>(null);
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(CATEGORIES));

  const decodeMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/vin/decode", { vin });
      return res.json() as Promise<VinDecodeResult>;
    },
    onSuccess: (data) => {
      setDecoded(data);
      setCheckedItems(new Set());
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
      toast({ title: "VIN Required", description: "Please enter a VIN to decode.", variant: "destructive" });
      return;
    }
    const vinRegex = /^[A-HJ-NPR-Z0-9]{17}$/;
    if (!vinRegex.test(cleaned)) {
      toast({ title: "Invalid VIN", description: "Invalid VIN - Please check and try again", variant: "destructive" });
      return;
    }
    decodeMutation.mutate(cleaned);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleDecode();
  };

  const toggleItem = (id: string) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };

  const multiplier = getVehicleMultiplier(decoded?.vehicleType || null, decoded?.bodyStyle || null);

  const { totalDeductions, adjustedLow, adjustedHigh, deductionDetails } = useMemo(() => {
    let total = 0;
    const details: { label: string; cost: number }[] = [];
    const checkedArray = Array.from(checkedItems);
    checkedArray.forEach(id => {
      const item = CONDITION_ITEMS.find(i => i.id === id);
      if (item) {
        const adjusted = Math.round(item.cost * multiplier);
        total += adjusted;
        details.push({ label: item.label, cost: adjusted });
      }
    });
    const low = decoded?.estimatedValueLow ? Math.max(0, decoded.estimatedValueLow - total) : null;
    const high = decoded?.estimatedValueHigh ? Math.max(0, decoded.estimatedValueHigh - total) : null;
    return { totalDeductions: total, adjustedLow: low, adjustedHigh: high, deductionDetails: details };
  }, [checkedItems, decoded, multiplier]);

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

  const hasValuation = decoded?.estimatedValueLow && decoded?.estimatedValueHigh;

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
              Decode a VIN to auto-fill vehicle details and estimate value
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
              {hasValuation ? (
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
                        ${decoded!.estimatedValueLow!.toLocaleString()}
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
                        ${decoded!.estimatedValueHigh!.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  {decoded!.valuationNote && (
                    <p data-testid="text-valuation-note" className="text-xs text-muted-foreground italic">
                      {decoded!.valuationNote}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Based on ~{((new Date().getFullYear() - parseInt(decoded!.year || "0")) * 12000).toLocaleString()} estimated miles, good condition. Low = wholesale/trade-in, High = private-party sale.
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

        {hasValuation && (
          <Card className="overflow-visible">
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-2 pb-1 border-b">
                <Wrench className="w-4 h-4 text-orange-500" />
                <span className="text-sm font-medium">Condition Adjustments</span>
                {multiplier !== 1.0 && (
                  <span className="text-xs text-muted-foreground ml-auto">
                    {decoded?.vehicleType || decoded?.bodyStyle} cost multiplier: {multiplier}x
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Check any repairs or reconditioning the vehicle needs. Costs are deducted from the estimated value to calculate the adjusted resale price.
              </p>

              <div className="space-y-3">
                {CATEGORIES.map(category => {
                  const items = CONDITION_ITEMS.filter(i => i.category === category);
                  const isExpanded = expandedCategories.has(category);
                  const checkedCount = items.filter(i => checkedItems.has(i.id)).length;
                  const categoryCost = items
                    .filter(i => checkedItems.has(i.id))
                    .reduce((sum, i) => sum + Math.round(i.cost * multiplier), 0);

                  return (
                    <div key={category} className="border rounded-md">
                      <button
                        data-testid={`button-category-${category.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}
                        onClick={() => toggleCategory(category)}
                        className="flex items-center gap-2 w-full px-3 py-2 text-left text-sm font-medium hover-elevate rounded-md"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        <span>{category}</span>
                        <span className="text-xs text-muted-foreground ml-auto flex items-center gap-3 flex-wrap">
                          {checkedCount > 0 && (
                            <span className="text-orange-500 font-medium">{checkedCount} selected &middot; -${categoryCost.toLocaleString()}</span>
                          )}
                          <span>{items.length} items</span>
                        </span>
                      </button>
                      {isExpanded && (
                        <div className="px-3 pb-3 space-y-1">
                          {items.map(item => {
                            const adjustedCost = Math.round(item.cost * multiplier);
                            return (
                              <label
                                key={item.id}
                                data-testid={`checkbox-condition-${item.id}`}
                                className="flex items-center gap-3 py-1.5 px-2 rounded-md hover-elevate cursor-pointer"
                              >
                                <Checkbox
                                  checked={checkedItems.has(item.id)}
                                  onCheckedChange={() => toggleItem(item.id)}
                                />
                                <span className="text-sm flex-1">{item.label}</span>
                                <span className="text-sm font-mono text-muted-foreground">-${adjustedCost.toLocaleString()}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="border-t pt-4 space-y-4">
                {deductionDetails.length > 0 && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Deduction Breakdown
                    </label>
                    <div className="space-y-0.5">
                      {deductionDetails.map((d, i) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">{d.label}</span>
                          <span className="font-mono text-orange-500">-${d.cost.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-4 py-2 border-y">
                  <span className="text-sm font-medium">Total Deductions</span>
                  <span data-testid="text-total-deductions" className="text-base font-semibold font-mono text-orange-500">
                    {totalDeductions > 0 ? `-$${totalDeductions.toLocaleString()}` : "$0"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Adjusted Low
                    </label>
                    <div
                      data-testid="text-adjusted-low"
                      className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalDeductions > 0 ? "text-orange-500 bg-orange-500/5" : "text-green-500 bg-muted/50"}`}
                    >
                      ${(adjustedLow ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Adjusted High
                    </label>
                    <div
                      data-testid="text-adjusted-high"
                      className={`rounded-md border px-3 py-2 text-lg font-semibold ${totalDeductions > 0 ? "text-orange-500 bg-orange-500/5" : "text-green-500 bg-muted/50"}`}
                    >
                      ${(adjustedHigh ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Repair cost estimates are averages.{multiplier !== 1.0 ? ` Costs adjusted ${multiplier}x for ${decoded?.vehicleType || decoded?.bodyStyle || "vehicle"} type.` : ""} Actual costs may vary by region and shop.
                </p>
              </div>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

import { useState, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Star,
  Loader2,
  Calendar,
  Car,
  Tag,
  Award,
  TrendingUp,
  TrendingDown,
  Minus,
  Shield,
  ExternalLink,
  MapPin,
  DollarSign,
  BarChart3,
  Sparkles,
  ArrowLeft,
  Settings,
  Crosshair,
  Printer,
  Gavel,
  Target,
  Flame,
} from "lucide-react";
import { Link } from "wouter";

interface AuctionResult {
  venue: string;
  price: number;
  date: string;
  notes: string;
}

interface Valuation {
  baseAuctionAverage: number;
  adjustedValue: number;
  rangeLow: number;
  rangeHigh: number;
  confidence: number;
  marketHeat: "Rising" | "Stable" | "Cooling";
  marketHeatReason: string;
  conditionMultiplier: number;
  notableAuctionResults: AuctionResult[];
  appraisalNarrative: string;
  era: string;
  desirabilityFactors: string[];
  investmentOutlook: "Strong Buy" | "Buy" | "Hold" | "Sell";
}

interface Comparable {
  title: string;
  price: string;
  url: string;
  location: string;
}

interface ValuationResponse {
  success: boolean;
  vehicle: string;
  year: number;
  make: string;
  model: string;
  trim: string;
  conditionGrade: number;
  conditionLabel: string;
  valuation: Valuation | null;
  comparables: {
    listings: Comparable[];
    count: number;
    avgPrice: number | null;
    lowestPrice: number | null;
    highestPrice: number | null;
    area: string;
  };
}

const CONDITION_TIERS = [
  { grade: 1, label: "Concours", desc: "Show-winning, frame-off restoration or exceptional unrestored original. Perfect paint, chrome, interior. Trailer queen or weekend driver only." },
  { grade: 2, label: "Excellent", desc: "Well-maintained or professionally restored. Minor cosmetic wear. Drives beautifully. Could show well at local events." },
  { grade: 3, label: "Good", desc: "Solid daily driver. Everything works. Normal age-appropriate wear on paint, interior, and chrome. Mechanically sound." },
  { grade: 4, label: "Fair", desc: "Runs and drives but needs cosmetic and/or mechanical attention. Some rust, worn interior, or deferred maintenance." },
  { grade: 5, label: "Project", desc: "Needs major restoration. May not run or drive. Significant rust, missing parts, or major mechanical issues. Parts car or full rebuild." },
];

const METRO_AREAS = [
  { value: "newyork", label: "New York" },
  { value: "losangeles", label: "Los Angeles" },
  { value: "chicago", label: "Chicago" },
  { value: "houston", label: "Houston" },
  { value: "phoenix", label: "Phoenix" },
  { value: "philadelphia", label: "Philadelphia" },
  { value: "dallas", label: "Dallas" },
  { value: "atlanta", label: "Atlanta" },
  { value: "miami", label: "Miami" },
  { value: "detroit", label: "Detroit" },
  { value: "seattle", label: "Seattle" },
  { value: "denver", label: "Denver" },
  { value: "nashville", label: "Nashville" },
  { value: "portland", label: "Portland" },
  { value: "lasvegas", label: "Las Vegas" },
  { value: "austin", label: "Austin" },
  { value: "charlotte", label: "Charlotte" },
  { value: "sandiego", label: "San Diego" },
  { value: "sfbay", label: "San Francisco Bay Area" },
  { value: "tampa", label: "Tampa" },
];

function formatPrice(value: number | null | undefined) {
  if (value == null) return "N/A";
  return `$${value.toLocaleString()}`;
}

function MarketHeatBadge({ heat }: { heat: string }) {
  if (heat === "Rising") {
    return (
      <Badge className="bg-emerald-600/20 text-emerald-400 border-emerald-600/30" data-testid="badge-market-heat">
        <TrendingUp className="w-3 h-3 mr-1" /> Rising
      </Badge>
    );
  }
  if (heat === "Cooling") {
    return (
      <Badge className="bg-red-600/20 text-red-400 border-red-600/30" data-testid="badge-market-heat">
        <TrendingDown className="w-3 h-3 mr-1" /> Cooling
      </Badge>
    );
  }
  return (
    <Badge className="bg-amber-600/20 text-amber-400 border-amber-600/30" data-testid="badge-market-heat">
      <Minus className="w-3 h-3 mr-1" /> Stable
    </Badge>
  );
}

function InvestmentBadge({ outlook }: { outlook: string }) {
  const colors: Record<string, string> = {
    "Strong Buy": "bg-emerald-600/20 text-emerald-400 border-emerald-600/30",
    "Buy": "bg-green-600/20 text-green-400 border-green-600/30",
    "Hold": "bg-amber-600/20 text-amber-400 border-amber-600/30",
    "Sell": "bg-red-600/20 text-red-400 border-red-600/30",
  };
  return (
    <Badge className={colors[outlook] || colors["Hold"]} data-testid="badge-investment">
      <Target className="w-3 h-3 mr-1" /> {outlook}
    </Badge>
  );
}

function ConfidenceBar({ confidence }: { confidence: number }) {
  const color = confidence >= 70 ? "bg-emerald-500" : confidence >= 40 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="space-y-1" data-testid="confidence-bar">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">Confidence</span>
        <span className="font-medium">{confidence}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(confidence, 100)}%` }} />
      </div>
    </div>
  );
}

export default function ClassicValuator() {
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [trim, setTrim] = useState("");
  const [conditionGrade, setConditionGrade] = useState("3");
  const [area, setArea] = useState("newyork");
  const [result, setResult] = useState<ValuationResponse | null>(null);
  const [prefillApplied, setPrefillApplied] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (prefillApplied) return;
    const params = new URLSearchParams(window.location.search);
    const pYear = params.get("year");
    const pMake = params.get("make");
    const pModel = params.get("model");
    const pTrim = params.get("trim");
    const pAskingPrice = params.get("askingPrice");
    if (pYear) setYear(pYear);
    if (pMake) setMake(pMake);
    if (pModel) setModel(pModel);
    if (pTrim) setTrim(pTrim);
    if (pYear || pMake || pModel) {
      setPrefillApplied(true);
      if (pAskingPrice) {
        toast({ title: "Lead Imported", description: `Asking price: $${parseInt(pAskingPrice).toLocaleString()}. Run valuation to compare.` });
      }
    }
  }, [prefillApplied, toast]);

  const valuationMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/classic-valuator", {
        year: parseInt(year),
        make,
        model,
        trim: trim || undefined,
        conditionGrade: parseInt(conditionGrade),
        area,
      });
      return res.json() as Promise<ValuationResponse>;
    },
    onSuccess: (data) => {
      setResult(data);
    },
    onError: (error: Error) => {
      toast({ title: "Valuation Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleSubmit = () => {
    if (!year || !make || !model) {
      toast({ title: "Missing Information", description: "Year, Make, and Model are required.", variant: "destructive" });
      return;
    }
    const yearNum = parseInt(year);
    if (isNaN(yearNum) || yearNum < 1885 || yearNum > 2005) {
      toast({ title: "Invalid Year", description: "Enter a year between 1885 and 2005.", variant: "destructive" });
      return;
    }
    valuationMutation.mutate();
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedCondition = CONDITION_TIERS.find(c => c.grade === parseInt(conditionGrade));
  const v = result?.valuation;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-start justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="space-y-1">
            <h1 data-testid="text-valuator-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Gavel className="w-6 h-6 text-amber-400" />
              Classic Car Market Valuator
            </h1>
            <p className="text-sm text-muted-foreground">
              Auction-based valuation with real-time market comparables
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/classics">
              <Button size="sm" variant="ghost" data-testid="button-classic-hunter">
                <Star className="w-4 h-4 mr-1" /> Classic Hunter
              </Button>
            </Link>
            <Link href="/">
              <Button size="sm" variant="ghost" data-testid="button-lead-hunter">
                <Crosshair className="w-4 h-4 mr-1" /> Lead Hunter
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="icon" variant="ghost" data-testid="button-settings">
                <Settings className="w-5 h-5" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <Card className="overflow-visible">
              <div className="px-4 py-3 border-b">
                <h2 className="text-sm font-medium flex items-center gap-2"><Car className="w-4 h-4" /> Vehicle Details</h2>
              </div>
              <div className="p-4 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Year</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input data-testid="input-valuator-year" placeholder="e.g. 1969" value={year} onChange={(e) => setYear(e.target.value)} className="pl-9" disabled={valuationMutation.isPending} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Make</label>
                  <Input data-testid="input-valuator-make" placeholder="e.g. Ford" value={make} onChange={(e) => setMake(e.target.value)} disabled={valuationMutation.isPending} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Model</label>
                  <Input data-testid="input-valuator-model" placeholder="e.g. Mustang" value={model} onChange={(e) => setModel(e.target.value)} disabled={valuationMutation.isPending} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Trim (optional)</label>
                  <Input data-testid="input-valuator-trim" placeholder="e.g. Mach 1" value={trim} onChange={(e) => setTrim(e.target.value)} disabled={valuationMutation.isPending} />
                </div>
              </div>
            </Card>

            <Card className="overflow-visible">
              <div className="px-4 py-3 border-b">
                <h2 className="text-sm font-medium flex items-center gap-2"><Award className="w-4 h-4" /> Condition Grade</h2>
              </div>
              <div className="p-4 space-y-3">
                <div className="space-y-2">
                  {CONDITION_TIERS.map((tier) => {
                    const isSelected = parseInt(conditionGrade) === tier.grade;
                    return (
                      <button
                        key={tier.grade}
                        onClick={() => setConditionGrade(String(tier.grade))}
                        disabled={valuationMutation.isPending}
                        className={`w-full text-left rounded-lg border p-3 transition-all ${
                          isSelected
                            ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                            : "border-border hover:border-muted-foreground/30"
                        }`}
                        data-testid={`button-condition-${tier.grade}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                            isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                          }`}>{tier.grade}</span>
                          <span className={`text-sm font-medium ${isSelected ? "text-primary" : ""}`}>{tier.label}</span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1.5 pl-8">{tier.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card className="overflow-visible">
              <div className="px-4 py-3 border-b">
                <h2 className="text-sm font-medium flex items-center gap-2"><MapPin className="w-4 h-4" /> Comparable Market</h2>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-xs text-muted-foreground">Select a metro area to search for comparable current listings on Craigslist.</p>
                <Select value={area} onValueChange={setArea} disabled={valuationMutation.isPending}>
                  <SelectTrigger data-testid="select-valuator-area"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {METRO_AREAS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </Card>

            <Button
              data-testid="button-run-valuation"
              onClick={handleSubmit}
              disabled={valuationMutation.isPending}
              className="w-full"
              size="lg"
            >
              {valuationMutation.isPending ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Appraising...</>
              ) : (
                <><Sparkles className="w-4 h-4" /> Run Valuation</>
              )}
            </Button>
          </div>

          <div className="lg:col-span-2 space-y-4">
            {!result && !valuationMutation.isPending && (
              <Card className="flex flex-col items-center justify-center py-20 text-center">
                <Gavel className="w-12 h-12 text-muted-foreground/30 mb-4" />
                <h3 className="text-lg font-medium text-muted-foreground">Enter Vehicle Details</h3>
                <p className="text-sm text-muted-foreground/60 mt-1 max-w-sm">
                  Fill in the year, make, model, and condition grade to get an auction-based market valuation with real comparable listings.
                </p>
              </Card>
            )}

            {valuationMutation.isPending && (
              <Card className="flex flex-col items-center justify-center py-20 text-center">
                <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
                <h3 className="text-lg font-medium">Appraising Your Classic</h3>
                <p className="text-sm text-muted-foreground mt-1">Analyzing auction records and searching current market listings...</p>
              </Card>
            )}

            {result && !valuationMutation.isPending && (
              <div className="space-y-4 print:space-y-2" data-testid="valuation-result">
                <Card className="overflow-hidden print:break-inside-avoid">
                  <div className="bg-gradient-to-r from-amber-900/30 via-amber-800/20 to-background px-6 py-5 border-b">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-medium text-amber-400 uppercase tracking-widest">Appraisal Certificate</p>
                        <h2 className="text-xl sm:text-2xl font-bold mt-1" data-testid="text-vehicle-name">{result.vehicle}</h2>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <Badge variant="outline" className="text-xs" data-testid="badge-condition">{result.conditionLabel}</Badge>
                          {v?.era && <Badge variant="outline" className="text-xs">{v.era}</Badge>}
                          {v?.marketHeat && <MarketHeatBadge heat={v.marketHeat} />}
                          {v?.investmentOutlook && <InvestmentBadge outlook={v.investmentOutlook} />}
                        </div>
                      </div>
                      <Button size="icon" variant="ghost" onClick={handlePrint} className="print:hidden" data-testid="button-print">
                        <Printer className="w-5 h-5" />
                      </Button>
                    </div>
                  </div>

                  {v && (
                    <div className="p-6 space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="text-center p-4 bg-muted/30 rounded-lg" data-testid="value-adjusted">
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Estimated Value</p>
                          <p className="text-2xl sm:text-3xl font-bold text-primary">{formatPrice(v.adjustedValue)}</p>
                          <p className="text-xs text-muted-foreground mt-1">Condition {result.conditionGrade} ({v.conditionMultiplier}x)</p>
                        </div>
                        <div className="text-center p-4 bg-muted/30 rounded-lg" data-testid="value-range">
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Value Range</p>
                          <p className="text-lg font-semibold">{formatPrice(v.rangeLow)} — {formatPrice(v.rangeHigh)}</p>
                          <p className="text-xs text-muted-foreground mt-1">For this condition grade</p>
                        </div>
                        <div className="text-center p-4 bg-muted/30 rounded-lg" data-testid="value-base">
                          <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Base Auction Avg</p>
                          <p className="text-lg font-semibold">{formatPrice(v.baseAuctionAverage)}</p>
                          <p className="text-xs text-muted-foreground mt-1">Good/driver condition baseline</p>
                        </div>
                      </div>

                      <ConfidenceBar confidence={v.confidence} />

                      {v.appraisalNarrative && (
                        <div className="bg-muted/20 rounded-lg p-4 border border-border/50" data-testid="text-narrative">
                          <p className="text-sm leading-relaxed">{v.appraisalNarrative}</p>
                        </div>
                      )}

                      {v.marketHeatReason && (
                        <div className="flex items-start gap-3 bg-muted/20 rounded-lg p-4 border border-border/50">
                          <Flame className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Market Trend</p>
                            <p className="text-sm" data-testid="text-market-heat-reason">{v.marketHeatReason}</p>
                          </div>
                        </div>
                      )}

                      {v.desirabilityFactors && v.desirabilityFactors.length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Desirability Factors</p>
                          <div className="flex flex-wrap gap-1.5" data-testid="desirability-factors">
                            {v.desirabilityFactors.map((f, i) => (
                              <Badge key={i} variant="secondary" className="text-xs">{f}</Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      {v.notableAuctionResults && v.notableAuctionResults.length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <Gavel className="w-3.5 h-3.5" /> Notable Auction Results
                          </p>
                          <div className="space-y-2" data-testid="auction-results">
                            {v.notableAuctionResults.map((ar, i) => (
                              <div key={i} className="flex items-center justify-between bg-muted/20 rounded-lg px-3 py-2 border border-border/30">
                                <div className="flex-1 min-w-0">
                                  <span className="text-sm font-medium">{ar.venue}</span>
                                  <span className="text-xs text-muted-foreground ml-2">{ar.date}</span>
                                  {ar.notes && <p className="text-xs text-muted-foreground mt-0.5 truncate">{ar.notes}</p>}
                                </div>
                                <span className="text-sm font-bold text-primary shrink-0 ml-3">{formatPrice(ar.price)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {!v && (
                    <div className="p-6 text-center text-muted-foreground">
                      <p className="text-sm">AI valuation unavailable. Check that the OpenAI API key is configured.</p>
                    </div>
                  )}
                </Card>

                {result.comparables.count > 0 && (
                  <Card className="print:break-inside-avoid" data-testid="comparables-card">
                    <div className="px-4 py-3 border-b flex items-center justify-between">
                      <h3 className="text-sm font-medium flex items-center gap-2">
                        <BarChart3 className="w-4 h-4" /> Current Market Comparables
                      </h3>
                      <span className="text-xs text-muted-foreground">{result.comparables.count} listings in {METRO_AREAS.find(m => m.value === result.comparables.area)?.label || result.comparables.area}</span>
                    </div>

                    {(result.comparables.avgPrice || result.comparables.lowestPrice || result.comparables.highestPrice) && (
                      <div className="grid grid-cols-3 border-b">
                        <div className="text-center py-3 px-2 border-r border-border/50">
                          <p className="text-[10px] text-muted-foreground uppercase">Lowest</p>
                          <p className="text-sm font-semibold text-emerald-400" data-testid="text-comp-low">{formatPrice(result.comparables.lowestPrice)}</p>
                        </div>
                        <div className="text-center py-3 px-2 border-r border-border/50">
                          <p className="text-[10px] text-muted-foreground uppercase">Average</p>
                          <p className="text-sm font-semibold" data-testid="text-comp-avg">{formatPrice(result.comparables.avgPrice)}</p>
                        </div>
                        <div className="text-center py-3 px-2">
                          <p className="text-[10px] text-muted-foreground uppercase">Highest</p>
                          <p className="text-sm font-semibold text-amber-400" data-testid="text-comp-high">{formatPrice(result.comparables.highestPrice)}</p>
                        </div>
                      </div>
                    )}

                    <ScrollArea className="max-h-[400px]">
                      <div className="p-3 space-y-2">
                        {result.comparables.listings.map((comp, i) => (
                          <div key={i} className="flex items-center justify-between rounded-lg border px-3 py-2 hover:bg-muted/20 transition-colors" data-testid={`comp-listing-${i}`}>
                            <div className="flex-1 min-w-0 mr-3">
                              <p className="text-sm font-medium truncate">{comp.title}</p>
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <MapPin className="w-3 h-3" /> {comp.location}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-sm font-bold text-primary">{comp.price}</span>
                              {comp.url && (
                                <a href={comp.url} target="_blank" rel="noopener noreferrer">
                                  <Button size="icon" variant="ghost" className="w-7 h-7" data-testid={`button-comp-link-${i}`}>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </Button>
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </Card>
                )}

                {result.comparables.count === 0 && (
                  <Card className="p-6 text-center text-muted-foreground">
                    <p className="text-sm">No comparable listings found in {METRO_AREAS.find(m => m.value === result.comparables.area)?.label || result.comparables.area}. Try a different metro area.</p>
                  </Card>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

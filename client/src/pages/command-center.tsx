import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import {
  Search,
  Camera,
  X,
  Loader2,
  MapPin,
  Truck,
  Zap,
  Eye,
  DollarSign,
  TrendingUp,
  TrendingDown,
  ArrowLeft,
  ScanLine,
  Activity,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  Settings,
  Crosshair,
  LayoutDashboard,
} from "lucide-react";
import { Link } from "wouter";

interface VinScanResult {
  success: boolean;
  vin: string;
  check_digit_valid: boolean;
  decode: {
    year: string;
    make: string;
    model: string;
    trim: string;
    body_class: string;
    engine_liters: string;
    fuel_type: string;
    title: string;
  };
  title: string;
  adjusted_mmr: number;
  max_bid: number;
  buyer_premium: number;
  landed_cost: number;
  buy_score: number;
  retail_price: number | null;
  retail_spread: number | null;
  quick_flip: boolean;
  error?: string;
}

interface SearchResult {
  success: boolean;
  location: string;
  radius: number;
  loc_type: string;
  targets: string[];
  raw_items: number;
  stored: number;
  error?: string;
}

interface TransportQuote {
  from: string;
  to: string;
  miles: number;
  rate_per_mile: number;
  quote: number;
  rate_tier: string;
}

interface ArbitrageLead {
  id: number;
  year: string;
  year_int: number;
  make: string;
  model: string;
  source: string;
  auction_price: number;
  landed_cost: number;
  retail_offer: number;
  flip_margin: number;
  category: string;
  buy_score: number | null;
  vin: string;
  carmax_link: string;
  created_at: string;
}

function fmt(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function VinCameraScanner({ onScan, onClose }: { onScan: (vin: string) => void; onClose: () => void }) {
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
        if (state === 2) await inst.stop();
      } catch {}
    };
    const startScanner = async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (!mounted || !scannerRef.current) return;
        const scanner = new Html5Qrcode("cc-scan-region");
        html5QrCodeRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 15, qrbox: { width: 320, height: 80 }, aspectRatio: 16 / 9 },
          (decodedText: string) => {
            if (!mounted || hasScannedRef.current) return;
            const cleaned = decodedText.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
            if (cleaned.length === 17) {
              hasScannedRef.current = true;
              stopScanner(scanner).then(() => onScanRef.current(cleaned));
            }
          },
          () => {}
        );
        if (!mounted) await stopScanner(scanner);
      } catch (err: any) {
        if (mounted) setError(err?.message || "Unable to access camera.");
      }
    };
    startScanner();
    return () => {
      mounted = false;
      if (html5QrCodeRef.current) stopScanner(html5QrCodeRef.current);
    };
  }, []);

  return (
    <div className="space-y-3" data-testid="vin-camera-scanner">
      {error ? (
        <div className="text-sm text-destructive text-center py-8 bg-muted/30 rounded-md p-4">{error}</div>
      ) : (
        <div id="cc-scan-region" ref={scannerRef} className="rounded-lg overflow-hidden w-full" />
      )}
      <p className="text-xs text-muted-foreground text-center">
        Point camera at the VIN barcode on the dashboard or door frame
      </p>
      <Button variant="outline" size="sm" className="w-full" onClick={onClose} data-testid="button-close-scanner">
        <X className="w-4 h-4 mr-1" /> Cancel
      </Button>
    </div>
  );
}

function LeadDetailPanel({ lead, onClose }: { lead: ArbitrageLead; onClose: () => void }) {
  const isFlip = lead.category === "instant_flip";
  const isSafe = lead.category === "safe_buy";
  const margin = lead.flip_margin;
  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

  const { data: transport } = useQuery<TransportQuote>({
    queryKey: ["/api/search/transport-quote", lead.source],
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/search/transport-quote", {
        location: `${lead.source || "Orlando"}, FL`,
      });
      return res.json();
    },
    enabled: !!lead,
  });

  return (
    <Card className="p-4 space-y-4 bg-card border-border" data-testid={`detail-panel-${lead.id}`}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm">{lead.year} {lead.make} {lead.model}</h3>
        <Button size="icon" variant="ghost" onClick={onClose} className="h-7 w-7" data-testid="button-close-detail">
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="space-y-3">
        <div className="p-3 rounded-lg bg-muted/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Eye className="w-3.5 h-3.5" /> Vision AI Report
          </div>
          <p className="text-xs text-muted-foreground">
            {lead.buy_score !== null && lead.buy_score >= 70
              ? "No critical damage flags detected. Vehicle presents well for its segment."
              : lead.buy_score !== null && lead.buy_score >= 40
                ? "Minor cosmetic concerns noted. Standard reconditioning expected."
                : "Inspection recommended. Score indicates potential issues."}
          </p>
          {lead.buy_score !== null && (
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    lead.buy_score >= 70 ? "bg-green-500" : lead.buy_score >= 40 ? "bg-yellow-500" : "bg-red-500"
                  }`}
                  style={{ width: `${lead.buy_score}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground">{lead.buy_score}/100</span>
            </div>
          )}
        </div>

        <div className="p-3 rounded-lg bg-muted/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Truck className="w-3.5 h-3.5" /> Dundee Landed Cost
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Auction</span>
              <span>{fmt(lead.auction_price)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Landed</span>
              <span className="font-semibold">{fmt(lead.landed_cost)}</span>
            </div>
          </div>
          {transport && (
            <div className="text-xs text-muted-foreground mt-1">
              <MapPin className="w-3 h-3 inline mr-1" />
              {transport.miles} mi from Dundee | ${transport.rate_per_mile}/mi | {fmt(transport.quote)} transport
            </div>
          )}
        </div>

        <div className={`p-3 rounded-lg space-y-2 ${
          isFlip ? "bg-green-500/10 border border-green-500/20"
          : isSafe ? "bg-yellow-500/10 border border-yellow-500/20"
          : "bg-red-500/10 border border-red-500/20"
        }`}>
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <Zap className="w-3.5 h-3.5" /> Instant Flip Signal
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Retail Offer</span>
            <span className="text-sm">{lead.retail_offer ? fmt(lead.retail_offer) : "N/A"}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Flip Margin</span>
            <span className={`text-sm font-bold ${marginColor}`}>
              {margin >= 0 ? <TrendingUp className="w-3.5 h-3.5 inline mr-1" /> : <TrendingDown className="w-3.5 h-3.5 inline mr-1" />}
              {fmt(margin)}
            </span>
          </div>
          {isFlip && (
            <Badge className="bg-green-500 text-white text-xs">INSTANT FLIP</Badge>
          )}
          {isSafe && (
            <Badge className="bg-yellow-500 text-black text-xs">SAFE BUY</Badge>
          )}
          {!isFlip && !isSafe && (
            <Badge variant="destructive" className="text-xs">PASS</Badge>
          )}
        </div>

        {isFlip && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" data-testid={`link-carmax-detail-${lead.id}`}>
            <Button className="w-full bg-green-600 hover:bg-green-700 text-white font-bold">
              <ExternalLink className="h-4 w-4 mr-2" /> GET CARMAX QUOTE
            </Button>
          </a>
        )}
        {isSafe && lead.carmax_link && (
          <a href={lead.carmax_link} target="_blank" rel="noopener noreferrer" data-testid={`link-verify-detail-${lead.id}`}>
            <Button variant="outline" className="w-full border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 font-semibold">
              <ExternalLink className="h-4 w-4 mr-2" /> VERIFY ON CARMAX
            </Button>
          </a>
        )}
      </div>
    </Card>
  );
}

export default function CommandCenter() {
  const { toast } = useToast();
  const [searchLocation, setSearchLocation] = useState("");
  const [searchRadius, setSearchRadius] = useState(50);
  const [vinInput, setVinInput] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const [vinResult, setVinResult] = useState<VinScanResult | null>(null);
  const [selectedLead, setSelectedLead] = useState<ArbitrageLead | null>(null);

  const { data: feedData } = useQuery<{ leads: ArbitrageLead[]; generated_at: string }>({
    queryKey: ["/api/arbitrage-report/data"],
    refetchInterval: 30000,
  });

  const leads = feedData?.leads ?? [];

  const searchMutation = useMutation({
    mutationFn: async (params: { location: string; radius: number }) => {
      const res = await apiRequest("POST", "/api/search/initiate", params);
      return res.json() as Promise<SearchResult>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      if (data.success) {
        toast({
          title: "Search Complete",
          description: `Found ${data.raw_items} items across ${data.targets.length} hub(s). ${data.stored} leads stored.`,
        });
      } else {
        toast({ title: "Search Failed", description: data.error, variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Search Error", description: err.message, variant: "destructive" });
    },
  });

  const vinMutation = useMutation({
    mutationFn: async (vin: string) => {
      const res = await apiRequest("POST", "/api/vin-scan", { vin });
      return res.json() as Promise<VinScanResult>;
    },
    onSuccess: (data) => {
      setVinResult(data);
      if (data.success) {
        toast({ title: "VIN Decoded", description: data.title });
      } else {
        toast({ title: "Scan Failed", description: data.error, variant: "destructive" });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Scan Error", description: err.message, variant: "destructive" });
    },
  });

  const handleSearch = () => {
    if (!searchLocation.trim()) {
      toast({ title: "Enter a location", variant: "destructive" });
      return;
    }
    searchMutation.mutate({ location: searchLocation, radius: searchRadius });
  };

  const handleVinScan = (vin: string) => {
    setShowCamera(false);
    setVinInput(vin);
    setVinResult(null);
    vinMutation.mutate(vin);
  };

  const handleVinSubmit = () => {
    const cleaned = vinInput.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
    if (cleaned.length !== 17) {
      toast({ title: "Invalid VIN", description: "VIN must be 17 characters", variant: "destructive" });
      return;
    }
    setVinResult(null);
    vinMutation.mutate(cleaned);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back-home">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <Crosshair className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-bold" data-testid="text-command-center-title">Command Center</h1>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/dashboard">
              <Button size="sm" variant="ghost" data-testid="button-nav-dashboard">
                <LayoutDashboard className="w-4 h-4 mr-1" /> Dashboard
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="icon" variant="ghost" data-testid="button-nav-settings">
                <Settings className="w-5 h-5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <Tabs defaultValue="search" className="w-full">
              <TabsList className="grid w-full grid-cols-2" data-testid="tabs-mode">
                <TabsTrigger value="search" data-testid="tab-search">
                  <Search className="w-4 h-4 mr-1" /> Hunt
                </TabsTrigger>
                <TabsTrigger value="vin" data-testid="tab-vin">
                  <ScanLine className="w-4 h-4 mr-1" /> VIN Scout
                </TabsTrigger>
              </TabsList>

              <TabsContent value="search" className="space-y-4 mt-4">
                <Card className="p-4 space-y-4 bg-card border-border" data-testid="card-search-form">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Location
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder="City/State, ZIP, or State name"
                        value={searchLocation}
                        onChange={(e) => setSearchLocation(e.target.value)}
                        className="pl-10"
                        data-testid="input-search-location"
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Try "FL", "Atlanta, GA", or "33838"
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Radius
                      </label>
                      <span className="text-xs text-muted-foreground">{searchRadius} miles</span>
                    </div>
                    <Slider
                      value={[searchRadius]}
                      onValueChange={([v]) => setSearchRadius(v)}
                      min={10}
                      max={300}
                      step={10}
                      data-testid="slider-radius"
                    />
                  </div>

                  <Button
                    className="w-full"
                    onClick={handleSearch}
                    disabled={searchMutation.isPending}
                    data-testid="button-initiate-search"
                  >
                    {searchMutation.isPending ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Searching...</>
                    ) : (
                      <><Search className="w-4 h-4 mr-2" /> Initiate Search</>
                    )}
                  </Button>

                  {searchMutation.data?.success && (
                    <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/20 space-y-1" data-testid="search-result-summary">
                      <p className="text-sm font-medium text-green-400">Search Complete</p>
                      <p className="text-xs text-muted-foreground">
                        {searchMutation.data.targets.length} hub(s) scanned |
                        {searchMutation.data.raw_items} raw items |
                        {searchMutation.data.stored} stored
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {searchMutation.data.targets.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px]">{t.replace(/_/g, " ")}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              </TabsContent>

              <TabsContent value="vin" className="space-y-4 mt-4">
                <Card className="p-4 space-y-4 bg-card border-border" data-testid="card-vin-scout">
                  {showCamera ? (
                    <VinCameraScanner onScan={handleVinScan} onClose={() => setShowCamera(false)} />
                  ) : (
                    <>
                      <Button
                        size="lg"
                        className="w-full h-20 text-lg bg-primary hover:bg-primary/90"
                        onClick={() => setShowCamera(true)}
                        data-testid="button-scan-vin-camera"
                      >
                        <Camera className="w-6 h-6 mr-3" />
                        SCAN VIN
                      </Button>

                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <span className="w-full border-t border-border" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                          <span className="bg-card px-2 text-muted-foreground">or type it</span>
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <Input
                          placeholder="Enter 17-character VIN"
                          value={vinInput}
                          onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                          maxLength={17}
                          className="font-mono"
                          data-testid="input-vin-manual"
                        />
                        <Button
                          onClick={handleVinSubmit}
                          disabled={vinMutation.isPending}
                          data-testid="button-vin-submit"
                        >
                          {vinMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Go"}
                        </Button>
                      </div>
                    </>
                  )}

                  {vinMutation.isPending && (
                    <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Decoding + Valuing...
                    </div>
                  )}

                  {vinResult?.success && (
                    <div className="space-y-3" data-testid="vin-result-panel">
                      <div className="p-3 rounded-lg bg-muted/30">
                        <p className="font-semibold text-sm">{vinResult.title}</p>
                        <p className="text-xs text-muted-foreground font-mono mt-1">{vinResult.vin}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant={vinResult.check_digit_valid ? "default" : "destructive"} className="text-[10px]">
                            {vinResult.check_digit_valid ? "Valid VIN" : "Check Digit Fail"}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {vinResult.decode.body_class}
                          </Badge>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-3 rounded-lg bg-muted/30 text-center">
                          <p className="text-[10px] text-muted-foreground uppercase">Max Bid</p>
                          <p className="text-lg font-bold text-primary">{fmt(vinResult.max_bid)}</p>
                        </div>
                        <div className="p-3 rounded-lg bg-muted/30 text-center">
                          <p className="text-[10px] text-muted-foreground uppercase">Landed Cost</p>
                          <p className="text-lg font-bold">{fmt(vinResult.landed_cost)}</p>
                        </div>
                      </div>

                      {vinResult.retail_spread !== null && (
                        <div className={`p-3 rounded-lg text-center ${
                          vinResult.quick_flip ? "bg-green-500/10 border border-green-500/20" : "bg-muted/30"
                        }`}>
                          <p className="text-[10px] text-muted-foreground uppercase">Retail Spread</p>
                          <p className={`text-xl font-bold ${
                            vinResult.quick_flip ? "text-green-400" : vinResult.retail_spread > 0 ? "text-yellow-400" : "text-red-400"
                          }`}>
                            {fmt(vinResult.retail_spread)}
                          </p>
                          {vinResult.quick_flip && (
                            <Badge className="bg-green-500 text-white mt-1 text-xs">
                              <Zap className="w-3 h-3 mr-1" /> INSTANT FLIP
                            </Badge>
                          )}
                        </div>
                      )}

                      <Link href="/appraisal">
                        <Button variant="outline" className="w-full text-sm" data-testid="button-full-appraisal">
                          Full Appraisal <ChevronRight className="w-4 h-4 ml-1" />
                        </Button>
                      </Link>
                    </div>
                  )}

                  {vinResult && !vinResult.success && (
                    <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-center">
                      <AlertTriangle className="w-5 h-5 mx-auto mb-1 text-red-400" />
                      <p className="text-sm text-red-400">{vinResult.error || "Scan failed"}</p>
                    </div>
                  )}
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary" />
                Live Feed — Active Hunts
                <Badge variant="secondary" className="text-[10px]">{leads.length}</Badge>
              </h2>
              {feedData?.generated_at && (
                <span className="text-[10px] text-muted-foreground">
                  Last updated: {new Date(feedData.generated_at).toLocaleTimeString()}
                </span>
              )}
            </div>

            {selectedLead && (
              <LeadDetailPanel lead={selectedLead} onClose={() => setSelectedLead(null)} />
            )}

            <ScrollArea className="h-[calc(100vh-200px)]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pr-2">
                {leads.length === 0 && (
                  <Card className="p-8 text-center col-span-2">
                    <Search className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      No leads yet. Run a search or scan a VIN to get started.
                    </p>
                  </Card>
                )}
                {leads.map((lead) => {
                  const isFlip = lead.category === "instant_flip";
                  const isSafe = lead.category === "safe_buy";
                  const borderColor = isFlip
                    ? "border-green-500/30 hover:border-green-500/50"
                    : isSafe
                      ? "border-yellow-500/30 hover:border-yellow-500/50"
                      : "border-red-500/30 hover:border-red-500/50";
                  const marginColor = isFlip ? "text-green-400" : isSafe ? "text-yellow-400" : "text-red-400";

                  return (
                    <Card
                      key={lead.id}
                      className={`p-3 cursor-pointer transition-colors border ${borderColor} ${
                        selectedLead?.id === lead.id ? "ring-1 ring-primary" : ""
                      }`}
                      onClick={() => setSelectedLead(lead)}
                      data-testid={`feed-card-${lead.id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{lead.year} {lead.make} {lead.model}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {lead.source.toUpperCase()}
                            {lead.vin && <span className="ml-1 font-mono opacity-50">{lead.vin.slice(0, 8)}...</span>}
                          </p>
                        </div>
                        <Badge className={`text-[10px] shrink-0 ${
                          isFlip ? "bg-green-500 text-white" : isSafe ? "bg-yellow-500 text-black" : "bg-red-500 text-white"
                        }`}>
                          {isFlip ? "FLIP" : isSafe ? "SAFE" : "PASS"}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex gap-3 text-xs">
                          <span className="text-muted-foreground">
                            <DollarSign className="w-3 h-3 inline" /> {fmt(lead.auction_price)}
                          </span>
                          <span className={`font-semibold ${marginColor}`}>
                            {lead.flip_margin >= 0 ? "+" : ""}{fmt(lead.flip_margin)}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </ScrollArea>
          </div>
        </div>
      </main>
    </div>
  );
}

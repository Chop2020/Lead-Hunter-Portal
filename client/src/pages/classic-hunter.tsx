import { useState, useCallback, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { RadarAnimation } from "@/components/radar-animation";
import { StatusLog, type LogEntry } from "@/components/status-log";
import {
  Crosshair,
  Loader2,
  MapPin,
  Radius,
  Settings,
  Car,
  Flame,
  Clock,
  Eye,
  X,
  Square,
  BarChart3,
  ExternalLink,
  TrendingUp,
  Star,
  ArrowLeft,
  Gavel,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import type { ClassicScrape, ClassicLead } from "@shared/schema";

function formatPrice(price: number | null) {
  if (!price) return "N/A";
  return `$${price.toLocaleString()}`;
}

function formatDate(date: string | Date) {
  const d = new Date(date);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function DealScoreBar({ score }: { score: number | null }) {
  if (score == null) return null;
  const color = score >= 75 ? "bg-emerald-500" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  const textColor = score >= 75 ? "text-emerald-400" : score >= 50 ? "text-amber-400" : "text-red-400";
  return (
    <div className="flex items-center gap-2 w-full" data-testid="deal-score-bar">
      <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(score, 100)}%` }} />
      </div>
      <span className={`text-xs font-bold tabular-nums ${textColor}`}>{score}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "completed") return <Badge variant="default" className="bg-emerald-600 text-white text-[10px]">Completed</Badge>;
  if (status === "running") return <Badge variant="default" className="bg-primary text-primary-foreground text-[10px]"><Loader2 className="w-3 h-3 mr-1 animate-spin" />Running</Badge>;
  if (status === "failed") return <Badge variant="destructive" className="text-[10px]">Failed</Badge>;
  return <Badge variant="secondary" className="text-[10px]">{status}</Badge>;
}

function ClassicLeadsPanel({ scrapeId, targetArea, onClose }: { scrapeId: number; targetArea: string; onClose: () => void }) {
  const [detailLead, setDetailLead] = useState<ClassicLead | null>(null);
  const [, setLocation] = useLocation();

  const { data: leads = [], isLoading } = useQuery<ClassicLead[]>({
    queryKey: ["/api/classic/scrapes", scrapeId, "leads"],
    enabled: !!scrapeId,
  });

  const sendToValuation = (lead: ClassicLead) => {
    const params = new URLSearchParams();
    if (lead.year) params.set("year", String(lead.year));
    if (lead.make) params.set("make", lead.make);
    if (lead.model) params.set("model", lead.model);
    if (lead.price) params.set("askingPrice", String(lead.price));
    if (lead.title) params.set("title", lead.title);
    if (lead.listingUrl) params.set("listingUrl", lead.listingUrl);
    if (lead.mileage) params.set("mileage", String(lead.mileage));
    setLocation(`/classic-valuator?${params.toString()}`);
  };

  if (detailLead) {
    return (
      <Card className="h-full flex flex-col" data-testid="classic-lead-detail">
        <div className="px-4 py-3 border-b flex items-center justify-between">
          <Button size="sm" variant="ghost" onClick={() => setDetailLead(null)} data-testid="button-back-to-list">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          <Button size="icon" variant="ghost" onClick={onClose} data-testid="button-close-detail"><X className="w-4 h-4" /></Button>
        </div>
        <ScrollArea className="flex-1 p-4">
          <div className="space-y-4">
            {detailLead.imageUrl && (
              <img src={detailLead.imageUrl} alt={detailLead.title} className="w-full h-48 object-cover rounded-lg" />
            )}
            <h3 className="text-lg font-semibold" data-testid="text-detail-title">{detailLead.title}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-xs text-muted-foreground">Price</span><p className="font-semibold">{formatPrice(detailLead.price)}</p></div>
              <div><span className="text-xs text-muted-foreground">Year</span><p className="font-medium">{detailLead.year || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Make</span><p className="font-medium">{detailLead.make || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Model</span><p className="font-medium">{detailLead.model || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Era</span><p className="font-medium">{detailLead.era || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Body Style</span><p className="font-medium">{detailLead.bodyStyle || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Restoration</span><p className="font-medium">{detailLead.restorationStatus || "N/A"}</p></div>
              <div><span className="text-xs text-muted-foreground">Source</span><p className="font-medium">{detailLead.source || "N/A"}</p></div>
            </div>

            {(detailLead.auctionEstimateLow || detailLead.auctionEstimateHigh) && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  <span className="text-sm font-medium">Market Valuation</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Auction Estimate</span>
                  <span className="font-semibold text-sm">
                    {formatPrice(detailLead.auctionEstimateLow)} - {formatPrice(detailLead.auctionEstimateHigh)}
                  </span>
                </div>
                {detailLead.valuationConfidence != null && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Confidence</span>
                    <span className="text-sm font-medium">{detailLead.valuationConfidence}%</span>
                  </div>
                )}
                {detailLead.dealScore != null && (
                  <div>
                    <span className="text-xs text-muted-foreground">Deal Score</span>
                    <DealScoreBar score={detailLead.dealScore} />
                  </div>
                )}
              </div>
            )}

            {detailLead.aiReasoning && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-1">
                <span className="text-xs font-medium text-muted-foreground">AI Analysis</span>
                <p className="text-sm">{detailLead.aiReasoning}</p>
              </div>
            )}

            {detailLead.listingUrl && (
              <a href={detailLead.listingUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" className="w-full" data-testid="button-view-listing">
                  <ExternalLink className="w-4 h-4" /> View Original Listing
                </Button>
              </a>
            )}

            {(detailLead.year || detailLead.make || detailLead.model) && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => sendToValuation(detailLead)}
                data-testid="button-send-to-valuation"
              >
                <Gavel className="w-4 h-4" /> Send to Valuation
              </Button>
            )}
          </div>
        </ScrollArea>
      </Card>
    );
  }

  return (
    <Card className="h-full flex flex-col" data-testid="classic-leads-panel">
      <div className="px-4 py-3 border-b flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium">Classic Cars — {targetArea}</h3>
          <p className="text-xs text-muted-foreground">{leads.length} listings found</p>
        </div>
        <Button size="icon" variant="ghost" onClick={onClose} data-testid="button-close-leads"><X className="w-4 h-4" /></Button>
      </div>
      {isLoading ? (
        <div className="p-4 space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}
        </div>
      ) : leads.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-muted-foreground">
          <p className="text-sm">No listings found for this search</p>
        </div>
      ) : (
        <ScrollArea className="flex-1">
          <div className="p-3 space-y-2">
            {leads.map((lead) => (
              <div
                key={lead.id}
                className="rounded-lg border hover-elevate cursor-pointer p-3 space-y-2"
                onClick={() => setDetailLead(lead)}
                data-testid={`classic-lead-card-${lead.id}`}
              >
                <div className="flex items-start gap-3">
                  {lead.imageUrl && (
                    <img src={lead.imageUrl} alt="" className="w-16 h-12 object-cover rounded shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {lead.isHot === 1 && <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      <span className="text-sm font-medium truncate">{lead.title}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-sm font-bold text-primary">{formatPrice(lead.price)}</span>
                      {lead.era && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{lead.era}</Badge>}
                      {lead.restorationStatus && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{lead.restorationStatus}</Badge>
                      )}
                      {lead.source && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {lead.source === "craigslist" ? "CL" : lead.source === "facebook" ? "FB" : lead.source === "hemmings" ? "Hemmings" : lead.source === "classiccars" ? "CC.com" : lead.source === "copart" ? "Copart" : lead.source === "bat" ? "BaT" : lead.source === "carsandbids" ? "C&B" : lead.source}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                {(lead.auctionEstimateLow || lead.auctionEstimateHigh) && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Auction Est.</span>
                    <span className="font-medium">{formatPrice(lead.auctionEstimateLow)} - {formatPrice(lead.auctionEstimateHigh)}</span>
                  </div>
                )}

                {lead.dealScore != null && <DealScoreBar score={lead.dealScore} />}

                {lead.aiReasoning && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{lead.aiReasoning}</p>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
      )}
    </Card>
  );
}

export default function ClassicHunter() {
  const [targetArea, setTargetArea] = useState("");
  const [searchRadius, setSearchRadius] = useState("50");
  const [sources, setSources] = useState<{ craigslist: boolean; facebook: boolean; hemmings: boolean; classiccars: boolean; copart: boolean; bat: boolean; carsandbids: boolean }>({ craigslist: true, facebook: false, hemmings: false, classiccars: false, copart: false, bat: false, carsandbids: false });
  const [searchKeywords, setSearchKeywords] = useState("");
  const [era, setEra] = useState("all");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [selectedScrapeId, setSelectedScrapeId] = useState<number | null>(null);
  const [selectedScrapeArea, setSelectedScrapeArea] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const activeScrapeIdRef = useRef<number | null>(null);
  const { toast } = useToast();

  const { data: scrapes = [], isLoading: scrapesLoading } = useQuery<ClassicScrape[]>({
    queryKey: ["/api/classic/scrapes"],
  });

  const addLog = useCallback((message: string, type: LogEntry["type"] = "info") => {
    const now = new Date();
    const timestamp = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
    setLogs((prev) => [...prev, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, message, timestamp, type }]);
  }, []);

  useEffect(() => {
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let isMounted = true;

    function connect() {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "classic_scrape_update" && data.scrapeId === activeScrapeIdRef.current) {
            addLog(data.message, data.logType || "info");
            if (data.status === "completed" || data.status === "failed") {
              setIsHunting(false);
              const completedId = activeScrapeIdRef.current;
              activeScrapeIdRef.current = null;
              queryClient.invalidateQueries({ queryKey: ["/api/classic/scrapes"] });
              if (data.status === "completed" && completedId) {
                setSelectedScrapeId(completedId);
                setSelectedScrapeArea(targetArea);
              }
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (isMounted) reconnectTimeout = setTimeout(connect, 2000);
      };
    }

    connect();
    return () => { isMounted = false; clearTimeout(reconnectTimeout); wsRef.current?.close(); };
  }, [addLog, targetArea]);

  const launchMutation = useMutation({
    mutationFn: async () => {
      const selectedSources = [
        ...(sources.craigslist ? ["craigslist"] : []),
        ...(sources.facebook ? ["facebook"] : []),
        ...(sources.hemmings ? ["hemmings"] : []),
        ...(sources.classiccars ? ["classiccars"] : []),
        ...(sources.copart ? ["copart"] : []),
        ...(sources.bat ? ["bat"] : []),
        ...(sources.carsandbids ? ["carsandbids"] : []),
      ];
      const res = await apiRequest("POST", "/api/classic/scrapes/launch", {
        targetArea,
        searchRadius: parseInt(searchRadius),
        sources: selectedSources,
        searchKeywords,
        era,
      });
      return res.json();
    },
    onSuccess: (data: { scrapeId: number }) => {
      activeScrapeIdRef.current = data.scrapeId;
      queryClient.invalidateQueries({ queryKey: ["/api/classic/scrapes"] });
    },
    onError: (error: Error) => {
      setIsHunting(false);
      toast({ title: "Launch Failed", description: error.message, variant: "destructive" });
      addLog(`Error: ${error.message}`, "warning");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (scrapeId: number) => { await apiRequest("DELETE", `/api/classic/scrapes/${scrapeId}`); },
    onSuccess: (_data, scrapeId) => {
      if (selectedScrapeId === scrapeId) setSelectedScrapeId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/classic/scrapes"] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async (scrapeId: number) => {
      const res = await apiRequest("POST", `/api/classic/scrapes/${scrapeId}/stop`);
      return res.json();
    },
    onSuccess: () => {
      setIsHunting(false);
      activeScrapeIdRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["/api/classic/scrapes"] });
      toast({ title: "Search stopped", description: "Any results found so far are now available to view." });
    },
  });

  const handleLaunch = () => {
    const anySourceSelected = sources.craigslist || sources.facebook || sources.hemmings || sources.classiccars || sources.copart || sources.bat || sources.carsandbids;
    if (!anySourceSelected) {
      toast({ title: "Source Required", description: "Select at least one source to search.", variant: "destructive" });
      return;
    }
    if (!targetArea.trim()) {
      toast({ title: "Target Area Required", description: "Enter a city or area to search.", variant: "destructive" });
      return;
    }
    setLogs([]);
    setSelectedScrapeId(null);
    setIsHunting(true);
    const sourceNames = [sources.craigslist && "Craigslist", sources.facebook && "Facebook", sources.hemmings && "Hemmings", sources.classiccars && "ClassicCars.com", sources.copart && "Copart", sources.bat && "Bring a Trailer", sources.carsandbids && "Cars & Bids"].filter(Boolean).join(" + ");
    addLog(`Initializing classic car search for ${targetArea}...`, "searching");
    addLog(`Sources: ${sourceNames} | Radius: ${searchRadius} mi | Era: ${era === "all" ? "All Eras" : era}`, "info");
    if (searchKeywords) addLog(`Keywords: ${searchKeywords}`, "info");
    launchMutation.mutate();
  };

  const handleScrapeClick = (scrape: ClassicScrape) => {
    if (scrape.status === "completed") {
      setSelectedScrapeId(scrape.id);
      setSelectedScrapeArea(scrape.targetArea);
    }
  };

  const showLeadsPanel = selectedScrapeId !== null;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-start justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="space-y-1">
            <h1 data-testid="text-classic-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Star className="w-6 h-6 text-amber-400" />
              Classic Car Hunter
            </h1>
            <p className="text-sm text-muted-foreground">
              Find classic cars, hot rods, muscle cars &amp; collector vehicles with AI-powered valuation
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/classic-valuator">
              <Button size="sm" variant="ghost" data-testid="button-valuator">
                <Gavel className="w-4 h-4 mr-1" /> Valuator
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

        <div className={`grid grid-cols-1 gap-6 ${showLeadsPanel ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          <div className="lg:col-span-1 space-y-6">
            <Card className="overflow-visible">
              <div className="p-4 sm:p-6 space-y-4">
                <div className="py-4">
                  <RadarAnimation active={isHunting} cityName={targetArea || undefined} />
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Target Area</label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input data-testid="input-classic-area" placeholder="e.g. Nashville, TN" value={targetArea} onChange={(e) => setTargetArea(e.target.value)} className="pl-9" disabled={isHunting} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Search Radius</label>
                    <div className="relative">
                      <Radius className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10 pointer-events-none" />
                      <Select value={searchRadius} onValueChange={setSearchRadius} disabled={isHunting}>
                        <SelectTrigger data-testid="select-classic-radius" className="pl-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="25">25 miles</SelectItem>
                          <SelectItem value="50">50 miles</SelectItem>
                          <SelectItem value="100">100 miles</SelectItem>
                          <SelectItem value="200">200 miles</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Era</label>
                    <Select value={era} onValueChange={setEra} disabled={isHunting}>
                      <SelectTrigger data-testid="select-classic-era"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Eras</SelectItem>
                        <SelectItem value="pre-war">Pre-War (before 1940)</SelectItem>
                        <SelectItem value="1940s">1940s</SelectItem>
                        <SelectItem value="1950s">1950s</SelectItem>
                        <SelectItem value="1960s">1960s — Muscle Era</SelectItem>
                        <SelectItem value="1970s">1970s</SelectItem>
                        <SelectItem value="1980s">1980s</SelectItem>
                        <SelectItem value="1990s">1990s — JDM / Modern Classic</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Search Keywords</label>
                    <Input
                      data-testid="input-classic-keywords"
                      placeholder="e.g. mustang, camaro, barn find"
                      value={searchKeywords}
                      onChange={(e) => setSearchKeywords(e.target.value)}
                      disabled={isHunting}
                    />
                    <p className="text-[10px] text-muted-foreground">Comma-separated. Leave empty for broad classic search.</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Marketplaces</label>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-craigslist">
                      <Checkbox checked={sources.craigslist} onCheckedChange={(checked) => setSources(s => ({ ...s, craigslist: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Craigslist</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-facebook">
                      <Checkbox checked={sources.facebook} onCheckedChange={(checked) => setSources(s => ({ ...s, facebook: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Facebook Marketplace</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-hemmings">
                      <Checkbox checked={sources.hemmings} onCheckedChange={(checked) => setSources(s => ({ ...s, hemmings: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Hemmings</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-classiccars">
                      <Checkbox checked={sources.classiccars} onCheckedChange={(checked) => setSources(s => ({ ...s, classiccars: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">ClassicCars.com</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Auctions</label>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-bat">
                      <Checkbox checked={sources.bat} onCheckedChange={(checked) => setSources(s => ({ ...s, bat: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Bring a Trailer</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-carsandbids">
                      <Checkbox checked={sources.carsandbids} onCheckedChange={(checked) => setSources(s => ({ ...s, carsandbids: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Cars & Bids</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-copart">
                      <Checkbox checked={sources.copart} onCheckedChange={(checked) => setSources(s => ({ ...s, copart: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">Copart</span>
                    </label>
                  </div>
                </div>

                <Button data-testid="button-classic-launch" onClick={handleLaunch} disabled={isHunting} className={`w-full ${isHunting ? "animate-pulse-glow" : ""}`}>
                  {isHunting ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /><span>Searching classics...</span></>
                  ) : (
                    <><Star className="w-4 h-4" /><span>Hunt Classics</span></>
                  )}
                </Button>
              </div>
            </Card>

            <Card>
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <h2 className="text-sm font-medium">Previous Searches</h2>
                {scrapes.length > 0 && <span className="text-xs text-muted-foreground">{scrapes.length} searches</span>}
              </div>
              <div className="max-h-[400px] overflow-y-auto">
                {scrapesLoading ? (
                  <div className="space-y-3 p-4">{[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}</div>
                ) : scrapes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <BarChart3 className="w-10 h-10 mb-3 opacity-40" />
                    <p className="text-sm">No searches yet</p>
                    <p className="text-xs mt-1">Hunt for classics to see results here</p>
                  </div>
                ) : (
                  <div className="space-y-2 p-3" data-testid="classic-history-list">
                    {scrapes.map((scrape) => {
                      const isClickable = scrape.status === "completed";
                      const isSelected = selectedScrapeId === scrape.id;
                      return (
                        <div
                          key={scrape.id}
                          className={`group/row relative rounded-lg border transition-all duration-200 ${
                            isSelected ? "border-primary bg-primary/10 ring-1 ring-primary/30 shadow-sm"
                              : isClickable ? "border-border hover-elevate cursor-pointer"
                              : "border-border opacity-70"
                          }`}
                          onClick={() => isClickable && handleScrapeClick(scrape)}
                          data-testid={`classic-scrape-row-${scrape.id}`}
                        >
                          <div className="px-3 py-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span className="text-sm font-semibold truncate">{scrape.targetArea}</span>
                                </div>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <span className="text-xs text-muted-foreground">{scrape.searchRadius} mi</span>
                                  {scrape.era && scrape.era !== "all" && (
                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">{scrape.era}</Badge>
                                  )}
                                  {scrape.searchKeywords && (
                                    <span className="text-[11px] text-muted-foreground italic truncate max-w-[180px]">{scrape.searchKeywords}</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {scrape.status !== "running" && (
                                  <Button size="icon" variant="ghost" data-testid={`button-delete-classic-${scrape.id}`}
                                    onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(scrape.id); }}
                                    className="opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 transition-opacity"
                                  ><X className="w-3.5 h-3.5" /></Button>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                              <div className="flex items-center gap-3">
                                <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="w-3 h-3" />{formatDate(scrape.createdAt)}</span>
                                <span className="text-xs font-medium">{scrape.totalListings} listings</span>
                                {scrape.hotLeadsFound > 0 && (
                                  <span className="flex items-center gap-1 text-amber-400"><Flame className="w-3 h-3" /><span className="text-xs font-bold">{scrape.hotLeadsFound}</span></span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <StatusBadge status={scrape.status} />
                                {scrape.status === "running" && (
                                  <Button size="sm" variant="destructive" data-testid={`button-stop-classic-${scrape.id}`}
                                    onClick={(e) => { e.stopPropagation(); stopMutation.mutate(scrape.id); }}
                                  ><Square className="w-3.5 h-3.5" /> Stop</Button>
                                )}
                                {isClickable && (
                                  <Button size="sm" variant={isSelected ? "default" : "outline"} data-testid={`button-view-classic-${scrape.id}`}
                                    onClick={(e) => { e.stopPropagation(); handleScrapeClick(scrape); }}
                                  ><Eye className="w-3.5 h-3.5" /> {isSelected ? "Viewing" : "View"}</Button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </div>

          <div className={showLeadsPanel ? "lg:col-span-1 space-y-6" : "lg:col-span-2 space-y-6"}>
            <Card className="h-[300px] sm:h-[400px] flex flex-col">
              <StatusLog logs={logs} isActive={isHunting} />
            </Card>
          </div>

          {showLeadsPanel && (
            <div className="lg:col-span-2">
              <div className="h-[500px] sm:h-[700px]">
                <ClassicLeadsPanel scrapeId={selectedScrapeId} targetArea={selectedScrapeArea} onClose={() => setSelectedScrapeId(null)} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

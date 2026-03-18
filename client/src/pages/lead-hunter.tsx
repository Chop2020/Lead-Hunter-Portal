import { useState, useCallback, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { RadarAnimation } from "@/components/radar-animation";
import { StatusLog, type LogEntry } from "@/components/status-log";
import { ScrapeHistoryTable } from "@/components/scrape-history-table";
import { LeadsPanel } from "@/components/leads-panel";
import { AiActivityFeed } from "@/components/ai-activity-feed";
import { AuditFeed } from "@/components/audit-feed";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Crosshair, Loader2, MapPin, Radius, Settings, Car, Star, LayoutGrid, Bookmark, Trash2, Play, ScanLine, LayoutDashboard, Tag, AlertTriangle } from "lucide-react";
import { Link } from "wouter";
import type { Scrape, SavedSearch } from "@shared/schema";

export default function LeadHunter() {
  const [targetArea, setTargetArea] = useState("");
  const [searchRadius, setSearchRadius] = useState("25");
  const [sources, setSources] = useState<{ craigslist: boolean; facebook: boolean; reddit: boolean; offerup: boolean; hibid: boolean; carsandbids: boolean }>({ craigslist: true, facebook: false, reddit: false, offerup: false, hibid: false, carsandbids: false });
  const [hibidKeywords, setHibidKeywords] = useState("Lexus, Toyota, Clean Title, No Reserve");
  const [offerupMinPrice, setOfferupMinPrice] = useState("500");
  const [offerupMaxPrice, setOfferupMaxPrice] = useState("15000");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [selectedScrapeId, setSelectedScrapeId] = useState<number | null>(null);
  const [selectedScrapeArea, setSelectedScrapeArea] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const activeScrapeIdRef = useRef<number | null>(null);
  const { toast } = useToast();

  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState("");

  const { data: scrapes = [], isLoading: scrapesLoading } = useQuery<Scrape[]>({
    queryKey: ["/api/scrapes"],
  });

  const { data: savedSearches = [] } = useQuery<SavedSearch[]>({
    queryKey: ["/api/saved-searches"],
  });

  const regularSavedSearches = savedSearches.filter(s => s.searchType === "regular");

  const saveSearchMutation = useMutation({
    mutationFn: async (name: string) => {
      const selectedSources = [
        ...(sources.craigslist ? ["craigslist"] : []),
        ...(sources.facebook ? ["facebook"] : []),
        ...(sources.reddit ? ["reddit"] : []),
        ...(sources.offerup ? ["offerup"] : []),
        ...(sources.hibid ? ["hibid"] : []),
        ...(sources.carsandbids ? ["carsandbids"] : []),
      ].join(",");
      await apiRequest("POST", "/api/saved-searches", {
        name,
        searchType: "regular",
        targetArea,
        searchRadius: parseInt(searchRadius),
        sources: selectedSources,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-searches"] });
      setSaveSearchOpen(false);
      setSaveSearchName("");
      toast({ title: "Search Saved", description: "Your search profile has been saved." });
    },
  });

  const deleteSearchMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/saved-searches/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-searches"] });
    },
  });

  const loadSavedSearch = (search: SavedSearch) => {
    setTargetArea(search.targetArea);
    setSearchRadius(search.searchRadius.toString());
    const srcs = search.sources.split(",");
    setSources({
      craigslist: srcs.includes("craigslist"),
      facebook: srcs.includes("facebook"),
      reddit: srcs.includes("reddit"),
      offerup: srcs.includes("offerup"),
      hibid: srcs.includes("hibid"),
      carsandbids: srcs.includes("carsandbids"),
    });
    toast({ title: "Search Loaded", description: `Loaded "${search.name}"` });
  };

  const addLog = useCallback((message: string, type: LogEntry["type"] = "info") => {
    const now = new Date();
    const timestamp = now.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
    setLogs((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        message,
        timestamp,
        type,
      },
    ]);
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
          if (data.type === "scrape_update" && data.scrapeId === activeScrapeIdRef.current) {
            addLog(data.message, data.logType || "info");

            if (data.status === "completed" || data.status === "failed") {
              setIsHunting(false);
              const completedScrapeId = activeScrapeIdRef.current;
              activeScrapeIdRef.current = null;
              queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });

              if (data.status === "completed" && completedScrapeId) {
                setSelectedScrapeId(completedScrapeId);
                setSelectedScrapeArea(targetArea);
              }
            }
          }
        } catch {
        }
      };

      ws.onclose = () => {
        if (isMounted) {
          reconnectTimeout = setTimeout(connect, 2000);
        }
      };
    }

    connect();

    return () => {
      isMounted = false;
      clearTimeout(reconnectTimeout);
      wsRef.current?.close();
    };
  }, [addLog, targetArea]);

  const launchMutation = useMutation({
    mutationFn: async () => {
      const selectedSources = [
        ...(sources.craigslist ? ["craigslist"] : []),
        ...(sources.facebook ? ["facebook"] : []),
        ...(sources.reddit ? ["reddit"] : []),
        ...(sources.offerup ? ["offerup"] : []),
        ...(sources.hibid ? ["hibid"] : []),
        ...(sources.carsandbids ? ["carsandbids"] : []),
      ];
      const res = await apiRequest("POST", "/api/scrapes/launch", {
        targetArea,
        searchRadius: parseInt(searchRadius),
        sources: selectedSources,
        hibidKeywords: sources.hibid ? hibidKeywords : "",
        offerupMinPrice: sources.offerup ? parseInt(offerupMinPrice) || 500 : 500,
        offerupMaxPrice: sources.offerup ? parseInt(offerupMaxPrice) || 15000 : 15000,
      });
      return res.json();
    },
    onSuccess: (data: { scrapeId: number }) => {
      activeScrapeIdRef.current = data.scrapeId;
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
    },
    onError: (error: Error) => {
      setIsHunting(false);
      toast({
        title: "Launch Failed",
        description: error.message,
        variant: "destructive",
      });
      addLog(`Error: ${error.message}`, "warning");
    },
  });

  const handleLaunch = () => {
    if (!sources.craigslist && !sources.facebook && !sources.reddit && !sources.offerup && !sources.hibid && !sources.carsandbids) {
      toast({
        title: "Source Required",
        description: "Select at least one marketplace source to search.",
        variant: "destructive",
      });
      return;
    }
    if (!targetArea.trim()) {
      toast({
        title: "Target Area Required",
        description: "Enter a city or area to search.",
        variant: "destructive",
      });
      return;
    }
    setLogs([]);
    setSelectedScrapeId(null);
    setIsHunting(true);
    const sourceNames = [sources.craigslist && "Craigslist", sources.facebook && "Facebook Marketplace", sources.reddit && "Reddit", sources.offerup && "OfferUp", sources.hibid && "HiBid", sources.carsandbids && "Cars & Bids"].filter(Boolean).join(" + ");
    addLog(`Initializing scraper for ${targetArea}...`, "searching");
    addLog(`Sources: ${sourceNames} | Radius: ${searchRadius} miles`, "info");
    launchMutation.mutate();
  };

  const deleteMutation = useMutation({
    mutationFn: async (scrapeId: number) => {
      await apiRequest("DELETE", `/api/scrapes/${scrapeId}`);
    },
    onSuccess: (_data, scrapeId) => {
      if (selectedScrapeId === scrapeId) {
        setSelectedScrapeId(null);
      }
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
    },
  });

  const handleScrapeClick = (scrape: Scrape) => {
    if (scrape.status === "completed") {
      setSelectedScrapeId(scrape.id);
      setSelectedScrapeArea(scrape.targetArea);
    }
  };

  const stopMutation = useMutation({
    mutationFn: async (scrapeId: number) => {
      const res = await apiRequest("POST", `/api/scrapes/${scrapeId}/stop`);
      return res.json();
    },
    onSuccess: () => {
      setIsHunting(false);
      activeScrapeIdRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
      toast({ title: "Search stopped", description: "Any results found so far are now available to view." });
    },
  });

  const handleScrapeStop = (scrapeId: number) => {
    stopMutation.mutate(scrapeId);
  };

  const handleScrapeDelete = (scrapeId: number) => {
    deleteMutation.mutate(scrapeId);
  };

  const showLeadsPanel = selectedScrapeId !== null;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-start justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="space-y-1">
            <h1 data-testid="text-page-title" className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2">
              <Crosshair className="w-6 h-6 text-primary" />
              Lead Hunter
            </h1>
            <p className="text-sm text-muted-foreground">
              AI-powered motivated seller detection across your target market
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-6">
            <Card className="overflow-visible">
              <div className="p-4 sm:p-6 space-y-5">
                <div className="py-4">
                  <RadarAnimation active={isHunting} cityName={targetArea || undefined} />
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Target Area
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        data-testid="input-target-area"
                        placeholder="e.g. Lakeland, FL"
                        value={targetArea}
                        onChange={(e) => setTargetArea(e.target.value)}
                        className="pl-9"
                        disabled={isHunting}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Search Radius
                    </label>
                    <div className="relative">
                      <Radius className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground z-10 pointer-events-none" />
                      <Select
                        value={searchRadius}
                        onValueChange={setSearchRadius}
                        disabled={isHunting}
                      >
                        <SelectTrigger data-testid="select-search-radius" className="pl-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="10" data-testid="select-radius-10">10 miles</SelectItem>
                          <SelectItem value="25" data-testid="select-radius-25">25 miles</SelectItem>
                          <SelectItem value="50" data-testid="select-radius-50">50 miles</SelectItem>
                          <SelectItem value="100" data-testid="select-radius-100">100 miles</SelectItem>
                          <SelectItem value="250" data-testid="select-radius-250">250 miles</SelectItem>
                          <SelectItem value="500" data-testid="select-radius-500">500 miles</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Sources
                  </label>
                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-craigslist">
                      <Checkbox
                        checked={sources.craigslist}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, craigslist: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">Craigslist</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-facebook">
                      <Checkbox
                        checked={sources.facebook}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, facebook: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">Facebook Marketplace</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-reddit">
                      <Checkbox
                        checked={sources.reddit}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, reddit: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">Reddit</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-offerup">
                      <Checkbox
                        checked={sources.offerup}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, offerup: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">OfferUp</span>
                    </label>
                    {sources.offerup && (
                      <div className="ml-6 space-y-1.5 border-l border-orange-500/20 pl-3">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Price Range</p>
                        <div className="flex items-center gap-1.5">
                          <Input
                            data-testid="input-offerup-min-price"
                            type="number"
                            value={offerupMinPrice}
                            onChange={(e) => setOfferupMinPrice(e.target.value)}
                            disabled={isHunting}
                            placeholder="Min"
                            className="h-7 text-xs px-2 w-20"
                          />
                          <span className="text-xs text-muted-foreground">–</span>
                          <Input
                            data-testid="input-offerup-max-price"
                            type="number"
                            value={offerupMaxPrice}
                            onChange={(e) => setOfferupMaxPrice(e.target.value)}
                            disabled={isHunting}
                            placeholder="Max"
                            className="h-7 text-xs px-2 w-24"
                          />
                        </div>
                      </div>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-hibid">
                      <Checkbox
                        checked={sources.hibid}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, hibid: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">HiBid Auctions</span>
                    </label>
                    {sources.hibid && (
                      <div className="ml-6 space-y-1.5 border-l border-amber-500/20 pl-3">
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">Keywords</p>
                        <Input
                          data-testid="input-hibid-keywords"
                          value={hibidKeywords}
                          onChange={(e) => setHibidKeywords(e.target.value)}
                          disabled={isHunting}
                          placeholder="Lexus, Toyota, Clean Title..."
                          className="h-7 text-xs px-2"
                        />
                        <p className="text-[10px] text-muted-foreground">Comma-separated. Each runs a separate search.</p>
                      </div>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-source-carsandbids">
                      <Checkbox
                        checked={sources.carsandbids}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, carsandbids: !!checked }))}
                        disabled={isHunting}
                      />
                      <span className="text-sm">Cars & Bids</span>
                    </label>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    data-testid="button-launch-scraper"
                    onClick={handleLaunch}
                    disabled={isHunting}
                    className={`flex-1 ${isHunting ? "animate-pulse-glow" : ""}`}
                  >
                    {isHunting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Hunting...</span>
                      </>
                    ) : (
                      <>
                        <Crosshair className="w-4 h-4" />
                        <span>Launch</span>
                      </>
                    )}
                  </Button>
                  <Button
                    data-testid="button-save-search"
                    variant="outline"
                    size="icon"
                    onClick={() => {
                      if (!targetArea.trim()) {
                        toast({ title: "No Area", description: "Enter a target area first.", variant: "destructive" });
                        return;
                      }
                      setSaveSearchOpen(true);
                    }}
                    disabled={isHunting}
                    title="Save this search"
                  >
                    <Bookmark className="w-4 h-4" />
                  </Button>
                </div>

                {regularSavedSearches.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Saved Searches
                    </label>
                    <div className="space-y-1 max-h-[140px] overflow-y-auto">
                      {regularSavedSearches.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-1 p-1.5 rounded-md border bg-muted/30 text-xs" data-testid={`saved-search-${s.id}`}>
                          <div className="flex-1 min-w-0 truncate">
                            <span className="font-medium">{s.name}</span>
                            <span className="text-muted-foreground ml-1">({s.targetArea})</span>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => loadSavedSearch(s)} data-testid={`button-load-search-${s.id}`} title="Load search">
                              <Play className="w-3 h-3" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={() => deleteSearchMutation.mutate(s.id)} data-testid={`button-delete-search-${s.id}`} title="Delete">
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>

            <Dialog open={saveSearchOpen} onOpenChange={setSaveSearchOpen}>
              <DialogContent className="sm:max-w-[400px]">
                <DialogHeader>
                  <DialogTitle>Save Search Profile</DialogTitle>
                </DialogHeader>
                <div className="space-y-3 pt-2">
                  <Input
                    data-testid="input-save-search-name"
                    placeholder="e.g. Tampa FL Cars"
                    value={saveSearchName}
                    onChange={(e) => setSaveSearchName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && saveSearchName.trim()) {
                        saveSearchMutation.mutate(saveSearchName.trim());
                      }
                    }}
                  />
                  <div className="text-xs text-muted-foreground">
                    Saves: {targetArea || "—"}, {searchRadius}mi, {[sources.craigslist && "CL", sources.facebook && "FB", sources.reddit && "Reddit", sources.offerup && "OfferUp", sources.hibid && "HiBid", sources.carsandbids && "C&B"].filter(Boolean).join(", ") || "No sources"}
                  </div>
                  <Button
                    data-testid="button-confirm-save-search"
                    className="w-full"
                    disabled={!saveSearchName.trim() || saveSearchMutation.isPending}
                    onClick={() => saveSearchMutation.mutate(saveSearchName.trim())}
                  >
                    {saveSearchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bookmark className="w-4 h-4" />}
                    Save
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Card>
              <div className="px-4 py-3 border-b flex items-center justify-between">
                <h2 className="text-sm font-medium">Previous Searches</h2>
                {scrapes.length > 0 && (
                  <span className="text-xs text-muted-foreground">{scrapes.length} searches</span>
                )}
              </div>
              <div className="max-h-[400px] overflow-y-auto">
                <ScrapeHistoryTable
                  scrapes={scrapes}
                  isLoading={scrapesLoading}
                  onScrapeClick={handleScrapeClick}
                  onScrapeDelete={handleScrapeDelete}
                  onScrapeStop={handleScrapeStop}
                  selectedScrapeId={selectedScrapeId}
                />
              </div>
            </Card>
          </div>

          <div className="space-y-6">
            {showLeadsPanel ? (
              <div className="h-[500px] sm:h-[700px]">
                <LeadsPanel
                  scrapeId={selectedScrapeId}
                  targetArea={selectedScrapeArea}
                  onClose={() => setSelectedScrapeId(null)}
                />
              </div>
            ) : (
              <>
                <Card className="h-[250px] sm:h-[300px] flex flex-col">
                  <StatusLog logs={logs} isActive={isHunting} />
                </Card>
                <div className="h-[230px] sm:h-[280px]">
                  <AuditFeed />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

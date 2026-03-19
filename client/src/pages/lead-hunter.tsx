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
import { LeadsPanel } from "@/components/leads-panel";
import { AuditFeed } from "@/components/audit-feed";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Crosshair, Loader2, MapPin, Radius, Bookmark, Play, Trash2,
  ChevronDown, ChevronUp, X, Square
} from "lucide-react";
import type { Scrape, SavedSearch } from "@shared/schema";

export default function LeadHunter() {
  const [targetArea, setTargetArea] = useState("");
  const [searchRadius, setSearchRadius] = useState("25");
  const [sources, setSources] = useState<{
    craigslist: boolean; facebook: boolean; reddit: boolean;
    offerup: boolean; hibid: boolean; carsandbids: boolean;
  }>({ craigslist: true, facebook: false, reddit: false, offerup: false, hibid: false, carsandbids: false });
  const [hibidKeywords, setHibidKeywords] = useState("Lexus, Toyota, Clean Title, No Reserve");
  const [offerupMinPrice, setOfferupMinPrice] = useState("500");
  const [offerupMaxPrice, setOfferupMaxPrice] = useState("15000");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [selectedScrapeId, setSelectedScrapeId] = useState<number | null>(null);
  const [selectedScrapeArea, setSelectedScrapeArea] = useState("");
  const [showLog, setShowLog] = useState(false);
  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const activeScrapeIdRef = useRef<number | null>(null);
  const { toast } = useToast();

  const { data: scrapes = [], isLoading: scrapesLoading } = useQuery<Scrape[]>({
    queryKey: ["/api/scrapes"],
  });

  const { data: savedSearches = [] } = useQuery<SavedSearch[]>({
    queryKey: ["/api/saved-searches"],
  });

  const regularSavedSearches = savedSearches.filter(s => s.searchType === "regular");

  // Auto-select the latest completed scrape on load
  useEffect(() => {
    if (selectedScrapeId === null && scrapes.length > 0) {
      const latest = scrapes.find(s => s.status === "completed");
      if (latest) {
        setSelectedScrapeId(latest.id);
        setSelectedScrapeArea(latest.targetArea);
      }
    }
  }, [scrapes, selectedScrapeId]);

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
        name, searchType: "regular", targetArea,
        searchRadius: parseInt(searchRadius), sources: selectedSources,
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
    toast({ title: "Loaded", description: `"${search.name}" is ready` });
  };

  const addLog = useCallback((message: string, type: LogEntry["type"] = "info") => {
    const now = new Date();
    const timestamp = now.toLocaleTimeString("en-US", {
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    });
    setLogs((prev) => [...prev, {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      message, timestamp, type,
    }]);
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
                setShowLog(false);
              }
            }
          }
        } catch { }
      };

      ws.onclose = () => {
        if (isMounted) reconnectTimeout = setTimeout(connect, 2000);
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
      setShowLog(true);
    },
    onError: (error: Error) => {
      setIsHunting(false);
      toast({ title: "Launch Failed", description: error.message, variant: "destructive" });
      addLog(`Error: ${error.message}`, "warning");
    },
  });

  const handleLaunch = () => {
    const anySrc = sources.craigslist || sources.facebook || sources.reddit
      || sources.offerup || sources.hibid || sources.carsandbids;
    if (!anySrc) {
      toast({ title: "Source Required", description: "Select at least one marketplace source.", variant: "destructive" });
      return;
    }
    if (!targetArea.trim()) {
      toast({ title: "Target Area Required", description: "Enter a city or area to search.", variant: "destructive" });
      return;
    }
    setLogs([]);
    setIsHunting(true);
    const sourceNames = [
      sources.craigslist && "Craigslist", sources.facebook && "Facebook",
      sources.reddit && "Reddit", sources.offerup && "OfferUp",
      sources.hibid && "HiBid", sources.carsandbids && "Cars & Bids",
    ].filter(Boolean).join(" + ");
    addLog(`Initializing scraper for ${targetArea}...`, "searching");
    addLog(`Sources: ${sourceNames} | Radius: ${searchRadius} miles`, "info");
    launchMutation.mutate();
  };

  const deleteMutation = useMutation({
    mutationFn: async (scrapeId: number) => {
      await apiRequest("DELETE", `/api/scrapes/${scrapeId}`);
    },
    onSuccess: (_data, scrapeId) => {
      if (selectedScrapeId === scrapeId) setSelectedScrapeId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async (scrapeId: number) => {
      const res = await apiRequest("POST", `/api/scrapes/${scrapeId}/stop`);
      return res.json();
    },
    onSuccess: () => {
      setIsHunting(false);
      activeScrapeIdRef.current = null;
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
      toast({ title: "Search stopped", description: "Results so far are now available." });
    },
  });

  const handleScrapeClick = (scrape: Scrape) => {
    if (scrape.status === "completed") {
      setSelectedScrapeId(scrape.id);
      setSelectedScrapeArea(scrape.targetArea);
    }
  };

  const activeSourceCount = [
    sources.craigslist, sources.facebook, sources.reddit,
    sources.offerup, sources.hibid, sources.carsandbids,
  ].filter(Boolean).length;

  const SOURCE_OPTIONS = [
    { key: "craigslist" as const, label: "Craigslist", short: "CL" },
    { key: "facebook" as const, label: "Facebook", short: "FB" },
    { key: "reddit" as const, label: "Reddit", short: "RD" },
    { key: "offerup" as const, label: "OfferUp", short: "OU" },
    { key: "hibid" as const, label: "HiBid", short: "HB" },
    { key: "carsandbids" as const, label: "Cars & Bids", short: "C&B" },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top bar */}
      <div className="border-b px-4 py-3 flex items-center justify-between gap-3 bg-card/60 backdrop-blur shrink-0">
        <div className="flex items-center gap-2.5">
          <Crosshair className="w-5 h-5 text-primary shrink-0" />
          <h1 data-testid="text-page-title" className="text-base font-semibold tracking-tight">Lead Hunter</h1>
          {isHunting && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 animate-pulse bg-primary/10 text-primary border-primary/30">
              HUNTING
            </Badge>
          )}
          {selectedScrapeArea && !isHunting && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground">
              {selectedScrapeArea}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Log toggle — only show when there are logs */}
          {logs.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5"
              onClick={() => setShowLog(v => !v)}
              data-testid="button-toggle-log"
            >
              {showLog ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              Live Log
            </Button>
          )}
        </div>
      </div>

      {/* Live log banner — slides in when hunting */}
      {showLog && logs.length > 0 && (
        <div className="border-b bg-card/40 h-[140px] shrink-0 relative">
          <Button
            variant="ghost" size="icon"
            className="absolute top-1 right-1 h-6 w-6 z-10"
            onClick={() => setShowLog(false)}
          >
            <X className="w-3 h-3" />
          </Button>
          <StatusLog logs={logs} isActive={isHunting} />
        </div>
      )}

      {/* Main workspace */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left sidebar — controls */}
        <aside className="w-[260px] shrink-0 border-r flex flex-col overflow-y-auto bg-card/30">
          <div className="p-4 space-y-4 flex-1">
            {/* Radar */}
            <div className="py-1">
              <RadarAnimation active={isHunting} cityName={targetArea || undefined} />
            </div>

            {/* Target Area */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Target Area
              </label>
              <div className="relative">
                <MapPin className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  data-testid="input-target-area"
                  placeholder="e.g. Lakeland, FL"
                  value={targetArea}
                  onChange={(e) => setTargetArea(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleLaunch(); }}
                  className="pl-8 h-8 text-sm"
                  disabled={isHunting}
                />
              </div>
            </div>

            {/* Search Radius */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Radius
              </label>
              <div className="relative">
                <Radius className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground z-10 pointer-events-none" />
                <Select value={searchRadius} onValueChange={setSearchRadius} disabled={isHunting}>
                  <SelectTrigger data-testid="select-search-radius" className="pl-8 h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10 miles</SelectItem>
                    <SelectItem value="25">25 miles</SelectItem>
                    <SelectItem value="50">50 miles</SelectItem>
                    <SelectItem value="100">100 miles</SelectItem>
                    <SelectItem value="250">250 miles</SelectItem>
                    <SelectItem value="500">500 miles</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Sources */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                Sources
                {activeSourceCount > 0 && (
                  <span className="font-normal text-primary">{activeSourceCount} active</span>
                )}
              </label>
              <div className="space-y-1.5">
                {SOURCE_OPTIONS.map(({ key, label }) => (
                  <div key={key}>
                    <label
                      className="flex items-center gap-2 cursor-pointer py-0.5"
                      data-testid={`checkbox-source-${key}`}
                    >
                      <Checkbox
                        checked={sources[key]}
                        onCheckedChange={(checked) => setSources(s => ({ ...s, [key]: !!checked }))}
                        disabled={isHunting}
                        className="h-3.5 w-3.5"
                      />
                      <span className="text-sm">{label}</span>
                    </label>

                    {key === "offerup" && sources.offerup && (
                      <div className="ml-5 mt-1.5 space-y-1 border-l-2 border-orange-500/20 pl-2.5">
                        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">Price Range</p>
                        <div className="flex items-center gap-1">
                          <Input
                            data-testid="input-offerup-min-price"
                            type="number"
                            value={offerupMinPrice}
                            onChange={(e) => setOfferupMinPrice(e.target.value)}
                            disabled={isHunting}
                            placeholder="Min"
                            className="h-6 text-xs px-1.5 w-[72px]"
                          />
                          <span className="text-xs text-muted-foreground">–</span>
                          <Input
                            data-testid="input-offerup-max-price"
                            type="number"
                            value={offerupMaxPrice}
                            onChange={(e) => setOfferupMaxPrice(e.target.value)}
                            disabled={isHunting}
                            placeholder="Max"
                            className="h-6 text-xs px-1.5 w-[80px]"
                          />
                        </div>
                      </div>
                    )}

                    {key === "hibid" && sources.hibid && (
                      <div className="ml-5 mt-1.5 space-y-1 border-l-2 border-amber-500/20 pl-2.5">
                        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">Keywords</p>
                        <Input
                          data-testid="input-hibid-keywords"
                          value={hibidKeywords}
                          onChange={(e) => setHibidKeywords(e.target.value)}
                          disabled={isHunting}
                          placeholder="Lexus, Toyota..."
                          className="h-6 text-xs px-1.5"
                        />
                        <p className="text-[10px] text-muted-foreground">Comma-separated</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Launch + Save */}
            <div className="flex gap-1.5 pt-1">
              <Button
                data-testid="button-launch-scraper"
                onClick={handleLaunch}
                disabled={isHunting}
                size="sm"
                className={`flex-1 h-8 ${isHunting ? "animate-pulse-glow" : ""}`}
              >
                {isHunting ? (
                  <><Loader2 className="w-3.5 h-3.5 animate-spin" /><span>Hunting…</span></>
                ) : (
                  <><Crosshair className="w-3.5 h-3.5" /><span>Launch Hunt</span></>
                )}
              </Button>
              {isHunting && activeScrapeIdRef.current && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => stopMutation.mutate(activeScrapeIdRef.current!)}
                  data-testid="button-stop-scraper"
                  title="Stop hunt"
                >
                  <Square className="w-3 h-3 fill-current" />
                </Button>
              )}
              {!isHunting && (
                <Button
                  data-testid="button-save-search"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => {
                    if (!targetArea.trim()) {
                      toast({ title: "No Area", description: "Enter a target area first.", variant: "destructive" });
                      return;
                    }
                    setSaveSearchOpen(true);
                  }}
                  title="Save this search"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>

            {/* Hunts — persistent sidebar list */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Hunts
              </label>
              {scrapes.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hunts yet — launch one above</p>
              ) : (
                <div className="space-y-1 max-h-[280px] overflow-y-auto pr-0.5">
                  {[...scrapes]
                    .sort((a, b) => {
                      if (a.status === "running" && b.status !== "running") return -1;
                      if (b.status === "running" && a.status !== "running") return 1;
                      return 0;
                    })
                    .map((scrape) => (
                      <div
                        key={scrape.id}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded border cursor-pointer group hover:bg-muted/40 transition-colors ${
                          selectedScrapeId === scrape.id
                            ? "border-primary/50 bg-primary/5"
                            : "border-transparent"
                        }`}
                        onClick={() => handleScrapeClick(scrape)}
                        data-testid={`hunt-row-${scrape.id}`}
                      >
                        <span className="shrink-0">
                          {scrape.status === "running" ? (
                            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse block" />
                          ) : scrape.status === "completed" ? (
                            <span className="w-2 h-2 rounded-full bg-green-500 block" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-red-500 block" />
                          )}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium truncate">{scrape.targetArea}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {(scrape as any).createdAt
                              ? new Date((scrape as any).createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) +
                                " · " +
                                new Date((scrape as any).createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase()
                              : "—"}
                          </p>
                        </div>
                        {scrape.status === "completed" && (scrape as any).leadsFound != null && (
                          <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 shrink-0">
                            {(scrape as any).leadsFound}
                          </Badge>
                        )}
                        {scrape.status === "running" ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-5 w-5 shrink-0 opacity-0 group-hover:opacity-100"
                            onClick={(e) => { e.stopPropagation(); stopMutation.mutate(scrape.id); }}
                            title="Stop hunt"
                          >
                            <Square className="w-3 h-3 fill-current" />
                          </Button>
                        ) : (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-5 w-5 shrink-0 opacity-0 group-hover:opacity-100 text-destructive"
                            onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(scrape.id); }}
                            title="Delete hunt"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Saved search chips */}
            {regularSavedSearches.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Quick Load
                </label>
                <div className="space-y-1">
                  {regularSavedSearches.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center gap-1 group"
                      data-testid={`saved-search-${s.id}`}
                    >
                      <button
                        className="flex-1 text-left text-xs px-2 py-1.5 rounded border bg-muted/30 hover:bg-muted/60 transition-colors truncate"
                        onClick={() => loadSavedSearch(s)}
                        data-testid={`button-load-search-${s.id}`}
                      >
                        <span className="font-medium">{s.name}</span>
                        <span className="text-muted-foreground ml-1 text-[10px]">{s.targetArea}</span>
                      </button>
                      <Button
                        size="icon" variant="ghost"
                        className="h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100 text-destructive"
                        onClick={() => deleteSearchMutation.mutate(s.id)}
                        data-testid={`button-delete-search-${s.id}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Audit feed at bottom of sidebar */}
          <div className="border-t shrink-0 h-[180px] overflow-hidden">
            <AuditFeed />
          </div>
        </aside>

        {/* Center — leads panel, always visible */}
        <main className="flex-1 overflow-hidden">
          <LeadsPanel
            key={selectedScrapeId ?? "none"}
            scrapeId={selectedScrapeId}
            targetArea={selectedScrapeArea}
            onClose={() => setSelectedScrapeId(null)}
          />
        </main>
      </div>

      {/* Save search dialog */}
      <Dialog open={saveSearchOpen} onOpenChange={setSaveSearchOpen}>
        <DialogContent className="sm:max-w-[380px]">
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
              Saves: {targetArea || "—"}, {searchRadius}mi, {[
                sources.craigslist && "CL", sources.facebook && "FB",
                sources.reddit && "Reddit", sources.offerup && "OfferUp",
                sources.hibid && "HiBid", sources.carsandbids && "C&B",
              ].filter(Boolean).join(", ") || "No sources"}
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
    </div>
  );
}

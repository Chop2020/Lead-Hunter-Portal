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
import { StatusLog, type LogEntry } from "@/components/status-log";
import { LeadsPanel } from "@/components/leads-panel";
import { AuditFeed } from "@/components/audit-feed";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Crosshair, Loader2, Radius, Bookmark, Play, Trash2,
  ChevronDown, ChevronUp, X, Square, MapPin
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
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSavedSearches, setShowSavedSearches] = useState(false);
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
    <div className="h-full bg-background flex flex-col">
      {/* Top bar */}
      <div className="border-b pl-12 pr-4 lg:px-4 py-3 flex items-center justify-between gap-3 bg-card/60 backdrop-blur shrink-0">
        <div className="flex items-center gap-2.5">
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

      {/* Compact controls top bar */}
      <div className="border-b bg-background/95 backdrop-blur-sm px-3 py-2 space-y-2 shrink-0">

        {/* ROW 1 — Main controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-[140px] max-w-[220px]">
            <MapPin className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              data-testid="input-target-area"
              placeholder="City, State"
              value={targetArea}
              onChange={e => setTargetArea(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !isHunting) handleLaunch(); }}
              className="pl-7 h-8 text-sm"
              disabled={isHunting}
            />
          </div>
          <Select value={searchRadius} onValueChange={setSearchRadius} disabled={isHunting}>
            <SelectTrigger className="w-24 h-8 text-sm" data-testid="select-search-radius">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["10","25","50","75","100","150","200"].map(r => (
                <SelectItem key={r} value={r}>{r} mi</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            data-testid="button-launch-scraper"
            onClick={handleLaunch}
            disabled={isHunting || !targetArea.trim()}
            size="sm"
            className="h-8 px-4 shrink-0"
          >
            {isHunting ? (
              <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Hunting...</>
            ) : (
              <><Play className="w-3.5 h-3.5 mr-1.5" />Launch Hunt</>
            )}
          </Button>
          {isHunting && activeScrapeIdRef.current && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-3 shrink-0 border-red-500/40 text-red-400 hover:bg-red-500/10"
              onClick={() => stopMutation.mutate(activeScrapeIdRef.current!)}
              data-testid="button-stop-scraper"
            >
              <Square className="w-3 h-3 fill-current mr-1" />Stop
            </Button>
          )}
          <div className="flex items-center gap-1.5 ml-1">
            <div className="relative w-2.5 h-2.5">
              <div className={`absolute inset-0 rounded-full ${isHunting ? "bg-primary animate-ping opacity-75" : "bg-muted-foreground/20"}`} />
              <div className={`relative rounded-full w-2.5 h-2.5 ${isHunting ? "bg-primary" : "bg-muted-foreground/20"}`} />
            </div>
            {isHunting && <span className="text-[10px] text-primary animate-pulse">Live</span>}
          </div>
          <button
            onClick={() => setShowSavedSearches(s => !s)}
            className="ml-auto w-8 h-8 flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors"
            title="Saved searches"
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* ROW 2 — Sources */}
        <div className="flex items-center gap-3 flex-wrap">
          {[
            { key: "craigslist",  label: "Craigslist" },
            { key: "facebook",    label: "Facebook"   },
            { key: "reddit",      label: "Reddit"     },
            { key: "offerup",     label: "OfferUp"    },
            { key: "hibid",       label: "HiBid"      },
            { key: "carsandbids", label: "C&B"        },
          ].map(src => (
            <label key={src.key} className="flex items-center gap-1.5 cursor-pointer select-none" data-testid={`checkbox-source-${src.key}`}>
              <Checkbox
                checked={sources[src.key as keyof typeof sources]}
                onCheckedChange={checked => setSources(s => ({ ...s, [src.key]: !!checked }))}
                disabled={isHunting}
                className="w-3.5 h-3.5"
              />
              <span className={`text-xs ${sources[src.key as keyof typeof sources] ? "text-foreground" : "text-muted-foreground"}`}>
                {src.label}
              </span>
            </label>
          ))}
          <button
            onClick={() => setShowAdvanced(s => !s)}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 ml-auto"
          >
            Advanced
            <ChevronDown className={`w-3 h-3 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
          </button>
        </div>

        {/* Advanced panel — HiBid keywords + OfferUp price range + Save */}
        {showAdvanced && (
          <div className="flex items-center gap-3 flex-wrap pt-1 border-t border-border/40">
            {sources.hibid && (
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <label className="text-xs text-muted-foreground whitespace-nowrap shrink-0">HiBid keywords:</label>
                <Input
                  data-testid="input-hibid-keywords"
                  value={hibidKeywords}
                  onChange={e => setHibidKeywords(e.target.value)}
                  placeholder="Lexus, Toyota, Clean Title..."
                  className="h-7 text-xs flex-1"
                  disabled={isHunting}
                />
              </div>
            )}
            {sources.offerup && (
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted-foreground shrink-0">OfferUp $:</label>
                <Input
                  data-testid="input-offerup-min-price"
                  value={offerupMinPrice}
                  onChange={e => setOfferupMinPrice(e.target.value)}
                  className="h-7 text-xs w-20"
                  placeholder="500"
                  disabled={isHunting}
                />
                <span className="text-xs text-muted-foreground">—</span>
                <Input
                  data-testid="input-offerup-max-price"
                  value={offerupMaxPrice}
                  onChange={e => setOfferupMaxPrice(e.target.value)}
                  className="h-7 text-xs w-24"
                  placeholder="15000"
                  disabled={isHunting}
                />
              </div>
            )}
            {!isHunting && (
              <Button
                data-testid="button-save-search"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  if (!targetArea.trim()) {
                    toast({ title: "No Area", description: "Enter a target area first.", variant: "destructive" });
                    return;
                  }
                  setSaveSearchOpen(true);
                }}
              >
                <Bookmark className="w-3 h-3 mr-1" />Save Search
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Saved searches panel — toggles via bookmark button */}
      {showSavedSearches && regularSavedSearches.length > 0 && (
        <div className="border-b px-3 py-2 space-y-1.5 bg-card/30 shrink-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Quick Load</p>
          <div className="flex flex-wrap gap-1.5">
            {regularSavedSearches.map(s => (
              <div key={s.id} className="flex items-center gap-0.5 group" data-testid={`saved-search-${s.id}`}>
                <button
                  className="text-xs px-2 py-1 rounded border bg-muted/30 hover:bg-muted/60 transition-colors"
                  onClick={() => { loadSavedSearch(s); setShowSavedSearches(false); }}
                  data-testid={`button-load-search-${s.id}`}
                >
                  <span className="font-medium">{s.name}</span>
                  <span className="text-muted-foreground ml-1 text-[10px]">{s.targetArea}</span>
                </button>
                <Button
                  size="icon" variant="ghost"
                  className="h-5 w-5 shrink-0 opacity-0 group-hover:opacity-100 text-destructive"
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

      {/* Hunts strip — horizontal scrollable list of past hunts */}
      {scrapes.length > 0 && (
        <div className="border-b px-3 py-1.5 flex items-center gap-2 overflow-x-auto shrink-0 bg-card/20">
          {[...scrapes]
            .sort((a, b) => {
              if (a.status === "running" && b.status !== "running") return -1;
              if (b.status === "running" && a.status !== "running") return 1;
              return 0;
            })
            .map(scrape => (
              <div
                key={scrape.id}
                className={`flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer shrink-0 group hover:bg-muted/40 transition-colors ${
                  selectedScrapeId === scrape.id ? "border-primary/50 bg-primary/5" : "border-border/40"
                }`}
                onClick={() => handleScrapeClick(scrape)}
                data-testid={`hunt-row-${scrape.id}`}
              >
                {scrape.status === "running" ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse block shrink-0" />
                ) : scrape.status === "completed" ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 block shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 block shrink-0" />
                )}
                <span className="text-xs truncate max-w-[80px]">{scrape.targetArea}</span>
                {scrape.status === "completed" && (scrape as any).leadsFound != null && (
                  <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 shrink-0">
                    {(scrape as any).leadsFound}
                  </Badge>
                )}
                {scrape.status === "running" ? (
                  <Button size="icon" variant="ghost" className="h-4 w-4 shrink-0 opacity-0 group-hover:opacity-100 p-0"
                    onClick={e => { e.stopPropagation(); stopMutation.mutate(scrape.id); }}
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                  </Button>
                ) : (
                  <Button size="icon" variant="ghost" className="h-4 w-4 shrink-0 opacity-0 group-hover:opacity-100 text-destructive p-0"
                    onClick={e => { e.stopPropagation(); deleteMutation.mutate(scrape.id); }}
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </Button>
                )}
              </div>
            ))}
        </div>
      )}

      {/* Main content — leads panel full width */}
      <div className="flex-1 overflow-hidden flex">
        <main className="flex-1 overflow-hidden">
          <LeadsPanel
            key={selectedScrapeId ?? "none"}
            scrapeId={selectedScrapeId}
            targetArea={selectedScrapeArea}
            onClose={() => setSelectedScrapeId(null)}
          />
        </main>
        <div className="border-l shrink-0 w-52 h-full overflow-hidden hidden xl:block">
          <AuditFeed />
        </div>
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

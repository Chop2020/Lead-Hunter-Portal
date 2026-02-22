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
import { Crosshair, Loader2, MapPin, Radius, Settings, Car, Star } from "lucide-react";
import { Link } from "wouter";
import type { Scrape } from "@shared/schema";

export default function LeadHunter() {
  const [targetArea, setTargetArea] = useState("");
  const [searchRadius, setSearchRadius] = useState("25");
  const [sources, setSources] = useState<{ craigslist: boolean; facebook: boolean; reddit: boolean; offerup: boolean }>({ craigslist: true, facebook: false, reddit: false, offerup: false });
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [selectedScrapeId, setSelectedScrapeId] = useState<number | null>(null);
  const [selectedScrapeArea, setSelectedScrapeArea] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const activeScrapeIdRef = useRef<number | null>(null);
  const { toast } = useToast();

  const { data: scrapes = [], isLoading: scrapesLoading } = useQuery<Scrape[]>({
    queryKey: ["/api/scrapes"],
  });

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
      ];
      const res = await apiRequest("POST", "/api/scrapes/launch", {
        targetArea,
        searchRadius: parseInt(searchRadius),
        sources: selectedSources,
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
    if (!sources.craigslist && !sources.facebook && !sources.reddit && !sources.offerup) {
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
    const sourceNames = [sources.craigslist && "Craigslist", sources.facebook && "Facebook Marketplace", sources.reddit && "Reddit", sources.offerup && "OfferUp"].filter(Boolean).join(" + ");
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
          <div className="flex items-center gap-1">
            <Link href="/classics">
              <Button size="sm" variant="ghost" data-testid="button-classics">
                <Star className="w-4 h-4 mr-1" /> Classics
              </Button>
            </Link>
            <Link href="/appraisal">
              <Button size="icon" variant="ghost" data-testid="button-appraisal">
                <Car className="w-5 h-5" />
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
                  </div>
                </div>

                <Button
                  data-testid="button-launch-scraper"
                  onClick={handleLaunch}
                  disabled={isHunting}
                  className={`w-full ${isHunting ? "animate-pulse-glow" : ""}`}
                >
                  {isHunting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>AI is hunting...</span>
                    </>
                  ) : (
                    <>
                      <Crosshair className="w-4 h-4" />
                      <span>Launch Scraper</span>
                    </>
                  )}
                </Button>
              </div>
            </Card>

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

          <div className={showLeadsPanel ? "lg:col-span-1 space-y-6" : "lg:col-span-2 space-y-6"}>
            <Card className="h-[250px] sm:h-[300px] flex flex-col">
              <StatusLog logs={logs} isActive={isHunting} />
            </Card>
            <div className="h-[230px] sm:h-[280px]">
              <AuditFeed />
            </div>
          </div>

          {showLeadsPanel && (
            <div className="lg:col-span-2">
              <div className="h-[400px] sm:h-[600px]">
                <LeadsPanel
                  scrapeId={selectedScrapeId}
                  targetArea={selectedScrapeArea}
                  onClose={() => setSelectedScrapeId(null)}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

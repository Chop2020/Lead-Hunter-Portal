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
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
  LayoutGrid,
  Bookmark,
  Play,
  MessageSquare,
  StickyNote,
  Trash2,
  CalendarDays,
  Check,
  ScanLine,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import type { ClassicScrape, ClassicLead, LeadNote, SavedSearch } from "@shared/schema";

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
  const { toast } = useToast();

  const [smsDialogOpen, setSmsDialogOpen] = useState(false);
  const [smsPhone, setSmsPhone] = useState("");
  const [smsMessage, setSmsMessage] = useState("");
  const [smsLeadId, setSmsLeadId] = useState<number | null>(null);

  const [newNote, setNewNote] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");

  const { data: leads = [], isLoading } = useQuery<ClassicLead[]>({
    queryKey: ["/api/classic/scrapes", scrapeId, "leads"],
    enabled: !!scrapeId,
  });

  const { data: notes = [], isLoading: notesLoading } = useQuery<LeadNote[]>({
    queryKey: ["/api/leads", detailLead?.id, "notes?leadType=classic"],
    enabled: !!detailLead,
  });

  const sendSmsMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/sms/send", {
        leadId: smsLeadId,
        leadType: "classic",
        phoneNumber: smsPhone,
        message: smsMessage,
      });
    },
    onSuccess: () => {
      toast({ title: "SMS Sent", description: "Message sent successfully." });
      setSmsDialogOpen(false);
      setSmsPhone("");
      setSmsMessage("");
      setSmsLeadId(null);
    },
    onError: (error: Error) => {
      toast({ title: "SMS Failed", description: error.message, variant: "destructive" });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/leads/${detailLead!.id}/notes`, {
        note: newNote,
        followUpDate: followUpDate || null,
        leadType: "classic",
      });
    },
    onSuccess: () => {
      setNewNote("");
      setFollowUpDate("");
      queryClient.invalidateQueries({ queryKey: ["/api/leads", detailLead?.id, "notes?leadType=classic"] });
      toast({ title: "Note Added" });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      await apiRequest("DELETE", `/api/notes/${noteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", detailLead?.id, "notes?leadType=classic"] });
    },
  });

  const toggleFollowUpMutation = useMutation({
    mutationFn: async ({ noteId, completed }: { noteId: number; completed: number }) => {
      await apiRequest("PATCH", `/api/notes/${noteId}`, { followUpCompleted: completed });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", detailLead?.id, "notes?leadType=classic"] });
    },
  });

  const openSmsDialog = (lead: ClassicLead) => {
    setSmsLeadId(lead.id);
    setSmsPhone("");
    setSmsMessage(`Hi, I saw your listing for ${lead.title} on ${lead.source || "your site"}. Is it still available?`);
    setSmsDialogOpen(true);
  };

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
              <div><span className="text-xs text-muted-foreground">{detailLead.source === "hibid" ? "Current Bid" : "Price"}</span><p className="font-semibold">{formatPrice(detailLead.price)}</p></div>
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

            <Button
              variant="outline"
              className="w-full"
              onClick={() => openSmsDialog(detailLead)}
              data-testid="button-text-seller-classic"
            >
              <MessageSquare className="w-4 h-4" /> Text Seller
            </Button>

            <div className="bg-muted/50 rounded-lg p-3 space-y-3">
              <div className="flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium">Notes & Follow-ups</span>
              </div>
              <div className="space-y-2">
                <Textarea
                  placeholder="Add a note..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="text-sm"
                  data-testid="textarea-classic-note"
                />
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <label className="text-xs text-muted-foreground">Follow-up date</label>
                    <Input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      data-testid="input-classic-followup-date"
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={!newNote.trim() || addNoteMutation.isPending}
                    onClick={() => addNoteMutation.mutate()}
                    data-testid="button-add-classic-note"
                    className="self-end"
                  >
                    {addNoteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add Note"}
                  </Button>
                </div>
              </div>

              {notesLoading ? (
                <Skeleton className="h-16 w-full rounded-lg" />
              ) : notes.length > 0 ? (
                <div className="space-y-2">
                  {notes.map((note) => (
                    <div key={note.id} className="rounded-md border p-2 space-y-1" data-testid={`classic-note-${note.id}`}>
                      <p className="text-sm">{note.note}</p>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(note.createdAt).toLocaleDateString()}
                        </span>
                        <div className="flex items-center gap-1">
                          {note.followUpDate && (
                            <Badge variant={note.followUpCompleted ? "secondary" : "default"} className="text-[10px] gap-1">
                              <CalendarDays className="w-3 h-3" />
                              {new Date(note.followUpDate).toLocaleDateString()}
                              {note.followUpCompleted ? " (done)" : ""}
                            </Badge>
                          )}
                          {note.followUpDate && !note.followUpCompleted && (
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => toggleFollowUpMutation.mutate({ noteId: note.id, completed: 1 })}
                              data-testid={`button-complete-followup-classic-${note.id}`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => deleteNoteMutation.mutate(note.id)}
                            data-testid={`button-delete-note-classic-${note.id}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No notes yet</p>
              )}
            </div>
          </div>
        </ScrollArea>

        <Dialog open={smsDialogOpen} onOpenChange={setSmsDialogOpen}>
          <DialogContent data-testid="dialog-sms-classic">
            <DialogHeader>
              <DialogTitle>Text Seller</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Phone Number</label>
                <Input
                  type="tel"
                  placeholder="Enter phone number"
                  value={smsPhone}
                  onChange={(e) => setSmsPhone(e.target.value)}
                  data-testid="input-sms-phone-classic"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Message</label>
                <Textarea
                  value={smsMessage}
                  onChange={(e) => setSmsMessage(e.target.value)}
                  rows={4}
                  data-testid="textarea-sms-message-classic"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSmsDialogOpen(false)} data-testid="button-cancel-sms-classic">
                Cancel
              </Button>
              <Button
                disabled={!smsPhone.trim() || !smsMessage.trim() || sendSmsMutation.isPending}
                onClick={() => sendSmsMutation.mutate()}
                data-testid="button-send-sms-classic"
              >
                {sendSmsMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
                Send
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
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
                      <span className="text-sm font-bold text-primary">
                        {lead.source === "hibid" && lead.price ? (
                          <span className="flex items-center gap-1">
                            <span className="text-[10px] font-normal text-amber-400 uppercase">Bid:</span>
                            {formatPrice(lead.price)}
                          </span>
                        ) : formatPrice(lead.price)}
                      </span>
                      {lead.era && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{lead.era}</Badge>}
                      {lead.restorationStatus && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{lead.restorationStatus}</Badge>
                      )}
                      {lead.source && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {lead.source === "craigslist" ? "CL" : lead.source === "facebook" ? "FB" : lead.source === "hemmings" ? "Hemmings" : lead.source === "classiccars" ? "CC.com" : lead.source === "copart" ? "Copart" : lead.source === "bat" ? "BaT" : lead.source === "carsandbids" ? "C&B" : lead.source === "hibid" ? "HiBid" : lead.source}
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
  const [sources, setSources] = useState<{ craigslist: boolean; facebook: boolean; hemmings: boolean; classiccars: boolean; copart: boolean; bat: boolean; carsandbids: boolean; hibid: boolean }>({ craigslist: true, facebook: false, hemmings: false, classiccars: false, copart: false, bat: false, carsandbids: false, hibid: false });
  const [searchKeywords, setSearchKeywords] = useState("");
  const [era, setEra] = useState("all");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [selectedScrapeId, setSelectedScrapeId] = useState<number | null>(null);
  const [selectedScrapeArea, setSelectedScrapeArea] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const activeScrapeIdRef = useRef<number | null>(null);
  const { toast } = useToast();
  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  const [saveSearchName, setSaveSearchName] = useState("");

  const { data: savedSearches = [] } = useQuery<SavedSearch[]>({
    queryKey: ["/api/saved-searches"],
  });

  const classicSavedSearches = savedSearches.filter(s => s.searchType === "classic");

  const saveSearchMutation = useMutation({
    mutationFn: async (name: string) => {
      const selectedSources = [
        ...(sources.craigslist ? ["craigslist"] : []),
        ...(sources.facebook ? ["facebook"] : []),
        ...(sources.hemmings ? ["hemmings"] : []),
        ...(sources.classiccars ? ["classiccars"] : []),
        ...(sources.copart ? ["copart"] : []),
        ...(sources.bat ? ["bat"] : []),
        ...(sources.carsandbids ? ["carsandbids"] : []),
        ...(sources.hibid ? ["hibid"] : []),
      ].join(",");
      await apiRequest("POST", "/api/saved-searches", {
        name,
        searchType: "classic",
        targetArea,
        searchRadius: parseInt(searchRadius),
        sources: selectedSources,
        searchKeywords: searchKeywords || null,
        era: era !== "all" ? era : null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/saved-searches"] });
      setSaveSearchOpen(false);
      setSaveSearchName("");
      toast({ title: "Search Saved", description: "Classic search profile saved." });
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
      hemmings: srcs.includes("hemmings"),
      classiccars: srcs.includes("classiccars"),
      copart: srcs.includes("copart"),
      bat: srcs.includes("bat"),
      carsandbids: srcs.includes("carsandbids"),
      hibid: srcs.includes("hibid"),
    });
    if (search.searchKeywords) setSearchKeywords(search.searchKeywords);
    if (search.era) setEra(search.era);
    toast({ title: "Search Loaded", description: `Loaded "${search.name}"` });
  };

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
        ...(sources.hibid ? ["hibid"] : []),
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
    const anySourceSelected = sources.craigslist || sources.facebook || sources.hemmings || sources.classiccars || sources.copart || sources.bat || sources.carsandbids || sources.hibid;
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
    const sourceNames = [sources.craigslist && "Craigslist", sources.facebook && "Facebook", sources.hemmings && "Hemmings", sources.classiccars && "ClassicCars.com", sources.copart && "Copart", sources.bat && "Bring a Trailer", sources.carsandbids && "Cars & Bids", sources.hibid && "HiBid"].filter(Boolean).join(" + ");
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
            <Link href="/pipeline">
              <Button size="sm" variant="ghost" data-testid="button-pipeline">
                <LayoutGrid className="w-4 h-4 mr-1" /> Pipeline
              </Button>
            </Link>
            <Link href="/classic-valuator">
              <Button size="sm" variant="ghost" data-testid="button-valuator">
                <Gavel className="w-4 h-4 mr-1" /> Classic Val
              </Button>
            </Link>
            <Link href="/appraisal">
              <Button size="sm" variant="ghost" data-testid="button-appraisal">
                <Car className="w-4 h-4 mr-1" /> Appraisal
              </Button>
            </Link>
            <Link href="/">
              <Button size="sm" variant="ghost" data-testid="button-lead-hunter">
                <Crosshair className="w-4 h-4 mr-1" /> Lead Hunter
              </Button>
            </Link>
            <Link href="/quick-scan">
              <Button size="sm" variant="ghost" data-testid="button-quick-scan">
                <ScanLine className="w-4 h-4 mr-1" /> Scan
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="icon" variant="ghost" data-testid="button-settings">
                <Settings className="w-5 h-5" />
              </Button>
            </Link>
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-6 ${showLeadsPanel ? "lg:grid-cols-3" : "lg:grid-cols-3"}`}>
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
                          <SelectItem value="250">250 miles</SelectItem>
                          <SelectItem value="500">500 miles</SelectItem>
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
                    <label className="flex items-center gap-2 cursor-pointer" data-testid="checkbox-classic-hibid">
                      <Checkbox checked={sources.hibid} onCheckedChange={(checked) => setSources(s => ({ ...s, hibid: !!checked }))} disabled={isHunting} />
                      <span className="text-sm">HiBid</span>
                    </label>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button data-testid="button-classic-launch" onClick={handleLaunch} disabled={isHunting} className={`flex-1 ${isHunting ? "animate-pulse-glow" : ""}`}>
                    {isHunting ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /><span>Searching...</span></>
                    ) : (
                      <><Star className="w-4 h-4" /><span>Hunt Classics</span></>
                    )}
                  </Button>
                  <Button
                    data-testid="button-save-classic-search"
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

                {classicSavedSearches.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Saved Searches
                    </label>
                    <div className="space-y-1 max-h-[140px] overflow-y-auto">
                      {classicSavedSearches.map((s) => (
                        <div key={s.id} className="flex items-center justify-between gap-1 p-1.5 rounded-md border bg-muted/30 text-xs" data-testid={`classic-saved-search-${s.id}`}>
                          <div className="flex-1 min-w-0 truncate">
                            <span className="font-medium">{s.name}</span>
                            <span className="text-muted-foreground ml-1">({s.targetArea})</span>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => loadSavedSearch(s)} data-testid={`button-load-classic-search-${s.id}`} title="Load search">
                              <Play className="w-3 h-3" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={() => deleteSearchMutation.mutate(s.id)} data-testid={`button-delete-classic-search-${s.id}`} title="Delete">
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
                  <DialogTitle>Save Classic Search</DialogTitle>
                </DialogHeader>
                <div className="space-y-3 pt-2">
                  <Input
                    data-testid="input-save-classic-search-name"
                    placeholder="e.g. Muscle Cars Nashville"
                    value={saveSearchName}
                    onChange={(e) => setSaveSearchName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && saveSearchName.trim()) {
                        saveSearchMutation.mutate(saveSearchName.trim());
                      }
                    }}
                  />
                  <div className="text-xs text-muted-foreground">
                    Saves: {targetArea || "—"}, {searchRadius}mi, {era !== "all" ? era : "All eras"}
                  </div>
                  <Button
                    data-testid="button-confirm-save-classic-search"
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

          <div className="lg:col-span-2 space-y-4">
            <Card className="flex flex-col overflow-hidden" style={{ height: "280px" }}>
              <StatusLog logs={logs} isActive={isHunting} />
            </Card>

            {showLeadsPanel && (
              <div className="h-[500px] sm:h-[700px]">
                <ClassicLeadsPanel scrapeId={selectedScrapeId} targetArea={selectedScrapeArea} onClose={() => setSelectedScrapeId(null)} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

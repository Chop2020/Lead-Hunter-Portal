import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Lead, LeadNote } from "@shared/schema";
import { useLocation } from "wouter";
import { useMmr } from "@/hooks/use-mmr";
import type { MmrResult } from "@/lib/mmr";
import { useComps } from "@/hooks/use-comps";
import { calcFlipEstimate } from "@/lib/flip-estimator";
import {
  Flame,
  ExternalLink,
  Car,
  Gauge,
  AlertTriangle,
  Calendar,
  MapPin,
  Phone,
  X,
  FileSpreadsheet,
  CheckSquare,
  Loader2,
  Brain,
  Zap,
  ArrowLeft,
  ClipboardCheck,
  MessageSquare,
  StickyNote,
  Bell,
  Trash2,
  Check,
  Send,
  TrendingUp,
  TrendingDown,
  Target,
  Crosshair,
  ChevronDown,
  RotateCcw,
  CheckCircle,
} from "lucide-react";
import { RecallBadge, RecallCard, RecallInline } from "@/components/recall-display";

interface LeadsPanelProps {
  scrapeId: number | null;
  targetArea: string;
  onClose: () => void;
}

function formatPrice(price: number | null) {
  if (!price) return "N/A";
  return `$${price.toLocaleString()}`;
}

function formatMileage(mileage: number | null) {
  if (!mileage) return "N/A";
  return `${mileage.toLocaleString()} mi`;
}

function MotivationBar({ score }: { score: number | null }) {
  if (score == null) return null;
  const color = score >= 80 ? "bg-emerald-500" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  const textColor = score >= 80 ? "text-emerald-400" : score >= 50 ? "text-amber-400" : "text-red-400";
  return (
    <div className="flex items-center gap-2 w-full" data-testid="motivation-bar">
      <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${Math.min(score, 100)}%` }}
        />
      </div>
      <span className={`text-xs font-bold tabular-nums ${textColor}`}>{score}</span>
    </div>
  );
}

function DealScoreBar({ score, breakdown }: { score: number | null; breakdown?: string | null }) {
  if (score == null) return null;
  const color = score >= 75 ? "bg-emerald-500" : score >= 50 ? "bg-amber-500" : score >= 30 ? "bg-orange-500" : "bg-red-500";
  const textColor = score >= 75 ? "text-emerald-400" : score >= 50 ? "text-amber-400" : score >= 30 ? "text-orange-400" : "text-red-400";
  const label = score >= 75 ? "Hot Deal" : score >= 50 ? "Good Deal" : score >= 30 ? "Fair" : "Weak";
  let parsed: any = null;
  try { if (breakdown) parsed = JSON.parse(breakdown); } catch {}

  return (
    <div className="space-y-1" data-testid="deal-score-bar">
      <div className="flex items-center gap-2 w-full">
        <Target className="w-3 h-3 text-muted-foreground shrink-0" />
        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
          <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${Math.min(score, 100)}%` }} />
        </div>
        <span className={`text-xs font-bold tabular-nums whitespace-nowrap ${textColor}`}>{score} {label}</span>
      </div>
      {parsed && (
        <div className="flex items-center gap-2 text-[10px] text-muted-foreground pl-5 flex-wrap">
          <span>M:{parsed.motivationComponent}</span>
          <span>P:{parsed.priceComponent}</span>
          <span>A:{parsed.ageComponent}</span>
          {parsed.bonuses?.length > 0 && parsed.bonuses.slice(0, 2).map((b: string, i: number) => (
            <span key={i} className="text-emerald-500">+{b}</span>
          ))}
          {parsed.penalties?.length > 0 && parsed.penalties.slice(0, 1).map((p: string, i: number) => (
            <span key={i} className="text-red-400">-{p}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function AgentStatusBadge({ status }: { status: string | null }) {
  if (!status) return null;
  if (status === "Completed") {
    return <Badge variant="secondary" className="text-xs">{status}</Badge>;
  }
  if (status === "Analyzing") {
    return <Badge variant="secondary" className="text-xs"><Loader2 className="w-3 h-3 mr-1 animate-spin" />{status}</Badge>;
  }
  if (status === "Flagged") {
    return <Badge variant="destructive" className="text-xs">{status}</Badge>;
  }
  return <Badge variant="secondary" className="text-xs">{status}</Badge>;
}

function NotesSection({ leadId }: { leadId: number }) {
  const [noteText, setNoteText] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const { toast } = useToast();

  const { data: notes = [], isLoading: notesLoading } = useQuery<LeadNote[]>({
    queryKey: ["/api/leads", leadId, "notes?leadType=regular"],
  });

  const addNoteMutation = useMutation({
    mutationFn: async () => {
      const body: { note: string; leadType: string; followUpDate?: string } = {
        note: noteText,
        leadType: "regular",
      };
      if (followUpDate) {
        body.followUpDate = new Date(followUpDate).toISOString();
      }
      await apiRequest("POST", `/api/leads/${leadId}/notes`, body);
    },
    onSuccess: () => {
      toast({ title: "Note added" });
      setNoteText("");
      setFollowUpDate("");
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes?leadType=regular"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add note", description: error.message, variant: "destructive" });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      await apiRequest("DELETE", `/api/notes/${noteId}`);
    },
    onSuccess: () => {
      toast({ title: "Note deleted" });
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes?leadType=regular"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete note", description: error.message, variant: "destructive" });
    },
  });

  const toggleFollowUpMutation = useMutation({
    mutationFn: async ({ noteId, completed }: { noteId: number; completed: number }) => {
      await apiRequest("PATCH", `/api/notes/${noteId}`, { followUpCompleted: completed });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes?leadType=regular"] });
    },
  });

  return (
    <div className="space-y-3" data-testid="notes-section">
      <div className="flex items-center gap-2">
        <StickyNote className="w-4 h-4 text-primary" />
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Notes & Follow-ups</span>
      </div>

      <div className="space-y-2">
        <Textarea
          placeholder="Add a note..."
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          className="text-sm"
          data-testid="input-note-text"
        />
        <div className="flex items-center gap-2 flex-wrap">
          <Input
            type="date"
            value={followUpDate}
            onChange={(e) => setFollowUpDate(e.target.value)}
            className="text-sm flex-1"
            placeholder="Follow-up date"
            data-testid="input-follow-up-date"
          />
          <Button
            size="sm"
            onClick={() => addNoteMutation.mutate()}
            disabled={!noteText.trim() || addNoteMutation.isPending}
            data-testid="button-add-note"
          >
            {addNoteMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <StickyNote className="w-3.5 h-3.5 mr-1.5" />
            )}
            Add Note
          </Button>
        </div>
      </div>

      {notesLoading ? (
        <Skeleton className="h-16 w-full rounded-md" />
      ) : notes.length > 0 ? (
        <div className="space-y-2">
          {notes.map((note) => (
            <div
              key={note.id}
              className="rounded-md border p-3 space-y-1.5 text-sm"
              data-testid={`note-item-${note.id}`}
            >
              <p>{note.note}</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                <span>{new Date(note.createdAt).toLocaleDateString()}</span>
                {note.followUpDate && (
                  <span className="flex items-center gap-1">
                    <Bell className="w-3 h-3" />
                    Follow-up: {new Date(note.followUpDate).toLocaleDateString()}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {note.followUpDate && (
                  <Button
                    size="sm"
                    variant={note.followUpCompleted === 1 ? "secondary" : "outline"}
                    onClick={() =>
                      toggleFollowUpMutation.mutate({
                        noteId: note.id,
                        completed: note.followUpCompleted === 1 ? 0 : 1,
                      })
                    }
                    data-testid={`button-toggle-followup-${note.id}`}
                    className="text-xs"
                  >
                    <Check className="w-3 h-3 mr-1" />
                    {note.followUpCompleted === 1 ? "Completed" : "Mark Done"}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => deleteNoteMutation.mutate(note.id)}
                  disabled={deleteNoteMutation.isPending}
                  data-testid={`button-delete-note-${note.id}`}
                  className="text-xs text-muted-foreground"
                >
                  <Trash2 className="w-3 h-3 mr-1" />
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No notes yet</p>
      )}
    </div>
  );
}

export function LeadsPanel({ scrapeId, targetArea, onClose }: LeadsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const [smsDialogLead, setSmsDialogLead] = useState<Lead | null>(null);
  const [smsMessage, setSmsMessage] = useState("");
  const [bulkSmsOpen, setBulkSmsOpen] = useState(false);
  const [bulkSmsMessage, setBulkSmsMessage] = useState("");
  const [promotedIds, setPromotedIds] = useState<Set<number>>(new Set());
  const [promotingId, setPromotingId] = useState<number | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const sendToAppraisal = (lead: Lead) => {
    // Clear any previous appraisal session so the new vehicle starts completely fresh
    try {
      sessionStorage.removeItem("appraisal_state");
      sessionStorage.removeItem("lead_listing_photos");
    } catch {}

    const photos: string[] = Array.isArray(lead.listingPhotos) ? [...lead.listingPhotos] : [];
    if (lead.imageUrl && !photos.includes(lead.imageUrl)) photos.unshift(lead.imageUrl);
    try { sessionStorage.setItem("lead_listing_photos", JSON.stringify(photos)); } catch {}

    const params = new URLSearchParams();
    if (lead.year) params.set("year", String(lead.year));
    if (lead.make) params.set("make", lead.make);
    if (lead.model) params.set("model", lead.model);
    if (lead.trim) params.set("trim", lead.trim);
    if (lead.mileage) params.set("mileage", String(lead.mileage));
    if (lead.price) params.set("askingPrice", String(lead.price));
    if (lead.listingUrl) params.set("listingUrl", lead.listingUrl);
    if (lead.title) params.set("title", lead.title);
    if (lead.vin) params.set("vin", lead.vin);
    params.set("leadId", String(lead.id));
    if ((lead as any).mileageEstimated === 1) params.set("mileageEstimated", "1");
    params.set("autoTrigger", "1");
    window.location.href = `/appraisal?${params.toString()}`;
  };

  const detailMmr = useMmr((detailLead ?? {}) as Lead);
  const comps = useComps(detailLead);

  const dealCalc = useMemo(() => {
    if (!detailLead) return null;
    const asking       = detailLead.price || 0;
    const mmrWholesale = (detailLead as any).mmrAtTimeOfLead || detailMmr?.mmr || 0;
    const mmrRetail    = (detailLead as any).mmrRetailAtTime  || detailMmr?.retail || 0;
    if (!mmrWholesale || !asking) return null;
    const TRANSPORT     = 250;
    const RECON         = 850;
    const TARGET_PROFIT = 1500;
    const gap     = mmrWholesale - asking;
    const gapPct  = Math.round((gap / mmrWholesale) * 100);
    const maxBid  = Math.max(0, Math.round((mmrWholesale - TRANSPORT - RECON - TARGET_PROFIT) / 25) * 25);
    const totalCost = asking + TRANSPORT + RECON;
    const netProfit = mmrWholesale - totalCost;
    const overUnder = asking - maxBid;
    let verdict: string; let verdictBg: string; let verdictText: string;
    if (gapPct >= 25)      { verdict = "🎯 SNIPE IT";  verdictBg = "bg-emerald-500/20 border-emerald-500/40"; verdictText = "text-emerald-300"; }
    else if (gapPct >= 15) { verdict = "⚡ GOOD DEAL"; verdictBg = "bg-blue-500/20 border-blue-500/40";    verdictText = "text-blue-300"; }
    else if (gapPct >= 5)  { verdict = "👀 FAIR";       verdictBg = "bg-amber-500/20 border-amber-500/40";  verdictText = "text-amber-300"; }
    else if (gapPct >= 0)  { verdict = "💬 NEGOTIATE"; verdictBg = "bg-orange-500/20 border-orange-500/40"; verdictText = "text-orange-300"; }
    else                   { verdict = "❌ PASS";       verdictBg = "bg-red-500/20 border-red-500/40";      verdictText = "text-red-300"; }
    return { asking, mmrWholesale, mmrRetail, gap, gapPct, maxBid, totalCost, netProfit, overUnder, verdict, verdictBg, verdictText, TRANSPORT, RECON, TARGET_PROFIT };
  }, [
    detailLead?.id, detailLead?.price,
    (detailLead as any)?.mmrAtTimeOfLead, (detailLead as any)?.mmrRetailAtTime,
    detailMmr?.mmr, detailMmr?.retail,
  ]);
  const [outcomeDialogOpen, setOutcomeDialogOpen] = useState(false);
  const [outcomeData, setOutcomeData] = useState({ actualPurchasePrice: "", actualSalePrice: "", actualReconCost: "" });
  const [refreshingRegional, setRefreshingRegional] = useState(false);
  const [refreshingRecalls, setRefreshingRecalls] = useState(false);
  const [updatingMileage, setUpdatingMileage] = useState(false);
  const [mileageInput, setMileageInput] = useState<string>("");

  const handleRefreshRecalls = async () => {
    if (!detailLead?.id) return;
    setRefreshingRecalls(true);
    try {
      const res = await fetch(`/api/leads/${detailLead.id}/refresh-recalls`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        toast({ title: "Recall data updated", description: data.message });
        queryClient.invalidateQueries({ queryKey: ["/api/scrapes", scrapeId, "leads"] });
      } else {
        toast({ title: "Recall refresh failed", description: data.error || "Unknown error", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Recall refresh failed", description: err.message, variant: "destructive" });
    } finally {
      setRefreshingRecalls(false);
    }
  };

  const handleRefreshRegional = async () => {
    if (!detailLead?.id) return;
    setRefreshingRegional(true);
    try {
      const res = await fetch(`/api/leads/${detailLead.id}/refresh-regional`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        toast({ title: "Regional data updated", description: data.message });
        queryClient.invalidateQueries({ queryKey: ["/api/scrapes", scrapeId, "leads"] });
      } else {
        toast({ title: "Refresh failed", description: data.error || "Unknown error", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Refresh failed", description: err.message, variant: "destructive" });
    } finally {
      setRefreshingRegional(false);
    }
  };

  const handleUpdateMileage = async () => {
    if (!detailLead?.id || !mileageInput) return;
    const miles = parseInt(mileageInput.replace(/[^0-9]/g, ""));
    if (isNaN(miles) || miles < 100 || miles > 500000) {
      toast({ title: "Invalid mileage", description: "Enter a value between 100 and 500,000", variant: "destructive" });
      return;
    }
    setUpdatingMileage(true);
    try {
      const res = await fetch(`/api/leads/${detailLead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mileage: miles, mileageEstimated: 0, estimatedMileage: null }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Update failed");
      }
      toast({ title: "Mileage updated", description: `Set to ${miles.toLocaleString()} miles` });
      // Invalidate all scrape lead queries
      queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
      // Also invalidate dashboard/sentinel feed
      queryClient.invalidateQueries({ queryKey: ["/api/arbitrage-report/data"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
      setMileageInput("");
    } catch (err: any) {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    } finally {
      setUpdatingMileage(false);
    }
  };

  const recordOutcomeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/leads/${detailLead?.id}/outcome`, {
        actualPurchasePrice: Number(outcomeData.actualPurchasePrice),
        actualSalePrice: Number(outcomeData.actualSalePrice),
        actualReconCost: Number(outcomeData.actualReconCost),
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Outcome recorded", description: "MMR calibration data saved." });
      setOutcomeDialogOpen(false);
      setOutcomeData({ actualPurchasePrice: "", actualSalePrice: "", actualReconCost: "" });
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to record outcome", description: error.message, variant: "destructive" });
    },
  });

  const { data: leads = [], isLoading } = useQuery<Lead[]>({
    queryKey: ["/api/scrapes", scrapeId, "leads"],
    enabled: !!scrapeId,
  });

  const exportMutation = useMutation({
    mutationFn: async (leadIds: number[]) => {
      const res = await apiRequest("POST", "/api/sheets/export", { leadIds });
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: `${data.leadsExported} leads exported`,
        description: "Opening Google Sheet...",
      });
      setSelectedIds(new Set());
      window.open(data.spreadsheetUrl, "_blank");
    },
    onError: (error: Error) => {
      toast({
        title: "Export failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const sendSmsMutation = useMutation({
    mutationFn: async (payload: { leadId: number; leadType: string; phoneNumber: string; message: string }) => {
      const res = await apiRequest("POST", "/api/sms/send", payload);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "SMS sent successfully" });
      setSmsDialogLead(null);
      setSmsMessage("");
    },
    onError: (error: Error) => {
      toast({ title: "SMS failed", description: error.message, variant: "destructive" });
    },
  });

  const sendBulkSmsMutation = useMutation({
    mutationFn: async (payload: { leads: { id: number; phoneNumber: string }[]; message: string; leadType: string }) => {
      const res = await apiRequest("POST", "/api/sms/send-bulk", payload);
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: `Bulk SMS sent`, description: `${data.sent || 0} messages sent` });
      setBulkSmsOpen(false);
      setBulkSmsMessage("");
      setSelectedIds(new Set());
    },
    onError: (error: Error) => {
      toast({ title: "Bulk SMS failed", description: error.message, variant: "destructive" });
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async (leadId: number) => {
      setPromotingId(leadId);
      const res = await apiRequest("POST", `/api/leads/${leadId}/promote-to-command`);
      return res.json();
    },
    onSuccess: (_data, leadId) => {
      setPromotingId(null);
      setPromotedIds((prev) => new Set([...prev, leadId]));
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
      queryClient.invalidateQueries({ queryKey: ["/api/triage"] });
      toast({
        title: "Imported to Command Central",
        description: "AI motivation scan + NHTSA recall check running in background.",
      });
    },
    onError: (error: Error) => {
      setPromotingId(null);
      toast({ title: "Import failed", description: error.message, variant: "destructive" });
    },
  });

  const openSmsDialog = (lead: Lead) => {
    const source = lead.source === "facebook" ? "Facebook Marketplace" : lead.source === "craigslist" ? "Craigslist" : lead.source || "online";
    setSmsMessage(`Hi, I saw your listing for ${lead.title} on ${source}. Is it still available?`);
    setSmsDialogLead(lead);
  };

  const openBulkSmsDialog = () => {
    setBulkSmsMessage("Hi, I saw your listing online. Is it still available? I'm interested in purchasing.");
    setBulkSmsOpen(true);
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedIds.size === leads.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(leads.map((l) => l.id)));
    }
  };

  const selectAllHot = () => {
    const hotIds = leads.filter((l) => l.isHot === 1).map((l) => l.id);
    setSelectedIds(new Set(hotIds));
  };

  if (!scrapeId) return null;

  const hotLeads = leads.filter((l) => l.isHot === 1);
  const regularLeads = leads.filter((l) => l.isHot === 0);
  const allSelected = leads.length > 0 && selectedIds.size === leads.length;

  const selectedLeadsWithPhone = leads
    .filter((l) => selectedIds.has(l.id) && l.dealerPhone)
    .map((l) => ({ id: l.id, phoneNumber: l.dealerPhone! }));

  if (detailLead) {
    return (
      <Card className="flex flex-col h-full" data-testid="lead-detail-panel">
        <div className="flex items-center gap-2 px-4 py-3 border-b">
          <Button size="icon" variant="ghost" onClick={() => setDetailLead(null)} data-testid="button-back-to-leads">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <span className="text-sm font-medium truncate flex-1">Lead Details</span>
          <Button size="icon" variant="ghost" onClick={onClose} data-testid="button-close-detail">
            <X className="w-4 h-4" />
          </Button>
        </div>
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {detailLead.isHot === 1 && <Flame className="w-4 h-4 text-amber-400 shrink-0" />}
                <h3 className="text-base font-semibold">{detailLead.title}</h3>
                {detailLead.motivationScore != null && detailLead.motivationScore > 85 && (
                  <Badge className="bg-emerald-600 text-white text-xs shrink-0" data-testid="badge-high-intent">
                    <Zap className="w-3 h-3 mr-1" />
                    High Intent
                  </Badge>
                )}
              </div>
              <span data-testid="text-detail-price" className="text-xl font-bold text-primary block">
                {formatPrice(detailLead.price)}
              </span>
            </div>

            {detailLead.dealScore != null && (
              <DealIntelCard lead={detailLead} breakdown={detailLead.dealScoreBreakdown} />
            )}

            {detailLead.motivationScore != null && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Motivation Score</span>
                <MotivationBar score={detailLead.motivationScore} />
              </div>
            )}

            {detailMmr && (
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-primary" />
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">MMR Valuation</span>
                  </div>
                  {detailMmr.verdictLabel && (
                    <span className={`text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded border ${
                      detailMmr.verdict === "snipe" ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" :
                      detailMmr.verdict === "good"  ? "bg-blue-500/20 text-blue-300 border-blue-500/30" :
                      detailMmr.verdict === "fair"  ? "bg-amber-500/20 text-amber-300 border-amber-500/30" :
                      "bg-red-500/20 text-red-400 border-red-500/30"
                    }`}>
                      {detailMmr.verdictLabel}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-background/60 p-2 space-y-0.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">MMR Wholesale</div>
                    <div className="text-base font-bold font-mono text-primary">${detailMmr.mmr.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">{detailMmr.low.toLocaleString()} – {detailMmr.high.toLocaleString()}</div>
                  </div>
                  <div className="rounded bg-background/60 p-2 space-y-0.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Est. Retail</div>
                    <div className="text-base font-bold font-mono text-emerald-400">${detailMmr.retail.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">Dealer ask</div>
                  </div>
                  <div className="rounded bg-background/60 p-2 space-y-0.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Asking Price</div>
                    <div className="text-base font-bold font-mono text-foreground">{detailLead.price ? `$${detailLead.price.toLocaleString()}` : "N/A"}</div>
                    <div className="text-[10px] text-muted-foreground">Listed</div>
                  </div>
                </div>

                {(detailLead as any).mileageEstimated === 1 && (
                  <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-amber-300">Mileage Estimated</p>
                        <p className="text-[10px] text-muted-foreground">
                          No mileage found in listing — estimated at{" "}
                          <span className="text-amber-400 font-mono">
                            ~{((detailLead as any).estimatedMileage || 0).toLocaleString()}
                          </span>{" "}
                          based on vehicle age. MMR uses segment average (no deviation penalty).
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Input
                          type="number"
                          placeholder="Enter actual mileage"
                          value={mileageInput}
                          onChange={e => setMileageInput(e.target.value)}
                          className="h-9 text-sm pr-12"
                          inputMode="numeric"
                          onKeyDown={e => { if (e.key === "Enter") handleUpdateMileage(); }}
                          data-testid="input-actual-mileage"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">mi</span>
                      </div>
                      <Button
                        size="sm"
                        onClick={handleUpdateMileage}
                        disabled={updatingMileage || !mileageInput}
                        className="h-9 shrink-0"
                        data-testid="button-update-mileage"
                      >
                        {updatingMileage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Update"}
                      </Button>
                    </div>
                    <p className="text-[10px] text-muted-foreground italic">
                      Update with actual mileage from the listing or inspection for accurate valuation.
                    </p>
                  </div>
                )}

                {(detailLead as any).mmrAtTimeOfLead && (
                  <div className="border border-primary/10 rounded p-2 space-y-1.5 bg-background/40">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">MMR Snapshot Comparison</div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="text-[10px] text-muted-foreground">At Time of Lead</div>
                        <div className="font-mono font-bold text-muted-foreground">${(detailLead as any).mmrAtTimeOfLead.toLocaleString()}</div>
                        <div className="text-[10px] text-muted-foreground">Wholesale</div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-[10px] text-muted-foreground">Current Live</div>
                        <div className="font-mono font-bold text-primary">${detailMmr.mmr.toLocaleString()}</div>
                        <div className="text-[10px] text-muted-foreground">Wholesale</div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-[10px] text-muted-foreground">Market Drift</div>
                        <div className={`font-mono font-bold ${
                          detailMmr.mmr > (detailLead as any).mmrAtTimeOfLead ? "text-emerald-400" :
                          detailMmr.mmr < (detailLead as any).mmrAtTimeOfLead ? "text-red-400" : "text-muted-foreground"
                        }`}>
                          {detailMmr.mmr === (detailLead as any).mmrAtTimeOfLead ? "No change" :
                            detailMmr.mmr > (detailLead as any).mmrAtTimeOfLead
                              ? `↑ $${(detailMmr.mmr - (detailLead as any).mmrAtTimeOfLead).toLocaleString()}`
                              : `↓ $${((detailLead as any).mmrAtTimeOfLead - detailMmr.mmr).toLocaleString()}`
                          }
                        </div>
                        <div className="text-[10px] text-muted-foreground">Since scraped</div>
                      </div>
                    </div>
                    {Math.abs(detailMmr.mmr - (detailLead as any).mmrAtTimeOfLead) > (detailLead as any).mmrAtTimeOfLead * 0.05 && (
                      <div className={`text-[10px] italic pt-1 border-t border-primary/10 ${
                        detailMmr.mmr > (detailLead as any).mmrAtTimeOfLead ? "text-emerald-400" : "text-amber-400"
                      }`}>
                        {detailMmr.mmr > (detailLead as any).mmrAtTimeOfLead
                          ? "⬆ Market has appreciated since this lead was found — act soon"
                          : "⬇ Market has softened since this lead was found — negotiate harder"
                        }
                      </div>
                    )}
                  </div>
                )}

                {detailMmr && (detailMmr.conditionGrade !== 3.0 || detailMmr.regionalMultiplier !== 1.0 || detailMmr.daysOnMarketPenalty > 0) && (
                  <div className="flex items-center gap-3 flex-wrap text-[10px] text-muted-foreground border-t border-primary/10 pt-2">
                    <span className="uppercase tracking-wider font-medium">Adjustments:</span>
                    {detailMmr.conditionGrade !== 3.0 && (
                      <span className={detailMmr.conditionGrade >= 4.0 ? "text-emerald-400" : detailMmr.conditionGrade <= 2.2 ? "text-red-400" : "text-amber-400"}>
                        Condition {detailMmr.conditionGrade.toFixed(1)}/5.0
                      </span>
                    )}
                    {detailMmr.regionalMultiplier !== 1.0 && (
                      <span className={detailMmr.regionalMultiplier > 1.0 ? "text-emerald-400" : "text-red-400"}>
                        Region {detailMmr.regionalMultiplier > 1.0 ? "+" : ""}{Math.round((detailMmr.regionalMultiplier - 1) * 100)}%
                      </span>
                    )}
                    {detailMmr.daysOnMarketPenalty > 0 && (
                      <span className="text-red-400">DOM -{detailMmr.daysOnMarketPenalty}%</span>
                    )}
                  </div>
                )}

                {detailMmr?.usedLiveRegional && (
                  <div className="flex items-center gap-2 text-[10px] text-emerald-400 border-t border-primary/10 pt-1.5">
                    <MapPin className="w-3 h-3" />
                    <span>
                      MMR anchored to live regional data
                      {detailMmr.regionalZip && ` · ZIP ${detailMmr.regionalZip}`}
                      {detailMmr.regionalConfidence > 0 && ` · ${detailMmr.regionalConfidence}% confidence`}
                    </span>
                  </div>
                )}
                {detailMmr && !detailMmr.usedLiveRegional && (
                  <div className="text-[10px] text-muted-foreground border-t border-primary/10 pt-1.5 flex items-center gap-1">
                    <span>Using static regional model</span>
                    {(detailLead as any).zipCode && (
                      <span className="text-primary">— click Refresh below for live ZIP data</span>
                    )}
                  </div>
                )}

                {detailLead.price && detailMmr.gap !== 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        {detailMmr.gap > 0 ? "Below retail" : "Above retail"}
                      </span>
                      <span className={`font-semibold ${detailMmr.gap > 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {detailMmr.gap > 0 ? "−" : "+"}${Math.abs(detailMmr.gap).toLocaleString()} ({Math.abs(detailMmr.gapPct).toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${detailMmr.gap > 0 ? "bg-emerald-500" : "bg-red-500"}`}
                        style={{ width: `${Math.min(100, Math.abs(detailMmr.gapPct) * 3)}%` }}
                      />
                    </div>
                  </div>
                )}

                {(detailLead as any).priceDropCount > 0 && (
                  <div className="space-y-1.5 border-t border-primary/10 pt-2">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="w-3.5 h-3.5 text-purple-400" />
                      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Price History</span>
                      <span className="text-xs text-purple-300 font-bold ml-auto">
                        {(detailLead as any).priceDropCount} drop{(detailLead as any).priceDropCount > 1 ? "s" : ""} detected
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Original ask:</span>
                      <span className="font-mono line-through text-muted-foreground">${(detailLead as any).originalPrice?.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Current ask:</span>
                      <span className="font-mono text-foreground font-bold">${detailLead.price?.toLocaleString()}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Total dropped:</span>
                      <span className="font-mono text-purple-300 font-bold">
                        -${((detailLead as any).originalPrice - (detailLead.price ?? 0))?.toLocaleString()} ({(detailLead as any).priceDropPct}% off ask)
                      </span>
                    </div>
                    <div className="text-[10px] text-purple-300/70 italic">
                      ⚡ Repeated price drops indicate a motivated seller — prioritize contact
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Regional Market Data Card */}
            <div className={`rounded border p-2.5 space-y-2 ${
              (detailLead as any).regionalConfidence >= 60
                ? "border-emerald-500/20 bg-emerald-500/5"
                : (detailLead as any).regionalConfidence >= 30
                ? "border-blue-500/20 bg-blue-500/5"
                : "border-border bg-muted/10"
            }`} data-testid="card-regional-market">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Regional Market
                    {(detailLead as any).zipCode && (
                      <span className="ml-1 normal-case font-normal text-primary"> · ZIP {(detailLead as any).zipCode}</span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {(detailLead as any).regionalConfidence > 0 && (
                    <span className={`text-[10px] font-medium ${
                      (detailLead as any).regionalConfidence >= 60 ? "text-emerald-400"
                      : (detailLead as any).regionalConfidence >= 30 ? "text-blue-400"
                      : "text-muted-foreground"
                    }`}>{(detailLead as any).regionalConfidence}% confidence</span>
                  )}
                  <button
                    onClick={handleRefreshRegional}
                    disabled={refreshingRegional}
                    className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                    data-testid="button-refresh-regional"
                  >
                    {refreshingRegional ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                    {refreshingRegional ? "Refreshing..." : "Refresh"}
                  </button>
                </div>
              </div>

              {(detailLead as any).regionalMarketValue ? (
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Regional Wholesale</div>
                    <div className="text-sm font-bold font-mono text-primary">${(detailLead as any).regionalMarketValue.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">{(detailLead as any).zipCode || "FL market"}</div>
                  </div>
                  {(detailLead as any).regionalRetailValue && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Regional Retail</div>
                      <div className="text-sm font-bold font-mono text-emerald-400">${(detailLead as any).regionalRetailValue.toLocaleString()}</div>
                    </div>
                  )}
                  {(detailLead as any).regionalTradeIn && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Trade-In</div>
                      <div className="text-sm font-bold font-mono text-amber-400">${(detailLead as any).regionalTradeIn.toLocaleString()}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground text-center py-1">
                  {(detailLead as any).zipCode
                    ? "No regional data — click Refresh to fetch live ZIP data"
                    : "No ZIP code found for this listing"}
                </div>
              )}

              {(detailLead as any).regionalCompsCount > 0 && (
                <div className="grid grid-cols-3 gap-2 text-center border-t border-white/10 pt-2">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Active Listings</div>
                    <div className={`text-sm font-bold font-mono ${
                      (detailLead as any).regionalCompsCount <= 5 ? "text-emerald-400"
                      : (detailLead as any).regionalCompsCount <= 15 ? "text-amber-400"
                      : "text-red-400"
                    }`}>{(detailLead as any).regionalCompsCount}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {(detailLead as any).regionalCompsCount <= 5 ? "Low supply" : (detailLead as any).regionalCompsCount <= 15 ? "Normal" : "High supply"}
                    </div>
                  </div>
                  {(detailLead as any).regionalAvgDOM && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Avg Days Listed</div>
                      <div className={`text-sm font-bold font-mono ${
                        (detailLead as any).regionalAvgDOM <= 20 ? "text-emerald-400"
                        : (detailLead as any).regionalAvgDOM <= 40 ? "text-amber-400"
                        : "text-red-400"
                      }`}>{(detailLead as any).regionalAvgDOM}d</div>
                      <div className="text-[10px] text-muted-foreground">real DOM</div>
                    </div>
                  )}
                  {(detailLead as any).regionalAvgPrice && (
                    <div>
                      <div className="text-[10px] text-muted-foreground">Avg Ask Price</div>
                      <div className="text-sm font-bold font-mono text-foreground">${(detailLead as any).regionalAvgPrice.toLocaleString()}</div>
                      <div className="text-[10px] text-muted-foreground">active listings</div>
                    </div>
                  )}
                </div>
              )}

              {(detailLead as any).regionalMarketDaysSupply && (
                <div className={`flex items-center justify-between text-xs border-t border-white/10 pt-1.5 ${
                  (detailLead as any).regionalMarketDaysSupply <= 30 ? "text-emerald-400"
                  : (detailLead as any).regionalMarketDaysSupply <= 60 ? "text-amber-400"
                  : "text-red-400"
                }`}>
                  <span>Market Days Supply:</span>
                  <span className="font-bold font-mono">
                    {(detailLead as any).regionalMarketDaysSupply} days
                    <span className="font-normal text-muted-foreground ml-1">
                      {(detailLead as any).regionalMarketDaysSupply <= 30 ? "· scarce — flip fast"
                       : (detailLead as any).regionalMarketDaysSupply <= 60 ? "· normal market"
                       : "· oversupplied — negotiate hard"}
                    </span>
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[10px] text-muted-foreground border-t border-white/10 pt-1">
                <span>Source: {
                  (detailLead as any).regionalDataSource === "vinaudit_zip" ? "VinAudit (ZIP-adjusted)"
                  : (detailLead as any).regionalDataSource?.includes("autodev") ? "Auto.dev live listings"
                  : (detailLead as any).regionalDataSource?.includes("derived") ? "Derived from listings"
                  : "Static table estimate"
                }</span>
                {(detailLead as any).regionalDataFetchedAt && (
                  <span>Updated {new Date((detailLead as any).regionalDataFetchedAt).toLocaleDateString()}</span>
                )}
              </div>
            </div>

            {/* Recall & Safety Card */}
            <RecallCard
              recallCount={(detailLead as any).recallCount || 0}
              recallOpenCount={(detailLead as any).recallOpenCount || 0}
              recallCriticalCount={(detailLead as any).recallCriticalCount || 0}
              recallCompletedCount={(detailLead as any).recallCompletedCount || 0}
              recallSummary={(detailLead as any).recallSummary}
              recallCheckedAt={(detailLead as any).recallCheckedAt}
              recallMmrImpact={(detailLead as any).recallMmrImpact || 0}
              hasCriticalRecall={(detailLead as any).hasCriticalRecall === 1}
              onRefresh={handleRefreshRecalls}
              refreshing={refreshingRecalls}
            />

            {comps && comps.count >= 2 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-primary" />
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Market Comps ({comps.count} similar listings)
                  </span>
                </div>
                <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded bg-background/60 p-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Avg Ask</div>
                      <div className="text-sm font-bold font-mono text-foreground">${comps.avgPrice.toLocaleString()}</div>
                    </div>
                    <div className="rounded bg-background/60 p-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Lowest</div>
                      <div className="text-sm font-bold font-mono text-emerald-400">${comps.minPrice.toLocaleString()}</div>
                    </div>
                    <div className="rounded bg-background/60 p-2 space-y-0.5">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Highest</div>
                      <div className="text-sm font-bold font-mono text-red-400">${comps.maxPrice.toLocaleString()}</div>
                    </div>
                  </div>
                  {detailLead.price && comps.avgPrice && (
                    <div className="flex items-center justify-between text-xs border-t border-primary/10 pt-2">
                      <span className="text-muted-foreground">This listing vs avg:</span>
                      <span className={`font-bold ${detailLead.price < comps.avgPrice ? "text-emerald-400" : "text-red-400"}`}>
                        {detailLead.price < comps.avgPrice
                          ? `$${(comps.avgPrice - detailLead.price).toLocaleString()} below market avg`
                          : `$${(detailLead.price - comps.avgPrice).toLocaleString()} above market avg`}
                      </span>
                    </div>
                  )}
                  <div className="space-y-1 border-t border-primary/10 pt-2">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Recent Comps</div>
                    {comps.comps.slice(0, 4).map((comp) => (
                      <div key={comp.id} className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground truncate flex-1 mr-2">
                          {comp.year} · {comp.mileage?.toLocaleString()} mi · {comp.source}
                        </span>
                        <span className="font-mono font-bold shrink-0">${comp.price.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {dealCalc && (
              <div className="space-y-3">
                {/* Verdict banner */}
                <div className={`rounded-lg border p-3 ${dealCalc.verdictBg}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-lg font-black ${dealCalc.verdictText}`}>{dealCalc.verdict}</span>
                    <span className={`text-sm font-bold font-mono ${dealCalc.verdictText}`}>
                      {dealCalc.gapPct >= 0 ? `+${dealCalc.gapPct}% below MMR` : `${dealCalc.gapPct}% above MMR`}
                    </span>
                  </div>
                </div>

                {/* 4-number decision grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded border border-border bg-muted/10 p-2.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Asking Price</div>
                    <div className="text-lg font-bold font-mono text-foreground">${dealCalc.asking.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">Seller asking</div>
                  </div>
                  <div className="rounded border border-primary/30 bg-primary/5 p-2.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">MMR Wholesale</div>
                    <div className="text-lg font-bold font-mono text-primary">${dealCalc.mmrWholesale.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">Auction value</div>
                  </div>
                  <div className="rounded border border-amber-500/30 bg-amber-500/5 p-2.5">
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Your Max Bid</div>
                    <div className="text-lg font-bold font-mono text-amber-400">${dealCalc.maxBid.toLocaleString()}</div>
                    <div className="text-[10px] text-muted-foreground">After costs + $1,500 profit</div>
                  </div>
                  <div className={`rounded border p-2.5 ${dealCalc.gap >= 0 ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/30 bg-red-500/5"}`}>
                    <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Deal Gap</div>
                    <div className={`text-lg font-bold font-mono ${dealCalc.gap >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {dealCalc.gap >= 0 ? "+" : ""}${Math.abs(dealCalc.gap).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {dealCalc.gap >= 0 ? "Below wholesale" : "Above wholesale"}
                    </div>
                  </div>
                </div>

                {/* Cost breakdown */}
                <div className="rounded border border-border bg-muted/5 p-2.5 space-y-1.5">
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Your Numbers (Private Seller)</p>
                  {[
                    { label: "Transport",     val: dealCalc.TRANSPORT },
                    { label: "Recon Est.",    val: dealCalc.RECON },
                    { label: "Target Profit", val: dealCalc.TARGET_PROFIT },
                  ].map(item => (
                    <div key={item.label} className="flex justify-between text-xs">
                      <span className="text-muted-foreground">{item.label}</span>
                      <span className="font-mono">${item.val.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-xs border-t border-border pt-1.5">
                    <span className="text-muted-foreground">Net Profit at Asking</span>
                    <span className={`font-mono font-bold ${
                      dealCalc.netProfit >= dealCalc.TARGET_PROFIT ? "text-emerald-400" :
                      dealCalc.netProfit >= 0 ? "text-amber-400" : "text-red-400"
                    }`}>
                      {dealCalc.netProfit >= 0 ? "+" : ""}${dealCalc.netProfit.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Negotiate guidance */}
                {dealCalc.overUnder > 0 && (
                  <div className="rounded border border-amber-500/20 bg-amber-500/5 p-2.5 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="text-xs">
                      <span className="text-amber-300 font-medium">${dealCalc.overUnder.toLocaleString()} over your max bid. </span>
                      <span className="text-muted-foreground">Negotiate to ${dealCalc.maxBid.toLocaleString()} or below to hit your $1,500 target.</span>
                    </div>
                  </div>
                )}
                {dealCalc.overUnder <= 0 && dealCalc.asking > 0 && (
                  <div className="rounded border border-emerald-500/20 bg-emerald-500/5 p-2.5 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="text-xs text-emerald-300">
                      Asking price is within your max bid. You have ${Math.abs(dealCalc.overUnder).toLocaleString()} of negotiation room.
                    </div>
                  </div>
                )}
              </div>
            )}

            {!dealCalc && detailLead?.price && (
              <div className="rounded border border-border bg-muted/10 p-3 text-xs text-muted-foreground text-center">
                MMR data not available for this vehicle.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-sm">
              {detailLead.year && (
                <div>
                  <span className="text-xs text-muted-foreground block">Year</span>
                  <span>{detailLead.year}</span>
                </div>
              )}
              {detailLead.make && (
                <div>
                  <span className="text-xs text-muted-foreground block">Make</span>
                  <span>{detailLead.make}</span>
                </div>
              )}
              {detailLead.model && (
                <div>
                  <span className="text-xs text-muted-foreground block">Model</span>
                  <span>{detailLead.model}</span>
                </div>
              )}
              {detailLead.mileage && (
                <div>
                  <span className="text-xs text-muted-foreground block">Mileage</span>
                  <span>
                    {(detailLead as any).mileageEstimated === 1 ? "~" : ""}
                    {formatMileage(detailLead.mileage)}
                    {(detailLead as any).mileageEstimated === 1 && (
                      <span className="text-amber-400 text-[10px] ml-1">(est.)</span>
                    )}
                  </span>
                </div>
              )}
              {detailLead.transmission && (
                <div>
                  <span className="text-xs text-muted-foreground block">Transmission</span>
                  <span>{detailLead.transmission}</span>
                </div>
              )}
              {detailLead.driveType && (
                <div>
                  <span className="text-xs text-muted-foreground block">Drive Type</span>
                  <span>{detailLead.driveType}</span>
                </div>
              )}
              {detailLead.exteriorColor && (
                <div>
                  <span className="text-xs text-muted-foreground block">Exterior</span>
                  <span>{detailLead.exteriorColor}</span>
                </div>
              )}
              {detailLead.engine && (
                <div>
                  <span className="text-xs text-muted-foreground block">Engine</span>
                  <span>{detailLead.engine}</span>
                </div>
              )}
              {detailLead.vin && (
                <div className="col-span-2">
                  <span className="text-xs text-muted-foreground block">VIN</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm tracking-wider">{detailLead.vin}</span>
                    <button
                      onClick={() => { navigator.clipboard.writeText(detailLead.vin!); toast({ title: "VIN copied" }); }}
                      className="text-[10px] text-yellow-400 hover:underline"
                      data-testid="button-copy-vin"
                    >
                      Copy
                    </button>
                    <a
                      href={`https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${detailLead.vin}?format=json`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                    >
                      Decode <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            {detailLead.dealerName && (
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Seller</span>
                <div className="text-sm space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                    {detailLead.dealerName}
                  </div>
                  {detailLead.dealerPhone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                      {detailLead.dealerPhone}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap">
              {detailLead.listingUrl && (
                <a
                  href={detailLead.listingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-primary hover:text-primary/80"
                  data-testid="link-detail-listing"
                >
                  View Original Listing
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => sendToAppraisal(detailLead)}
                data-testid="button-send-to-appraisal"
                className="text-xs text-yellow-400"
              >
                <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                Send to Appraiser
              </Button>
              {detailLead.dealerPhone && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openSmsDialog(detailLead)}
                  data-testid="button-text-seller-detail"
                  className="text-xs"
                >
                  <MessageSquare className="w-3.5 h-3.5 mr-1.5" />
                  Text Seller
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setOutcomeDialogOpen(true)}
                data-testid="button-record-outcome"
                className="text-xs"
              >
                <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
                Record Outcome
              </Button>
            </div>

            {(detailLead.aiReasoning || detailLead.motivationScore != null) && (
              <div className="space-y-2" data-testid="ai-insights-section">
                <div className="flex items-center gap-2">
                  <Brain className="w-4 h-4 text-primary" />
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">AI Auditor Insights</span>
                  {detailLead.agentStatus && <AgentStatusBadge status={detailLead.agentStatus} />}
                </div>
                <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
                  <p className="text-sm leading-relaxed" data-testid="text-ai-reasoning">
                    {detailLead.aiReasoning || (
                      detailLead.motivationScore != null
                        ? `Motivation score: ${detailLead.motivationScore}/100. ${detailLead.motivationScore > 85 ? "This seller shows strong signals of urgency — likely a high-intent lead worth prioritizing." : detailLead.motivationScore >= 50 ? "Moderate motivation detected. Worth monitoring for price drops or updated listing language." : "Low motivation signals. This listing appears to be a standard post without urgency indicators."}`
                        : "No AI analysis available for this lead."
                    )}
                  </p>
                </div>
              </div>
            )}

            <NotesSection leadId={detailLead.id} />
          </div>
        </ScrollArea>

        <Dialog open={!!smsDialogLead} onOpenChange={(open) => { if (!open) setSmsDialogLead(null); }}>
          <DialogContent data-testid="sms-dialog">
            <DialogHeader>
              <DialogTitle>Text Seller</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Phone Number</label>
                <Input
                  value={smsDialogLead?.dealerPhone || ""}
                  readOnly
                  className="text-sm"
                  data-testid="input-sms-phone"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Message</label>
                <Textarea
                  value={smsMessage}
                  onChange={(e) => setSmsMessage(e.target.value)}
                  className="text-sm"
                  data-testid="input-sms-message"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                onClick={() => {
                  if (smsDialogLead?.dealerPhone) {
                    sendSmsMutation.mutate({
                      leadId: smsDialogLead.id,
                      leadType: "regular",
                      phoneNumber: smsDialogLead.dealerPhone,
                      message: smsMessage,
                    });
                  }
                }}
                disabled={!smsMessage.trim() || sendSmsMutation.isPending}
                data-testid="button-send-sms"
              >
                {sendSmsMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                )}
                Send SMS
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={outcomeDialogOpen} onOpenChange={setOutcomeDialogOpen}>
          <DialogContent data-testid="dialog-record-outcome">
            <DialogHeader>
              <DialogTitle>Record Deal Outcome</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 pt-2">
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Actual Purchase Price</label>
                <Input
                  type="number"
                  placeholder="What you paid"
                  value={outcomeData.actualPurchasePrice}
                  onChange={e => setOutcomeData(d => ({ ...d, actualPurchasePrice: e.target.value }))}
                  className="text-sm"
                  data-testid="input-outcome-purchase"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Actual Sale Price</label>
                <Input
                  type="number"
                  placeholder="What you sold it for"
                  value={outcomeData.actualSalePrice}
                  onChange={e => setOutcomeData(d => ({ ...d, actualSalePrice: e.target.value }))}
                  className="text-sm"
                  data-testid="input-outcome-sale"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground block mb-1">Actual Recon Cost</label>
                <Input
                  type="number"
                  placeholder="Total spent on repairs/detail"
                  value={outcomeData.actualReconCost}
                  onChange={e => setOutcomeData(d => ({ ...d, actualReconCost: e.target.value }))}
                  className="text-sm"
                  data-testid="input-outcome-recon"
                />
              </div>
              {outcomeData.actualPurchasePrice && outcomeData.actualSalePrice && outcomeData.actualReconCost && (
                <div className="rounded-md bg-primary/5 border border-primary/20 p-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Est. Net Profit:</span>
                    <span className={`font-bold font-mono ${
                      (Number(outcomeData.actualSalePrice) - Number(outcomeData.actualPurchasePrice) - Number(outcomeData.actualReconCost)) >= 0
                        ? "text-emerald-400" : "text-red-400"
                    }`}>
                      ${(Number(outcomeData.actualSalePrice) - Number(outcomeData.actualPurchasePrice) - Number(outcomeData.actualReconCost)).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
              <Button
                className="w-full"
                disabled={!outcomeData.actualPurchasePrice || !outcomeData.actualSalePrice || recordOutcomeMutation.isPending}
                onClick={() => recordOutcomeMutation.mutate()}
                data-testid="button-save-outcome"
              >
                {recordOutcomeMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />}
                Save Outcome
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col h-full" data-testid="leads-panel">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b">
        <div className="flex items-center gap-2 min-w-0">
          <Car className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-medium truncate">
            Leads from {targetArea}
          </span>
          {leads.length > 0 && (
            <Badge variant="secondary" className="shrink-0">{leads.length}</Badge>
          )}
        </div>
        <Button
          size="icon"
          variant="ghost"
          onClick={onClose}
          data-testid="button-close-leads"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      {leads.length > 0 && (
        <div className="flex items-center gap-2 px-4 py-2 border-b flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={selectAll}
            data-testid="button-select-all"
          >
            <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
            {allSelected ? "Deselect All" : "Select All"}
          </Button>
          {hotLeads.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={selectAllHot}
              data-testid="button-select-hot"
            >
              <Flame className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
              Select HOT ({hotLeads.length})
            </Button>
          )}
          {selectedIds.size > 0 && (
            <>
              <Button
                size="sm"
                variant="default"
                onClick={() => exportMutation.mutate(Array.from(selectedIds))}
                disabled={exportMutation.isPending}
                data-testid="button-export-sheet"
              >
                {exportMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                )}
                Add to Sheet ({selectedIds.size})
              </Button>
              {selectedLeadsWithPhone.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openBulkSmsDialog}
                  data-testid="button-bulk-text"
                >
                  <MessageSquare className="w-3.5 h-3.5 mr-1.5" />
                  Text Selected ({selectedLeadsWithPhone.length})
                </Button>
              )}
            </>
          )}
        </div>
      )}

      <ScrollArea className="flex-1 min-h-0">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-28 w-full rounded-md" />
            ))}
          </div>
        ) : leads.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <Car className="w-10 h-10 mb-3 opacity-40" />
            <p className="text-sm">No leads found for this scrape</p>
            <p className="text-xs mt-1">Try a different area or wider radius</p>
          </div>
        ) : (
          <div className="p-3 space-y-2">
            {hotLeads.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 px-1 pt-1">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-xs font-medium uppercase tracking-wider text-amber-400">
                    Hot Leads ({hotLeads.length})
                  </span>
                </div>
                {hotLeads.map((lead) => (
                  <LeadCard
                    key={lead.id}
                    lead={lead}
                    selected={selectedIds.has(lead.id)}
                    onToggle={() => toggleSelect(lead.id)}
                    onClick={() => setDetailLead(lead)}
                    onSendToAppraisal={() => sendToAppraisal(lead)}
                    onTextSeller={() => openSmsDialog(lead)}
                    onPromote={() => promoteMutation.mutate(lead.id)}
                    isPromoting={promotingId === lead.id}
                    isPromoted={promotedIds.has(lead.id)}
                  />
                ))}
              </div>
            )}

            {regularLeads.length > 0 && (
              <div className="space-y-2">
                {hotLeads.length > 0 && (
                  <div className="flex items-center gap-2 px-1 pt-2">
                    <Car className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Other Listings ({regularLeads.length})
                    </span>
                  </div>
                )}
                {regularLeads.map((lead) => (
                  <LeadCard
                    key={lead.id}
                    lead={lead}
                    selected={selectedIds.has(lead.id)}
                    onToggle={() => toggleSelect(lead.id)}
                    onClick={() => setDetailLead(lead)}
                    onSendToAppraisal={() => sendToAppraisal(lead)}
                    onTextSeller={() => openSmsDialog(lead)}
                    onPromote={() => promoteMutation.mutate(lead.id)}
                    isPromoting={promotingId === lead.id}
                    isPromoted={promotedIds.has(lead.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      <Dialog open={!!smsDialogLead} onOpenChange={(open) => { if (!open) setSmsDialogLead(null); }}>
        <DialogContent data-testid="sms-dialog">
          <DialogHeader>
            <DialogTitle>Text Seller</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Phone Number</label>
              <Input
                value={smsDialogLead?.dealerPhone || ""}
                readOnly
                className="text-sm"
                data-testid="input-sms-phone"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Message</label>
              <Textarea
                value={smsMessage}
                onChange={(e) => setSmsMessage(e.target.value)}
                className="text-sm"
                data-testid="input-sms-message"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => {
                if (smsDialogLead?.dealerPhone) {
                  sendSmsMutation.mutate({
                    leadId: smsDialogLead.id,
                    leadType: "regular",
                    phoneNumber: smsDialogLead.dealerPhone,
                    message: smsMessage,
                  });
                }
              }}
              disabled={!smsMessage.trim() || sendSmsMutation.isPending}
              data-testid="button-send-sms"
            >
              {sendSmsMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 mr-1.5" />
              )}
              Send SMS
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkSmsOpen} onOpenChange={setBulkSmsOpen}>
        <DialogContent data-testid="bulk-sms-dialog">
          <DialogHeader>
            <DialogTitle>Text Selected Sellers</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Sending to {selectedLeadsWithPhone.length} seller{selectedLeadsWithPhone.length !== 1 ? "s" : ""} with phone numbers
            </p>
            <div>
              <label className="text-xs text-muted-foreground block mb-1">Message</label>
              <Textarea
                value={bulkSmsMessage}
                onChange={(e) => setBulkSmsMessage(e.target.value)}
                className="text-sm"
                data-testid="input-bulk-sms-message"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => {
                sendBulkSmsMutation.mutate({
                  leads: selectedLeadsWithPhone,
                  message: bulkSmsMessage,
                  leadType: "regular",
                });
              }}
              disabled={!bulkSmsMessage.trim() || sendBulkSmsMutation.isPending || selectedLeadsWithPhone.length === 0}
              data-testid="button-send-bulk-sms"
            >
              {sendBulkSmsMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 mr-1.5" />
              )}
              Send to {selectedLeadsWithPhone.length} Sellers
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function dealIntelLabel(score: number | null): {
  label: string; shortLabel: string; color: string;
  bgColor: string; borderColor: string; emoji: string;
} {
  if (score === null || score === undefined) return {
    label: "Scoring…", shortLabel: "—", color: "text-muted-foreground",
    bgColor: "bg-zinc-700/20", borderColor: "border-zinc-600/30", emoji: "⏳",
  };
  if (score >= 80) return {
    label: "Buy Now", shortLabel: "BUY", color: "text-emerald-300",
    bgColor: "bg-emerald-500/20", borderColor: "border-emerald-500/40", emoji: "🎯",
  };
  if (score >= 68) return {
    label: "Strong Buy", shortLabel: "STRONG", color: "text-blue-300",
    bgColor: "bg-blue-500/20", borderColor: "border-blue-500/40", emoji: "⚡",
  };
  if (score >= 55) return {
    label: "Consider", shortLabel: "CONSIDER", color: "text-amber-300",
    bgColor: "bg-amber-500/20", borderColor: "border-amber-500/40", emoji: "👀",
  };
  if (score >= 40) return {
    label: "Watch", shortLabel: "WATCH", color: "text-orange-300",
    bgColor: "bg-orange-500/20", borderColor: "border-orange-500/40", emoji: "⏸",
  };
  return {
    label: "Pass", shortLabel: "PASS", color: "text-red-400",
    bgColor: "bg-red-500/20", borderColor: "border-red-500/40", emoji: "❌",
  };
}

function ScoreBreakdownLine({ score, breakdown: breakdownJson }: { score: number; breakdown: string | null }) {
  let bd: any = null;
  try { if (breakdownJson) bd = JSON.parse(breakdownJson); } catch {}
  if (!bd) return null;
  return (
    <div className="pl-6 flex items-center gap-2 flex-wrap text-[10px] text-muted-foreground">
      {bd.gapPct !== null && bd.gapPct !== undefined && (
        <span className={
          bd.gapPct >= 15 ? "text-emerald-400" :
          bd.gapPct >= 5  ? "text-blue-400" :
          bd.gapPct >= 0  ? "text-amber-400" : "text-red-400"
        }>
          {bd.gapPct >= 0 ? `↓${bd.gapPct}% below retail` : `↑${Math.abs(bd.gapPct)}% above retail`}
        </span>
      )}
      {bd.bonuses?.slice(0, 2).map((b: string, i: number) => (
        <span key={i} className="text-emerald-400/70">+{b}</span>
      ))}
      {bd.penalties?.slice(0, 1).map((p: string, i: number) => (
        <span key={i} className="text-red-400/70">-{p}</span>
      ))}
    </div>
  );
}

function DealIntelCard({ lead, breakdown: breakdownJson }: { lead: Lead; breakdown?: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const intel = dealIntelLabel(lead.dealScore ?? null);
  let bd: any = null;
  try { if (breakdownJson) bd = JSON.parse(breakdownJson); } catch {}

  return (
    <div className={`rounded-md border p-3 space-y-2 ${intel.bgColor} ${intel.borderColor}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">{intel.emoji}</span>
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-lg font-bold font-mono ${intel.color}`}>{lead.dealScore}</span>
              <span className={`text-sm font-bold uppercase ${intel.color}`}>{intel.label}</span>
            </div>
            <p className="text-[10px] text-muted-foreground">Deal Intelligence Score</p>
          </div>
        </div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
        >
          {expanded ? "Hide" : "Why?"}
          <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>

      <div className="h-2 rounded-full bg-black/20 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            (lead.dealScore ?? 0) >= 80 ? "bg-emerald-500" :
            (lead.dealScore ?? 0) >= 68 ? "bg-blue-500" :
            (lead.dealScore ?? 0) >= 55 ? "bg-amber-500" :
            (lead.dealScore ?? 0) >= 40 ? "bg-orange-500" : "bg-red-500"
          }`}
          style={{ width: `${lead.dealScore ?? 0}%` }}
        />
      </div>

      {bd?.gapPct !== null && bd?.gapPct !== undefined && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Price vs retail:</span>
          <span className={`font-bold font-mono ${
            bd.gapPct >= 20 ? "text-emerald-400" :
            bd.gapPct >= 10 ? "text-blue-400" :
            bd.gapPct >= 0  ? "text-amber-400" : "text-red-400"
          }`}>
            {bd.gapPct >= 0 ? `↓ ${bd.gapPct}% below retail` : `↑ ${Math.abs(bd.gapPct)}% above retail`}
            {bd.mmrRetail && (
              <span className="text-muted-foreground font-normal ml-1">
                (retail ~${bd.mmrRetail.toLocaleString()})
              </span>
            )}
          </span>
        </div>
      )}

      {expanded && bd && (
        <div className="space-y-2 border-t border-white/10 pt-2">
          <div className="space-y-1.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Score Breakdown</p>
            {[
              { label: "Price vs MMR",      pts: bd.priceComponent,        max: 45 },
              { label: "Seller Motivation", pts: bd.motivationComponent,   max: 35 },
              { label: "Cross-Platform",    pts: bd.crossListingComponent, max: 15 },
              { label: "Listing Freshness", pts: bd.freshnessComponent,    max: 10 },
              { label: "Inventory Pressure",pts: bd.inventoryComponent,    max: 10 },
              { label: "Condition Signals", pts: bd.conditionComponent,    max: 5  },
              { label: "Flip Velocity",     pts: bd.velocityComponent,     max: 5  },
            ].map(row => (
              <div key={row.label} className="space-y-0.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className="font-mono font-bold tabular-nums">
                    {row.pts}<span className="text-muted-foreground font-normal">/{row.max}</span>
                  </span>
                </div>
                <div className="h-1 rounded-full bg-black/20 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      (row.pts / row.max) >= 0.7 ? "bg-emerald-500" :
                      (row.pts / row.max) >= 0.4 ? "bg-blue-500" :
                      (row.pts / row.max) >= 0.2 ? "bg-amber-500" : "bg-red-500"
                    }`}
                    style={{ width: `${(row.pts / row.max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {bd.bonuses?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Positive Signals</p>
              {bd.bonuses.map((b: string, i: number) => (
                <div key={i} className="flex items-center gap-1.5 text-xs text-emerald-400"><span>✓</span><span>{b}</span></div>
              ))}
            </div>
          )}
          {bd.penalties?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Negative Signals</p>
              {bd.penalties.map((p: string, i: number) => (
                <div key={i} className="flex items-center gap-1.5 text-xs text-red-400"><span>✗</span><span>{p}</span></div>
              ))}
            </div>
          )}
          <div className="text-[10px] text-muted-foreground border-t border-white/10 pt-1.5">
            MMR source: {
              bd.estimateSource === "stamped_mmr" ? "Stamped at scrape time ✓" :
              bd.estimateSource === "live_mmr"    ? "Live calculation" :
              "No MMR data available"
            }
          </div>
        </div>
      )}
    </div>
  );
}

// ── HiBid auction urgency — prefers auction end time over scrape time ──────────
function hibidUrgencyBadge(
  createdAt: string | Date | null,
  auctionEndsAt?: string | Date | null,
): { label: string; cls: string } | null {
  // Prefer auction end time — gives actionable time-to-close signal
  if (auctionEndsAt) {
    const hoursUntilEnd = (new Date(auctionEndsAt).getTime() - Date.now()) / 3_600_000;
    if (hoursUntilEnd < 0)   return null; // auction ended
    if (hoursUntilEnd < 2)   return { label: "🚨 Ending Soon",   cls: "bg-red-500/20 text-red-300 border-red-500/40" };
    if (hoursUntilEnd < 12)  return { label: "🔥 Closing Today", cls: "bg-orange-500/20 text-orange-300 border-orange-500/40" };
    if (hoursUntilEnd < 48)  return { label: "⚡ 2 Days Left",   cls: "bg-amber-500/20 text-amber-300 border-amber-500/40" };
    if (hoursUntilEnd < 120) return { label: "📅 This Week",     cls: "bg-blue-500/20 text-blue-300 border-blue-500/40" };
    return null;
  }
  // Fall back to scrape time — label makes clear it's not end time
  if (!createdAt) return null;
  const hoursAgo = (Date.now() - new Date(createdAt).getTime()) / 3_600_000;
  if (hoursAgo < 6)  return { label: "🆕 Just Scraped",  cls: "bg-slate-500/20 text-slate-300 border-slate-500/40" };
  if (hoursAgo < 24) return { label: "📋 Scraped Today", cls: "bg-slate-500/20 text-slate-300 border-slate-500/40" };
  return null;
}

function LeadCard({
  lead, selected, onToggle, onClick, onSendToAppraisal, onTextSeller, onPromote, isPromoting, isPromoted,
}: {
  lead: Lead; selected: boolean; onToggle: () => void; onClick: () => void;
  onSendToAppraisal: () => void; onTextSeller: () => void;
  onPromote: () => void; isPromoting: boolean; isPromoted: boolean;
}) {
  const mmr = useMmr(lead);
  const urgency = (lead.source === "hibid" || lead.source === "carsandbids")
    ? hibidUrgencyBadge(
        (lead as any).createdAt ?? null,
        (lead as any).auctionEndsAt ?? null,
      )
    : null;

  return (
    <div
      className={`rounded-md border p-3 space-y-2 hover-elevate ${selected ? "border-primary/50 bg-primary/5" : ""} ${isPromoted ? "border-emerald-500/40 bg-emerald-500/5" : ""}`}
      data-testid={`lead-card-${lead.id}`}
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={selected}
          onCheckedChange={(e) => {
            e;
            onToggle();
          }}
          onClick={(e) => e.stopPropagation()}
          className="mt-0.5 shrink-0"
          data-testid={`checkbox-lead-${lead.id}`}
        />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {lead.isHot === 1 && (
              <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="text-sm font-medium">{lead.title}</span>
            {(() => {
              const intel = dealIntelLabel(lead.dealScore ?? null);
              return (
                <div
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-bold ${intel.bgColor} ${intel.borderColor} ${intel.color}`}
                  title={`Deal Intelligence Score: ${lead.dealScore ?? "—"}/100`}
                  data-testid={`badge-deal-intel-${lead.id}`}
                >
                  <span>{intel.emoji}</span>
                  <span>{lead.dealScore ?? "—"}</span>
                  <span className="opacity-70">·</span>
                  <span>{intel.shortLabel}</span>
                </div>
              );
            })()}
            {lead.motivationScore != null && lead.motivationScore > 85 && (
              <Badge className="bg-emerald-600/80 text-white text-[10px] shrink-0 px-1.5 py-0" data-testid={`badge-high-intent-${lead.id}`}>
                <Zap className="w-3 h-3 mr-0.5" />
                High Intent
              </Badge>
            )}
            {lead.source && lead.source !== "MANUAL_IMPORT" && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0" data-testid={`badge-source-${lead.id}`}>
                {lead.source === "facebook" ? "FB Marketplace" : lead.source === "craigslist" ? "CL" : lead.source === "reddit" ? "Reddit" : lead.source === "offerup" ? "OfferUp" : lead.source === "hibid" ? "HiBid" : lead.source === "carsandbids" ? "C&B" : lead.source}
              </Badge>
            )}
            {lead.source === "MANUAL_IMPORT" && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0 bg-orange-500/20 text-orange-300 border-orange-500/30" data-testid={`badge-source-${lead.id}`}>
                MANUAL IMPORT
              </Badge>
            )}
            {urgency && (
              <Badge
                variant="outline"
                className={`text-[10px] px-1.5 py-0 shrink-0 ${urgency.cls}`}
                data-testid={`badge-urgency-${lead.id}`}
              >
                {urgency.label}
              </Badge>
            )}
            {(lead as any).priceDropCount > 0 && (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 shrink-0 bg-purple-500/20 text-purple-300 border-purple-500/30 font-bold"
                title={`Price dropped ${(lead as any).priceDropCount} time(s). Last drop: $${(lead as any).lastPriceDrop?.toLocaleString()}`}
                data-testid={`badge-price-drop-${lead.id}`}
              >
                📉 -{(lead as any).priceDropPct}% Price Drop
              </Badge>
            )}
            {lead.vin && (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 shrink-0 bg-slate-500/20 text-slate-300 border-slate-500/30 font-mono"
                title={`VIN: ${lead.vin}`}
                data-testid={`badge-vin-${lead.id}`}
              >
                VIN ✓
              </Badge>
            )}
            <RecallBadge
              recallOpenCount={(lead as any).recallOpenCount || 0}
              hasCriticalRecall={(lead as any).hasCriticalRecall === 1}
              recallMmrImpact={(lead as any).recallMmrImpact || 0}
              data-testid={`badge-recall-${lead.id}`}
            />
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span data-testid={`text-price-${lead.id}`} className="text-base font-bold text-primary">
              {(lead.source === "hibid" || lead.source === "carsandbids") && lead.price ? (
                <span className="flex items-center gap-1">
                  <span className="text-[10px] font-normal text-amber-400 uppercase">Bid:</span>
                  {formatPrice(lead.price)}
                </span>
              ) : formatPrice(lead.price)}
            </span>
            {(lead.make || lead.model) && (
              <span className="text-xs text-muted-foreground">
                {[lead.year, lead.make, lead.model, lead.trim].filter(Boolean).join(" ")}
              </span>
            )}
          </div>
        </div>
      </div>

      {lead.dealScore != null && lead.dealScoreBreakdown ? (
        <ScoreBreakdownLine score={lead.dealScore} breakdown={lead.dealScoreBreakdown} />
      ) : lead.motivationScore != null ? (
        <div className="pl-6">
          <MotivationBar score={lead.motivationScore} />
        </div>
      ) : null}

      <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap pl-6">
        {lead.mileage && (
          <span className="flex items-center gap-1">
            <Gauge className="w-3 h-3" />
            {(lead as any).mileageEstimated === 1 ? "~" : ""}
            {formatMileage(lead.mileage)}
            {(lead as any).mileageEstimated === 1 && (
              <span className="text-amber-400/70 text-[10px] ml-0.5">est.</span>
            )}
          </span>
        )}
        {lead.year && (
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3" />
            {lead.year}
          </span>
        )}
        {lead.transmission && (
          <span>{lead.transmission}</span>
        )}
        {lead.driveType && (
          <span>{lead.driveType}</span>
        )}
      </div>

      {mmr && (
        <div className="pl-6 flex items-center gap-2 flex-wrap text-xs mt-1">
          <span className="text-muted-foreground">MMR:</span>
          <span className="font-bold font-mono text-primary">
            ${((lead as any).mmrAtTimeOfLead || mmr.mmr).toLocaleString()}
          </span>
          {(lead as any).mmrAtTimeOfLead &&
           Math.abs(mmr.mmr - (lead as any).mmrAtTimeOfLead) > 200 && (
            <span className={`text-[10px] font-mono ${
              mmr.mmr > (lead as any).mmrAtTimeOfLead
                ? "text-emerald-400"
                : "text-amber-400"
            }`}>
              {mmr.mmr > (lead as any).mmrAtTimeOfLead ? "↑" : "↓"}
              ${Math.abs(mmr.mmr - (lead as any).mmrAtTimeOfLead).toLocaleString()} now
            </span>
          )}
          <span className="text-muted-foreground">
            · Retail ~${((lead as any).mmrRetailAtTime || mmr.retail).toLocaleString()}
          </span>
          {lead.price && mmr.gap !== 0 && (
            <span className={`font-semibold ${mmr.gap > 0 ? "text-emerald-400" : "text-red-400"}`}>
              {mmr.gap > 0
                ? `↓ $${mmr.gap.toLocaleString()} under retail`
                : `↑ $${Math.abs(mmr.gap).toLocaleString()} over retail`}
            </span>
          )}
          {mmr.verdictLabel && (
            <span className={`font-bold uppercase tracking-wide ${mmr.verdictColor}`}>
              · {mmr.verdictLabel}
            </span>
          )}
          {mmr.trimBoost && mmr.trimBoost !== 1.0 && (
            <span className={`text-[10px] ${mmr.trimBoost > 1.0 ? "text-emerald-400/70" : "text-red-400/70"}`}>
              ({mmr.trimBoost > 1.0 ? "+" : ""}{Math.round((mmr.trimBoost - 1) * 100)}% trim)
            </span>
          )}
          {mmr.driveBoost && mmr.driveBoost !== 1.0 && (
            <span className={`text-[10px] ${mmr.driveBoost > 1.0 ? "text-emerald-400/70" : "text-red-400/70"}`}>
              ({mmr.driveBoost > 1.0 ? "+" : ""}{Math.round((mmr.driveBoost - 1) * 100)}% {mmr.driveBoost > 1.0 ? "4WD" : "2WD"})
            </span>
          )}
          {mmr.engineBoost && mmr.engineBoost !== 1.0 && (
            <span className={`text-[10px] ${mmr.engineBoost > 1.0 ? "text-emerald-400/70" : "text-amber-400/70"}`}>
              ({mmr.engineBoost > 1.0 ? "+" : ""}{Math.round((mmr.engineBoost - 1) * 100)}% {mmr.engineBoost >= 1.08 ? "V8/Diesel" : mmr.engineBoost >= 1.04 ? "V8" : "Hybrid"})
            </span>
          )}
        </div>
      )}

      {mmr && lead.price && (() => {
        const flip = calcFlipEstimate(
          lead.price,
          (lead as any).mmrAtTimeOfLead || mmr.mmr,
          (lead as any).mmrRetailAtTime  || mmr.retail,
          mmr.conditionGrade,
          lead.mileage ?? undefined,
          lead.year    ?? undefined,
          lead.source  ?? null,
          null,
        );
        if (flip.verdict === "pass") return null;
        return (
          <div className="pl-6 flex items-center gap-2 text-xs">
            <TrendingUp className="w-3 h-3 text-amber-400 shrink-0" />
            <span className={`font-bold ${flip.verdictColor}`}>{flip.verdictLabel}</span>
            <span className="text-muted-foreground">·</span>
            <span className={`font-mono font-semibold ${flip.netProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {flip.netProfit >= 0 ? "+" : ""}${flip.netProfit.toLocaleString()} est. net
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">{flip.roi}% ROI</span>
          </div>
        );
      })()}

      {lead.dealerName && (
        <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap pl-6">
          <span className="flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {lead.dealerName}
          </span>
          {lead.dealerPhone && (
            <span className="flex items-center gap-1">
              <Phone className="w-3 h-3" />
              {lead.dealerPhone}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 pl-6 flex-wrap">
        {lead.listingUrl && (
          <a
            href={lead.listingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80"
            data-testid={`link-listing-${lead.id}`}
            onClick={(e) => e.stopPropagation()}
          >
            View Listing
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        <button
          className="inline-flex items-center gap-1 text-xs text-yellow-400 font-medium hover:underline transition-colors"
          data-testid={`button-appraise-${lead.id}`}
          onClick={(e) => { e.stopPropagation(); onSendToAppraisal(); }}
        >
          <ClipboardCheck className="w-3 h-3" />
          Send to Appraiser
        </button>
        {lead.dealerPhone && (
          <button
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
            data-testid={`button-text-seller-${lead.id}`}
            onClick={(e) => { e.stopPropagation(); onTextSeller(); }}
          >
            <MessageSquare className="w-3 h-3" />
            Text Seller
          </button>
        )}
      </div>

      <div className="pl-6 pt-1" onClick={(e) => e.stopPropagation()}>
        {isPromoted ? (
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium" data-testid={`text-promoted-${lead.id}`}>
            <Check className="w-3.5 h-3.5" />
            In Command Central — AI scanning…
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-3 text-xs gap-1.5 border-orange-500/40 text-orange-300 hover:bg-orange-500/15 hover:border-orange-400 hover:text-orange-200 font-semibold"
            onClick={() => onPromote()}
            disabled={isPromoting}
            data-testid={`button-promote-${lead.id}`}
          >
            {isPromoting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Crosshair className="w-3 h-3" />
            )}
            {isPromoting ? "Importing…" : "Import to Command Central"}
          </Button>
        )}
      </div>

      {/* View Details button — replaces card click */}
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/40">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="text-xs text-primary hover:underline flex items-center gap-1"
          data-testid={`button-view-details-${lead.id}`}
        >
          View Details →
        </button>
        {onSendToAppraisal && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSendToAppraisal();
            }}
            className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
            data-testid={`button-appraisal-quick-${lead.id}`}
          >
            → Appraisal
          </button>
        )}
      </div>
    </div>
  );
}

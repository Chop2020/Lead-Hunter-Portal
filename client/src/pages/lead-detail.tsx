import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRoute } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft,
  Camera,
  TrendingDown,
  DollarSign,
  Wrench,
  Truck,
  Calculator,
  MessageSquare,
  Clock,
  Send,
  Trash2,
  ChevronRight,
  ImageOff,
  FileText,
} from "lucide-react";
import { Link } from "wouter";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface LeadData {
  id: number;
  title: string;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  vin: string | null;
  mileage: number | null;
  price: number | null;
  source: string;
  photos: string[] | null;
  estimateHigh: number | null;
  estimateLow: number | null;
  marketValue: number | null;
  retailCeiling: number | null;
  adjMmrManual: number | null;
  sellerName: string | null;
  sellerPhone: string | null;
  sellerEmail: string | null;
  exteriorColor: string | null;
  interiorColor: string | null;
  engine: string | null;
  transmission: string | null;
  driveType: string | null;
  fuelType: string | null;
  pipelineStatus: string | null;
  isHot: number;
  createdAt: string;
}

interface ProfitGuard {
  bestInstantExit: number;
  purchasePrice: number;
  reconBuffer: number;
  transportFee: number;
  finalNetProfit: number;
}

interface DepreciationData {
  msrp: number;
  curve: { age: number; year: number; value: number }[];
  currentValue: number;
  vehicleAge: number;
}

interface LeadDetailResponse {
  lead: LeadData;
  profitGuard: ProfitGuard;
  depreciation: DepreciationData;
}

interface LeadNote {
  id: number;
  leadId: number;
  note: string;
  followUpDate: string | null;
  followUpCompleted: number;
  createdAt: string;
}

function formatCurrency(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function timeAgo(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function DepreciationGraph({ data, vehicleYear }: { data: DepreciationData; vehicleYear: number }) {
  const maxVal = data.msrp;
  const graphHeight = 200;
  const graphWidth = 500;
  const padding = { top: 20, right: 20, bottom: 40, left: 60 };
  const plotW = graphWidth - padding.left - padding.right;
  const plotH = graphHeight - padding.top - padding.bottom;

  const points = data.curve.map((pt, i) => {
    const x = padding.left + (i / (data.curve.length - 1)) * plotW;
    const y = padding.top + (1 - pt.value / maxVal) * plotH;
    return { x, y, ...pt };
  });

  const pathD = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  const vehiclePoint = points.find(p => p.year === vehicleYear);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(frac => ({
    value: Math.round(maxVal * frac),
    y: padding.top + (1 - frac) * plotH,
  }));

  return (
    <svg viewBox={`0 0 ${graphWidth} ${graphHeight}`} className="w-full h-auto" data-testid="svg-depreciation-graph">
      {yTicks.map(tick => (
        <g key={tick.value}>
          <line x1={padding.left} y1={tick.y} x2={graphWidth - padding.right} y2={tick.y} stroke="currentColor" strokeOpacity={0.1} strokeDasharray="3,3" />
          <text x={padding.left - 6} y={tick.y + 4} textAnchor="end" className="fill-muted-foreground" fontSize="9">
            ${(tick.value / 1000).toFixed(0)}K
          </text>
        </g>
      ))}

      {points.filter((_, i) => i % 3 === 0 || i === points.length - 1).map(p => (
        <text key={p.year} x={p.x} y={graphHeight - 8} textAnchor="middle" className="fill-muted-foreground" fontSize="9">
          {p.year}
        </text>
      ))}

      <path d={pathD} fill="none" stroke="url(#depGradient)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

      <defs>
        <linearGradient id="depGradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#22c55e" />
          <stop offset="50%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#ef4444" />
        </linearGradient>
      </defs>

      {vehiclePoint && (
        <>
          <line x1={vehiclePoint.x} y1={padding.top} x2={vehiclePoint.x} y2={padding.top + plotH} stroke="#f97316" strokeWidth="1" strokeDasharray="4,4" strokeOpacity={0.6} />
          <circle cx={vehiclePoint.x} cy={vehiclePoint.y} r="6" fill="#f97316" stroke="white" strokeWidth="2" />
          <rect x={vehiclePoint.x - 30} y={vehiclePoint.y - 22} width="60" height="16" rx="3" fill="#f97316" />
          <text x={vehiclePoint.x} y={vehiclePoint.y - 11} textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">
            ${(vehiclePoint.value / 1000).toFixed(1)}K
          </text>
        </>
      )}
    </svg>
  );
}

export default function LeadDetail() {
  const [, params] = useRoute("/lead/:id");
  const leadId = params?.id;
  const { toast } = useToast();
  const [noteText, setNoteText] = useState("");
  const [selectedPhoto, setSelectedPhoto] = useState(0);

  const { data, isLoading } = useQuery<LeadDetailResponse>({
    queryKey: ["/api/leads", leadId],
    enabled: !!leadId,
  });

  const { data: notes = [], isLoading: notesLoading } = useQuery<LeadNote[]>({
    queryKey: ["/api/leads", leadId, "notes"],
    enabled: !!leadId,
  });

  const addNoteMutation = useMutation({
    mutationFn: async (note: string) => {
      return apiRequest("POST", `/api/leads/${leadId}/notes`, { note });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes"] });
      setNoteText("");
      toast({ title: "Note saved" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save note", description: err.message, variant: "destructive" });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: async (noteId: number) => {
      return apiRequest("DELETE", `/api/notes/${noteId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads", leadId, "notes"] });
      toast({ title: "Note deleted" });
    },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-muted-foreground">Loading lead details...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center flex-col gap-4">
        <div className="text-muted-foreground">Lead not found</div>
        <Link href="/dashboard">
          <Button variant="outline" data-testid="button-back-to-dashboard">Back to Dashboard</Button>
        </Link>
      </div>
    );
  }

  const { lead, profitGuard, depreciation } = data;
  const photos = lead.photos || [];
  const profitColor = profitGuard.finalNetProfit >= 3000 ? "text-green-400" : profitGuard.finalNetProfit >= 1500 ? "text-yellow-400" : "text-red-400";
  const profitBg = profitGuard.finalNetProfit >= 3000 ? "bg-green-500/10 border-green-500/30" : profitGuard.finalNetProfit >= 1500 ? "bg-yellow-500/10 border-yellow-500/30" : "bg-red-500/10 border-red-500/30";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <h1 className="text-lg font-bold" data-testid="text-lead-title">{lead.title}</h1>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {lead.vin && <span className="font-mono" data-testid="text-lead-vin">{lead.vin}</span>}
                {lead.mileage && <span>• {lead.mileage.toLocaleString()} mi</span>}
                {lead.source && <span>• {lead.source.toUpperCase()}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5" />
            <span data-testid="text-lead-age">{timeAgo(lead.createdAt)}</span>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section data-testid="section-visual-triage">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
              <Camera className="w-4 h-4" />
              Visual Triage
            </h2>
            {photos.length > 0 ? (
              <div className="space-y-3">
                <div className="relative aspect-[4/3] rounded-lg overflow-hidden border border-border bg-muted/20" data-testid="photo-main">
                  <img
                    src={photos[selectedPhoto]}
                    alt={`Vehicle photo ${selectedPhoto + 1}`}
                    className="w-full h-full object-cover"
                    data-testid={`img-photo-${selectedPhoto}`}
                  />
                  <div className="absolute bottom-2 right-2 bg-black/60 px-2 py-1 rounded text-xs text-white">
                    {selectedPhoto + 1} / {photos.length}
                  </div>
                </div>
                <div className={`grid gap-2 ${photos.length <= 4 ? "grid-cols-4" : "grid-cols-5"}`} data-testid="photo-thumbnails">
                  {photos.map((photo, i) => (
                    <button
                      key={i}
                      onClick={() => setSelectedPhoto(i)}
                      className={`aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        selectedPhoto === i ? "border-orange-500 ring-1 ring-orange-500/50" : "border-border hover:border-muted-foreground/40"
                      }`}
                      data-testid={`button-thumbnail-${i}`}
                    >
                      <img src={photo} alt={`Thumb ${i + 1}`} className="w-full h-full object-cover" />
                    </button>
                  ))}
                  {photos.length < 4 && Array.from({ length: 4 - photos.length }).map((_, i) => (
                    <div key={`empty-${i}`} className="aspect-square rounded-lg border-2 border-border/30 bg-muted/30 flex items-center justify-center opacity-30">
                      <ImageOff className="w-5 h-5 text-muted-foreground/30" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <Card className="p-8 text-center border-dashed" data-testid="no-photos-placeholder">
                <ImageOff className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">No photos uploaded for this lead</p>
                <p className="text-xs text-muted-foreground/60 mt-1">Photos submitted via FLCarbuys.com will appear here</p>
              </Card>
            )}
          </section>

          <section data-testid="section-vehicle-info">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Vehicle Details
            </h2>
            <Card className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Year", lead.year],
                  ["Make", lead.make],
                  ["Model", lead.model],
                  ["Trim", lead.trim],
                  ["Mileage", lead.mileage ? `${lead.mileage.toLocaleString()} mi` : null],
                  ["Ext. Color", lead.exteriorColor],
                  ["Int. Color", lead.interiorColor],
                  ["Engine", lead.engine],
                  ["Transmission", lead.transmission],
                  ["Drivetrain", lead.driveType],
                  ["Fuel", lead.fuelType],
                  ["VIN", lead.vin],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex justify-between">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium text-right" data-testid={`text-detail-${(label as string).toLowerCase().replace(/[^a-z]/g, "")}`}>
                      {value || "—"}
                    </span>
                  </div>
                ))}
              </div>
              {(lead.sellerName || lead.sellerPhone) && (
                <div className="border-t border-border pt-3 mt-3">
                  <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Seller</p>
                  <div className="flex items-center justify-between text-sm">
                    <span data-testid="text-seller-name">{lead.sellerName || "Unknown"}</span>
                    {lead.sellerPhone && (
                      <a href={`tel:${lead.sellerPhone}`} className="text-orange-400 hover:underline" data-testid="link-seller-phone">
                        {lead.sellerPhone}
                      </a>
                    )}
                  </div>
                </div>
              )}
            </Card>
          </section>
        </div>

        <section data-testid="section-strategy-sync">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
            <TrendingDown className="w-4 h-4" />
            Strategy Sync — MSRP Depreciation Curve
          </h2>
          <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs text-muted-foreground">Original MSRP</p>
                <p className="text-lg font-bold" data-testid="text-msrp">{formatCurrency(depreciation.msrp)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Current Depreciated Value</p>
                <p className="text-lg font-bold text-orange-400" data-testid="text-current-dep-value">{formatCurrency(depreciation.currentValue)}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Vehicle Age</p>
                <p className="text-lg font-bold" data-testid="text-vehicle-age">{depreciation.vehicleAge} years</p>
              </div>
            </div>
            <DepreciationGraph data={depreciation} vehicleYear={lead.year} />
            <div className="flex items-center justify-center gap-4 mt-3 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" /> Low Depreciation</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500" /> Moderate</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> High Depreciation</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-orange-500" /> This Vehicle</span>
            </div>
          </Card>
        </section>

        <section data-testid="section-profit-guard">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
            <Calculator className="w-4 h-4" />
            The Profit Guard
          </h2>
          <Card className={`p-5 border ${profitBg}`}>
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-center text-center">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Best Instant Exit</p>
                  <p className="text-xl font-bold text-green-400" data-testid="text-best-exit">{formatCurrency(profitGuard.bestInstantExit)}</p>
                </div>
                <div className="text-muted-foreground text-lg hidden sm:block">−</div>
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1">
                      <DollarSign className="w-3 h-3" /> Purchase
                    </p>
                    <p className="text-sm font-bold" data-testid="text-purchase-price">{formatCurrency(profitGuard.purchasePrice)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1">
                      <Wrench className="w-3 h-3" /> Recon
                    </p>
                    <p className="text-sm font-bold" data-testid="text-recon-buffer">{formatCurrency(profitGuard.reconBuffer)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 flex items-center justify-center gap-1">
                      <Truck className="w-3 h-3" /> Transport
                    </p>
                    <p className="text-sm font-bold" data-testid="text-transport-fee">{formatCurrency(profitGuard.transportFee)}</p>
                  </div>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Final Net Profit</p>
                  <p className={`text-2xl font-black ${profitColor}`} data-testid="text-final-net-profit">{formatCurrency(profitGuard.finalNetProfit)}</p>
                </div>
              </div>

              <div className="border-t border-border/50 pt-3">
                <p className="text-xs text-muted-foreground text-center font-mono" data-testid="text-profit-formula">
                  {formatCurrency(profitGuard.bestInstantExit)} − {formatCurrency(profitGuard.purchasePrice)} − {formatCurrency(profitGuard.reconBuffer)} − {formatCurrency(profitGuard.transportFee)} = <span className={`font-bold ${profitColor}`}>{formatCurrency(profitGuard.finalNetProfit)}</span>
                </p>
              </div>
            </div>
          </Card>
        </section>

        <section data-testid="section-communication-log">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            Communication Log
          </h2>
          <Card className="p-5">
            <div className="flex gap-3 mb-4">
              <Textarea
                placeholder="e.g., Spoke to owner, title is in hand, needs tires..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                className="min-h-[80px] resize-none flex-1"
                data-testid="input-note-text"
              />
              <Button
                onClick={() => { if (noteText.trim()) addNoteMutation.mutate(noteText.trim()); }}
                disabled={!noteText.trim() || addNoteMutation.isPending}
                className="self-end bg-orange-600 hover:bg-orange-700 text-white"
                data-testid="button-add-note"
              >
                <Send className="w-4 h-4 mr-1" />
                Log
              </Button>
            </div>

            <div className="space-y-2" data-testid="notes-list">
              {notesLoading && <p className="text-sm text-muted-foreground">Loading notes...</p>}
              {!notesLoading && notes.length === 0 && (
                <p className="text-sm text-muted-foreground/60 text-center py-4">No notes yet. Start logging communication and observations above.</p>
              )}
              {notes.map((note) => (
                <div key={note.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/20 border border-border/50 group" data-testid={`note-${note.id}`}>
                  <div className="w-1 self-stretch rounded-full bg-orange-500/60 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm whitespace-pre-wrap" data-testid={`text-note-content-${note.id}`}>{note.note}</p>
                    <p className="text-[10px] text-muted-foreground/60 mt-1 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(note.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-red-400/60 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                    onClick={() => deleteNoteMutation.mutate(note.id)}
                    data-testid={`button-delete-note-${note.id}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </section>
      </main>
    </div>
  );
}

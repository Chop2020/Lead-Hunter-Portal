import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Lead } from "@shared/schema";
import { useLocation } from "wouter";
import {
  Flame,
  ExternalLink,
  Car,
  Gauge,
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
} from "lucide-react";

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

export function LeadsPanel({ scrapeId, targetArea, onClose }: LeadsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const sendToAppraisal = (lead: Lead) => {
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
    setLocation(`/appraisal?${params.toString()}`);
  };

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

            {detailLead.motivationScore != null && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Motivation Score</span>
                <MotivationBar score={detailLead.motivationScore} />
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
                  <span>{formatMileage(detailLead.mileage)}</span>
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
                  className="inline-flex items-center gap-1 text-sm text-primary"
                  data-testid="link-detail-listing"
                >
                  View Original Listing
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {(detailLead.year || detailLead.make || detailLead.model) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => sendToAppraisal(detailLead)}
                  data-testid="button-send-to-appraisal"
                  className="text-xs"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                  Send to Appraisal
                </Button>
              )}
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
          </div>
        </ScrollArea>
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
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </Card>
  );
}

function LeadCard({ lead, selected, onToggle, onClick, onSendToAppraisal }: { lead: Lead; selected: boolean; onToggle: () => void; onClick: () => void; onSendToAppraisal: () => void }) {
  return (
    <div
      className={`rounded-md border p-3 space-y-2 hover-elevate cursor-pointer ${selected ? "border-primary/50 bg-primary/5" : ""}`}
      data-testid={`lead-card-${lead.id}`}
      onClick={onClick}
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
            {lead.motivationScore != null && lead.motivationScore > 85 && (
              <Badge className="bg-emerald-600 text-white text-xs shrink-0" data-testid={`badge-high-intent-${lead.id}`}>
                <Zap className="w-3 h-3 mr-0.5" />
                High Intent
              </Badge>
            )}
            {lead.source && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0" data-testid={`badge-source-${lead.id}`}>
                {lead.source === "facebook" ? "FB Marketplace" : lead.source === "craigslist" ? "CL" : lead.source === "reddit" ? "Reddit" : lead.source === "offerup" ? "OfferUp" : lead.source}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <span data-testid={`text-price-${lead.id}`} className="text-base font-bold text-primary">
              {formatPrice(lead.price)}
            </span>
            {(lead.make || lead.model) && (
              <span className="text-xs text-muted-foreground">
                {[lead.year, lead.make, lead.model, lead.trim].filter(Boolean).join(" ")}
              </span>
            )}
          </div>
        </div>
      </div>

      {lead.motivationScore != null && (
        <div className="pl-6">
          <MotivationBar score={lead.motivationScore} />
        </div>
      )}

      <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap pl-6">
        {lead.mileage && (
          <span className="flex items-center gap-1">
            <Gauge className="w-3 h-3" />
            {formatMileage(lead.mileage)}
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
            className="inline-flex items-center gap-1 text-xs text-primary"
            data-testid={`link-listing-${lead.id}`}
            onClick={(e) => e.stopPropagation()}
          >
            View Listing
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {(lead.year || lead.make || lead.model) && (
          <button
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors"
            data-testid={`button-appraise-${lead.id}`}
            onClick={(e) => { e.stopPropagation(); onSendToAppraisal(); }}
          >
            <ClipboardCheck className="w-3 h-3" />
            Appraise
          </button>
        )}
      </div>
    </div>
  );
}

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

export function LeadsPanel({ scrapeId, targetArea, onClose }: LeadsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const { toast } = useToast();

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

function LeadCard({ lead, selected, onToggle }: { lead: Lead; selected: boolean; onToggle: () => void }) {
  return (
    <div
      className={`rounded-md border p-3 space-y-2 hover-elevate ${selected ? "border-primary/50 bg-primary/5" : ""}`}
      data-testid={`lead-card-${lead.id}`}
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={selected}
          onCheckedChange={onToggle}
          className="mt-0.5 shrink-0"
          data-testid={`checkbox-lead-${lead.id}`}
        />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {lead.isHot === 1 && (
              <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="text-sm font-medium">{lead.title}</span>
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

      {lead.listingUrl && (
        <div className="pl-6">
          <a
            href={lead.listingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary"
            data-testid={`link-listing-${lead.id}`}
          >
            View Listing
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { useToast } from "@/hooks/use-toast";
import {
  LayoutGrid,
  Crosshair,
  Star,
  Settings,
  ChevronLeft,
  ChevronRight,
  Phone,
  X,
  Trash2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Link } from "wouter";
import type { Lead, ClassicLead } from "@shared/schema";

const PIPELINE_COLUMNS = [
  { key: "Street Lead", label: "Street Leads", color: "bg-orange-500" },
  { key: "New", label: "New", color: "bg-blue-500" },
  { key: "Contacted", label: "Contacted", color: "bg-amber-500" },
  { key: "Negotiating", label: "Negotiating", color: "bg-purple-500" },
  { key: "Purchased", label: "Purchased", color: "bg-emerald-500" },
  { key: "Passed", label: "Passed", color: "bg-gray-500" },
] as const;

type PipelineStatus = (typeof PIPELINE_COLUMNS)[number]["key"];

type PipelineLead = (Lead | ClassicLead) & { _leadType: "regular" | "classic" };

function formatPrice(price: number | null | undefined) {
  if (!price) return "N/A";
  return `$${price.toLocaleString()}`;
}

function getLeadTitle(lead: PipelineLead): string {
  if ("year" in lead && lead.year && "make" in lead && lead.make && "model" in lead && lead.model) {
    return `${lead.year} ${lead.make} ${lead.model}`;
  }
  return lead.title;
}

function getLeadPhone(lead: PipelineLead): string | null {
  if (lead._leadType === "regular" && "dealerPhone" in lead) {
    return (lead as Lead).dealerPhone;
  }
  return null;
}

function PipelineCard({
  lead,
  onMove,
  onDelete,
  isMoving,
}: {
  lead: PipelineLead;
  onMove: (id: number, leadType: string, newStatus: PipelineStatus) => void;
  onDelete: (id: number, leadType: string) => void;
  isMoving: boolean;
}) {
  const currentIndex = PIPELINE_COLUMNS.findIndex(
    (c) => c.key === (lead.pipelineStatus || "New")
  );
  const phone = getLeadPhone(lead);

  return (
    <div
      className="rounded-lg border p-3 space-y-2 bg-background group relative"
      data-testid={`pipeline-card-${lead._leadType}-${lead.id}`}
    >
      <Button
        size="icon"
        variant="ghost"
        className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
        onClick={() => onDelete(lead.id, lead._leadType)}
        disabled={isMoving}
        data-testid={`button-delete-${lead._leadType}-${lead.id}`}
      >
        <X className="w-3.5 h-3.5" />
      </Button>
      <div className="flex items-start justify-between gap-2 pr-6">
        <span className="text-sm font-medium leading-tight line-clamp-2" data-testid={`text-pipeline-title-${lead.id}`}>
          {getLeadTitle(lead)}
        </span>
        <Badge
          variant="outline"
          className={`shrink-0 text-[10px] ${lead._leadType === "classic" ? "border-amber-500 text-amber-400" : ""}`}
          data-testid={`badge-lead-type-${lead.id}`}
        >
          {lead._leadType === "classic" ? "Classic" : "Regular"}
        </Badge>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-bold text-primary" data-testid={`text-pipeline-price-${lead.id}`}>
          {formatPrice(lead.price)}
        </span>
        {lead.source && (
          <Badge variant="secondary" className="text-[10px]" data-testid={`badge-source-${lead.id}`}>
            {lead.source}
          </Badge>
        )}
      </div>

      {phone && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Phone className="w-3 h-3" />
          <span data-testid={`text-phone-${lead.id}`}>{phone}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-1 pt-1">
        <Button
          size="icon"
          variant="ghost"
          disabled={currentIndex <= 0 || isMoving}
          onClick={() =>
            onMove(lead.id, lead._leadType, PIPELINE_COLUMNS[currentIndex - 1].key)
          }
          data-testid={`button-move-left-${lead.id}`}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>

        <Select
          value={lead.pipelineStatus || "New"}
          onValueChange={(val) => onMove(lead.id, lead._leadType, val as PipelineStatus)}
          disabled={isMoving}
        >
          <SelectTrigger
            className="text-xs h-7 flex-1"
            data-testid={`select-status-${lead.id}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PIPELINE_COLUMNS.map((col) => (
              <SelectItem key={col.key} value={col.key}>
                {col.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          size="icon"
          variant="ghost"
          disabled={currentIndex >= PIPELINE_COLUMNS.length - 1 || isMoving}
          onClick={() =>
            onMove(lead.id, lead._leadType, PIPELINE_COLUMNS[currentIndex + 1].key)
          }
          data-testid={`button-move-right-${lead.id}`}
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

export default function Pipeline() {
  const { toast } = useToast();
  const [movingId, setMovingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{
    regularLeads: Lead[];
    classicLeads: ClassicLead[];
  }>({
    queryKey: ["/api/pipeline"],
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, leadType }: { id: number; leadType: string }) => {
      await apiRequest("DELETE", `/api/leads/${id}/pipeline`, { leadType });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
      toast({ title: "Removed from pipeline" });
    },
    onError: (error: Error) => {
      toast({ title: "Remove Failed", description: error.message, variant: "destructive" });
    },
  });

  const clearAllMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", "/api/pipeline/clear");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
      toast({ title: "Pipeline cleared" });
    },
    onError: (error: Error) => {
      toast({ title: "Clear Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleDelete = (id: number, leadType: string) => {
    deleteMutation.mutate({ id, leadType });
  };

  const moveMutation = useMutation({
    mutationFn: async ({
      id,
      leadType,
      pipelineStatus,
    }: {
      id: number;
      leadType: string;
      pipelineStatus: string;
    }) => {
      setMovingId(`${leadType}-${id}`);
      await apiRequest("PATCH", `/api/leads/${id}/pipeline`, {
        pipelineStatus,
        leadType,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline"] });
      setMovingId(null);
    },
    onError: (error: Error) => {
      setMovingId(null);
      toast({
        title: "Move Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleMove = (id: number, leadType: string, newStatus: PipelineStatus) => {
    moveMutation.mutate({ id, leadType, pipelineStatus: newStatus });
  };

  const allLeads: PipelineLead[] = [];
  if (data) {
    data.regularLeads.forEach((l) =>
      allLeads.push({ ...l, _leadType: "regular" as const })
    );
    data.classicLeads.forEach((l) =>
      allLeads.push({ ...l, _leadType: "classic" as const })
    );
  }

  const columns = PIPELINE_COLUMNS.map((col) => ({
    ...col,
    leads: allLeads.filter((l) => (l.pipelineStatus || "New") === col.key),
  }));

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-[1400px] mx-auto px-3 sm:px-4 py-4 sm:py-8 space-y-6">
        <div className="flex items-start justify-between gap-2 sm:gap-4 flex-wrap">
          <div className="space-y-1">
            <h1
              data-testid="text-pipeline-title"
              className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2"
            >
              <LayoutGrid className="w-6 h-6 text-primary" />
              Pipeline Board
            </h1>
            <p className="text-sm text-muted-foreground">
              Track and manage leads through your sales pipeline
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Link href="/">
              <Button size="sm" variant="ghost" data-testid="button-nav-lead-hunter">
                <Crosshair className="w-4 h-4 mr-1" /> Lead Hunter
              </Button>
            </Link>
            <Link href="/classics">
              <Button size="sm" variant="ghost" data-testid="button-nav-classics">
                <Star className="w-4 h-4 mr-1" /> Classics
              </Button>
            </Link>
            <Link href="/settings">
              <Button size="icon" variant="ghost" data-testid="button-settings">
                <Settings className="w-5 h-5" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex items-center justify-between" data-testid="text-total-leads">
          <span className="text-sm text-muted-foreground">{allLeads.length} total leads in pipeline</span>
          {allLeads.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={clearAllMutation.isPending}
                  data-testid="button-clear-all-pipeline"
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  {clearAllMutation.isPending ? "Clearing..." : "Clear All"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear entire pipeline?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will remove all {allLeads.length} leads from the pipeline. The leads themselves won't be deleted — they'll just be removed from the board.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel data-testid="button-cancel-clear">Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => clearAllMutation.mutate()}
                    data-testid="button-confirm-clear"
                  >
                    Clear All
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>

        {isLoading ? (
          <div className="flex gap-4 overflow-x-auto pb-4 lg:grid lg:grid-cols-5 lg:overflow-visible">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="min-w-[260px] lg:min-w-0 space-y-3">
                <Skeleton className="h-8 w-full rounded-md" />
                <Skeleton className="h-24 w-full rounded-lg" />
                <Skeleton className="h-24 w-full rounded-lg" />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-4 lg:grid lg:grid-cols-5 lg:overflow-visible" data-testid="pipeline-board">
            {columns.map((col) => (
              <div key={col.key} className="min-w-[260px] lg:min-w-0 space-y-3" data-testid={`pipeline-column-${col.key}`}>
                <div className="flex items-center gap-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${col.color}`} />
                  <span className="text-sm font-medium">{col.label}</span>
                  <span className="text-xs text-muted-foreground ml-auto" data-testid={`text-column-count-${col.key}`}>
                    {col.leads.length}
                  </span>
                </div>

                <ScrollArea className="h-[calc(100vh-220px)]">
                  <div className="space-y-2 pr-2">
                    {col.leads.length === 0 ? (
                      <div className="rounded-lg border border-dashed p-4 text-center">
                        <p className="text-xs text-muted-foreground">No leads</p>
                      </div>
                    ) : (
                      col.leads.map((lead) => (
                        <PipelineCard
                          key={`${lead._leadType}-${lead.id}`}
                          lead={lead}
                          onMove={handleMove}
                          onDelete={handleDelete}
                          isMoving={movingId === `${lead._leadType}-${lead.id}`}
                        />
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

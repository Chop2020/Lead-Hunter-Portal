import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Scrape } from "@shared/schema";
import { MapPin, Clock, Flame, BarChart3, Eye, X, Loader2, Square } from "lucide-react";

interface ScrapeHistoryTableProps {
  scrapes: Scrape[];
  isLoading: boolean;
  onScrapeClick?: (scrape: Scrape) => void;
  onScrapeDelete?: (scrapeId: number) => void;
  onScrapeStop?: (scrapeId: number) => void;
  selectedScrapeId?: number | null;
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

function StatusBadge({ status }: { status: string }) {
  if (status === "completed") {
    return <Badge variant="default" className="bg-emerald-600 text-white text-[10px]">Completed</Badge>;
  }
  if (status === "running") {
    return (
      <Badge variant="default" className="bg-primary text-primary-foreground text-[10px]">
        <Loader2 className="w-3 h-3 mr-1 animate-spin" />Running
      </Badge>
    );
  }
  if (status === "failed") {
    return <Badge variant="destructive" className="text-[10px]">Failed</Badge>;
  }
  return <Badge variant="secondary" className="text-[10px]">{status}</Badge>;
}

export function ScrapeHistoryTable({ scrapes, isLoading, onScrapeClick, onScrapeDelete, onScrapeStop, selectedScrapeId }: ScrapeHistoryTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (scrapes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <BarChart3 className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm">No scrape history yet</p>
        <p className="text-xs mt-1">Launch a scrape to see results here</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-3" data-testid="scrape-history-list">
      {scrapes.map((scrape) => {
        const isClickable = scrape.status === "completed";
        const isSelected = selectedScrapeId === scrape.id;

        return (
          <div
            key={scrape.id}
            className={`group/row relative rounded-lg border transition-all duration-200 ${
              isSelected
                ? "border-primary bg-primary/10 ring-1 ring-primary/30 shadow-sm"
                : isClickable
                ? "border-border hover-elevate cursor-pointer"
                : "border-border opacity-70"
            }`}
            onClick={() => isClickable && onScrapeClick?.(scrape)}
            data-testid={`scrape-row-${scrape.id}`}
          >
            <div className="px-3 py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="text-sm font-semibold truncate" data-testid={`text-scrape-area-${scrape.id}`}>
                      {scrape.targetArea}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className="text-xs text-muted-foreground">{scrape.searchRadius} mi</span>
                    {scrape.sources && scrape.sources.split(",").map((src) => (
                      <Badge key={src} variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                        {src === "facebook" ? "FB" : src === "craigslist" ? "CL" : src}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {scrape.status !== "running" && (
                    <Button
                      size="icon"
                      variant="ghost"
                      data-testid={`button-delete-scrape-${scrape.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onScrapeDelete?.(scrape.id);
                      }}
                      className="opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 transition-opacity"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {formatDate(scrape.createdAt)}
                  </span>
                  <span className="text-xs font-medium" data-testid={`text-scrape-listings-${scrape.id}`}>
                    {scrape.totalListings} listings
                  </span>
                  {scrape.hotLeadsFound > 0 && (
                    <span className="flex items-center gap-1 text-amber-400">
                      <Flame className="w-3 h-3" />
                      <span className="text-xs font-bold">{scrape.hotLeadsFound}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={scrape.status} />
                  {scrape.status === "running" && (
                    <Button
                      size="sm"
                      variant="destructive"
                      data-testid={`button-stop-scrape-${scrape.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onScrapeStop?.(scrape.id);
                      }}
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop
                    </Button>
                  )}
                  {isClickable && (
                    <Button
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      data-testid={`button-view-leads-${scrape.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onScrapeClick?.(scrape);
                      }}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {isSelected ? "Viewing" : "View"}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

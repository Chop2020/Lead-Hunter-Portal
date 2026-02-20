import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Scrape } from "@shared/schema";
import { MapPin, Clock, Flame, BarChart3, ChevronRight, X } from "lucide-react";

interface ScrapeHistoryTableProps {
  scrapes: Scrape[];
  isLoading: boolean;
  onScrapeClick?: (scrape: Scrape) => void;
  onScrapeDelete?: (scrapeId: number) => void;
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
    return <Badge variant="default" className="bg-emerald-600 text-white">Completed</Badge>;
  }
  if (status === "running") {
    return <Badge variant="default" className="bg-primary text-primary-foreground">Running</Badge>;
  }
  if (status === "failed") {
    return <Badge variant="destructive">Failed</Badge>;
  }
  return <Badge variant="secondary">{status}</Badge>;
}

export function ScrapeHistoryTable({ scrapes, isLoading, onScrapeClick, onScrapeDelete, selectedScrapeId }: ScrapeHistoryTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-md" />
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
    <div className="divide-y" data-testid="scrape-history-list">
      {scrapes.map((scrape) => {
        const isClickable = scrape.status === "completed" && scrape.totalListings > 0;
        const isSelected = selectedScrapeId === scrape.id;

        return (
          <div
            key={scrape.id}
            className={`group/row flex items-center gap-2 sm:gap-4 px-3 sm:px-4 py-2 sm:py-3 ${
              isClickable ? "cursor-pointer hover-elevate" : ""
            } ${isSelected ? "bg-primary/5 border-l-2 border-l-primary" : ""}`}
            onClick={() => isClickable && onScrapeClick?.(scrape)}
            data-testid={`scrape-row-${scrape.id}`}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium truncate">{scrape.targetArea}</span>
                <span className="text-xs text-muted-foreground">{scrape.searchRadius} mi</span>
                {scrape.sources && scrape.sources.split(",").map((src) => (
                  <Badge key={src} variant="outline" className="text-[10px] px-1.5 py-0">
                    {src === "facebook" ? "FB" : src === "craigslist" ? "CL" : src}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  {formatDate(scrape.createdAt)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {scrape.totalListings} listings
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {scrape.hotLeadsFound > 0 && (
                <div className="flex items-center gap-1 text-amber-400">
                  <Flame className="w-4 h-4" />
                  <span className="text-sm font-bold">{scrape.hotLeadsFound}</span>
                </div>
              )}
              <StatusBadge status={scrape.status} />
              {isClickable && (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              )}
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
        );
      })}
    </div>
  );
}

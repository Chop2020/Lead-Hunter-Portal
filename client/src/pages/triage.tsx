import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, Rocket, Filter, ExternalLink, Car, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface TriageLead {
  id: number;
  title: string;
  year: number | null;
  make: string | null;
  model: string | null;
  price: number | null;
  estimateHigh: number | null;
  estimateLow: number | null;
  marketValue: number | null;
  retailCeiling: number | null;
  adjMmrManual: number | null;
  source: string | null;
  isHot: number | null;
  imageUrl: string | null;
  listingPhotos: string[] | null;
  listingUrl: string | null;
  dealerName: string | null;
  createdAt: string;
}

function sourceLabel(source: string | null) {
  const map: Record<string, string> = {
    craigslist: "CL",
    facebook: "FB",
    offerup: "OU",
    reddit: "RD",
    hibid: "HB",
    "cars-and-bids": "C&B",
    street: "STR",
  };
  return map[source || ""] || (source?.toUpperCase().slice(0, 3) ?? "—");
}

function sourceBadgeColor(source: string | null) {
  const map: Record<string, string> = {
    craigslist: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    facebook: "bg-blue-500/20 text-blue-300 border-blue-500/30",
    offerup: "bg-green-500/20 text-green-300 border-green-500/30",
    reddit: "bg-orange-500/20 text-orange-300 border-orange-500/30",
    hibid: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
    "cars-and-bids": "bg-pink-500/20 text-pink-300 border-pink-500/30",
  };
  return map[source || ""] || "bg-zinc-500/20 text-zinc-300 border-zinc-500/30";
}

function calcSpread(lead: TriageLead): number | null {
  const retail = lead.adjMmrManual ?? lead.retailCeiling ?? lead.marketValue ?? lead.estimateHigh;
  const landed = lead.estimateLow ?? lead.price;
  if (!retail || !landed) return null;
  return retail - (landed + 1200 + 500);
}

function spreadColor(spread: number | null) {
  if (spread === null) return "text-muted-foreground";
  if (spread >= 3000) return "text-emerald-400";
  if (spread >= 1500) return "text-yellow-400";
  return "text-red-400";
}

export default function TriagePage() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [pushed, setPushed] = useState<Set<number>>(new Set());

  const { data: leads = [], isLoading } = useQuery<TriageLead[]>({
    queryKey: ["/api/triage"],
  });

  const pushMutation = useMutation({
    mutationFn: (id: number) => apiRequest("PATCH", `/api/leads/${id}/push-to-dashboard`),
    onSuccess: (_data, id) => {
      setPushed((prev) => new Set([...prev, id]));
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/data"] });
      toast({ title: "Pushed to Dashboard", description: "Lead is now active in the Evaluation Grid." });
    },
    onError: () => toast({ title: "Error", description: "Failed to push lead.", variant: "destructive" }),
  });

  const filtered = leads.filter((l) => {
    if (pushed.has(l.id)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      l.title?.toLowerCase().includes(q) ||
      l.make?.toLowerCase().includes(q) ||
      l.model?.toLowerCase().includes(q) ||
      l.source?.toLowerCase().includes(q)
    );
  });

  const pendingCount = leads.filter((l) => !pushed.has(l.id)).length;

  return (
    <div className="h-full bg-background text-foreground overflow-y-auto">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <AlertTriangle className="h-5 w-5 text-yellow-400" />
            <h1 className="text-lg font-bold" data-testid="text-page-title">Triage Queue</h1>
            {pendingCount > 0 && (
              <Badge className="bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 text-xs">
                {pendingCount} pending
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link href="/dashboard">
              <Button variant="outline" size="sm" className="text-xs gap-1.5">
                <Car className="h-3.5 w-3.5" /> Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center gap-3 text-sm text-muted-foreground bg-yellow-500/5 border border-yellow-500/20 rounded-lg px-4 py-3">
          <AlertTriangle className="h-4 w-4 text-yellow-400 shrink-0" />
          <span>
            These leads didn't meet the <strong className="text-foreground">HOT threshold</strong> at scrape time. Review them and push strong deals directly to the Dashboard.
          </span>
        </div>

        <div className="relative">
          <Filter className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9 bg-card border-border"
            placeholder="Filter by year, make, model, source…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-triage-search"
          />
        </div>

        {isLoading && (
          <div className="text-center py-20 text-muted-foreground">Loading triage queue…</div>
        )}

        {!isLoading && filtered.length === 0 && (
          <div className="text-center py-20 space-y-2">
            <AlertTriangle className="h-10 w-10 text-muted-foreground mx-auto" />
            <p className="text-muted-foreground">
              {leads.length === 0
                ? "No leads in triage. Run a scrape to populate the queue."
                : "No results match your filter."}
            </p>
          </div>
        )}

        <div className="space-y-2" data-testid="triage-lead-list">
          {filtered.map((lead) => {
            const photo = lead.imageUrl || lead.listingPhotos?.[0];
            const spread = calcSpread(lead);
            const isPushing = pushMutation.isPending && pushMutation.variables === lead.id;

            return (
              <div
                key={lead.id}
                data-testid={`triage-row-${lead.id}`}
                className="flex items-center gap-3 bg-card border border-border rounded-lg px-3 py-2.5 hover:border-border/80 transition-all"
              >
                {photo ? (
                  <img
                    src={photo}
                    alt={lead.title}
                    className="w-14 h-10 rounded object-cover shrink-0 bg-muted"
                    onError={(e) => {
                      const t = e.currentTarget;
                      if (!t.src.includes("/api/proxy-image")) {
                        t.src = `/api/proxy-image?url=${encodeURIComponent(t.src)}`;
                      } else {
                        t.style.display = "none";
                      }
                    }}
                  />
                ) : (
                  <div className="w-14 h-10 rounded bg-muted shrink-0 flex items-center justify-center">
                    <Car className="h-4 w-4 text-muted-foreground" />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm truncate" data-testid={`text-title-${lead.id}`}>
                      {lead.year} {lead.make} {lead.model}
                    </span>
                    <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${sourceBadgeColor(lead.source)}`}>
                      {sourceLabel(lead.source)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                    <span data-testid={`text-price-${lead.id}`}>
                      {lead.price ? `$${lead.price.toLocaleString()}` : "No price"}
                    </span>
                    {spread !== null && (
                      <span className={`font-medium ${spreadColor(spread)}`} data-testid={`text-spread-${lead.id}`}>
                        Spread: {spread >= 0 ? "+" : ""}${spread.toLocaleString()}
                      </span>
                    )}
                    {spread === null && (
                      <span className="italic">No valuation yet</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {lead.listingUrl && (
                    <a
                      href={lead.listingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`link-listing-${lead.id}`}
                    >
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    </a>
                  )}
                  <Link href={`/lead/${lead.id}`}>
                    <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground hover:text-foreground px-2">
                      Detail
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    className="h-7 text-xs gap-1.5 bg-orange-500 hover:bg-orange-600 text-white"
                    onClick={() => pushMutation.mutate(lead.id)}
                    disabled={isPushing}
                    data-testid={`button-push-${lead.id}`}
                  >
                    <Rocket className="h-3 w-3" />
                    {isPushing ? "Pushing…" : "Push to Dashboard"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  LayoutDashboard,
  ExternalLink,
  Clock,
  Filter,
  Crosshair,
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
} from "lucide-react";
import { Link } from "wouter";

interface ArbitrageLead {
  id: number;
  year: string;
  year_int: number;
  make: string;
  model: string;
  source: string;
  auction_price: number;
  landed_cost: number;
  retail_offer: number;
  flip_margin: number;
  category: "instant_flip" | "safe_buy" | "pass";
  buy_score: number | null;
  vin: string;
  carmax_link: string;
  created_at: string;
}

interface ArbitrageResponse {
  leads: ArbitrageLead[];
  generated_at: string;
}

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

function categoryLabel(cat: string) {
  if (cat === "instant_flip") return "Instant Flip";
  if (cat === "safe_buy") return "Safe Buy";
  return "Pass";
}

function categoryColors(cat: string) {
  if (cat === "instant_flip")
    return {
      bg: "bg-green-500/10",
      border: "border-green-500/30",
      text: "text-green-400",
      badge: "bg-green-500 text-white",
    };
  if (cat === "safe_buy")
    return {
      bg: "bg-yellow-500/10",
      border: "border-yellow-500/30",
      text: "text-yellow-400",
      badge: "bg-yellow-500 text-black",
    };
  return {
    bg: "bg-red-500/10",
    border: "border-red-500/30",
    text: "text-red-400",
    badge: "bg-red-500 text-white",
  };
}

function timeAgo(dateStr: string): string {
  if (!dateStr) return "Unknown";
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

export default function Dashboard() {
  const [analogOnly, setAnalogOnly] = useState(false);

  const { data, isLoading } = useQuery<ArbitrageResponse>({
    queryKey: ["/api/arbitrage-report/data"],
  });

  const leads = data?.leads ?? [];
  const generatedAt = data?.generated_at ?? "";

  const filtered = analogOnly
    ? leads.filter((l) => l.year_int >= 1995 && l.year_int <= 2012)
    : leads;

  const instantFlips = filtered.filter((l) => l.category === "instant_flip");
  const safeBuys = filtered.filter((l) => l.category === "safe_buy");
  const passes = filtered.filter((l) => l.category === "pass");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Button variant="ghost" size="icon" data-testid="button-back">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <LayoutDashboard className="h-5 w-5 text-primary" />
            <h1 className="text-lg font-bold" data-testid="text-page-title">
              Arbitrage Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch
                id="analog-filter"
                checked={analogOnly}
                onCheckedChange={setAnalogOnly}
                data-testid="switch-analog-filter"
              />
              <Label
                htmlFor="analog-filter"
                className="text-sm text-muted-foreground cursor-pointer flex items-center gap-1"
              >
                <Filter className="h-3.5 w-3.5" />
                Only Analog Era
              </Label>
            </div>
            {generatedAt && (
              <div
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
                data-testid="text-last-updated"
              >
                <Clock className="h-3.5 w-3.5" />
                Updated {timeAgo(generatedAt)}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-testid="stats-grid">
          <Card className="p-4 bg-card border-border">
            <p className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
              Total Leads
            </p>
            <p className="text-2xl font-bold" data-testid="stat-total">
              {filtered.length}
            </p>
          </Card>
          <Card className="p-4 bg-green-500/10 border-green-500/20">
            <p className="text-xs uppercase tracking-wider text-green-400 mb-1">
              Instant Flips
            </p>
            <p className="text-2xl font-bold text-green-400" data-testid="stat-instant-flips">
              {instantFlips.length}
            </p>
          </Card>
          <Card className="p-4 bg-yellow-500/10 border-yellow-500/20">
            <p className="text-xs uppercase tracking-wider text-yellow-400 mb-1">
              Safe Buys
            </p>
            <p className="text-2xl font-bold text-yellow-400" data-testid="stat-safe-buys">
              {safeBuys.length}
            </p>
          </Card>
          <Card className="p-4 bg-red-500/10 border-red-500/20">
            <p className="text-xs uppercase tracking-wider text-red-400 mb-1">
              Pass
            </p>
            <p className="text-2xl font-bold text-red-400" data-testid="stat-pass">
              {passes.length}
            </p>
          </Card>
        </div>

        {isLoading && (
          <div className="text-center py-12 text-muted-foreground">
            Loading arbitrage data...
          </div>
        )}

        {!isLoading && filtered.length === 0 && (
          <Card className="p-8 text-center">
            <Crosshair className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
            <p className="text-muted-foreground">
              {analogOnly
                ? "No Analog Era (1995-2012) leads with retail offers found."
                : "No leads with retail offers found. Run the intelligence pipeline with VINs first."}
            </p>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((lead) => {
            const c = categoryColors(lead.category);
            return (
              <Card
                key={lead.id}
                className={`${c.bg} ${c.border} border overflow-hidden`}
                data-testid={`card-lead-${lead.id}`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-sm" data-testid={`text-title-${lead.id}`}>
                        {lead.year} {lead.make} {lead.model}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {lead.source.toUpperCase()}
                        {lead.vin && (
                          <span className="ml-2 font-mono text-[10px] opacity-60">
                            {lead.vin}
                          </span>
                        )}
                      </p>
                    </div>
                    <span
                      className={`${c.badge} text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider whitespace-nowrap`}
                      data-testid={`badge-category-${lead.id}`}
                    >
                      {categoryLabel(lead.category)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Auction</span>
                      <span>{formatCurrency(lead.auction_price)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Landed</span>
                      <span>{formatCurrency(lead.landed_cost)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Retail</span>
                      <span>{formatCurrency(lead.retail_offer)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Profit</span>
                      <span className={`font-bold ${c.text}`}>
                        {lead.flip_margin >= 0 ? (
                          <span className="inline-flex items-center gap-0.5">
                            <TrendingUp className="h-3 w-3" />
                            {formatCurrency(lead.flip_margin)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5">
                            <TrendingDown className="h-3 w-3" />
                            {formatCurrency(lead.flip_margin)}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  {lead.buy_score !== null && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            lead.buy_score >= 70
                              ? "bg-green-500"
                              : lead.buy_score >= 40
                                ? "bg-yellow-500"
                                : "bg-red-500"
                          }`}
                          style={{ width: `${lead.buy_score}%` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {lead.buy_score}/100
                      </span>
                    </div>
                  )}

                  {lead.year_int >= 1995 && lead.year_int <= 2012 && (
                    <div className="flex items-center gap-1 text-[11px] text-amber-400/80">
                      <ShieldCheck className="h-3 w-3" />
                      Analog Era — $1,000 repair buffer applied
                    </div>
                  )}

                  {lead.category === "instant_flip" && lead.carmax_link && (
                    <a
                      href={lead.carmax_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                      data-testid={`link-carmax-${lead.id}`}
                    >
                      <Button className="w-full bg-green-600 hover:bg-green-700 text-white font-bold">
                        <ExternalLink className="h-4 w-4 mr-2" />
                        GET CARMAX QUOTE
                      </Button>
                    </a>
                  )}

                  {lead.category === "safe_buy" && lead.carmax_link && (
                    <a
                      href={lead.carmax_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                      data-testid={`link-carmax-${lead.id}`}
                    >
                      <Button variant="outline" className="w-full border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10 font-semibold">
                        <ExternalLink className="h-4 w-4 mr-2" />
                        VERIFY ON CARMAX
                      </Button>
                    </a>
                  )}

                  {lead.created_at && (
                    <p className="text-[10px] text-muted-foreground/50 text-right">
                      {timeAgo(lead.created_at)}
                    </p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        {generatedAt && (
          <div
            className="text-center text-xs text-muted-foreground/60 pt-4 pb-8"
            data-testid="text-footer-legend"
          >
            Green = Flip Margin &gt; $2,500 (Instant Flip) | Yellow = $500 –
            $2,499 (Safe Buy) | Red = Below $500 or negative (Pass)
          </div>
        )}
      </main>
    </div>
  );
}

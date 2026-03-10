import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  ArrowLeft,
  TrendingUp,
  TrendingDown,
  Clock,
  MessageSquare,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Timer,
  Car,
  Gavel,
  Wrench,
  DollarSign,
  ArrowUpDown,
  Phone,
} from "lucide-react";
import { Link, useLocation } from "wouter";

interface DashboardLead {
  id: number;
  scrapeId: number;
  title: string;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  vin: string | null;
  mileage: number | null;
  price: number | null;
  source: string;
  pipelineStatus: string | null;
  estimateHigh: number | null;
  estimateLow: number | null;
  marketValue: number | null;
  retailCeiling: number | null;
  adjMmrManual: number | null;
  sellerName: string | null;
  sellerPhone: string | null;
  isHot: number;
  createdAt: string;
}

interface AuctionComp {
  id: number;
  title: string;
  year: number | null;
  make: string | null;
  model: string | null;
  hammerPrice: number | null;
  buyersPremium: number | null;
  totalPrice: number | null;
  soldDate: string | null;
  auctionHouse: string | null;
  condition: string | null;
  createdAt: string;
}

interface DashboardData {
  streetLeads: DashboardLead[];
  auctionLeads: DashboardLead[];
  valuationLeads: DashboardLead[];
  auctionComps: AuctionComp[];
  generatedAt: string;
}

function formatCurrency(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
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

function formatDate(dateStr: string): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function OfferCountdown({ createdAt }: { createdAt: string }) {
  const [timeLeft, setTimeLeft] = useState("");

  useEffect(() => {
    const update = () => {
      const expires = new Date(createdAt).getTime() + 72 * 60 * 60 * 1000;
      const diff = Math.max(0, expires - Date.now());
      if (diff === 0) { setTimeLeft("Expired"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      setTimeLeft(`${h}h ${m}m`);
    };
    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, [createdAt]);

  const expires = new Date(createdAt).getTime() + 72 * 60 * 60 * 1000;
  const isExpired = Date.now() > expires;

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-mono ${isExpired ? "text-red-400" : "text-orange-400"}`} data-testid="text-offer-countdown">
      <Timer className="w-3 h-3" />
      {timeLeft}
    </span>
  );
}

function getArbitrageColor(profit: number): { bg: string; border: string; text: string; label: string } {
  if (profit >= 3000) return { bg: "bg-green-500/10", border: "border-green-500/30", text: "text-green-400", label: "High" };
  if (profit >= 1500) return { bg: "bg-yellow-500/10", border: "border-yellow-500/30", text: "text-yellow-400", label: "Medium" };
  return { bg: "bg-red-500/10", border: "border-red-500/30", text: "text-red-400", label: "Low" };
}

type SortKey = "createdAt" | "year" | "profit" | "title";
type SortDir = "asc" | "desc";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [nextRefresh, setNextRefresh] = useState(300);

  const { data, isLoading, dataUpdatedAt } = useQuery<DashboardData>({
    queryKey: ["/api/dashboard/data"],
    refetchInterval: 300000,
  });

  useEffect(() => {
    setNextRefresh(300);
    const interval = setInterval(() => {
      setNextRefresh((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [dataUpdatedAt]);

  const streetLeads = data?.streetLeads ?? [];
  const auctionLeads = data?.auctionLeads ?? [];
  const valuationLeads = data?.valuationLeads ?? [];

  const recentOffers = useMemo(() => {
    return streetLeads
      .filter((l) => l.estimateHigh || l.estimateLow)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 20);
  }, [streetLeads]);

  const allLeads = useMemo(() => {
    const combined = [
      ...streetLeads.map((l) => ({ ...l, dataSource: "street" as const })),
      ...auctionLeads.map((l) => ({ ...l, dataSource: "auction" as const })),
      ...valuationLeads.map((l) => ({ ...l, dataSource: "valuation" as const })),
    ];

    return combined.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "createdAt") cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      else if (sortKey === "year") cmp = (a.year || 0) - (b.year || 0);
      else if (sortKey === "profit") cmp = getProfit(a) - getProfit(b);
      else if (sortKey === "title") cmp = (a.title || "").localeCompare(b.title || "");
      return sortDir === "desc" ? -cmp : cmp;
    });
  }, [streetLeads, auctionLeads, valuationLeads, sortKey, sortDir]);

  function getProfit(lead: DashboardLead): number {
    const bestExit = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
    const cost = lead.price || lead.estimateLow || 0;
    return bestExit - cost;
  }

  function getBestValue(lead: DashboardLead): number {
    return lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir(sortDir === "desc" ? "asc" : "desc");
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const SortIcon = ({ column }: { column: SortKey }) => {
    if (sortKey !== column) return <ArrowUpDown className="w-3 h-3 text-muted-foreground/50" />;
    return sortDir === "desc" ? <ChevronDown className="w-3 h-3 text-orange-400" /> : <ChevronUp className="w-3 h-3 text-orange-400" />;
  };

  const totalLeads = allLeads.length;
  const highProfit = allLeads.filter((l) => getProfit(l) >= 3000).length;
  const medProfit = allLeads.filter((l) => getProfit(l) >= 1500 && getProfit(l) < 3000).length;
  const lowProfit = allLeads.filter((l) => getProfit(l) < 1500).length;

  const refreshMin = Math.floor(nextRefresh / 60);
  const refreshSec = nextRefresh % 60;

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
              Dealer Command Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <RefreshCw className="h-3.5 w-3.5" />
            <span data-testid="text-refresh-timer">
              Refresh in {refreshMin}:{String(refreshSec).padStart(2, "0")}
            </span>
            {data?.generatedAt && (
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                Updated {timeAgo(data.generatedAt)}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-8">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3" data-testid="stats-grid">
          <Card className="p-4 bg-card border-border">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Total Leads</p>
            <p className="text-2xl font-bold" data-testid="stat-total">{totalLeads}</p>
          </Card>
          <Card className="p-4 bg-orange-500/10 border-orange-500/20">
            <p className="text-[10px] uppercase tracking-wider text-orange-400 mb-1 flex items-center gap-1"><Car className="w-3 h-3" /> Street</p>
            <p className="text-2xl font-bold text-orange-400" data-testid="stat-street">{streetLeads.length}</p>
          </Card>
          <Card className="p-4 bg-blue-500/10 border-blue-500/20">
            <p className="text-[10px] uppercase tracking-wider text-blue-400 mb-1 flex items-center gap-1"><Gavel className="w-3 h-3" /> Auction</p>
            <p className="text-2xl font-bold text-blue-400" data-testid="stat-auction">{auctionLeads.length}</p>
          </Card>
          <Card className="p-4 bg-purple-500/10 border-purple-500/20">
            <p className="text-[10px] uppercase tracking-wider text-purple-400 mb-1 flex items-center gap-1"><Wrench className="w-3 h-3" /> Appraisals</p>
            <p className="text-2xl font-bold text-purple-400" data-testid="stat-appraisals">{valuationLeads.length}</p>
          </Card>
          <Card className="p-4 bg-green-500/10 border-green-500/20">
            <p className="text-[10px] uppercase tracking-wider text-green-400 mb-1">Profit &gt; $3K</p>
            <p className="text-2xl font-bold text-green-400" data-testid="stat-high-profit">{highProfit}</p>
          </Card>
          <Card className="p-4 bg-yellow-500/10 border-yellow-500/20">
            <p className="text-[10px] uppercase tracking-wider text-yellow-400 mb-1">$1.5K–$3K</p>
            <p className="text-2xl font-bold text-yellow-400" data-testid="stat-med-profit">{medProfit}</p>
          </Card>
          <Card className="p-4 bg-red-500/10 border-red-500/20">
            <p className="text-[10px] uppercase tracking-wider text-red-400 mb-1">&lt; $1.5K</p>
            <p className="text-2xl font-bold text-red-400" data-testid="stat-low-profit">{lowProfit}</p>
          </Card>
        </div>

        <section data-testid="section-recent-offers">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-orange-400" />
              Recent Offers
            </h2>
            <span className="text-xs text-muted-foreground">{recentOffers.length} street lead offers</span>
          </div>
          {recentOffers.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No street lead offers yet. Submissions from FLCarbuys.com will appear here.</p>
            </Card>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm" data-testid="table-recent-offers">
                <thead>
                  <tr className="bg-muted/30 text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="text-left px-4 py-3 font-semibold">Timestamp</th>
                    <th className="text-left px-4 py-3 font-semibold">Vehicle</th>
                    <th className="text-right px-4 py-3 font-semibold">Offer Amount</th>
                    <th className="text-center px-4 py-3 font-semibold">Expire Timer</th>
                    <th className="text-center px-4 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOffers.map((lead) => (
                    <tr key={lead.id} className="border-t border-border hover:bg-muted/10 transition-colors cursor-pointer" onClick={() => setLocation(`/lead/${lead.id}`)} data-testid={`row-offer-${lead.id}`}>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap" data-testid={`text-offer-time-${lead.id}`}>
                        {formatDate(lead.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div>
                          <span className="font-semibold" data-testid={`text-offer-vehicle-${lead.id}`}>{lead.title}</span>
                          {lead.vin && <span className="text-[10px] text-muted-foreground font-mono ml-2">{lead.vin}</span>}
                        </div>
                        {lead.mileage && <span className="text-xs text-muted-foreground">{lead.mileage.toLocaleString()} mi</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-bold whitespace-nowrap" data-testid={`text-offer-amount-${lead.id}`}>
                        <span className="text-orange-400">
                          {formatCurrency(lead.estimateLow)} — {formatCurrency(lead.estimateHigh)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <OfferCountdown createdAt={lead.createdAt} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        {lead.sellerPhone ? (
                          <a href={`sms:${lead.sellerPhone}`} data-testid={`button-text-owner-${lead.id}`}>
                            <Button size="sm" variant="outline" className="h-8 px-3 text-xs border-green-500/40 text-green-400 hover:bg-green-500/10">
                              <MessageSquare className="w-3 h-3 mr-1" />
                              Text
                            </Button>
                          </a>
                        ) : (
                          <span className="text-xs text-muted-foreground/50">No phone</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section data-testid="section-evaluation-grid">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-green-400" />
              Evaluation Grid
            </h2>
            <div className="flex items-center gap-3 text-[10px]">
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-500" /> &gt; $3,000</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> $1,500–$3,000</span>
              <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> &lt; $1,500</span>
            </div>
          </div>

          {isLoading && (
            <div className="text-center py-12 text-muted-foreground">Loading dashboard data...</div>
          )}

          {!isLoading && allLeads.length === 0 && (
            <Card className="p-8 text-center">
              <p className="text-muted-foreground text-sm">No tracked vehicles yet. Street leads, auction scrapes, and appraisals will appear here.</p>
            </Card>
          )}

          {allLeads.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm" data-testid="table-evaluation-grid">
                <thead>
                  <tr className="bg-muted/30 text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="text-left px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("title")} data-testid="sort-title">
                      <span className="inline-flex items-center gap-1">Vehicle <SortIcon column="title" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold">Source</th>
                    <th className="text-center px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("year")} data-testid="sort-year">
                      <span className="inline-flex items-center gap-1">Year <SortIcon column="year" /></span>
                    </th>
                    <th className="text-right px-4 py-3 font-semibold">Asking / Cost</th>
                    <th className="text-right px-4 py-3 font-semibold">Market Value</th>
                    <th className="text-right px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("profit")} data-testid="sort-profit">
                      <span className="inline-flex items-center gap-1">Arb. Spread <SortIcon column="profit" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold cursor-pointer hover:text-foreground" onClick={() => toggleSort("createdAt")} data-testid="sort-date">
                      <span className="inline-flex items-center gap-1">Added <SortIcon column="createdAt" /></span>
                    </th>
                    <th className="text-center px-4 py-3 font-semibold">Contact</th>
                  </tr>
                </thead>
                <tbody>
                  {allLeads.map((lead) => {
                    const profit = getProfit(lead);
                    const arbColor = getArbitrageColor(profit);
                    const sourceLabel = lead.dataSource === "street" ? "Street" : lead.dataSource === "auction" ? "Auction" : "Appraisal";
                    const sourceBg = lead.dataSource === "street" ? "bg-orange-500/20 text-orange-400" : lead.dataSource === "auction" ? "bg-blue-500/20 text-blue-400" : "bg-purple-500/20 text-purple-400";

                    return (
                      <tr key={`${lead.dataSource}-${lead.id}`} className={`border-t border-border hover:bg-muted/10 transition-colors cursor-pointer`} onClick={() => setLocation(`/lead/${lead.id}`)} data-testid={`row-eval-${lead.id}`}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-orange-400 hover:text-orange-300 transition-colors" data-testid={`text-eval-title-${lead.id}`}>{lead.title}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {lead.vin && <span className="font-mono mr-2">{lead.vin}</span>}
                            {lead.mileage && <span>{lead.mileage.toLocaleString()} mi</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${sourceBg}`} data-testid={`badge-source-${lead.id}`}>
                            {sourceLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-muted-foreground">
                          {lead.year || "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-muted-foreground">
                          {lead.price ? formatCurrency(lead.price) : lead.estimateLow ? formatCurrency(lead.estimateLow) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatCurrency(getBestValue(lead))}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className={`inline-flex items-center gap-1 font-bold ${arbColor.text}`} data-testid={`text-eval-profit-${lead.id}`}>
                            {profit >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                            {formatCurrency(profit)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-muted-foreground whitespace-nowrap">
                          {timeAgo(lead.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {lead.sellerPhone ? (
                            <a href={`sms:${lead.sellerPhone}`} data-testid={`button-text-eval-${lead.id}`}>
                              <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-green-400 hover:bg-green-500/10">
                                <Phone className="w-3.5 h-3.5" />
                              </Button>
                            </a>
                          ) : (
                            <span className="text-muted-foreground/30">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="text-center text-xs text-muted-foreground/60 pt-4 pb-8" data-testid="text-footer-legend">
          Green = Profit &gt; $3,000 | Yellow = $1,500 – $3,000 | Red = &lt; $1,500 | Auto-refreshes every 5 minutes
        </footer>
      </main>
    </div>
  );
}

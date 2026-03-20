import { useState, useRef, useCallback } from "react";
import { useLocation } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { calcMmr } from "@/lib/mmr";
import {
  Gavel, Upload, CheckCircle, AlertTriangle, FileText, Trash2,
  Loader2, ExternalLink, FileSpreadsheet, Crosshair, RefreshCw,
  Package, Globe, Plus, ChevronDown, ChevronUp,
} from "lucide-react";
import Papa from "papaparse";

interface ScoredVehicle {
  title: string;
  year: number | null;
  make: string | null;
  model: string | null;
  mileage: number | null;
  price: number | null;
  vin: string | null;
  listingUrl: string | null;
  source: string;
  notes: string | null;
  mmr: ReturnType<typeof calcMmr> | null;
  scored: boolean;
}

interface SavedRunList {
  id: string;
  name: string;
  vehicleCount: number;
  dealCount: number;
  spreadsheetUrl?: string;
  createdAt: string;
  vehicles: ScoredVehicle[];
}

// ─── CSV row parser (existing logic preserved) ─────────────────────────────────
function detectField(row: Record<string, string>, candidates: string[]): string | null {
  for (const key of Object.keys(row)) {
    if (candidates.some(c => key.toLowerCase().includes(c.toLowerCase()))) {
      return row[key] || null;
    }
  }
  return null;
}

function parseRow(row: Record<string, string>): ScoredVehicle {
  const yearRaw   = detectField(row, ["year", "yr", "model year"]);
  const priceRaw  = detectField(row, ["price", "bid", "amount", "sale", "hammer"]);
  const mileRaw   = detectField(row, ["mile", "mileage", "odometer", "odo"]);
  const title     = detectField(row, ["title", "vehicle", "car", "description", "name"]) ?? Object.values(row).find(v => v.length > 5) ?? "Unknown Vehicle";
  const price     = priceRaw ? parseInt(priceRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const mileage   = mileRaw ? parseInt(mileRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const year      = yearRaw ? parseInt(yearRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const make      = detectField(row, ["make", "mfr", "manufacturer", "brand"]);
  const model     = detectField(row, ["model", "series", "trim"]);
  const vin       = detectField(row, ["vin", "vehicle id", "serial"]);
  const url       = detectField(row, ["url", "link", "href"]);
  const location  = detectField(row, ["location", "city", "lot", "state", "area"]);

  const mmr = make && model && year && mileage
    ? calcMmr(make, model, year, mileage, price ?? undefined)
    : null;

  return {
    title,
    price,
    mileage,
    year,
    make,
    model,
    vin,
    listingUrl: url,
    source: location ? `csv:${location}` : "csv",
    notes: null,
    mmr,
    scored: !!(mmr),
  };
}

function scoreVehicle(v: any): ScoredVehicle {
  const mmr = v.make && v.model && v.year && v.mileage
    ? calcMmr(v.make, v.model, parseInt(v.year), parseInt(v.mileage), v.price ?? undefined)
    : null;
  return { ...v, mmr, scored: true };
}

function calcEstNet(v: ScoredVehicle): number | null {
  if (!v.mmr || !v.price) return null;
  const acq = v.price;
  const recon = 1900;
  const fees = acq * 0.025 + 350;
  const holding = 360;
  const transport = 350;
  const total = acq + recon + fees + holding + transport;
  return Math.round((v.mmr.retail - total) * 0.97);
}

// ─── Manual entry sub-component ───────────────────────────────────────────────
function ManualVehicleEntry({ onAdd }: { onAdd: (v: ScoredVehicle) => void }) {
  const [form, setForm] = useState({ year: "", make: "", model: "", mileage: "", price: "", vin: "", notes: "" });

  const handleAdd = () => {
    if (!form.year || !form.make || !form.model) return;
    const year    = parseInt(form.year);
    const mileage = parseInt(form.mileage) || null;
    const price   = parseInt(form.price) || null;
    const mmr = calcMmr(form.make, form.model, year, mileage ?? 0, price ?? undefined);
    onAdd({
      title:      `${form.year} ${form.make} ${form.model}`,
      year,
      make:       form.make || null,
      model:      form.model || null,
      mileage,
      price,
      vin:        form.vin || null,
      listingUrl: null,
      source:     "manual_auction",
      notes:      form.notes || null,
      mmr,
      scored:     true,
    });
    setForm({ year: "", make: "", model: "", mileage: "", price: "", vin: "", notes: "" });
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {([
        { key: "year",    placeholder: "Year",      type: "number" },
        { key: "make",    placeholder: "Make",      type: "text"   },
        { key: "model",   placeholder: "Model",     type: "text"   },
        { key: "mileage", placeholder: "Mileage",   type: "number" },
        { key: "price",   placeholder: "Ask / Bid", type: "number" },
        { key: "vin",     placeholder: "VIN (opt)", type: "text"   },
      ] as const).map(field => (
        <Input
          key={field.key}
          type={field.type}
          placeholder={field.placeholder}
          value={(form as any)[field.key]}
          onChange={e => setForm(f => ({ ...f, [field.key]: e.target.value }))}
          className="text-sm h-8"
          data-testid={`input-manual-${field.key}`}
        />
      ))}
      <Button
        onClick={handleAdd}
        disabled={!form.year || !form.make || !form.model}
        size="sm"
        className="h-8 col-span-2 sm:col-span-1"
        data-testid="button-add-manual"
      >
        <Plus className="w-3.5 h-3.5 mr-1" />
        Add Vehicle
      </Button>
    </div>
  );
}

// ─── Verdict badge ─────────────────────────────────────────────────────────────
function VerdictBadge({ verdict, label }: { verdict?: string; label?: string }) {
  if (!label) return <span className="text-muted-foreground">—</span>;
  const cls =
    verdict === "snipe" ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" :
    verdict === "good"  ? "bg-blue-500/20 text-blue-300 border-blue-500/30" :
    verdict === "fair"  ? "bg-amber-500/20 text-amber-300 border-amber-500/30" :
    "bg-red-500/20 text-red-400 border-red-500/30";
  return (
    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${cls}`}>
      {label}
    </span>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────
export default function AuctionImporter() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tab state
  const [activeTab, setActiveTab] = useState<"csv" | "url">("csv");

  // CSV upload state
  const [fileName, setFileName] = useState<string | null>(null);

  // URL scraper state
  const [auctionUrl, setAuctionUrl] = useState("");
  const [auctionType, setAuctionType] = useState<"hibid" | "carsandbids" | "baconsauto" | "other">("hibid");
  const [scraping, setScraping] = useState(false);

  // Scored vehicles
  const [scoredVehicles, setScoredVehicles] = useState<ScoredVehicle[]>([]);

  // Selection
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const toggleSelect = (i: number) => setSelected(prev => {
    const s = new Set(prev);
    s.has(i) ? s.delete(i) : s.add(i);
    return s;
  });
  const toggleAll = () => setSelected(prev =>
    prev.size === filteredVehicles.length ? new Set() : new Set(filteredVehicles.map((_, i) => i))
  );

  // Filter / sort
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("gap_desc");

  // Action states
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const [showNavPrompt, setShowNavPrompt] = useState(false);

  // Saved run lists (localStorage)
  const [savedRunLists, setSavedRunLists] = useState<SavedRunList[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("auction_run_lists") || "[]");
    } catch {
      return [];
    }
  });

  const saveRunList = useCallback((name: string, vehicles: ScoredVehicle[], spreadsheetUrl?: string) => {
    const entry: SavedRunList = {
      id: Date.now().toString(),
      name,
      vehicleCount: vehicles.length,
      dealCount: vehicles.filter(v => v.mmr?.verdict === "snipe" || v.mmr?.verdict === "good").length,
      spreadsheetUrl,
      createdAt: new Date().toISOString(),
      vehicles,
    };
    setSavedRunLists(prev => {
      const updated = [entry, ...prev].slice(0, 10);
      localStorage.setItem("auction_run_lists", JSON.stringify(updated));
      return updated;
    });
  }, []);

  // ─── CSV file handler ──────────────────────────────────────────────────────
  function handleFile(file: File) {
    setFileName(file.name);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed = (results.data as Record<string, string>[]).map(parseRow);
        setScoredVehicles(parsed);
        setSelected(new Set());
        setFilter("all");
        setSortBy("gap_desc");
        toast({ title: "File parsed", description: `${parsed.length} vehicles scored against MMR.` });
      },
      error: (err: Error) => {
        toast({ title: "Parse error", description: err.message, variant: "destructive" });
      },
    });
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  // ─── URL scraper ───────────────────────────────────────────────────────────
  const handleScrapeUrl = async () => {
    if (!auctionUrl.trim()) return;
    setScraping(true);
    try {
      const res = await fetch("/api/auction/scrape-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: auctionUrl, auctionType }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      if (data.vehicles.length === 0) {
        toast({
          title: "No vehicles found",
          description: "The page may require JavaScript rendering or login. Try the CSV upload option instead.",
          variant: "destructive",
        });
        return;
      }

      const scored = (data.vehicles as any[]).map(scoreVehicle);
      setScoredVehicles(prev => [...prev, ...scored]);
      setSelected(new Set());
      setFilter("all");
      setSortBy("gap_desc");
      toast({
        title: `${scored.length} vehicles scraped`,
        description: `From ${auctionType} · All scored against MMR`,
      });
    } catch (err: any) {
      toast({
        title: "Scrape failed",
        description: err.message || "Try the CSV upload option instead",
        variant: "destructive",
      });
    } finally {
      setScraping(false);
    }
  };

  const handleManualAdd = (v: ScoredVehicle) => {
    setScoredVehicles(prev => [...prev, v]);
    toast({ title: "Vehicle added", description: v.title });
  };

  // ─── Filter + sort ─────────────────────────────────────────────────────────
  const filteredVehicles = scoredVehicles
    .filter(v => {
      if (filter === "snipe") return v.mmr?.verdict === "snipe";
      if (filter === "good")  return v.mmr?.verdict === "snipe" || v.mmr?.verdict === "good";
      if (filter === "profit") {
        const net = calcEstNet(v);
        return net !== null && net > 0;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "gap_desc") return (b.mmr?.gap ?? -Infinity) - (a.mmr?.gap ?? -Infinity);
      const na = calcEstNet(a) ?? -Infinity;
      const nb = calcEstNet(b) ?? -Infinity;
      return nb - na;
    });

  // ─── Export to Sheets ──────────────────────────────────────────────────────
  const handleExportToSheets = async () => {
    setExporting(true);
    try {
      const toExport = selected.size > 0
        ? scoredVehicles.filter((_, i) => selected.has(i))
        : scoredVehicles;

      let sheetName = "Auction Run List";
      try {
        if (auctionUrl) sheetName = new URL(auctionUrl).hostname;
      } catch {}

      const res = await fetch("/api/auction/export-to-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicles: toExport, auctionName: sheetName }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      saveRunList(sheetName, toExport, data.spreadsheetUrl);

      toast({ title: `${data.rowsExported} vehicles exported`, description: "Opening Google Sheet…" });
      window.open(data.spreadsheetUrl, "_blank");
    } catch (err: any) {
      toast({ title: "Export failed", description: err.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  // ─── Import as leads ───────────────────────────────────────────────────────
  const handleImportLeads = async (vehicles: ScoredVehicle[]) => {
    if (!vehicles.length) {
      toast({ title: "No vehicles to import", variant: "destructive" });
      return;
    }
    setImporting(true);
    let imported = 0;
    let failed = 0;

    for (const v of vehicles) {
      try {
        await apiRequest("POST", "/api/leads/manual", {
          title:           v.title || `${v.year} ${v.make} ${v.model}`,
          make:            v.make,
          model:           v.model,
          year:            v.year,
          mileage:         v.mileage,
          price:           v.price,
          vin:             v.vin,
          source:          "AUCTION_IMPORT",
          listingUrl:      v.listingUrl,
          description:     v.notes,
          mmrAtTimeOfLead: v.mmr?.mmr ?? null,
          mmrRetailAtTime: v.mmr?.retail ?? null,
          isHot:           v.mmr?.verdict === "snipe" ? 1 : 0,
          dealScore:       v.mmr
            ? (v.mmr.verdict === "snipe" ? 85 : v.mmr.verdict === "good" ? 70 : v.mmr.verdict === "fair" ? 50 : 30)
            : null,
        });
        imported++;
      } catch {
        failed++;
      }
    }

    setImporting(false);
    setImportedCount(prev => prev + imported);

    queryClient.invalidateQueries({ queryKey: ["/api/scrapes"] });
    queryClient.invalidateQueries({ queryKey: ["/api/leads"] });

    toast({
      title: `${imported} leads imported`,
      description: failed > 0
        ? `${failed} failed · Check Lead Hunter for imported vehicles`
        : "All vehicles added to Lead Hunter with MMR pre-scored",
    });

    if (imported > 0) setShowNavPrompt(true);
  };

  const handleImportSingle = (v: ScoredVehicle) => handleImportLeads([v]);

  // ─── Stats ─────────────────────────────────────────────────────────────────
  const dealCount   = scoredVehicles.filter(v => v.mmr?.verdict === "snipe" || v.mmr?.verdict === "good").length;
  const scoredCount = scoredVehicles.filter(v => v.mmr).length;
  const avgGap      = scoredCount > 0
    ? Math.round(scoredVehicles.filter(v => v.mmr?.gapPct).reduce((s, v) => s + (v.mmr?.gapPct ?? 0), 0) / Math.max(1, scoredCount))
    : 0;
  const totalPotential = scoredVehicles.reduce((sum, v) => {
    const net = calcEstNet(v);
    return sum + Math.max(0, net ?? 0);
  }, 0);

  return (
    <div className="flex flex-col h-full" data-testid="auction-importer-page">
      {/* ── Header ── */}
      <div className="shrink-0 px-4 py-3 border-b flex items-center gap-2 flex-wrap">
        <Gavel className="w-5 h-5 text-primary" />
        <h1 className="text-base font-bold tracking-tight">Auction Intel</h1>
        {scoredVehicles.length > 0 && (
          <Badge variant="secondary">{scoredVehicles.length} vehicles</Badge>
        )}
        {dealCount > 0 && (
          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
            {dealCount} deals
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-2 flex-wrap">
          {scoredVehicles.length > 0 && (
            <>
              {selected.size > 0 && (
                <Button
                  onClick={() => handleImportLeads(scoredVehicles.filter((_, i) => selected.has(i)))}
                  disabled={importing}
                  size="sm"
                  data-testid="button-import-selected"
                >
                  {importing ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5 mr-1.5" />}
                  Import Selected ({selected.size})
                </Button>
              )}
              <Button
                onClick={() => handleImportLeads(scoredVehicles.filter(v => v.mmr?.verdict === "snipe" || v.mmr?.verdict === "good"))}
                disabled={importing || dealCount === 0}
                variant="outline"
                size="sm"
                data-testid="button-import-good"
              >
                <Crosshair className="w-3.5 h-3.5 mr-1.5" />
                Import Good Deals ({dealCount})
              </Button>
              <Button
                onClick={handleExportToSheets}
                disabled={exporting}
                variant="outline"
                size="sm"
                data-testid="button-export-sheets"
              >
                {exporting ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />}
                Export to Sheets
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => { setScoredVehicles([]); setSelected(new Set()); setFileName(null); }}
                data-testid="button-clear-auction"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />
                Clear
              </Button>
            </>
          )}
        </div>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-4">

          {/* ── Nav prompt ── */}
          {showNavPrompt && importedCount > 0 && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-emerald-300">{importedCount} vehicles imported as leads</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  All imported vehicles are in Lead Hunter with MMR pre-scored and ready for analysis
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Button size="sm" onClick={() => setLocation("/")} data-testid="button-go-lead-hunter">
                  Go to Lead Hunter
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowNavPrompt(false)}>
                  Stay Here
                </Button>
              </div>
            </div>
          )}

          {/* ── Tabs ── */}
          <div className="flex gap-1 border-b">
            {[
              { key: "csv", label: "Upload CSV", icon: Upload },
              { key: "url", label: "Paste URL", icon: Globe },
            ].map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as "csv" | "url")}
                className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  activeTab === tab.key
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                data-testid={`tab-${tab.key}`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── CSV Tab ── */}
          {activeTab === "csv" && (
            <div className="space-y-4">
              <div
                className="border-2 border-dashed border-border/60 rounded-xl p-8 text-center cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-colors"
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                onClick={() => fileInputRef.current?.click()}
                data-testid="auction-drop-zone"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                  data-testid="input-auction-file"
                />
                <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
                <p className="font-medium text-sm mb-1">Drop your auction run list CSV here</p>
                <p className="text-xs text-muted-foreground">
                  or click to browse · Columns are auto-detected (Year, Make, Model, Price, Mileage, VIN, etc.)
                </p>
                {fileName && <p className="text-xs text-primary mt-2 font-medium">📄 {fileName}</p>}
              </div>
              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">How It Works</span>
                </div>
                <div className="text-xs text-muted-foreground space-y-1">
                  <p>1. Export your auction run list as a CSV (Manheim, Adesa, HiBid, OPENLANE, etc.)</p>
                  <p>2. Drop it above — columns like Year, Make, Model, Price, Mileage, VIN are auto-detected</p>
                  <p>3. Every vehicle is instantly scored against MMR wholesale and retail values</p>
                  <p>4. Export to Google Sheets or import into Lead Hunter with one click</p>
                </div>
              </Card>
            </div>
          )}

          {/* ── URL Tab ── */}
          {activeTab === "url" && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Auction Listing or Run List URL
                </label>
                <div className="flex gap-2">
                  <Input
                    value={auctionUrl}
                    onChange={e => setAuctionUrl(e.target.value)}
                    placeholder="https://hibid.com/auction/12345 or https://carsandbids.com/..."
                    className="flex-1 font-mono text-sm"
                    data-testid="input-auction-url"
                    onKeyDown={e => { if (e.key === "Enter") handleScrapeUrl(); }}
                  />
                  <Button
                    onClick={handleScrapeUrl}
                    disabled={!auctionUrl.trim() || scraping}
                    data-testid="button-scrape-url"
                  >
                    {scraping
                      ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Scraping…</>
                      : <><RefreshCw className="w-4 h-4 mr-2" />Scrape Listing</>
                    }
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Paste any HiBid auction page, Cars & Bids listing, or any auction site URL. Vehicle data is
                  extracted server-side and scored instantly against MMR.
                </p>
              </div>

              <div className="flex gap-2 flex-wrap">
                {(["hibid", "carsandbids", "baconsauto", "other"] as const).map(type => (
                  <button
                    key={type}
                    onClick={() => setAuctionType(type)}
                    className={`px-3 py-1 text-xs rounded border font-medium transition-colors ${
                      auctionType === type
                        ? "bg-primary text-primary-foreground border-primary"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                    data-testid={`btn-auction-type-${type}`}
                  >
                    {type === "hibid" ? "HiBid" : type === "carsandbids" ? "Cars & Bids" : type === "baconsauto" ? "Bacon's Auto" : "Other Auction"}
                  </button>
                ))}
              </div>

              <div className="border-t pt-4">
                <p className="text-xs text-muted-foreground mb-3">
                  If URL scraping returns 0 vehicles (JavaScript-heavy sites), use manual entry:
                </p>
                <ManualVehicleEntry onAdd={handleManualAdd} />
              </div>
            </div>
          )}

          {/* ── Results ── */}
          {scoredVehicles.length > 0 && (
            <div className="space-y-3">
              {/* Stats bar */}
              <div className="flex items-center gap-4 px-4 py-2.5 bg-card/50 border rounded-md text-xs flex-wrap">
                <span className="text-muted-foreground">{scoredVehicles.length} vehicles scored</span>
                <span className="text-emerald-400 font-bold">{dealCount} deals worth pursuing</span>
                {scoredCount > 0 && (
                  <span className="text-amber-400">Avg gap: {avgGap}%</span>
                )}
                {totalPotential > 0 && (
                  <span className="text-primary font-medium">
                    Total potential profit: ${totalPotential.toLocaleString()}
                  </span>
                )}
                {scoredVehicles.some(r => !r.price || !r.mileage) && (
                  <span className="flex items-center gap-1 text-amber-300 ml-auto">
                    <AlertTriangle className="w-3 h-3" />
                    Some vehicles missing price/mileage
                  </span>
                )}
              </div>

              {/* Filter toolbar */}
              <div className="flex gap-2 flex-wrap items-center">
                <span className="text-xs text-muted-foreground">Show:</span>
                {[
                  { key: "all",    label: "All" },
                  { key: "snipe",  label: "🎯 Snipe Only" },
                  { key: "good",   label: "Good+" },
                  { key: "profit", label: "Profitable" },
                ].map(f => (
                  <button
                    key={f.key}
                    onClick={() => setFilter(f.key)}
                    className={`px-2 py-1 text-xs rounded border transition-colors ${
                      filter === f.key
                        ? "bg-primary text-primary-foreground border-primary"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                    data-testid={`filter-${f.key}`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  onClick={() => setSortBy(sortBy === "gap_desc" ? "profit_desc" : "gap_desc")}
                  className="px-2 py-1 text-xs rounded border border-border text-muted-foreground hover:border-primary/40 ml-auto"
                  data-testid="button-sort"
                >
                  Sort: {sortBy === "gap_desc" ? "Biggest Gap" : "Best Profit"}
                </button>
              </div>

              {/* Table */}
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b bg-muted/30">
                      <tr>
                        <th className="px-3 py-2 w-8">
                          <Checkbox
                            checked={selected.size === filteredVehicles.length && filteredVehicles.length > 0}
                            onCheckedChange={toggleAll}
                            data-testid="checkbox-select-all"
                          />
                        </th>
                        <th className="text-left px-3 py-2 text-muted-foreground font-medium">Vehicle</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Bid/Ask</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">MMR</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Retail</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Gap</th>
                        <th className="px-3 py-2 text-muted-foreground font-medium">Verdict</th>
                        <th className="text-right px-3 py-2 text-muted-foreground font-medium">Est Net</th>
                        <th className="px-3 py-2 text-muted-foreground font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {filteredVehicles.map((v, i) => {
                        const net = calcEstNet(v);
                        return (
                          <tr
                            key={i}
                            className={`border-b border-border/50 hover:bg-muted/20 ${selected.has(i) ? "bg-primary/5" : ""}`}
                            data-testid={`row-auction-${i}`}
                          >
                            <td className="px-3 py-2">
                              <Checkbox
                                checked={selected.has(i)}
                                onCheckedChange={() => toggleSelect(i)}
                                data-testid={`checkbox-vehicle-${i}`}
                              />
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-medium text-sm">
                                {v.title || `${v.year} ${v.make} ${v.model}`}
                              </div>
                              {v.vin && (
                                <div className="text-[10px] text-muted-foreground font-mono">{v.vin}</div>
                              )}
                              {v.mileage && (
                                <div className="text-xs text-muted-foreground">{v.mileage.toLocaleString()} mi</div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-sm">
                              {v.price ? `$${v.price.toLocaleString()}` : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-sm text-primary">
                              {v.mmr ? `$${v.mmr.mmr.toLocaleString()}` : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-sm text-emerald-400">
                              {v.mmr ? `$${v.mmr.retail.toLocaleString()}` : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-3 py-2 text-right text-sm">
                              {v.mmr && v.price ? (
                                <span className={v.mmr.gap > 0 ? "text-emerald-400 font-bold" : "text-red-400"}>
                                  {v.mmr.gap > 0 ? `↓ ${v.mmr.gapPct}%` : `↑ ${Math.abs(v.mmr.gapPct ?? 0)}%`}
                                </span>
                              ) : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              <VerdictBadge verdict={v.mmr?.verdict} label={v.mmr?.verdictLabel} />
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-sm">
                              {net !== null ? (
                                <span className={net >= 0 ? "text-emerald-400 font-bold" : "text-red-400"}>
                                  {net >= 0 ? "+" : ""}${net.toLocaleString()}
                                </span>
                              ) : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 px-2 text-xs"
                                  onClick={() => handleImportSingle(v)}
                                  data-testid={`button-import-single-${i}`}
                                >
                                  Import
                                </Button>
                                {v.listingUrl && (
                                  <a
                                    href={v.listingUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center h-6 px-2 text-xs text-primary hover:underline"
                                    data-testid={`link-view-${i}`}
                                  >
                                    View
                                    <ExternalLink className="w-3 h-3 ml-0.5" />
                                  </a>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* ── Saved Run Lists ── */}
          {savedRunLists.length > 0 && (
            <div className="space-y-2 pt-2 border-t">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" />
                Recent Run Lists
              </h3>
              {savedRunLists.map(list => (
                <div
                  key={list.id}
                  className="flex items-center justify-between p-3 rounded border border-border hover:border-primary/30 transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium">{list.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {list.vehicleCount} vehicles · {list.dealCount} deals · {new Date(list.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setScoredVehicles(list.vehicles);
                        setSelected(new Set());
                        toast({ title: `Loaded ${list.name}`, description: `${list.vehicleCount} vehicles restored` });
                      }}
                      data-testid={`button-reload-${list.id}`}
                    >
                      Reload
                    </Button>
                    {list.spreadsheetUrl && (
                      <a href={list.spreadsheetUrl} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="outline">
                          <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                          Sheet
                        </Button>
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      </ScrollArea>
    </div>
  );
}

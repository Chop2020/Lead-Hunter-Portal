import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Gavel, Upload, CheckCircle, AlertTriangle, FileText, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import Papa from "papaparse";

interface AuctionRow {
  title: string;
  price: number | null;
  mileage: number | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  url: string | null;
  location: string | null;
  rawRow: Record<string, string>;
}

function detectField(row: Record<string, string>, candidates: string[]): string | null {
  for (const key of Object.keys(row)) {
    if (candidates.some(c => key.toLowerCase().includes(c.toLowerCase()))) {
      return row[key] || null;
    }
  }
  return null;
}

function parseRow(row: Record<string, string>): AuctionRow {
  const yearRaw = detectField(row, ["year", "yr", "model year"]);
  const priceRaw = detectField(row, ["price", "bid", "amount", "sale", "hammer"]);
  const mileRaw = detectField(row, ["mile", "mileage", "odometer", "odo"]);

  const title = detectField(row, ["title", "vehicle", "car", "description", "name"]) ?? Object.values(row).find(v => v.length > 5) ?? "Unknown Vehicle";
  const price = priceRaw ? parseInt(priceRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const mileage = mileRaw ? parseInt(mileRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const year = yearRaw ? parseInt(yearRaw.replace(/[^0-9]/g, ""), 10) || null : null;
  const make = detectField(row, ["make", "mfr", "manufacturer", "brand"]);
  const model = detectField(row, ["model", "series", "trim"]);
  const vin = detectField(row, ["vin", "vehicle id", "serial"]);
  const url = detectField(row, ["url", "link", "href"]);
  const location = detectField(row, ["location", "city", "lot", "state", "area"]);

  return { title, price, mileage, year, make, model, vin, url, location, rawRow: row };
}

export default function AuctionImporter() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<AuctionRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [imported, setImported] = useState(false);

  const importMutation = useMutation({
    mutationFn: async () => {
      const results = [];
      for (const row of rows) {
        const payload = {
          title: row.title,
          price: row.price,
          mileage: row.mileage,
          year: row.year,
          make: row.make,
          model: row.model,
          vin: row.vin,
          listingUrl: row.url ?? `auction-import-${Date.now()}-${Math.random()}`,
          dealerName: row.location,
          source: "AUCTION_IMPORT",
          isHot: false,
        };
        try {
          const res = await apiRequest("POST", "/api/leads/manual", payload);
          results.push(await res.json());
        } catch {
          // skip duplicates silently
        }
      }
      return results;
    },
    onSuccess: (results) => {
      toast({ title: "Auction import complete", description: `${results.length} leads added to pipeline.` });
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      setImported(true);
    },
    onError: (error: Error) => {
      toast({ title: "Import failed", description: error.message, variant: "destructive" });
    },
  });

  function handleFile(file: File) {
    setFileName(file.name);
    setImported(false);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsed = (results.data as Record<string, string>[]).map(parseRow);
        setRows(parsed);
        toast({ title: "File parsed", description: `${parsed.length} rows detected.` });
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

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }

  return (
    <div className="flex flex-col h-full" data-testid="auction-importer-page">
      <div className="shrink-0 px-4 py-3 border-b flex items-center gap-2">
        <Gavel className="w-5 h-5 text-primary" />
        <h1 className="text-base font-bold tracking-tight">Auction Run List Importer</h1>
        {rows.length > 0 && <Badge variant="secondary">{rows.length} vehicles</Badge>}
        {imported && <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 ml-auto">Imported ✓</Badge>}
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-4">

          {/* Drop zone */}
          <div
            className="border-2 border-dashed border-border/60 rounded-xl p-8 text-center cursor-pointer hover:border-primary/40 hover:bg-primary/5 transition-colors"
            onDrop={handleDrop}
            onDragOver={e => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            data-testid="auction-drop-zone"
          >
            <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleInputChange} data-testid="input-auction-file" />
            <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="font-medium text-sm mb-1">Drop your auction run list CSV here</p>
            <p className="text-xs text-muted-foreground">or click to browse · Columns are auto-detected (Year, Make, Model, Price, Mileage, VIN, etc.)</p>
            {fileName && <p className="text-xs text-primary mt-2 font-medium">📄 {fileName}</p>}
          </div>

          {/* Instructions */}
          <Card className="p-4 space-y-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">How It Works</span>
            </div>
            <div className="text-xs text-muted-foreground space-y-1">
              <p>1. Export your auction run list as a CSV (Manheim, Adesa, HiBid, OPENLANE, etc.)</p>
              <p>2. Drop it above — columns like Year, Make, Model, Price, Mileage, VIN are auto-detected</p>
              <p>3. Review the parsed rows below, then click Import to push them into the Lead Hunter pipeline</p>
              <p>4. Each vehicle gets full MMR scoring, Flip P&L estimation, and comps matching</p>
            </div>
          </Card>

          {/* Preview table */}
          {rows.length > 0 && (
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{rows.length} vehicles ready to import</span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setRows([]); setFileName(null); setImported(false); }}
                    className="h-7 px-2.5 text-xs"
                    data-testid="button-clear-auction"
                  >
                    <Trash2 className="w-3 h-3 mr-1" /> Clear
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => importMutation.mutate()}
                    disabled={importMutation.isPending || imported}
                    className="h-7 px-3 text-xs bg-primary text-primary-foreground"
                    data-testid="button-import-auction"
                  >
                    {importMutation.isPending ? (
                      <span className="flex items-center gap-1.5"><span className="animate-spin">⏳</span> Importing…</span>
                    ) : imported ? (
                      <span className="flex items-center gap-1.5"><CheckCircle className="w-3 h-3" /> Imported</span>
                    ) : (
                      <span className="flex items-center gap-1.5"><Gavel className="w-3 h-3" /> Import All</span>
                    )}
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-muted/30">
                    <tr>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium w-8">#</th>
                      <th className="text-left px-4 py-2 text-muted-foreground font-medium">Vehicle</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Price</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-medium">Mileage</th>
                      <th className="text-left px-3 py-2 text-muted-foreground font-medium">VIN</th>
                      <th className="text-left px-3 py-2 text-muted-foreground font-medium">Location</th>
                      <th className="px-3 py-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {rows.map((row, idx) => (
                      <>
                        <tr
                          key={idx}
                          className="hover:bg-muted/20 transition-colors cursor-pointer"
                          onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
                          data-testid={`row-auction-${idx}`}
                        >
                          <td className="px-4 py-2.5 text-muted-foreground">{idx + 1}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-foreground">
                              {row.year} {row.make} {row.model}
                            </div>
                            <div className="text-muted-foreground truncate max-w-[200px]">{row.title}</div>
                          </td>
                          <td className="text-right px-3 py-2.5 font-mono font-semibold">
                            {row.price ? `$${row.price.toLocaleString()}` : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="text-right px-3 py-2.5 font-mono">
                            {row.mileage ? `${row.mileage.toLocaleString()} mi` : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-muted-foreground">
                            {row.vin ? (
                              <span className="flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0" />
                                {row.vin.slice(0, 8)}…
                              </span>
                            ) : <span className="text-muted-foreground/40">—</span>}
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground">{row.location ?? "—"}</td>
                          <td className="px-3 py-2.5 text-muted-foreground">
                            {expandedIdx === idx ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </td>
                        </tr>
                        {expandedIdx === idx && (
                          <tr key={`${idx}-detail`} className="bg-muted/10">
                            <td colSpan={7} className="px-6 py-3">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                {Object.entries(row.rawRow).map(([k, v]) => (
                                  v ? (
                                    <div key={k}>
                                      <span className="text-muted-foreground block">{k}</span>
                                      <span className="font-medium truncate">{v}</span>
                                    </div>
                                  ) : null
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>

              {rows.some(r => !r.price || !r.mileage) && (
                <div className="px-4 py-2.5 border-t bg-amber-500/5 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <p className="text-xs text-amber-300">Some rows have missing price or mileage. They'll still import — MMR scoring will use available data.</p>
                </div>
              )}
            </Card>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

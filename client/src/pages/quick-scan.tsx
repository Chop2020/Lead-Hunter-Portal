import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "wouter";
import { calcMmr } from "@/lib/mmr";
import { calcFlipEstimate } from "@/lib/flip-estimator";
import {
  VEHICLE_YEARS,
  VEHICLE_MAKES,
  getModelsForMake,
  getTrimsForModel,
} from "@/lib/vehicle-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VinScanButton } from "@/components/vin-scanner";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  Zap, Search, ClipboardList, RotateCcw,
  ChevronDown, Check, TrendingUp,
  Gavel, BarChart2, Plus, Loader2, Calendar, Sun, Moon, FileText,
} from "lucide-react";
import { useThemeContext } from "@/contexts/theme-context";
import { sendToAppraisal } from "@/lib/send-to-appraisal";
import { SessionSelector } from "@/components/session-selector";
import { queryClient } from "@/lib/queryClient";

export default function QuickScan() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [mode, setMode] = useState<"vin" | "manual" | "log">("manual");
  const [vin, setVin] = useState("");
  const [vinLoading, setVinLoading] = useState(false);
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [mileage, setMileage] = useState("");
  const [mileageEstimated, setMileageEstimated] = useState(false);
  const [trim, setTrim] = useState("");
  const [askingPrice, setAskingPrice] = useState("");
  const [result, setResult] = useState<any>(null);
  const [fieldLog, setFieldLog] = useState<any[]>([]);

  const [reconBuffer, setReconBuffer] = useState(1200);
  const [profitTarget, setProfitTarget] = useState(1500);
  const [showBidParams, setShowBidParams] = useState(false);

  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [actualSaleInput, setActualSaleInput] = useState("");

  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [activeSessionName, setActiveSessionName] = useState("");
  const [savingToSession, setSavingToSession] = useState(false);
  const { theme, toggleTheme } = useThemeContext();
  const decodingRef = useRef(false);

  useEffect(() => {
    const today = new Date().toDateString();
    const stored = localStorage.getItem(`field_log_${today}`);
    if (stored) {
      try { setFieldLog(JSON.parse(stored)); } catch {}
    }
  }, []);

  useEffect(() => {
    if (fieldLog.length === 0) return;
    const today = new Date().toDateString();
    localStorage.setItem(`field_log_${today}`, JSON.stringify(fieldLog));
  }, [fieldLog]);

  // Auto-estimate mileage when year/make/model set but mileage is empty
  useEffect(() => {
    if (mileage) {
      setMileageEstimated(false);
      return;
    }
    if (!year || !make || !model) return;
    const yearNum = parseInt(year);
    if (isNaN(yearNum)) return;
    const age = new Date().getFullYear() - yearNum;
    if (age <= 0) return;
    setMileage(String(age * 13000));
    setMileageEstimated(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, make, model]);

  const handleVinDecode = async (vinOverride?: string) => {
    const v = (vinOverride ?? vin).replace(/\s/g, "").toUpperCase();
    if (v.length !== 17) return;
    setVinLoading(true);
    try {
      const res = await fetch("/api/vin/decode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vin: v }),
      });
      const data = await res.json();
      if (data.success || data.make || data.year) {
        decodingRef.current = true;
        setYear(String(data.year || ""));
        // Normalize NHTSA casing to match VEHICLE_MAKES list
        // NHTSA returns "TOYOTA" but list has "Toyota"
        const normMake = VEHICLE_MAKES.find(
          m => m.toLowerCase() === (data.make || "").toLowerCase()
        ) || data.make || "";

        const normModel = getModelsForMake(normMake).find(
          m => m.toLowerCase() === (data.model || "").toLowerCase()
        ) || data.model || "";

        const normTrim = getTrimsForModel(normModel).find(
          t => t.toLowerCase() === (data.trim || "").toLowerCase()
        ) || data.trim || "";

        setMake(normMake);
        setModel(normModel);
        setTrim(normTrim);
        setMode("manual");
        // Use setTimeout to reset flag AFTER React
        // has finished processing all state updates
        setTimeout(() => {
          decodingRef.current = false;
        }, 500);
        toast({ title: "VIN decoded", description: `${data.year || ""} ${data.make || ""} ${data.model || ""}`.trim() });
      } else {
        throw new Error(data.message || data.error || "VIN not found");
      }
    } catch (err: any) {
      toast({ title: "Decode failed", description: err.message, variant: "destructive" });
    } finally {
      setVinLoading(false);
    }
  };

  useEffect(() => {
    if (decodingRef.current) return;
    setModel("");
    setTrim("");
  }, [make]);

  useEffect(() => {
    if (decodingRef.current) return;
    setTrim("");
  }, [model]);

  const calcMaxBid = useCallback((mmrVal: number, recon: number, profit: number) => {
    return Math.round((mmrVal - recon - profit) / 25) * 25;
  }, []);

  const handleCalculate = useCallback(() => {
    if (!make || !model || !year || !mileage) return;

    const mmr = calcMmr(
      make,
      model,
      parseInt(year),
      parseInt(mileage),
      askingPrice ? parseInt(askingPrice) : null,
      null,
      `${year} ${make} ${model} ${trim}`,
      null,
      null,
      null,
      trim || null,
    );

    if (!mmr) {
      toast({ title: "Cannot calculate", description: "Check year, make, model and mileage", variant: "destructive" });
      return;
    }

    const maxBid = calcMaxBid(mmr.mmr, reconBuffer, profitTarget);

    const flip = askingPrice
      ? calcFlipEstimate(
          parseInt(askingPrice),
          mmr.mmr,
          mmr.retail,
          mmr.conditionGrade,
          parseInt(mileage),
          parseInt(year),
          null,
          null,
        )
      : null;

    setResult({
      mmr,
      maxBid,
      flip,
      vehicle: `${year} ${make} ${model}${trim ? ` ${trim}` : ""}`,
      mileage: parseInt(mileage),
      askingPrice: askingPrice ? parseInt(askingPrice) : null,
      calculatedAt: new Date().toISOString(),
    });
    setShowBidParams(false);
  }, [make, model, year, mileage, trim, askingPrice, reconBuffer, profitTarget, calcMaxBid, toast]);

  const handleReset = () => {
    setYear(""); setMake(""); setModel("");
    setMileage(""); setTrim(""); setAskingPrice("");
    setResult(null); setVin("");
    setShowBidParams(false);
  };

  const handleLogResult = (actualSalePrice: number | null) => {
    if (!result) return;

    const entry: any = {
      id: Date.now(),
      vehicle: result.vehicle,
      mileage: result.mileage,
      yourMmr: result.mmr.mmr,
      yourRetail: result.mmr.retail,
      yourMaxBid: result.maxBid,
      askingPrice: result.askingPrice,
      actualSalePrice,
      verdict: result.mmr.verdictLabel,
      flip: result.flip ? { netProfit: result.flip.netProfit, verdict: result.flip.verdictLabel } : null,
      loggedAt: new Date().toISOString(),
      mmrVariance: null as number | null,
    };

    if (actualSalePrice && result.mmr.mmr) {
      entry.mmrVariance = Math.round(((result.mmr.mmr - actualSalePrice) / result.mmr.mmr) * 100);
    }

    setFieldLog(prev => [entry, ...prev]);
    toast({ title: "Logged", description: result.vehicle });
  };

  const handleAddToSession = async () => {
    if (!result || !activeSessionId) return;
    setSavingToSession(true);
    try {
      const res = await fetch(`/api/auction-sessions/${activeSessionId}/vehicles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year:            parseInt(year),
          make,
          model,
          trim:            trim || null,
          mileage:         parseInt(mileage),
          vin:             vin || null,
          askingPrice:     askingPrice ? parseInt(askingPrice) : null,
          mmrWholesale:    result.mmr.mmr,
          mmrRetail:       result.mmr.retail,
          mmrLow:          result.mmr.low,
          mmrHigh:         result.mmr.high,
          maxBid:          result.maxBid,
          mmrVerdict:      result.mmr.verdict,
          mmrVerdictLabel: result.mmr.verdictLabel,
          flipNetProfit:   result.flip?.netProfit ?? null,
          flipVerdict:     result.flip?.verdictLabel ?? null,
          conditionGrade:  result.mmr.conditionGrade,
          trimBoost:       result.mmr.trimBoost,
          driveBoost:      result.mmr.driveBoost,
          engineBoost:     result.mmr.engineBoost,
          isHot:           result.mmr.verdict === "snipe" ? 1 : 0,
        }),
      });
      const data = await res.json();
      if (data.id) {
        toast({ title: "Added to session", description: `${year} ${make} ${model} → ${activeSessionName}` });
        handleLogResult(null);
        handleReset();
        queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] });
      }
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally {
      setSavingToSession(false);
    }
  };

  const tabs = [
    { id: "vin" as const, label: "VIN Scan", icon: Search },
    { id: "manual" as const, label: "Manual", icon: Zap },
    { id: "log" as const, label: `Field Log${fieldLog.length > 0 ? ` (${fieldLog.length})` : ""}`, icon: ClipboardList },
  ];

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden" data-testid="quick-scan-page">
      {/* Fixed header */}
      <div className="shrink-0 border-b border-border bg-background/95 backdrop-blur pl-12 pr-3 lg:px-3 pt-3 pb-0">
        <div className="flex items-center justify-between mb-3 max-w-lg mx-auto">
          <div>
            <h1 className="text-base font-bold flex items-center gap-1.5">
              <Gavel className="w-4 h-4 text-amber-400" />
              Field Valuation
            </h1>
            <p className="text-[10px] text-muted-foreground">Auction-ready MMR tool</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px] text-amber-400 border-amber-500/30">
              Offline-capable
            </Badge>
            <button
              onClick={toggleTheme}
              data-testid="button-quickscan-toggle-theme"
              className={`p-2 rounded-lg border transition-colors ${
                theme === "light"
                  ? "border-amber-300 bg-amber-50 text-amber-600"
                  : "border-border bg-muted/20 text-muted-foreground"
              }`}
              title="Toggle light/dark mode"
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Session selector */}
        <div className="px-0 pb-2 max-w-lg mx-auto">
          <SessionSelector
            selectedSessionId={activeSessionId}
            onSessionSelect={(id, name) => {
              setActiveSessionId(id);
              setActiveSessionName(name);
            }}
          />
        </div>

        {/* Active session banner */}
        {activeSessionId && (
          <div className="flex items-center gap-2 max-w-lg mx-auto mb-1 px-1">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-xs text-primary font-medium truncate">Active: {activeSessionName}</span>
          </div>
        )}

        {/* Tab switcher */}
        <div className="flex max-w-lg mx-auto">
          {tabs.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setMode(t.id)}
                data-testid={`tab-${t.id}`}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  mode === t.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="max-w-lg mx-auto space-y-4">

          {/* ── TAB: VIN SCAN ── */}
          {mode === "vin" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter or scan VIN"
                    value={vin}
                    onChange={e => setVin(e.target.value.toUpperCase())}
                    maxLength={17}
                    className="flex-1 font-mono text-center tracking-widest text-lg h-12"
                    style={{ letterSpacing: "0.15em" }}
                    data-testid="input-vin"
                  />
                  <VinScanButton
                    onScan={(scannedVin) => {
                      setVin(scannedVin);
                      if (scannedVin.length === 17) {
                        handleVinDecode(scannedVin);
                      }
                    }}
                  />
                </div>
                <div className="flex justify-between text-xs px-1">
                  <span className={vin.length === 17 ? "text-emerald-400" : "text-muted-foreground"}>
                    {vin.length}/17 characters{vin.length === 17 ? " ✓" : ""}
                  </span>
                  <button onClick={() => setVin("")} className="text-muted-foreground hover:text-foreground">
                    Clear
                  </button>
                </div>
                <Button
                  onClick={() => handleVinDecode()}
                  disabled={vin.length !== 17 || vinLoading}
                  className="w-full h-12 text-base font-bold"
                  data-testid="button-decode-vin"
                >
                  {vinLoading ? "Decoding VIN..." : "Decode VIN → Get MMR"}
                </Button>
              </div>

              <div className="text-center text-xs text-muted-foreground">
                <p>VIN decodes to year/make/model automatically</p>
                <p className="mt-1">Then switches to Manual tab for calculation</p>
              </div>

              <div className="border-t pt-3 space-y-2">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Test VINs</p>
                {[
                  { vin: "1FTFW1ET5DFC10312", label: "2013 F-150" },
                  { vin: "1HGCM82633A004352", label: "2003 Accord" },
                  { vin: "5YJSA1DN1DFP14647", label: "2013 Tesla S" },
                ].map(t => (
                  <button
                    key={t.vin}
                    onClick={() => setVin(t.vin)}
                    className="w-full text-left px-3 py-2 rounded border border-border text-xs hover:border-primary/40 transition-colors flex justify-between"
                  >
                    <span className="text-muted-foreground">{t.label}</span>
                    <span className="font-mono text-primary">{t.vin}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── TAB: MANUAL ENTRY ── */}
          {mode === "manual" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger className="h-11 text-base" data-testid="input-year">
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {VEHICLE_YEARS.map(y => (
                      <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={make} onValueChange={setMake}>
                  <SelectTrigger className="h-11 text-base" data-testid="input-make">
                    <SelectValue placeholder="Make" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {VEHICLE_MAKES.map(m => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={model} onValueChange={setModel} disabled={!make}>
                  <SelectTrigger className={`h-11 text-base ${!make ? "opacity-50" : ""}`} data-testid="input-model">
                    <SelectValue placeholder={make ? "Select model" : "Select make first"} />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {getModelsForMake(make).map(m => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {getTrimsForModel(model).length > 0 ? (
                <Select
                  value={trim || "__none__"}
                  onValueChange={v => setTrim(v === "__none__" ? "" : v)}
                  disabled={!model}
                >
                  <SelectTrigger className="h-11 text-base" data-testid="input-trim">
                    <SelectValue placeholder="Trim (optional)" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="__none__">— No trim / Unknown —</SelectItem>
                    {getTrimsForModel(model).map(t => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  placeholder="Trim (optional — e.g. TRD Pro, Lariat, Rubicon)"
                  value={trim}
                  onChange={e => setTrim(e.target.value)}
                  className="h-11 text-base"
                  data-testid="input-trim"
                />
              )}
              {model && getTrimsForModel(model).length > 0 && (
                <p className="text-[10px] text-emerald-400/70 -mt-1">
                  ✓ {getTrimsForModel(model).length} verified trims
                </p>
              )}

              <div className="relative">
                <Input
                  type="number"
                  placeholder="Mileage"
                  value={mileage}
                  onChange={e => { setMileage(e.target.value); setMileageEstimated(false); }}
                  inputMode="numeric"
                  className="pr-8"
                  data-testid="input-mileage"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">mi</span>
              </div>
              {mileageEstimated && (
                <p className="text-[10px] text-amber-400 -mt-1">~Estimated from age · Enter actual mileage to override</p>
              )}

              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                <Input
                  type="number"
                  placeholder="Asking price or current bid (optional)"
                  value={askingPrice}
                  onChange={e => setAskingPrice(e.target.value)}
                  inputMode="numeric"
                  className="pl-6"
                  data-testid="input-asking-price"
                />
              </div>

              <Button
                onClick={handleCalculate}
                disabled={!make || !model || !year || !mileage}
                className="w-full h-12 text-base font-bold"
                data-testid="button-calculate"
              >
                <Zap className="w-5 h-5 mr-2" />
                Get MMR Value
              </Button>

              {/* ── RESULT CARD ── */}
              {result && (
                <div className="space-y-3 pt-1">
                  {/* Vehicle header */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold" data-testid="text-result-vehicle">{result.vehicle}</h2>
                      <p className="text-xs text-muted-foreground">
                        {result.mileage.toLocaleString()} mi
                        {result.mmr.conditionGrade !== 3.0 && (
                          <span className={`ml-2 ${result.mmr.conditionGrade >= 4.0 ? "text-emerald-400" : "text-amber-400"}`}>
                            · Condition {result.mmr.conditionGrade.toFixed(1)}
                          </span>
                        )}
                      </p>
                    </div>
                    {result.mmr.verdictLabel && (
                      <Badge className={`text-xs font-bold shrink-0 ${
                        result.mmr.verdict === "snipe"
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" :
                        result.mmr.verdict === "good"
                          ? "bg-blue-500/20 text-blue-300 border-blue-500/30" :
                        result.mmr.verdict === "fair"
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/30" :
                        "bg-red-500/20 text-red-400 border-red-500/30"
                      }`} data-testid="badge-verdict">
                        {result.mmr.verdictLabel}
                      </Badge>
                    )}
                  </div>

                  {/* 2×2 key numbers grid */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-center">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">MMR Wholesale</div>
                      <div className="text-xl font-bold font-mono text-primary" data-testid="text-mmr-wholesale">
                        ${result.mmr.mmr.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">
                        {result.mmr.low.toLocaleString()} – {result.mmr.high.toLocaleString()}
                      </div>
                    </div>

                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-center">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
                        <Gavel className="w-3 h-3" />
                        Max Bid
                      </div>
                      <div className="text-xl font-bold font-mono text-amber-400" data-testid="text-max-bid">
                        ${result.maxBid.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">
                        After ${reconBuffer.toLocaleString()} recon + ${profitTarget.toLocaleString()} profit
                      </div>
                    </div>

                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-center">
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Est. Retail</div>
                      <div className="text-lg font-bold font-mono text-emerald-400" data-testid="text-retail">
                        ${result.mmr.retail.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">Dealer asking price</div>
                    </div>

                    <div className={`rounded-lg border p-3 text-center ${
                      result.mmr.gap > 0
                        ? "border-emerald-500/20 bg-emerald-500/5"
                        : result.askingPrice
                        ? "border-red-500/20 bg-red-500/5"
                        : "border-border bg-muted/20"
                    }`}>
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                        {result.askingPrice ? "vs Retail" : "Asking Price"}
                      </div>
                      {result.askingPrice ? (
                        <>
                          <div className={`text-lg font-bold font-mono ${result.mmr.gap > 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {result.mmr.gap > 0 ? "-" : "+"}{Math.abs(result.mmr.gapPct)}%
                          </div>
                          <div className="text-[10px] text-muted-foreground mt-0.5">
                            {result.mmr.gap > 0
                              ? `$${result.mmr.gap.toLocaleString()} under`
                              : `$${Math.abs(result.mmr.gap).toLocaleString()} over`}
                          </div>
                        </>
                      ) : (
                        <div className="text-sm text-muted-foreground pt-1">Enter bid to compare</div>
                      )}
                    </div>
                  </div>

                  {/* Adjustable max bid params */}
                  <div>
                    <button
                      onClick={() => setShowBidParams(!showBidParams)}
                      className="text-xs text-primary flex items-center gap-1 mx-auto"
                      data-testid="button-toggle-bid-params"
                    >
                      <ChevronDown className={`w-3 h-3 transition-transform ${showBidParams ? "rotate-180" : ""}`} />
                      Adjust bid parameters
                    </button>

                    {showBidParams && (
                      <div className="mt-2 p-3 rounded border border-border bg-muted/20 space-y-3">
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Recon Buffer</span>
                            <span className="font-mono font-bold">${reconBuffer.toLocaleString()}</span>
                          </div>
                          <input
                            type="range" min={0} max={5000} step={100} value={reconBuffer}
                            onChange={e => {
                              const val = Number(e.target.value);
                              setReconBuffer(val);
                              if (result?.mmr) {
                                setResult((r: any) => ({ ...r, maxBid: calcMaxBid(r.mmr.mmr, val, profitTarget) }));
                              }
                            }}
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>$0</span><span>$5,000</span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Profit Target</span>
                            <span className="font-mono font-bold">${profitTarget.toLocaleString()}</span>
                          </div>
                          <input
                            type="range" min={500} max={5000} step={250} value={profitTarget}
                            onChange={e => {
                              const val = Number(e.target.value);
                              setProfitTarget(val);
                              if (result?.mmr) {
                                setResult((r: any) => ({ ...r, maxBid: calcMaxBid(r.mmr.mmr, reconBuffer, val) }));
                              }
                            }}
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>$500</span><span>$5,000</span>
                          </div>
                        </div>

                        <div className="text-xs text-center text-muted-foreground border-t pt-2">
                          Max Bid = MMR (${result.mmr.mmr.toLocaleString()}) − Recon (${reconBuffer.toLocaleString()}) − Profit (${profitTarget.toLocaleString()}) = <strong className="text-amber-400">${result.maxBid.toLocaleString()}</strong>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Boost badges */}
                  {(result.mmr.trimBoost !== 1.0 || result.mmr.driveBoost !== 1.0 || result.mmr.engineBoost !== 1.0 || result.mmr.conditionGrade !== 3.0) && (
                    <div className="flex flex-wrap gap-1.5 items-center">
                      <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Applied:</span>
                      {result.mmr.trimBoost && result.mmr.trimBoost !== 1.0 && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                          result.mmr.trimBoost > 1.0
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : "text-red-400 border-red-500/30 bg-red-500/10"
                        }`}>
                          Trim {result.mmr.trimBoost > 1.0 ? "+" : ""}{Math.round((result.mmr.trimBoost - 1) * 100)}%
                        </span>
                      )}
                      {result.mmr.driveBoost && result.mmr.driveBoost !== 1.0 && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                          result.mmr.driveBoost > 1.0
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : "text-red-400 border-red-500/30 bg-red-500/10"
                        }`}>
                          {result.mmr.driveBoost > 1.0 ? "4WD +" : "2WD "}{Math.round((result.mmr.driveBoost - 1) * 100)}%
                        </span>
                      )}
                      {result.mmr.engineBoost && result.mmr.engineBoost !== 1.0 && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                          result.mmr.engineBoost > 1.0
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : "text-amber-400 border-amber-500/30 bg-amber-500/10"
                        }`}>
                          Engine {result.mmr.engineBoost > 1.0 ? "+" : ""}{Math.round((result.mmr.engineBoost - 1) * 100)}%
                        </span>
                      )}
                      {result.mmr.conditionGrade !== 3.0 && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                          result.mmr.conditionGrade >= 4.0
                            ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10"
                            : "text-red-400 border-red-500/30 bg-red-500/10"
                        }`}>
                          Cond {result.mmr.conditionGrade.toFixed(1)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Flip P&L */}
                  {result.flip && (
                    <div className={`rounded-lg border p-3 space-y-2 ${
                      result.flip.verdict === "strong"
                        ? "border-emerald-500/20 bg-emerald-500/5" :
                      result.flip.verdict === "viable"
                        ? "border-blue-500/20 bg-blue-500/5" :
                      result.flip.verdict === "tight"
                        ? "border-amber-500/20 bg-amber-500/5" :
                      "border-red-500/20 bg-red-500/5"
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" /> Flip P&L
                        </span>
                        <span className={`text-xs font-bold uppercase ${result.flip.verdictColor}`}>
                          {result.flip.verdictLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div>
                          <div className="text-muted-foreground text-[10px]">All-In</div>
                          <div className="font-mono font-bold">${result.flip.totalInvestment.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-muted-foreground text-[10px]">Net Profit</div>
                          <div className={`font-mono font-bold ${result.flip.netProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {result.flip.netProfit >= 0 ? "+" : ""}${result.flip.netProfit.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-muted-foreground text-[10px]">ROI</div>
                          <div className={`font-mono font-bold ${
                            result.flip.roi >= 15 ? "text-emerald-400" :
                            result.flip.roi >= 8  ? "text-amber-400" :
                            "text-red-400"
                          }`}>
                            {result.flip.roi}%
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="grid grid-cols-2 gap-2">
                    {activeSessionId ? (
                      <Button
                        size="sm"
                        onClick={handleAddToSession}
                        disabled={savingToSession}
                        className="text-xs h-11"
                        data-testid="button-add-to-session"
                      >
                        {savingToSession ? (
                          <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Saving...</>
                        ) : (
                          <><Plus className="w-3.5 h-3.5 mr-1.5" />Add to Session</>
                        )}
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setLogDialogOpen(true)}
                        className="text-xs h-11"
                        data-testid="button-log-vehicle"
                      >
                        <ClipboardList className="w-3.5 h-3.5 mr-1.5" />
                        Log Vehicle
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleReset}
                      className="text-xs h-11"
                      data-testid="button-reset"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      New Vehicle
                    </Button>
                  </div>
                  <button
                    data-testid="button-full-appraisal"
                    onClick={() => sendToAppraisal({
                      year:             year || null,
                      make:             make || null,
                      model:            model || null,
                      trim:             trim || null,
                      mileage:          parseInt(mileage) || null,
                      vin:              vin || null,
                      askingPrice:      askingPrice ? parseInt(askingPrice) : null,
                      mileageEstimated: mileageEstimated || false,
                    })}
                    className="w-full h-10 rounded-lg border border-primary/40 bg-primary/5 text-primary text-sm font-medium hover:bg-primary/10 transition-colors flex items-center justify-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    Full Appraisal →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── TAB: FIELD LOG ── */}
          {mode === "log" && (
            <div className="space-y-3">
              {fieldLog.length > 0 && (
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded border border-border p-2">
                    <div className="text-lg font-bold font-mono">{fieldLog.length}</div>
                    <div className="text-[10px] text-muted-foreground">Logged</div>
                  </div>
                  <div className="rounded border border-border p-2">
                    <div className={`text-lg font-bold font-mono ${
                      fieldLog.filter(e => e.mmrVariance !== null)
                        .reduce((s, e) => s + (e.mmrVariance || 0), 0) /
                        Math.max(1, fieldLog.filter(e => e.mmrVariance !== null).length) >= 0
                        ? "text-emerald-400"
                        : "text-red-400"
                    }`}>
                      {fieldLog.filter(e => e.mmrVariance !== null).length > 0
                        ? `${Math.round(
                            fieldLog.filter(e => e.mmrVariance !== null)
                              .reduce((s, e) => s + (e.mmrVariance || 0), 0) /
                            fieldLog.filter(e => e.mmrVariance !== null).length
                          )}%`
                        : "—"}
                    </div>
                    <div className="text-[10px] text-muted-foreground">Avg Variance</div>
                  </div>
                  <div className="rounded border border-border p-2">
                    <div className="text-lg font-bold font-mono text-emerald-400">
                      {fieldLog.filter(e => e.mmrVariance !== null && e.mmrVariance >= 0).length}
                    </div>
                    <div className="text-[10px] text-muted-foreground">MMR ≥ Sale</div>
                  </div>
                </div>
              )}

              {fieldLog.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <ClipboardList className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No vehicles logged today</p>
                  <p className="text-xs mt-1">Calculate a vehicle then tap Log This Vehicle</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {fieldLog.map(entry => (
                    <div key={entry.id} className="rounded border border-border p-3 space-y-2" data-testid={`log-entry-${entry.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium leading-tight">{entry.vehicle}</p>
                          <p className="text-xs text-muted-foreground">
                            {entry.mileage?.toLocaleString()} mi ·{" "}
                            {new Date(entry.loggedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                        {entry.verdict && (
                          <Badge variant="outline" className="text-[10px] shrink-0">{entry.verdict}</Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs text-center">
                        <div>
                          <div className="text-muted-foreground text-[10px]">Your MMR</div>
                          <div className="font-mono font-bold text-primary">${entry.yourMmr.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-muted-foreground text-[10px]">Max Bid</div>
                          <div className="font-mono font-bold text-amber-400">${entry.yourMaxBid.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-muted-foreground text-[10px]">Sold For</div>
                          {entry.actualSalePrice ? (
                            <div className={`font-mono font-bold ${
                              entry.actualSalePrice <= entry.yourMmr ? "text-emerald-400" : "text-red-400"
                            }`}>
                              ${entry.actualSalePrice.toLocaleString()}
                            </div>
                          ) : (
                            <button
                              className="text-primary text-[10px] underline"
                              onClick={() => {
                                const price = prompt("What did it sell for?");
                                if (price && !isNaN(parseInt(price))) {
                                  const salePrice = parseInt(price);
                                  setFieldLog(prev => prev.map(e =>
                                    e.id === entry.id
                                      ? { ...e, actualSalePrice: salePrice, mmrVariance: Math.round(((e.yourMmr - salePrice) / e.yourMmr) * 100) }
                                      : e
                                  ));
                                }
                              }}
                            >
                              Tap to enter
                            </button>
                          )}
                        </div>
                      </div>

                      {entry.mmrVariance !== null && (
                        <div className={`text-[10px] text-center font-medium rounded px-2 py-1 ${
                          entry.mmrVariance >= 5
                            ? "bg-emerald-500/10 text-emerald-400" :
                          entry.mmrVariance >= 0
                            ? "bg-blue-500/10 text-blue-400" :
                          "bg-red-500/10 text-red-400"
                        }`}>
                          {entry.mmrVariance >= 0
                            ? `✓ Your MMR was ${entry.mmrVariance}% above sale price`
                            : `✗ Your MMR was ${Math.abs(entry.mmrVariance)}% below sale price`}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {fieldLog.length > 0 && (
                <Button
                  variant="outline"
                  className="w-full"
                  data-testid="button-export-csv"
                  onClick={() => {
                    const csv = [
                      ["Vehicle","Mileage","Your MMR","Max Bid","Asking","Sold For","Variance %","Time"].join(","),
                      ...fieldLog.map(e => [
                        `"${e.vehicle}"`,
                        e.mileage || "",
                        e.yourMmr,
                        e.yourMaxBid,
                        e.askingPrice || "",
                        e.actualSalePrice || "",
                        e.mmrVariance !== null ? `${e.mmrVariance}%` : "",
                        new Date(e.loggedAt).toLocaleTimeString(),
                      ].join(","))
                    ].join("\n");
                    const blob = new Blob([csv], { type: "text/csv" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `field-log-${new Date().toISOString().split("T")[0]}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                    toast({ title: "Log exported", description: `${fieldLog.length} vehicles exported to CSV` });
                  }}
                >
                  Export Today's Log (CSV)
                </Button>
              )}

              {fieldLog.length >= 3 && (
                <Button
                  variant="outline"
                  className="w-full border-primary/30 text-primary"
                  onClick={() => setLocation("/field-report")}
                  data-testid="button-view-field-report"
                >
                  <BarChart2 className="w-4 h-4 mr-2" />
                  View Full Auction Day Report →
                </Button>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Log dialog — slides up from bottom */}
      {logDialogOpen && result && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end" data-testid="log-dialog">
          <div className="w-full bg-card border-t border-border rounded-t-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">Log: {result.vehicle}</h3>
              <button onClick={() => { setLogDialogOpen(false); setActualSaleInput(""); }} className="text-muted-foreground hover:text-foreground text-lg">
                ✕
              </button>
            </div>

            <div>
              <p className="text-xs text-muted-foreground">
                Your MMR: <strong className="text-foreground">${result.mmr.mmr.toLocaleString()}</strong>
                {" · "}
                Max Bid: <strong className="text-amber-400">${result.maxBid.toLocaleString()}</strong>
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-muted-foreground uppercase tracking-wider">
                Actual Sale Price (if known)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
                <Input
                  type="number"
                  placeholder="What did it sell for?"
                  value={actualSaleInput}
                  onChange={e => setActualSaleInput(e.target.value)}
                  inputMode="numeric"
                  className="pl-6 h-12 text-base"
                  autoFocus
                  data-testid="input-actual-sale"
                />
              </div>
              {actualSaleInput && result.mmr.mmr && (
                <div className={`text-sm font-bold text-center p-2 rounded ${
                  parseInt(actualSaleInput) <= result.mmr.mmr
                    ? "text-emerald-400 bg-emerald-500/10"
                    : "text-red-400 bg-red-500/10"
                }`}>
                  {parseInt(actualSaleInput) <= result.mmr.mmr
                    ? `✓ Sold below your MMR by $${(result.mmr.mmr - parseInt(actualSaleInput)).toLocaleString()}`
                    : `✗ Sold above your MMR by $${(parseInt(actualSaleInput) - result.mmr.mmr).toLocaleString()}`}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  handleLogResult(null);
                  setLogDialogOpen(false);
                  setActualSaleInput("");
                }}
                data-testid="button-log-without-price"
              >
                Log Without Price
              </Button>
              <Button
                onClick={() => {
                  handleLogResult(actualSaleInput ? parseInt(actualSaleInput) : null);
                  setActualSaleInput("");
                  setLogDialogOpen(false);
                }}
                data-testid="button-log-confirm"
              >
                <Check className="w-4 h-4 mr-1.5" />
                Log It
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

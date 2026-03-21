import { useState, useEffect } from "react";
import { useParams, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Car, Gavel, TrendingUp, Check, CheckSquare, Import,
  BarChart2, Edit2,
} from "lucide-react";

const OUTCOMES = [
  { value: "bought",  label: "Bought",  cls: "border-emerald-500/40 text-emerald-300 bg-emerald-500/20" },
  { value: "passed",  label: "Passed",  cls: "border-border text-muted-foreground bg-muted/40" },
  { value: "outbid",  label: "Outbid",  cls: "border-amber-500/40 text-amber-300 bg-amber-500/20" },
  { value: "no_sale", label: "No Sale", cls: "border-red-500/40 text-red-300 bg-red-500/20" },
];

function VehicleCard({ vehicle, onOutcomeChange, onSalePriceChange, onImportAsLead }: {
  vehicle: any;
  onOutcomeChange: (id: number, outcome: string) => void;
  onSalePriceChange: (id: number, price: number) => void;
  onImportAsLead: (id: number) => void;
}) {
  const [salePriceInput, setSalePriceInput] = useState("");
  const [expanded, setExpanded] = useState(false);

  const verdictColor = vehicle.mmrVerdict === "snipe" ? "text-emerald-300 bg-emerald-500/20 border-emerald-500/30"
    : vehicle.mmrVerdict === "good"  ? "text-blue-300 bg-blue-500/20 border-blue-500/30"
    : vehicle.mmrVerdict === "fair"  ? "text-amber-300 bg-amber-500/20 border-amber-500/30"
    : "text-red-400 bg-red-500/20 border-red-500/30";

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2.5" data-testid={`vehicle-card-${vehicle.id}`}>
      {/* Vehicle title row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {vehicle.isHot === 1 && <span className="text-[10px] text-red-400 font-bold">🔥</span>}
            <p className="text-sm font-semibold">
              {vehicle.year} {vehicle.make} {vehicle.model}{vehicle.trim ? ` ${vehicle.trim}` : ""}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {vehicle.mileage?.toLocaleString()} mi
            {vehicle.lotNumber && <span className="ml-2">· Lot #{vehicle.lotNumber}</span>}
          </p>
        </div>
        {vehicle.mmrVerdictLabel && (
          <Badge className={`text-[10px] shrink-0 border ${verdictColor}`}>{vehicle.mmrVerdictLabel}</Badge>
        )}
      </div>

      {/* Key numbers */}
      <div className="grid grid-cols-3 gap-2 text-xs text-center">
        <div>
          <div className="text-[10px] text-muted-foreground">MMR</div>
          <div className="font-mono font-bold text-primary">
            {vehicle.mmrWholesale ? `$${vehicle.mmrWholesale.toLocaleString()}` : "—"}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Max Bid</div>
          <div className="font-mono font-bold text-amber-400">
            {vehicle.maxBid ? `$${vehicle.maxBid.toLocaleString()}` : "—"}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">
            {vehicle.actualSalePrice ? "Sold For" : "Asking"}
          </div>
          <div className={`font-mono font-bold ${
            vehicle.actualSalePrice
              ? vehicle.actualSalePrice <= (vehicle.mmrWholesale || Infinity) ? "text-emerald-400" : "text-red-400"
              : "text-muted-foreground"
          }`}>
            {vehicle.actualSalePrice
              ? `$${vehicle.actualSalePrice.toLocaleString()}`
              : vehicle.askingPrice ? `$${vehicle.askingPrice.toLocaleString()}` : "—"}
          </div>
        </div>
      </div>

      {/* Flip profit */}
      {vehicle.flipNetProfit !== null && vehicle.flipNetProfit !== undefined && (
        <div className="text-xs flex items-center gap-1.5">
          <TrendingUp className="w-3 h-3 text-muted-foreground" />
          <span className="text-muted-foreground">Est. profit:</span>
          <span className={`font-mono font-bold ${vehicle.flipNetProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>
            {vehicle.flipNetProfit >= 0 ? "+" : ""}${vehicle.flipNetProfit.toLocaleString()}
          </span>
        </div>
      )}

      {/* Outcome selector */}
      <div className="flex gap-1 flex-wrap">
        {OUTCOMES.map(opt => (
          <button
            key={opt.value}
            onClick={() => onOutcomeChange(vehicle.id, opt.value)}
            className={`px-2 py-1 rounded border text-[10px] font-bold uppercase transition-colors ${
              vehicle.outcome === opt.value ? opt.cls : "border-border text-muted-foreground/50 hover:border-border/70"
            }`}
            data-testid={`outcome-${opt.value}-${vehicle.id}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Sale price input */}
      {(vehicle.outcome === "bought" || vehicle.outcome === "outbid") && !vehicle.actualSalePrice && (
        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
            <Input
              type="number"
              placeholder={vehicle.outcome === "bought" ? "What did you pay?" : "What did it sell for?"}
              inputMode="numeric"
              className="pl-5 h-8 text-sm"
              value={salePriceInput}
              onChange={e => setSalePriceInput(e.target.value)}
              onBlur={e => {
                if (e.target.value) { onSalePriceChange(vehicle.id, parseInt(e.target.value)); setSalePriceInput(""); }
              }}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  const val = (e.target as HTMLInputElement).value;
                  if (val) { onSalePriceChange(vehicle.id, parseInt(val)); setSalePriceInput(""); }
                }
              }}
            />
          </div>
          <span className="text-xs text-muted-foreground self-center shrink-0">
            {vehicle.outcome === "bought" ? "= your price" : "= hammer"}
          </span>
        </div>
      )}

      {/* Variance display */}
      {vehicle.mmrVariance !== null && vehicle.mmrVariance !== undefined && (
        <div className={`text-xs font-medium ${vehicle.mmrVariance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
          {vehicle.mmrVariance >= 0
            ? `✓ Your MMR ${vehicle.mmrVariance}% above sale`
            : `✗ Market paid ${Math.abs(vehicle.mmrVariance)}% above your MMR`}
        </div>
      )}

      {/* Import as lead (bought vehicles) */}
      {vehicle.outcome === "bought" && !vehicle.leadId && (
        <Button size="sm" variant="outline" className="w-full h-8 text-xs text-emerald-400 border-emerald-500/30" onClick={() => onImportAsLead(vehicle.id)}>
          <Import className="w-3 h-3 mr-1.5" /> Import as Lead
        </Button>
      )}
      {vehicle.leadId && (
        <div className="text-xs text-emerald-400 flex items-center gap-1">
          <Check className="w-3 h-3" /> Imported as lead #{vehicle.leadId}
        </div>
      )}
    </div>
  );
}

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const sessionId = parseInt(id || "0");

  const { data, isLoading, refetch } = useQuery<any>({
    queryKey: ["/api/auction-sessions", sessionId],
    queryFn: async () => {
      const res = await fetch(`/api/auction-sessions/${sessionId}`);
      return res.json();
    },
    enabled: !!sessionId,
  });

  const updateOutcome = useMutation({
    mutationFn: async ({ vehicleId, outcome }: { vehicleId: number; outcome: string }) => {
      const res = await apiRequest("PATCH", `/api/session-vehicles/${vehicleId}`, { outcome });
      return res.json();
    },
    onSuccess: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] });
    },
  });

  const updateSalePrice = useMutation({
    mutationFn: async ({ vehicleId, actualSalePrice }: { vehicleId: number; actualSalePrice: number }) => {
      const res = await apiRequest("PATCH", `/api/session-vehicles/${vehicleId}`, { actualSalePrice });
      return res.json();
    },
    onSuccess: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] });
    },
  });

  const importAsLead = useMutation({
    mutationFn: async (vehicleId: number) => {
      const res = await apiRequest("POST", `/api/session-vehicles/${vehicleId}/import-as-lead`, {});
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Imported as lead", description: `Lead #${data.leadId} created` });
      refetch();
    },
  });

  const markComplete = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/auction-sessions/${sessionId}`, {
        status: "completed",
        completedAt: new Date().toISOString(),
      });
      return res.json();
    },
    onSuccess: () => {
      refetch();
      toast({ title: "Session marked complete" });
    },
  });

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground">
        Loading session...
      </div>
    );
  }

  if (!data || !data.session) {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground">
        Session not found.
      </div>
    );
  }

  const { session, vehicles = [], house } = data;

  const withVariance = vehicles.filter((v: any) => v.mmrVariance !== null && v.mmrVariance !== undefined);
  const avgVariance = withVariance.length > 0
    ? Math.round(withVariance.reduce((s: number, v: any) => s + (v.mmrVariance || 0), 0) / withVariance.length)
    : null;

  const totalPotentialProfit = vehicles
    .filter((v: any) => v.flipNetProfit && v.flipNetProfit > 0)
    .reduce((s: number, v: any) => s + v.flipNetProfit, 0);

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="max-w-lg mx-auto px-3 py-4 space-y-4">

        {/* Header */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setLocation("/auction-sessions")}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                {house?.color && <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: house.color }} />}
                <h1 className="text-base font-bold truncate">{session.name}</h1>
              </div>
              <p className="text-xs text-muted-foreground pl-4">
                {new Date(session.sessionDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long", month: "long", day: "numeric", year: "numeric",
                })}
                {house && <span className="ml-1">· {house.name}</span>}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge variant="outline" className={`text-[10px] ${
                session.status === "active" ? "text-emerald-400 border-emerald-500/30" : "text-muted-foreground"
              }`}>
                {session.status === "active" ? "Active" : "Completed"}
              </Badge>
              {session.status === "active" && (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => markComplete.mutate()}>
                  <CheckSquare className="w-3 h-3 mr-1" /> Complete
                </Button>
              )}
            </div>
          </div>

          {/* Stats bar */}
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { label: "Vehicles", value: session.vehicleCount || 0, color: "text-foreground" },
              { label: "Bought", value: session.boughtCount || 0, color: "text-emerald-400" },
              { label: "Passed", value: session.passedCount || 0, color: "text-muted-foreground" },
              { label: "Outbid", value: session.outbidCount || 0, color: "text-amber-400" },
            ].map(stat => (
              <div key={stat.label} className="rounded border border-border bg-card p-2 text-center">
                <div className={`text-lg font-bold font-mono ${stat.color}`}>{stat.value}</div>
                <div className="text-[10px] text-muted-foreground">{stat.label}</div>
              </div>
            ))}
          </div>

          {(avgVariance !== null || totalPotentialProfit > 0) && (
            <div className="flex gap-2">
              {avgVariance !== null && (
                <div className="flex-1 rounded border border-border bg-card p-2 text-center">
                  <div className={`text-sm font-bold font-mono ${avgVariance >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {avgVariance >= 0 ? "+" : ""}{avgVariance}%
                  </div>
                  <div className="text-[10px] text-muted-foreground">Avg MMR vs Sale</div>
                </div>
              )}
              {totalPotentialProfit > 0 && (
                <div className="flex-1 rounded border border-border bg-card p-2 text-center">
                  <div className="text-sm font-bold font-mono text-emerald-400">${totalPotentialProfit.toLocaleString()}</div>
                  <div className="text-[10px] text-muted-foreground">Total Opportunity</div>
                </div>
              )}
            </div>
          )}

          {session.notes && (
            <div className="text-xs text-muted-foreground italic border-l-2 border-border pl-2">
              {session.notes}
            </div>
          )}
        </div>

        {/* Vehicle list */}
        {vehicles.length === 0 ? (
          <div className="text-center py-10 text-muted-foreground">
            <Car className="w-10 h-10 mx-auto mb-2 opacity-20" />
            <p className="text-sm">No vehicles in this session yet</p>
            <p className="text-xs mt-1">Go to Quick Scan, select this session, and scan vehicles</p>
            <Button variant="outline" className="mt-4" onClick={() => setLocation("/quick-scan")}>
              Open Field Valuation Tool
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {vehicles.length} Vehicle{vehicles.length !== 1 ? "s" : ""}
              </h2>
              <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setLocation(`/field-report`)}>
                <BarChart2 className="w-3 h-3" /> View Report
              </Button>
            </div>
            {vehicles.map((v: any) => (
              <VehicleCard
                key={v.id}
                vehicle={v}
                onOutcomeChange={(vehicleId, outcome) => updateOutcome.mutate({ vehicleId, outcome })}
                onSalePriceChange={(vehicleId, price) => updateSalePrice.mutate({ vehicleId, actualSalePrice: price })}
                onImportAsLead={(vehicleId) => importAsLead.mutate(vehicleId)}
              />
            ))}
          </div>
        )}

        {/* Footer actions */}
        {vehicles.length > 0 && (
          <div className="space-y-2 pt-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={async () => {
                const bought = vehicles.filter((v: any) => v.outcome === "bought" && !v.leadId);
                if (bought.length === 0) {
                  toast({ title: "No bought vehicles to import", description: "Mark vehicles as Bought first" });
                  return;
                }
                let count = 0;
                for (const v of bought) {
                  try {
                    await apiRequest("POST", `/api/session-vehicles/${v.id}/import-as-lead`, {});
                    count++;
                  } catch {}
                }
                toast({ title: `${count} leads imported`, description: "Check Lead Hunter" });
                refetch();
              }}
            >
              <Import className="w-4 h-4 mr-2" />
              Import All Bought as Leads
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

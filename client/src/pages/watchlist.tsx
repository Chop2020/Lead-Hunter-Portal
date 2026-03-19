import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Bell, Plus, Trash2, ToggleLeft, ToggleRight, Clock, Zap } from "lucide-react";
import type { WatchlistItem } from "@shared/schema";

export default function Watchlist() {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    make: "",
    model: "",
    yearMin: "",
    yearMax: "",
    mileageMax: "",
    priceMax: "",
    minDealScore: 60,
    location: "",
  });

  const { data: items = [], isLoading } = useQuery<WatchlistItem[]>({
    queryKey: ["/api/watchlist"],
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof form) => apiRequest("POST", "/api/watchlist", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] });
      setOpen(false);
      setForm({ name: "", make: "", model: "", yearMin: "", yearMax: "", mileageMax: "", priceMax: "", minDealScore: 60, location: "" });
      toast({ title: "Alert created", description: "You'll be notified when matching deals come in." });
    },
    onError: (e: Error) => toast({ title: "Failed to create alert", description: e.message, variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: number }) =>
      apiRequest("PATCH", `/api/watchlist/${id}`, { isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/watchlist/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] });
      toast({ title: "Alert deleted" });
    },
  });

  const handleSubmit = () => {
    if (!form.name.trim()) {
      toast({ title: "Alert name is required", variant: "destructive" });
      return;
    }
    createMutation.mutate(form);
  };

  const formatDate = (d: string | null | undefined) => {
    if (!d) return "Never";
    return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Bell className="w-6 h-6 text-orange-400" />
          <div>
            <h1 className="text-xl font-bold">Deal Alerts</h1>
            <p className="text-sm text-muted-foreground">Get notified when matching leads come in</p>
          </div>
        </div>
        <Button onClick={() => setOpen(true)} data-testid="button-add-alert">
          <Plus className="w-4 h-4 mr-1.5" />
          Add Alert
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">Loading alerts…</div>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center space-y-3">
          <Bell className="w-10 h-10 text-muted-foreground mx-auto" />
          <p className="text-muted-foreground">No alerts set — add one to get notified when deals match your criteria</p>
          <Button variant="outline" onClick={() => setOpen(true)} data-testid="button-add-first-alert">
            <Plus className="w-4 h-4 mr-1.5" /> Create Your First Alert
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <Card key={item.id} className="p-4 space-y-3" data-testid={`card-alert-${item.id}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Bell className={`w-4 h-4 shrink-0 ${item.isActive ? "text-orange-400" : "text-muted-foreground"}`} />
                  <span className="font-semibold">{item.name}</span>
                  <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${item.isActive ? "text-emerald-400 border-emerald-500/30 bg-emerald-500/10" : "text-muted-foreground"}`}>
                    {item.isActive ? "Active" : "Paused"}
                  </Badge>
                  {(item.triggerCount ?? 0) > 0 && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-orange-300 border-orange-500/30 bg-orange-500/10">
                      <Zap className="w-2.5 h-2.5 mr-0.5" />
                      {item.triggerCount} hit{(item.triggerCount ?? 0) > 1 ? "s" : ""}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => toggleMutation.mutate({ id: item.id, isActive: item.isActive ? 0 : 1 })}
                    data-testid={`button-toggle-alert-${item.id}`}
                  >
                    {item.isActive ? <ToggleRight className="w-4 h-4 text-emerald-400" /> : <ToggleLeft className="w-4 h-4 text-muted-foreground" />}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-red-400 hover:text-red-300"
                    onClick={() => deleteMutation.mutate(item.id)}
                    data-testid={`button-delete-alert-${item.id}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-muted-foreground">
                {item.make && <span><span className="text-foreground font-medium">Make:</span> {item.make}</span>}
                {item.model && <span><span className="text-foreground font-medium">Model:</span> {item.model}</span>}
                {(item.yearMin || item.yearMax) && (
                  <span><span className="text-foreground font-medium">Years:</span> {item.yearMin ?? "Any"} – {item.yearMax ?? "Any"}</span>
                )}
                {item.mileageMax && <span><span className="text-foreground font-medium">Max Miles:</span> {Number(item.mileageMax).toLocaleString()}</span>}
                {item.priceMax && <span><span className="text-foreground font-medium">Max Price:</span> ${Number(item.priceMax).toLocaleString()}</span>}
                {item.minDealScore && <span><span className="text-foreground font-medium">Min Score:</span> {item.minDealScore}</span>}
                {item.location && <span><span className="text-foreground font-medium">Area:</span> {item.location}</span>}
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground border-t border-border pt-2">
                <Clock className="w-3 h-3" />
                <span>Last triggered: {formatDate(item.lastTriggered)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md" data-testid="dialog-add-alert">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-orange-400" />
              New Deal Alert
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Alert Name *</label>
              <Input
                placeholder="e.g. Cheap Tacoma Under $20k"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                data-testid="input-alert-name"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Make</label>
                <Input
                  placeholder="Toyota"
                  value={form.make}
                  onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))}
                  data-testid="input-alert-make"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Model</label>
                <Input
                  placeholder="Tacoma"
                  value={form.model}
                  onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                  data-testid="input-alert-model"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Year Min</label>
                <Input
                  type="number"
                  placeholder="2015"
                  value={form.yearMin}
                  onChange={(e) => setForm((f) => ({ ...f, yearMin: e.target.value }))}
                  data-testid="input-alert-year-min"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Year Max</label>
                <Input
                  type="number"
                  placeholder="2023"
                  value={form.yearMax}
                  onChange={(e) => setForm((f) => ({ ...f, yearMax: e.target.value }))}
                  data-testid="input-alert-year-max"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Max Mileage</label>
                <Input
                  type="number"
                  placeholder="100000"
                  value={form.mileageMax}
                  onChange={(e) => setForm((f) => ({ ...f, mileageMax: e.target.value }))}
                  data-testid="input-alert-mileage"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground font-medium">Max Price ($)</label>
                <Input
                  type="number"
                  placeholder="20000"
                  value={form.priceMax}
                  onChange={(e) => setForm((f) => ({ ...f, priceMax: e.target.value }))}
                  data-testid="input-alert-price"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-muted-foreground font-medium">Min Deal Score</label>
                <span className="text-sm font-bold text-orange-400">{form.minDealScore}</span>
              </div>
              <Slider
                min={40}
                max={90}
                step={5}
                value={[form.minDealScore]}
                onValueChange={([v]) => setForm((f) => ({ ...f, minDealScore: v }))}
                data-testid="slider-alert-deal-score"
              />
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>40 (any deal)</span>
                <span>90 (sniper only)</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-muted-foreground font-medium">Location (optional)</label>
              <Input
                placeholder="Tampa, FL"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                data-testid="input-alert-location"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={createMutation.isPending} data-testid="button-create-alert">
              {createMutation.isPending ? "Saving…" : "Create Alert"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

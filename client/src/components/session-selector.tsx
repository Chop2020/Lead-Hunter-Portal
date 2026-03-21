import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, Plus, Calendar, Check, X } from "lucide-react";

interface SessionSelectorProps {
  selectedSessionId: number | null;
  onSessionSelect: (sessionId: number, sessionName: string) => void;
}

const HOUSE_COLORS = [
  "#3b82f6","#22c55e","#f59e0b","#ef4444",
  "#8b5cf6","#06b6d4","#f97316","#ec4899",
];

const TYPE_OPTIONS = [
  { value: "physical", label: "Physical Auction" },
  { value: "online",   label: "Online Auction" },
  { value: "dealer",   label: "Dealer Direct" },
  { value: "private",  label: "Private Sale" },
];

export function SessionSelector({ selectedSessionId, onSessionSelect }: SessionSelectorProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"select" | "new-session" | "new-house">("select");

  const [newSessionDate, setNewSessionDate] = useState(new Date().toISOString().split("T")[0]);
  const [newSessionHouseId, setNewSessionHouseId] = useState<number | null>(null);
  const [newSessionNotes, setNewSessionNotes] = useState("");
  const [newSessionName, setNewSessionName] = useState("");

  const [newHouseName, setNewHouseName] = useState("");
  const [newHouseLocation, setNewHouseLocation] = useState("");
  const [newHouseType, setNewHouseType] = useState("physical");
  const [newHouseColor, setNewHouseColor] = useState("#3b82f6");

  const { data: houses = [] } = useQuery<any[]>({ queryKey: ["/api/auction-houses"] });
  const { data: sessions = [] } = useQuery<any[]>({ queryKey: ["/api/auction-sessions"] });

  const createHouseMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/auction-houses", {
        name: newHouseName.trim(), location: newHouseLocation.trim(),
        type: newHouseType, color: newHouseColor,
      });
      return res.json();
    },
    onSuccess: (house) => {
      queryClient.invalidateQueries({ queryKey: ["/api/auction-houses"] });
      setNewSessionHouseId(house.id);
      setMode("new-session");
      setNewHouseName(""); setNewHouseLocation("");
    },
  });

  const createSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/auction-sessions", {
        auctionHouseId: newSessionHouseId,
        sessionDate: newSessionDate,
        notes: newSessionNotes,
        name: newSessionName || undefined,
      });
      return res.json();
    },
    onSuccess: (session) => {
      queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] });
      onSessionSelect(session.id, session.name);
      setOpen(false);
      setMode("select");
      setNewSessionNotes(""); setNewSessionName("");
    },
  });

  const currentSession = (sessions as any[]).find((s: any) => s.session?.id === selectedSessionId);
  const selectedHouse = (houses as any[]).find((h: any) => h.id === newSessionHouseId);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        data-testid="session-selector-trigger"
        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-sm transition-colors ${
          selectedSessionId
            ? "border-primary/40 bg-primary/5 text-foreground"
            : "border-dashed border-border text-muted-foreground hover:border-primary/40"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 shrink-0 text-primary" />
          {selectedSessionId && currentSession ? (
            <div className="text-left min-w-0">
              <div className="font-medium text-sm truncate">{currentSession.session?.name}</div>
              <div className="text-[10px] text-muted-foreground">
                {new Date(currentSession.session?.sessionDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "short", month: "short", day: "numeric", year: "numeric",
                })}
                {currentSession.session?.vehicleCount > 0 && (
                  <span className="ml-1">· {currentSession.session.vehicleCount} vehicles</span>
                )}
              </div>
            </div>
          ) : (
            <span>Select or create auction session</span>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-card border border-border rounded-lg shadow-xl max-h-[70vh] overflow-hidden flex flex-col">

          {/* SELECT MODE */}
          {mode === "select" && (
            <>
              <div className="p-3 border-b flex items-center justify-between shrink-0">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Auction Sessions</span>
                <Button size="sm" className="h-7 text-xs" onClick={() => setMode("new-session")}>
                  <Plus className="w-3 h-3 mr-1" /> New Session
                </Button>
              </div>
              <div className="overflow-y-auto flex-1">
                {(sessions as any[]).length === 0 ? (
                  <div className="p-6 text-center text-sm text-muted-foreground">
                    <Calendar className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p>No sessions yet</p>
                    <button onClick={() => setMode("new-session")} className="text-primary text-xs mt-1 hover:underline">
                      Create your first session
                    </button>
                  </div>
                ) : (
                  (sessions as any[]).map((s: any) => (
                    <button
                      key={s.session?.id}
                      onClick={() => { onSessionSelect(s.session.id, s.session.name); setOpen(false); }}
                      className={`w-full text-left px-3 py-2.5 hover:bg-muted/40 transition-colors border-b border-border/50 last:border-0 ${
                        selectedSessionId === s.session?.id ? "bg-primary/10" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {s.house?.color && (
                              <div className="w-2 h-2 rounded-full shrink-0" style={{ background: s.house.color }} />
                            )}
                            {selectedSessionId === s.session?.id && <Check className="w-3 h-3 text-primary shrink-0" />}
                            <span className="text-sm font-medium truncate">{s.session?.name}</span>
                          </div>
                          <div className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-2">
                            <span>
                              {new Date(s.session?.sessionDate + "T12:00:00").toLocaleDateString("en-US", {
                                weekday: "short", month: "short", day: "numeric", year: "numeric",
                              })}
                            </span>
                            {s.session?.vehicleCount > 0 && (
                              <span className="text-primary">{s.session.vehicleCount} vehicles</span>
                            )}
                            {s.session?.boughtCount > 0 && (
                              <span className="text-emerald-400">{s.session.boughtCount} bought</span>
                            )}
                          </div>
                        </div>
                        {s.session?.avgMmrVariance !== null && s.session?.avgMmrVariance !== undefined && (
                          <Badge variant="outline" className={`text-[10px] shrink-0 ${
                            (s.session?.avgMmrVariance || 0) >= 0
                              ? "text-emerald-400 border-emerald-500/30"
                              : "text-red-400 border-red-500/30"
                          }`}>
                            {(s.session?.avgMmrVariance || 0) >= 0 ? "+" : ""}{s.session?.avgMmrVariance}%
                          </Badge>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          )}

          {/* NEW SESSION MODE */}
          {mode === "new-session" && (
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">New Auction Session</h3>
                <button onClick={() => setMode("select")}><X className="w-4 h-4 text-muted-foreground" /></button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground uppercase tracking-wider">Auction House</label>
                {(houses as any[]).length === 0 ? (
                  <button
                    onClick={() => setMode("new-house")}
                    className="w-full py-2 px-3 rounded border border-dashed border-border text-sm text-muted-foreground hover:border-primary/40 text-center"
                  >
                    <Plus className="w-3.5 h-3.5 inline mr-1" /> Add auction house first
                  </button>
                ) : (
                  <div className="space-y-1">
                    <div className="grid grid-cols-1 gap-1 max-h-32 overflow-y-auto">
                      {(houses as any[]).map((h: any) => (
                        <button
                          key={h.id}
                          onClick={() => setNewSessionHouseId(h.id)}
                          className={`flex items-center gap-2 px-3 py-2 rounded border text-sm text-left transition-colors ${
                            newSessionHouseId === h.id
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border text-muted-foreground hover:border-primary/40"
                          }`}
                        >
                          <div className="w-3 h-3 rounded-full shrink-0" style={{ background: h.color || "#3b82f6" }} />
                          <div className="min-w-0">
                            <div className="font-medium truncate">{h.name}</div>
                            {h.location && <div className="text-[10px] truncate">{h.location}</div>}
                          </div>
                          {newSessionHouseId === h.id && <Check className="w-3.5 h-3.5 text-primary ml-auto shrink-0" />}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setMode("new-house")} className="text-xs text-primary hover:underline flex items-center gap-1">
                      <Plus className="w-3 h-3" /> Add new auction house
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Auction Date <span className="ml-1 text-primary normal-case">(tap to change)</span>
                </label>
                <Input
                  type="date"
                  value={newSessionDate}
                  onChange={e => setNewSessionDate(e.target.value)}
                  className="h-11 text-base font-mono"
                />
                <div className="flex gap-2 flex-wrap">
                  {[0, -1, -2, -7].map(daysAgo => {
                    const d = new Date();
                    d.setDate(d.getDate() + daysAgo);
                    const val = d.toISOString().split("T")[0];
                    const label = daysAgo === 0 ? "Today" : daysAgo === -1 ? "Yesterday" : daysAgo === -2 ? "2 days ago" : "Last week";
                    return (
                      <button
                        key={daysAgo}
                        onClick={() => setNewSessionDate(val)}
                        className={`px-2 py-1 rounded text-xs border transition-colors ${
                          newSessionDate === val
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground hover:border-primary/40"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Session Name <span className="ml-1 text-muted-foreground/60 normal-case font-normal">(optional — auto-generated if blank)</span>
                </label>
                <Input
                  placeholder={selectedHouse
                    ? `${selectedHouse.name} · ${new Date(newSessionDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
                    : "Auto-generated from house + date"}
                  value={newSessionName}
                  onChange={e => setNewSessionName(e.target.value)}
                  className="text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Notes <span className="ml-1 text-muted-foreground/60 normal-case font-normal">(optional)</span>
                </label>
                <Input
                  placeholder="e.g. Spring fleet sale, prices were hot"
                  value={newSessionNotes}
                  onChange={e => setNewSessionNotes(e.target.value)}
                  className="text-sm"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <Button variant="outline" className="flex-1" onClick={() => setMode("select")}>Cancel</Button>
                <Button
                  className="flex-1"
                  onClick={() => createSessionMutation.mutate()}
                  disabled={!newSessionDate || createSessionMutation.isPending}
                >
                  {createSessionMutation.isPending ? "Creating..." : "Create Session"}
                </Button>
              </div>
            </div>
          )}

          {/* NEW AUCTION HOUSE MODE */}
          {mode === "new-house" && (
            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Add Auction House</h3>
                <button onClick={() => setMode("new-session")}><X className="w-4 h-4 text-muted-foreground" /></button>
              </div>

              <Input
                placeholder="Auction house name (e.g. Manheim Tampa)"
                value={newHouseName}
                onChange={e => setNewHouseName(e.target.value)}
                className="text-sm"
                autoFocus
              />
              <Input
                placeholder="Location (e.g. Tampa, FL)"
                value={newHouseLocation}
                onChange={e => setNewHouseLocation(e.target.value)}
                className="text-sm"
              />

              <div className="grid grid-cols-2 gap-1.5">
                {TYPE_OPTIONS.map(t => (
                  <button
                    key={t.value}
                    onClick={() => setNewHouseType(t.value)}
                    className={`px-3 py-2 rounded border text-xs font-medium transition-colors ${
                      newHouseType === t.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Color tag</label>
                <div className="flex gap-2 flex-wrap">
                  {HOUSE_COLORS.map(color => (
                    <button
                      key={color}
                      onClick={() => setNewHouseColor(color)}
                      className={`w-7 h-7 rounded-full transition-all ${
                        newHouseColor === color ? "ring-2 ring-white ring-offset-2 ring-offset-background scale-110" : ""
                      }`}
                      style={{ background: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setMode("new-session")}>Back</Button>
                <Button
                  className="flex-1"
                  disabled={!newHouseName.trim() || createHouseMutation.isPending}
                  onClick={() => createHouseMutation.mutate()}
                >
                  {createHouseMutation.isPending ? "Saving..." : "Add House"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SessionSelector } from "@/components/session-selector";
import { Calendar, ChevronRight, Car, TrendingUp, Gavel, Plus, Trash2 } from "lucide-react";

export default function AuctionSessionsPage() {
  const [, setLocation] = useLocation();
  const [showNewSession, setShowNewSession] = useState(false);

  const { data: sessions = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/auction-sessions"],
  });
  const { data: houses = [] } = useQuery<any[]>({
    queryKey: ["/api/auction-houses"],
  });

  const deleteSessionMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/auction-sessions/${id}`);
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/auction-sessions"] }),
  });

  const sessionList = sessions as any[];

  const grouped: Record<string, any[]> = {};
  const orphans: any[] = [];
  sessionList.forEach(s => {
    if (s.house?.id) {
      const key = String(s.house.id);
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    } else {
      orphans.push(s);
    }
  });

  const recent = sessionList.filter(s => {
    const d = new Date(s.session?.sessionDate);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    return d >= cutoff;
  });

  function SessionCard({ s, compact }: { s: any; compact?: boolean }) {
    const sess = s.session;
    const house = s.house;
    return (
      <div
        className="rounded-lg border border-border bg-card p-3 space-y-2 cursor-pointer hover:border-primary/30 transition-colors"
        onClick={() => setLocation(`/auction-sessions/${sess.id}`)}
        data-testid={`session-card-${sess.id}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {house?.color && <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: house.color }} />}
              <p className="text-sm font-semibold truncate">{sess.name}</p>
            </div>
            {!compact && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {new Date(sess.sessionDate + "T12:00:00").toLocaleDateString("en-US", {
                  weekday: "long", month: "long", day: "numeric", year: "numeric",
                })}
              </p>
            )}
            {compact && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {new Date(sess.sessionDate + "T12:00:00").toLocaleDateString("en-US", {
                  month: "short", day: "numeric", year: "numeric",
                })}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {sess.status === "active" && (
              <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-500/30">Active</Badge>
            )}
            {sess.avgMmrVariance !== null && sess.avgMmrVariance !== undefined && (
              <Badge variant="outline" className={`text-[10px] ${
                sess.avgMmrVariance >= 0 ? "text-emerald-400 border-emerald-500/30" : "text-red-400 border-red-500/30"
              }`}>
                {sess.avgMmrVariance >= 0 ? "+" : ""}{sess.avgMmrVariance}%
              </Badge>
            )}
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {sess.vehicleCount > 0 && (
            <span className="flex items-center gap-1 text-muted-foreground">
              <Car className="w-3 h-3" /> {sess.vehicleCount}
            </span>
          )}
          {sess.boughtCount > 0 && (
            <span className="text-emerald-400 font-medium">{sess.boughtCount} bought</span>
          )}
          {sess.passedCount > 0 && (
            <span className="text-muted-foreground">{sess.passedCount} passed</span>
          )}
          {sess.outbidCount > 0 && (
            <span className="text-amber-400">{sess.outbidCount} outbid</span>
          )}
          {sess.vehicleCount === 0 && (
            <span className="text-muted-foreground">No vehicles logged</span>
          )}
        </div>

        {!compact && (
          <div className="flex gap-2 pt-0.5" onClick={e => e.stopPropagation()}>
            <Button
              size="sm"
              className="h-8 text-xs flex-1"
              onClick={() => setLocation(`/auction-sessions/${sess.id}`)}
            >
              {sess.status === "active" ? "Continue →" : "View →"}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground hover:text-red-400"
              onClick={() => {
                if (confirm("Delete this session and all its vehicles?")) {
                  deleteSessionMutation.mutate(sess.id);
                }
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="max-w-lg mx-auto px-3 py-4 space-y-5">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-base font-bold flex items-center gap-1.5">
              <Gavel className="w-4 h-4 text-amber-400" />
              Auction Sessions
            </h1>
            <p className="text-xs text-muted-foreground">{sessionList.length} total sessions</p>
          </div>
          <Button size="sm" onClick={() => setShowNewSession(!showNewSession)} data-testid="button-new-session">
            <Plus className="w-3.5 h-3.5 mr-1" /> New Session
          </Button>
        </div>

        {/* New session creator */}
        {showNewSession && (
          <div className="rounded-lg border border-primary/20 p-3 bg-primary/5">
            <p className="text-xs text-muted-foreground mb-2">Select or create a session:</p>
            <SessionSelector
              selectedSessionId={null}
              onSessionSelect={(id) => {
                setShowNewSession(false);
                setLocation(`/auction-sessions/${id}`);
              }}
            />
          </div>
        )}

        {isLoading && (
          <div className="text-center py-8 text-muted-foreground text-sm">Loading sessions...</div>
        )}

        {!isLoading && sessionList.length === 0 && (
          <div className="text-center py-12 text-muted-foreground">
            <Gavel className="w-12 h-12 mx-auto mb-3 opacity-20" />
            <p className="text-sm">No auction sessions yet</p>
            <p className="text-xs mt-1">Go to Quick Scan and select a session to start logging vehicles</p>
          </div>
        )}

        {/* Recent sessions (last 30 days) */}
        {recent.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recent (Last 30 Days)</h2>
            {recent.map(s => <SessionCard key={s.session?.id} s={s} />)}
          </div>
        )}

        {/* Sessions grouped by auction house */}
        {Object.keys(grouped).length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">By Auction House</h2>
            {Object.entries(grouped).map(([houseId, houseSessions]) => {
              const house = (houses as any[]).find((h: any) => String(h.id) === houseId);
              if (!house) return null;
              const withVariance = houseSessions.filter(s => s.session?.avgMmrVariance !== null && s.session?.avgMmrVariance !== undefined);
              const avgAcc = withVariance.length > 0
                ? Math.round(withVariance.reduce((sum, s) => sum + (s.session?.avgMmrVariance || 0), 0) / withVariance.length)
                : null;
              return (
                <div key={houseId} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full" style={{ background: house.color || "#3b82f6" }} />
                    <span className="text-sm font-medium">{house.name}</span>
                    {house.location && <span className="text-xs text-muted-foreground">{house.location}</span>}
                    <span className="text-xs text-muted-foreground ml-auto">{houseSessions.length} sessions</span>
                    {avgAcc !== null && (
                      <span className={`text-xs font-medium ${avgAcc >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        Avg {avgAcc >= 0 ? "+" : ""}{avgAcc}%
                      </span>
                    )}
                  </div>
                  {houseSessions.slice(0, 3).map(s => <SessionCard key={s.session?.id} s={s} compact />)}
                  {houseSessions.length > 3 && (
                    <p className="text-xs text-muted-foreground text-center">+{houseSessions.length - 3} more sessions</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Orphan sessions */}
        {orphans.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">No Auction House</h2>
            {orphans.map(s => <SessionCard key={s.session?.id} s={s} compact />)}
          </div>
        )}
      </div>
    </div>
  );
}

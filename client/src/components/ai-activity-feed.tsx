import { useRef, useEffect, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Brain, Zap, Activity } from "lucide-react";
import type { AiActivity } from "@shared/schema";

interface AiActivityEntry {
  id: number | string;
  leadTitle: string;
  motivationScore: number | null;
  decision: string;
  createdAt: string;
}

export function AiActivityFeed() {
  const [wsEntries, setWsEntries] = useState<AiActivityEntry[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: dbEntries = [] } = useQuery<AiActivity[]>({
    queryKey: ["/api/ai-activity"],
    refetchInterval: 30000,
  });

  const handleWsMessage = useCallback((event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === "ai_activity") {
        setWsEntries((prev) => [
          {
            id: `ws-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            leadTitle: data.leadTitle,
            motivationScore: data.motivationScore,
            decision: data.decision,
            createdAt: data.timestamp || new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 50));
      }
    } catch {}
  }, []);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    ws.onmessage = handleWsMessage;
    return () => ws.close();
  }, [handleWsMessage]);

  const allEntries: AiActivityEntry[] = [
    ...wsEntries,
    ...dbEntries.map((e) => ({
      id: e.id,
      leadTitle: e.leadTitle,
      motivationScore: e.motivationScore,
      decision: e.decision,
      createdAt: typeof e.createdAt === "string" ? e.createdAt : new Date(e.createdAt).toISOString(),
    })),
  ];

  const seenIds = new Set<string | number>();
  const uniqueEntries = allEntries.filter((e) => {
    if (seenIds.has(e.id)) return false;
    seenIds.add(e.id);
    return true;
  }).slice(0, 50);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [uniqueEntries.length]);

  function formatTime(dateStr: string) {
    const d = new Date(dateStr);
    return d.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  }

  function scoreColor(score: number | null) {
    if (score == null) return "text-muted-foreground";
    if (score >= 80) return "text-emerald-400";
    if (score >= 50) return "text-amber-400";
    return "text-red-400";
  }

  return (
    <Card className="flex flex-col h-full" data-testid="ai-activity-feed">
      <div className="flex items-center gap-2 px-4 py-3 border-b">
        <Brain className="w-4 h-4 text-primary" />
        <span className="text-sm font-medium">Live AI Activity</span>
        {wsEntries.length > 0 && (
          <span className="ml-auto text-xs text-primary font-mono">LIVE</span>
        )}
      </div>
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-1.5 font-mono text-xs">
          {uniqueEntries.length === 0 && (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Activity className="w-8 h-8 mb-2 opacity-40" />
              <span className="text-sm font-sans">No AI activity yet</span>
              <span className="text-xs font-sans mt-1">AI insights will appear here during scrapes</span>
            </div>
          )}
          {uniqueEntries.map((entry) => (
            <div
              key={entry.id}
              className="flex items-start gap-2 rounded-md p-2 border border-transparent animate-fade-in-up"
              data-testid={`ai-activity-entry-${entry.id}`}
            >
              <div className="shrink-0 mt-px">
                {entry.motivationScore != null && entry.motivationScore > 85 ? (
                  <Zap className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Brain className="w-3.5 h-3.5 text-muted-foreground" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-muted-foreground shrink-0">{formatTime(entry.createdAt)}</span>
                  {entry.motivationScore != null && (
                    <Badge variant="secondary" className={`text-xs ${scoreColor(entry.motivationScore)}`}>
                      {entry.motivationScore}/100
                    </Badge>
                  )}
                  {entry.motivationScore != null && entry.motivationScore > 85 && (
                    <Badge className="bg-emerald-600 text-white text-xs">
                      <Zap className="w-3 h-3 mr-0.5" />
                      High Intent
                    </Badge>
                  )}
                </div>
                <p className="leading-relaxed text-foreground break-words">{entry.decision}</p>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>
    </Card>
  );
}

import { useRef, useEffect, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Terminal, ShieldCheck, AlertTriangle, Info } from "lucide-react";
import type { AuditLog } from "@shared/schema";

interface AuditEntry {
  id: number | string;
  message: string;
  level: "Info" | "Success" | "Warning";
  createdAt: string;
  isNew?: boolean;
}

function TypewriterText({ text, onComplete }: { text: string; onComplete?: () => void }) {
  const [displayed, setDisplayed] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    setDisplayed("");
    setDone(false);
    let i = 0;
    const speed = Math.max(8, Math.min(25, 600 / text.length));
    const timer = setInterval(() => {
      i++;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) {
        clearInterval(timer);
        setDone(true);
        onComplete?.();
      }
    }, speed);
    return () => clearInterval(timer);
  }, [text]);

  return (
    <span>
      {displayed}
      {!done && <span className="inline-block w-1.5 h-3.5 bg-emerald-400 ml-0.5 animate-blink align-middle" />}
    </span>
  );
}

export function AuditFeed() {
  const [wsEntries, setWsEntries] = useState<AuditEntry[]>([]);
  const [animatingId, setAnimatingId] = useState<string | number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: dbEntries = [] } = useQuery<AuditLog[]>({
    queryKey: ["/api/audit-logs"],
    refetchInterval: 30000,
  });

  const handleWsMessage = useCallback((event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === "audit_log") {
        const newId = `ws-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        setWsEntries((prev) => [
          {
            id: newId,
            message: data.message,
            level: data.level || "Info",
            createdAt: data.timestamp || new Date().toISOString(),
            isNew: true,
          },
          ...prev,
        ].slice(0, 30));
        setAnimatingId(newId);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    ws.onmessage = handleWsMessage;
    return () => ws.close();
  }, [handleWsMessage]);

  const allEntries: AuditEntry[] = [
    ...wsEntries,
    ...dbEntries.map((e) => ({
      id: e.id,
      message: e.message,
      level: e.level as "Info" | "Success" | "Warning",
      createdAt: typeof e.createdAt === "string" ? e.createdAt : new Date(e.createdAt).toISOString(),
    })),
  ];

  const seenIds = new Set<string | number>();
  const uniqueEntries = allEntries.filter((e) => {
    if (seenIds.has(e.id)) return false;
    seenIds.add(e.id);
    return true;
  }).slice(0, 15);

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

  function levelColor(level: string) {
    switch (level) {
      case "Success": return "text-emerald-400";
      case "Warning": return "text-amber-400";
      default: return "text-sky-400";
    }
  }

  function levelIcon(level: string) {
    switch (level) {
      case "Success": return <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />;
      case "Warning": return <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />;
      default: return <Info className="w-3.5 h-3.5 text-sky-400" />;
    }
  }

  function levelPrefix(level: string) {
    switch (level) {
      case "Success": return "[SUCCESS]";
      case "Warning": return "[WARNING]";
      default: return "[INFO]";
    }
  }

  return (
    <Card
      className="flex flex-col h-full border-emerald-900/40 bg-[#0a0f0a] dark:bg-[#0a0f0a]"
      data-testid="audit-feed"
      style={{ fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace" }}
    >
      <div className="flex items-center gap-2 px-4 py-3 border-b border-emerald-900/40">
        <Terminal className="w-4 h-4 text-emerald-400" />
        <span className="text-sm font-medium text-emerald-400">Live AI Auditor Feed</span>
        {wsEntries.length > 0 && (
          <span className="ml-auto flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs text-emerald-400/80">LIVE</span>
          </span>
        )}
      </div>
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-1" style={{ fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace" }}>
          {uniqueEntries.length === 0 && (
            <div className="flex flex-col items-center justify-center py-8">
              <Terminal className="w-8 h-8 mb-2 text-emerald-900/50" />
              <span className="text-sm text-emerald-900/50">Awaiting AI activity...</span>
              <span className="text-xs text-emerald-900/40 mt-1">Audit logs will stream here in real-time</span>
            </div>
          )}
          {[...uniqueEntries].reverse().map((entry) => (
            <div
              key={entry.id}
              className={`flex items-start gap-2 rounded px-2 py-1 text-xs leading-relaxed ${
                entry.isNew ? "animate-pulse-once" : ""
              }`}
              data-testid={`audit-entry-${entry.id}`}
            >
              <span className="shrink-0 mt-0.5">{levelIcon(entry.level)}</span>
              <span className="text-emerald-900/60 shrink-0">{formatTime(entry.createdAt)}</span>
              <span className={`shrink-0 font-bold ${levelColor(entry.level)}`}>
                {levelPrefix(entry.level)}
              </span>
              <span className={`flex-1 min-w-0 break-words ${
                entry.level === "Success" ? "text-emerald-400" : entry.level === "Warning" ? "text-amber-400" : "text-emerald-300/80"
              }`}>
                {animatingId === entry.id ? (
                  <TypewriterText
                    text={entry.message}
                    onComplete={() => setAnimatingId(null)}
                  />
                ) : (
                  entry.message
                )}
              </span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>
    </Card>
  );
}

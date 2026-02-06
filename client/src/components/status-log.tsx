import { useRef, useEffect } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Activity, CheckCircle2, AlertCircle, Search, Loader2 } from "lucide-react";

export interface LogEntry {
  id: string;
  message: string;
  timestamp: string;
  type: "info" | "success" | "warning" | "searching";
}

interface StatusLogProps {
  logs: LogEntry[];
  isActive: boolean;
}

function LogIcon({ type }: { type: LogEntry["type"] }) {
  switch (type) {
    case "success":
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    case "warning":
      return <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case "searching":
      return <Search className="w-3.5 h-3.5 text-primary shrink-0" />;
    default:
      return <Activity className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
  }
}

export function StatusLog({ logs, isActive }: StatusLogProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  return (
    <div className="flex flex-col h-full" data-testid="status-log-container">
      <div className="flex items-center gap-2 px-4 py-3 border-b">
        {isActive ? (
          <Loader2 className="w-4 h-4 text-primary animate-spin" />
        ) : (
          <Activity className="w-4 h-4 text-muted-foreground" />
        )}
        <span className="text-sm font-medium">Status Log</span>
        {isActive && (
          <span className="ml-auto text-xs text-primary font-mono">LIVE</span>
        )}
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 space-y-2 font-mono text-xs">
          {logs.length === 0 && (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <span>Waiting for scraper launch...</span>
            </div>
          )}
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="flex items-start gap-2 animate-fade-in-up"
              data-testid={`log-entry-${entry.id}`}
            >
              <span className="text-muted-foreground shrink-0 w-16 pt-px">
                {entry.timestamp}
              </span>
              <LogIcon type={entry.type} />
              <span
                className={`leading-relaxed ${
                  entry.type === "success"
                    ? "text-emerald-400"
                    : entry.type === "warning"
                    ? "text-amber-400"
                    : "text-foreground"
                }`}
              >
                {entry.message}
              </span>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>
    </div>
  );
}

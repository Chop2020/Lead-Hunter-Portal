import { Crosshair } from "lucide-react";

interface RadarAnimationProps {
  active: boolean;
  cityName?: string;
}

export function RadarAnimation({ active, cityName }: RadarAnimationProps) {
  return (
    <div data-testid="radar-animation" className="relative flex items-center justify-center w-40 h-40 mx-auto">
      <div className="absolute inset-0 rounded-full border border-primary/20" />
      <div className="absolute inset-4 rounded-full border border-primary/15" />
      <div className="absolute inset-8 rounded-full border border-primary/10" />

      {active && (
        <>
          <div className="absolute inset-0 rounded-full border-2 border-primary/40 animate-radar-pulse" />
          <div className="absolute inset-0 rounded-full border-2 border-primary/30 animate-radar-pulse-delay" />
          <div className="absolute inset-0 rounded-full border-2 border-primary/20 animate-radar-pulse-delay-2" />

          <div className="absolute inset-0 animate-radar-sweep">
            <div
              className="absolute top-1/2 left-1/2 w-1/2 h-0.5 origin-left"
              style={{
                background: "linear-gradient(to right, hsl(var(--primary) / 0.6), transparent)",
              }}
            />
          </div>
        </>
      )}

      <div
        className={`relative z-10 flex flex-col items-center justify-center rounded-full transition-colors duration-500 ${
          cityName ? "w-24 h-24" : "w-12 h-12"
        } ${
          active
            ? "bg-primary/20 text-primary"
            : "bg-muted text-muted-foreground"
        }`}
      >
        {cityName ? (
          <>
            <span data-testid="text-radar-city" className="text-xs font-bold text-center leading-tight px-1 truncate max-w-full">
              {cityName.replace(/,\s*[A-Z]{2}$/i, "").trim()}
            </span>
            <Crosshair className="w-3.5 h-3.5 mt-0.5 opacity-60" />
          </>
        ) : (
          <Crosshair className="w-6 h-6" />
        )}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { MapPin, RefreshCw, Filter, Car, Star, Zap, CircleDot } from "lucide-react";
import { Button } from "@/components/ui/button";

// ── Types ───────────────────────────────────────────────────────────────────
interface MapLead {
  id: number;
  title: string;
  make: string | null;
  model: string | null;
  year: number | null;
  price: number | null;
  estimateLow: number | null;
  estimateHigh: number | null;
  location: string | null;
  pipelineStatus: string | null;
  source: string;
  isHot: boolean;
  valuationTier: string | null;
  mileage: number | null;
  url: string | null;
  createdAt: string;
}

interface Scrape {
  id: number;
  targetArea: string;
  searchRadius: number;
  hotLeadsFound: number;
  totalListings: number;
  status: string;
  createdAt: string;
}

// ── Geocoding cache ──────────────────────────────────────────────────────────
const FL_CITY_COORDS: Record<string, [number, number]> = {
  // Major FL metros
  "miami": [25.7617, -80.1918],
  "orlando": [28.5383, -81.3792],
  "tampa": [27.9477, -82.4584],
  "jacksonville": [30.3322, -81.6557],
  "st. pete": [27.7731, -82.6400],
  "st pete": [27.7731, -82.6400],
  "saint pete": [27.7731, -82.6400],
  "st. petersburg": [27.7731, -82.6400],
  "clearwater": [27.9659, -82.8001],
  "fort lauderdale": [26.1224, -80.1373],
  "ft lauderdale": [26.1224, -80.1373],
  "west palm beach": [26.7153, -80.0534],
  "tallahassee": [30.4518, -84.2727],
  "sarasota": [27.3364, -82.5307],
  "fort myers": [26.6406, -81.8723],
  "ft myers": [26.6406, -81.8723],
  "gainesville": [29.6516, -82.3248],
  "pensacola": [30.4213, -87.2169],
  "daytona beach": [29.2108, -81.0228],
  "daytona": [29.2108, -81.0228],
  "lakeland": [28.0395, -81.9498],
  "ocala": [29.1872, -82.1401],
  "kissimmee": [28.2919, -81.4076],
  "cape coral": [26.5629, -81.9495],
  "pompano beach": [26.2379, -80.1248],
  "hollywood": [26.0112, -80.1495],
  "miramar": [25.9871, -80.2328],
  "palm bay": [28.0345, -80.5887],
  "melbourne": [28.0836, -80.6081],
  "deerfield beach": [26.3184, -80.0998],
  "naples": [26.1420, -81.7948],
  "delray beach": [26.4615, -80.0728],
  "boca raton": [26.3683, -80.1289],
  "boynton beach": [26.5317, -80.0905],
  "deltona": [28.9005, -81.2637],
  "spring hill": [28.4736, -82.5240],
  "bradenton": [27.4989, -82.5748],
  "port st. lucie": [27.2730, -80.3582],
  "port saint lucie": [27.2730, -80.3582],
  "coral springs": [26.2712, -80.2706],
  "miami gardens": [25.9420, -80.2456],
  "titusville": [28.6122, -80.8076],
  "leesburg": [28.8113, -81.8777],
  "dunbar": [26.6317, -81.8998],
  "dundee": [28.0247, -81.6117],
  "auburndale": [28.0664, -81.7879],
  "haines city": [28.1114, -81.6190],
  "winter haven": [28.0219, -81.7328],
  "sebring": [27.4975, -81.4507],
  "avon park": [27.5964, -81.5063],
  "wauchula": [27.5481, -81.8062],
  "bartow": [27.8975, -81.8434],
  "plant city": [28.0194, -82.1143],
  "brandon": [27.9378, -82.2859],
  "riverview": [27.8659, -82.3271],
  "valrico": [27.9378, -82.2400],
  "zephyrhills": [28.2339, -82.1812],
  "dade city": [28.3647, -82.1954],
  "new port richey": [28.2441, -82.7190],
  "hudson": [28.3625, -82.6951],
  "land o lakes": [28.4569, -82.4574],
  "lutz": [28.1522, -82.4604],
  "wesley chapel": [28.2161, -82.3357],
  "lake city": [30.1897, -82.6396],
  "live oak": [30.2947, -82.9832],
  "starke": [29.9444, -82.1093],
  "palatka": [29.6486, -81.6376],
  "st. augustine": [29.8943, -81.3145],
  "saint augustine": [29.8943, -81.3145],
  "fernandina beach": [30.6696, -81.4626],
  "lee county": [26.6406, -81.8723],
  "polk county": [28.0395, -81.9498],
  "hillsborough": [27.9477, -82.4584],
  "pinellas": [27.8773, -82.7781],
  "orange county": [28.5383, -81.3792],
  "osceola": [28.0667, -81.4003],
  "volusia": [29.1500, -81.3000],
  "brevard": [28.2541, -80.7228],
  "seminole": [28.7172, -81.2172],
  "celebration": [28.3197, -81.5453],
  "st. cloud": [28.2489, -81.2812],
  "ocoee": [28.5681, -81.5439],
  "apopka": [28.6936, -81.5323],
  "sanford": [28.8028, -81.2730],
  "deland": [29.0275, -81.3028],
  "cocoa beach": [28.3203, -80.6076],
  "largo": [27.9097, -82.7873],
  "pinellas park": [27.8428, -82.6998],
  "tarpon springs": [28.1453, -82.7561],
  "dunedin": [28.0192, -82.7723],
  "fort walton beach": [30.4065, -86.6186],
  "panama city": [30.1588, -85.6602],
  "ocala sw": [29.1600, -82.1700],
  "orlandosw": [28.4800, -81.4500],
  "lakeland fl": [28.0395, -81.9498],
  "cocoa": [28.3861, -80.7417],
};

function geocodeLocation(location: string | null): [number, number] | null {
  if (!location) return null;
  const lower = location.toLowerCase().replace(/,.*$/, "").trim();

  for (const [key, coords] of Object.entries(FL_CITY_COORDS)) {
    if (lower.includes(key) || key.includes(lower)) return coords;
  }

  // Florida fallback with random offset so pins don't stack
  if (lower.includes("fl") || lower.includes("florida")) {
    return [28.0 + (Math.random() - 0.5) * 3, -81.5 + (Math.random() - 0.5) * 3];
  }
  return null;
}

function geocodeScrapeArea(area: string): [number, number] | null {
  const lower = area.toLowerCase();
  for (const [key, coords] of Object.entries(FL_CITY_COORDS)) {
    if (lower.includes(key)) return coords;
  }
  return null;
}

function formatCurrency(v: number | null) {
  if (!v) return "—";
  return "$" + v.toLocaleString();
}

// ── Filter types ──────────────────────────────────────────────────────────────
const FILTER_TYPES = ["All", "HOT", "Classic", "Street", "Auction", "With Offer"] as const;
type FilterType = typeof FILTER_TYPES[number];

const FILTER_COLORS: Record<FilterType, string> = {
  "All":         "border-muted-foreground text-muted-foreground",
  "HOT":         "border-red-500/60 text-red-400",
  "Classic":     "border-amber-500/60 text-amber-400",
  "Street":      "border-green-500/60 text-green-400",
  "Auction":     "border-blue-500/60 text-blue-400",
  "With Offer":  "border-orange-500/60 text-orange-400",
};

// ── Leaflet map component ─────────────────────────────────────────────────────
const DEALER_LAT = 28.0247;
const DEALER_LNG = -81.6117;

function buildPopup(lead: MapLead): string {
  const offer = lead.estimateLow || lead.estimateHigh;
  const price = lead.price;
  const tier = lead.valuationTier === "CLASSIC" ? " 🏆 CLASSIC" : lead.isHot ? " 🔥 HOT" : "";
  return `
    <div style="font-family:sans-serif;min-width:180px;max-width:240px">
      <div style="font-weight:700;font-size:13px;margin-bottom:4px">${lead.year ?? ""} ${lead.make ?? ""} ${lead.model ?? ""}${tier}</div>
      ${lead.location ? `<div style="font-size:11px;color:#888;margin-bottom:4px">📍 ${lead.location}</div>` : ""}
      ${lead.mileage ? `<div style="font-size:11px;margin-bottom:2px">🔢 ${lead.mileage.toLocaleString()} mi</div>` : ""}
      ${price ? `<div style="font-size:11px;margin-bottom:2px">💬 Asking: <b>${formatCurrency(price)}</b></div>` : ""}
      ${offer ? `<div style="font-size:11px;margin-bottom:2px">🎯 Offer: <b>${formatCurrency(offer)}</b></div>` : ""}
      <div style="font-size:11px;color:#888;margin-bottom:6px">📡 ${lead.source || "unknown"}</div>
      <a href="/lead/${lead.id}" style="display:inline-block;background:#f97316;color:white;text-decoration:none;padding:3px 10px;border-radius:4px;font-size:11px;font-weight:600">Open Lead →</a>
    </div>
  `;
}

function MapCanvas({
  leads,
  scrapes,
  filter,
  showSearchAreas,
}: {
  leads: MapLead[];
  scrapes: Scrape[];
  filter: FilterType;
  showSearchAreas: boolean;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const layersRef = useRef<any[]>([]);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (filter === "HOT") return l.isHot;
      if (filter === "Classic") return l.valuationTier === "CLASSIC";
      if (filter === "Street") return ["Street Lead", "BoughtInventory", "CashOfferSent", "HotCashLead"].includes(l.pipelineStatus ?? "");
      if (filter === "Auction") return (l.source ?? "").toLowerCase().includes("hibid") || (l.source ?? "").toLowerCase().includes("auction");
      if (filter === "With Offer") return !!(l.estimateLow || l.estimateHigh);
      return true;
    });
  }, [leads, filter]);

  useEffect(() => {
    if (!mapRef.current) return;
    let cancelled = false;

    const init = async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !mapRef.current) return;

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapRef.current, {
        center: [DEALER_LAT, DEALER_LNG],
        zoom: 8,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
      }).addTo(map);

      // ── Dealer home base ──────────────────────────────────────────────────
      const homeIcon = L.divIcon({
        html: `<div style="background:#3b82f6;width:16px;height:16px;border-radius:50%;border:3px solid white;box-shadow:0 0 10px rgba(59,130,246,0.8)"></div>`,
        className: "",
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([DEALER_LAT, DEALER_LNG], { icon: homeIcon })
        .addTo(map)
        .bindPopup("<div style='font-family:sans-serif'><b>🏠 FLCarbuys HQ</b><br/>Dundee, FL 33838<br/><small>Home Base</small></div>");

      // ── Search area circles ───────────────────────────────────────────────
      if (showSearchAreas) {
        const recentScrapes = scrapes.slice(0, 8);
        for (const s of recentScrapes) {
          const coords = geocodeScrapeArea(s.targetArea);
          if (!coords) continue;
          const radiusMi = s.searchRadius || 50;
          const radiusM = radiusMi * 1609;
          L.circle(coords, {
            radius: radiusM,
            color: "#f97316",
            fillColor: "#f97316",
            fillOpacity: 0.05,
            weight: 1,
            dashArray: "4 6",
          })
            .addTo(map)
            .bindPopup(
              `<div style="font-family:sans-serif"><b>📡 ${s.targetArea}</b><br/>Radius: ${radiusMi} mi<br/>Leads: ${s.totalListings} (${s.hotLeadsFound} hot)<br/><small>${new Date(s.createdAt).toLocaleDateString()}</small></div>`
            );
        }
      }

      // ── Lead markers ──────────────────────────────────────────────────────
      let mapped = 0;
      let unmapped = 0;

      for (const lead of filteredLeads) {
        const coords = geocodeLocation(lead.location);
        if (!coords) { unmapped++; continue; }
        mapped++;

        // Jitter so pins on same city don't fully overlap
        const jitter: [number, number] = [
          coords[0] + (Math.random() - 0.5) * 0.05,
          coords[1] + (Math.random() - 0.5) * 0.05,
        ];

        const isClassic = lead.valuationTier === "CLASSIC";
        const isHot = lead.isHot;
        const hasOffer = !!(lead.estimateLow || lead.estimateHigh);

        const color = isClassic ? "#f59e0b" : isHot ? "#ef4444" : hasOffer ? "#f97316" : "#6b7280";
        const size = isClassic || isHot ? 12 : 9;
        const glow = isClassic
          ? "0 0 8px rgba(245,158,11,0.8)"
          : isHot
            ? "0 0 8px rgba(239,68,68,0.8)"
            : "none";

        const icon = L.divIcon({
          html: `<div style="background:${color};width:${size}px;height:${size}px;border-radius:50%;border:2px solid rgba(255,255,255,0.8);box-shadow:${glow}"></div>`,
          className: "",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        L.marker(jitter, { icon })
          .addTo(map)
          .bindPopup(buildPopup(lead));
      }

      // ── Legend label ──────────────────────────────────────────────────────
      const info = L.control({ position: "bottomleft" });
      info.onAdd = () => {
        const div = L.DomUtil.create("div");
        div.style.cssText = "background:rgba(15,15,20,0.88);border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:10px 14px;font-family:sans-serif;font-size:11px;color:#ccc;min-width:140px";
        div.innerHTML = `
          <div style="font-weight:700;margin-bottom:6px;color:#fff">Map Legend</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><span style="width:12px;height:12px;border-radius:50%;background:#ef4444;display:inline-block;border:2px solid rgba(255,255,255,0.6)"></span> HOT Lead</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><span style="width:12px;height:12px;border-radius:50%;background:#f59e0b;display:inline-block;border:2px solid rgba(255,255,255,0.6)"></span> Classic</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><span style="width:10px;height:10px;border-radius:50%;background:#f97316;display:inline-block;border:2px solid rgba(255,255,255,0.6)"></span> With Offer</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><span style="width:9px;height:9px;border-radius:50%;background:#6b7280;display:inline-block;border:2px solid rgba(255,255,255,0.5)"></span> Regular</div>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px"><span style="width:12px;height:12px;border-radius:50%;background:#3b82f6;display:inline-block;border:3px solid white"></span> HQ</div>
          ${showSearchAreas ? `<div style="display:flex;align-items:center;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.1)"><span style="width:12px;height:2px;background:#f97316;display:inline-block;border-top:2px dashed #f97316"></span> Search Zone</div>` : ""}
          <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.1);color:#888">${mapped} mapped · ${unmapped} no coords</div>
        `;
        return div;
      };
      info.addTo(map);

      mapInstanceRef.current = map;
      setTimeout(() => map.invalidateSize(), 150);
    };

    init();
    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [filteredLeads, scrapes, showSearchAreas]);

  return <div ref={mapRef} className="w-full h-full" data-testid="lead-map" />;
}

// ── Stats bar ─────────────────────────────────────────────────────────────────
function StatsBar({ leads }: { leads: MapLead[] }) {
  const hot     = leads.filter(l => l.isHot).length;
  const classic = leads.filter(l => l.valuationTier === "CLASSIC").length;
  const withOffer = leads.filter(l => !!(l.estimateLow || l.estimateHigh)).length;
  const located = leads.filter(l => !!geocodeLocation(l.location)).length;

  return (
    <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
      <span className="flex items-center gap-1"><Car className="w-3 h-3" /> <b className="text-foreground">{leads.length}</b> total</span>
      <span className="flex items-center gap-1 text-red-400"><Zap className="w-3 h-3" /> <b>{hot}</b> hot</span>
      <span className="flex items-center gap-1 text-amber-400"><Star className="w-3 h-3" /> <b>{classic}</b> classic</span>
      <span className="flex items-center gap-1 text-orange-400"><CircleDot className="w-3 h-3" /> <b>{withOffer}</b> with offer</span>
      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> <b className="text-foreground">{located}</b> mappable</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function LeadMap() {
  const [filter, setFilter] = useState<FilterType>("All");
  const [showSearchAreas, setShowSearchAreas] = useState(true);

  const { data: dashData, isLoading: dashLoading, refetch } = useQuery<{
    streetLeads: MapLead[];
    auctionLeads: MapLead[];
    valuationLeads: MapLead[];
  }>({ queryKey: ["/api/dashboard"] });

  const { data: scrapesData } = useQuery<Scrape[]>({ queryKey: ["/api/scrapes"] });

  const allLeads: MapLead[] = useMemo(() => {
    if (!dashData) return [];
    return [
      ...(dashData.streetLeads ?? []),
      ...(dashData.auctionLeads ?? []),
      ...(dashData.valuationLeads ?? []),
    ];
  }, [dashData]);

  const scrapes: Scrape[] = scrapesData ?? [];

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] bg-background">
      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-3 border-b border-border flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <MapPin className="w-5 h-5 text-orange-400" />
          <h1 className="text-lg font-bold tracking-tight">Lead Map</h1>
          <span className="text-xs text-muted-foreground">Central Florida acquisition radar</span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!dashLoading && <StatsBar leads={allLeads} />}
          <Button
            size="sm"
            variant="outline"
            className={`h-7 px-2.5 text-xs ${showSearchAreas ? "border-orange-500/40 text-orange-400 bg-orange-500/10" : "border-border text-muted-foreground"}`}
            onClick={() => setShowSearchAreas(s => !s)}
            data-testid="button-toggle-search-areas"
          >
            📡 {showSearchAreas ? "Hide" : "Show"} Search Zones
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={() => refetch()}
            data-testid="button-refresh-map"
          >
            <RefreshCw className="w-3 h-3 mr-1" /> Refresh
          </Button>
        </div>
      </div>

      {/* ── Filter bar ─────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-2 border-b border-border/60 flex items-center gap-1.5 flex-wrap">
        <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        {FILTER_TYPES.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${
              filter === f
                ? `${FILTER_COLORS[f]} bg-current/10`
                : "border-border text-muted-foreground hover:border-muted-foreground/50"
            }`}
            style={filter === f ? { backgroundColor: "rgba(255,255,255,0.06)" } : {}}
            data-testid={`button-map-filter-${f.toLowerCase().replace(/\s+/g, "-")}`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* ── Map area ───────────────────────────────────────────────────────── */}
      <div className="flex-1 relative min-h-0">
        {dashLoading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center space-y-2">
              <RefreshCw className="w-6 h-6 text-orange-400 animate-spin mx-auto" />
              <p className="text-sm text-muted-foreground">Loading lead locations…</p>
            </div>
          </div>
        ) : (
          <MapCanvas
            leads={allLeads}
            scrapes={scrapes}
            filter={filter}
            showSearchAreas={showSearchAreas}
          />
        )}

        {/* No leads notice */}
        {!dashLoading && allLeads.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-card border border-border rounded-xl p-6 text-center max-w-sm">
              <MapPin className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="font-semibold mb-1">No leads yet</p>
              <p className="text-sm text-muted-foreground">Run a scrape in Lead Hunter to populate the map.</p>
              <Link href="/">
                <Button size="sm" className="mt-3 bg-orange-500/20 border border-orange-500/40 text-orange-400 hover:bg-orange-500/30">
                  Go to Lead Hunter →
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* ── Bottom info bar ─────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-2 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground/60">
        <span>Map data: OpenStreetMap via CartoCDN (dark mode). Pins show approximate city-level locations.</span>
        <span className="hidden sm:block">📍 HQ: Dundee, FL 33838</span>
      </div>
    </div>
  );
}

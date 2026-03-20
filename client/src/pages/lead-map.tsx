import { useEffect, useRef, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { MapPin, RefreshCw, Filter, Car, Star, Zap, CircleDot, Info, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { calcMmr } from "@/lib/mmr";

// ── Types ────────────────────────────────────────────────────────────────────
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
  dealerName: string | null;
  pipelineStatus: string | null;
  source: string;
  isHot: boolean;
  valuationTier: string | null;
  mileage: number | null;
  url: string | null;
  createdAt: string;
  aiReasoning: string | null;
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

// ── Comprehensive Florida city geocoding ─────────────────────────────────────
// Covers every location value actually found in scrape data
const FL_CITY_COORDS: Record<string, [number, number]> = {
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
  "port st lucie": [27.2730, -80.3582],
  "coral springs": [26.2712, -80.2706],
  "miami gardens": [25.9420, -80.2456],
  "titusville": [28.6122, -80.8076],
  "leesburg": [28.8113, -81.8777],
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
  "st. augustine": [29.8943, -81.3145],
  "saint augustine": [29.8943, -81.3145],
  "st augustine": [29.8943, -81.3145],
  "fernandina beach": [30.6696, -81.4626],
  "celebration": [28.3197, -81.5453],
  "st. cloud": [28.2489, -81.2812],
  "st cloud": [28.2489, -81.2812],
  "ocoee": [28.5681, -81.5439],
  "apopka": [28.6936, -81.5323],
  "sanford": [28.8028, -81.2730],
  "deland": [29.0275, -81.3028],
  "cocoa beach": [28.3203, -80.6076],
  "cocoa": [28.3861, -80.7417],
  "largo": [27.9097, -82.7873],
  "pinellas park": [27.8428, -82.6998],
  "tarpon springs": [28.1453, -82.7561],
  "dunedin": [28.0192, -82.7723],
  "seminole": [27.8370, -82.7937],
  "kenneth city": [27.8214, -82.7215],
  "palm harbor": [28.0789, -82.7659],
  "safety harbor": [27.9917, -82.6929],
  "oldsmar": [28.0339, -82.6648],
  "estero": [26.4384, -81.8068],
  "bonita springs": [26.3398, -81.7787],
  "marco island": [25.9416, -81.7181],
  "immokalee": [26.4190, -81.4165],
  "ruskin": [27.7197, -82.4321],
  "sun city": [27.7197, -82.4500],
  "sun city center": [27.7197, -82.4500],
  "wimauma": [27.7153, -82.3004],
  "apollo beach": [27.7714, -82.4004],
  "gibsonton": [27.8339, -82.3726],
  "seffner": [27.9931, -82.2737],
  "dover": [27.9886, -82.2182],
  "nokomis": [27.1200, -82.4584],
  "venice": [27.0998, -82.4543],
  "englewood": [26.9617, -82.3518],
  "north port": [27.0447, -82.2359],
  "punta gorda": [26.9298, -82.0452],
  "port charlotte": [26.9767, -82.0908],
  "arcadia": [27.2161, -81.8573],
  "davenport": [28.1614, -81.6007],
  "lake wales": [27.9011, -81.5873],
  "frostproof": [27.7478, -81.5306],
  "lake placid": [27.2939, -81.3640],
  "okeechobee": [27.2403, -80.8298],
  "clewiston": [26.7537, -80.9351],
  "labelle": [26.7654, -81.4376],
  "moore haven": [26.8330, -81.0832],
  "palmetto": [27.5231, -82.5762],
  "ellenton": [27.5203, -82.5254],
  "parrish": [27.5864, -82.4293],
  "pasco": [28.3000, -82.5000],
  "hillsborough": [27.9477, -82.4584],
  "hillsborough co": [27.9477, -82.4584],
  "pinellas": [27.8773, -82.7781],
  "pinellas co": [27.8773, -82.7781],
  "manatee": [27.4794, -82.3267],
  "polk": [28.0395, -81.9498],
  "polk county": [28.0395, -81.9498],
  "osceola": [28.0667, -81.4003],
  "orange county": [28.5383, -81.3792],
  "lee county": [26.6406, -81.8723],
  "volusia": [29.1500, -81.3000],
  "brevard": [28.2541, -80.7228],
  "seminole county": [28.7172, -81.2172],
  "winter park": [28.6001, -81.3393],
  "maitland": [28.6278, -81.3626],
  "altamonte springs": [28.6614, -81.3659],
  "longwood": [28.7028, -81.3384],
  "casselberry": [28.6620, -81.3248],
  "lake mary": [28.7580, -81.3176],
  "edgewater": [28.9936, -80.9017],
  "new smyrna beach": [29.0258, -80.9270],
  "port orange": [29.1136, -81.0006],
  "south daytona": [29.1641, -81.0134],
  "ormond beach": [29.2858, -81.0559],
  "holly hill": [29.2464, -81.0462],
  "flagler beach": [29.4733, -81.1259],
  "palm coast": [29.5844, -81.2079],
  "ponte vedra": [30.2403, -81.3865],
  "orange park": [30.1664, -81.7068],
  "middleburg": [30.0736, -81.8729],
  "fleming island": [30.0944, -81.7187],
  "green cove springs": [29.9919, -81.6820],
  "palatka": [29.6486, -81.6376],
  "starke": [29.9444, -82.1093],
  "macclenny": [30.2797, -82.1257],
  "lake butler": [30.0250, -82.3413],
  "chiefland": [29.4783, -82.8618],
  "crystal river": [28.9025, -82.5929],
  "inverness": [28.8361, -82.3304],
  "brooksville": [28.5547, -82.3882],
  "dunnellon": [29.0475, -82.4609],
  "bushnell": [28.6688, -82.1096],
  "wildwood": [28.8658, -82.0249],
  "the villages": [28.9019, -81.9748],
  "fruitland park": [28.8627, -81.9043],
  "eustis": [28.8520, -81.6868],
  "mount dora": [28.8014, -81.6440],
  "tavares": [28.8036, -81.7254],
  "clermont": [28.5494, -81.7729],
  "minneola": [28.5733, -81.7468],
  "groveland": [28.5572, -81.8543],
  "mascotte": [28.5769, -81.8890],
  "montverde": [28.6017, -81.6701],
  "winter garden": [28.5653, -81.5862],
  "windermere": [28.4986, -81.5282],
  "doctor phillips": [28.4500, -81.4800],
  "lake buena vista": [28.3747, -81.5494],
  "buena ventura lakes": [28.3317, -81.3624],
  "poinciana": [28.1208, -81.4773],
  "intercession city": [28.0500, -81.5000],
  "providence golf course": [27.6000, -81.7000],
  "10 min bridge": [27.9000, -82.4000],
};

// Clean raw location strings and try to extract a usable city name
function cleanLocation(raw: string): string {
  return raw
    .toLowerCase()
    // strip trailing descriptions after / or - or (
    .replace(/[\/\(\-].*/g, "")
    // strip state abbreviations at end
    .replace(/\s*,\s*(fl|florida|ga|nc|tx|ca|ny|sc|al)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function geocodeLocation(location: string | null): [number, number] | null {
  if (!location) return null;
  const clean = cleanLocation(location);

  // Exact match first
  if (FL_CITY_COORDS[clean]) return FL_CITY_COORDS[clean];

  // Partial match — does the cleaned string contain a known city?
  for (const [key, coords] of Object.entries(FL_CITY_COORDS)) {
    if (clean.includes(key) || key.includes(clean)) return coords;
  }

  // Last resort: anything that looks like it's in Florida → scatter around Central FL
  const raw = location.toLowerCase();
  if (raw.includes("fl") || raw.includes("florida")) {
    return [
      27.5 + Math.random() * 2.5,
      -82.8 + Math.random() * 2.5,
    ];
  }
  return null;
}

function geocodeScrapeArea(area: string): [number, number] | null {
  return geocodeLocation(area);
}

function formatCurrency(v: number | null) {
  if (!v) return "—";
  return "$" + v.toLocaleString();
}

// ── Filter types ──────────────────────────────────────────────────────────────
const FILTER_TYPES = ["All", "HOT", "Classic", "Street", "With Offer"] as const;
type FilterType = typeof FILTER_TYPES[number];

// ── Map canvas ────────────────────────────────────────────────────────────────
const DEALER_LAT = 28.0247;
const DEALER_LNG = -81.6117;

function buildPopup(lead: MapLead): string {
  const offer = lead.estimateLow || lead.estimateHigh;
  const tier  = lead.valuationTier === "CLASSIC" ? " 🏆" : lead.isHot ? " 🔥" : "";
  return `
    <div style="font-family:system-ui,sans-serif;min-width:190px;max-width:240px;padding:2px 0">
      <div style="font-weight:700;font-size:13px;margin-bottom:3px;line-height:1.3">${lead.year ?? ""} ${lead.make ?? ""} ${lead.model ?? ""}${tier}</div>
      ${lead.location ? `<div style="font-size:11px;color:#888;margin-bottom:4px">📍 ${lead.location}</div>` : ""}
      <div style="display:flex;gap:12px;font-size:11px;margin-bottom:4px">
        ${lead.mileage ? `<span>🔢 ${lead.mileage.toLocaleString()} mi</span>` : ""}
        ${lead.price ? `<span>💬 Ask: <b>${formatCurrency(lead.price)}</b></span>` : ""}
      </div>
      ${offer ? `<div style="font-size:12px;font-weight:700;color:#f97316;margin-bottom:6px">🎯 Offer: ${formatCurrency(offer)}</div>` : ""}
      <a href="/lead/${lead.id}" style="display:inline-block;background:#f97316;color:white;text-decoration:none;padding:4px 12px;border-radius:5px;font-size:11px;font-weight:700">Open Lead →</a>
    </div>
  `;
}

function MapCanvas({
  leads,
  scrapes,
  filter,
  showSearchAreas,
  onMappedCount,
}: {
  leads: MapLead[];
  scrapes: Scrape[];
  filter: FilterType;
  showSearchAreas: boolean;
  onMappedCount: (mapped: number, total: number) => void;
}) {
  const mapRef         = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (filter === "HOT")        return l.isHot;
      if (filter === "Classic")    return l.valuationTier === "CLASSIC";
      if (filter === "Street")     return ["Street Lead", "BoughtInventory", "CashOfferSent", "HotCashLead"].includes(l.pipelineStatus ?? "");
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

      // ── Dealer home base ────────────────────────────────────────────────
      const homeIcon = L.divIcon({
        html: `<div style="background:#3b82f6;width:18px;height:18px;border-radius:50%;border:3px solid white;box-shadow:0 0 12px rgba(59,130,246,0.9)"></div>`,
        className: "",
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([DEALER_LAT, DEALER_LNG], { icon: homeIcon })
        .addTo(map)
        .bindPopup(`
          <div style="font-family:system-ui,sans-serif">
            <div style="font-weight:700;font-size:13px">🏠 FLCarbuys HQ</div>
            <div style="font-size:11px;color:#888">Dundee, FL 33838 · Home Base</div>
          </div>
        `);

      // ── Search area circles ─────────────────────────────────────────────
      if (showSearchAreas) {
        for (const s of scrapes.slice(0, 10)) {
          const coords = geocodeScrapeArea(s.targetArea);
          if (!coords) continue;
          L.circle(coords, {
            radius: (s.searchRadius || 50) * 1609,
            color: "#f97316",
            fillColor: "#f97316",
            fillOpacity: 0.06,
            weight: 1.5,
            dashArray: "5 7",
          })
            .addTo(map)
            .bindPopup(`
              <div style="font-family:system-ui,sans-serif">
                <div style="font-weight:700">📡 ${s.targetArea}</div>
                <div style="font-size:11px;color:#888">Radius: ${s.searchRadius} mi</div>
                <div style="font-size:11px">${s.hotLeadsFound} hot / ${s.totalListings} total leads found</div>
              </div>
            `);
        }
      }

      // ── Lead pins ───────────────────────────────────────────────────────
      let mapped = 0;

      for (const lead of filteredLeads) {
        const coords = geocodeLocation(lead.location);
        if (!coords) continue;
        mapped++;

        // Jitter so overlapping city pins spread out
        const jitter: [number, number] = [
          coords[0] + (Math.random() - 0.5) * 0.08,
          coords[1] + (Math.random() - 0.5) * 0.08,
        ];

        const isClassic = lead.valuationTier === "CLASSIC";
        const isHot     = lead.isHot;
        const hasOffer  = !!(lead.estimateLow || lead.estimateHigh);

        // MMR-based heat map coloring
        let color = "#9ca3af";
        let size  = 10;
        let glow  = "none";

        if (isClassic) {
          color = "#f59e0b"; size = 14; glow = "0 0 10px rgba(245,158,11,0.9)";
        } else if (lead.price && lead.year && lead.make && lead.model && lead.mileage) {
          const mmrResult = calcMmr(
            lead.make,
            lead.model,
            lead.year,
            lead.mileage,
            lead.price,
            null,
            lead.title,
            lead.aiReasoning,
            lead.dealerName,
          );
          if (mmrResult && (mmrResult.verdict === "snipe" || mmrResult.gap > 2000)) {
            color = "#10b981"; size = 14; glow = "0 0 12px rgba(16,185,129,0.9)";
          } else if (mmrResult && (mmrResult.verdict === "good" || mmrResult.gap > 500)) {
            color = "#3b82f6"; size = 12; glow = "0 0 8px rgba(59,130,246,0.7)";
          } else if (mmrResult && (mmrResult.verdict === "fair" || mmrResult.gap > -500)) {
            color = "#f97316"; size = 11; glow = "0 0 6px rgba(249,115,22,0.5)";
          } else if (isHot) {
            color = "#ef4444"; size = 13; glow = "0 0 10px rgba(239,68,68,0.9)";
          } else {
            color = "#6b7280"; size = 10; glow = "none";
          }
        } else if (isHot) {
          color = "#ef4444"; size = 13; glow = "0 0 10px rgba(239,68,68,0.9)";
        } else if (hasOffer) {
          color = "#f97316"; size = 12; glow = "0 0 6px rgba(249,115,22,0.6)";
        }

        const icon = L.divIcon({
          html: `<div style="background:${color};width:${size}px;height:${size}px;border-radius:50%;border:2px solid rgba(255,255,255,0.85);box-shadow:${glow};cursor:pointer"></div>`,
          className: "",
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        L.marker(jitter, { icon }).addTo(map).bindPopup(buildPopup(lead));
      }

      // Report mapped count up to parent
      onMappedCount(mapped, filteredLeads.length);

      mapInstanceRef.current = map;
      setTimeout(() => map.invalidateSize(), 200);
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

  return (
    <div
      ref={mapRef}
      style={{ width: "100%", height: "100%", minHeight: "400px" }}
      data-testid="lead-map"
    />
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function LeadMap() {
  const [filter, setFilter]           = useState<FilterType>("All");
  const [showSearchAreas, setShowSearchAreas] = useState(true);
  const [mappedCount, setMappedCount]  = useState<{ mapped: number; total: number } | null>(null);

  const { data: dashData, isLoading, refetch } = useQuery<{
    streetLeads: MapLead[];
    auctionLeads: MapLead[];
    valuationLeads: MapLead[];
  }>({ queryKey: ["/api/dashboard/data"] });

  const { data: scrapesData } = useQuery<Scrape[]>({ queryKey: ["/api/scrapes"] });

  const allLeads = useMemo(() => {
    if (!dashData) return [];
    return [
      ...(dashData.streetLeads ?? []),
      ...(dashData.auctionLeads ?? []),
      ...(dashData.valuationLeads ?? []),
    ];
  }, [dashData]);

  const scrapes: Scrape[] = scrapesData ?? [];

  // Stats
  const hot      = allLeads.filter(l => l.isHot).length;
  const classics = allLeads.filter(l => l.valuationTier === "CLASSIC").length;
  const withOffer = allLeads.filter(l => !!(l.estimateLow || l.estimateHigh)).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 56px)" }} className="bg-background">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-2.5 border-b border-border flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-orange-400" />
            <h1 className="text-base font-bold tracking-tight">Lead Map</h1>
          </div>

          {/* Live counts */}
          {!isLoading && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
              <span className="flex items-center gap-1"><Car className="w-3 h-3" /> <b className="text-foreground">{allLeads.length}</b> leads</span>
              <span className="flex items-center gap-1 text-red-400"><Zap className="w-3 h-3" /> <b>{hot}</b> hot</span>
              <span className="flex items-center gap-1 text-amber-400"><Star className="w-3 h-3" /> <b>{classics}</b> classic</span>
              <span className="flex items-center gap-1 text-orange-400"><CircleDot className="w-3 h-3" /> <b>{withOffer}</b> appraised</span>
              {mappedCount && (
                <span className="flex items-center gap-1 text-cyan-400">
                  <MapPin className="w-3 h-3" />
                  <b>{mappedCount.mapped}</b> of {mappedCount.total} pinned
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className={`h-7 px-2.5 text-xs ${showSearchAreas ? "border-orange-500/40 text-orange-400 bg-orange-500/10" : "border-border text-muted-foreground"}`}
            onClick={() => setShowSearchAreas(s => !s)}
            data-testid="button-toggle-search-areas"
          >
            📡 Search Zones
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => refetch()} data-testid="button-refresh-map">
            <RefreshCw className="w-3 h-3 mr-1" /> Refresh
          </Button>
        </div>
      </div>

      {/* ── Filter row ─────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-2 border-b border-border/50 flex items-center gap-2 flex-wrap bg-card/30">
        <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span className="text-xs text-muted-foreground mr-1">Show:</span>
        {FILTER_TYPES.map((f) => {
          const colors: Record<FilterType, string> = {
            "All":        filter === f ? "bg-orange-500/15 border-orange-500/50 text-orange-400" : "border-border text-muted-foreground hover:border-muted-foreground/50",
            "HOT":        filter === f ? "bg-red-500/15 border-red-500/50 text-red-400"          : "border-border text-muted-foreground hover:border-red-500/40",
            "Classic":    filter === f ? "bg-amber-500/15 border-amber-500/50 text-amber-400"    : "border-border text-muted-foreground hover:border-amber-500/40",
            "Street":     filter === f ? "bg-green-500/15 border-green-500/50 text-green-400"    : "border-border text-muted-foreground hover:border-green-500/40",
            "With Offer": filter === f ? "bg-blue-500/15 border-blue-500/50 text-blue-400"       : "border-border text-muted-foreground hover:border-blue-500/40",
          };
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`text-xs px-3 py-1 rounded-full border font-medium transition-colors ${colors[f]}`}
              data-testid={`button-map-filter-${f.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {f === "HOT" ? "🔥 HOT" : f === "Classic" ? "🏆 Classic" : f === "With Offer" ? "🎯 Appraised" : f}
            </button>
          );
        })}

        {/* MMR Heat Map Legend */}
        <div className="ml-auto hidden sm:flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="font-medium text-muted-foreground/70 mr-1">MMR Heat:</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-emerald-500 inline-block border border-white/30"></span> Snipe It</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block border border-white/30"></span> Good Deal</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-orange-500 inline-block border border-white/30"></span> Fair</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block border border-white/30"></span> HOT</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-500 inline-block border border-white/30"></span> Classic</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-gray-500 inline-block border border-white/30"></span> No Data</span>
          <span className="flex items-center gap-1"><span className="w-8 border-t-2 border-dashed border-orange-500/60 inline-block"></span> Search Zone</span>
        </div>
      </div>

      {/* ── Map ────────────────────────────────────────────────────────────── */}
      <div className="flex-1 relative" style={{ minHeight: 0 }}>
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-orange-400 animate-spin mx-auto" />
              <p className="text-sm text-muted-foreground">Loading leads…</p>
            </div>
          </div>
        ) : (
          <MapCanvas
            leads={allLeads}
            scrapes={scrapes}
            filter={filter}
            showSearchAreas={showSearchAreas}
            onMappedCount={(m, t) => setMappedCount({ mapped: m, total: t })}
          />
        )}

        {/* Help tip overlay */}
        {!isLoading && allLeads.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-card border border-border rounded-xl p-6 text-center max-w-sm shadow-xl">
              <MapPin className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <p className="font-semibold mb-1">No leads yet</p>
              <p className="text-sm text-muted-foreground mb-3">Run a scrape in Lead Hunter and leads will appear here as pins.</p>
              <Link href="/"><Button size="sm" className="pointer-events-auto bg-orange-500/20 border border-orange-500/40 text-orange-400 hover:bg-orange-500/30">Go to Lead Hunter →</Button></Link>
            </div>
          </div>
        )}
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-4 py-1.5 border-t border-border/40 flex items-center justify-between text-[10px] text-muted-foreground/50">
        <span className="flex items-center gap-1"><Info className="w-3 h-3" /> Pins show city-level location. Click any pin to open the lead.</span>
        <span className="hidden sm:block">📍 HQ: Dundee, FL 33838</span>
      </div>
    </div>
  );
}

/**
 * LogisticsManager — Pickup Cost Calculator
 *
 * Calculates driving distance from HQ to a lead's zip code using the
 * free Zippopotam.us geocoding API (no key required), then applies the
 * towing formula:
 *
 *   Tow Cost = $85 (hook-up) + (Distance_miles × $4.00)
 *              + $100 (Winch Fee) if the vehicle is a Non-Runner
 */

export const DEFAULT_HQ_ZIP = "33838";        // Dundee, FL
export const HOOKUP_FEE = 85;                 // flat hook-up charge ($)
export const COST_PER_MILE = 4.00;            // per-mile tow rate ($/mi)
export const WINCH_FEE = 100;                 // added for non-runners ($)

interface ZipInfo {
  lat: number;
  lon: number;
  city: string;
  state: string;
}

/** Fetch lat/lon for a US zip code via the free Zippopotam.us API. */
async function getZipCoords(zip: string): Promise<ZipInfo | null> {
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${zip.trim()}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json() as {
      places: Array<{ latitude: string; longitude: string; "place name": string; "state abbreviation": string }>;
    };
    if (!data.places?.length) return null;
    const place = data.places[0];
    return {
      lat: parseFloat(place.latitude),
      lon: parseFloat(place.longitude),
      city: place["place name"],
      state: place["state abbreviation"],
    };
  } catch {
    return null;
  }
}

/**
 * Haversine great-circle distance between two lat/lon pairs.
 * Returns distance in miles.
 */
function haversineDistance(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 3958.8; // Earth radius in miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface LogisticsResult {
  fromZip: string;
  fromCity: string;
  toZip: string;
  toCity: string;
  distanceMiles: number;
  hookupFee: number;
  mileageCost: number;
  winchFee: number;
  towCost: number;
  isNonRunner: boolean;
}

/**
 * Calculate full pickup logistics from HQ to the lead's zip.
 *
 * @param leadZip   5-digit zip code of the vehicle's location
 * @param isNonRunner  Whether to add the $100 winch fee
 * @param hqZip     Override the HQ zip (from settings)
 */
export async function calculateLogistics(
  leadZip: string,
  isNonRunner: boolean = false,
  hqZip: string = DEFAULT_HQ_ZIP
): Promise<LogisticsResult | null> {
  const [hqCoords, leadCoords] = await Promise.all([
    getZipCoords(hqZip),
    getZipCoords(leadZip),
  ]);

  if (!hqCoords || !leadCoords) return null;

  const distanceMiles = Math.round(
    haversineDistance(hqCoords.lat, hqCoords.lon, leadCoords.lat, leadCoords.lon)
  );

  const mileageCost = Math.round(distanceMiles * COST_PER_MILE);
  const winchFee = isNonRunner ? WINCH_FEE : 0;
  const towCost = HOOKUP_FEE + mileageCost + winchFee;

  return {
    fromZip: hqZip,
    fromCity: `${hqCoords.city}, ${hqCoords.state}`,
    toZip: leadZip,
    toCity: `${leadCoords.city}, ${leadCoords.state}`,
    distanceMiles,
    hookupFee: HOOKUP_FEE,
    mileageCost,
    winchFee,
    towCost,
    isNonRunner,
  };
}

/**
 * Try to extract a 5-digit US zip code from a freeform location string.
 * e.g. "Tampa, FL 33601" → "33601"
 */
export function extractZipFromLocation(location: string | null | undefined): string | null {
  if (!location) return null;
  const match = location.match(/\b(\d{5})\b/);
  return match ? match[1] : null;
}

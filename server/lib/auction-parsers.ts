export interface ParsedVehicle {
  title: string;
  year: number | null;
  make: string | null;
  model: string | null;
  mileage: number | null;
  price: number | null;
  vin: string | null;
  listingUrl: string;
  source: string;
  notes: string | null;
}

function extractVin(text: string): string | null {
  const match = text.match(/\b([A-HJ-NPR-Z0-9]{17})\b/);
  return match ? match[1] : null;
}

function extractMileage(text: string): number | null {
  const match = text.match(/([\d,]+)\s*(?:miles|mi|odometer)\b/i);
  return match ? parseInt(match[1].replace(/,/g, ""), 10) || null : null;
}

function extractPrice(text: string): number | null {
  const match = text.match(/\$\s*([\d,]+)/);
  return match ? parseInt(match[1].replace(/,/g, ""), 10) || null : null;
}

function extractYear(text: string): number | null {
  const match = text.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  return match ? parseInt(match[1], 10) : null;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function parseHiBidListing(html: string, sourceUrl: string): ParsedVehicle[] {
  const vehicles: ParsedVehicle[] = [];

  // Try JSON-LD first
  const jsonLdMatches = Array.from(html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi));
  for (const block of jsonLdMatches) {
    try {
      const data = JSON.parse(block[1]);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item["@type"] === "Product" || item.name) {
          const year = extractYear(item.name || "");
          vehicles.push({
            title: item.name || "",
            year,
            make: null,
            model: null,
            mileage: null,
            price: item.offers?.price ? parseInt(item.offers.price) : null,
            vin: extractVin(JSON.stringify(item)),
            listingUrl: item.url || sourceUrl,
            source: "hibid",
            notes: item.description || null,
          });
        }
      }
    } catch {}
  }

  if (vehicles.length > 0) return vehicles;

  // Fallback: scan for lot blocks by VIN or title patterns
  const plainText = stripHtml(html);
  const vinRawMatches = Array.from(html.matchAll(/\b([A-HJ-NPR-Z0-9]{17})\b/g));
  const vins = Array.from(new Set(vinRawMatches.map(m => m[1])));

  if (vins.length > 0) {
    for (const vin of vins.slice(0, 50)) {
      const idx = plainText.indexOf(vin);
      const context = plainText.substring(Math.max(0, idx - 400), Math.min(plainText.length, idx + 400));
      const year = extractYear(context);
      const price = extractPrice(context);
      const mileage = extractMileage(context);
      const titleMatch = context.match(/\b(19[5-9]\d|20[0-2]\d)\s+([A-Za-z\-]{2,20})\s+([A-Za-z0-9\s]{2,30}?)(?:\s{2,}|\b(?:vin|lot|bid|$))/i);
      vehicles.push({
        title: titleMatch ? titleMatch[0].trim() : (year ? `${year} Vehicle` : "Unknown Vehicle"),
        year,
        make: null,
        model: null,
        mileage,
        price,
        vin,
        listingUrl: sourceUrl,
        source: "hibid",
        notes: null,
      });
    }
    return vehicles;
  }

  // Last resort: title pattern scrape
  const titleMatches = Array.from(html.matchAll(/<(?:h[1-4]|title|strong)[^>]*>([^<]*(?:19|20)\d{2}[^<]*)<\/(?:h[1-4]|title|strong)>/gi));
  for (const m of titleMatches.slice(0, 20)) {
    const raw = stripHtml(m[1]);
    const year = extractYear(raw);
    if (year && year > 1950) {
      vehicles.push({
        title: raw.trim(),
        year,
        make: null,
        model: null,
        mileage: null,
        price: null,
        vin: null,
        listingUrl: sourceUrl,
        source: "hibid",
        notes: null,
      });
    }
  }

  return vehicles;
}

export function parseCarsAndBidsListing(html: string, sourceUrl: string): ParsedVehicle[] {
  const vehicles: ParsedVehicle[] = [];
  const text = stripHtml(html);

  const titleMatch = html.match(/<title>([^<]+)<\/title>/);
  const rawTitle = titleMatch
    ? titleMatch[1].replace(/\s*[\|–—]\s*Cars\s*&?\s*Bids.*/i, "").trim()
    : "";

  const year = extractYear(rawTitle || text);
  const price = extractPrice(text);
  const vin = extractVin(text);
  const mileage = extractMileage(text);

  // Try to parse make/model from "YEAR MAKE MODEL" title
  let make: string | null = null;
  let model: string | null = null;
  if (rawTitle && year) {
    const rest = rawTitle.replace(String(year), "").trim();
    const parts = rest.split(/\s+/);
    make = parts[0] || null;
    model = parts.slice(1).join(" ") || null;
  }

  if (rawTitle) {
    vehicles.push({
      title: rawTitle,
      year,
      make,
      model,
      mileage,
      price,
      vin,
      listingUrl: sourceUrl,
      source: "carsandbids",
      notes: null,
    });
  }

  return vehicles;
}

export function parseGenericAuctionListing(html: string, sourceUrl: string): ParsedVehicle[] {
  const vehicles: ParsedVehicle[] = [];
  const fullText = stripHtml(html);

  // Find all unique VINs and build a vehicle entry per VIN
  const vinMatches = Array.from(html.matchAll(/\b([A-HJ-NPR-Z0-9]{17})\b/g));
  const uniqueVins = Array.from(new Set(vinMatches.map(m => m[1])));

  for (const vin of uniqueVins.slice(0, 50)) {
    const idx = fullText.indexOf(vin);
    if (idx === -1) continue;
    const context = fullText.substring(Math.max(0, idx - 500), Math.min(fullText.length, idx + 500));
    const year = extractYear(context);
    const price = extractPrice(context);
    const mileage = extractMileage(context);
    const titleMatch = context.match(/\b(19[5-9]\d|20[0-2]\d)\s+([A-Za-z]{2,20})\s+([A-Za-z0-9\s]{2,25}?)\s{2}/);
    vehicles.push({
      title: titleMatch ? titleMatch[0].trim() : (year ? `${year} Vehicle (VIN: ${vin})` : vin),
      year,
      make: null,
      model: null,
      mileage,
      price,
      vin,
      listingUrl: sourceUrl,
      source: "auction_import",
      notes: null,
    });
  }

  if (vehicles.length > 0) return vehicles;

  // No VINs — try title/year patterns
  const titleMatch = html.match(/<title>([^<]+)<\/title>/);
  const rawTitle = titleMatch ? stripHtml(titleMatch[1]).trim() : "";
  const year = extractYear(rawTitle || fullText);
  const price = extractPrice(fullText);
  const mileage = extractMileage(fullText);

  if (rawTitle || year) {
    vehicles.push({
      title: rawTitle || `${year} Vehicle`,
      year,
      make: null,
      model: null,
      mileage,
      price,
      vin: null,
      listingUrl: sourceUrl,
      source: "auction_import",
      notes: null,
    });
  }

  return vehicles;
}

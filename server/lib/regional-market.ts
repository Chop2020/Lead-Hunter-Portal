import { cityToZip, extractState, extractZipFromText } from "./zip-extractor";

export interface RegionalMarketResult {
  zipCode:            string | null;
  state:              string;
  marketValue:        number | null;
  retailValue:        number | null;
  tradeInValue:       number | null;
  avgListingPrice:    number | null;
  minListingPrice:    number | null;
  compsCount:         number;
  avgDaysOnMarket:    number | null;
  marketDaysSupply:   number | null;
  dataSource:         string;
  confidence:         number;
  regionalMultiplier: number;
  fetchedAt:          string;
}

async function getVinAuditRegional(
  vin: string | null,
  make: string,
  model: string,
  year: number,
  mileage: number,
  zipCode: string,
): Promise<{ marketValue: number | null; retailValue: number | null; tradeInValue: number | null } | null> {
  const key = process.env.VINAUDIT_API_KEY;
  if (!key) return null;

  try {
    const params = new URLSearchParams({
      key,
      format: "json",
      include: "market_value",
      zip: zipCode,
      mileage: String(mileage),
    });

    if (vin && vin.length === 17) {
      params.set("id", vin);
    } else {
      params.set("year", String(year));
      params.set("make", make);
      params.set("model", model);
    }

    const res = await fetch(
      `https://api.vinaudit.com/query.php?${params}`,
      { signal: AbortSignal.timeout(8000) },
    );

    if (!res.ok) return null;
    const data = await res.json();
    if (!data.success && !data.prices) return null;

    const prices = data.prices || data.market_value || {};

    return {
      marketValue:  prices.below   || prices.wholesale || prices.average || null,
      retailValue:  prices.above   || prices.retail    || prices.high    || null,
      tradeInValue: prices.below   || prices.trade_in  || null,
    };
  } catch (err) {
    console.error("VinAudit regional error:", err);
    return null;
  }
}

function emptyResult(zipCode: string | null, state: string, dataSource = "none"): RegionalMarketResult {
  return {
    zipCode,
    state,
    marketValue:        null,
    retailValue:        null,
    tradeInValue:       null,
    avgListingPrice:    null,
    minListingPrice:    null,
    compsCount:         0,
    avgDaysOnMarket:    null,
    marketDaysSupply:   null,
    dataSource,
    confidence:         0,
    regionalMultiplier: 1.0,
    fetchedAt:          new Date().toISOString(),
  };
}

export async function getRegionalMarketData(
  make:      string,
  model:     string,
  year:      number,
  mileage:   number,
  location:  string | null,
  vin?:      string | null,
): Promise<RegionalMarketResult> {
  if (!make || !model || !year || !mileage) {
    return emptyResult(null, "FL");
  }

  const zipCode = location
    ? (extractZipFromText(location) || cityToZip(location))
    : null;
  const state = location ? extractState(location) : "FL";

  const sources: string[] = [];
  let marketValue:     number | null = null;
  let retailValue:     number | null = null;
  let tradeInValue:    number | null = null;
  let compsCount       = 0;
  let confidence       = 0;

  if (zipCode) {
    const vaData = await getVinAuditRegional(vin || null, make, model, year, mileage, zipCode);
    if (vaData?.marketValue) {
      marketValue  = vaData.marketValue;
      retailValue  = vaData.retailValue;
      tradeInValue = vaData.tradeInValue;
      sources.push("vinaudit_zip");
      confidence += 60;
    }
  }

  if (compsCount >= 20)      confidence = Math.min(100, confidence + 20);
  else if (compsCount >= 10) confidence = Math.min(100, confidence + 12);
  else if (compsCount >= 5)  confidence = Math.min(100, confidence + 6);
  else if (compsCount >= 2)  confidence = Math.min(100, confidence + 3);

  return {
    zipCode,
    state,
    marketValue,
    retailValue,
    tradeInValue,
    avgListingPrice:    null,
    minListingPrice:    null,
    compsCount,
    avgDaysOnMarket:    null,
    marketDaysSupply:   null,
    dataSource:         sources.join("+") || "none",
    confidence,
    regionalMultiplier: 1.0,
    fetchedAt:          new Date().toISOString(),
  };
}

export async function getRegionalMarketDataFast(
  make:     string,
  model:    string,
  year:     number,
  mileage:  number,
  location: string | null,
  vin?:     string | null,
): Promise<RegionalMarketResult> {
  const zipCode = location
    ? (extractZipFromText(location) || cityToZip(location))
    : null;
  const state = location ? extractState(location) : "FL";

  if (!zipCode) return emptyResult(null, state, "no_zip");

  const vaData = await getVinAuditRegional(vin || null, make, model, year, mileage, zipCode);

  return {
    zipCode,
    state,
    marketValue:        vaData?.marketValue  || null,
    retailValue:        vaData?.retailValue  || null,
    tradeInValue:       vaData?.tradeInValue || null,
    avgListingPrice:    null,
    minListingPrice:    null,
    compsCount:         0,
    avgDaysOnMarket:    null,
    marketDaysSupply:   null,
    dataSource:         vaData?.marketValue ? "vinaudit_zip" : "no_data",
    confidence:         vaData?.marketValue ? 65 : 0,
    regionalMultiplier: 1.0,
    fetchedAt:          new Date().toISOString(),
  };
}

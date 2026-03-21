const BASE_PRICES: Record<string, number> = {
  Acura: 34000, "Alfa Romeo": 42000, "Aston Martin": 145000, Audi: 42000,
  Bentley: 185000, BMW: 46000, Buick: 28000, Cadillac: 48000,
  Chevrolet: 28000, Chrysler: 22000, Dodge: 26000, Ferrari: 225000,
  FIAT: 18000, Ford: 28000, Genesis: 42000, GMC: 34000,
  Honda: 24000, HUMMER: 46000, Hyundai: 24000, INFINITI: 38000,
  Jaguar: 55000, Jeep: 32000, Kia: 26000, Lamborghini: 235000,
  "Land Rover": 65000, Lexus: 44000, Lincoln: 46000, Lucid: 82000,
  Maserati: 82000, Mazda: 26000, McLaren: 195000, "Mercedes-Benz": 58000,
  MINI: 28000, Mitsubishi: 20000, Nissan: 22000, Polestar: 52000,
  Porsche: 74000, Ram: 36000, Rivian: 72000, "Rolls-Royce": 285000,
  Subaru: 26000, Tesla: 50000, Toyota: 28000, Volkswagen: 26000, Volvo: 42000,
};

const MODEL_BOOSTS: Record<string, number> = {
  Tacoma: 1.18, "4Runner": 1.16, Tundra: 1.10, "Land Cruiser": 1.35,
  "GR Supra": 1.12, GR86: 1.08, "GR Corolla": 1.09,
  "F-150": 1.12, "F-150 Lightning": 1.05, Bronco: 1.14,
  Maverick: 1.08, Ranger: 1.06, "Shelby GT500": 1.18, "Shelby GT350": 1.15,
  Wrangler: 1.22, "Wrangler 4xe": 1.15, "Grand Cherokee": 1.08,
  Gladiator: 1.12, "Grand Wagoneer": 1.10,
  "Silverado 1500": 1.09, "Silverado 2500HD": 1.12, Colorado: 1.06,
  Corvette: 1.15, Camaro: 1.05,
  "Sierra 1500": 1.08, "Sierra 2500HD": 1.11, Canyon: 1.05,
  Yukon: 1.08, Escalade: 1.12, "Escalade IQ": 1.05,
  Telluride: 1.16, EV6: 1.05, Stinger: 1.04,
  "IONIQ 5": 1.04, "IONIQ 5 N": 1.08, Palisade: 1.12, "Santa Cruz": 1.08,
  "Model Y": 1.06, "Model Y Performance": 1.08,
  "Model S Plaid": 1.08, Cybertruck: 1.10, "Model 3": 1.02,
  R1T: 1.08, R1S: 1.10,
  "CR-V": 1.06, Pilot: 1.05, Ridgeline: 1.04, Odyssey: 1.02,
  "Civic Type R": 1.12,
  RAV4: 1.08, "RAV4 Hybrid": 1.12, "RAV4 Prime": 1.14,
  Highlander: 1.05, Sienna: 1.06,
  Outback: 1.08, Forester: 1.06, Crosstrek: 1.06,
  WRX: 1.07, "WRX STI": 1.10, BRZ: 1.06,
  "MX-5 Miata": 1.06, "MX-5 Miata RF": 1.08,
  "CX-5": 1.07, "CX-50": 1.08, "CX-90": 1.06,
  "911": 1.30, "911 Turbo": 1.40, "911 GT3": 1.45,
  Taycan: 1.08, Cayenne: 1.10, Macan: 1.08,
  "G-Class": 1.35, GLE: 1.05, "GLS-Class": 1.08,
  "Range Rover": 1.20, "Range Rover Sport": 1.15, Defender: 1.18,
  X5: 1.08, X7: 1.10, M3: 1.15, M5: 1.18, M4: 1.15,
  Q5: 1.04, Q7: 1.05, Q8: 1.06, "RS 3": 1.10, "RS 5": 1.12, "RS Q8": 1.15,
  "GX 460": 1.08, "GX 550": 1.10, "LX 570": 1.12, "LX 600": 1.14,
  "RX 350h": 1.08, "IS 500": 1.10,
  Navigator: 1.12, "Navigator L": 1.10, Aviator: 1.06,
  Cullinan: 1.15, Phantom: 1.10, Ghost: 1.12,
  "GT-R": 1.25, "370Z": 1.04,
  "CT5-V Blackwing": 1.12, "CT4-V Blackwing": 1.10, "CTS-V": 1.08,
  "Lancer Evolution": 1.12,
};

const TRIM_BOOSTS: Record<string, number> = {
  "TRD Pro":          1.14,
  "Raptor":           1.24,
  "Raptor R":         1.35,
  "Shelby GT500":     1.35,
  "Shelby GT350":     1.28,
  "Hellcat":          1.22,
  "Redeye":           1.28,
  "Scat Pack":        1.10,
  "392":              1.12,
  "Rubicon":          1.18,
  "Xtreme":           1.08,
  "ZR2":              1.15,
  "Colorado ZR2":     1.15,
  "Trail Boss":       1.06,
  "AT4X":             1.14,
  "Denali Ultimate":  1.12,
  "Denali":           1.08,
  "High Country":     1.10,
  "King Ranch":       1.08,
  "Platinum":         1.10,
  "Limited":          1.06,
  "Lariat":           1.05,
  "Laramie Longhorn": 1.10,
  "Laramie":          1.06,
  "Big Horn":         1.02,
  "Lone Star":        1.02,
  "TRD Off Road":     1.06,
  "TRD Sport":        1.04,
  "TRD SR5":          1.02,
  "F Sport":          1.06,
  "AMG":              1.18,
  "AMG Line":         1.06,
  "M Sport":          1.08,
  "M Competition":    1.15,
  "S Line":           1.06,
  "S Line Plus":      1.08,
  "Black Line":       1.04,
  "R Line":           1.04,
  "GTI":              1.08,
  "Golf R":           1.15,
  "ST":               1.08,
  "ST-Line":          1.04,
  "N Line":           1.06,
  "N":                1.14,
  "Type R":           1.20,
  "Integra Type S":   1.18,
  "WRX STI":          1.14,
  "WRX":              1.06,
  "BRZ tS":           1.06,
  "Stinger GT":       1.06,
  "Stinger GT2":      1.10,
  "Sahara":           1.08,
  "Sahara 4xe":       1.10,
  "4xe":              1.08,
  "Overland":         1.06,
  "Summit":           1.08,
  "Summit Reserve":   1.10,
  "Trailhawk":        1.06,
  "Meridian":         1.04,
  "Touring":          1.06,
  "Touring L":        1.08,
  "EX-L":             1.05,
  "EX":               1.03,
  "Sport Touring":    1.05,
  "Elite":            1.08,
  "Prestige":         1.08,
  "Premium":          1.04,
  "Signature":        1.08,
  "Black Label":      1.10,
  "Reserve":          1.06,
  "Advance":          1.06,
  "Technology":       1.04,
  "Pinnacle":         1.10,
  "Calligraphy":      1.08,
  "Palisade Calligraphy": 1.08,
  "Genesis":          1.04,
  "XSE":              1.04,
  "XLE":              1.03,
  "XLE Premium":      1.05,
  "TRD":              1.04,
  "Performance":      1.10,
  "Long Range":       1.06,
  "Plaid":            1.15,
  "AWD":              1.04,
  "Dual Motor":       1.06,
  "GT":               1.08,
  "GT Performance":   1.12,
  "e-tron S":         1.08,
  "e-tron GT":        1.06,
  "Base":             0.96,
  "SR":               0.97,
  "L":                0.96,
  "LS":               0.97,
  "LT":               0.98,
  "S":                0.98,
  "SE":               0.99,
  "XL":               0.97,
  "STX":              0.98,
  "Regular Cab":      0.96,
  "Work Truck":       0.95,
  "WT":               0.95,
  "Fleet":            0.92,
};

function getTrimBoost(trim: string | null | undefined): number {
  if (!trim) return 1.0;

  const t = trim.trim();

  if (TRIM_BOOSTS[t]) return TRIM_BOOSTS[t];

  const lower = t.toLowerCase();
  const exactKey = Object.keys(TRIM_BOOSTS).find(k => k.toLowerCase() === lower);
  if (exactKey) return TRIM_BOOSTS[exactKey];

  let bestBoost = 1.0;
  let bestMatchLength = 0;

  for (const [key, boost] of Object.entries(TRIM_BOOSTS)) {
    if (lower.includes(key.toLowerCase()) && key.length > bestMatchLength) {
      bestBoost = boost;
      bestMatchLength = key.length;
    }
  }

  return bestBoost;
}

function getDrivetrainBoost(
  title: string | null | undefined,
  trim: string | null | undefined,
  vType: string,
): number {
  const text = `${title || ""} ${trim || ""}`.toLowerCase();

  if (vType === "ev" || vType === "conv") return 1.0;

  const is4WD =
    text.includes("4wd") ||
    text.includes("4x4") ||
    text.includes("four wheel drive") ||
    text.includes("4-wheel drive");

  const isAWD =
    text.includes("awd") ||
    text.includes("all wheel drive") ||
    text.includes("all-wheel drive");

  const is2WD =
    text.includes("2wd") ||
    text.includes("2x4") ||
    text.includes("two wheel drive") ||
    text.includes("rear wheel drive") ||
    text.includes("rwd") ||
    text.includes("fwd") ||
    text.includes("front wheel drive");

  if (vType === "truck") {
    if (is4WD)  return 1.06;
    if (is2WD)  return 0.94;
    return 1.0;
  }

  if (vType === "suv") {
    if (is4WD || isAWD) return 1.04;
    if (is2WD)          return 0.97;
    return 1.0;
  }

  if (vType === "sedan") {
    if (isAWD) return 1.03;
    return 1.0;
  }

  return 1.0;
}

function getEngineBoost(
  title: string | null | undefined,
  trim: string | null | undefined,
  description: string | null | undefined,
  vType: string,
): number {
  const text = `${title || ""} ${trim || ""} ${description || ""}`.toLowerCase();

  if (vType === "ev") return 1.0;

  const isDiesel =
    text.includes("diesel") ||
    text.includes("duramax") ||
    text.includes("powerstroke") ||
    text.includes("cummins") ||
    text.includes("6.7") ||
    text.includes("6.6");

  if (isDiesel && (vType === "truck" || vType === "suv")) return 1.10;

  const isV8 =
    text.includes("v8") ||
    text.includes("5.0") ||
    text.includes("5.7") ||
    text.includes("6.2") ||
    text.includes("6.4") ||
    text.includes("392") ||
    text.includes("hemi");

  if (isV8 && vType === "truck")  return 1.05;
  if (isV8 && vType === "conv")   return 1.06;
  if (isV8 && vType === "suv")    return 1.03;

  const isSupercharged =
    text.includes("supercharged") ||
    text.includes("supercharger") ||
    text.includes("hellcat") ||
    text.includes("shelby") ||
    text.includes("gt500") ||
    text.includes("gt350");

  if (isSupercharged) return 1.08;

  const isHybrid =
    text.includes("hybrid") ||
    text.includes("powerboost") ||
    text.includes("isimhybrid");

  if (isHybrid && vType === "truck") return 1.04;
  if (isHybrid && vType === "suv")   return 1.03;
  if (isHybrid && vType === "sedan") return 1.02;

  const is4cyl =
    (text.includes("4 cylinder") ||
     text.includes("4-cylinder") ||
     text.includes("2.3") ||
     text.includes("2.5l") ||
     text.includes("i4")) &&
    vType === "truck";

  if (is4cyl) return 0.97;

  return 1.0;
}

const SEASONAL: Record<string, Record<string, number>> = {
  Jan: { conv: 0.88, truck: 0.97, suv: 1.02, sedan: 0.99, ev: 0.98 },
  Feb: { conv: 0.90, truck: 0.97, suv: 1.01, sedan: 0.99, ev: 0.98 },
  Mar: { conv: 0.96, truck: 0.99, suv: 1.01, sedan: 1.01, ev: 1.00 },
  Apr: { conv: 1.04, truck: 1.01, suv: 1.02, sedan: 1.02, ev: 1.01 },
  May: { conv: 1.07, truck: 1.02, suv: 1.01, sedan: 1.01, ev: 1.01 },
  Jun: { conv: 1.06, truck: 1.02, suv: 0.99, sedan: 1.00, ev: 1.01 },
  Jul: { conv: 1.03, truck: 1.00, suv: 0.98, sedan: 0.99, ev: 1.00 },
  Aug: { conv: 1.01, truck: 1.01, suv: 1.00, sedan: 1.00, ev: 1.01 },
  Sep: { conv: 0.98, truck: 1.02, suv: 1.01, sedan: 1.01, ev: 1.00 },
  Oct: { conv: 0.94, truck: 1.03, suv: 1.02, sedan: 1.00, ev: 0.99 },
  Nov: { conv: 0.91, truck: 1.01, suv: 1.01, sedan: 0.99, ev: 0.98 },
  Dec: { conv: 0.89, truck: 0.99, suv: 1.00, sedan: 0.98, ev: 0.97 },
};

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function getVehicleType(make: string, model: string): string {
  const m = model || "";
  const EV_MAKES = new Set(["Tesla","Lucid","Rivian","Polestar"]);
  const EV_KW = ["Lightning","Mach-E","e-tron","Taycan","LEAF","ARIYA","Bolt EV","Bolt EUV","IONIQ 5","IONIQ 6","EV6","EV9","ID.4","i4","i5","i7","iX","EQS","EQE","EQB","LYRIQ","Solterra","Prologue","Kona Electric","Niro EV","Soul EV","C40 Recharge","XC40 Recharge","XC90 Recharge","S60 Recharge","Ioniq Electric","Clarity","i-MiEV","Spark EV","Volt","Equinox EV","Blazer EV","Sierra EV","Silverado EV","HUMMER EV","MX-30","Mirai","GV60","RZ 450e","Cybertruck","R1S","R1T"];
  const TRUCK_KW = ["F-150","F-250","F-350","F-450","Silverado","Tacoma","Tundra","Ranger","Frontier","Ridgeline","Colorado","Sierra","Canyon","1500","2500","3500","Maverick","Gladiator","Dakota","Titan","Cybertruck","R1T","ProMaster"];
  const SPORT_MAKES = new Set(["Ferrari","Lamborghini","McLaren","Aston Martin","Lotus"]);
  const SPORT_KW = ["911","718","Boxster","Cayman","MX-5 Miata","BRZ","GR86","FR-S","Mustang","Challenger","Corvette","Camaro","Viper","R8","TT","M2","M3","M4","M8","AMG GT","SLS","NSX","S2000","RX-7","GR Supra","Civic Type R","Lancer Evolution","WRX STI","Golf R","Stinger","LC 500","IS F","RC F","CT4-V Blackwing","CT5-V Blackwing","GranTurismo","Firebird","GTO","Solstice"];
  const SUV_KW = ["RAV4","CR-V","Highlander","4Runner","Pilot","Passport","MDX","RDX","CX-5","CX-50","CX-9","CX-90","Forester","Outback","Ascent","Crosstrek","X5","X3","X1","X7","X4","X6","Q5","Q7","Q8","Q3","GLE","GLC","GLS","G-Class","GLB","GLA","Cayenne","Macan","RX","NX","GX","LX","TX","UX","XT5","XT4","XT6","Escalade","SRX","QX60","QX50","QX70","QX80","Murano","Rogue","Pathfinder","Armada","Wrangler","Cherokee","Grand Cherokee","Compass","Renegade","Wagoneer","Equinox","Traverse","Blazer","Tahoe","Suburban","Yukon","Expedition","Explorer","Edge","Escape","Bronco Sport","Navigator","Aviator","Nautilus","Corsair","MKX","MKT","Terrain","Acadia","Envoy","Trailblazer","Trax","Encore","Envision","Enclave","Tucson","Santa Fe","Santa Fe Sport","Palisade","Venue","Kona","Seltos","Telluride","Sorento","Sportage","Soul","Carnival","Niro","Stonic","EV9","Ioniq 5","Ioniq 6","Ioniq 7","Veloster","Nexo","Veracruz","Outlander","Outlander Sport","Eclipse Cross","Galant","Montero","ASX","Pajero","JUKE","KICKS","Rogue Sport","Xterra","Quest","Terra","Sentra","Altima","Maxima","NV","NV200","Frontier","Titan","GT-R","Z","350Z","370Z","Skyline","Patrol","Safari","Endeavor"];

  if (EV_MAKES.has(make)) return "ev";
  if (EV_KW.some(k => m.includes(k))) return "ev";
  if (TRUCK_KW.some(k => m.includes(k))) return "truck";
  if (SPORT_MAKES.has(make)) return "conv";
  if (SPORT_KW.some(k => m.includes(k))) return "conv";
  if (SUV_KW.some(k => m.includes(k))) return "suv";
  if (make === "Land Rover" || make === "Jeep") return "suv";
  return "sedan";
}

export interface MmrResult {
  mmr: number;
  low: number;
  high: number;
  retail: number;
  gap: number;
  gapPct: number;
  verdict: "snipe" | "good" | "fair" | "risk" | "unknown";
  verdictLabel: string;
  verdictColor: string;
  conditionGrade: number;
  regionalMultiplier: number;
  daysOnMarketPenalty: number;
  trimBoost: number;
  driveBoost: number;
  engineBoost: number;
  regionalSource: string;
  regionalZip: string | null;
  regionalConfidence: number;
  regionalMarketValue: number | null;
  usedLiveRegional: boolean;
  recallImpact: number;
  recallImpactPct: number;
  recallOpenCount: number;
  recallCritical: boolean;
}

// TIER 1B — Condition grade extraction from listing text
export function extractConditionGrade(title: string, description: string): number {
  const text = `${title} ${description}`.toLowerCase();

  const roughSignals = [
    "salvage","flood","fire damage","frame damage","structural damage",
    "parts only","not running","does not run","engine blown","transmission gone",
    "needs engine","needs transmission","major damage","totaled","rebuilt title",
    "lemon","as-is","as is project","project car","mechanic special",
  ];

  const belowAvgSignals = [
    "needs work","needs tlc","needs repair","needs brakes","needs tires",
    "high mileage","rough shape","body damage","dented","rusted","rust",
    "needs paint","peeling","cracked","needs ac","ac not working",
    "check engine","check engine light","cel on","oil leak","leaks",
    "salvage title","rebuilt","branded title",
  ];

  const cleanSignals = [
    "one owner","1 owner","garage kept","low miles","low mileage",
    "no accidents","accident free","clean carfax","clean title",
    "well maintained","fully serviced","dealer maintained","all records",
    "like new","excellent condition","pristine","immaculate","showroom",
    "non smoker","non-smoker","no smoke","pet free","no pets",
  ];

  const extraCleanSignals = [
    "new tires","new brakes","new battery","just serviced","recently serviced",
    "fully loaded","loaded","all options","every option","original miles",
    "low owner","adult driven","highway miles","highway driven",
    "mint condition","museum quality","collector","show car",
  ];

  const roughCount = roughSignals.filter(s => text.includes(s)).length;
  const belowCount = belowAvgSignals.filter(s => text.includes(s)).length;
  const cleanCount = cleanSignals.filter(s => text.includes(s)).length;
  const extraCount = extraCleanSignals.filter(s => text.includes(s)).length;

  if (roughCount >= 1) return 1.5;

  const score = (extraCount * 2) + (cleanCount * 1) - (belowCount * 1.5);

  if (score >= 4)  return 4.8;
  if (score >= 2)  return 4.0;
  if (score >= 0)  return 3.0;
  if (score >= -2) return 2.2;
  return 1.5;
}

// TIER 1C — Regional market index
export function getRegionalMultiplier(location: string, vType: string): number {
  if (!location) return 1.0;
  const loc = location.toLowerCase();

  const isSoutheast = ["fl","florida","ga","georgia","sc","south carolina","nc","north carolina","al","alabama","ms","mississippi","tn","tennessee"].some(s => loc.includes(s));
  const isSouthwest = ["tx","texas","az","arizona","nm","new mexico","ok","oklahoma","las vegas","nevada","nv"].some(s => loc.includes(s));
  const isWest      = ["ca","california","los angeles","san francisco","seattle","wa","washington","or","oregon","portland"].some(s => loc.includes(s));
  const isPacificNW = ["seattle","portland","wa","washington","or","oregon"].some(s => loc.includes(s));
  const isMidwest   = ["il","illinois","oh","ohio","mi","michigan","in","indiana","wi","wisconsin","mn","minnesota","mo","missouri","ia","iowa","ks","kansas","ne","nebraska"].some(s => loc.includes(s));
  const isNortheast = ["ny","new york","nj","new jersey","ct","connecticut","ma","massachusetts","pa","pennsylvania","boston","philadelphia","nyc"].some(s => loc.includes(s));

  if (vType === "truck") {
    if (isSouthwest) return 1.07;
    if (isSoutheast) return 1.05;
    if (isMidwest)   return 1.04;
    if (isWest)      return 0.97;
    if (isNortheast) return 0.95;
    return 1.0;
  }

  if (vType === "ev") {
    if (isPacificNW) return 1.08;
    if (isWest)      return 1.06;
    if (isNortheast) return 1.04;
    if (isSouthwest) return 0.96;
    if (isSoutheast) return 0.94;
    return 1.0;
  }

  if (vType === "conv") {
    if (isSoutheast) return 1.06;
    if (isSouthwest) return 1.05;
    if (isWest)      return 1.04;
    if (isNortheast) return 0.96;
    if (isMidwest)   return 0.97;
    return 1.0;
  }

  if (vType === "suv") {
    if (isSoutheast) return 1.03;
    if (isSouthwest) return 1.03;
    if (isMidwest)   return 1.02;
    if (isWest)      return 0.98;
    if (isNortheast) return 0.97;
    return 1.0;
  }

  // sedan / default
  if (isWest)      return 1.02;
  if (isNortheast) return 0.97;
  if (isSoutheast) return 1.01;
  return 1.0;
}

export function calcMmr(
  make: string,
  model: string,
  year: number,
  mileage: number,
  askingPrice?: number | null,
  conditionGrade?: number | null,
  listingTitle?: string | null,
  listingDescription?: string | null,
  location?: string | null,
  daysOnMarket?: number | null,
  trim?: string | null,
  liveRegionalValue?: number | null,
  liveRegionalRetail?: number | null,
  liveRegionalSource?: string | null,
  liveRegionalZip?: string | null,
  liveRegionalConfidence?: number | null,
  recallOpenCount?: number | null,
  recallCriticalCount?: number | null,
  recallMmrImpact?: number | null,
): MmrResult | null {
  if (!make || !model || !year || !mileage) return null;

  const currentYear = new Date().getFullYear();
  const age = currentYear - year;
  const vType = getVehicleType(make, model);

  let base = BASE_PRICES[make] || 24000;
  base *= MODEL_BOOSTS[model] || 1.0;

  // Apply trim boost on top of model boost
  // Trim boost is multiplicative — a Tacoma TRD Pro gets
  // base × 1.18 (Tacoma) × 1.14 (TRD Pro) = × 1.345
  const trimBoost = getTrimBoost(trim);
  base *= trimBoost;

  // Drivetrain premium — 4WD trucks worth significantly more than 2WD
  const driveBoost = getDrivetrainBoost(listingTitle, trim, vType);
  base *= driveBoost;

  // Engine configuration premium — diesel/V8/hybrid signals
  const engineBoost = getEngineBoost(listingTitle, trim, listingDescription, vType);
  base *= engineBoost;

  let dep: number;
  if      (age <= 0) dep = 0.85;
  else if (age === 1) dep = 0.76;
  else if (age === 2) dep = 0.68;
  else if (age === 3) dep = 0.62;
  else if (age <= 5)  dep = 0.62 - (age - 3) * 0.04;
  else if (age <= 8)  dep = 0.54 - (age - 5) * 0.03;
  else if (age <= 12) dep = 0.45 - (age - 8) * 0.025;
  else                dep = Math.max(0.10, 0.35 - (age - 12) * 0.015);

  const luxMakes = new Set(["Ferrari","Lamborghini","McLaren","Rolls-Royce","Bentley","Maserati","Aston Martin"]);
  if (luxMakes.has(make)) dep *= 0.88;

  let val = base * dep;

  // TIER 1B — Condition grade multiplier (before mileage adjustment)
  const grade = conditionGrade
    ?? (listingTitle || listingDescription
        ? extractConditionGrade(listingTitle ?? "", listingDescription ?? "")
        : 3.0);
  const conditionMultiplier = 1 + ((grade - 3.0) * 0.08);
  val *= conditionMultiplier;

  // TIER 1A — Segment-specific per-band mileage curves
  const avgMiles = age * 12000;
  const mDiff = mileage - avgMiles;

  function getMileageRate(vt: string, mi: number): number {
    const bands: Record<string, number[]> = {
      truck: [18, 20, 22, 16],
      suv:   [16, 19, 21, 15],
      sedan: [15, 18, 20, 12],
      ev:    [22, 26, 28, 18],
      conv:  [14, 17, 19, 11],
    };
    const b = bands[vt] || bands.sedan;
    if (mi < 50000)  return b[0];
    if (mi < 100000) return b[1];
    if (mi < 150000) return b[2];
    return b[3];
  }

  const mRate = getMileageRate(vType, mileage);
  val -= (mDiff / 1000) * mRate;

  // Seasonal correction
  const mon = MONTHS[new Date().getMonth()];
  const seasonKey = vType === "conv" ? "conv" : vType;
  val *= SEASONAL[mon]?.[seasonKey] ?? 1.0;

  // TIER 1C — Regional market index (live data takes priority over static table)
  let regionalSource      = "static_table";
  let regionalZip: string | null = null;
  let regionalConfidence  = 0;
  let regionalMarketValue: number | null = null;
  let usedLiveRegional    = false;
  let regionalMult        = location ? getRegionalMultiplier(location, vType) : 1.0;

  if (
    liveRegionalValue &&
    liveRegionalValue > 0 &&
    liveRegionalConfidence &&
    liveRegionalConfidence >= 50
  ) {
    const conditionAdjusted = liveRegionalValue * conditionMultiplier;
    const mileageAdjusted   = conditionAdjusted - (mDiff / 1000) * mRate;
    const staticVal         = val;
    const liveDiff          = Math.abs(mileageAdjusted - staticVal) / Math.max(staticVal, 1);

    if (liveDiff <= 0.40) {
      val                 = Math.max(mileageAdjusted, 1500);
      regionalSource      = liveRegionalSource || "live_vinaudit";
      regionalZip         = liveRegionalZip    || null;
      regionalConfidence  = liveRegionalConfidence;
      regionalMarketValue = liveRegionalValue;
      usedLiveRegional    = true;
      regionalMult        = 1.0;
    } else {
      val               *= regionalMult;
      regionalSource     = "static_table_fallback";
      regionalConfidence = 30;
    }
  } else {
    if (location) val *= regionalMult;
    regionalSource     = "static_table";
    regionalConfidence = 20;
  }

  const regionalMultiplier = regionalMult;

  // EV battery degradation penalty — make/model aware
  if (vType === "ev" && age > 3) {
    const premiumEv = new Set(["Tesla","Lucid","Rivian","Polestar"]);
    const budgetEv = new Set(["Nissan","Chevrolet","BMW","MINI","Fiat"]);

    let penaltyPerYear: number;
    if (premiumEv.has(make))      penaltyPerYear = 280;
    else if (budgetEv.has(make))  penaltyPerYear = 480;
    else                          penaltyPerYear = 360;

    const postWarrantyYears = Math.max(0, age - 8);
    val -= (age - 3) * penaltyPerYear;
    val -= postWarrantyYears * (penaltyPerYear * 0.3);
  }

  // DOM staleness penalty — only applies if genuinely stale (>14 days)
  let daysOnMarketPenalty = 0;
  if (daysOnMarket && daysOnMarket > 14) {
    daysOnMarketPenalty = daysOnMarket > 60 ? 3 : daysOnMarket > 30 ? 2 : 1;
    val *= (1 - daysOnMarketPenalty / 100);
  }

  // ── Recall deduction ────────────────────────────────────────────────────────
  let recallImpact    = 0;
  let recallImpactPct = 0;
  const openRecalls   = recallOpenCount   || 0;
  const critRecalls   = recallCriticalCount || 0;

  if (openRecalls > 0) {
    if (recallMmrImpact && recallMmrImpact > 0) {
      recallImpact    = recallMmrImpact;
      recallImpactPct = Math.round((recallImpact / val) * 100);
    } else {
      let pct = 0;
      if (critRecalls >= 1) pct += critRecalls * 8;
      const nonCrit = openRecalls - critRecalls;
      if (nonCrit >= 1)     pct += nonCrit * 3;
      pct = Math.min(25, pct);
      recallImpactPct = pct;
      recallImpact    = Math.round((val * pct) / 100 / 25) * 25;
    }
    val -= recallImpact;
  }

  val = Math.max(val, 1500);

  const spread = val * (0.04 + Math.min(age * 0.003, 0.045));
  const low    = Math.round((val - spread) / 25) * 25;
  const high   = Math.round((val + spread) / 25) * 25;
  const mmr    = Math.round(val / 25) * 25;

  // Retail margin: industry average 15-23% over wholesale, increasing with age
  const retailMargin = 1.15 + Math.min(age * 0.006, 0.08);
  const retail = Math.round(mmr * retailMargin / 50) * 50;

  let gap = 0;
  let gapPct = 0;
  let verdict: MmrResult["verdict"] = "unknown";
  let verdictLabel = "";
  let verdictColor = "";

  if (askingPrice && askingPrice > 0 && retail > 0) {
    gap = retail - askingPrice;
    gapPct = Math.round((gap / retail) * 100);
    if (gapPct >= 25)      { verdict = "snipe"; verdictLabel = "SNIPE IT";  verdictColor = "text-emerald-400"; }
    else if (gapPct >= 15) { verdict = "good";  verdictLabel = "GOOD DEAL"; verdictColor = "text-blue-400"; }
    else if (gapPct >= 5)  { verdict = "fair";  verdictLabel = "FAIR";      verdictColor = "text-amber-400"; }
    else                   { verdict = "risk";  verdictLabel = "RISK";      verdictColor = "text-red-400"; }
  }

  return {
    mmr, low, high, retail, gap, gapPct,
    verdict, verdictLabel, verdictColor,
    conditionGrade: grade,
    regionalMultiplier,
    daysOnMarketPenalty,
    trimBoost,
    driveBoost,
    engineBoost,
    regionalSource,
    regionalZip,
    regionalConfidence,
    regionalMarketValue,
    usedLiveRegional,
    recallImpact,
    recallImpactPct,
    recallOpenCount: openRecalls,
    recallCritical: critRecalls > 0,
  };
}

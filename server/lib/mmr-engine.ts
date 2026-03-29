const BASE_PRICES: Record<string, number> = {
  // Trucks / High Retention (anchor: Tacoma $33k, F-150 $28k)
  Toyota:      38000,
  Ford:        36000,
  Chevrolet:   36000,
  GMC:         34000,
  Jeep:        28000,
  Ram:         33000,

  // Mainstream Cars / SUVs
  Honda:       32000,
  Hyundai:     24000,
  Kia:         24000,
  Mazda:       25000,
  Nissan:      22000,
  Subaru:      27000,
  Volkswagen:  24000,

  // Luxury
  Acura:       36000,
  "Alfa Romeo": 38000,
  Audi:        44000,
  BMW:         46000,
  Buick:       26000,
  Cadillac:    42000,
  Genesis:     38000,
  Infiniti:    30000,
  INFINITI:    30000,
  "Land Rover": 52000,
  Lexus:       46000,
  Lincoln:     38000,
  Mercedes:    52000,
  "Mercedes-Benz": 52000,
  Porsche:     74000,
  Volvo:       40000,

  // Electric
  Tesla:       52000,
  Rivian:      52000,
  Lucid:       68000,
  Polestar:    44000,

  // Budget / High Depreciation
  Chrysler:    20000,
  Dodge:       24000,
  Fiat:        16000,
  FIAT:        16000,
  Mitsubishi:  18000,

  // Other
  HUMMER:      46000,
  Jaguar:      55000,
  MINI:        28000,

  // Exotic
  Ferrari:     280000,
  Lamborghini: 320000,
  McLaren:     220000,
  "Rolls-Royce": 280000,
  Bentley:     180000,
  Maserati:    62000,
  "Aston Martin": 140000,
};

const MODEL_BOOSTS: Record<string, number> = {
  // Toyota ($38k base)
  Tacoma:            0.87,
  "4Runner":         0.92,
  Tundra:            0.88,
  "Land Cruiser":    1.20,
  RAV4:              0.91,
  "RAV4 Hybrid":     0.64,
  "RAV4 Prime":      0.68,
  Highlander:        0.62,
  "Highlander Hybrid": 0.68,
  Camry:             0.52,
  Corolla:           0.42,
  Prius:             0.48,
  Sequoia:           0.95,
  Venza:             0.58,
  "GR Supra":        0.82,
  GR86:              0.62,
  "GR Corolla":      0.68,
  Sienna:            0.55,
  Yaris:             0.22,
  Matrix:            0.28,
  Avalon:            0.38,
  "C-HR":            0.36,
  "86":              0.42,
  "FJ Cruiser":      0.68,

  // Ford ($36k base)
  "F-150":           0.83,
  "F-150 Lightning": 0.76,
  "F-250":           1.02,
  "F-350":           1.08,
  Bronco:            0.88,
  "Bronco Sport":    0.62,
  Explorer:          0.68,
  Expedition:        0.82,
  Escape:            0.52,
  Edge:              0.55,
  Ranger:            0.72,
  Maverick:          0.64,
  Mustang:           0.72,
  "Mustang Mach-E":  0.68,
  "Shelby GT500":    1.18,
  "Shelby GT350":    1.15,
  Fiesta:            0.16,
  Focus:             0.22,
  Fusion:            0.30,
  Taurus:            0.28,
  Flex:              0.32,
  "C-Max":           0.22,
  "Transit Connect": 0.38,

  // Chevrolet ($36k base)
  "Silverado 1500":  0.95,
  "Silverado 2500HD": 1.06,
  "Silverado 3500HD": 1.12,
  Tahoe:             0.98,
  Suburban:          1.02,
  Colorado:          0.72,
  Traverse:          0.65,
  Equinox:           0.55,
  Blazer:            0.58,
  Trailblazer:       0.48,
  Trax:              0.42,
  Camaro:            0.68,
  Corvette:          1.42,
  "Escalade IQ":     0.88,
  // Economy models — sub-1.0 boosts to correct inflated base
  HHR:               0.18,
  Cruze:             0.24,
  Sonic:             0.20,
  Spark:             0.16,
  Malibu:            0.28,
  Impala:            0.26,
  Cobalt:            0.14,
  Aveo:              0.12,
  Volt:              0.25,
  "Monte Carlo":     0.20,
  Captiva:           0.22,
  Orlando:           0.18,
  Express:           0.45,

  // GMC ($34k base)
  "Sierra 1500":     0.97,
  "Sierra 2500HD":   1.08,
  Yukon:             0.98,
  "Yukon XL":        1.02,
  Terrain:           0.56,
  Acadia:            0.65,
  Canyon:            0.74,

  // Jeep ($28k base)
  Wrangler:          0.72,
  "Wrangler Unlimited": 0.76,
  "Wrangler 4xe":    0.82,
  Gladiator:         0.78,
  "Grand Cherokee":  0.72,
  "Grand Cherokee L": 0.78,
  "Grand Wagoneer":  0.88,
  Cherokee:          0.52,
  Compass:           0.48,
  Renegade:          0.42,

  // Ram ($33k base)
  "1500":            0.88,
  "2500":            1.04,
  "3500":            1.10,
  ProMaster:         0.72,

  // Honda ($32k base)
  "CR-V":            0.72,
  "CR-V Hybrid":     0.78,
  Pilot:             0.76,
  Passport:          0.72,
  Ridgeline:         0.74,
  Accord:            1.27,
  Civic:             0.58,
  Odyssey:           0.68,
  "HR-V":            0.55,
  "Civic Type R":    0.82,
  Fit:               0.28,
  Element:           0.32,
  Crosstour:         0.28,
  Clarity:           0.28,

  // Hyundai ($24k base)
  Tucson:            0.68,
  "Tucson Hybrid":   0.74,
  "Santa Fe":        0.72,
  "Santa Cruz":      0.74,
  Palisade:          0.82,
  Sonata:            0.58,
  Elantra:           0.48,
  Ioniq:             0.52,
  "Ioniq 5":         0.78,
  "IONIQ 5":         0.78,
  "IONIQ 5 N":       0.86,
  "Ioniq 6":         0.72,

  // Kia ($24k base)
  Telluride:         0.92,
  Sorento:           0.76,
  Sportage:          0.68,
  "Sportage Hybrid": 0.74,
  Carnival:          0.72,
  K5:                0.58,
  Stinger:           0.68,
  EV6:               0.78,

  // Nissan ($22k base)
  Frontier:          0.76,
  Titan:             0.72,
  Pathfinder:        0.68,
  Murano:            0.62,
  Rogue:             0.64,
  Armada:            0.78,
  Altima:            0.55,
  Sentra:            0.44,
  Maxima:            0.52,
  Kicks:             0.48,
  "GT-R":            1.25,
  "370Z":            1.04,
  Versa:             0.58,
  Juke:              0.52,
  Cube:              0.45,
  "NV200":           0.52,

  // Subaru ($27k base)
  Outback:           0.72,
  Forester:          0.68,
  Crosstrek:         0.66,
  Ascent:            0.74,
  Impreza:           0.52,
  Legacy:            0.56,
  WRX:               0.72,
  "WRX STI":         0.80,
  BRZ:               0.64,

  // Mazda ($25k base)
  "CX-5":            0.82,
  "CX-50":           0.84,
  "CX-90":           0.80,
  "MX-5 Miata":      0.78,
  "MX-5 Miata RF":   0.82,

  // Tesla ($52k base)
  "Model Y":         0.82,
  "Model 3":         0.74,
  "Model X":         0.92,
  "Model S":         0.88,
  "Model Y Performance": 0.90,
  "Model S Plaid":   0.94,
  Cybertruck:        1.02,

  // Rivian ($52k base)
  R1T:               1.08,
  R1S:               1.10,

  // Dodge ($24k base)
  Durango:           0.72,
  Challenger:        0.72,
  Charger:           0.68,
  "Grand Caravan":   0.44,

  // Audi ($44k base)
  Q5:                0.76,
  Q7:                0.82,
  Q8:                0.88,
  A4:                0.68,
  A6:                0.74,
  "RS 3":            1.10,
  "RS 5":            1.12,
  "RS Q8":           1.15,

  // BMW ($46k base)
  "3 Series":        0.72,
  "5 Series":        0.78,
  X3:                0.76,
  X5:                0.84,
  X7:                0.90,
  M3:                1.15,
  M4:                1.15,
  M5:                1.18,

  // Mercedes ($52k base)
  GLE:               0.82,
  GLC:               0.76,
  "G-Class":         1.18,
  "GLS-Class":       0.88,

  // Lexus ($46k base)
  RX:                0.82,
  GX:                0.88,
  LX:                0.98,
  "GX 460":          0.88,
  "GX 550":          0.92,
  "LX 570":          0.98,
  "LX 600":          1.02,
  "RX 350h":         0.86,
  "IS 500":          0.90,

  // Acura ($36k base)
  MDX:               0.76,
  RDX:               0.70,

  // Infiniti ($30k base)
  QX80:              0.84,
  QX60:              0.76,

  // Lincoln ($38k base)
  Navigator:         0.92,
  "Navigator L":     0.96,
  Aviator:           0.78,

  // Cadillac ($42k base)
  Escalade:          1.02,
  XT5:               0.72,
  CT5:               0.74,
  "CT5-V Blackwing": 1.12,
  "CT4-V Blackwing": 1.10,
  "CTS-V":           1.08,

  // Porsche ($74k base)
  "911":             1.30,
  "911 Turbo":       1.40,
  "911 GT3":         1.45,
  Taycan:            1.08,
  Cayenne:           1.10,
  Macan:             1.08,

  // Land Rover ($52k base)
  "Range Rover":     1.20,
  "Range Rover Sport": 1.15,
  Defender:          1.18,

  // Rolls-Royce ($280k base)
  Cullinan:          1.15,
  Phantom:           1.10,
  Ghost:             1.12,

  // Misc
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
  mileageEstimated: boolean;
  mileageUsed: number;
}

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
  if (isWest)      return 1.02;
  if (isNortheast) return 0.97;
  if (isSoutheast) return 1.01;
  return 1.0;
}

type DepSegment = "truck" | "suv_premium" | "suv_standard" | "luxury" | "electric" | "sports" | "economy";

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
  mileageEstimated?: boolean,
): MmrResult | null {
  try {
    if (!make || !model || !year || !mileage) return null;

    const currentYear = new Date().getFullYear();
    const age = currentYear - year;
    const vType = getVehicleType(make, model);

    let base = BASE_PRICES[make] || 24000;
    base *= MODEL_BOOSTS[model] || 1.0;

    const trimBoost = getTrimBoost(trim);
    base *= trimBoost;

    const driveBoost = getDrivetrainBoost(listingTitle, trim, vType);
    base *= driveBoost;

    const engineBoost = getEngineBoost(listingTitle, trim, listingDescription, vType);
    base *= engineBoost;

    function getDepSegment(make: string, model: string, vType: string): DepSegment {
      const m = model.toLowerCase();
      const mk = make.toLowerCase();
      const PREMIUM_TRUCKS = [
        "tacoma","f-150","f-250","f-350","silverado",
        "sierra","tundra","ranger","colorado","canyon",
        "gladiator","frontier","titan","1500","2500","3500",
        "maverick","ridgeline","bronco","wrangler",
      ];
      if (PREMIUM_TRUCKS.some(t => m.includes(t))) return "truck";
      const PREMIUM_SUVS = [
        "4runner","land cruiser","sequoia","tahoe","suburban",
        "yukon","expedition","navigator","escalade","gx","lx",
        "g-class","defender","wrangler unlimited",
        "telluride","palisade","grand cherokee","traverse",
        "pilot","pathfinder","armada","qx80",
      ];
      if (PREMIUM_SUVS.some(s => m.includes(s))) return "suv_premium";
      if (vType === "ev" || ["tesla","rivian","lucid","polestar"].includes(mk)) return "electric";
      const LUXURY_MAKES = [
        "bmw","mercedes","mercedes-benz","audi","lexus","porsche","jaguar",
        "land rover","volvo","genesis","acura","infiniti",
        "lincoln","cadillac","alfa romeo","maserati",
      ];
      if (LUXURY_MAKES.includes(mk)) return "luxury";
      const SPORTS = [
        "mustang","camaro","corvette","challenger","charger",
        "supra","gr86","brz","wrx","stinger","911","cayman",
      ];
      if (SPORTS.some(s => m.includes(s))) return "sports";
      // Explicit economy car models — must never get truck or SUV curves
      const ECONOMY_MODELS = [
        "hhr","cruze","sonic","spark","malibu",
        "cobalt","aveo","impala","volt","cavalier",
        "corolla","civic","sentra","versa","altima",
        "elantra","accent","rio","forte","soul",
        "jetta","golf","passat","focus","fiesta",
        "fusion","taurus","200","dart","neon",
      ];
      if (ECONOMY_MODELS.some(e => m.includes(e))) return "economy";
      if (vType === "suv") return "suv_standard";
      return "economy";
    }

    const depSegment = getDepSegment(make, model, vType);

    const DEP_CURVES: Record<DepSegment, (age: number) => number> = {
      truck: (age) => {
        if (age <= 0)  return 0.96;
        if (age <= 1)  return 0.92;
        if (age <= 2)  return 0.90;
        if (age <= 3)  return 0.88;
        if (age <= 4)  return 0.87;
        if (age <= 5)  return 0.86;
        if (age <= 6)  return 0.84;
        if (age <= 7)  return 0.82;
        if (age <= 8)  return 0.79;
        if (age <= 10) return 0.74;
        if (age <= 12) return 0.68;
        if (age <= 15) return 0.58;
        if (age <= 20) return 0.44;
        return Math.max(0.20, 0.44 - (age - 20) * 0.012);
      },
      suv_premium: (age) => {
        if (age <= 0)  return 0.94;
        if (age <= 1)  return 0.88;
        if (age <= 2)  return 0.84;
        if (age <= 3)  return 0.81;
        if (age <= 4)  return 0.78;
        if (age <= 5)  return 0.76;
        if (age <= 6)  return 0.73;
        if (age <= 7)  return 0.70;
        if (age <= 8)  return 0.66;
        if (age <= 10) return 0.58;
        if (age <= 12) return 0.50;
        if (age <= 15) return 0.38;
        return Math.max(0.15, 0.38 - (age - 15) * 0.015);
      },
      suv_standard: (age) => {
        if (age <= 0)  return 0.90;
        if (age <= 1)  return 0.82;
        if (age <= 2)  return 0.76;
        if (age <= 3)  return 0.71;
        if (age <= 4)  return 0.67;
        if (age <= 5)  return 0.63;
        if (age <= 6)  return 0.59;
        if (age <= 7)  return 0.55;
        if (age <= 8)  return 0.50;
        if (age <= 10) return 0.43;
        if (age <= 12) return 0.36;
        if (age <= 15) return 0.26;
        return Math.max(0.12, 0.26 - (age - 15) * 0.012);
      },
      luxury: (age) => {
        if (age <= 0)  return 0.88;
        if (age <= 1)  return 0.76;
        if (age <= 2)  return 0.66;
        if (age <= 3)  return 0.58;
        if (age <= 4)  return 0.52;
        if (age <= 5)  return 0.47;
        if (age <= 6)  return 0.42;
        if (age <= 7)  return 0.38;
        if (age <= 8)  return 0.34;
        if (age <= 10) return 0.27;
        if (age <= 12) return 0.22;
        if (age <= 15) return 0.16;
        return Math.max(0.10, 0.16 - (age - 15) * 0.008);
      },
      electric: (age) => {
        if (age <= 0)  return 0.88;
        if (age <= 1)  return 0.78;
        if (age <= 2)  return 0.70;
        if (age <= 3)  return 0.63;
        if (age <= 4)  return 0.57;
        if (age <= 5)  return 0.52;
        if (age <= 6)  return 0.47;
        if (age <= 7)  return 0.43;
        if (age <= 8)  return 0.39;
        if (age <= 10) return 0.32;
        if (age <= 12) return 0.26;
        return Math.max(0.12, 0.26 - (age - 12) * 0.015);
      },
      sports: (age) => {
        if (age <= 0)  return 0.90;
        if (age <= 1)  return 0.80;
        if (age <= 2)  return 0.72;
        if (age <= 3)  return 0.66;
        if (age <= 4)  return 0.61;
        if (age <= 5)  return 0.57;
        if (age <= 6)  return 0.53;
        if (age <= 7)  return 0.49;
        if (age <= 8)  return 0.46;
        if (age <= 10) return 0.40;
        if (age <= 12) return 0.34;
        if (age <= 15) return 0.26;
        return Math.max(0.15, 0.26 - (age - 15) * 0.010);
      },
      economy: (age) => {
        if (age <= 0)  return 0.85;
        if (age <= 1)  return 0.76;
        if (age <= 2)  return 0.68;
        if (age <= 3)  return 0.62;
        if (age <= 4)  return 0.58;
        if (age <= 5)  return 0.54;
        if (age <= 6)  return 0.50;
        if (age <= 7)  return 0.47;
        if (age <= 8)  return 0.44;
        if (age <= 10) return 0.38;
        if (age <= 12) return 0.32;
        if (age <= 15) return 0.24;
        return Math.max(0.10, 0.24 - (age - 15) * 0.010);
      },
    };

    const dep = DEP_CURVES[depSegment](age);
    let val = base * dep;

    const grade = conditionGrade
      ?? (listingTitle || listingDescription
          ? extractConditionGrade(listingTitle ?? "", listingDescription ?? "")
          : 3.0);
    const conditionMultiplier = 1 + ((grade - 3.0) * 0.08);
    val *= conditionMultiplier;

    // Segment-specific mileage deviation rates
    const MILEAGE_RATES: Record<DepSegment, { low: number; high: number; avgMileage: number }> = {
      truck:        { low: 120, high: 160, avgMileage: 15000 },
      suv_premium:  { low: 130, high: 180, avgMileage: 14000 },
      suv_standard: { low: 140, high: 200, avgMileage: 13000 },
      luxury:       { low: 180, high: 280, avgMileage: 12000 },
      electric:     { low: 160, high: 240, avgMileage: 12000 },
      sports:       { low: 150, high: 220, avgMileage: 10000 },
      economy:      { low: 140, high: 200, avgMileage: 13000 },
    };

    const mRates    = MILEAGE_RATES[depSegment];
    const avgMiles  = mRates.avgMileage * age;
    const mDiff     = mileage - avgMiles;
    const mRate     = mDiff > 0 ? mRates.high : mRates.low;

    if (!mileageEstimated) {
      val -= (mDiff / 1000) * mRate;
    }
    val  = Math.max(val, 1500);

    const mon = MONTHS[new Date().getMonth()];
    const seasonKey = vType === "conv" ? "conv" : vType;
    val *= SEASONAL[mon]?.[seasonKey] ?? 1.0;

    // Regional market adjustment — Priority 1: Live data, Priority 2: Static table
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
      const mileageAdjusted   = mileageEstimated
        ? conditionAdjusted
        : conditionAdjusted - (mDiff / 1000) * mRate;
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
        console.warn(
          `Regional data outlier: live=$${liveRegionalValue} vs static=$${Math.round(staticVal)} ` +
          `(${Math.round(liveDiff * 100)}% diff) — using static`,
        );
        val               *= regionalMult;
        regionalSource     = "static_table_fallback";
        regionalConfidence = 30;
      }
    } else {
      val              *= regionalMult;
      regionalSource    = "static_table";
      regionalConfidence = 20;
    }

    const regionalMultiplier = regionalMult;

    if (vType === "ev" && age > 3) {
      const premiumEv = new Set(["Tesla","Lucid","Rivian","Polestar"]);
      const budgetEv  = new Set(["Nissan","Chevrolet","BMW","MINI","Fiat"]);
      let penaltyPerYear: number;
      if (premiumEv.has(make))     penaltyPerYear = 280;
      else if (budgetEv.has(make)) penaltyPerYear = 480;
      else                         penaltyPerYear = 360;
      const postWarrantyYears = Math.max(0, age - 8);
      val -= (age - 3) * penaltyPerYear;
      val -= postWarrantyYears * (penaltyPerYear * 0.3);
    }

    let domPenaltyPct = 0;
    if (daysOnMarket && daysOnMarket > 14) {
      domPenaltyPct = daysOnMarket > 60 ? 3 : daysOnMarket > 30 ? 2 : 1;
      val *= (1 - domPenaltyPct / 100);
    }

    // ── Recall deduction ──────────────────────────────────────────────────────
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
      daysOnMarketPenalty: domPenaltyPct,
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
      mileageEstimated: mileageEstimated || false,
      mileageUsed: mileage,
    };
  } catch {
    return null;
  }
}

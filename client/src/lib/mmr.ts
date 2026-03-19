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
  const SUV_KW = ["RAV4","CR-V","Highlander","4Runner","Pilot","Passport","MDX","RDX","CX-5","CX-50","CX-9","CX-90","Forester","Outback","Ascent","Crosstrek","X5","X3","X1","X7","X4","X6","Q5","Q7","Q8","Q3","GLE","GLC","GLS","G-Class","GLB","GLA","Cayenne","Macan","RX","NX","GX","LX","TX","UX","XT5","XT4","XT6","Escalade","SRX","QX60","QX50","QX70","QX80","Murano","Rogue","Pathfinder","Armada","Wrangler","Cherokee","Grand Cherokee","Compass","Renegade","Wagoneer","Equinox","Traverse","Blazer","Tahoe","Suburban","Yukon","Expedition","Explorer","Edge","Escape","Bronco Sport","Navigator","Aviator","Nautilus","Corsair","MKX","MKT","Terrain","Acadia","Envoy","Trailblazer","Trax","Encore","Envision","Enclave","Tucson","Santa Fe","Santa Fe Sport","Palisade","Venue","Kona","Seltos","Telluride","Sorento","Sportage","Soul","Carnival","Niro","Stonic","EV9","Tucson","Ioniq 5","Ioniq 6","Ioniq 7","Veloster","Nexo","Tucson","Veracruz","Terracan","Outlander","Outlander Sport","Eclipse Cross","Galant","Montero","ASX","Pajero","JUKE","KICKS","Murano","Rogue","Rogue Sport","Armada","Pathfinder","Xterra","Quest","Terra","Sentra","Altima","Maxima","NV","NV200","Frontier","Titan","GT-R","Z","350Z","370Z","Skyline","Patrol","Safari","Armada","Endeavor","Galant"];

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
}

export function calcMmr(
  make: string,
  model: string,
  year: number,
  mileage: number,
  askingPrice?: number | null,
): MmrResult | null {
  if (!make || !model || !year || !mileage) return null;

  const currentYear = new Date().getFullYear();
  const age = currentYear - year;
  const vType = getVehicleType(make, model);

  let base = BASE_PRICES[make] || 24000;
  base *= MODEL_BOOSTS[model] || 1.0;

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

  const avgMiles = age * 12000;
  const mDiff = mileage - avgMiles;
  const mRate = vType === "truck" ? 22 : vType === "ev" ? 25 : vType === "suv" ? 20 : 18;
  val -= (mDiff / 1000) * mRate;

  const mon = MONTHS[new Date().getMonth()];
  const seasonKey = vType === "conv" ? "conv" : vType;
  val *= SEASONAL[mon]?.[seasonKey] ?? 1.0;

  if (vType === "ev" && age > 3) val -= age * 360;
  val = Math.max(val, 1500);

  const spread = val * (0.04 + Math.min(age * 0.003, 0.045));
  const low    = Math.round((val - spread) / 25) * 25;
  const high   = Math.round((val + spread) / 25) * 25;
  const mmr    = Math.round(val / 25) * 25;
  const retail = Math.round(mmr * (1.12 + Math.min(age * 0.005, 0.06)) / 50) * 50;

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

  return { mmr, low, high, retail, gap, gapPct, verdict, verdictLabel, verdictColor };
}

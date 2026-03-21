export function extractZipFromText(text: string): string | null {
  if (!text) return null;
  const zipMatch = text.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (zipMatch) return zipMatch[1];
  return null;
}

const FL_CITY_ZIPS: Record<string, string> = {
  "tampa":           "33601",
  "st pete":         "33701",
  "st. pete":        "33701",
  "saint pete":      "33701",
  "clearwater":      "33755",
  "brandon":         "33510",
  "lakeland":        "33801",
  "plant city":      "33563",
  "sarasota":        "34230",
  "bradenton":       "34201",
  "venice":          "34284",
  "sun city":        "33573",
  "new port richey": "34652",
  "spring hill":     "34609",
  "brooksville":     "34601",
  "inverness":       "34450",
  "zephyrhills":     "33540",
  "riverview":       "33578",
  "valrico":         "33594",
  "wesley chapel":   "33543",
  "lutz":            "33548",
  "land o lakes":    "34638",
  "odessa":          "33556",
  "trinity":         "34655",
  "dade city":       "33523",
  "bartow":          "33830",
  "auburndale":      "33823",
  "winter haven":    "33880",
  "haines city":     "33844",
  "dundee":          "33838",
  "sebring":         "33870",
  "avon park":       "33825",
  "wauchula":        "33873",
  "orlando":         "32801",
  "kissimmee":       "34741",
  "sanford":         "32771",
  "deltona":         "32725",
  "daytona":         "32114",
  "daytona beach":   "32114",
  "port orange":     "32127",
  "new smyrna":      "32168",
  "deland":          "32720",
  "altamonte":       "32701",
  "casselberry":     "32707",
  "longwood":        "32750",
  "apopka":          "32703",
  "ocoee":           "34761",
  "winter garden":   "34787",
  "clermont":        "34711",
  "leesburg":        "34748",
  "the villages":    "32159",
  "ocala":           "34470",
  "gainesville":     "32601",
  "palm bay":        "32905",
  "melbourne":       "32901",
  "titusville":      "32780",
  "cocoa":           "32922",
  "viera":           "32940",
  "cape canaveral":  "32920",
  "miami":           "33101",
  "hialeah":         "33010",
  "fort lauderdale": "33301",
  "ft lauderdale":   "33301",
  "boca raton":      "33427",
  "west palm":       "33401",
  "palm beach":      "33480",
  "wellington":      "33414",
  "boynton beach":   "33425",
  "delray beach":    "33444",
  "pompano":         "33060",
  "deerfield":       "33441",
  "coral springs":   "33065",
  "margate":         "33063",
  "pembroke pines":  "33024",
  "miramar":         "33023",
  "homestead":       "33030",
  "kendall":         "33156",
  "doral":           "33122",
  "jacksonville":    "32099",
  "orange park":     "32073",
  "fleming island":  "32003",
  "fleming":         "32003",
  "st augustine":    "32084",
  "saint augustine": "32084",
  "palatka":         "32177",
  "fernandina":      "32034",
  "yulee":           "32097",
  "fort myers":      "33901",
  "ft myers":        "33901",
  "cape coral":      "33990",
  "naples":          "34101",
  "bonita springs":  "34135",
  "estero":          "33928",
  "lehigh acres":    "33936",
  "port charlotte":  "33948",
  "punta gorda":     "33950",
  "pensacola":       "32501",
  "tallahassee":     "32301",
  "panama city":     "32401",
  "destin":          "32541",
  "fort walton":     "32547",
  "port st lucie":   "34952",
  "fort pierce":     "34950",
  "ft pierce":       "34950",
  "stuart":          "34994",
  "vero beach":      "32960",
  "lake city":       "32024",
};

export function cityToZip(locationText: string): string | null {
  if (!locationText) return null;
  const lower = locationText.toLowerCase();

  const zip = extractZipFromText(locationText);
  if (zip) return zip;

  for (const [city, zipCode] of Object.entries(FL_CITY_ZIPS)) {
    if (lower.includes(city)) return zipCode;
  }

  if (lower.includes("fl") || lower.includes("florida")) {
    return "33601";
  }

  return null;
}

export function extractState(text: string): string {
  if (!text) return "FL";
  const lower = text.toLowerCase();

  const STATE_PATTERNS: Record<string, string> = {
    "florida": "FL", "fl,": "FL", ", fl": "FL",
    "georgia": "GA", ", ga": "GA",
    "alabama": "AL", ", al": "AL",
    "south carolina": "SC", ", sc": "SC",
    "north carolina": "NC", ", nc": "NC",
    "tennessee": "TN", ", tn": "TN",
    "texas": "TX", ", tx": "TX",
    "california": "CA", ", ca": "CA",
    "new york": "NY", ", ny": "NY",
  };

  for (const [pattern, state] of Object.entries(STATE_PATTERNS)) {
    if (lower.includes(pattern)) return state;
  }

  return "FL";
}

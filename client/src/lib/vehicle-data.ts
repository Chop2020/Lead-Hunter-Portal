export const VEHICLE_YEARS: number[] = Array.from(
  { length: 27 },
  (_, i) => 2026 - i
);

export const VEHICLE_MAKES: string[] = [
  "Acura", "Alfa Romeo", "Audi", "BMW", "Buick",
  "Cadillac", "Chevrolet", "Chrysler", "Dodge", "Ferrari",
  "Fiat", "Ford", "GMC", "Genesis", "Honda", "Hyundai",
  "Infiniti", "Jaguar", "Jeep", "Kia", "Lamborghini",
  "Land Rover", "Lexus", "Lincoln", "Lucid", "Maserati",
  "Mazda", "McLaren", "Mercedes", "Mitsubishi", "Nissan",
  "Polestar", "Porsche", "Ram", "Rivian", "Rolls-Royce",
  "Subaru", "Tesla", "Toyota", "Volkswagen", "Volvo",
].sort();

export const MODELS_BY_MAKE: Record<string, string[]> = {
  Acura:        ["ILX","MDX","RDX","RLX","TLX","NSX"],
  "Alfa Romeo": ["Giulia","Stelvio","Tonale"],
  Audi:         ["A3","A4","A5","A6","A7","A8","Q3","Q5","Q7","Q8","TT","R8","e-tron","e-tron GT"],
  BMW:          ["2 Series","3 Series","4 Series","5 Series","6 Series","7 Series","8 Series",
                 "X1","X2","X3","X4","X5","X6","X7","Z4","M3","M4","M5","iX","i4","i7"],
  Buick:        ["Enclave","Encore","Encore GX","Envision","LaCrosse"],
  Cadillac:     ["CT4","CT5","Escalade","Escalade ESV","XT4","XT5","XT6","LYRIQ"],
  Chevrolet:    [
                 "Aveo","Blazer","Bolt EV","Bolt EUV","Camaro","Captiva","Cobalt",
                 "Colorado","Corvette","Cruze","Equinox","Express",
                 "HHR","Impala","Malibu","Monte Carlo","Orlando",
                 "Silverado 1500","Silverado 2500HD","Silverado 3500HD",
                 "Sonic","Spark","Suburban","Tahoe",
                 "Trailblazer","Traverse","Trax","Volt",
               ],
  Chrysler:     ["300","Pacifica","Voyager"],
  Dodge:        ["Challenger","Charger","Durango","Grand Caravan"],
  Ford:         ["Bronco","Bronco Sport","Edge","Escape","Expedition","Explorer","F-150","F-250",
                 "F-350","Maverick","Mustang","Mustang Mach-E","Ranger","Transit","Transit Connect"],
  GMC:          ["Acadia","Canyon","Envoy","Sierra 1500","Sierra 2500HD","Sierra 3500HD",
                 "Terrain","Yukon","Yukon XL"],
  Genesis:      ["G70","G80","G90","GV70","GV80"],
  Honda:        ["Accord","Civic","CR-V","CR-V Hybrid","HR-V","Odyssey","Passport",
                 "Pilot","Ridgeline","Insight"],
  Hyundai:      ["Elantra","Ioniq","Ioniq 5","Ioniq 6","Kona","Palisade","Santa Cruz",
                 "Santa Fe","Sonata","Tucson","Tucson Hybrid","Venue"],
  Infiniti:     ["Q50","Q60","QX50","QX55","QX60","QX80"],
  Jaguar:       ["E-Pace","F-Pace","F-Type","I-Pace","XE","XF"],
  Jeep:         ["Cherokee","Compass","Gladiator","Grand Cherokee","Grand Cherokee L",
                 "Grand Wagoneer","Renegade","Wrangler","Wrangler Unlimited"],
  Kia:          ["Carnival","EV6","K5","Niro","Seltos","Sorento","Soul","Sportage",
                 "Sportage Hybrid","Stinger","Telluride"],
  "Land Rover": ["Defender","Discovery","Discovery Sport","Range Rover","Range Rover Evoque",
                 "Range Rover Sport","Range Rover Velar"],
  Lexus:        ["ES","GS","GX","IS","LC","LS","LX","NX","RX","RX Hybrid","UX"],
  Lincoln:      ["Aviator","Corsair","Navigator","Navigator L"],
  Lucid:        ["Air"],
  Maserati:     ["Ghibli","GranTurismo","Grecale","Levante","Quattroporte"],
  Mazda:        ["CX-3","CX-5","CX-50","CX-9","CX-90","Mazda3","Mazda6","MX-5 Miata","MX-30"],
  Mercedes:     ["A-Class","C-Class","CLA","CLS","E-Class","G-Class","GLA","GLB","GLC",
                 "GLE","GLS","S-Class","AMG GT","EQS","EQE"],
  Mitsubishi:   ["Eclipse Cross","Mirage","Outlander","Outlander Sport","Outlander PHEV"],
  Nissan:       ["Altima","Armada","Frontier","GT-R","Kicks","Leaf","Maxima","Murano",
                 "Pathfinder","Rogue","Rogue Sport","Sentra","Titan","Versa","Z"],
  Polestar:     ["Polestar 2","Polestar 3"],
  Porsche:      ["718 Boxster","718 Cayman","911","Cayenne","Macan","Panamera","Taycan"],
  Ram:          ["1500","2500","3500","ProMaster","ProMaster City"],
  Rivian:       ["R1S","R1T"],
  "Rolls-Royce":["Cullinan","Ghost","Phantom","Spectre","Wraith"],
  Subaru:       ["Ascent","BRZ","Crosstrek","Forester","Impreza","Legacy","Outback",
                 "Solterra","WRX"],
  Tesla:        ["Cybertruck","Model 3","Model S","Model X","Model Y"],
  Toyota:       ["4Runner","bZ4X","Camry","Corolla","Crown","GR Corolla","GR86","GR Supra",
                 "Highlander","Highlander Hybrid","Land Cruiser","Prius","Prius Prime",
                 "RAV4","RAV4 Hybrid","RAV4 Prime","Sequoia","Sienna","Tacoma","Tundra","Venza"],
  Volkswagen:   ["Atlas","Atlas Cross Sport","Golf","ID.4","Jetta","Passat","Taos","Tiguan"],
  Volvo:        ["C40","S60","S90","V60","V90","XC40","XC60","XC90"],
};

export const TRIMS_BY_MODEL: Record<string, string[]> = {
  Tacoma: [
    "SR","SR5","TRD Sport","TRD Off-Road","Limited","TRD Pro","Trail Edition",
  ],
  "4Runner": [
    "SR5","SR5 Premium","TRD Sport","TRD Off-Road","Limited","TRD Pro","Venture",
  ],
  Tundra: [
    "SR","SR5","Limited","Platinum","1794 Edition","TRD Pro","Capstone",
  ],
  RAV4: [
    "LE","XLE","XLE Premium","Adventure","TRD Off-Road","Limited",
  ],
  "RAV4 Hybrid": ["LE","XLE","XLE Premium","Limited","SE"],
  "RAV4 Prime": ["SE","XSE","XSE Premium"],
  Highlander: [
    "L","LE","XLE","Limited","Platinum","XSE","Bronze Edition",
  ],
  Camry: [
    "LE","SE","SE Nightshade","XLE","XSE","TRD","XLE V6","XSE V6",
  ],
  Corolla: [
    "L","LE","SE","XLE","XSE","Apex","Hatchback SE","Hatchback XSE",
  ],
  "F-150": [
    "Regular Cab XL","XL","XLT","Lariat","King Ranch","Platinum","Limited","Raptor","Raptor R","Tremor",
  ],
  "F-250": [
    "XL","XLT","Lariat","King Ranch","Platinum","Limited","Tremor",
  ],
  Bronco: [
    "Base","Big Bend","Black Diamond","Outer Banks","Badlands","Wildtrak",
    "Everglades","Raptor","Heritage","Heritage Limited",
  ],
  Explorer: [
    "Base","XLT","Limited","ST","ST-Line","King Ranch","Platinum","Timberline",
  ],
  Mustang: [
    "EcoBoost","EcoBoost Premium","GT","GT Premium","Mach 1",
    "Shelby GT350","Shelby GT350R","Shelby GT500","Dark Horse",
  ],
  Ranger: ["XL","XLT","Lariat","Tremor","Raptor"],
  "Silverado 1500": [
    "Work Truck","Custom","Custom Trail Boss","LT","LT Trail Boss","RST","LTZ","High Country","ZR2",
  ],
  Colorado: ["Work Truck","LT","Z71","ZR2","Trail Boss"],
  Tahoe: ["LS","LT","RST","Z71","LTZ","Premier","High Country"],
  Camaro: ["LS","LT","LT1","SS","ZL1","1LE","ZL1 1LE"],
  HHR: ["LS","LT","LT Panel","SS"],
  Cruze: ["LS","LT","LT RS","LTZ","Premier","ECO","Limited"],
  Sonic: ["LS","LT","LT RS","LTZ"],
  Impala: ["LS","LT","LTZ","SS","Limited","Premier"],
  Malibu: ["LS","LT","LTZ","Premier","Hybrid","Limited"],
  Volt: ["Base","LT","Premier"],
  "Sierra 1500": [
    "Regular Cab","Pro","SLE","Elevation","SLT","AT4","AT4X","Denali","Denali Ultimate",
  ],
  Yukon: ["SLE","SLT","AT4","Denali","Denali Ultimate"],
  Wrangler: [
    "Sport","Sport S","Willys Sport","Willys","Freedom","Sahara","Sahara Altitude",
    "Rubicon","Rubicon 392",
  ],
  "Wrangler Unlimited": [
    "Sport","Sport S","Willys Sport","Willys","Sahara","Sahara Altitude",
    "Rubicon","Rubicon 392","4xe",
  ],
  "Grand Cherokee": [
    "Laredo","Altitude","Limited","Overland","Summit","Summit Reserve",
    "Trailhawk","SRT","Trackhawk",
  ],
  Gladiator: [
    "Sport","Sport S","Willys Sport","Willys","Overland","Mojave","Rubicon",
  ],
  "1500": [
    "Tradesman","HFE","Express","Big Horn","Lone Star","Warlock","Laramie",
    "Rebel","Laramie Longhorn","Limited","TRX",
  ],
  Accord: [
    "LX","Sport","Sport Special Edition","EX","EX-L","Sport 2.0T","Touring",
    "Hybrid","Hybrid EX-L","Hybrid Touring",
  ],
  "CR-V": ["LX","EX","EX-L","Sport","Touring","Sport Touring"],
  Pilot: [
    "LX","EX","EX-L","Sport","TrailSport","Touring","Elite","Black Edition",
  ],
  Tucson: ["SE","SEL","N Line","XRT","Limited","SEL Convenience"],
  Palisade: ["SE","SEL","XRT","Limited","Calligraphy"],
  Telluride: [
    "LX","S","EX","SX","SX Prestige","X-Line","X-Pro","X-Pro Prestige",
  ],
  Sorento: ["LX","S","EX","SX","SX Prestige","X-Line"],
  Frontier: ["S","SV","Pro-4X","PRO-X","SL"],
  Pathfinder: ["S","SV","SL","Rock Creek","Platinum"],
  Outback: [
    "Base","Premium","Limited","Touring","Onyx Edition","Onyx Edition XT",
    "Limited XT","Touring XT","Wilderness",
  ],
  Forester: ["Base","Premium","Sport","Limited","Touring","Wilderness"],
  "Model Y": ["Standard Range","Long Range","Performance","Long Range AWD"],
  "Model 3": ["Standard Range","Long Range","Performance","Long Range AWD","RWD"],
  Challenger: [
    "SXT","GT","R/T","R/T Scat Pack","R/T Scat Pack Widebody","SRT 392",
    "SRT Hellcat","SRT Hellcat Widebody","SRT Super Stock","SRT Demon",
  ],
  Charger: [
    "SXT","GT","R/T","Scat Pack","Scat Pack Widebody","SRT 392",
    "SRT Hellcat","SRT Hellcat Widebody","SRT Super Stock",
  ],
  X5: [
    "sDrive40i","xDrive40i","xDrive45e","M50i","M Competition",
  ],
  "3 Series": [
    "330i","330e","M340i","M3","330i xDrive","M340i xDrive",
  ],
  GLE: ["350","350 4MATIC","450 4MATIC","53 AMG","63 AMG S"],
  "G-Class": ["G550","AMG G63"],
  RX: [
    "350","350 AWD","350 F Sport","350h","500h F Sport Performance","450h",
  ],
  GX: [
    "460","460 Premium","460 Luxury","550 Overtrail","550 Premium Plus",
  ],
  "911": [
    "Carrera","Carrera S","Carrera 4","Carrera 4S","Targa 4","Targa 4S",
    "GT3","GT3 RS","Turbo","Turbo S",
  ],
  Cayenne: ["Base","S","GTS","Turbo","Turbo S E-Hybrid","E-Hybrid"],
};

export function getTrimsForModel(model: string): string[] {
  return TRIMS_BY_MODEL[model] || [];
}

export function getModelsForMake(make: string): string[] {
  return MODELS_BY_MAKE[make] || [];
}

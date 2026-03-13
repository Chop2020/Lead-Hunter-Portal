/**
 * ScrapGuard — Zero-Risk Floor Protection Module
 *
 * Computes a vehicle's scrap metal value from its curb weight, then enforces
 * a $200 "time & tow" buffer so the Safe Buy offer is never embarrassingly
 * close to what the crusher would pay.
 *
 * Scrap Value  = (CurbWeight_lbs / 2000) * SCRAP_PRICE_PER_TON
 * Scrap Floor  = Scrap Value  (rounded to nearest dollar)
 * Guarded Offer = max(safeBuy, scrapFloor + 200)
 */

export const SCRAP_GUARD_BUFFER = 200;
export const DEFAULT_SCRAP_PRICE_PER_TON = 210;

/**
 * Curb-weight reference table (pounds).
 * Key = lowercase model slug (spaces → underscores, no punctuation).
 * Weights are approximate mid-trim figures from OEM data.
 */
export const CURB_WEIGHTS: Record<string, number> = {
  // Toyota
  camry: 3351,
  corolla: 2955,
  highlander: 4475,
  tundra: 5600,
  tacoma: 4430,
  rav4: 4015,
  sienna: 4770,
  sequoia: 6025,
  prius: 3042,
  avalon: 3638,
  land_cruiser: 5765,
  venza: 4056,
  c_hr: 3196,

  // Honda
  accord: 3239,
  civic: 2877,
  crv: 3597,
  pilot: 4282,
  odyssey: 4652,
  ridgeline: 4515,
  passport: 4123,
  hrv: 2886,

  // Ford
  f150: 4069,
  f_150: 4069,
  explorer: 4615,
  escape: 3806,
  expedition: 5795,
  edge: 4082,
  fusion: 3448,
  mustang: 3813,
  bronco: 4742,
  ranger: 4032,

  // Chevrolet / GMC
  silverado: 4720,
  sierra: 4670,
  tahoe: 5759,
  suburban: 5936,
  equinox: 3698,
  traverse: 4598,
  colorado: 3924,
  canyon: 3946,
  malibu: 3049,
  impala: 3847,
  blazer: 4021,

  // Dodge / Chrysler / Ram
  ram: 4798,
  ram_1500: 4798,
  charger: 4080,
  challenger: 4199,
  durango: 4875,
  grand_caravan: 4520,
  pacifica: 4487,
  journey: 3789,

  // Jeep
  cherokee: 4052,
  grand_cherokee: 4701,
  wrangler: 4449,
  compass: 3388,
  renegade: 3241,
  gladiator: 4650,

  // Nissan
  altima: 3212,
  sentra: 2932,
  rogue: 3858,
  pathfinder: 4470,
  frontier: 4398,
  armada: 5820,
  murano: 3990,
  maxima: 3609,
  titan: 5617,
  kicks: 2785,

  // Hyundai / Kia
  sonata: 3179,
  elantra: 2888,
  santa_fe: 4099,
  tucson: 3758,
  palisade: 4619,
  kona: 3042,
  genesis: 4387,
  optima: 3329,
  sorento: 4245,
  sportage: 3769,
  telluride: 4621,
  stinger: 3859,

  // Lexus
  es350: 3858,
  rx350: 4255,
  gx460: 5155,
  lx570: 6019,
  ls460: 4299,
  is350: 3737,
  nx300: 3803,
  ux250h: 3417,

  // Acura
  mdx: 4551,
  rdx: 4176,
  tlx: 3934,
  tsx: 3263,
  ilx: 3095,

  // BMW
  "3_series": 3648,
  "5_series": 4156,
  "7_series": 4741,
  x3: 4123,
  x5: 4630,
  x7: 5601,

  // Mercedes-Benz
  c_class: 3616,
  e_class: 4133,
  gle: 4751,
  glc: 4124,
  ml350: 4740,

  // Audi
  a4: 3638,
  a6: 4134,
  q5: 4255,
  q7: 4927,

  // Subaru
  outback: 3875,
  forester: 3747,
  impreza: 3042,
  legacy: 3494,
  ascent: 4645,
  crosstrek: 3197,

  // Volkswagen
  jetta: 3025,
  passat: 3461,
  tiguan: 4210,
  atlas: 4700,
  golf: 2976,

  // Misc heavy trucks / vans
  e_350: 5765,
  transit: 5170,
  express: 5090,
  sprinter: 5600,
};

/**
 * Normalise a model string to the dict key format.
 * e.g. "Grand Cherokee" → "grand_cherokee"
 *      "F-150" → "f_150"
 */
export function normaliseModel(model: string): string {
  return model
    .toLowerCase()
    .replace(/[-\s]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/**
 * Look up the curb weight for a model string.
 * Returns null if not found in the dictionary.
 */
export function lookupCurbWeight(model: string | null | undefined): number | null {
  if (!model) return null;
  const key = normaliseModel(model);
  return CURB_WEIGHTS[key] ?? null;
}

/**
 * Compute the scrap floor for a vehicle.
 * Returns null if the curb weight is unknown.
 */
export function computeScrapFloor(
  model: string | null | undefined,
  scrapPricePerTon: number = DEFAULT_SCRAP_PRICE_PER_TON
): { scrapFloor: number; curbWeight: number; scrapPricePerTon: number } | null {
  const curbWeight = lookupCurbWeight(model);
  if (!curbWeight) return null;
  const scrapFloor = Math.round((curbWeight / 2000) * scrapPricePerTon);
  return { scrapFloor, curbWeight, scrapPricePerTon };
}

/**
 * Apply the Zero-Risk buffer guard.
 * Returns the higher of safeBuy or (scrapFloor + SCRAP_GUARD_BUFFER).
 */
export function guardSafeBuy(safeBuy: number, scrapFloor: number): number {
  const minimum = scrapFloor + SCRAP_GUARD_BUFFER;
  return Math.max(safeBuy, minimum);
}

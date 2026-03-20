export interface FlipEstimate {
  acquisitionCost: number;
  reconEstimate: number;
  auctionFees: number;
  transportCost: number;
  floorplanCost: number;
  holdingCost: number;
  totalInvestment: number;
  retailTarget: number;
  grossProfit: number;
  netProfit: number;
  roi: number;
  overpaidRisk: boolean;
  verdict: "strong" | "viable" | "tight" | "pass";
  verdictLabel: string;
  verdictColor: string;
  breakdown: {
    label: string;
    amount: number;
    type: "cost" | "revenue" | "profit";
  }[];
}

export function calcFlipEstimate(
  askingPrice: number,
  mmrWholesale: number,
  mmrRetail: number,
  conditionGrade?: number,
  mileage?: number,
  year?: number,
  source?: string | null,
  distanceMiles?: number | null,
): FlipEstimate {
  const currentYear = new Date().getFullYear();
  const age = year ? currentYear - year : 5;
  const grade = conditionGrade ?? 3.0;
  const miles = mileage ?? 75000;

  // Use actual asking price — never hide overpayment in the math
  const acquisitionCost = askingPrice;

  // Flag if asking price is meaningfully above wholesale
  const overpaidRisk = askingPrice > mmrWholesale * 1.10;

  // Recon estimates calibrated to real-world franchise dealer averages
  let reconBase = 0;
  if (grade <= 1.9)      reconBase = 6500;
  else if (grade <= 2.4) reconBase = 3800;
  else if (grade <= 3.0) reconBase = 1900;
  else if (grade <= 4.0) reconBase = 850;
  else                   reconBase = 300;

  // Mileage adders
  if (miles > 150000)      reconBase += 1200;
  else if (miles > 100000) reconBase += 600;
  else if (miles > 75000)  reconBase += 300;

  // Age adders
  if (age > 10) reconBase += 700;
  else if (age > 7) reconBase += 350;

  const reconEstimate = reconBase;

  // Auction fees — only for actual auction sources
  const isAuction = source === "hibid" || source === "carsandbids" || source === "manheim";
  const auctionFees = isAuction
    ? Math.round(acquisitionCost * 0.025 + 350)
    : 0;

  // Transport — varies by source and estimated distance
  let transportCost: number;
  if (source === "craigslist" || source === "facebook" || source === "offerup") {
    // Local private seller — minimal or zero transport
    transportCost = distanceMiles && distanceMiles > 50 ? 250 : 0;
  } else if (source === "hibid" || source === "carsandbids") {
    // Auction — transport almost always required
    transportCost = distanceMiles
      ? Math.min(Math.max(distanceMiles * 1.20, 250), 900)
      : 400;
  } else {
    transportCost = 350; // default for unknown/manual sources
  }

  const floorplanCost = Math.round(acquisitionCost * 0.015);

  // Holding cost — 45-day average lot time at $8/day (insurance + misc)
  const holdingCost = 360;

  const totalInvestment = acquisitionCost + reconEstimate + auctionFees + transportCost + floorplanCost + holdingCost;
  const retailTarget = mmrRetail;
  const grossProfit = retailTarget - totalInvestment;
  const miscCosts = Math.round(retailTarget * 0.03);
  const netProfit = grossProfit - miscCosts;
  const roi = Math.round((netProfit / totalInvestment) * 100);

  let verdict: FlipEstimate["verdict"];
  let verdictLabel: string;
  let verdictColor: string;

  if (netProfit >= 3000 && roi >= 15)      { verdict = "strong"; verdictLabel = "STRONG FLIP";  verdictColor = "text-emerald-400"; }
  else if (netProfit >= 1500 && roi >= 8)  { verdict = "viable"; verdictLabel = "VIABLE FLIP";  verdictColor = "text-blue-400"; }
  else if (netProfit >= 500)               { verdict = "tight";  verdictLabel = "TIGHT MARGIN"; verdictColor = "text-amber-400"; }
  else                                     { verdict = "pass";   verdictLabel = "PASS";          verdictColor = "text-red-400"; }

  // Downgrade verdict when asking price significantly exceeds wholesale
  if (overpaidRisk) {
    if (verdict === "strong") verdict = "viable";
    else if (verdict === "viable") verdict = "tight";
    verdictLabel = verdictLabel + " ⚠ OVER WHOLESALE";
  }

  const breakdown = [
    { label: "Acquisition",   amount: acquisitionCost, type: "cost" as const },
    { label: "Recon Est.",    amount: reconEstimate,   type: "cost" as const },
    { label: "Auction Fees",  amount: auctionFees,     type: "cost" as const },
    { label: "Transport",     amount: transportCost,   type: "cost" as const },
    { label: "Floorplan",     amount: floorplanCost,   type: "cost" as const },
    { label: "Holding (45d)", amount: holdingCost,     type: "cost" as const },
    { label: "Misc (3%)",     amount: miscCosts,       type: "cost" as const },
    { label: "Retail Target", amount: retailTarget,    type: "revenue" as const },
    { label: "Net Profit",    amount: netProfit,       type: "profit" as const },
  ];

  return {
    acquisitionCost, reconEstimate, auctionFees, transportCost,
    floorplanCost, holdingCost, totalInvestment, retailTarget, grossProfit,
    netProfit, roi, overpaidRisk, verdict, verdictLabel, verdictColor, breakdown,
  };
}

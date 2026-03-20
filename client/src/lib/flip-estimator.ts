export interface FlipEstimate {
  acquisitionCost: number;
  reconEstimate: number;
  auctionFees: number;
  transportCost: number;
  floorplanCost: number;
  totalInvestment: number;
  retailTarget: number;
  grossProfit: number;
  netProfit: number;
  roi: number;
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
): FlipEstimate {
  const currentYear = new Date().getFullYear();
  const age = year ? currentYear - year : 5;
  const grade = conditionGrade ?? 3.0;
  const miles = mileage ?? 75000;

  const acquisitionCost = Math.min(askingPrice, mmrWholesale * 1.05);

  let reconBase = 0;
  if (grade <= 1.9)      reconBase = 4500;
  else if (grade <= 2.4) reconBase = 2800;
  else if (grade <= 3.0) reconBase = 1200;
  else if (grade <= 4.0) reconBase = 600;
  else                   reconBase = 200;

  if (miles > 150000)      reconBase += 800;
  else if (miles > 100000) reconBase += 400;
  else if (miles > 75000)  reconBase += 200;

  if (age > 10) reconBase += 500;
  else if (age > 7) reconBase += 250;

  const reconEstimate = reconBase;
  const auctionFees = Math.round(acquisitionCost * 0.025 + 350);
  const transportCost = 350;
  const floorplanCost = Math.round(acquisitionCost * 0.015);
  const totalInvestment = acquisitionCost + reconEstimate + auctionFees + transportCost + floorplanCost;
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

  const breakdown = [
    { label: "Acquisition",   amount: acquisitionCost, type: "cost" as const },
    { label: "Recon Est.",    amount: reconEstimate,   type: "cost" as const },
    { label: "Auction Fees",  amount: auctionFees,     type: "cost" as const },
    { label: "Transport",     amount: transportCost,   type: "cost" as const },
    { label: "Floorplan",     amount: floorplanCost,   type: "cost" as const },
    { label: "Misc (3%)",     amount: miscCosts,       type: "cost" as const },
    { label: "Retail Target", amount: retailTarget,    type: "revenue" as const },
    { label: "Net Profit",    amount: netProfit,       type: "profit" as const },
  ];

  return {
    acquisitionCost, reconEstimate, auctionFees, transportCost,
    floorplanCost, totalInvestment, retailTarget, grossProfit,
    netProfit, roi, verdict, verdictLabel, verdictColor, breakdown,
  };
}

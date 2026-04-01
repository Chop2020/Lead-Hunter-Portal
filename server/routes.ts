import type { Express, Request, Response } from "express";
import { type Server } from "http";
import { storage } from "./storage";
import { insertScrapeSchema, insertClassicScrapeSchema, insertDealerProfileSchema } from "@shared/schema";
import { z } from "zod";
import { WebSocketServer, WebSocket } from "ws";
import { log } from "./index";
import { createLeadSheet, appendLeadsToSheet, getSheetTitle, createAuctionRunListSheet } from "./google-sheets";
import { parseHiBidListing, parseCarsAndBidsListing, parseGenericAuctionListing } from "./lib/auction-parsers";
import { analyzeLeadsBatched } from "./ai-analysis";
import { analyzeClassicLeadsBatched } from "./classic-ai-analysis";
import { extractVinFromText } from "./lib/vin-extractor";
import { calcMmr as calcMmrServer } from "./lib/mmr-engine";
import { getRegionalMarketData, getRegionalMarketDataFast, type RegionalMarketResult } from "./lib/regional-market";
import { cityToZip, extractState } from "./lib/zip-extractor";
import { checkRecalls, calcRecallMmrImpact, shouldUpdateRecalls } from "./lib/recall-checker";
import { db } from "./storage";
import { leads as leadsTable, auctionHouses, auctionSessions, sessionVehicles } from "@shared/schema";
import { eq, isNull, isNotNull, and, sql } from "drizzle-orm";

const connectedClients = new Set<WebSocket>();

// ─── Listing photo extraction helper ─────────────────────────────────────────
// Pulls all image URLs out of whatever field name the Apify actor used.
function extractListingPhotos(item: any): string[] {
  const candidates = [
    item.images, item.imageUrls, item.photos, item.galleryImages,
    item.allImages, item.pictureUrls, item.thumbnails, item.imageList,
  ];
  for (const arr of candidates) {
    if (Array.isArray(arr) && arr.length > 0) {
      const urls = arr
        .map((u: any) => (typeof u === "string" ? u : u?.url || u?.src || null))
        .filter((u: any): u is string => typeof u === "string" && u.startsWith("http"))
        .slice(0, 20);
      if (urls.length > 0) return urls;
    }
  }
  // Fallback: wrap the single primary image so the array is never empty
  const single =
    item.image || item.imageUrl || item.thumbnail || item.primaryImage ||
    item.mainImage || item.thumbnailUrl || item.image_url || null;
  return single ? [single] : [];
}

async function fetchNhtsaHistory(year: string, make: string, model: string) {
  let recalls: any[] = [];
  let complaints: any[] = [];
  let safetyRating: any = null;

  const nhtsaFetches = [];

  nhtsaFetches.push(
    fetch(`https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${year}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d?.results) {
          recalls = d.results.map((r: any) => {
            const componentText = (r.Component || "").toLowerCase();
            const summaryText   = (r.Summary   || "").toLowerCase();
            const fullText      = componentText + " " + summaryText;
            const severity =
              /airbag|fuel.*leak|fire|steer|rollover|loss.*control|brake.*fail|crash|seatbelt|seat belt/.test(fullText)
                ? "critical"
                : /engine|transmission|electrical|power|brake|accelerat|suspension|driveshaft|axle/.test(fullText)
                ? "moderate"
                : "minor";
            return {
              nhtsaCampaignNumber: r.NHTSACampaignNumber || null,
              campaignNumber:      r.NHTSACampaignNumber || null,
              component:           r.Component   || null,
              summary:             r.Summary     || null,
              consequence:         r.Consequence || null,
              remedy:              r.Remedy      || null,
              reportDate:          r.ReportReceivedDate || null,
              manufacturer:        r.Manufacturer || null,
              severity,
              completed: false,
            };
          });
        }
      })
      .catch(() => {})
  );

  nhtsaFetches.push(
    fetch(`https://api.nhtsa.gov/complaints/complaintsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${year}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d?.results) {
          complaints = d.results.map((c: any) => ({
            component: c.components || c.Component || c.component || null,
            summary: c.summary || c.Summary || null,
            crash: c.crash === "Y" || c.crash === true,
            fire: c.fire === "Y" || c.fire === true,
            injuries: parseInt(c.numberOfInjuries || c.injuries) || 0,
            dateOfComplaint: c.dateOfComplaint || c.dateComplaintFiled || null,
            odiNumber: c.odiNumber || null,
          }));
        }
      })
      .catch(() => {})
  );

  nhtsaFetches.push(
    fetch(`https://api.nhtsa.gov/SafetyRatings/modelyear/${year}/make/${encodeURIComponent(make)}/model/${encodeURIComponent(model)}?format=json`)
      .then(r => r.ok ? r.json() : null)
      .then(async (d) => {
        if (d?.Results && d.Results.length > 0) {
          const vehicleId = d.Results[0].VehicleId;
          if (vehicleId) {
            const detailRes = await fetch(`https://api.nhtsa.gov/SafetyRatings/VehicleId/${vehicleId}?format=json`);
            if (detailRes.ok) {
              const detail = await detailRes.json();
              if (detail?.Results && detail.Results.length > 0) {
                const r = detail.Results[0];
                safetyRating = {
                  overallRating: r.OverallRating || null,
                  frontCrash: r.OverallFrontCrashRating || null,
                  sideCrash: r.OverallSideCrashRating || null,
                  rollover: r.RolloverRating || null,
                };
              }
            }
          }
        }
      })
      .catch(() => {})
  );

  await Promise.all(nhtsaFetches);

  const crashComplaints = complaints.filter((c: any) => c.crash);
  const fireComplaints = complaints.filter((c: any) => c.fire);
  const totalInjuries = complaints.reduce((sum: number, c: any) => sum + (c.injuries || 0), 0);

  return {
    recalls,
    recallCount: recalls.length,
    complaints,
    complaintCount: complaints.length,
    crashComplaints: crashComplaints.length,
    fireComplaints: fireComplaints.length,
    totalInjuries,
    safetyRating,
  };
}

function broadcastToClients(data: unknown) {
  const message = JSON.stringify(data);
  connectedClients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function classifyHotLead(title: string, price: number | null): boolean {
  const lower = title.toLowerCase();
  const hotKeywords = ["must sell", "obo", "or best offer", "price reduced", "below market", "motivated", "moving", "need gone", "urgent", "quick sale", "low miles", "one owner", "clean title", "runs great", "no issues", "well maintained", "priced to sell", "make offer", "sacrifice", "desperate"];
  for (const kw of hotKeywords) {
    if (lower.includes(kw)) return true;
  }
  if (price && price < 5000 && price > 500) return true;
  return false;
}

function parseTitleForVehicleInfo(title: string): { year: number | null; make: string | null; model: string | null } {
  const yearMatch = title.match(/\b(19|20)\d{2}\b/);
  const year = yearMatch ? parseInt(yearMatch[0]) : null;

  const makes = ["toyota", "honda", "ford", "chevrolet", "chevy", "nissan", "hyundai", "kia", "bmw", "mercedes", "audi", "lexus", "jeep", "dodge", "ram", "gmc", "subaru", "volkswagen", "vw", "mazda", "buick", "cadillac", "chrysler", "lincoln", "acura", "infiniti", "volvo", "porsche", "tesla", "mitsubishi", "pontiac", "saturn", "mercury", "oldsmobile", "isuzu", "suzuki", "scion"];
  const titleLower = title.toLowerCase();
  let make: string | null = null;
  let model: string | null = null;

  for (const m of makes) {
    if (titleLower.includes(m)) {
      make = m.charAt(0).toUpperCase() + m.slice(1);
      if (m === "chevy") make = "Chevrolet";
      if (m === "vw") make = "Volkswagen";

      const afterMake = titleLower.split(m)[1]?.trim();
      if (afterMake) {
        const modelWord = afterMake.split(/[\s,!-]/)[0]?.trim();
        if (modelWord && modelWord.length > 1) {
          model = modelWord.charAt(0).toUpperCase() + modelWord.slice(1);
        }
      }
      break;
    }
  }

  return { year, make, model };
}

function parseVehicleTitle(title: string): { year: string | null; make: string | null; model: string | null } {
  const match = title.match(/\b(19\d{2}|20\d{2})\b\s+(\w+)\s+(.+)/i);
  if (match) {
    return { year: match[1], make: match[2], model: match[3].split(/[,\-–—|]/)[0].trim() };
  }
  return { year: null, make: null, model: null };
}

function parsePrice(val: any): number | null {
  if (val == null) return null;
  if (typeof val === "number") return val;
  const cleaned = String(val).replace(/[^0-9]/g, "");
  return cleaned ? parseInt(cleaned) : null;
}

const AVG_MILES_PER_YEAR: Record<string, number> = {
  truck:        14000,
  suv_premium:  13000,
  suv_standard: 13000,
  luxury:       11000,
  electric:     11000,
  sports:       12000,
  economy:      13000,
  van:          15000,
  default:      13000,
};

function estimateMileage(year: number | null, make: string | null, model: string | null): number {
  if (!year) return 75000;
  const age = new Date().getFullYear() - year;
  if (age <= 0) return 5000;
  const m  = (model || "").toLowerCase();
  const mk = (make  || "").toLowerCase();
  const TRUCKS = ["f-150","f-250","f-350","silverado","sierra","tacoma","tundra","ranger","colorado","canyon","gladiator","frontier","titan","1500","2500","3500","maverick","ridgeline","bronco"];
  if (TRUCKS.some(t => m.includes(t))) return age * AVG_MILES_PER_YEAR.truck;
  const PREMIUM_SUVS = ["4runner","land cruiser","sequoia","tahoe","suburban","yukon","expedition","navigator","escalade","wrangler","defender"];
  if (PREMIUM_SUVS.some(s => m.includes(s))) return age * AVG_MILES_PER_YEAR.suv_premium;
  const LUXURY = ["bmw","mercedes","audi","lexus","porsche","jaguar","land rover","volvo","genesis","acura","infiniti","lincoln","cadillac"];
  if (LUXURY.includes(mk)) return age * AVG_MILES_PER_YEAR.luxury;
  const EV_MAKES = ["tesla","rivian","lucid","polestar"];
  if (EV_MAKES.includes(mk)) return age * AVG_MILES_PER_YEAR.electric;
  const VANS = ["odyssey","sienna","carnival","pacifica","express","transit","promaster","nv"];
  if (VANS.some(v => m.includes(v))) return age * AVG_MILES_PER_YEAR.van;
  return age * AVG_MILES_PER_YEAR.default;
}

const PRIVATE_SELLER_COSTS = {
  transport:    250,
  recon:        850,
  targetProfit: 1500,
  buyerPremium: 0,
};

function calcPrivateSellerDeal(
  askingPrice:  number,
  mmrWholesale: number,
  mmrRetail:    number,
): {
  gap:          number;
  gapPct:       number;
  maxBid:       number;
  verdict:      string;
  verdictColor: string;
  netProfit:    number | null;
  shouldPursue: boolean;
} {
  const { transport, recon, targetProfit } = PRIVATE_SELLER_COSTS;
  const gap    = mmrWholesale - askingPrice;
  const gapPct = mmrWholesale > 0 ? Math.round((gap / mmrWholesale) * 100) : 0;
  const maxBid = Math.max(0, Math.round((mmrWholesale - transport - recon - targetProfit) / 25) * 25);
  const totalCost = askingPrice + transport + recon;
  const netProfit = mmrWholesale > 0 ? mmrWholesale - totalCost : null;

  let verdict: string;
  let verdictColor: string;
  let shouldPursue: boolean;

  if (gapPct >= 25)      { verdict = "SNIPE IT";   verdictColor = "emerald"; shouldPursue = true; }
  else if (gapPct >= 15) { verdict = "GOOD DEAL";  verdictColor = "blue";    shouldPursue = true; }
  else if (gapPct >= 5)  { verdict = "FAIR";        verdictColor = "amber";   shouldPursue = askingPrice <= maxBid; }
  else if (gapPct >= 0)  { verdict = "NEGOTIATE";  verdictColor = "orange";  shouldPursue = false; }
  else                   { verdict = "PASS";        verdictColor = "red";     shouldPursue = false; }

  return { gap, gapPct, maxBid, verdict, verdictColor, netProfit, shouldPursue };
}

interface DealScoreInput {
  motivationScore?: number | null;
  price?:          number | null;
  make?:           string | null;
  model?:          string | null;
  year?:           number | null;
  mileage?:        number | null;
  title?:          string | null;
  createdAt?:      string | Date | null;
  mmrAtTimeOfLead?: number | null;
  mmrRetailAtTime?: number | null;
  crossListingCount?: number | null;
  relistCount?:    number | null;
  priceDropCount?: number | null;
  inventoryPressure?: string | null;
  daysToTurnEstimate?: number | null;
  trim?:           string | null;
  description?:    string | null;
  dealerName?:     string | null;
  recallOpenCount?:    number | null;
  recallCriticalCount?: number | null;
  hasCriticalRecall?:  boolean | number | null;
  recallMmrImpact?:    number | null;
}

interface DealScoreResult {
  score:     number;
  breakdown: {
    priceComponent:        number;
    motivationComponent:   number;
    freshnessComponent:    number;
    crossListingComponent: number;
    inventoryComponent:    number;
    conditionComponent:    number;
    velocityComponent:     number;
    bonuses:               string[];
    penalties:             string[];
    bonusPoints:           number;
    penaltyPoints:         number;
    mmrWholesale:          number | null;
    mmrRetail:             number | null;
    gapPct:                number | null;
    estimateSource:        string;
  };
}

function computeDealScore(input: DealScoreInput): DealScoreResult {
  const {
    motivationScore, price, make, model, year, mileage,
    title = "", createdAt, mmrAtTimeOfLead, mmrRetailAtTime,
    crossListingCount = 0, relistCount = 0,
    priceDropCount = 0, inventoryPressure = "unknown",
    daysToTurnEstimate, trim, description, dealerName,
  } = input;

  const bonuses:   string[] = [];
  const penalties: string[] = [];
  const titleLower = (title || "").toLowerCase();
  const descLower  = (description || "").toLowerCase();
  const combined   = `${titleLower} ${descLower}`;

  // ── COMPONENT 1: PRICE VS MMR (45 pts max) ─────────────────────────────────
  // Use stamped MMR if available, fall back to live calculation.
  // NEVER use asking price as the comparison baseline.
  let priceComponent = 15;
  let mmrWholesale:  number | null = null;
  let mmrRetail:     number | null = null;
  let gapPct:        number | null = null;
  let estimateSource = "none";

  if (price && price > 0) {
    if (mmrRetailAtTime && mmrRetailAtTime > 0) {
      mmrWholesale   = mmrAtTimeOfLead || null;
      mmrRetail      = mmrRetailAtTime;
      estimateSource = "stamped_mmr";
    } else if (make && model && year && mileage) {
      const mmrResult = calcMmrServer(
        make, model, year, mileage,
        price, null, title || null, description || null,
        dealerName || null, null, trim || null,
      );
      if (mmrResult) {
        mmrWholesale   = mmrResult.mmr;
        mmrRetail      = mmrResult.retail;
        estimateSource = "live_mmr";
      }
    }

    if (mmrRetail && mmrRetail > 0) {
      gapPct = ((mmrRetail - price) / mmrRetail) * 100;
      if      (gapPct >= 30)  priceComponent = 45;
      else if (gapPct >= 25)  priceComponent = 40;
      else if (gapPct >= 20)  priceComponent = 35;
      else if (gapPct >= 15)  priceComponent = 28;
      else if (gapPct >= 10)  priceComponent = 22;
      else if (gapPct >= 5)   priceComponent = 18;
      else if (gapPct >= 0)   priceComponent = 14;
      else if (gapPct >= -5)  priceComponent = 10;
      else if (gapPct >= -15) priceComponent = 6;
      else                    priceComponent = 2;

      if (mmrWholesale && price < mmrWholesale) {
        priceComponent = Math.min(45, priceComponent + 8);
        bonuses.push("Below wholesale MMR");
      }
    } else {
      priceComponent = 15;
      estimateSource = "no_data";
    }
  }

  // ── COMPONENT 2: MOTIVATION (35 pts max) ───────────────────────────────────
  let motivationComponent = 12;
  if (motivationScore !== null && motivationScore !== undefined) {
    if      (motivationScore >= 90) motivationComponent = 35;
    else if (motivationScore >= 80) motivationComponent = 30;
    else if (motivationScore >= 70) motivationComponent = 25;
    else if (motivationScore >= 60) motivationComponent = 20;
    else if (motivationScore >= 50) motivationComponent = 16;
    else if (motivationScore >= 40) motivationComponent = 12;
    else if (motivationScore >= 30) motivationComponent = 8;
    else                            motivationComponent = 4;
  }

  // ── COMPONENT 3: LISTING FRESHNESS (10 pts max) ────────────────────────────
  let freshnessComponent = 5;
  if (createdAt) {
    const hoursAgo = (Date.now() - new Date(createdAt).getTime()) / 3_600_000;
    if      (hoursAgo <= 6)   { freshnessComponent = 10; bonuses.push("Just listed"); }
    else if (hoursAgo <= 24)  freshnessComponent = 9;
    else if (hoursAgo <= 72)  freshnessComponent = 8;
    else if (hoursAgo <= 168) freshnessComponent = 6;
    else if (hoursAgo <= 336) freshnessComponent = 4;
    else                      { freshnessComponent = 2; penalties.push("Stale listing"); }
  }

  // ── COMPONENT 4: CROSS-PLATFORM SIGNALS (15 pts max) ───────────────────────
  let crossListingComponent = 0;
  const crossCount = crossListingCount || 0;
  const relistCnt  = relistCount || 0;
  const dropCount  = priceDropCount || 0;

  if (crossCount >= 3)      { crossListingComponent += 8; bonuses.push(`Listed on ${crossCount} platforms`); }
  else if (crossCount >= 2) { crossListingComponent += 5; bonuses.push("Multi-platform listing"); }

  if (relistCnt >= 2)      { crossListingComponent += 5; bonuses.push(`Relisted ${relistCnt}x — motivated`); }
  else if (relistCnt === 1)  crossListingComponent += 3;

  if (dropCount >= 3)      { crossListingComponent += 5; bonuses.push(`${dropCount} price drops`); }
  else if (dropCount >= 2) { crossListingComponent += 3; bonuses.push("Multiple price drops"); }
  else if (dropCount === 1)  crossListingComponent += 2;

  crossListingComponent = Math.min(15, crossListingComponent);

  // ── COMPONENT 5: INVENTORY PRESSURE (10 pts max) ───────────────────────────
  let inventoryComponent = 5;
  if      (inventoryPressure === "scarce")    { inventoryComponent = 10; bonuses.push("Low local supply"); }
  else if (inventoryPressure === "normal")      inventoryComponent = 5;
  else if (inventoryPressure === "saturated") { inventoryComponent = 2;  penalties.push("High local inventory"); }

  // ── COMPONENT 6: CONDITION SIGNALS (5 pts max) ─────────────────────────────
  let conditionComponent = 3;
  const roughSignals = ["salvage","flood","frame damage","structural","does not run","needs engine","parts only","rebuilt title","fire damage"];
  const cleanSignals = ["one owner","garage kept","clean carfax","no accidents","dealer maintained","all records","like new","immaculate","showroom"];
  const hasRough = roughSignals.some(s => combined.includes(s));
  const hasClean = cleanSignals.some(s => combined.includes(s));
  if      (hasRough) { conditionComponent = 0; penalties.push("Condition concern detected"); }
  else if (hasClean) { conditionComponent = 5; bonuses.push("Clean condition signals"); }

  // ── COMPONENT 7: VELOCITY / DTT (5 pts max) ────────────────────────────────
  let velocityComponent = 3;
  if (daysToTurnEstimate) {
    if      (daysToTurnEstimate <= 14) { velocityComponent = 5; bonuses.push("Fast-moving model"); }
    else if (daysToTurnEstimate <= 21)   velocityComponent = 4;
    else if (daysToTurnEstimate <= 30)   velocityComponent = 3;
    else if (daysToTurnEstimate <= 45)   velocityComponent = 2;
    else                               { velocityComponent = 1; penalties.push("Slow-moving model"); }
  }

  // ── TITLE BONUSES / PENALTIES ───────────────────────────────────────────────
  const titleBonusKw  = ["one owner","1 owner","clean title","low miles","low mileage","no accidents","well maintained","garage kept","non smoker","highway miles"];
  const titlePenaltyKw = ["dealer","dealership","as-is","as is","salvage","rebuilt","flood","needs work","check engine","project car","high mileage"];
  titleBonusKw.forEach(kw  => { if (combined.includes(kw)) bonuses.push(kw);   });
  titlePenaltyKw.forEach(kw => { if (combined.includes(kw)) penalties.push(kw); });

  const uniqueBonuses   = [...new Set(bonuses)];
  const uniquePenalties = [...new Set(penalties)];
  const bonusPoints     = Math.min(8, uniqueBonuses.length * 1.5);
  const penaltyPoints   = Math.min(12, uniquePenalties.length * 2.5);

  // ── RECALL PENALTY (up to -15 pts) ─────────────────────────────────────────
  let recallPenalty = 0;
  const openRecalls  = input.recallOpenCount    || 0;
  const critRecalls  = input.recallCriticalCount || 0;
  const hasCritical  = input.hasCriticalRecall  || false;

  if (hasCritical) {
    recallPenalty = 15;
    penalties.push(`${critRecalls} critical open recall(s)`);
  } else if (openRecalls >= 3) {
    recallPenalty = 10;
    penalties.push(`${openRecalls} open recalls`);
  } else if (openRecalls >= 2) {
    recallPenalty = 7;
    penalties.push(`${openRecalls} open recalls`);
  } else if (openRecalls === 1) {
    recallPenalty = 4;
    penalties.push("1 open recall");
  }

  // ── FINAL SCORE — max theoretical: 45+35+10+15+10+5+5+8 = 133 ─────────────
  const raw =
    priceComponent       +
    motivationComponent  +
    freshnessComponent   +
    crossListingComponent +
    inventoryComponent   +
    conditionComponent   +
    velocityComponent    +
    bonusPoints          -
    penaltyPoints        -
    recallPenalty;

  const score = Math.min(100, Math.max(0, Math.round((raw / 133) * 100)));

  return {
    score,
    breakdown: {
      priceComponent,
      motivationComponent,
      freshnessComponent,
      crossListingComponent,
      inventoryComponent,
      conditionComponent,
      velocityComponent,
      bonuses:      uniqueBonuses,
      penalties:    uniquePenalties,
      bonusPoints:  Math.round(bonusPoints),
      penaltyPoints: Math.round(penaltyPoints),
      mmrWholesale,
      mmrRetail,
      gapPct: gapPct !== null ? Math.round(gapPct) : null,
      estimateSource,
    },
  };
}

async function runBackgroundAiAnalysis(
  leadsToAnalyze: Array<{ id: number; title: string; price: number | null; dealerName: string | null; isHot: number | null }>,
  scrapeId: number,
  existingHotCount: number
) {
  try {
    log(`Running background AI analysis on ${leadsToAnalyze.length} leads...`, "scraper");
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `AI Agent analyzing ${leadsToAnalyze.length} leads for motivation signals...`,
      logType: "info",
      status: "running",
    });

    const aiResults = await analyzeLeadsBatched(
      leadsToAnalyze.map((l) => ({
        title: l.title,
        price: l.price != null ? String(l.price) : null,
        location: l.dealerName || undefined,
      })),
      (batchNum, totalBatches) => {
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `AI Agent processing batch ${batchNum}/${totalBatches}...`,
          logType: "info",
          status: "running",
        });
      }
    );

    let newHotCount = 0;
    for (let i = 0; i < leadsToAnalyze.length; i++) {
      const lead = leadsToAnalyze[i];
      const analysis = aiResults.find((a) => a.index === i + 1);
      if (analysis) {
        const isNewHot = analysis.motivation_score >= 85 && !lead.isHot;
        if (isNewHot) newHotCount++;
        await storage.updateLead(lead.id, {
          motivationScore: analysis.motivation_score,
          aiReasoning: analysis.ai_reasoning,
          agentStatus: analysis.agent_status === "Flagged" ? "Flagged" : "Completed",
          isHot: isNewHot ? 1 : (lead.isHot || 0),
        });

        const shortReason = analysis.ai_reasoning
          ? analysis.ai_reasoning.substring(0, 100)
          : (analysis.motivation_score > 85 ? "High intent seller" : "Standard listing");
        const decision = `Agent analyzed ${lead.title}: Motivation ${analysis.motivation_score}/100 - ${shortReason}`;
        await storage.createAiActivity({
          leadId: lead.id,
          leadTitle: lead.title,
          motivationScore: analysis.motivation_score,
          decision,
        });

        const auditMsg = `Agent analyzed ${lead.title}: Score ${analysis.motivation_score}/100`;
        const auditLevel = analysis.motivation_score >= 85 ? "Success" : "Info";
        await storage.createAuditLog({ message: auditMsg, level: auditLevel as "Info" | "Success" | "Warning" });
        broadcastToClients({
          type: "audit_log",
          message: auditMsg,
          level: auditLevel,
          timestamp: new Date().toISOString(),
        });

        broadcastToClients({
          type: "ai_activity",
          leadId: lead.id,
          leadTitle: lead.title,
          motivationScore: analysis.motivation_score,
          decision,
          timestamp: new Date().toISOString(),
        });
      }
    }

    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Computing Deal Scores for ${leadsToAnalyze.length} leads...`,
      logType: "info",
      status: "running",
    });
    for (const lead of leadsToAnalyze) {
      try {
        const updatedLead = await storage.getLeadById(lead.id);
        if (updatedLead) {
          const dealScoreResult = computeDealScore(updatedLead);
          await storage.updateLead(lead.id, {
            dealScore: dealScoreResult.score,
            dealScoreBreakdown: JSON.stringify(dealScoreResult.breakdown),
          });

          // Reconcile HOT flag with AI motivation score + deal score.
          // Prevents keyword-triggered HOT flags (e.g., "sacrifice", "moving")
          // from persisting when AI finds no real urgency.
          const motivScore = updatedLead.motivationScore;
          const dScore = dealScoreResult.score;
          let newIsHot = updatedLead.isHot;
          if (motivScore !== null && motivScore < 45 && dScore < 60 && updatedLead.isHot === 1) {
            newIsHot = 0;
            console.log(`Lead ${lead.id}: HOT downgraded — motivation ${motivScore}, score ${dScore}`);
          } else if (motivScore !== null && motivScore >= 85 && dScore >= 68 && !updatedLead.isHot) {
            newIsHot = 1;
            console.log(`Lead ${lead.id}: HOT upgraded — motivation ${motivScore}, score ${dScore}`);
          }
          if (newIsHot !== updatedLead.isHot) {
            await storage.updateLead(lead.id, { isHot: newIsHot });
          }
        }
      } catch (e: any) {
        console.error(`[DealScore] Failed for lead ${lead.id}: ${e.message}`);
      }
    }

    if (newHotCount > 0) {
      const scrape = await storage.getScrapeById(scrapeId);
      if (scrape) {
        await storage.updateScrape(scrapeId, {
          hotLeadsFound: (scrape.hotLeadsFound || 0) + newHotCount,
        });
      }
    }

    log(`AI analysis complete. Analyzed ${aiResults.length}/${leadsToAnalyze.length} leads. ${newHotCount} new HOT leads.`, "scraper");
    const completionMsg = `AI analysis complete: ${aiResults.length} leads scored, ${newHotCount} high-intent sellers found`;
    await storage.createAuditLog({ message: completionMsg, level: newHotCount > 0 ? "Success" : "Info" });
    broadcastToClients({
      type: "audit_log",
      message: completionMsg,
      level: newHotCount > 0 ? "Success" : "Info",
      timestamp: new Date().toISOString(),
    });
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `AI Agent complete: analyzed ${aiResults.length} leads, found ${newHotCount} new high-intent sellers.`,
      logType: "success",
      status: "completed",
    });
  } catch (error: any) {
    log(`Background AI analysis failed: ${error.message}`, "scraper");
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `AI analysis encountered an error: ${error.message}`,
      logType: "warning",
      status: "completed",
    });
  }
}

async function processIncomingLeads(
  incomingLeads: any[],
  scrapeId: number,
  sourceName: string | null
) {
  let hotLeadCount = 0;

  // Collect listing URLs to check for existing leads (price drop detection)
  const incomingUrls = incomingLeads
    .map((item: any) => item.listing_url || item.listingUrl || item.url || null)
    .filter(Boolean) as string[];

  const existingLeads = await storage.getLeadsByListingUrls(incomingUrls);
  const existingByUrl = new Map<string, any>();
  for (const el of existingLeads) {
    if (el.listingUrl) existingByUrl.set(el.listingUrl, el);
  }

  const leadsToInsert: any[] = [];
  const priceDropUpdates: Promise<any>[] = [];

  for (const item of incomingLeads) {
    const title = item.title || item.name || "Untitled";
    const price = parsePrice(item.price)
             || parsePrice(item.currentBid)
             || parsePrice(item.highestBid)
             || parsePrice(item.estimateLow)
             || parsePrice(item.estimate_low)
             || parsePrice(item.startingBid)
             || parsePrice(item.buyNowPrice)
             || null;
    const listingUrl = item.listing_url || item.listingUrl || item.url || null;
    const isHot = classifyHotLead(title, price);
    if (isHot) hotLeadCount++;

    const parsed = parseTitleForVehicleInfo(title);

    // If this URL already exists, do price drop tracking instead of re-inserting
    const existing = listingUrl ? existingByUrl.get(listingUrl) : null;
    if (existing) {
      if (price != null && existing.price != null) {
        const history: { price: number; seenAt: string }[] = JSON.parse(existing.priceHistory || "[]");
        const lastHistoryPrice = history.length > 0 ? history[history.length - 1].price : existing.price;

        if (price !== lastHistoryPrice) {
          history.push({ price, seenAt: new Date().toISOString() });
          const updates: any = { priceHistory: JSON.stringify(history) };

          if (price < lastHistoryPrice) {
            updates.priceDropCount = (existing.priceDropCount || 0) + 1;
            updates.lastPriceDrop = lastHistoryPrice - price;
            updates.priceDropPct = Math.round(((lastHistoryPrice - price) / lastHistoryPrice) * 100);
            updates.originalPrice = existing.originalPrice ?? (history.length > 1 ? history[0].price : lastHistoryPrice);
            log(`Price drop detected on "${title}": $${lastHistoryPrice} → $${price} (-$${updates.lastPriceDrop})`, "scraper");
          }

          priceDropUpdates.push(storage.updateLead(existing.id, updates));
        }
      }
      continue; // don't re-insert
    }

    // New lead — auto-extract VIN from text if not provided
    let vin = item.vin || null;
    if (!vin) {
      const extracted = extractVinFromText(`${title} ${item.description || ""}`);
      if (extracted) {
        vin = extracted;
        log(`VIN auto-extracted from listing text: ${vin}`, "scraper");
      }
    }

    // Pre-resolve key fields so we can stamp MMR before insert
    const resolvedYear    = item.year ? parseInt(item.year) : parsed.year;
    const resolvedMake    = item.make || parsed.make;
    const resolvedModel   = item.model || parsed.model;
    let resolvedMileageFromTitle: number | null = null;
    const resolvedMileage = (() => {
      if (item.mileage) return parseInt(String(item.mileage).replace(/[^0-9]/g, ""));
      const t = (title || "").toLowerCase();
      const kMi = t.match(/\b(\d{1,3})\s*k\s*(?:miles?|mi\b)/);
      if (kMi) { const v = parseInt(kMi[1]) * 1000; if (v >= 1000 && v <= 400000) { resolvedMileageFromTitle = v; } }
      if (!resolvedMileageFromTitle) {
        const kOnly = t.match(/\b(\d{2,3})k\b/);
        if (kOnly) { const v = parseInt(kOnly[1]) * 1000; if (v >= 10000 && v <= 400000) { resolvedMileageFromTitle = v; } }
      }
      if (!resolvedMileageFromTitle) {
        const commaMi = t.match(/\b(\d{1,3}),(\d{3})\s*(?:miles?|mi\b)?/);
        if (commaMi) { const v = parseInt(commaMi[1]) * 1000 + parseInt(commaMi[2]); if (v >= 1000 && v <= 400000) { resolvedMileageFromTitle = v; } }
      }
      if (!resolvedMileageFromTitle) {
        const plainMi = t.match(/\b(\d{4,6})\s*(?:miles?|mi\b)/);
        if (plainMi) { const v = parseInt(plainMi[1]); if (v >= 1000 && v <= 400000) { resolvedMileageFromTitle = v; } }
      }
      // No mileage found — estimate from vehicle age/segment
      if (resolvedYear) {
        const age = new Date().getFullYear() - resolvedYear;
        const estimatedVal = estimateMileage(resolvedYear, resolvedMake, resolvedModel);
        // Sanity check — if mileage from title is suspiciously low for vehicle age
        // (asking price was likely picked up as mileage by the regex)
        if (resolvedMileageFromTitle) {
          const minReasonable = age * 2000;
          if (resolvedMileageFromTitle < minReasonable && age > 3) {
            log(
              `Mileage sanity fail: ${resolvedMileageFromTitle}mi on ${age}yr old vehicle — using estimate`,
              "scraper"
            );
            return estimatedVal;
          }
          return resolvedMileageFromTitle;
        }
        return estimatedVal;
      }
      return resolvedMileageFromTitle;
    })();

    // Track whether mileage came from title regex or item.mileage (not estimated)
    // Also returns false if a title-extracted value was overridden by the sanity check
    const titleHadMileage = (() => {
      if (item.mileage) return true;
      const t = (title || "").toLowerCase();
      const matched = !!(
        t.match(/\b(\d{1,3})\s*k\s*(?:miles?|mi\b)/) ||
        t.match(/\b(\d{2,3})k\b/) ||
        t.match(/\b(\d{1,3}),(\d{3})\s*(?:miles?|mi\b)/) ||
        t.match(/\b(\d{4,6})\s*(?:miles?|mi\b)/)
      );
      // If regex matched but sanity check overrode the value, treat as estimated
      if (matched && resolvedMileageFromTitle !== null && resolvedMileage !== resolvedMileageFromTitle) {
        return false;
      }
      return matched;
    })();

    // ── Stamp MMR at time of lead (permanent snapshot for calibration) ──────
    let mmrAtTimeOfLead: number | null = null;
    let mmrRetailAtTime: number | null = null;
    let mmrConditionGrade: number | null = null;
    if (resolvedMake && resolvedModel && resolvedYear && resolvedMileage) {
      try {
        const mmrResult = calcMmrServer(
          resolvedMake, resolvedModel, resolvedYear, resolvedMileage,
          price ?? null, null,
          title ?? null,
          item.description ?? null,
          item.dealerName || item.dealer_name || item.location || null,
          null,
        );
        if (mmrResult) {
          mmrAtTimeOfLead   = mmrResult.mmr;
          mmrRetailAtTime   = mmrResult.retail;
          mmrConditionGrade = mmrResult.conditionGrade ?? null;
        }
      } catch (err) {
        // Non-fatal — lead still saves without MMR stamp
      }
    }

    // ── Stamp regional market data (VinAudit ZIP-specific) ──────────────────
    let regionalData: RegionalMarketResult | null = null;
    if (resolvedMake && resolvedModel && resolvedYear && resolvedMileage) {
      try {
        const locationText = item.dealerName || item.dealer_name || item.location || null;
        regionalData = await getRegionalMarketDataFast(
          resolvedMake, resolvedModel, resolvedYear, resolvedMileage,
          locationText, vin || null,
        );
      } catch (err) {
        // Non-fatal — lead still saves without regional data
      }
    }

    // ── Check recalls (NHTSA — free, no key required) ───────────────────────
    let recallData: any = null;
    try {
      recallData = await checkRecalls(
        vin || null, resolvedMake, resolvedModel, resolvedYear,
      );
      // Re-calc MMR impact using actual stamped MMR value
      if (recallData && mmrAtTimeOfLead && recallData.openCount > 0) {
        const { impact, impactPct } = calcRecallMmrImpact(
          recallData.openCount, recallData.criticalCount, mmrAtTimeOfLead,
        );
        recallData.mmrImpact = impact;
        recallData.impactPct = impactPct;
      }
    } catch (err) {
      // Non-fatal — lead still saves without recall data
    }

    leadsToInsert.push({
      scrapeId,
      title,
      price,
      mileage: resolvedMileage,
      year: resolvedYear,
      make: resolvedMake,
      model: resolvedModel,
      trim: item.trim || null,
      vin,
      exteriorColor: item.exterior_color || item.exteriorColor || null,
      interiorColor: item.interior_color || item.interiorColor || null,
      engine: item.engine || null,
      transmission: item.transmission || null,
      driveType: item.drive_type || item.driveType || null,
      fuelType: item.fuel_type || item.fuelType || null,
      dealerName: item.dealer_name || item.dealerName || item.location || null,
      dealerPhone: item.dealer_phone || item.dealerPhone || null,
      dealerAddress: item.dealer_address || item.dealerAddress || null,
      listingUrl,
      imageUrl: item.image_url || item.imageUrl || null,
      listingPhotos: (item.listing_photos as string[] | undefined) || extractListingPhotos(item) || [],
      source: item.source || sourceName || null,
      isHot: isHot ? 1 : 0,
      pipelineStatus: (isHot ? "New" : "Triage") as "New" | "Triage",
      motivationScore: null as number | null,
      aiReasoning: null as string | null,
      agentStatus: "Analyzing" as "Analyzing" | "Completed" | "Flagged",
      mmrAtTimeOfLead,
      mmrRetailAtTime,
      mmrConditionGrade,
      zipCode:              regionalData?.zipCode              || null,
      regionalMarketValue:  regionalData?.marketValue          || null,
      regionalRetailValue:  regionalData?.retailValue          || null,
      regionalTradeIn:      regionalData?.tradeInValue         || null,
      regionalDataSource:   regionalData?.dataSource           || null,
      regionalCompsCount:   regionalData?.compsCount           || null,
      regionalAvgDOM:       regionalData?.avgDaysOnMarket      || null,
      regionalDataFetchedAt: regionalData?.fetchedAt           || null,
      regionalConfidence:   regionalData?.confidence           || null,
      recallCount:          recallData?.totalCount      || 0,
      recallOpenCount:      recallData?.openCount       || 0,
      recallCriticalCount:  recallData?.criticalCount   || 0,
      recallCompletedCount: recallData?.completedCount  || 0,
      recallSummary:        recallData?.recalls ? JSON.stringify(recallData.recalls.slice(0, 10)) : null,
      recallCheckedAt:      recallData?.checkedAt       || null,
      recallCheckSource:    recallData?.source          || null,
      hasCriticalRecall:    recallData?.hasCritical ? 1 : 0,
      recallMmrImpact:      recallData?.mmrImpact       || 0,
      mileageEstimated:     (resolvedMileage !== null && !titleHadMileage) ? 1 : 0,
      estimatedMileage:     (resolvedMileage !== null && !titleHadMileage) ? resolvedMileage : null,
    });
  }

  // Flush price drop updates
  if (priceDropUpdates.length > 0) {
    await Promise.all(priceDropUpdates);
    log(`Updated ${priceDropUpdates.length} existing leads with price change data`, "scraper");
  }

  const insertedLeads = await storage.createLeads(leadsToInsert);

  for (const lead of insertedLeads) {
    const priceStr = lead.price ? `$${lead.price.toLocaleString()}` : "N/A";
    const auditMsg = `Received lead: ${lead.title} (${priceStr})`;
    await storage.createAuditLog({ message: auditMsg, level: "Info" });
    broadcastToClients({
      type: "audit_log",
      message: auditMsg,
      level: "Info",
      timestamp: new Date().toISOString(),
    });
  }

  const existingScrape = await storage.getScrapeById(scrapeId);
  const prevHot = existingScrape?.hotLeadsFound || 0;
  const prevTotal = existingScrape?.totalListings || 0;
  await storage.updateScrape(scrapeId, {
    hotLeadsFound: prevHot + hotLeadCount,
    totalListings: prevTotal + leadsToInsert.length,
  });

  return { insertedLeads, hotLeadCount };
}

async function checkWatchlistMatches(scrapeId: number, insertedLeads: any[]) {
  try {
    const activeItems = await storage.getActiveWatchlistItems();
    if (activeItems.length === 0) return;

    for (const item of activeItems) {
      const matches = insertedLeads.filter((lead) => {
        if (item.make && lead.make && !lead.make.toLowerCase().includes(item.make.toLowerCase())) return false;
        if (item.model && lead.model && !lead.model.toLowerCase().includes(item.model.toLowerCase())) return false;
        if (item.yearMin && lead.year && lead.year < item.yearMin) return false;
        if (item.yearMax && lead.year && lead.year > item.yearMax) return false;
        if (item.mileageMax && lead.mileage && lead.mileage > item.mileageMax) return false;
        if (item.priceMax && lead.price && lead.price > item.priceMax) return false;
        if (item.minDealScore && lead.dealScore && lead.dealScore < item.minDealScore) return false;
        return true;
      });

      if (matches.length > 0) {
        await storage.updateWatchlistItem(item.id, {
          lastTriggered: new Date().toISOString(),
          triggerCount: (item.triggerCount || 0) + 1,
        });
        const alertMsg = `🔔 Watchlist alert: "${item.name}" — ${matches.length} match${matches.length > 1 ? "es" : ""} found in scrape #${scrapeId}`;
        log(alertMsg, "watchlist");
        await storage.createAuditLog({ message: alertMsg, level: "Success" });
        broadcastToClients({
          type: "audit_log",
          message: alertMsg,
          level: "Success",
          timestamp: new Date().toISOString(),
        });
      }
    }
  } catch (err: any) {
    log(`Watchlist check error: ${err.message}`, "watchlist");
  }
}

const AREA_ZIP_MAP: Record<string, string> = {
  "lakeland": "33801", "tampa": "33602", "orlando": "32801", "miami": "33101",
  "jacksonville": "32099", "tallahassee": "32301", "fort lauderdale": "33301",
  "st petersburg": "33701", "gainesville": "32601", "sarasota": "34236",
  "naples": "34102", "pensacola": "32501", "daytona beach": "32114",
  "ocala": "34471", "clearwater": "33755", "kissimmee": "34741",
  "atlanta": "30301", "houston": "77001", "dallas": "75201", "austin": "78701",
  "san antonio": "78201", "phoenix": "85001", "los angeles": "90001",
  "san diego": "92101", "denver": "80201", "seattle": "98101",
  "portland": "97201", "nashville": "37201", "charlotte": "28201",
  "raleigh": "27601", "columbus": "43085", "detroit": "48201",
  "chicago": "60601", "new york": "10001", "boston": "02101",
  "philadelphia": "19101", "las vegas": "89101", "memphis": "38101",
  "new orleans": "70112", "kansas city": "64101", "indianapolis": "46201",
  "milwaukee": "53201", "minneapolis": "55401", "st louis": "63101",
  "cleveland": "44101", "pittsburgh": "15201", "cincinnati": "45201",
  "san francisco": "94101", "sacramento": "95814", "richmond": "23219",
  "baltimore": "21201", "salt lake city": "84101", "oklahoma city": "73101",
  "louisville": "40201", "birmingham": "35201", "charleston": "29401",
};

async function getZipCodeForArea(area: string): Promise<string> {
  const cityName = area.toLowerCase().replace(/,.*$/, "").trim();
  if (AREA_ZIP_MAP[cityName]) {
    return AREA_ZIP_MAP[cityName];
  }
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${encodeURIComponent(area.replace(/,\s*/, "/"))}`);
    if (res.ok) {
      const data = await res.json();
      if (data.places && data.places[0]) {
        return data.places[0]["post code"];
      }
    }
  } catch {}
  const zipMatch = area.match(/\b(\d{5})\b/);
  if (zipMatch) return zipMatch[1];
  return "33801";
}

const DEFAULT_HIBID_KEYWORDS = ["Lexus", "Toyota", "Clean Title", "No Reserve"];
const DEFAULT_OFFERUP_MIN_PRICE = 500;
const DEFAULT_OFFERUP_MAX_PRICE = 15000;

async function runDirectApifyScrape(
  scrapeId: number,
  area: string,
  radius: number,
  sources: string[],
  options?: {
    hibidKeywords?: string[];
    offerupMinPrice?: number;
    offerupMaxPrice?: number;
  }
) {
  try {
    if (!process.env.APIFY_API_TOKEN) {
      throw new Error("APIFY_API_TOKEN is not configured");
    }

    const { ApifyClient } = await import("apify-client");
    const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

    let allLeads: any[] = [];

    if (sources.includes("craigslist")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching Craigslist in ${area} (${radius} mi radius)...`,
        logType: "searching",
        status: "running",
      });

      try {
        const areaSlug = area.toLowerCase().replace(/,.*$/, "").trim().replace(/\s+/g, "").replace(/[^a-z]/g, "");
        const postalCode = await getZipCodeForArea(area);
        const searchUrl = `https://${areaSlug}.craigslist.org/search/cto?search_distance=${radius}&postal=${postalCode}`;

        const input = {
          startUrls: [{ url: searchUrl }],
          pageFunction: `async function pageFunction(context) {
            const { $, request } = context;
            const results = [];
            const seenTitles = new Set();
            const pageUrl = request.url || '';
            const isCarPage = pageUrl.includes('/cto') || pageUrl.includes('/cta') || pageUrl.includes('cars') || pageUrl.includes('auto');
            if (!isCarPage) return results;
            $('li.cl-static-search-result, li.cl-search-result, .result-row, .cl-search-result-item, li[data-pid]').each((i, el) => {
              if (results.length >= 50) return false;
              const $el = $(el);
              const title = ($el.find('.titlestring').text() || $el.find('.posting-title .label').text() || $el.find('.result-title').text() || $el.find('a .label').text() || $el.find('a').first().text()).trim();
              const price = ($el.find('.priceinfo').text() || $el.find('.result-price').text() || $el.find('.price').text()).trim();
              const link = $el.find('a').attr('href') || '';
              const location = ($el.find('.meta .subreddit').text() || $el.find('.result-hood').text() || $el.find('.meta').text() || $el.find('.location').text()).trim();
              if (!title || title.length < 4 || seenTitles.has(title)) return;
              const lower = title.toLowerCase();
              const junkWords = ['wanted', 'looking for', 'iso ', 'in search of', 'wtb', 'will buy', 'hiring', 'job', 'room for rent', 'apartment', 'house for', 'land for'];
              if (junkWords.some(w => lower.includes(w))) return;
              seenTitles.add(title);
              const imgEl = $el.find('img').first();
              const imgSrc = imgEl.attr('src') || imgEl.attr('data-src') || imgEl.attr('srcset')?.split(' ')[0] || null;
              const thumbUrl = imgSrc && imgSrc.startsWith('http') ? imgSrc.replace(/_\d+x\d+\./, '_600x450.') : null;
              results.push({
                title,
                price: price || 'No price listed',
                url: link.startsWith('http') ? link : request.url.split('/search')[0] + link,
                location: location || '${area}',
                source: 'craigslist',
                image: thumbUrl,
                images: thumbUrl ? [thumbUrl] : [],
              });
            });
            return results;
          }`,
          maxPagesPerCrawl: 3,
          maxConcurrency: 1,
        };

        log(`Starting Craigslist Apify scrape for ${area}...`, "scraper");
        const run = await client.actor("apify/cheerio-scraper").call(input, { waitSecs: 120 });
        const { items } = await client.dataset(run.defaultDatasetId).listItems();

        for (const item of items) {
          if (Array.isArray(item)) {
            allLeads.push(...item.map((l: any) => ({ ...l, source: "craigslist" })));
          } else if (item.title) {
            allLeads.push({ ...item, source: "craigslist" });
          }
        }

        log(`Craigslist scrape returned ${allLeads.length} listings`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Craigslist: found ${allLeads.length} listings in ${area}`,
          logType: "info",
          status: "running",
        });
      } catch (clErr: any) {
        log(`Craigslist scrape error: ${clErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Craigslist scrape error: ${clErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (sources.includes("facebook")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching Facebook Marketplace in ${area}...`,
        logType: "searching",
        status: "running",
      });

      try {
        const citySlug = area.toLowerCase().replace(/,.*$/, "").trim().replace(/\s+/g, "-");
        const fbSearchUrl = `https://www.facebook.com/marketplace/${citySlug}/vehicles?sortBy=creation_time_descend`;
        const fbInput = {
          startUrls: [{ url: fbSearchUrl }],
          maxItems: 50,
        };

        log(`Starting Facebook Marketplace Apify scrape for ${area} with URL: ${fbSearchUrl}`, "scraper");
        const fbRun = await client.actor("apify/facebook-marketplace-scraper").call(fbInput, { waitSecs: 120 });
        const { items: fbItems } = await client.dataset(fbRun.defaultDatasetId).listItems();

        const fbLeads = fbItems.map((item: any) => ({
          title: item.title || item.name || "Untitled",
          price: item.price || item.salePrice || null,
          url: item.url || item.link || null,
          listing_url: item.url || item.link || null,
          image_url: item.image || item.imageUrl || item.thumbnail || null,
          listing_photos: extractListingPhotos(item),
          location: item.location || item.sellerLocation || area,
          source: "facebook",
        }));

        allLeads.push(...fbLeads);

        log(`Facebook Marketplace scrape returned ${fbLeads.length} listings`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Facebook Marketplace: found ${fbLeads.length} listings in ${area}`,
          logType: "info",
          status: "running",
        });
      } catch (fbErr: any) {
        log(`Facebook Marketplace scrape error: ${fbErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Facebook Marketplace scrape error: ${fbErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (sources.includes("reddit")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching Reddit for car listings in ${area}...`,
        logType: "searching",
        status: "running",
      });

      try {
        const cityName = area.replace(/,.*$/, "").trim();
        const redditInput = {
          searches: [
            `${cityName} car for sale`,
            `${cityName} selling car`,
            `${cityName} vehicle for sale`,
          ],
          maxItems: 50,
          maxPostCount: 30,
          sort: "New",
          time: "month",
          proxy: {
            useApifyProxy: true,
          },
        };

        log(`Starting Reddit Apify scrape for ${area}...`, "scraper");
        const redditRun = await client.actor("trudax/reddit-scraper").call(redditInput, { waitSecs: 120 });
        const { items: redditItems } = await client.dataset(redditRun.defaultDatasetId).listItems();

        const redditLeads = redditItems
          .filter((item: any) => {
            const text = ((item.title || "") + " " + (item.body || item.selftext || "")).toLowerCase();
            return text.includes("sale") || text.includes("sell") || text.includes("$") || text.includes("obo") || text.includes("price");
          })
          .map((item: any) => {
            const bodyText = (item.body || item.selftext || "").substring(0, 500);
            const priceMatch = bodyText.match(/\$[\d,]+/);
            const postUrl = item.permalink ? `https://www.reddit.com${item.permalink}` : (item.url || null);

            return {
              title: item.title || "Untitled",
              price: priceMatch ? priceMatch[0] : null,
              url: postUrl,
              listing_url: postUrl,
              image_url: item.thumbnail && item.thumbnail !== "self" && item.thumbnail !== "default" ? item.thumbnail : null,
              listing_photos: extractListingPhotos(item),
              location: item.subreddit ? `r/${item.subreddit}` : area,
              source: "reddit",
            };
          });

        allLeads.push(...redditLeads);

        log(`Reddit scrape returned ${redditLeads.length} listings`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Reddit: found ${redditLeads.length} listings related to ${area}`,
          logType: "info",
          status: "running",
        });
      } catch (redditErr: any) {
        log(`Reddit scrape error: ${redditErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Reddit scrape error: ${redditErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (sources.includes("offerup")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching OfferUp in ${area}...`,
        logType: "searching",
        status: "running",
      });

      try {
        const offerupInput = {
          query: "car for sale",
          zipCode: await getZipCodeForArea(area),
          fetchDetails: false,
          proxyConfiguration: {
            useApifyProxy: true,
            apifyProxyGroups: ["RESIDENTIAL"],
          },
        };

        log(`Starting OfferUp Apify scrape for ${area}...`, "scraper");
        const offerupRun = await client.actor("igolaizola/offerup-scraper").call(offerupInput, { waitSecs: 120 });
        const { items: offerupItems } = await client.dataset(offerupRun.defaultDatasetId).listItems();

        const ouMinPrice = options?.offerupMinPrice ?? DEFAULT_OFFERUP_MIN_PRICE;
        const ouMaxPrice = options?.offerupMaxPrice ?? DEFAULT_OFFERUP_MAX_PRICE;

        const offerupLeads = offerupItems
          .map((item: any) => ({
            title: item.title || item.name || "Untitled",
            price: parsePrice(item.price || item.amount),
            url: item.url || item.listingUrl || (item.id ? `https://offerup.com/item/detail/${item.id}` : null),
            listing_url: item.url || item.listingUrl || (item.id ? `https://offerup.com/item/detail/${item.id}` : null),
            image_url: item.image || item.imageUrl || item.photo || (item.images && item.images[0]) || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.locationName || area,
            source: "offerup",
          }))
          .filter((item: any) => {
            const p = item.price;
            if (p == null || p <= 0) return false;
            return p >= ouMinPrice && p <= ouMaxPrice;
          });

        allLeads.push(...offerupLeads);

        const filteredOut = offerupItems.length - offerupLeads.length;
        log(`OfferUp scrape: ${offerupItems.length} raw, ${offerupLeads.length} in $${ouMinPrice}–$${ouMaxPrice} range (${filteredOut} filtered out)`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `OfferUp: found ${offerupLeads.length} listings $${ouMinPrice.toLocaleString()}–$${ouMaxPrice.toLocaleString()} in ${area}`,
          logType: "info",
          status: "running",
        });
      } catch (offerupErr: any) {
        log(`OfferUp scrape error: ${offerupErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `OfferUp scrape error: ${offerupErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (sources.includes("hibid")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching HiBid auctions in ${area}...`,
        logType: "searching",
        status: "running",
      });

      try {
        const hibidKeywords = options?.hibidKeywords?.length
          ? options.hibidKeywords
          : DEFAULT_HIBID_KEYWORDS;

        log(`Starting HiBid Apify scrape for ${area} with keywords: ${hibidKeywords.join(", ")}...`, "scraper");

        const allHibidItems: any[] = [];
        const seenHibidUrls = new Set<string>();

        for (const keyword of hibidKeywords) {
          broadcastToClients({
            type: "scrape_update",
            scrapeId,
            message: `HiBid: searching keyword "${keyword}"...`,
            logType: "searching",
            status: "running",
          });
          try {
            const hibidInput = {
              keyword,
              startUrls: [{ url: "https://hibid.com/lots/40010/cars-and-vehicles/cars" }],
              maxPages: 3,
            };
            const hibidRun = await client.actor("lexis-solutions/hibid-com-scraper").call(hibidInput, { waitSecs: 120 });
            const { items } = await client.dataset(hibidRun.defaultDatasetId).listItems();
            for (const item of items) {
              const key = String(item.url || item.lotUrl || item.title || JSON.stringify(item).slice(0, 80));
              if (!seenHibidUrls.has(key)) {
                seenHibidUrls.add(key);
                allHibidItems.push(item);
              }
            }
            log(`HiBid keyword "${keyword}": ${items.length} raw results`, "scraper");
          } catch (kwErr: any) {
            log(`HiBid keyword "${keyword}" failed: ${kwErr.message}`, "scraper");
          }
        }

        const hibidItems = allHibidItems;

        const hibidLeads = hibidItems
          .filter((item: any) => {
            const hasBid = item.currentBid || item.highBid;
            const price = parseFloat(String(item.currentBid || item.highBid || item.price || 0));
            if (!hasBid && price <= 0) return false;
            return true;
          })
          .map((item: any) => ({
            title: item.title || item.name || item.lotTitle || item.itemName || "Untitled",
            price: item.currentBid || item.highBid || item.price || item.startingBid || null,
            url: item.url || item.lotUrl || item.link || null,
            listing_url: item.url || item.lotUrl || item.link || null,
            image_url: item.image || item.imageUrl || item.primaryImage || item.thumbnailUrl || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.auctionLocation || (item.auctionInfo && item.auctionInfo.Location) || area,
            source: "hibid",
            dealerName: item.companyName || item.auctioneerName || (item.auctionInfo && item.auctionInfo.Auctioneer) || null,
          }));

        allLeads.push(...hibidLeads);

        const auctionCompsToStore = hibidItems
          .filter((item: any) => {
            const status = (item.status || item.lotStatus || "").toLowerCase();
            return status.includes("sold") || status.includes("closed") || status.includes("ended");
          })
          .map((item: any) => {
            const title = item.title || item.name || item.lotTitle || "Untitled";
            const parsed = parseVehicleTitle(title);
            return {
              source: "hibid" as string,
              title,
              year: item.year || parsed.year || null,
              make: item.make || parsed.make || null,
              model: item.model || parsed.model || null,
              soldPrice: parsePrice(item.soldPrice || item.highBid || item.currentBid || item.price),
              auctionDate: item.saleDate || item.endDate || (item.auctionInfo && item.auctionInfo["Date(s)"]) || null,
              auctionHouse: item.companyName || item.auctioneerName || null,
              location: item.location || item.auctionLocation || area,
              imageUrl: item.image || item.imageUrl || item.primaryImage || null,
              listingUrl: item.url || item.lotUrl || null,
              lotNumber: item.lotNumber || item.lotNum || null,
              bidCount: item.bidCount || null,
              buyerPremium: item.buyerPremium || (item.auctionInfo && item.auctionInfo["Buyer Premium"]) || null,
              status: "sold" as string,
            };
          });

        if (auctionCompsToStore.length > 0) {
          await storage.createAuctionComps(auctionCompsToStore);
          log(`Stored ${auctionCompsToStore.length} HiBid sold auction comps`, "scraper");
        }

        log(`HiBid scrape returned ${hibidLeads.length} listings`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `HiBid: found ${hibidLeads.length} auction listings (${auctionCompsToStore.length} completed sales stored)`,
          logType: "info",
          status: "running",
        });
      } catch (hibidErr: any) {
        log(`HiBid scrape error: ${hibidErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `HiBid scrape error: ${hibidErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (sources.includes("carsandbids")) {
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Searching Cars & Bids auctions...`,
        logType: "searching",
        status: "running",
      });

      try {
        const cabInput = {
          urls: [{ url: "https://carsandbids.com/" }],
          onlyLiveAuctions: false,
          maxNumberOfResults: 30,
        };

        log(`Starting Cars & Bids Apify scrape...`, "scraper");
        const cabRun = await client.actor("ivanvs/cars-and-bids-scraper").call(cabInput, { waitSecs: 120 });
        const { items: cabItems } = await client.dataset(cabRun.defaultDatasetId).listItems();

        const cabActiveLeads = cabItems
          .filter((item: any) => {
            const status = (item.status || item.auctionStatus || "").toLowerCase();
            return !status.includes("sold") && !status.includes("ended") && !status.includes("closed");
          })
          .map((item: any) => ({
            title: item.title || item.name || item.carTitle || "Untitled",
            // currentBid/highestBid = live bids; estimate fields = pre-bid reserve range (always published on C&B)
            price: item.currentBid
                || item.price
                || item.highestBid
                || item.estimateLow
                || item.estimate_low
                || item.lowEstimate
                || item.startingBid
                || item.starting_bid
                || null,
            estimateLow:  item.estimateLow  || item.estimate_low  || null,
            estimateHigh: item.estimateHigh || item.estimate_high || null,
            url: item.url || item.auctionUrl || item.link || null,
            listing_url: item.url || item.auctionUrl || item.link || null,
            image_url: item.image || item.imageUrl || item.thumbnailUrl || item.mainImage || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.sellerLocation || area,
            source: "carsandbids",
          }));

        allLeads.push(...cabActiveLeads);

        const cabComps = cabItems
          .filter((item: any) => {
            const status = (item.status || item.auctionStatus || "").toLowerCase();
            return status.includes("sold") || status.includes("ended") || status.includes("closed");
          })
          .map((item: any) => ({
            source: "carsandbids" as string,
            title: item.title || item.name || item.carTitle || "Untitled",
            soldPrice: parsePrice(item.soldPrice || item.currentBid || item.highestBid || item.price),
            auctionDate: item.endDate || item.soldDate || item.auctionEndDate || null,
            auctionHouse: "Cars & Bids",
            location: item.location || item.sellerLocation || "",
            imageUrl: item.image || item.imageUrl || item.thumbnailUrl || null,
            listingUrl: item.url || item.auctionUrl || null,
            lotNumber: null,
            bidCount: item.bidCount || item.numberOfBids || null,
            buyerPremium: item.buyerPremium || null,
            status: "sold" as string,
          }));

        if (cabComps.length > 0) {
          await storage.createAuctionComps(cabComps);
          log(`Stored ${cabComps.length} Cars & Bids sold auction comps`, "scraper");
        }

        log(`Cars & Bids scrape returned ${cabActiveLeads.length} active + ${cabComps.length} completed`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Cars & Bids: ${cabActiveLeads.length} active auctions, ${cabComps.length} completed sales stored`,
          logType: "info",
          status: "running",
        });
      } catch (cabErr: any) {
        log(`Cars & Bids scrape error: ${cabErr.message}`, "scraper");
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Cars & Bids error: ${cabErr.message}`,
          logType: "warning",
          status: "running",
        });
      }
    }

    if (allLeads.length === 0) {
      await storage.updateScrape(scrapeId, { status: "completed" });
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Scrape complete. No listings found in ${area}.`,
        logType: "warning",
        status: "completed",
      });
      return;
    }

    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Processing ${allLeads.length} total listings...`,
      logType: "info",
      status: "running",
    });

    const { insertedLeads, hotLeadCount } = await processIncomingLeads(allLeads, scrapeId, null);

    checkWatchlistMatches(scrapeId, insertedLeads).catch(() => {});

    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Found ${insertedLeads.length} listings (${hotLeadCount} HOT leads). Starting AI analysis...`,
      logType: "info",
      status: "running",
    });

    if (process.env.OPENAI_API_KEY) {
      const leadsForAi = insertedLeads.filter(l => l.motivationScore == null);
      if (leadsForAi.length > 0) {
        await runBackgroundAiAnalysis(leadsForAi, scrapeId, hotLeadCount);
      } else {
        await storage.updateScrape(scrapeId, { status: "completed" });
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Scrape complete! Found ${hotLeadCount} HOT leads from ${insertedLeads.length} total listings.`,
          logType: "success",
          status: "completed",
          hotLeads: hotLeadCount,
        });
      }
    } else {
      await storage.updateScrape(scrapeId, { status: "completed" });
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `Scrape complete! Found ${hotLeadCount} HOT leads from ${insertedLeads.length} total listings. (AI analysis skipped - no API key)`,
        logType: "success",
        status: "completed",
        hotLeads: hotLeadCount,
      });
    }
  } catch (error: any) {
    log(`Scrape failed: ${error.message}`, "scraper");
    await storage.updateScrape(scrapeId, { status: "failed" });
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Scrape failed: ${error.message}`,
      logType: "warning",
      status: "failed",
    });
  }
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });

  wss.on("connection", (ws) => {
    connectedClients.add(ws);
    ws.on("close", () => {
      connectedClients.delete(ws);
    });
  });

  app.get("/api/scrapes", async (_req, res) => {
    try {
      const scrapeList = await storage.getScrapes();
      res.json(scrapeList);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/scrapes/:id/leads", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      const leadsList = await storage.getLeadsByScrapeId(scrapeId);
      res.json(leadsList);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/scrapes/:id/stop", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      const scrape = await storage.getScrapeById(scrapeId);
      if (!scrape) {
        res.status(404).json({ message: "Scrape not found" });
        return;
      }
      const leads = await storage.getLeadsByScrapeId(scrapeId);
      const hotCount = leads.filter((l) => l.isHot).length;
      await storage.updateScrape(scrapeId, {
        status: "completed",
        totalListings: leads.length,
        hotLeadsFound: hotCount,
      });
      res.json({ success: true, totalListings: leads.length, hotLeadsFound: hotCount });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/scrapes/:id", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      await storage.deleteScrape(scrapeId);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/scrapes/launch", async (req, res) => {
    try {
      const parsed = insertScrapeSchema.pick({ targetArea: true, searchRadius: true }).parse(req.body);
      const requestedSources: string[] = Array.isArray(req.body.sources) ? req.body.sources : ["craigslist"];
      const sourcesStr = requestedSources.join(",");

      // Scraper manager options
      const hibidKeywordsRaw: string = req.body.hibidKeywords || "";
      const hibidKeywords: string[] = hibidKeywordsRaw
        .split(",")
        .map((k: string) => k.trim())
        .filter(Boolean);
      const offerupMinPrice: number = parseInt(req.body.offerupMinPrice) || DEFAULT_OFFERUP_MIN_PRICE;
      const offerupMaxPrice: number = parseInt(req.body.offerupMaxPrice) || DEFAULT_OFFERUP_MAX_PRICE;
      const scrapeOptions = {
        hibidKeywords: hibidKeywords.length ? hibidKeywords : undefined,
        offerupMinPrice,
        offerupMaxPrice,
      };

      if (!process.env.APIFY_API_TOKEN) {
        res.status(400).json({ message: "APIFY_API_TOKEN is not configured. Add it as a secret to enable scraping." });
        return;
      }

      const scrape = await storage.createScrape({
        targetArea: parsed.targetArea,
        searchRadius: parsed.searchRadius,
        performedBy: "system",
        status: "running",
        hotLeadsFound: 0,
        totalListings: 0,
        sources: sourcesStr,
      });

      log(`Launching direct Apify scrape ${scrape.id}: ${parsed.targetArea} [${sourcesStr}]`, "scraper");

      broadcastToClients({
        type: "scrape_update",
        scrapeId: scrape.id,
        message: `Launching scraper for ${parsed.targetArea} (${parsed.searchRadius} mi)...`,
        logType: "searching",
        status: "running",
      });

      runDirectApifyScrape(scrape.id, parsed.targetArea, parsed.searchRadius, requestedSources, scrapeOptions);

      res.json({ scrapeId: scrape.id });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });


  const getConditionLabel = (g: number): string => {
    if (g <= 1.0) return "Rough — significant mechanical/cosmetic issues, may not pass inspection";
    if (g <= 1.5) return "Rough to Below Average — major wear, significant reconditioning needed";
    if (g <= 2.0) return "Below Average — noticeable wear, minor mechanical issues, cosmetic damage";
    if (g <= 2.5) return "Below Average to Average — moderate wear, some cosmetic/mechanical concerns";
    if (g <= 3.0) return "Average — normal wear for age/miles, runs and drives, no major issues";
    if (g <= 3.5) return "Average to Clean — slightly above average, minor wear only";
    if (g <= 4.0) return "Clean — above average condition, well maintained, minimal wear";
    if (g <= 4.5) return "Clean to Outstanding — very well maintained, near-excellent condition";
    return "Outstanding — exceptional condition, like new, no visible wear";
  };

  const getConditionAdjustment = (g: number): string => {
    if (g <= 1.0) return "Deduct 36-42% from baseline wholesale value. Bottom-dollar auction vehicle.";
    if (g < 2.0) {
      const pctLow = Math.round(36 - (g - 1.0) * (36 - 22));
      const pctHigh = Math.round(42 - (g - 1.0) * (42 - 28));
      return `Deduct ${pctLow}-${pctHigh}% from baseline wholesale value. Condition ${g}/5 means significant reconditioning cost.`;
    }
    if (g <= 2.0) return "Deduct 22-28% from baseline wholesale value. Below-average condition.";
    if (g < 3.0) {
      const pctLow = Math.round(22 - (g - 2.0) * 22);
      const pctHigh = Math.round(28 - (g - 2.0) * 28);
      if (pctLow <= 0) return "Approximately baseline wholesale value with minimal deduction.";
      return `Deduct ${pctLow}-${pctHigh}% from baseline wholesale value. Condition ${g}/5 is between below-average and average.`;
    }
    if (g <= 3.0) return "Use baseline wholesale value (no condition adjustment). This is the standard MMR grade 3.0 value.";
    if (g < 4.0) {
      const pctLow = Math.round((g - 3.0) * 8);
      const pctHigh = Math.round((g - 3.0) * 14);
      if (pctLow <= 0) return "Approximately baseline wholesale value with minimal premium.";
      return `Add ${pctLow}-${pctHigh}% to baseline wholesale value. Condition ${g}/5 is above average.`;
    }
    if (g <= 4.0) return "Add 4-8% to baseline wholesale value. Clean, well-maintained.";
    if (g < 5.0) {
      const pctLow = Math.round(4 + (g - 4.0) * (14 - 4));
      const pctHigh = Math.round(8 + (g - 4.0) * (18 - 8));
      return `Add ${pctLow}-${pctHigh}% to baseline wholesale value. Condition ${g}/5 is excellent.`;
    }
    return "Add 10-18% to baseline wholesale value. Exceptional condition commands top premium.";
  };

  app.post("/api/vin/classic-decode", async (req, res) => {
    try {
      const { vin, year, make } = req.body;
      if (!vin || typeof vin !== "string") {
        res.status(400).json({ message: "VIN is required" });
        return;
      }
      const cleaned = vin.trim().toUpperCase();
      if (cleaned.length < 5 || cleaned.length > 17) {
        res.status(400).json({ message: "Classic VIN must be 5-17 characters" });
        return;
      }

      const openaiKey = process.env.OPENAI_API_KEY;
      if (!openaiKey) {
        res.status(500).json({ message: "OpenAI API key not configured for classic VIN decoding" });
        return;
      }

      log(`Classic VIN Decode: ${cleaned} (year hint: ${year || "none"}, make hint: ${make || "none"})`, "vin");

      const OpenAI = (await import("openai")).default;
      const openai = new OpenAI({ apiKey: openaiKey });

      const prompt = `You are an expert classic car VIN decoder with deep knowledge of pre-1981 VIN structures for all American, European, and Japanese manufacturers.

Decode this classic VIN: ${cleaned}
${year ? `Year hint from user: ${year}` : ""}
${make ? `Make hint from user: ${make}` : ""}

Classic VINs (pre-1981) are typically 5-13 characters and follow manufacturer-specific encoding schemes. Each position has meaning for the factory, body style, engine, trim level, and sequence.

Analyze each character/position of this VIN and decode what you can determine. Be especially attentive to:
- Whether trim/engine codes indicate a high-value variant (e.g., SS, R/T, Boss, Hemi, LS6, Z28, Mach 1, GT, Shelby)
- Whether the VIN indicates a base model vs. performance model
- Factory of origin
- Body style (coupe, convertible, sedan, fastback, etc.)
- Engine displacement and type if encoded
- Any red flags or mismatches between what the VIN says and common clone/fake patterns

Return a JSON response:
{
  "success": true,
  "year": "<decoded year or best estimate>",
  "make": "<manufacturer>",
  "model": "<model name>",
  "trim": "<trim/package if decodable, e.g. SS, R/T, GT, Boss 302>",
  "bodyStyle": "<body style if decodable>",
  "engineCode": "<engine code from VIN if present>",
  "engineDescription": "<what engine the code indicates, e.g. 396ci V8, 440 Six Pack>",
  "factoryCode": "<assembly plant if decodable>",
  "sequenceNumber": "<production sequence if present>",
  "isPerformanceModel": <true/false - whether VIN indicates a genuine performance/special model>,
  "decodingNotes": "<2-3 sentences explaining what each VIN position means and any important findings>",
  "warnings": [<array of warning strings, e.g. "VIN indicates base model, not the R/T the seller may claim", "Common clone target - verify with Protect-O-Plate or fender tag">],
  "confidence": <1-100 how confident you are in this decode>
}

If the VIN is a standard 17-character modern VIN, note that and decode it normally.
Return ONLY valid JSON.`;

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 1200,
      });

      const content = response.choices[0]?.message?.content || "";
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(500).json({ message: "Failed to parse classic VIN decode response" });
        return;
      }

      const decoded = JSON.parse(jsonMatch[0]);
      log(`Classic VIN decoded: ${cleaned} -> ${decoded.year} ${decoded.make} ${decoded.model} ${decoded.trim || ""} (confidence: ${decoded.confidence}%)`, "vin");

      res.json(decoded);
    } catch (error: any) {
      log(`Classic VIN decode error: ${error.message}`, "vin");
      res.status(500).json({ message: `Classic VIN decode failed: ${error.message}` });
    }
  });

  app.post("/api/vin/decode", async (req, res) => {
    try {
      const { vin, mileage, conditionGrade, vehicleHistory } = req.body;
      if (!vin || typeof vin !== "string") {
        res.status(400).json({ message: "VIN is required" });
        return;
      }
      const actualMileage = mileage && typeof mileage === "number" && mileage > 0 ? mileage : null;
      const grade = conditionGrade && typeof conditionGrade === "number" && conditionGrade >= 1 && conditionGrade <= 5 ? Math.round(conditionGrade * 10) / 10 : 3;

      const history = vehicleHistory && typeof vehicleHistory === "object" ? vehicleHistory : null;
      const histOwners = history?.owners && typeof history.owners === "number" ? history.owners : 1;
      const histAccidents = history?.accidents && typeof history.accidents === "number" ? history.accidents : 0;
      const histTitleStatus = history?.titleStatus && typeof history.titleStatus === "string" ? history.titleStatus : "clean";
      const histFrameDamage = !!history?.frameDamage;
      const histAirbagDeploy = !!history?.airbagDeploy;
      const histFloodDamage = !!history?.floodDamage;

      const cleaned = vin.trim().toUpperCase();
      const vinRegex = /^[A-HJ-NPR-Z0-9]{17}$/;
      if (!vinRegex.test(cleaned)) {
        res.status(400).json({ message: "Invalid VIN - Please check and try again" });
        return;
      }

      const rawWebhookUrl = await storage.getSetting("vin_decoder_webhook_url");
      const n8nWebhookUrl = rawWebhookUrl && rawWebhookUrl.trim() ? rawWebhookUrl.trim() : null;

      let data: any = null;

      if (n8nWebhookUrl) {
        log(`Decoding VIN: ${cleaned} via n8n: ${n8nWebhookUrl}`, "vin");
        try {
          const n8nResponse = await fetch(n8nWebhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ vin: cleaned }),
          });
          if (!n8nResponse.ok) {
            throw new Error(`n8n responded with status ${n8nResponse.status}`);
          }
          const rawData = await n8nResponse.json();
          data = rawData;
          if (data.Results && Array.isArray(data.Results) && data.Results.length > 0) {
            data = data.Results[0];
          }
          if (Array.isArray(data) && data.length > 0) {
            const firstItem = data[0];
            if (firstItem.Results && Array.isArray(firstItem.Results)) {
              data = firstItem.Results[0];
            } else {
              data = firstItem;
            }
          }
          log(`VIN decoded via n8n for ${cleaned}`, "vin");
        } catch (n8nErr: any) {
          log(`n8n VIN decode failed (${n8nErr.message}), falling back to NHTSA direct`, "vin");
          data = null;
        }
      }

      if (!data) {
        log(`Decoding VIN: ${cleaned} via NHTSA vPIC DecodeVinValuesExtended API`, "vin");
        try {
          const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${cleaned}?format=json`;
          const nhtsaResponse = await fetch(nhtsaUrl, {
            headers: { "User-Agent": "LeadHunter/1.0", "Accept": "application/json" },
          });
          if (nhtsaResponse.ok) {
            const nhtsaText = await nhtsaResponse.text();
            if (nhtsaText.startsWith("{")) {
              const nhtsaData = JSON.parse(nhtsaText);
              if (nhtsaData.Results && Array.isArray(nhtsaData.Results) && nhtsaData.Results.length > 0) {
                data = nhtsaData.Results[0];
              }
            }
          }
        } catch (nhtsaErr: any) {
          log(`NHTSA API unavailable, falling back to AI decode: ${nhtsaErr.message}`, "vin");
        }
      }

      if (!data) {
        log(`Falling back to AI VIN decode for: ${cleaned}`, "vin");
        const openaiKey = process.env.OPENAI_API_KEY;
        if (openaiKey) {
          try {
            const OpenAI = (await import("openai")).default;
            const openai = new OpenAI({ apiKey: openaiKey });
            const decodeRes = await openai.chat.completions.create({
              model: "gpt-4o-mini",
              messages: [{ role: "user", content: `Decode this VIN: ${cleaned}. Return JSON with keys: Make, Model, ModelYear, Trim, BodyClass, EngineModel, FuelTypePrimary, EngineCylinders, DisplacementL, TransmissionStyle, DriveType. Use empty string for unknown fields.` }],
              temperature: 0.2,
              max_tokens: 300,
              response_format: { type: "json_object" },
            });
            const content = decodeRes.choices[0]?.message?.content;
            if (content) {
              data = JSON.parse(content);
            }
          } catch (aiErr: any) {
            log(`AI VIN decode error: ${aiErr.message}`, "vin");
          }
        }
        if (!data) {
          throw new Error("Could not decode VIN via NHTSA or AI fallback");
        }
      }

      const pick = (...vals: any[]): string | null => {
        for (const v of vals) {
          if (v != null && String(v).trim() !== "") return String(v).trim();
        }
        return null;
      };

      const year = pick(data.ModelYear, data.year, data.Year);
      const make = pick(data.Make, data.make);
      const model = pick(data.Model, data.model);
      const trim = pick(data.Trim, data.trim);
      const bodyStyle = pick(data.BodyClass, data.body_style, data.bodyStyle, data.BodyStyle, data.body_type);
      const engineType = pick(data.EngineModel, data.FuelTypePrimary, data.engine_type, data.engineType, data.EngineType, data.engine, data.Engine);
      const driveType = pick(data.DriveType, data.drive_type, data.driveType);
      const transmission = pick(data.TransmissionStyle, data.transmission, data.Transmission);
      const fuelType = pick(data.FuelTypePrimary, data.fuel_type, data.fuelType, data.FuelType);
      const cylinders = pick(data.EngineCylinders, data.cylinders, data.Cylinders);
      const displacement = pick(data.DisplacementL, data.EngineDisplacement, data.displacement);
      const doors = pick(data.Doors, data.doors);
      const gvwr = pick(data.GVWR, data.gvwr);
      const plantCountry = pick(data.PlantCountry, data.plant_country);
      const vehicleType = pick(data.VehicleType, data.vehicle_type);
      const msrp = pick(data.BasePrice, data.base_price, data.MSRP, data.msrp);

      const yearInt = year ? parseInt(year) : null;
      const isAnalogEra = yearInt !== null && yearInt >= 1995 && yearInt <= 2012;

      const msrpSearchParts: string[] = [];
      if (year) msrpSearchParts.push(year);
      if (make) msrpSearchParts.push(make);
      if (model) msrpSearchParts.push(model);
      if (trim) msrpSearchParts.push(trim);
      if (bodyStyle) {
        const bl = bodyStyle.toLowerCase();
        const simplified = bl.includes("sport utility") || bl.includes("suv") ? "SUV"
          : bl.includes("pickup") ? "Truck"
          : bl.includes("sedan") ? "Sedan"
          : bl.includes("coupe") ? "Coupe"
          : bl.includes("convertible") ? "Convertible"
          : bl.includes("wagon") ? "Wagon"
          : bl.includes("van") || bl.includes("minivan") ? "Van"
          : bl.includes("hatchback") ? "Hatchback"
          : bodyStyle;
        msrpSearchParts.push(simplified);
      }
      const msrpSearchString = msrpSearchParts.length > 0 ? msrpSearchParts.join(" ") : null;

      log(`VIN decode parsed for ${cleaned}: year=${year}, make=${make}, model=${model}, trim=${trim}, body=${bodyStyle}, engine=${engineType}, analogEra=${isAnalogEra}, msrpSearch="${msrpSearchString}"`, "vin");

      let nhtsaHistory: any = null;
      if (year && make && model) {
        nhtsaHistory = await fetchNhtsaHistory(year, make, model);
        log(`NHTSA history for ${year} ${make} ${model}: ${nhtsaHistory.recallCount} recalls, ${nhtsaHistory.complaintCount} complaints`, "vin");
      }

      let estimatedValueLow: number | null = null;
      let estimatedValueHigh: number | null = null;
      let valuationNote: string | null = null;
      let wholesaleValue: number | null = null;
      let retailValue: number | null = null;

      const conditionLabel = getConditionLabel(grade);
      const conditionAdj = getConditionAdjustment(grade);

      if (year && make && model && process.env.OPENAI_API_KEY) {
        try {
          const OpenAI = (await import("openai")).default;
          const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

          const currentYear = new Date().getFullYear();
          const vehicleAge = currentYear - parseInt(year);
          const mileageForValuation = actualMileage || vehicleAge * 12000;
          const mileageSource = actualMileage ? "actual odometer" : "estimated (~12k/year)";
          const expectedMileage = vehicleAge * 12000;
          const mileageDiff = mileageForValuation - expectedMileage;
          const mileagePercent = expectedMileage > 0 ? Math.round((mileageDiff / expectedMileage) * 100) : 0;

          const vehicleDesc = [
            year, make, model,
            trim ? `(${trim})` : "",
            driveType || "",
            fuelType || "",
            displacement ? `${displacement}L` : "",
          ].filter(Boolean).join(" ");

          const aiResponse = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
              {
                role: "system",
                content: `You are a wholesale vehicle valuation algorithm that produces values matching Manheim MMR (Manheim Market Report) — the industry standard for wholesale auction pricing. Your values must be realistic WHOLESALE AUCTION prices, NOT retail, NOT private-party, NOT what a dealer would list it for.

VEHICLE: ${vehicleDesc}
AGE: ${vehicleAge} years old
MILEAGE: ${mileageForValuation.toLocaleString()} miles (${mileageSource})
EXPECTED MILEAGE: ~${expectedMileage.toLocaleString()} miles (12k/year avg)
MILEAGE DEVIATION: ${mileagePercent >= 0 ? "+" : ""}${mileagePercent}% from average
CONDITION GRADE: ${grade}/5 — ${conditionLabel}

VEHICLE HISTORY:
- Previous owners: ${histOwners}
- Accidents reported: ${histAccidents}
- Title status: ${histTitleStatus}${histFrameDamage ? "\n- FRAME / STRUCTURAL DAMAGE REPORTED" : ""}${histAirbagDeploy ? "\n- AIRBAG(S) DEPLOYED" : ""}${histFloodDamage ? "\n- FLOOD DAMAGE REPORTED" : ""}

=== WHOLESALE VALUATION METHODOLOGY ===

STEP 1 — REMAINING VALUE AS % OF ORIGINAL MSRP (wholesale, grade 3 baseline):
These are the WHOLESALE percentages — what % of original MSRP the vehicle is worth at auction:
- Year 1: 68-72% of MSRP
- Year 2: 55-60% of MSRP
- Year 3: 44-50% of MSRP
- Year 4: 36-42% of MSRP
- Year 5: 30-36% of MSRP
- Year 6: 25-31% of MSRP
- Year 7: 21-27% of MSRP
- Year 8: 18-23% of MSRP
- Year 9: 15-20% of MSRP
- Year 10: 13-17% of MSRP
- Year 11: 11-15% of MSRP
- Year 12: 9-13% of MSRP
- Year 13+: 7-11% of MSRP (floor ~5% of MSRP or $1,500 whichever is higher)
IMPORTANT: These percentages already reflect WHOLESALE pricing. Do NOT apply an additional wholesale discount.

STEP 2 — MILEAGE ADJUSTMENT:
- Above expected miles: deduct $0.08-$0.14 per excess mile (higher for luxury/sports)
- Below expected miles: add ONLY $0.03-$0.06 per mile below expected (low-mile credit is SMALL — old vehicles with low miles still depreciate heavily by age alone)
- Low-mile credit is CAPPED at +8% of base value maximum regardless of how far below expected
- HARD CAP: Over 200k miles = wholesale max $1,800-$5,500

STEP 3 — CONDITION GRADE ADJUSTMENT (THIS IS CRITICAL — MUST APPLY):
The condition grade is ${grade}/5. This MUST noticeably change the wholesale value.
${conditionAdj}
EXAMPLE: If a vehicle's Grade 3 baseline wholesale is $8,000:
- Grade 1.0 → ~$4,960-$5,120 (deduct 36-42%)
- Grade 2.0 → ~$6,240-$6,800 (deduct 15-22%)
- Grade 2.5 → ~$7,120-$7,400 (deduct ~8-11%)
- Grade 3.0 → $8,000 (baseline, no adjustment)
- Grade 3.5 → ~$8,320-$8,560 (add ~4-7%)
- Grade 4.0 → ~$8,320-$8,640 (add 4-8%)
- Grade 4.5 → ~$8,720-$9,040 (add 9-13%)
- Grade 5.0 → ~$8,800-$9,440 (add 10-18%)
The benchmarks below are ALL for Grade 3. You MUST adjust from those benchmarks based on the actual grade ${grade}.

STEP 4 — VEHICLE HISTORY ADJUSTMENT:
- 1 owner: no deduction. 2 owners: -3%. 3 owners: -7%. 4+ owners: -12%
- 1 accident: -12%. 2 accidents: -23%. 3+ accidents: -35%
- Rebuilt title: -28%. Salvage title: -48%. Lemon/buyback: -38%
- Frame/structural damage: -32%. Airbag deployment: -18%. Flood damage: -42%
- These stack (capped at 85% max total)

STEP 5 — SEGMENT FACTORS:
- Trucks/body-on-frame SUVs (F-150, Silverado, Tahoe, 4Runner): use the HIGHER end of the % range above, +5-10% retention
- Japanese mainstream (Toyota, Honda): use higher end, +5-8% retention bonus
- Korean (Hyundai, Kia): roughly average, no adjustment
- Domestic sedans (Ford, Chevy, Dodge sedans): use LOWER end, -5% from baseline
- Domestic minivans (Dodge Grand Caravan, Chrysler Town & Country, Chrysler Pacifica, Kia Sedona, Nissan Quest): use LOWEST end, -20-30% from baseline. Minivans are among the FASTEST depreciating vehicles — massive fleet/rental use destroys residual value, supply at auction is extremely high, dealer demand is very low. A 10+ year old Grand Caravan or Town & Country is typically a $1,500-$3,500 wholesale vehicle at grade 3. These vehicles often sell at auction for $1,500-$4,000 regardless of mileage because demand is so weak.
- Luxury (BMW, Mercedes, Audi): use LOWER end, they depreciate faster, -8-12% from baseline
- Lexus/Acura: moderate retention, roughly average to slightly above
- EVs: depreciate 2x faster, use lower end minus additional 10-15%
- Nissan/Infiniti: below average retention, -3-5% from baseline

=== MMR CALIBRATION BENCHMARKS (Grade 3.0, clean title, average miles) ===
These are ACTUAL Manheim MMR auction values. Your output MUST match these ranges:
- 2021 Toyota Camry LE (35k mi): wholesale ~$17,500-$19,200
- 2020 Honda CR-V EX (48k mi): wholesale ~$18,800-$20,500
- 2019 Ford F-150 XLT 4x4 (60k mi): wholesale ~$22,500-$25,800
- 2018 Chevrolet Equinox LT (72k mi): wholesale ~$10,200-$12,400
- 2017 Nissan Altima 2.5 S (85k mi): wholesale ~$6,800-$8,200
- 2016 Dodge Grand Caravan SXT (95k mi): wholesale ~$3,800-$5,400
- 2016 Hyundai Sonata SE (90k mi): wholesale ~$5,800-$7,200
- 2015 Dodge Grand Caravan SXT (110k mi): wholesale ~$2,200-$3,600
- 2015 Chrysler Town & Country Touring (105k mi): wholesale ~$2,400-$3,800
- 2015 Chrysler Town & Country Limited (132k mi): wholesale ~$1,800-$3,350
- 2015 Honda Civic LX (95k mi): wholesale ~$7,800-$9,400
- 2015 Honda Odyssey EX (100k mi): wholesale ~$7,200-$9,400
- 2014 Mazda CX-5 Touring (80k mi): wholesale ~$6,200-$7,800
- 2014 Toyota RAV4 XLE (85k mi): wholesale ~$8,200-$10,100
- 2014 Dodge Grand Caravan SE (120k mi): wholesale ~$1,400-$2,800
- 2013 Ford Escape SE (100k mi): wholesale ~$4,200-$5,800
- 2013 Chrysler Town & Country (115k mi): wholesale ~$1,600-$3,200
- 2012 Honda Accord LX (110k mi): wholesale ~$4,500-$6,200
- 2012 Dodge Grand Caravan (125k mi): wholesale ~$1,200-$2,400
- 2010 Toyota Camry LE (130k mi): wholesale ~$3,200-$4,800
- 2008 Honda CR-V EX (150k mi): wholesale ~$2,800-$4,200
If the vehicle you're valuing is similar to any benchmark above, your wholesale value MUST be within that benchmark range (adjusted for condition/miles/history). If your value is MORE than $800 above the closest benchmark, you are almost certainly too high — REDUCE immediately.

STEP 6 — OUTPUT:
1. "wholesale" = Manheim auction wholesale value (what a dealer pays at auction TODAY). This is the MIDPOINT of what you'd expect at auction.
2. "retail" = Dealer retail asking price (wholesale + 35-55% markup for older vehicles, 25-40% for newer)
3. "privateParty" = Private seller price (wholesale + 15-25%)

=== CRITICAL RULES ===
- ALWAYS err on the LOW side. It is far better to be $500-$1,000 too low than $500 too high. Dealers will reject your tool if values are inflated.
- Your wholesale value = what a dealer would ACTUALLY BID at a Manheim auction lane. This is NOT retail, NOT private party. Think about what the car actually sells for when it crosses the block.
- For vehicles 8+ years old: wholesale is almost always under $10,000 unless it's a truck, Toyota/Lexus SUV, or specialty vehicle.
- For vehicles 10+ years old: wholesale is almost always under $7,000 for mainstream sedans/SUVs.
- For domestic minivans (Grand Caravan, Town & Country, Pacifica) 8+ years old: wholesale is almost always under $4,000. With 100k+ miles they are typically $1,500-$3,500. These are extremely weak auction vehicles.
- For Chrysler/Dodge minivans specifically: the MMR range for a 2015 with average miles at CR 3.0 is approximately $2,200-$3,600. At CR 2.5 it drops to $1,500-$2,800. These are some of the lowest-value vehicles at auction.
- NEVER output round numbers ending in 000 or 500. Use precise values like $2,725 or $3,275 or $4,850.
- Cross-check your answer against the calibration benchmarks above. If your value is more than $800 above a similar benchmark, REDUCE it.

Respond ONLY with valid JSON (no markdown):
{"wholesale": 2725, "retail": 5450, "privateParty": 3425, "note": "Brief explanation"}`,
              },
              {
                role: "user",
                content: `Calculate the wholesale auction value (MMR-style) for: ${vehicleDesc}. Mileage: ${mileageForValuation.toLocaleString()} (${mileageSource}). Condition: Grade ${grade}/5. History: ${histOwners} owner(s), ${histAccidents} accident(s), ${histTitleStatus} title${histFrameDamage ? ", frame damage" : ""}${histAirbagDeploy ? ", airbag deployed" : ""}${histFloodDamage ? ", flood damage" : ""}.`,
              },
            ],
            temperature: 0.1,
            max_tokens: 250,
          });

          const content = aiResponse.choices[0]?.message?.content?.trim();
          if (content) {
            const parsed = JSON.parse(content);
            wholesaleValue = parsed.wholesale || null;
            retailValue = parsed.retail || null;
            estimatedValueLow = parsed.wholesale || null;
            estimatedValueHigh = parsed.privateParty || null;
            valuationNote = parsed.note || null;
          }
          log(`MMR-style valuation for ${vehicleDesc} (${mileageForValuation.toLocaleString()} mi, grade ${grade}): wholesale=$${wholesaleValue} retail=$${retailValue}`, "vin");
        } catch (aiErr: any) {
          log(`AI valuation failed: ${aiErr.message}`, "vin");
        }
      }

      res.json({
        success: true,
        vin: cleaned,
        year,
        make,
        model,
        trim,
        bodyStyle,
        engineType,
        driveType,
        transmission,
        fuelType,
        cylinders,
        displacement: displacement ? `${displacement}L` : null,
        doors,
        gvwr,
        plantCountry,
        vehicleType,
        msrp: msrp ? `$${parseFloat(msrp).toLocaleString()}` : null,
        estimatedValueLow,
        estimatedValueHigh,
        wholesaleValue,
        retailValue,
        valuationNote,
        conditionGrade: grade,
        mileageUsed: actualMileage || (year ? (new Date().getFullYear() - parseInt(year)) * 12000 : null),
        mileageIsActual: !!actualMileage,
        nhtsaHistory,
        isAnalogEra,
        msrpSearchString,
      });
    } catch (error: any) {
      log(`VIN decode error: ${error.message}`, "vin");
      if (error.message.includes("Invalid VIN")) {
        res.status(400).json({ message: error.message });
      } else {
        res.status(500).json({ message: `VIN decode failed: ${error.message}` });
      }
    }
  });

  app.post("/api/vehicle/lookup", async (req, res) => {
    try {
      const { year, make, model, trim: trimInput, mileage, conditionGrade, vehicleHistory } = req.body;
      if (!make || !model || !year) {
        res.status(400).json({ message: "Year, make, and model are required" });
        return;
      }

      const actualMileage = mileage && typeof mileage === "number" && mileage > 0 ? mileage : null;
      const grade = conditionGrade && typeof conditionGrade === "number" && conditionGrade >= 1 && conditionGrade <= 5 ? Math.round(conditionGrade * 10) / 10 : 3;

      const history = vehicleHistory && typeof vehicleHistory === "object" ? vehicleHistory : null;
      const histOwners = history?.owners && typeof history.owners === "number" ? history.owners : 1;
      const histAccidents = history?.accidents && typeof history.accidents === "number" ? history.accidents : 0;
      const histTitleStatus = history?.titleStatus && typeof history.titleStatus === "string" ? history.titleStatus : "clean";
      const histFrameDamage = !!history?.frameDamage;
      const histAirbagDeploy = !!history?.airbagDeploy;
      const histFloodDamage = !!history?.floodDamage;

      const yearStr = String(year).trim();
      const makeStr = String(make).trim();
      const modelStr = String(model).trim();
      const trimStr = trimInput ? String(trimInput).trim() : null;

      const yearNum = parseInt(yearStr);
      if (isNaN(yearNum) || yearNum < 1900 || yearNum > new Date().getFullYear() + 2) {
        res.status(400).json({ message: "Please enter a valid model year (e.g. 2019)" });
        return;
      }

      log(`Looking up vehicle: ${yearStr} ${makeStr} ${modelStr}${trimStr ? ` ${trimStr}` : ""}`, "vin");

      const nhtsaHistoryPromise = fetchNhtsaHistory(yearStr, makeStr, modelStr);

      let nhtsaVehicleType: string | null = null;
      try {
        const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(makeStr)}/modelyear/${yearStr}?format=json`;
        const nhtsaRes = await fetch(nhtsaUrl);
        if (nhtsaRes.ok) {
          const nhtsaData = await nhtsaRes.json();
          if (nhtsaData.Results && Array.isArray(nhtsaData.Results)) {
            const match = nhtsaData.Results.find((r: any) =>
              r.Model_Name && r.Model_Name.toLowerCase() === modelStr.toLowerCase()
            );
            if (match) {
              nhtsaVehicleType = match.VehicleTypeName || null;
            }
          }
        }
      } catch (nhtsaErr: any) {
        log(`NHTSA make/model validation failed: ${nhtsaErr.message}`, "vin");
      }

      let estimatedValueLow: number | null = null;
      let estimatedValueHigh: number | null = null;
      let valuationNote: string | null = null;
      let wholesaleValue: number | null = null;
      let retailValue: number | null = null;

      const conditionLabel = getConditionLabel(grade);
      const conditionAdj = getConditionAdjustment(grade);

      if (process.env.OPENAI_API_KEY) {
        try {
          const OpenAI = (await import("openai")).default;
          const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

          const currentYear = new Date().getFullYear();
          const vehicleAge = currentYear - parseInt(yearStr);
          const mileageForValuation = actualMileage || vehicleAge * 12000;
          const mileageSource = actualMileage ? "actual odometer" : "estimated (~12k/year)";
          const expectedMileage = vehicleAge * 12000;
          const mileageDiff = mileageForValuation - expectedMileage;
          const mileagePercent = expectedMileage > 0 ? Math.round((mileageDiff / expectedMileage) * 100) : 0;

          const vehicleDesc = [yearStr, makeStr, modelStr, trimStr ? `(${trimStr})` : ""].filter(Boolean).join(" ");

          const aiResponse = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
              {
                role: "system",
                content: `You are a wholesale vehicle valuation algorithm that produces values matching Manheim MMR (Manheim Market Report) — the industry standard for wholesale auction pricing. Your values must be realistic WHOLESALE AUCTION prices, NOT retail, NOT private-party, NOT what a dealer would list it for.

VEHICLE: ${vehicleDesc}
AGE: ${vehicleAge} years old
MILEAGE: ${mileageForValuation.toLocaleString()} miles (${mileageSource})
EXPECTED MILEAGE: ~${expectedMileage.toLocaleString()} miles (12k/year avg)
MILEAGE DEVIATION: ${mileagePercent >= 0 ? "+" : ""}${mileagePercent}% from average
CONDITION GRADE: ${grade}/5 — ${conditionLabel}

VEHICLE HISTORY:
- Previous owners: ${histOwners}
- Accidents reported: ${histAccidents}
- Title status: ${histTitleStatus}${histFrameDamage ? "\n- FRAME / STRUCTURAL DAMAGE REPORTED" : ""}${histAirbagDeploy ? "\n- AIRBAG(S) DEPLOYED" : ""}${histFloodDamage ? "\n- FLOOD DAMAGE REPORTED" : ""}

=== WHOLESALE VALUATION METHODOLOGY ===

STEP 1 — REMAINING VALUE AS % OF ORIGINAL MSRP (wholesale, grade 3 baseline):
These are the WHOLESALE percentages — what % of original MSRP the vehicle is worth at auction:
- Year 1: 68-72% of MSRP
- Year 2: 55-60% of MSRP
- Year 3: 44-50% of MSRP
- Year 4: 36-42% of MSRP
- Year 5: 30-36% of MSRP
- Year 6: 25-31% of MSRP
- Year 7: 21-27% of MSRP
- Year 8: 18-23% of MSRP
- Year 9: 15-20% of MSRP
- Year 10: 13-17% of MSRP
- Year 11: 11-15% of MSRP
- Year 12: 9-13% of MSRP
- Year 13+: 7-11% of MSRP (floor ~5% of MSRP or $1,500 whichever is higher)
IMPORTANT: These percentages already reflect WHOLESALE pricing. Do NOT apply an additional wholesale discount.

STEP 2 — MILEAGE ADJUSTMENT:
- Above expected miles: deduct $0.08-$0.14 per excess mile (higher for luxury/sports)
- Below expected miles: add ONLY $0.03-$0.06 per mile below expected (low-mile credit is SMALL — old vehicles with low miles still depreciate heavily by age alone)
- Low-mile credit is CAPPED at +8% of base value maximum regardless of how far below expected
- HARD CAP: Over 200k miles = wholesale max $1,800-$5,500

STEP 3 — CONDITION GRADE ADJUSTMENT (THIS IS CRITICAL — MUST APPLY):
The condition grade is ${grade}/5. This MUST noticeably change the wholesale value.
${conditionAdj}
EXAMPLE: If a vehicle's Grade 3 baseline wholesale is $8,000:
- Grade 1.0 → ~$4,960-$5,120 (deduct 36-42%)
- Grade 2.0 → ~$6,240-$6,800 (deduct 15-22%)
- Grade 2.5 → ~$7,120-$7,400 (deduct ~8-11%)
- Grade 3.0 → $8,000 (baseline, no adjustment)
- Grade 3.5 → ~$8,320-$8,560 (add ~4-7%)
- Grade 4.0 → ~$8,320-$8,640 (add 4-8%)
- Grade 4.5 → ~$8,720-$9,040 (add 9-13%)
- Grade 5.0 → ~$8,800-$9,440 (add 10-18%)
The benchmarks below are ALL for Grade 3. You MUST adjust from those benchmarks based on the actual grade ${grade}.

STEP 4 — VEHICLE HISTORY ADJUSTMENT:
- 1 owner: no deduction. 2 owners: -3%. 3 owners: -7%. 4+ owners: -12%
- 1 accident: -12%. 2 accidents: -23%. 3+ accidents: -35%
- Rebuilt title: -28%. Salvage title: -48%. Lemon/buyback: -38%
- Frame/structural damage: -32%. Airbag deployment: -18%. Flood damage: -42%
- These stack (capped at 85% max total)

STEP 5 — SEGMENT FACTORS:
- Trucks/body-on-frame SUVs (F-150, Silverado, Tahoe, 4Runner): use the HIGHER end of the % range above, +5-10% retention
- Japanese mainstream (Toyota, Honda): use higher end, +5-8% retention bonus
- Korean (Hyundai, Kia): roughly average, no adjustment
- Domestic sedans (Ford, Chevy, Dodge sedans): use LOWER end, -5% from baseline
- Domestic minivans (Dodge Grand Caravan, Chrysler Town & Country, Chrysler Pacifica, Kia Sedona, Nissan Quest): use LOWEST end, -20-30% from baseline. Minivans are among the FASTEST depreciating vehicles — massive fleet/rental use destroys residual value, supply at auction is extremely high, dealer demand is very low. A 10+ year old Grand Caravan or Town & Country is typically a $1,500-$3,500 wholesale vehicle at grade 3. These vehicles often sell at auction for $1,500-$4,000 regardless of mileage because demand is so weak.
- Luxury (BMW, Mercedes, Audi): use LOWER end, they depreciate faster, -8-12% from baseline
- Lexus/Acura: moderate retention, roughly average to slightly above
- EVs: depreciate 2x faster, use lower end minus additional 10-15%
- Nissan/Infiniti: below average retention, -3-5% from baseline

=== MMR CALIBRATION BENCHMARKS (Grade 3.0, clean title, average miles) ===
These are ACTUAL Manheim MMR auction values. Your output MUST match these ranges:
- 2021 Toyota Camry LE (35k mi): wholesale ~$17,500-$19,200
- 2020 Honda CR-V EX (48k mi): wholesale ~$18,800-$20,500
- 2019 Ford F-150 XLT 4x4 (60k mi): wholesale ~$22,500-$25,800
- 2018 Chevrolet Equinox LT (72k mi): wholesale ~$10,200-$12,400
- 2017 Nissan Altima 2.5 S (85k mi): wholesale ~$6,800-$8,200
- 2016 Dodge Grand Caravan SXT (95k mi): wholesale ~$3,800-$5,400
- 2016 Hyundai Sonata SE (90k mi): wholesale ~$5,800-$7,200
- 2015 Dodge Grand Caravan SXT (110k mi): wholesale ~$2,200-$3,600
- 2015 Chrysler Town & Country Touring (105k mi): wholesale ~$2,400-$3,800
- 2015 Chrysler Town & Country Limited (132k mi): wholesale ~$1,800-$3,350
- 2015 Honda Civic LX (95k mi): wholesale ~$7,800-$9,400
- 2015 Honda Odyssey EX (100k mi): wholesale ~$7,200-$9,400
- 2014 Mazda CX-5 Touring (80k mi): wholesale ~$6,200-$7,800
- 2014 Toyota RAV4 XLE (85k mi): wholesale ~$8,200-$10,100
- 2014 Dodge Grand Caravan SE (120k mi): wholesale ~$1,400-$2,800
- 2013 Ford Escape SE (100k mi): wholesale ~$4,200-$5,800
- 2013 Chrysler Town & Country (115k mi): wholesale ~$1,600-$3,200
- 2012 Honda Accord LX (110k mi): wholesale ~$4,500-$6,200
- 2012 Dodge Grand Caravan (125k mi): wholesale ~$1,200-$2,400
- 2010 Toyota Camry LE (130k mi): wholesale ~$3,200-$4,800
- 2008 Honda CR-V EX (150k mi): wholesale ~$2,800-$4,200
If the vehicle you're valuing is similar to any benchmark above, your wholesale value MUST be within that benchmark range (adjusted for condition/miles/history). If your value is MORE than $800 above the closest benchmark, you are almost certainly too high — REDUCE immediately.

Also identify the vehicle's body type, engine info, drivetrain, and other details based on your knowledge.

STEP 6 — OUTPUT:
1. "wholesale" = Manheim auction wholesale value (what a dealer pays at auction TODAY). This is the MIDPOINT of what you'd expect at auction.
2. "retail" = Dealer retail asking price (wholesale + 35-55% markup for older vehicles, 25-40% for newer)
3. "privateParty" = Private seller price (wholesale + 15-25%)

=== CRITICAL RULES ===
- ALWAYS err on the LOW side. It is far better to be $500-$1,000 too low than $500 too high. Dealers will reject your tool if values are inflated.
- Your wholesale value = what a dealer would ACTUALLY BID at a Manheim auction lane. This is NOT retail, NOT private party. Think about what the car actually sells for when it crosses the block.
- For vehicles 8+ years old: wholesale is almost always under $10,000 unless it's a truck, Toyota/Lexus SUV, or specialty vehicle.
- For vehicles 10+ years old: wholesale is almost always under $7,000 for mainstream sedans/SUVs.
- For domestic minivans (Grand Caravan, Town & Country, Pacifica) 8+ years old: wholesale is almost always under $4,000. With 100k+ miles they are typically $1,500-$3,500. These are extremely weak auction vehicles.
- For Chrysler/Dodge minivans specifically: the MMR range for a 2015 with average miles at CR 3.0 is approximately $2,200-$3,600. At CR 2.5 it drops to $1,500-$2,800. These are some of the lowest-value vehicles at auction.
- NEVER output round numbers ending in 000 or 500. Use precise values like $2,725 or $3,275 or $4,850.
- Cross-check your answer against the calibration benchmarks above. If your value is more than $800 above a similar benchmark, REDUCE it.

Respond ONLY with valid JSON (no markdown):
{"wholesale": 6725, "retail": 10450, "privateParty": 8125, "note": "Brief explanation", "bodyStyle": "SUV", "vehicleType": "PASSENGER CAR", "engineType": "2.5L 4-Cylinder", "driveType": "AWD", "transmission": "Automatic", "fuelType": "Gasoline", "cylinders": "4", "displacement": "2.5", "doors": "4", "msrp": 25000}`,
              },
              {
                role: "user",
                content: `Calculate the wholesale auction value (MMR-style) for: ${vehicleDesc}. Mileage: ${mileageForValuation.toLocaleString()} (${mileageSource}). Condition: Grade ${grade}/5. History: ${histOwners} owner(s), ${histAccidents} accident(s), ${histTitleStatus} title${histFrameDamage ? ", frame damage" : ""}${histAirbagDeploy ? ", airbag deployed" : ""}${histFloodDamage ? ", flood damage" : ""}.`,
              },
            ],
            temperature: 0.1,
            max_tokens: 400,
          });

          const content = aiResponse.choices[0]?.message?.content?.trim();
          if (content) {
            const parsed = JSON.parse(content);
            wholesaleValue = parsed.wholesale || null;
            retailValue = parsed.retail || null;
            estimatedValueLow = parsed.wholesale || null;
            estimatedValueHigh = parsed.privateParty || null;
            valuationNote = parsed.note || null;

            const currentYr = new Date().getFullYear();
            const vAge = currentYr - parseInt(yearStr);
            const mileUsed = actualMileage || vAge * 12000;
            const nhtsaHistory = await nhtsaHistoryPromise;

            res.json({
              success: true,
              vin: "",
              year: yearStr,
              make: makeStr,
              model: modelStr,
              trim: trimStr,
              bodyStyle: parsed.bodyStyle || null,
              engineType: parsed.engineType || null,
              driveType: parsed.driveType || null,
              transmission: parsed.transmission || null,
              fuelType: parsed.fuelType || null,
              cylinders: parsed.cylinders || null,
              displacement: parsed.displacement ? `${parsed.displacement}L` : null,
              doors: parsed.doors ? String(parsed.doors) : null,
              gvwr: null,
              plantCountry: null,
              vehicleType: parsed.vehicleType || null,
              msrp: parsed.msrp ? `$${Number(parsed.msrp).toLocaleString()}` : null,
              estimatedValueLow,
              estimatedValueHigh,
              wholesaleValue,
              retailValue,
              valuationNote,
              conditionGrade: grade,
              mileageUsed: mileUsed,
              mileageIsActual: !!actualMileage,
              nhtsaHistory,
            });
            return;
          }
        } catch (aiErr: any) {
          log(`AI valuation failed for MMY lookup: ${aiErr.message}`, "vin");
        }
      }

      const nhtsaHistory = await nhtsaHistoryPromise;
      res.json({
        success: true,
        vin: "",
        year: yearStr,
        make: makeStr,
        model: modelStr,
        trim: trimStr,
        bodyStyle: null,
        engineType: null,
        driveType: null,
        transmission: null,
        fuelType: null,
        cylinders: null,
        displacement: null,
        doors: null,
        gvwr: null,
        plantCountry: null,
        vehicleType: nhtsaVehicleType,
        msrp: null,
        estimatedValueLow,
        estimatedValueHigh,
        wholesaleValue,
        retailValue,
        valuationNote: "AI valuation unavailable — vehicle details populated from search inputs only",
        conditionGrade: grade,
        mileageUsed: actualMileage || (parseInt(yearStr) ? (new Date().getFullYear() - parseInt(yearStr)) * 12000 : null),
        mileageIsActual: !!actualMileage,
        nhtsaHistory,
      });
    } catch (error: any) {
      log(`Vehicle lookup error: ${error.message}`, "vin");
      res.status(500).json({ message: `Vehicle lookup failed: ${error.message}` });
    }
  });

  app.post("/api/comparables/search", async (req, res) => {
    try {
      const { make, model, year, area } = req.body;
      if (!make || !model) {
        res.status(400).json({ message: "Make and model are required" });
        return;
      }

      const searchArea = area || "newyork";
      const searchQuery = `${make} ${model}`.trim();
      log(`Searching comparables: "${searchQuery}" in ${searchArea} (broadened to all years)`, "vin");

      if (!process.env.APIFY_API_TOKEN) {
        res.status(400).json({ message: "APIFY_API_TOKEN is required for comparable searches" });
        return;
      }

      const { ApifyClient } = await import("apify-client");
      const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

      const startUrls = [
        `https://${searchArea}.craigslist.org/search/cta?query=${encodeURIComponent(searchQuery)}`,
        `https://${searchArea}.craigslist.org/search/cto?query=${encodeURIComponent(searchQuery)}`,
      ];

      const input = {
        startUrls: startUrls.map(url => ({ url })),
        pageFunction: `async function pageFunction(context) {
          const { $, request } = context;
          const results = [];
          const seenTitles = new Set();
          $('li.cl-static-search-result, li.cl-search-result, .result-row, .cl-search-result-item, li[data-pid]').each((i, el) => {
            if (results.length >= 20) return false;
            const $el = $(el);
            const title = ($el.find('.titlestring').text() || $el.find('.posting-title .label').text() || $el.find('.result-title').text() || $el.find('a .label').text() || $el.find('a').first().text()).trim();
            const price = ($el.find('.priceinfo').text() || $el.find('.result-price').text() || $el.find('.price').text()).trim();
            const link = $el.find('a').attr('href') || '';
            const location = ($el.find('.meta .subreddit').text() || $el.find('.result-hood').text() || $el.find('.meta').text() || $el.find('.location').text()).trim();
            if (title && title.length > 3 && !seenTitles.has(title)) {
              seenTitles.add(title);
              results.push({
                title,
                price: price || 'No price listed',
                url: link.startsWith('http') ? link : request.url.split('/search')[0] + link,
                location: location || '${searchArea}',
              });
            }
          });
          if (results.length === 0) {
            $('a[href*="/cto/"], a[href*="/ctd/"], a[href*="/cta/"]').each((i, el) => {
              if (results.length >= 20) return false;
              const $a = $(el);
              const title = $a.text().trim();
              const link = $a.attr('href') || '';
              if (title && title.length > 5 && !seenTitles.has(title)) {
                seenTitles.add(title);
                results.push({
                  title,
                  price: 'No price listed',
                  url: link.startsWith('http') ? link : request.url.split('/search')[0] + link,
                  location: '${searchArea}',
                });
              }
            });
          }
          return results;
        }`,
        maxPagesPerCrawl: 2,
        maxConcurrency: 1,
      };

      const run = await client.actor("apify/cheerio-scraper").call(input, {
        waitSecs: 60,
      });

      const { items } = await client.dataset(run.defaultDatasetId).listItems();

      const comparables: any[] = [];
      for (const item of items) {
        if (Array.isArray(item)) {
          comparables.push(...item);
        } else if (item.title) {
          comparables.push(item);
        }
      }

      const cleaned = comparables.slice(0, 15).map(c => ({
        title: c.title || "Untitled",
        price: c.price || "No price",
        url: c.url || "",
        location: c.location || searchArea,
      }));

      log(`Found ${cleaned.length} comparables for "${searchQuery}" in ${searchArea}`, "vin");

      res.json({
        success: true,
        query: searchQuery,
        area: searchArea,
        results: cleaned,
        count: cleaned.length,
      });
    } catch (error: any) {
      log(`Comparables search error: ${error.message}`, "vin");
      res.status(500).json({ message: `Comparables search failed: ${error.message}` });
    }
  });

  app.get("/api/audit-logs", async (_req, res) => {
    try {
      const logs = await storage.getRecentAuditLogs(15);
      res.json(logs);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/settings/:key", async (req, res) => {
    try {
      const value = await storage.getSetting(req.params.key);
      res.json({ key: req.params.key, value });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/settings/:key", async (req, res) => {
    try {
      const { value } = req.body;
      if (typeof value !== "string") {
        res.status(400).json({ message: "value must be a string" });
        return;
      }
      await storage.setSetting(req.params.key, value);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const exportSchema = z.object({
    leadIds: z.array(z.number().int().positive()).min(1, "At least one lead must be selected"),
  });

  app.post("/api/sheets/export", async (req, res) => {
    try {
      const parsed = exportSchema.parse(req.body);
      const uniqueIds = Array.from(new Set(parsed.leadIds));

      const selectedLeads = await storage.getLeadsByIds(uniqueIds);
      if (selectedLeads.length === 0) {
        res.status(404).json({ message: "No leads found for the given IDs" });
        return;
      }

      let spreadsheetId = await storage.getSetting("google_sheet_id");

      if (spreadsheetId) {
        try {
          await getSheetTitle(spreadsheetId);
        } catch {
          spreadsheetId = null;
          await storage.setSetting("google_sheet_id", "");
        }
      }

      if (!spreadsheetId) {
        const title = `Lead Hunter - Exported Leads`;
        spreadsheetId = await createLeadSheet(title);
        await storage.setSetting("google_sheet_id", spreadsheetId);
      }

      const count = await appendLeadsToSheet(spreadsheetId, selectedLeads);

      res.json({
        success: true,
        spreadsheetId,
        spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
        leadsExported: count
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ message: error.errors[0]?.message || "Invalid input" });
        return;
      }
      log(`Google Sheets export error: ${error.message}`, "sheets");
      res.status(500).json({ message: error.message });
    }
  });

  // ─── Auction URL Scraper ─────────────────────────────────────────────────────
  app.post("/api/auction/scrape-url", async (req: Request, res: Response) => {
    const { url, auctionType } = req.body;
    if (!url) {
      res.status(400).json({ error: "URL required" });
      return;
    }
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.5",
        },
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch auction page: ${response.status} ${response.statusText}`);
      }
      const html = await response.text();
      let vehicles: any[];
      if (auctionType === "hibid" || url.includes("hibid.com")) {
        vehicles = parseHiBidListing(html, url);
      } else if (auctionType === "carsandbids" || url.includes("carsandbids.com")) {
        vehicles = parseCarsAndBidsListing(html, url);
      } else {
        vehicles = parseGenericAuctionListing(html, url);
      }
      res.json({
        success: true,
        count: vehicles.length,
        vehicles,
        sourceUrl: url,
        auctionType: auctionType || "unknown",
        scrapedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      log(`Auction URL scrape error: ${err.message}`, "auction");
      res.status(500).json({
        error: err.message,
        suggestion: "Try pasting the run list as CSV instead using the upload option",
      });
    }
  });

  // ─── Auction Export to Google Sheets ─────────────────────────────────────────
  app.post("/api/auction/export-to-sheets", async (req: Request, res: Response) => {
    const { vehicles, auctionName } = req.body;
    if (!vehicles?.length) {
      res.status(400).json({ error: "No vehicles to export" });
      return;
    }
    try {
      const spreadsheetId = await createAuctionRunListSheet(
        auctionName || "Auction Run List",
        vehicles,
      );
      const spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
      res.json({
        success: true,
        spreadsheetUrl,
        spreadsheetId,
        rowsExported: vehicles.length,
      });
    } catch (err: any) {
      log(`Auction Sheets export error: ${err.message}`, "auction");
      res.status(500).json({
        error: err.message,
        suggestion: "Check Google Sheets API credentials in settings",
      });
    }
  });

  // ─── Manual Lead Import (single lead) ────────────────────────────────────────
  app.post("/api/leads/manual", async (req: Request, res: Response) => {
    try {
      const body = req.body;
      const leadData: any = {
        title:           body.title || `${body.year || ""} ${body.make || ""} ${body.model || ""}`.trim() || "Untitled Vehicle",
        price:           body.price ? parseInt(body.price) : null,
        mileage:         body.mileage ? parseInt(body.mileage) : null,
        year:            body.year ? parseInt(body.year) : null,
        make:            body.make || null,
        model:           body.model || null,
        vin:             body.vin || null,
        listingUrl:      body.listingUrl || `manual-import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        dealerName:      body.dealerName || null,
        source:          body.source || "AUCTION_IMPORT",
        isHot:           body.isHot ? 1 : 0,
        dealScore:       body.dealScore || null,
        description:     body.description || body.notes || null,
        mmrAtTimeOfLead: body.mmrAtTimeOfLead || null,
        mmrRetailAtTime: body.mmrRetailAtTime || null,
        mmrConditionGrade: body.mmrConditionGrade || null,
        agentStatus:     "Pending",
      };
      const lead = await storage.createLead(leadData);
      res.json(lead);
    } catch (err: any) {
      log(`Manual lead import error: ${err.message}`, "leads");
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/ai-activity", async (_req, res) => {
    try {
      const activity = await storage.getRecentAiActivity(50);
      res.json(activity);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/sheets/info", async (_req, res) => {
    try {
      const spreadsheetId = await storage.getSetting("google_sheet_id");
      if (!spreadsheetId) {
        res.json({ configured: false });
        return;
      }
      try {
        const title = await getSheetTitle(spreadsheetId);
        res.json({
          configured: true,
          spreadsheetId,
          title,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}`
        });
      } catch {
        res.json({ configured: false });
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // =============================================
  // CLASSIC CAR HUNTER ROUTES
  // =============================================

  app.get("/api/classic/scrapes", async (_req, res) => {
    try {
      const allScrapes = await storage.getClassicScrapes();
      res.json(allScrapes);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/classic/scrapes/:id/leads", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      const leadsList = await storage.getClassicLeadsByScrapeId(scrapeId);
      res.json(leadsList);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/classic/scrapes/:id/stop", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      const scrape = await storage.getClassicScrapeById(scrapeId);
      if (!scrape) {
        res.status(404).json({ message: "Scrape not found" });
        return;
      }
      const leads = await storage.getClassicLeadsByScrapeId(scrapeId);
      const hotCount = leads.filter((l) => l.isHot).length;
      await storage.updateClassicScrape(scrapeId, {
        status: "completed",
        totalListings: leads.length,
        hotLeadsFound: hotCount,
      });
      res.json({ success: true, totalListings: leads.length, hotLeadsFound: hotCount });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/classic/scrapes/:id", async (req, res) => {
    try {
      const scrapeId = parseInt(req.params.id);
      if (isNaN(scrapeId)) {
        res.status(400).json({ message: "Invalid scrape ID" });
        return;
      }
      await storage.deleteClassicScrape(scrapeId);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const CLASSIC_SEARCH_TERMS = [
    "classic car", "hot rod", "muscle car", "vintage car", "collector car",
    "antique car", "barn find", "project car", "rat rod", "street rod",
    "restomod", "matching numbers", "numbers matching",
  ];

  const CLASSIC_ERA_KEYWORDS: Record<string, string[]> = {
    "Pre-War": ["pre-war", "prewar", "model t", "model a", "1920", "1930", "1910"],
    "1940s": ["1940", "1941", "1942", "1946", "1947", "1948", "1949"],
    "1950s": ["1950", "1951", "1952", "1953", "1954", "1955", "1956", "1957", "1958", "1959", "bel air", "thunderbird"],
    "1960s": ["1960", "1961", "1962", "1963", "1964", "1965", "1966", "1967", "1968", "1969", "mustang", "camaro", "chevelle", "gto", "charger", "corvette"],
    "1970s": ["1970", "1971", "1972", "1973", "1974", "1975", "1976", "1977", "1978", "1979", "trans am", "cuda", "challenger"],
    "1980s": ["1980", "1981", "1982", "1983", "1984", "1985", "1986", "1987", "1988", "1989", "delorean", "countach"],
    "1990s": ["1990", "1991", "1992", "1993", "1994", "1995", "1996", "1997", "1998", "1999", "supra", "nsx", "rx-7"],
  };

  function detectEra(title: string, year?: number | null): string {
    if (year) {
      if (year < 1940) return "Pre-War";
      if (year < 1950) return "1940s";
      if (year < 1960) return "1950s";
      if (year < 1970) return "1960s";
      if (year < 1980) return "1970s";
      if (year < 1990) return "1980s";
      if (year < 2000) return "1990s";
      return "Modern Classic";
    }
    const lower = title.toLowerCase();
    for (const [era, keywords] of Object.entries(CLASSIC_ERA_KEYWORDS)) {
      if (keywords.some(kw => lower.includes(kw))) return era;
    }
    return "Unknown";
  }

  function classifyClassicHotLead(title: string, price: number | null): boolean {
    const lower = title.toLowerCase();
    const hotKeywords = [
      "barn find", "estate sale", "must sell", "obo", "or best offer",
      "project", "needs work", "numbers matching", "matching numbers",
      "no reserve", "moving", "divorce", "rare", "one owner",
      "original", "survivor", "low miles", "low mileage", "garage kept",
    ];
    const hasKeyword = hotKeywords.some(kw => lower.includes(kw));
    if (hasKeyword) return true;
    if (price && price > 0 && price < 15000) return true;
    return false;
  }

  async function runClassicCarScrape(
    scrapeId: number,
    area: string,
    radius: number,
    sources: string[],
    searchKeywords: string,
    era: string,
    hibidKeywords?: string[]
  ) {
    try {
      if (!process.env.APIFY_API_TOKEN) {
        throw new Error("APIFY_API_TOKEN is not configured");
      }

      const { ApifyClient } = await import("apify-client");
      const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

      let allLeads: any[] = [];

      const customTerms = searchKeywords
        ? searchKeywords.split(",").map(s => s.trim()).filter(Boolean)
        : CLASSIC_SEARCH_TERMS.slice(0, 5);

      if (sources.includes("craigslist")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Craigslist for classic cars in ${area}...`,
          logType: "searching",
          status: "running",
        });

        try {
          const areaSlug = area.toLowerCase().replace(/,.*$/, "").trim().replace(/\s+/g, "").replace(/[^a-z]/g, "");
          const classicPostalCode = await getZipCodeForArea(area);

          for (const term of customTerms.slice(0, 3)) {
            const searchUrl = `https://${areaSlug}.craigslist.org/search/cto?search_distance=${radius}&postal=${classicPostalCode}&query=${encodeURIComponent(term)}`;

            const input = {
              startUrls: [{ url: searchUrl }],
              pageFunction: `async function pageFunction(context) {
                const { $, request } = context;
                const results = [];
                const seenTitles = new Set();
                const pageUrl = request.url || '';
                const isCarPage = pageUrl.includes('/cto') || pageUrl.includes('/cta') || pageUrl.includes('cars') || pageUrl.includes('auto');
                if (!isCarPage) return results;
                $('li.cl-static-search-result, li.cl-search-result, .result-row, .cl-search-result-item, li[data-pid]').each((i, el) => {
                  if (results.length >= 30) return false;
                  const $el = $(el);
                  const title = ($el.find('.titlestring').text() || $el.find('.posting-title .label').text() || $el.find('.result-title').text() || $el.find('a .label').text() || $el.find('a').first().text()).trim();
                  const price = ($el.find('.priceinfo').text() || $el.find('.result-price').text() || $el.find('.price').text()).trim();
                  const link = $el.find('a').attr('href') || '';
                  const location = ($el.find('.meta').text() || $el.find('.result-hood').text() || $el.find('.location').text()).trim();
                  if (!title || title.length < 4 || seenTitles.has(title)) return;
                  const lower = title.toLowerCase();
                  const junkWords = ['wanted', 'looking for', 'iso ', 'in search of', 'wtb', 'will buy', 'hiring', 'job', 'room for rent', 'apartment', 'house for', 'land for'];
                  if (junkWords.some(w => lower.includes(w))) return;
                  seenTitles.add(title);
                  const imgEl = $el.find('img').first();
                  const imgSrc = imgEl.attr('src') || imgEl.attr('data-src') || imgEl.attr('srcset')?.split(' ')[0] || null;
                  const thumbUrl = imgSrc && imgSrc.startsWith('http') ? imgSrc.replace(/_\d+x\d+\./, '_600x450.') : null;
                  results.push({
                    title,
                    price: price || 'No price listed',
                    url: link.startsWith('http') ? link : request.url.split('/search')[0] + link,
                    location: location || '${area}',
                    source: 'craigslist',
                    image: thumbUrl,
                    images: thumbUrl ? [thumbUrl] : [],
                  });
                });
                return results;
              }`,
              maxRequestsPerCrawl: 3,
              proxyConfiguration: { useApifyProxy: true },
            };

            try {
              const run = await client.actor("apify/cheerio-scraper").call(input, { waitSecs: 90 });
              const { items } = await client.dataset(run.defaultDatasetId).listItems();

              const flatItems = items.flatMap((item: any) =>
                Array.isArray(item) ? item : (item.title ? [item] : [])
              );

              allLeads.push(...flatItems);
              broadcastToClients({
                type: "classic_scrape_update",
                scrapeId,
                message: `Found ${flatItems.length} listings for "${term}"`,
                logType: "info",
                status: "running",
              });
            } catch (termErr: any) {
              log(`CL classic search for "${term}" error: ${termErr.message}`, "scraper");
            }
          }
        } catch (clErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Craigslist error: ${clErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      if (sources.includes("facebook")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Facebook Marketplace for classic cars in ${area}...`,
          logType: "searching",
          status: "running",
        });

        try {
          const citySlug = area.toLowerCase().replace(/,.*$/, "").trim().replace(/\s+/g, "-");
          const fbSearchTerm = customTerms[0] || "classic car";
          const fbInput = {
            startUrls: [
              { url: `https://www.facebook.com/marketplace/${citySlug}/vehicles?query=${encodeURIComponent(fbSearchTerm)}&exact=false` }
            ],
            maxItems: 30,
            proxyConfiguration: { useApifyProxy: true, apifyProxyGroups: ["RESIDENTIAL"] },
          };

          const fbRun = await client.actor("apify/facebook-marketplace-scraper").call(fbInput, { waitSecs: 120 });
          const { items: fbItems } = await client.dataset(fbRun.defaultDatasetId).listItems();

          const fbLeads = fbItems.map((item: any) => ({
            title: item.title || item.name || "Untitled",
            price: item.price || item.formattedPrice || null,
            url: item.url || item.link || null,
            listing_url: item.url || item.link || null,
            image_url: item.image || item.imageUrl || item.thumbnailUrl || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.sellerLocation || area,
            source: "facebook",
          }));

          allLeads.push(...fbLeads);
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Facebook returned ${fbLeads.length} classic car listings`,
            logType: "info",
            status: "running",
          });
        } catch (fbErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Facebook error: ${fbErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      // Hemmings.com scraping
      if (sources.includes("hemmings")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Hemmings for classic cars...`,
          logType: "searching",
          status: "running",
        });

        try {
          const hemmingsSearch = customTerms[0] || "classic car";
          const hemmingsInput = {
            startUrls: [
              { url: `https://www.hemmings.com/classifieds/cars-trucks-for-sale?q=${encodeURIComponent(hemmingsSearch)}` }
            ],
            maxItems: 30,
          };

          const hemmingsRun = await client.actor("ecomscrape/hemmings-cars-search-scraper").call(hemmingsInput, { waitSecs: 120 });
          const { items: hemmingsItems } = await client.dataset(hemmingsRun.defaultDatasetId).listItems();

          const hemmingsLeads = hemmingsItems.map((item: any) => ({
            title: item.title || item.name || item.heading || "Untitled",
            price: item.price || item.askingPrice || item.formattedPrice || null,
            url: item.url || item.link || item.detailUrl || null,
            listing_url: item.url || item.link || item.detailUrl || null,
            image_url: item.image || item.imageUrl || item.thumbnailUrl || item.mainImage || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.sellerLocation || item.dealerLocation || area,
            source: "hemmings",
            year: item.year || null,
            make: item.make || null,
            model: item.model || null,
            vin: item.vin || null,
            mileage: item.mileage || null,
          }));

          allLeads.push(...hemmingsLeads);
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Hemmings returned ${hemmingsLeads.length} classic car listings`,
            logType: "info",
            status: "running",
          });
        } catch (hemErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Hemmings error: ${hemErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      // ClassicCars.com scraping
      if (sources.includes("classiccars")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching ClassicCars.com for listings...`,
          logType: "searching",
          status: "running",
        });

        try {
          const ccSearch = customTerms[0] || "classic";
          const ccInput = {
            startUrls: [
              { url: `https://classiccars.com/listings/find/all-years/${encodeURIComponent(ccSearch)}` }
            ],
            maxItems: 30,
          };

          const ccRun = await client.actor("ecomscrape/classiccars-com-search-scraper").call(ccInput, { waitSecs: 120 });
          const { items: ccItems } = await client.dataset(ccRun.defaultDatasetId).listItems();

          const ccLeads = ccItems.map((item: any) => ({
            title: item.title || item.name || item.heading || "Untitled",
            price: item.price || item.askingPrice || item.formattedPrice || null,
            url: item.url || item.link || item.detailUrl || null,
            listing_url: item.url || item.link || item.detailUrl || null,
            image_url: item.image || item.imageUrl || item.thumbnailUrl || item.mainImage || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.dealerLocation || item.sellerLocation || area,
            source: "classiccars",
            year: item.year || null,
            make: item.make || null,
            model: item.model || null,
            vin: item.vin || null,
            mileage: item.mileage || item.odometer || null,
          }));

          allLeads.push(...ccLeads);
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `ClassicCars.com returned ${ccLeads.length} listings`,
            logType: "info",
            status: "running",
          });
        } catch (ccErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `ClassicCars.com error: ${ccErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      // Copart auction scraping
      if (sources.includes("copart")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Copart auctions for classic vehicles...`,
          logType: "searching",
          status: "running",
        });

        try {
          const copartSearch = customTerms[0] || "classic";
          const copartInput = {
            startUrls: [
              { url: `https://www.copart.com/lotSearchResults/?free=true&query=${encodeURIComponent(copartSearch)}` }
            ],
            maxItems: 25,
          };

          const copartRun = await client.actor("parseforge/copart-public-search-scraper").call(copartInput, { waitSecs: 120 });
          const { items: copartItems } = await client.dataset(copartRun.defaultDatasetId).listItems();

          const copartLeads = copartItems.map((item: any) => ({
            title: item.title || item.lotTitle || item.name || `${item.year || ""} ${item.make || ""} ${item.model || ""}`.trim() || "Untitled",
            price: item.currentBid || item.buyItNowPrice || item.price || null,
            url: item.url || item.lotUrl || item.link || null,
            listing_url: item.url || item.lotUrl || item.link || null,
            image_url: item.image || item.imageUrl || item.thumbnailUrl || item.lotImage || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.yardName || item.yardCity || area,
            source: "copart",
            year: item.year || null,
            make: item.make || null,
            model: item.model || null,
            vin: item.vin || null,
            mileage: item.odometer || item.mileage || null,
          }));

          allLeads.push(...copartLeads);
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Copart returned ${copartLeads.length} auction listings`,
            logType: "info",
            status: "running",
          });
        } catch (copartErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Copart error: ${copartErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      // Bring a Trailer auction scraping
      if (sources.includes("bat")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Bring a Trailer auctions for "${customTerms[0] || "all listings"}"...`,
          logType: "searching",
          status: "running",
        });

        try {
          const batSearch = customTerms[0] || "";
          const batUrl = batSearch
            ? `https://bringatrailer.com/search/?s=${encodeURIComponent(batSearch)}`
            : `https://bringatrailer.com/auctions/`;
          const batInput = {
            startUrl: batUrl,
            maxItems: 25,
          };

          const batRun = await client.actor("parseforge/bringatrailer-auctions-scraper").call(batInput, { waitSecs: 120 });
          const { items: batItems } = await client.dataset(batRun.defaultDatasetId).listItems();

          const batLeads = batItems.map((item: any) => ({
            title: item.listingTitle || item.title || item.name || item.auctionTitle || "Untitled",
            price: item.currentBid || item.highBid || item.price || item.soldPrice || null,
            url: item.listingUrl || item.url || item.auctionUrl || item.link || null,
            listing_url: item.listingUrl || item.url || item.auctionUrl || item.link || null,
            image_url: item.imagePreviewUrl || item.image || item.imageUrl || item.thumbnailUrl || item.mainImage || null,
            listing_photos: extractListingPhotos(item),
            location: item.location || item.sellerLocation || "",
            source: "bat",
            year: item.modelYear || item.year || null,
            make: item.make || null,
            model: item.model || null,
            vin: item.vin || null,
            mileage: item.mileage || item.odometer || null,
          }));

          allLeads.push(...batLeads);
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Bring a Trailer returned ${batLeads.length} auction listings`,
            logType: "info",
            status: "running",
          });
        } catch (batErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Bring a Trailer error: ${batErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      // Cars & Bids auction scraping
      if (sources.includes("carsandbids")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching Cars & Bids auctions...`,
          logType: "searching",
          status: "running",
        });

        try {
          const cabInput = {
            urls: [{ url: "https://carsandbids.com/" }],
            onlyLiveAuctions: false,
            maxNumberOfResults: 25,
          };

          const cabRun = await client.actor("ivanvs/cars-and-bids-scraper").call(cabInput, { waitSecs: 120 });
          const { items: cabItems } = await client.dataset(cabRun.defaultDatasetId).listItems();

          const cabActiveLeads = cabItems
            .filter((item: any) => {
              const status = (item.status || item.auctionStatus || "").toLowerCase();
              return !status.includes("sold") && !status.includes("ended") && !status.includes("closed");
            })
            .map((item: any) => ({
              title: item.title || item.name || item.carTitle || "Untitled",
              price: item.currentBid || item.price || item.highestBid || null,
              url: item.url || item.auctionUrl || item.link || null,
              listing_url: item.url || item.auctionUrl || item.link || null,
              image_url: item.image || item.imageUrl || item.thumbnailUrl || item.mainImage || null,
              listing_photos: extractListingPhotos(item),
              location: item.location || item.sellerLocation || "",
              source: "carsandbids",
              year: item.year || null,
              make: item.make || null,
              model: item.model || null,
              vin: item.vin || null,
              mileage: item.mileage || item.odometer || null,
            }));

          allLeads.push(...cabActiveLeads);

          const cabClassicComps = cabItems
            .filter((item: any) => {
              const status = (item.status || item.auctionStatus || "").toLowerCase();
              return status.includes("sold") || status.includes("ended") || status.includes("closed");
            })
            .map((item: any) => ({
              source: "carsandbids" as string,
              title: item.title || item.name || item.carTitle || "Untitled",
              year: item.year ? parseInt(String(item.year)) : null,
              make: item.make || null,
              model: item.model || null,
              soldPrice: parsePrice(item.soldPrice || item.currentBid || item.highestBid || item.price),
              auctionDate: item.endDate || item.soldDate || item.auctionEndDate || null,
              auctionHouse: "Cars & Bids",
              location: item.location || item.sellerLocation || "",
              imageUrl: item.image || item.imageUrl || item.thumbnailUrl || null,
              listingUrl: item.url || item.auctionUrl || null,
              lotNumber: null,
              bidCount: item.bidCount || item.numberOfBids || null,
              buyerPremium: item.buyerPremium || null,
              status: "sold" as string,
            }));

          if (cabClassicComps.length > 0) {
            await storage.createAuctionComps(cabClassicComps);
          }

          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Cars & Bids: ${cabActiveLeads.length} active auctions, ${cabClassicComps.length} completed sales stored`,
            logType: "info",
            status: "running",
          });
        } catch (cabErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `Cars & Bids error: ${cabErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      if (sources.includes("hibid")) {
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Searching HiBid auctions for classic vehicles...`,
          logType: "searching",
          status: "running",
        });

        try {
          const hibidSearchTerms = (hibidKeywords && hibidKeywords.length > 0)
            ? hibidKeywords
            : (customTerms.length > 0 ? customTerms.slice(0, 3) : ["classic car"]);

          const seenHibidUrls = new Set<string>();
          let allHibidItems: any[] = [];

          for (const keyword of hibidSearchTerms) {
            broadcastToClients({
              type: "classic_scrape_update",
              scrapeId,
              message: `HiBid: searching "${keyword}"...`,
              logType: "searching",
              status: "running",
            });
            const hibidInput = {
              keyword,
              startUrls: [{ url: "https://hibid.com/lots/40010/cars-and-vehicles/cars" }],
              maxPages: 5,
            };
            const hibidRun = await client.actor("lexis-solutions/hibid-com-scraper").call(hibidInput, { waitSecs: 120 });
            const { items } = await client.dataset(hibidRun.defaultDatasetId).listItems();
            for (const item of items as any[]) {
              const dedupeKey = String(item.url || item.lotUrl || item.lotNumber || item.title || "");
              if (!dedupeKey || seenHibidUrls.has(dedupeKey)) continue;
              seenHibidUrls.add(dedupeKey);
              allHibidItems.push(item);
            }
          }

          const hibidLeads = allHibidItems
            .filter((item: any) => {
              const hasBid = item.currentBid || item.highBid;
              const price = parseFloat(String(item.currentBid || item.highBid || item.price || 0));
              if (!hasBid && price <= 0) return false;
              return true;
            })
            .map((item: any) => ({
              title: item.title || item.name || item.lotTitle || item.itemName || "Untitled",
              price: item.currentBid || item.highBid || item.price || item.startingBid || null,
              url: item.url || item.lotUrl || item.link || null,
              listing_url: item.url || item.lotUrl || item.link || null,
              image_url: item.image || item.imageUrl || item.primaryImage || item.thumbnailUrl || null,
              listing_photos: extractListingPhotos(item),
              location: item.location || item.auctionLocation || (item.auctionInfo && item.auctionInfo.Location) || area,
              source: "hibid",
              year: item.year || null,
              make: item.make || null,
              model: item.model || null,
              vin: item.vin || null,
              mileage: item.mileage || item.odometer || null,
            }));

          allLeads.push(...hibidLeads);

          const auctionCompsToStore = allHibidItems
            .filter((item: any) => {
              const status = (item.status || item.lotStatus || "").toLowerCase();
              return status.includes("sold") || status.includes("closed") || status.includes("ended");
            })
            .map((item: any) => ({
              source: "hibid" as string,
              title: item.title || item.name || item.lotTitle || "Untitled",
              year: item.year ? parseInt(String(item.year)) : null,
              make: item.make || null,
              model: item.model || null,
              soldPrice: parsePrice(item.soldPrice || item.highBid || item.currentBid || item.price),
              auctionDate: item.saleDate || item.endDate || (item.auctionInfo && item.auctionInfo["Date(s)"]) || null,
              auctionHouse: item.companyName || item.auctioneerName || null,
              location: item.location || item.auctionLocation || area,
              imageUrl: item.image || item.imageUrl || item.primaryImage || null,
              listingUrl: item.url || item.lotUrl || null,
              lotNumber: item.lotNumber || item.lotNum || null,
              bidCount: item.bidCount || null,
              buyerPremium: item.buyerPremium || (item.auctionInfo && item.auctionInfo["Buyer Premium"]) || null,
              status: "sold" as string,
            }));

          if (auctionCompsToStore.length > 0) {
            await storage.createAuctionComps(auctionCompsToStore);
          }

          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `HiBid returned ${hibidLeads.length} auction listings across ${hibidSearchTerms.length} keyword(s) (${auctionCompsToStore.length} completed sales stored as comps)`,
            logType: "info",
            status: "running",
          });
        } catch (hibidErr: any) {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `HiBid error: ${hibidErr.message}`,
            logType: "warning",
            status: "running",
          });
        }
      }

      const seenTitles = new Set<string>();
      const dedupedLeads = allLeads.filter(item => {
        const key = (item.title || "").toLowerCase().trim();
        if (seenTitles.has(key)) return false;
        seenTitles.add(key);
        return true;
      });

      if (dedupedLeads.length === 0) {
        await storage.updateClassicScrape(scrapeId, { status: "completed" });
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Search complete. No classic car listings found in ${area}.`,
          logType: "warning",
          status: "completed",
        });
        return;
      }

      broadcastToClients({
        type: "classic_scrape_update",
        scrapeId,
        message: `Processing ${dedupedLeads.length} classic car listings...`,
        logType: "info",
        status: "running",
      });

      let hotCount = 0;
      const leadsToInsert = dedupedLeads.map((item: any) => {
        const title = item.title || "Untitled";
        const price = parsePrice(item.price);
        const parsed = parseTitleForVehicleInfo(title);
        const isHot = classifyClassicHotLead(title, price);
        if (isHot) hotCount++;
        const itemYear = item.year ? parseInt(item.year) : null;
        const detectedEra = detectEra(title, itemYear || parsed.year);

        return {
          scrapeId,
          title,
          price,
          year: itemYear || parsed.year,
          make: item.make || parsed.make,
          model: item.model || parsed.model,
          trim: null as string | null,
          bodyStyle: null as string | null,
          engine: null as string | null,
          transmission: null as string | null,
          exteriorColor: null as string | null,
          mileage: item.mileage ? (parseInt(String(item.mileage).replace(/[^0-9]/g, "")) || null) : null,
          vin: item.vin || null,
          listingUrl: item.listing_url || item.url || null,
          imageUrl: item.image_url || item.imageUrl || null,
          source: item.source || "craigslist",
          location: item.location || area,
          era: detectedEra,
          restorationStatus: null as string | null,
          auctionEstimateLow: null as number | null,
          auctionEstimateHigh: null as number | null,
          valuationConfidence: null as number | null,
          isHot: isHot ? 1 : 0,
          dealScore: null as number | null,
          aiReasoning: null as string | null,
          agentStatus: "Analyzing" as "Analyzing" | "Completed" | "Flagged",
        };
      });

      const insertedLeads = await storage.createClassicLeads(leadsToInsert);

      await storage.updateClassicScrape(scrapeId, {
        totalListings: insertedLeads.length,
        hotLeadsFound: hotCount,
      });

      broadcastToClients({
        type: "classic_scrape_update",
        scrapeId,
        message: `Found ${insertedLeads.length} listings (${hotCount} HOT). Starting AI valuation...`,
        logType: "info",
        status: "running",
      });

      if (process.env.OPENAI_API_KEY) {
        const leadsForAi = insertedLeads.map(l => ({
          title: l.title,
          price: l.price,
          location: l.location,
          year: l.year,
          make: l.make,
          model: l.model,
        }));

        const results = await analyzeClassicLeadsBatched(leadsForAi, (batchNum, totalBatches, batchResults) => {
          broadcastToClients({
            type: "classic_scrape_update",
            scrapeId,
            message: `AI valuation batch ${batchNum}/${totalBatches} complete (${batchResults.length} vehicles analyzed)`,
            logType: "info",
            status: "running",
          });
        });

        let flaggedCount = 0;
        for (const result of results) {
          const lead = insertedLeads[result.index - 1];
          if (!lead) continue;

          const isFlagged = result.agent_status === "Flagged";
          if (isFlagged) flaggedCount++;

          await storage.updateClassicLead(lead.id, {
            dealScore: result.deal_score,
            auctionEstimateLow: result.auction_estimate_low,
            auctionEstimateHigh: result.auction_estimate_high,
            valuationConfidence: result.valuation_confidence,
            era: result.era || lead.era,
            restorationStatus: result.restoration_status,
            bodyStyle: result.body_style,
            aiReasoning: result.ai_reasoning,
            agentStatus: result.agent_status,
            isHot: isFlagged ? 1 : lead.isHot,
          });
        }

        const finalHotCount = hotCount + flaggedCount;
        await storage.updateClassicScrape(scrapeId, {
          status: "completed",
          hotLeadsFound: finalHotCount,
        });

        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Complete! ${insertedLeads.length} classics found, ${finalHotCount} deals flagged.`,
          logType: "success",
          status: "completed",
        });
      } else {
        await storage.updateClassicScrape(scrapeId, { status: "completed" });
        broadcastToClients({
          type: "classic_scrape_update",
          scrapeId,
          message: `Complete! ${insertedLeads.length} classic cars found (${hotCount} HOT). AI valuation skipped (no API key).`,
          logType: "success",
          status: "completed",
        });
      }
    } catch (error: any) {
      log(`Classic scrape error: ${error.message}`, "scraper");
      await storage.updateClassicScrape(scrapeId, { status: "failed" });
      broadcastToClients({
        type: "classic_scrape_update",
        scrapeId,
        message: `Classic car scrape failed: ${error.message}`,
        logType: "warning",
        status: "failed",
      });
    }
  }

  app.post("/api/classic/scrapes/launch", async (req, res) => {
    try {
      const parsed = insertClassicScrapeSchema.pick({ targetArea: true, searchRadius: true }).parse(req.body);
      const requestedSources: string[] = Array.isArray(req.body.sources) ? req.body.sources : ["craigslist"];
      const sourcesStr = requestedSources.join(",");
      const searchKeywords = req.body.searchKeywords || "";
      const era = req.body.era || "all";
      const hibidKeywordsRaw: string = req.body.hibidKeywords || "";
      const hibidKeywords: string[] = hibidKeywordsRaw
        .split(",").map((s: string) => s.trim()).filter(Boolean);

      if (!process.env.APIFY_API_TOKEN) {
        res.status(400).json({ message: "APIFY_API_TOKEN is not configured. Add it as a secret to enable scraping." });
        return;
      }

      const scrape = await storage.createClassicScrape({
        targetArea: parsed.targetArea,
        searchRadius: parsed.searchRadius,
        performedBy: "system",
        status: "running",
        sources: sourcesStr,
        searchKeywords,
        era,
        hotLeadsFound: 0,
        totalListings: 0,
      });

      runClassicCarScrape(scrape.id, parsed.targetArea, parsed.searchRadius, requestedSources, searchKeywords, era, hibidKeywords.length ? hibidKeywords : undefined);

      res.json({ scrapeId: scrape.id });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // =============================================
  // Classic Car Market Valuator
  // =============================================
  const classicValuationCache = new Map<string, { response: any; timestamp: number }>();
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  app.post("/api/classic-valuator", async (req, res) => {
    try {
      const validAreas = ["newyork", "losangeles", "chicago", "houston", "phoenix", "philadelphia", "dallas", "atlanta", "miami", "detroit", "seattle", "denver", "nashville", "portland", "lasvegas", "austin", "charlotte", "sandiego", "sfbay", "tampa", "sanantonio", "boston", "orlando", "minneapolis", "raleigh", "stlouis", "sacramento", "kansascity", "indianapolis", "cleveland"];
      const schema = z.object({
        year: z.coerce.number().min(1885),
        make: z.string().min(1),
        model: z.string().min(1),
        trim: z.string().optional().default(""),
        conditionGrade: z.coerce.number().min(1).max(5),
        mileage: z.coerce.number().optional(),
        area: z.string().optional().default("newyork").refine(v => validAreas.includes(v), { message: "Invalid metro area" }),
      });

      const parsed = schema.parse(req.body);
      const conditionLabels: Record<number, string> = {
        1: "Concours (Show Quality)",
        2: "Excellent",
        3: "Good (Driver Quality)",
        4: "Fair",
        5: "Project / Parts Car",
      };
      const conditionLabel = conditionLabels[parsed.conditionGrade] || "Unknown";
      const vehicleStr = `${parsed.year} ${parsed.make} ${parsed.model}${parsed.trim ? " " + parsed.trim : ""}`;

      const cacheKey = `${parsed.year}-${parsed.make.toLowerCase()}-${parsed.model.toLowerCase()}-${(parsed.trim || "").toLowerCase()}-${parsed.conditionGrade}-${parsed.mileage || 0}-${parsed.area}`;

      log(`Classic Valuator: Appraising ${vehicleStr}, Condition ${parsed.conditionGrade} (${conditionLabel})`, "vin");

      const cached = classicValuationCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        log(`Classic Valuator: Full cache hit for ${vehicleStr}`, "vin");
        return res.json(cached.response);
      }

      const openaiKey = process.env.OPENAI_API_KEY;
      const apifyToken = process.env.APIFY_API_TOKEN;

      let valuation: any = null;
      if (openaiKey) {
        try {
          const OpenAI = (await import("openai")).default;
          const openai = new OpenAI({ apiKey: openaiKey });

          const isMuscleEra = parsed.year < 1980;
          const isModernClassic = parsed.year >= 1980 && parsed.year <= 2010;
          const americanMakes = ["chevrolet", "chevy", "ford", "dodge", "plymouth", "pontiac", "buick", "oldsmobile", "amc", "cadillac", "lincoln", "mercury", "chrysler", "gmc", "shelby"];
          const isAmericanMake = americanMakes.some(m => parsed.make.toLowerCase().includes(m));
          const isMuscle = isMuscleEra && isAmericanMake;

          let sourceWeightInstructions = `\nSOURCE WEIGHTING INSTRUCTIONS:
When calculating your valuation, apply these source weights to prioritize the most relevant auction data:
`;
          if (isMuscle) {
            sourceWeightInstructions += `This is a pre-1980 American car (likely muscle/classic). Apply these weights:
- Mecum: 1.20x weight (primary source for American muscle — highest volume of muscle car transactions)
- Barrett-Jackson: 1.10x weight (strong for American classics)
- Bring a Trailer: 1.00x weight (good data but skews toward enthusiast market)
- Cars & Bids: 0.90x weight (better for newer models, less relevant for pre-1980)
- AutoHunter: 0.90x weight (emerging platform, less historical data)
- RM Sotheby's: 1.00x weight (high-end, may skew values upward)
- Hagerty: 1.00x weight (insurance-based, good baseline reference)
`;
          } else if (isModernClassic) {
            sourceWeightInstructions += `This is a 1980-2010 model. Apply these weights:
- Cars & Bids: 1.15x weight (strongest source for 1980-2010 enthusiast cars)
- AutoHunter: 1.10x weight (good coverage of this era)
- Bring a Trailer: 1.10x weight (excellent for modern classics)
- Mecum: 0.95x weight (less focus on this era)
- Barrett-Jackson: 0.90x weight (less relevant for this segment)
- RM Sotheby's: 0.85x weight (usually too high-end for this segment)
- Hagerty: 1.00x weight (good baseline reference)
`;
          } else {
            sourceWeightInstructions += `Apply standard equal weights across all sources:
- Bring a Trailer: 1.00x weight
- Cars & Bids: 1.00x weight
- Mecum: 1.00x weight
- Barrett-Jackson: 1.00x weight
- AutoHunter: 1.00x weight
- RM Sotheby's: 1.00x weight
- Hagerty: 1.00x weight
`;
          }
          sourceWeightInstructions += `\nIn your notableAuctionResults, include a "weight" field (number) showing the source weight applied.
In your response, include a "sourceWeights" object showing the weights used for each source.
Ensure the final baseAuctionAverage is the WEIGHTED average, not a simple average.\n`;

          const prompt = `You are an expert classic/vintage car appraiser with deep knowledge of auction results from Bring a Trailer, Cars & Bids, Mecum, Barrett-Jackson, RM Sotheby's, AutoHunter, AllCollectorCars, and Hagerty valuation guides. You also have deep "tribal knowledge" — you know the model-specific issues, common flaws, and hidden value killers that only experienced enthusiasts and mechanics know about.

Appraise this vehicle: ${vehicleStr}
Condition Grade: ${parsed.conditionGrade} (${conditionLabel})${parsed.mileage ? `\nMileage: ${parsed.mileage.toLocaleString()} miles` : ""}
${sourceWeightInstructions}

CRITICAL VALUATION METHODOLOGY — follow these steps precisely:
1. RECALL specific, real auction results for this exact make/model (or closest variant) from Bring a Trailer, Mecum, Barrett-Jackson, Cars & Bids, RM Sotheby's, and other major auction houses. For each result, you MUST provide the auction house name, the approximate sale date (month and year), the hammer price in USD, and a brief note about the car's condition or significance. Do NOT fabricate results — only cite sales you have data on.
2. APPLY the source weights above to compute a weighted average of these results. Show your work by including the weight applied to each notable result.
3. APPLY the condition multiplier to the weighted average to get the adjusted value.
4. DERIVE rangeLow and rangeHigh from the spread of actual comparable sales, not by arbitrary percentage offsets.
5. SET your confidence score based on: (a) how many real comparable sales you found, (b) how recent they are, (c) how closely they match this exact configuration. If you have fewer than 3 strong comparables, confidence should be below 60.

Provide a JSON response with these fields:
{
  "baseAuctionAverage": <number - WEIGHTED average of recent auction results in USD for this model in Good/driver condition, applying the source weights above>,
  "adjustedValue": <number - value adjusted for the specified condition grade>,
  "rangeLow": <number - low end of the value range for this condition, derived from lowest comparable sale adjusted for condition>,
  "rangeHigh": <number - high end of the value range for this condition, derived from highest comparable sale adjusted for condition>,
  "confidence": <number 1-100 - how confident you are based on number and quality of comparables>,
  "marketHeat": <"Rising" | "Stable" | "Cooling" - based on whether recent sales trend higher, flat, or lower than historical average>,
  "marketHeatReason": <string - brief explanation of the market trend citing specific price movements>,
  "conditionMultiplier": <number - the multiplier applied (e.g. 1.4 for Concours, 1.0 for Good, 0.4 for Project)>,
  "notableAuctionResults": [
    {"venue": "<auction house name>", "price": <number - hammer price in USD>, "date": "<month and year of sale, e.g. March 2024>", "notes": "<condition, mileage, or notable features of that specific car>", "weight": <number - source weight applied>}
  ],
  "appraisalNarrative": <string - 2-3 sentence professional appraisal narrative explaining the value, referencing specific comparable sales, and noting desirability factors>,
  "era": <string - e.g. "Pre-War", "1950s", "Muscle Era (1960s-70s)", "1980s", "Modern Classic (1990s-2000s)">,
  "desirabilityFactors": [<string array of what makes this car valuable or not, e.g. "Iconic muscle car", "Strong collector following", "Limited production">],
  "investmentOutlook": <"Strong Buy" | "Buy" | "Hold" | "Sell" - investment recommendation>,
  "knownIssues": [
    {
      "issue": "<specific known problem for this exact make/model/year, e.g. IMS bearing failure on 996 Porsche, cab corner rust on Squarebody Chevy, timing chain tensioner on M62 BMW>",
      "severity": <"Critical" | "Major" | "Moderate" | "Minor">,
      "estimatedCost": <number - typical repair cost in USD>,
      "question": "<yes/no question to ask the buyer, e.g. Has the IMS bearing been replaced?, Are the cab corners solid?>",
      "context": "<1 sentence explaining why this matters for value>"
    }
  ],
  "marketVelocity": {
    "auctionSellThroughPct": <number 0-100 - estimated percentage of these cars that sell when brought to auction>,
    "avgDaysOnMarket": <number - estimated average days a listing stays active before selling>,
    "priceDirection12Month": <number - estimated percentage price change over last 12 months, positive or negative>,
    "bubbleRisk": <"Low" | "Medium" | "High" - risk that current prices are inflated beyond sustainable levels>,
    "bubbleRiskReason": <string - 1 sentence explanation>,
    "demandLevel": <"Very High" | "High" | "Moderate" | "Low" | "Niche">,
    "buyerPool": <string - describe the typical buyer, e.g. "Baby boomer nostalgia buyers", "Young enthusiast restorers", "Institutional collectors">
  }
}

Condition Multiplier Guidelines:
- Grade 1 (Concours): 1.35-1.50x base (show-winning, frame-off restoration or exceptional original)
- Grade 2 (Excellent): 1.10-1.25x base (well-maintained, minor cosmetic wear only)
- Grade 3 (Good): 1.00x base (solid driver, everything works, normal wear)
- Grade 4 (Fair): 0.65-0.80x base (runs/drives, needs cosmetic/mechanical attention)
- Grade 5 (Project): 0.30-0.50x base (needs major restoration, may not run)

IMPORTANT for knownIssues: Think like a mechanic or enthusiast who has owned this exact car. What are the 2-5 specific, well-known problems that EVERY buyer of this make/model should check? These should be model-specific "tribal knowledge" issues, NOT generic car problems. For example:
- Porsche 911 (996): IMS bearing failure ($3,000-5,000 if not done)
- Squarebody Chevy truck: Cab corner rust, rocker panel rot
- E30 BMW: Timing belt (interference engine), subframe cracks
- Ford 289/302: Timing chain stretch, valve seal leaks
- Pontiac GTO: Frame rot at body mount points
- Datsun 240Z: Floorpan rust, strut tower rust-through

ACCURACY REQUIREMENTS:
- Only cite auction results you have actual knowledge of. Do not invent prices or dates.
- If you have limited data on this specific model, say so in the narrative and lower confidence.
- The baseAuctionAverage MUST be mathematically derivable from the notableAuctionResults you provide.
- Be consistent: if you run this appraisal again for the same vehicle, your cited results and values should be the same because they're based on real data points.

Return ONLY valid JSON.`;

          const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "system", content: "You are a precise, data-driven classic car appraiser. Always cite specific, real auction results. Be deterministic — the same vehicle query should produce the same valuation." }, { role: "user", content: prompt }],
            temperature: 0.05,
            max_tokens: 3000,
          });

          const content = response.choices[0]?.message?.content || "";
          const jsonMatch = content.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            valuation = JSON.parse(jsonMatch[0]);
          }
        } catch (aiErr: any) {
          log(`Classic Valuator AI error: ${aiErr.message}`, "vin");
        }
      }

      // 2. Craigslist comparable listings via Apify
      let comps: any[] = [];
      if (apifyToken) {
        try {
          const { ApifyClient } = await import("apify-client");
          const client = new ApifyClient({ token: apifyToken });
          const searchQuery = `${parsed.make} ${parsed.model}`.trim();
          const searchArea = parsed.area;

          const startUrls = [
            `https://${searchArea}.craigslist.org/search/cta?query=${encodeURIComponent(searchQuery)}`,
            `https://${searchArea}.craigslist.org/search/cto?query=${encodeURIComponent(searchQuery)}`,
          ];

          const input = {
            startUrls: startUrls.map(url => ({ url })),
            pageFunction: `async function pageFunction(context) {
              const { $, request } = context;
              const results = [];
              const seenTitles = new Set();
              $('li.cl-static-search-result, li.cl-search-result, .result-row, .cl-search-result-item, li[data-pid]').each((i, el) => {
                if (results.length >= 15) return false;
                const $el = $(el);
                const title = ($el.find('.titlestring').text() || $el.find('.posting-title .label').text() || $el.find('.result-title').text() || $el.find('a .label').text() || $el.find('a').first().text()).trim();
                const price = ($el.find('.priceinfo').text() || $el.find('.result-price').text() || $el.find('.price').text()).trim();
                const link = $el.find('a').attr('href') || '';
                const location = ($el.find('.meta .subreddit').text() || $el.find('.result-hood').text() || $el.find('.meta').text() || $el.find('.location').text()).trim();
                if (title && title.length > 3 && !seenTitles.has(title)) {
                  seenTitles.add(title);
                  results.push({
                    title,
                    price: price || 'No price listed',
                    url: link.startsWith('http') ? link : request.url.split('/search')[0] + link,
                    location: location || '${searchArea}',
                  });
                }
              });
              return results;
            }`,
            maxPagesPerCrawl: 2,
            maxConcurrency: 1,
          };

          const run = await client.actor("apify/cheerio-scraper").call(input, { waitSecs: 60 });
          const { items } = await client.dataset(run.defaultDatasetId).listItems();

          for (const item of items) {
            if (Array.isArray(item)) {
              comps.push(...item);
            } else if (item.title) {
              comps.push(item);
            }
          }

          comps = comps.slice(0, 10).map(c => ({
            title: c.title || "Untitled",
            price: c.price || "No price",
            url: c.url || "",
            location: c.location || searchArea,
          }));

          log(`Classic Valuator: Found ${comps.length} comparable listings for ${vehicleStr}`, "vin");
        } catch (compErr: any) {
          log(`Classic Valuator comps error: ${compErr.message}`, "vin");
        }
      }

      // Parse prices from comps for market analysis
      const compPrices = comps
        .map(c => {
          const match = (c.price || "").replace(/,/g, "").match(/(\d+)/);
          return match ? parseInt(match[1]) : null;
        })
        .filter((p): p is number => p !== null && p > 500);

      const avgCompPrice = compPrices.length > 0 ? Math.round(compPrices.reduce((a, b) => a + b, 0) / compPrices.length) : null;
      const lowestComp = compPrices.length > 0 ? Math.min(...compPrices) : null;
      const highestComp = compPrices.length > 0 ? Math.max(...compPrices) : null;

      const fullResponse = {
        success: true,
        vehicle: vehicleStr,
        year: parsed.year,
        make: parsed.make,
        model: parsed.model,
        trim: parsed.trim,
        conditionGrade: parsed.conditionGrade,
        conditionLabel,
        valuation,
        comparables: {
          listings: comps,
          count: comps.length,
          avgPrice: avgCompPrice,
          lowestPrice: lowestComp,
          highestPrice: highestComp,
          area: parsed.area,
        },
      };

      if (valuation) {
        classicValuationCache.set(cacheKey, { response: fullResponse, timestamp: Date.now() });
        log(`Classic Valuator: Cached full response for ${vehicleStr}`, "vin");
      }

      res.json(fullResponse);
    } catch (error: any) {
      log(`Classic Valuator error: ${error.message}`, "vin");
      res.status(500).json({ message: `Valuation failed: ${error.message}` });
    }
  });

  // ===== LEAD COMPS =====

  app.get("/api/leads/:id/comps", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id as string);
      if (isNaN(leadId)) return res.status(400).json({ message: "Invalid lead ID" });

      const { make, model, yearMin, yearMax, mileageMin, mileageMax } = req.query as Record<string, string>;
      if (!make || !model) return res.json({ count: 0 });

      const comps = await storage.getLeadComps(
        leadId,
        make,
        model,
        parseInt(yearMin) || 2000,
        parseInt(yearMax) || new Date().getFullYear() + 1,
        parseInt(mileageMin) || 0,
        parseInt(mileageMax) || 300000,
      );

      if (comps.length < 2) return res.json({ count: 0 });

      const prices = comps.map((c) => c.price!).filter(Boolean).sort((a, b) => a - b);
      const avgPrice = Math.round(prices.reduce((s, p) => s + p, 0) / prices.length);
      const minPrice = prices[0];
      const maxPrice = prices[prices.length - 1];
      const mid = Math.floor(prices.length / 2);
      const medianPrice = prices.length % 2 === 0 ? Math.round((prices[mid - 1] + prices[mid]) / 2) : prices[mid];

      res.json({
        count: comps.length,
        avgPrice,
        minPrice,
        maxPrice,
        medianPrice,
        comps: comps.slice(0, 10).map((c) => ({
          id: c.id,
          title: c.title,
          price: c.price,
          mileage: c.mileage,
          year: c.year,
          source: c.source,
          listingUrl: c.listingUrl,
        })),
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== WATCHLIST ALERTS =====

  app.get("/api/watchlist", async (_req: Request, res: Response) => {
    try {
      const items = await storage.getWatchlistItems();
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/watchlist", async (req: Request, res: Response) => {
    try {
      const { name, make, model, yearMin, yearMax, mileageMax, priceMax, minDealScore, location } = req.body;
      if (!name) return res.status(400).json({ message: "Alert name is required" });
      const item = await storage.createWatchlistItem({
        name,
        make: make || null,
        model: model || null,
        yearMin: yearMin ? parseInt(yearMin) : null,
        yearMax: yearMax ? parseInt(yearMax) : null,
        mileageMax: mileageMax ? parseInt(mileageMax) : null,
        priceMax: priceMax ? parseInt(priceMax) : null,
        minDealScore: minDealScore ? parseInt(minDealScore) : 60,
        location: location || null,
        isActive: 1,
        triggerCount: 0,
      });
      res.json(item);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/watchlist/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      const updated = await storage.updateWatchlistItem(id, req.body);
      if (!updated) return res.status(404).json({ message: "Watchlist item not found" });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/watchlist/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
      await storage.deleteWatchlistItem(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== OUTCOME TRACKING & MMR CALIBRATION =====

  app.post("/api/leads/:id/outcome", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id as string);
      if (isNaN(leadId)) return res.status(400).json({ message: "Invalid lead ID" });
      const { actualPurchasePrice, actualSalePrice, actualReconCost } = req.body;
      if (typeof actualPurchasePrice !== "number" || typeof actualSalePrice !== "number" || typeof actualReconCost !== "number") {
        return res.status(400).json({ message: "actualPurchasePrice, actualSalePrice, and actualReconCost must be numbers" });
      }

      // Fetch the existing lead to use the already-stamped MMR (never re-derive)
      const existing = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId)).limit(1);
      if (!existing[0]) return res.status(404).json({ message: "Lead not found" });

      const stampedMmr = existing[0].mmrAtTimeOfLead;
      const actualNet  = actualSalePrice - actualPurchasePrice - actualReconCost;

      // How close was our MMR prediction to what was actually paid?
      let mmrAccuracyPct: number | null = null;
      let paidVsWholesale: number | null = null;
      if (stampedMmr && stampedMmr > 0) {
        const diff = Math.abs(stampedMmr - actualPurchasePrice);
        mmrAccuracyPct = Math.max(0, Math.min(100, Math.round((1 - diff / stampedMmr) * 100)));
        paidVsWholesale = Math.round(((stampedMmr - actualPurchasePrice) / stampedMmr) * 100);
      }

      await db.update(leadsTable).set({
        actualPurchasePrice,
        actualSalePrice,
        actualReconCost,
        actualNetProfit:  actualNet,
        mmrAccuracyPct:   mmrAccuracyPct ?? undefined,
        outcomeRecordedAt: new Date().toISOString(),
      }).where(eq(leadsTable.id, leadId));

      res.json({
        success: true,
        actualNetProfit:  actualNet,
        mmrAccuracyPct,
        paidVsWholesale,
        stampedMmr,
        message: mmrAccuracyPct !== null
          ? `MMR accuracy: ${mmrAccuracyPct}%. You paid $${Math.abs(actualPurchasePrice - (stampedMmr ?? 0)).toLocaleString()} ${paidVsWholesale && paidVsWholesale > 0 ? "below" : "above"} wholesale MMR.`
          : "Outcome recorded. No MMR stamp available for this lead.",
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/mmr/calibration", async (_req: Request, res: Response) => {
    try {
      const recorded = await storage.getLeadsWithOutcome();

      if (recorded.length === 0) {
        return res.json({
          totalRecorded: 0, avgMmrAccuracy: 0, avgNetProfit: 0, totalProfit: 0,
          bestDeal: null, worstDeal: null, byMake: {}, bySource: {}, recentDeals: [],
          message: "No outcomes recorded yet. Use Record Outcome on any lead to start tracking.",
        });
      }

      const withAccuracy = recorded.filter(l => l.mmrAccuracyPct != null);
      const avgMmrAccuracy = withAccuracy.length
        ? Math.round(withAccuracy.reduce((s, l) => s + (l.mmrAccuracyPct ?? 0), 0) / withAccuracy.length)
        : 0;

      const totalProfit   = recorded.reduce((s, l) => s + (l.actualNetProfit ?? 0), 0);
      const avgNetProfit  = Math.round(totalProfit / recorded.length);

      const sorted = [...recorded].sort((a, b) => (b.actualNetProfit ?? 0) - (a.actualNetProfit ?? 0));
      const bestDeal = sorted[0] ? {
        id: sorted[0].id, title: sorted[0].title, profit: sorted[0].actualNetProfit ?? 0,
        make: sorted[0].make, source: sorted[0].source, mmrAccuracy: sorted[0].mmrAccuracyPct,
        purchasePrice: sorted[0].actualPurchasePrice, salePrice: sorted[0].actualSalePrice,
      } : null;
      const worstDeal = sorted.length > 1 ? {
        id: sorted[sorted.length - 1].id, title: sorted[sorted.length - 1].title,
        profit: sorted[sorted.length - 1].actualNetProfit ?? 0,
        make: sorted[sorted.length - 1].make, source: sorted[sorted.length - 1].source,
        mmrAccuracy: sorted[sorted.length - 1].mmrAccuracyPct,
      } : null;

      const byMake: Record<string, { count: number; avgProfit: number; avgAccuracy: number; totalProfit: number }> = {};
      recorded.forEach(l => {
        const make = l.make || "Unknown";
        if (!byMake[make]) byMake[make] = { count: 0, avgProfit: 0, avgAccuracy: 0, totalProfit: 0 };
        byMake[make].count++;
        byMake[make].totalProfit += l.actualNetProfit ?? 0;
      });
      Object.keys(byMake).forEach(make => {
        byMake[make].avgProfit = Math.round(byMake[make].totalProfit / byMake[make].count);
        const makeLeads = recorded.filter(l => (l.make || "Unknown") === make && l.mmrAccuracyPct != null);
        byMake[make].avgAccuracy = makeLeads.length
          ? Math.round(makeLeads.reduce((s, l) => s + (l.mmrAccuracyPct ?? 0), 0) / makeLeads.length) : 0;
      });

      const bySource: Record<string, { count: number; avgProfit: number; totalProfit: number }> = {};
      recorded.forEach(l => {
        const src = l.source || "unknown";
        if (!bySource[src]) bySource[src] = { count: 0, avgProfit: 0, totalProfit: 0 };
        bySource[src].count++;
        bySource[src].totalProfit += l.actualNetProfit ?? 0;
      });
      Object.keys(bySource).forEach(src => {
        bySource[src].avgProfit = Math.round(bySource[src].totalProfit / bySource[src].count);
      });

      const recentDeals = sorted.slice(0, 10).map(l => ({
        id: l.id, title: l.title, make: l.make, model: l.model, year: l.year, source: l.source,
        stampedMmr: l.mmrAtTimeOfLead, stampedRetail: l.mmrRetailAtTime,
        purchasePrice: l.actualPurchasePrice, salePrice: l.actualSalePrice,
        reconCost: l.actualReconCost, netProfit: l.actualNetProfit, mmrAccuracy: l.mmrAccuracyPct,
        paidVsWholesale: l.mmrAtTimeOfLead && l.actualPurchasePrice
          ? Math.round(((l.mmrAtTimeOfLead - l.actualPurchasePrice) / l.mmrAtTimeOfLead) * 100) : null,
        outcomeDate: l.outcomeRecordedAt,
      }));

      res.json({ totalRecorded: recorded.length, avgMmrAccuracy, avgNetProfit, totalProfit, bestDeal, worstDeal, byMake, bySource, recentDeals });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/admin/backfill-mmr", async (_req: Request, res: Response) => {
    if (process.env.NODE_ENV === "production") {
      console.warn("MMR backfill triggered in production");
    }
    try {
      const unprocessed = await db.select().from(leadsTable).where(
        and(isNull(leadsTable.mmrAtTimeOfLead), isNotNull(leadsTable.make), isNotNull(leadsTable.model), isNotNull(leadsTable.year), isNotNull(leadsTable.mileage))
      ).limit(500);

      let stamped = 0, skipped = 0;
      for (const lead of unprocessed) {
        try {
          const mmrResult = calcMmrServer(
            lead.make!, lead.model!, lead.year!, lead.mileage!,
            lead.price ?? null, null,
            lead.title ?? null, null,
            lead.dealerName ?? null, null,
          );
          if (mmrResult) {
            await db.update(leadsTable).set({
              mmrAtTimeOfLead:   mmrResult.mmr,
              mmrRetailAtTime:   mmrResult.retail,
              mmrConditionGrade: mmrResult.conditionGrade ?? null,
            }).where(eq(leadsTable.id, lead.id));
            stamped++;
          } else { skipped++; }
        } catch { skipped++; }
      }
      res.json({ success: true, stamped, skipped, message: `Stamped ${stamped} leads, skipped ${skipped}` });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/admin/backfill-regional", async (_req: Request, res: Response) => {
    try {
      const unprocessed = await db.select().from(leadsTable).where(
        and(
          isNull(leadsTable.regionalMarketValue),
          isNotNull(leadsTable.make),
          isNotNull(leadsTable.model),
          isNotNull(leadsTable.year),
          isNotNull(leadsTable.mileage),
        )
      ).limit(200);

      let stamped = 0, skipped = 0, noZip = 0;
      for (const lead of unprocessed) {
        try {
          const locationText = lead.dealerName || null;
          const regional = await getRegionalMarketDataFast(
            lead.make!, lead.model!, lead.year!, lead.mileage!,
            locationText, lead.vin || null,
          );
          if (!regional.zipCode) { noZip++; continue; }
          await db.update(leadsTable).set({
            zipCode:               regional.zipCode,
            regionalMarketValue:   regional.marketValue,
            regionalRetailValue:   regional.retailValue,
            regionalTradeIn:       regional.tradeInValue,
            regionalDataSource:    regional.dataSource,
            regionalConfidence:    regional.confidence,
            regionalDataFetchedAt: regional.fetchedAt,
          }).where(eq(leadsTable.id, lead.id));
          await new Promise(r => setTimeout(r, 150));
          stamped++;
        } catch { skipped++; }
      }
      res.json({
        success: true, stamped, skipped, noZip,
        message: `Regional data stamped on ${stamped} leads. ${noZip} had no ZIP code. ${skipped} failed.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ===== REGIONAL REFRESH =====

  app.post("/api/leads/:id/refresh-regional", async (req: Request, res: Response) => {
    const leadId = parseInt(req.params.id as string);
    if (isNaN(leadId)) return res.status(400).json({ error: "Invalid lead ID" });
    const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId)).limit(1);
    if (!lead) return res.status(404).json({ error: "Lead not found" });
    if (!lead.make || !lead.model || !lead.year || !lead.mileage) {
      return res.status(400).json({ error: "Lead missing make/model/year/mileage" });
    }
    try {
      const regional = await getRegionalMarketData(
        lead.make, lead.model, lead.year, lead.mileage,
        lead.dealerName || null, lead.vin || null,
      );
      await db.update(leadsTable).set({
        zipCode:                  regional.zipCode,
        regionalMarketValue:      regional.marketValue,
        regionalRetailValue:      regional.retailValue,
        regionalTradeIn:          regional.tradeInValue,
        regionalDataSource:       regional.dataSource,
        regionalCompsCount:       regional.compsCount,
        regionalAvgDOM:           regional.avgDaysOnMarket,
        regionalAvgPrice:         regional.avgListingPrice,
        regionalMinPrice:         regional.minListingPrice,
        regionalMarketDaysSupply: regional.marketDaysSupply,
        regionalDataFetchedAt:    regional.fetchedAt,
        regionalConfidence:       regional.confidence,
      }).where(eq(leadsTable.id, leadId));
      res.json({
        success: true, regional,
        message: regional.marketValue
          ? `Regional data updated — ZIP: ${regional.zipCode}, Value: $${regional.marketValue.toLocaleString()}, Source: ${regional.dataSource}`
          : "No regional data available for this location",
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ===== SINGLE LEAD DETAIL =====

  app.get("/api/leads/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });
      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const msrpLookup: Record<string, number> = {
        "FORD F-150": 35000, "FORD F-250": 45000, "FORD F-350": 55000, "FORD EXPLORER": 38000,
        "FORD ESCAPE": 30000, "FORD BRONCO": 38000, "FORD MUSTANG": 32000, "FORD EDGE": 36000,
        "FORD RANGER": 30000, "FORD EXPEDITION": 55000, "FORD MAVERICK": 24000, "FORD TRANSIT": 38000,
        "CHEVROLET SILVERADO": 38000, "CHEVROLET EQUINOX": 28000, "CHEVROLET TAHOE": 55000,
        "CHEVROLET TRAVERSE": 35000, "CHEVROLET CAMARO": 30000, "CHEVROLET COLORADO": 28000,
        "CHEVROLET SUBURBAN": 58000, "CHEVROLET MALIBU": 25000, "CHEVROLET TRAX": 22000,
        "GMC SIERRA": 42000, "GMC YUKON": 58000, "GMC TERRAIN": 30000, "GMC ACADIA": 36000,
        "RAM 1500": 38000, "RAM 2500": 45000, "RAM 3500": 50000,
        "DODGE CHARGER": 33000, "DODGE CHALLENGER": 35000, "DODGE DURANGO": 38000,
        "TOYOTA CAMRY": 28000, "TOYOTA RAV4": 30000, "TOYOTA TACOMA": 30000, "TOYOTA HIGHLANDER": 38000,
        "TOYOTA TUNDRA": 40000, "TOYOTA COROLLA": 22000, "TOYOTA 4RUNNER": 40000,
        "HONDA CIVIC": 24000, "HONDA ACCORD": 28000, "HONDA CR-V": 30000, "HONDA PILOT": 38000,
        "HONDA HR-V": 24000, "HONDA ODYSSEY": 38000, "HONDA RIDGELINE": 40000,
        "HYUNDAI TUCSON": 28000, "HYUNDAI SANTA FE": 30000, "HYUNDAI ELANTRA": 22000, "HYUNDAI PALISADE": 38000,
        "KIA TELLURIDE": 36000, "KIA SPORTAGE": 28000, "KIA SORENTO": 32000, "KIA FORTE": 20000,
        "NISSAN ROGUE": 28000, "NISSAN ALTIMA": 26000, "NISSAN PATHFINDER": 36000, "NISSAN FRONTIER": 30000,
        "SUBARU OUTBACK": 30000, "SUBARU FORESTER": 28000, "SUBARU CROSSTREK": 26000, "SUBARU ASCENT": 35000,
        "JEEP WRANGLER": 35000, "JEEP GRAND CHEROKEE": 40000, "JEEP CHEROKEE": 32000, "JEEP GLADIATOR": 38000,
        "BMW 3 SERIES": 45000, "BMW 5 SERIES": 58000, "BMW X3": 48000, "BMW X5": 65000,
        "MERCEDES-BENZ C-CLASS": 45000, "MERCEDES-BENZ E-CLASS": 60000, "MERCEDES-BENZ GLC": 48000,
        "AUDI A4": 42000, "AUDI Q5": 48000, "AUDI A6": 58000, "AUDI Q7": 60000,
        "LEXUS RX": 50000, "LEXUS ES": 42000, "LEXUS NX": 42000, "LEXUS GX": 60000,
        "TESLA MODEL 3": 42000, "TESLA MODEL Y": 48000, "TESLA MODEL S": 85000, "TESLA MODEL X": 90000,
        "VOLKSWAGEN JETTA": 21000, "VOLKSWAGEN TIGUAN": 28000, "VOLKSWAGEN ATLAS": 36000,
        "MAZDA CX-5": 28000, "MAZDA CX-9": 38000, "MAZDA MAZDA3": 24000,
        "BUICK ENCLAVE": 45000, "CADILLAC ESCALADE": 82000, "LINCOLN NAVIGATOR": 80000,
        "VOLVO XC90": 55000, "VOLVO XC60": 45000, "LAND ROVER RANGE ROVER": 100000,
        "PORSCHE CAYENNE": 75000, "PORSCHE MACAN": 60000,
      };

      const lookupMSRP = (mk: string, mdl: string): number => {
        const key = `${mk.toUpperCase()} ${mdl.toUpperCase()}`;
        if (msrpLookup[key]) return msrpLookup[key];
        const partialMatch = Object.keys(msrpLookup).find(k => key.startsWith(k) || k.startsWith(key));
        if (partialMatch) return msrpLookup[partialMatch];
        const makeAvg: Record<string, number> = {
          "FORD": 38000, "CHEVROLET": 36000, "GMC": 42000, "RAM": 42000, "DODGE": 35000,
          "TOYOTA": 32000, "HONDA": 30000, "HYUNDAI": 28000, "KIA": 28000, "NISSAN": 30000,
          "SUBARU": 28000, "JEEP": 36000, "BMW": 52000, "MERCEDES-BENZ": 52000, "AUDI": 50000,
          "LEXUS": 48000, "TESLA": 55000, "VOLKSWAGEN": 28000, "MAZDA": 28000, "BUICK": 38000,
          "CADILLAC": 55000, "LINCOLN": 55000, "VOLVO": 48000, "LAND ROVER": 70000, "PORSCHE": 70000,
          "ACURA": 42000, "INFINITI": 48000, "GENESIS": 48000, "JAGUAR": 55000,
        };
        return makeAvg[mk.toUpperCase()] || 30000;
      };

      const make = lead.make || "";
      const model = lead.model || "";
      const year = lead.year || 2020;
      const mileage = lead.mileage || 0;
      const msrp = lookupMSRP(make, model);

      const currentYear = new Date().getFullYear();
      const depCurve: { age: number; year: number; value: number }[] = [];
      for (let a = 0; a <= 15; a++) {
        let dep = 0;
        if (a >= 1) dep += 0.15;
        if (a >= 2) dep += Math.min(a - 1, 4) * 0.10;
        if (a > 5) dep += (a - 5) * 0.07;
        dep = Math.min(dep, 0.80);
        depCurve.push({ age: a, year: currentYear - a, value: Math.round(msrp * (1 - dep)) });
      }

      const age = Math.max(0, currentYear - year);
      let currentDep = 0;
      if (age >= 1) currentDep += 0.15;
      if (age >= 2) currentDep += Math.min(age - 1, 4) * 0.10;
      if (age > 5) currentDep += (age - 5) * 0.07;
      currentDep = Math.min(currentDep, 0.80);
      let currentValue = Math.round(msrp * (1 - currentDep));
      const avgAnnualMiles = 12000;
      const expectedMiles = age * avgAnnualMiles;
      const mileageDiff = mileage - expectedMiles;
      if (mileageDiff > 0) {
        currentValue = Math.round(currentValue * (1 - Math.min(0.15, (mileageDiff / 100000) * 0.15)));
      } else if (mileageDiff < -10000) {
        currentValue = Math.round(currentValue * (1 + Math.min(0.08, (Math.abs(mileageDiff) / 50000) * 0.08)));
      }
      currentValue = Math.max(currentValue, 2000);

      const bestExit = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || currentValue;
      const purchasePrice = lead.price || lead.estimateLow || 0;
      const transportFee = 500;
      const reconBuffer = 1200;
      const netProfit = bestExit - purchasePrice - reconBuffer - transportFee;

      res.json({
        lead,
        profitGuard: {
          bestInstantExit: bestExit,
          purchasePrice,
          reconBuffer,
          transportFee,
          finalNetProfit: netProfit,
        },
        depreciation: {
          msrp,
          curve: depCurve,
          currentValue,
          vehicleAge: age,
        },
      });
    } catch (error: any) {
      log(`Lead detail error: ${error.message}`, "leads");
      res.status(500).json({ message: error.message });
    }
  });

  // ===== NHTSA RECALLS BY VIN =====

  app.get("/api/recalls/:vin", async (req: Request, res: Response) => {
    try {
      const vin = req.params.vin as string;
      if (!vin || vin.length < 11) return res.status(400).json({ message: "Valid VIN required" });

      // Step 1: Decode the VIN to extract make / model / year via NHTSA vPIC
      let make = (req.query.make as string) || "";
      let model = (req.query.model as string) || "";
      let year = (req.query.year as string) || "";

      if (!make || !model || !year) {
        try {
          const vinRes = await fetch(
            `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin.trim())}?format=json`,
            { signal: AbortSignal.timeout(6000) }
          );
          if (vinRes.ok) {
            const vinData = await vinRes.json();
            const r = vinData?.Results?.[0];
            if (r) {
              make = make || r.Make || "";
              model = model || r.Model || "";
              year = year || r.ModelYear || "";
            }
          }
        } catch (vinErr) {
          log(`VIN decode for recall lookup failed: ${(vinErr as Error).message}`, "nhtsa");
        }
      }

      // Step 2: Fetch recalls using make/model/year (correct NHTSA endpoint)
      let recalls: any[] = [];

      if (make && model && year) {
        try {
          const recallRes = await fetch(
            `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(year)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (recallRes.ok) {
            const data = await recallRes.json();
            if (data?.results) {
              recalls = data.results.map((r: any) => {
                const component = (r.Component || "").toUpperCase();
                const consequence = (r.Consequence || "").toLowerCase();
                let severity: "Critical" | "Standard" | "Information" = "Standard";
                if (
                  consequence.includes("crash") ||
                  consequence.includes("fire") ||
                  consequence.includes("injury") ||
                  consequence.includes("death") ||
                  component.includes("AIR BAG") ||
                  component.includes("FUEL") ||
                  component.includes("STEERING") ||
                  component.includes("BRAKE")
                ) {
                  severity = "Critical";
                } else if (
                  consequence.includes("warning") ||
                  consequence.includes("information") ||
                  component.includes("LABEL") ||
                  component.includes("COMPLIANCE")
                ) {
                  severity = "Information";
                }
                return {
                  campaignNumber: r.NHTSACampaignNumber || null,
                  component: r.Component || null,
                  summary: r.Summary || null,
                  consequence: r.Consequence || null,
                  remedy: r.Remedy || null,
                  reportDate: r.ReportReceivedDate || null,
                  manufacturer: r.Manufacturer || null,
                  severity,
                };
              });
            }
          }
        } catch (fetchErr) {
          log(`NHTSA recall fetch failed: ${(fetchErr as Error).message}`, "nhtsa");
        }
      }

      const decodedFor = make && model && year ? `${year} ${make} ${model}` : null;
      const critical = recalls.filter(r => r.severity === "Critical");
      const standard = recalls.filter(r => r.severity === "Standard");
      const information = recalls.filter(r => r.severity === "Information");

      res.json({ recalls, critical, standard, information, totalCount: recalls.length, decodedFor });
    } catch (error: any) {
      log(`NHTSA recall lookup error: ${error.message}`, "nhtsa");
      res.status(500).json({ message: error.message });
    }
  });

  // ===== VISION AI DAMAGE DETECTION =====

  app.post("/api/analyze-damage/:leadId", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.leadId as string);
      if (isNaN(leadId)) return res.status(400).json({ message: "Invalid lead ID" });

      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const photos = lead.photos || [];
      if (photos.length === 0) return res.json({ findings: [], message: "No photos to analyze" });

      const photoPositions: string[] = (() => {
        try {
          const saved = lead.aiDamageFindings ? JSON.parse(lead.aiDamageFindings) : null;
          if (saved?.photoPositions) return saved.photoPositions;
        } catch {}
        return photos.map((_: any, i: number) => ["Front", "Rear", "Left Side", "Right Side", "Interior"][i] || `Photo ${i + 1}`);
      })();

      const openaiKey = process.env.OPENAI_API_KEY;
      if (!openaiKey) return res.status(500).json({ message: "OpenAI not configured" });

      const { OpenAI } = await import("openai");
      const openai = new OpenAI({ apiKey: openaiKey });

      const findings: { position: string; issues: string[] }[] = [];

      for (let i = 0; i < Math.min(photos.length, 5); i++) {
        const photoUrl = photos[i];
        const position = photoPositions[i] || `Photo ${i + 1}`;

        let fullUrl = photoUrl;
        if (photoUrl.startsWith("/uploads/") || photoUrl.startsWith("/leads/")) {
          fullUrl = `http://localhost:5000${photoUrl}`;
        }

        try {
          const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `You are a professional vehicle appraiser inspecting the ${position} of a vehicle. Identify every visible defect and return them as a JSON array of short, specific damage tags. Each tag must be prefixed with the panel location. Examples: "Front Bumper — Surface Scuff", "Hood — Paint Chip", "Headlight — Foggy Lens", "Rear Quarter — Dent", "Windshield — Rock Chip", "Left Door — Deep Scratch", "Seat — Tear", "Carpet — Stain", "Tire — Worn Tread", "Wheel — Curb Rash", "AC Vent — Broken Slat". Be specific and concise. Return ONLY the JSON array. Return [] if the vehicle is clean.`,
                  },
                  {
                    type: "image_url",
                    image_url: { url: fullUrl, detail: "low" },
                  },
                ],
              },
            ],
            max_tokens: 300,
          });

          const raw = response.choices[0]?.message?.content?.trim() || "[]";
          let issues: string[] = [];
          const match = raw.match(/\[[\s\S]*\]/);
          if (match) {
            issues = JSON.parse(match[0]).filter((s: any) => typeof s === "string");
          }
          if (issues.length > 0) {
            findings.push({ position, issues });
          }
        } catch (visionErr: any) {
          log(`Vision AI error for photo ${i + 1}: ${visionErr.message}`, "vision");
        }
      }

      const existingData = (() => {
        try { return lead.aiDamageFindings ? JSON.parse(lead.aiDamageFindings) : {}; } catch { return {}; }
      })();

      const damageTags = findings.flatMap((f) => f.issues);
      const newData = { ...existingData, findings, damageTags, analyzedAt: new Date().toISOString() };
      await storage.updateLead(leadId, { aiDamageFindings: JSON.stringify(newData) });

      log(`Vision AI analysis complete for lead ${leadId}: ${damageTags.length} damage tags across ${photos.length} photos`, "vision");
      res.json({ findings, damageTags, analyzedAt: newData.analyzedAt });
    } catch (error: any) {
      log(`Vision AI error: ${error.message}`, "vision");
      res.status(500).json({ message: error.message });
    }
  });

  // ===== LEAD DEDUCTIONS (PERSISTENT) =====

  app.patch("/api/leads/:id/deductions", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });
      const { deductions } = req.body;
      await storage.updateLead(id, { deductions: JSON.stringify(deductions) });
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== LEAD NOTES & FOLLOW-UP TRACKING =====

  app.post("/api/leads/:id/notes", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id as string);
      const { note, followUpDate, leadType } = req.body;
      if (!note || !note.trim()) {
        return res.status(400).json({ message: "Note text is required" });
      }
      const created = await storage.createLeadNote({
        leadId,
        leadType: leadType || "regular",
        note: note.trim(),
        followUpDate: followUpDate ? new Date(followUpDate) : null,
        followUpCompleted: 0,
      });
      res.json(created);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/leads/:id/notes", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id as string);
      const leadType = (req.query.leadType as string) || "regular";
      const notes = await storage.getNotesByLeadId(leadId, leadType);
      res.json(notes);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/notes/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      const updated = await storage.updateLeadNote(id, req.body);
      if (!updated) return res.status(404).json({ message: "Note not found" });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/notes/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      await storage.deleteLeadNote(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/follow-ups", async (_req: Request, res: Response) => {
    try {
      const followUps = await storage.getUpcomingFollowUps();
      res.json(followUps);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== SAVED SEARCHES =====

  app.post("/api/saved-searches", async (req: Request, res: Response) => {
    try {
      const { name, searchType, targetArea, searchRadius, sources, searchKeywords, era } = req.body;
      if (!name || !targetArea) {
        return res.status(400).json({ message: "Name and target area are required" });
      }
      const created = await storage.createSavedSearch({
        name,
        searchType: searchType || "regular",
        targetArea,
        searchRadius: searchRadius || 25,
        sources: sources || "craigslist",
        searchKeywords: searchKeywords || null,
        era: era || null,
      });
      res.json(created);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/saved-searches", async (_req: Request, res: Response) => {
    try {
      const searches = await storage.getSavedSearches();
      res.json(searches);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/saved-searches/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      await storage.deleteSavedSearch(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== PIPELINE / STATUS BOARD =====

  app.get("/api/pipeline", async (_req: Request, res: Response) => {
    try {
      const [regularLeads, classicLeadsList] = await Promise.all([
        storage.getAllLeadsForPipeline(),
        storage.getAllClassicLeadsForPipeline(),
      ]);
      res.json({ regularLeads, classicLeads: classicLeadsList });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/leads/bulk", async (req: Request, res: Response) => {
    try {
      const { ids } = req.body as { ids: number[] };
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ message: "ids array required" });
      }
      const cleaned = ids.map(Number).filter((n) => !isNaN(n));
      await storage.deleteLeads(cleaned);
      log(`Bulk deleted ${cleaned.length} leads`, "leads");
      res.json({ deleted: cleaned.length });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/leads/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
      await storage.deleteLeads([id]);
      log(`Deleted lead ${id}`, "leads");
      res.json({ deleted: 1 });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== BULK STATUS UPDATE =====
  app.patch("/api/leads/bulk-status", async (req: Request, res: Response) => {
    try {
      const { ids, pipelineStatus } = req.body as { ids: number[]; pipelineStatus: string };
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ message: "ids array required" });
      }
      if (!pipelineStatus) return res.status(400).json({ message: "pipelineStatus required" });
      const cleaned = ids.map(Number).filter((n) => !isNaN(n));
      await storage.bulkUpdateLeadStatus(cleaned, pipelineStatus);
      log(`Bulk status update: ${cleaned.length} leads → ${pipelineStatus}`, "leads");
      res.json({ updated: cleaned.length, pipelineStatus });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/leads/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });
      const allowedFields = [
        "vin", "adjMmrManual", "mmrConditionGrade", "pipelineStatus",
        "year", "make", "model", "trim", "mileage", "price",
        "exteriorColor", "interiorColor", "sellerName", "sellerPhone",
        "marketValue", "retailCeiling", "valuationTier",
        "classicConsensusValue", "classicEnthusiastValue", "classicAuctionAvg",
        "mileageEstimated", "estimatedMileage",
      ];
      const updates: Record<string, any> = {};
      for (const key of allowedFields) {
        if (req.body[key] !== undefined) {
          updates[key] = req.body[key];
        }
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "No valid fields to update" });
      }

      let updated = await storage.updateLead(id, updates);

      const hasMMRUpdate = updates.adjMmrManual !== undefined || updates.mmrConditionGrade !== undefined;
      const hasVinUpdate = updates.vin !== undefined;
      const hasMileageUpdate = updates.mileage !== undefined && updates.mileageEstimated === 0;

      if (hasMMRUpdate || hasVinUpdate) {
        try {
          const pg = await import("pg");
          const client = new pg.default.Client({ connectionString: process.env.DATABASE_URL });
          await client.connect();
          try {
            const setClauses: string[] = [];
            const params: any[] = [];
            let paramIdx = 1;

            if (hasMMRUpdate) {
              setClauses.push(`adj_mmr_manual = $${paramIdx++}`);
              params.push(updates.adjMmrManual ?? null);
              setClauses.push(`mmr_condition_grade = $${paramIdx++}`);
              params.push(updates.mmrConditionGrade ?? null);
            }
            if (hasVinUpdate) {
              setClauses.push(`vin = $${paramIdx++}`);
              params.push(updates.vin || null);
            }
            if (setClauses.length > 0) {
              params.push(id);
              await client.query(
                `UPDATE intelligence_results SET ${setClauses.join(", ")} WHERE lead_id = $${paramIdx}`,
                params
              );
            }
          } finally {
            await client.end();
          }
        } catch {}
      }

      // Re-stamp MMR when real mileage is provided
      if (hasMileageUpdate) {
        try {
          const lead = await storage.getLeadById(id);
          if (lead?.make && lead?.model && lead?.year && updates.mileage) {
            const mmrResult = calcMmrServer(
              lead.make,
              lead.model,
              lead.year,
              updates.mileage,
              lead.price ?? null,
              null,
              lead.title ?? null,
              null,
              lead.dealerName ?? null,
              null,
              null,
              null, null, null, null, null,
              lead.recallOpenCount ?? null,
              lead.recallCriticalCount ?? null,
              lead.recallMmrImpact ?? null,
              false,
            );
            if (mmrResult) {
              await storage.updateLead(id, {
                mmrAtTimeOfLead:   mmrResult.mmr,
                mmrRetailAtTime:   mmrResult.retail,
                mmrConditionGrade: mmrResult.conditionGrade,
              });
              log(
                `MMR re-stamped after mileage update: ${lead.year} ${lead.make} ${lead.model} ${updates.mileage}mi → $${mmrResult.mmr}`,
                "mmr"
              );
            }
          }
        } catch (err) {
          // Non-fatal — mileage still saved even if MMR re-stamp fails
          console.error("MMR re-stamp failed:", err);
        }
      }

      broadcastToClients({ type: "lead_update", data: { leadId: id } });
      res.json(updated || { id, ...updates, success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== FETCH LISTING PHOTOS FROM ORIGINAL URL =====
  app.post("/api/leads/:id/fetch-listing-photos", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });

      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const listingUrl = lead.listingUrl;
      if (!listingUrl) return res.status(400).json({ message: "No listing URL on this lead" });

      const photos: string[] = [];

      try {
        const htmlRes = await fetch(listingUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
          signal: AbortSignal.timeout(10000),
        });

        if (!htmlRes.ok) {
          return res.status(502).json({ message: `Listing page returned ${htmlRes.status}` });
        }

        const html = await htmlRes.text();

        // Craigslist: images in JSON blob — "url":"https://images.craigslist.org/..."
        if (listingUrl.includes("craigslist.org")) {
          const clMatches = Array.from(html.matchAll(/"url":"(https:\/\/images\.craigslist\.org\/[^"]+)"/g));
          const seen = new Set<string>();
          for (const m of clMatches) {
            const fullSize = m[1].replace(/_\d+x\d+\./, "_600x450.");
            if (!seen.has(fullSize)) { seen.add(fullSize); photos.push(fullSize); }
          }
          // Also check imgList pattern (use [\s\S] instead of /s flag for compatibility)
          const imgListMatch = html.match(/var imgList\s*=\s*(\[[\s\S]*?\]);/);
          if (imgListMatch) {
            try {
              const imgList: any[] = JSON.parse(imgListMatch[1]);
              for (const img of imgList) {
                const u = img.url || img.src;
                if (u && u.startsWith("http")) {
                  const full = u.replace(/_\d+x\d+\./, "_600x450.");
                  if (!seen.has(full)) { seen.add(full); photos.push(full); }
                }
              }
            } catch {}
          }
        }

        // Facebook Marketplace: og:image tags
        if (listingUrl.includes("facebook.com")) {
          const ogMatches = Array.from(html.matchAll(/<meta property="og:image(?::secure_url)?" content="([^"]+)"/g));
          for (const m of ogMatches) {
            const u = m[1].replace(/&amp;/g, "&");
            if (u.startsWith("http") && !photos.includes(u)) photos.push(u);
          }
        }

        // Generic: find all img src that look like real photos (not icons/logos)
        if (photos.length === 0) {
          const imgMatches = Array.from(html.matchAll(/<img[^>]+src="(https?:\/\/[^"]+\.(jpg|jpeg|png|webp)[^"]*)"/gi));
          for (const m of imgMatches) {
            const u = m[1];
            if (u.length > 30 && !u.includes("logo") && !u.includes("icon") && !u.includes("avatar") && !u.includes("profile")) {
              if (photos.length < 20 && !photos.includes(u)) photos.push(u);
            }
          }
        }
      } catch (fetchErr: any) {
        log(`Listing photo fetch failed for lead ${id}: ${fetchErr.message}`, "photos");
        return res.status(502).json({ message: `Could not reach listing: ${fetchErr.message}` });
      }

      if (photos.length === 0) {
        return res.json({ message: "Listing page loaded but no photos found (listing may have expired)", photos: [] });
      }

      const updated = await storage.updateLead(id, { listingPhotos: photos.slice(0, 20) });
      log(`Fetched ${photos.length} listing photos for lead ${id}`, "photos");
      res.json({ message: `Found ${photos.length} photos`, photos: photos.slice(0, 20), lead: updated });
    } catch (error: any) {
      log(`fetch-listing-photos error: ${error.message}`, "photos");
      res.status(500).json({ message: error.message });
    }
  });

  // ===== VIN DECODE → SAVE SPEC TO LEAD =====
  app.post("/api/leads/:id/decode-vin", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });

      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const vin = (req.body.vin || lead.vin || "").trim().toUpperCase();
      const vinRegex = /^[A-HJ-NPR-Z0-9]{17}$/;
      if (!vinRegex.test(vin)) return res.status(400).json({ message: "No valid 17-character VIN on this lead" });

      const pick = (...vals: any[]): string | null => {
        for (const v of vals) {
          if (v != null && String(v).trim() !== "" && String(v).trim() !== "0") return String(v).trim();
        }
        return null;
      };

      let data: any = null;
      try {
        const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${vin}?format=json`;
        const nhtsaRes = await fetch(nhtsaUrl, { signal: AbortSignal.timeout(8000) });
        if (nhtsaRes.ok) {
          const nhtsaJson = await nhtsaRes.json();
          if (nhtsaJson.Results?.[0]) data = nhtsaJson.Results[0];
        }
      } catch (nhtsaErr: any) {
        log(`NHTSA vPIC failed for lead ${id}: ${nhtsaErr.message}`, "vin");
      }

      if (!data) return res.status(502).json({ message: "NHTSA VIN decode unavailable, try again later" });

      const engineCyl = pick(data.EngineCylinders);
      const engineDisp = pick(data.DisplacementL);
      const engineModel = pick(data.EngineModel);
      const engineStr = [
        engineDisp ? `${engineDisp}L` : null,
        engineCyl ? `${engineCyl}-Cyl` : null,
        engineModel || null,
      ].filter(Boolean).join(" ") || pick(data.FuelTypePrimary) || null;

      const updates: Record<string, any> = {
        engine: engineStr,
        transmission: pick(data.TransmissionStyle, data.TransmissionSpeeds),
        driveType: pick(data.DriveType),
        fuelType: pick(data.FuelTypePrimary),
        bodyStyle: pick(data.BodyClass, data.VehicleType),
      };

      if (!lead.year && pick(data.ModelYear)) updates.year = parseInt(pick(data.ModelYear)!);
      if (!lead.make && pick(data.Make)) updates.make = pick(data.Make);
      if (!lead.model && pick(data.Model)) updates.model = pick(data.Model);
      if (!lead.trim && pick(data.Trim)) updates.trim = pick(data.Trim);

      const nonNullUpdates = Object.fromEntries(Object.entries(updates).filter(([_, v]) => v != null));
      if (Object.keys(nonNullUpdates).length === 0) {
        return res.json({ message: "VIN decoded but no new spec data returned by NHTSA", lead });
      }

      const updated = await storage.updateLead(id, nonNullUpdates);
      log(`VIN decode spec saved for lead ${id}: ${JSON.stringify(nonNullUpdates)}`, "vin");
      res.json({ message: "Vehicle spec updated", updated: nonNullUpdates, lead: updated });
    } catch (error: any) {
      log(`decode-vin error for lead: ${error.message}`, "vin");
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/leads/:id/pipeline", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      const { pipelineStatus, leadType } = req.body;
      const validStatuses = ["New", "Contacted", "Negotiating", "Purchased", "Passed", "Triage"];
      if (!validStatuses.includes(pipelineStatus)) {
        return res.status(400).json({ message: "Invalid pipeline status" });
      }
      if (leadType === "classic") {
        const updated = await storage.updateClassicLead(id, { pipelineStatus });
        res.json(updated);
      } else {
        const updated = await storage.updateLead(id, { pipelineStatus });
        res.json(updated);
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/leads/:id/promote-to-command", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const promoted = await storage.updateLead(id, {
        source: "MANUAL_IMPORT",
        pipelineStatus: "New",
        sentinelAddedAt: new Date(),
      });

      res.json({ success: true, lead: promoted });

      setImmediate(async () => {
        try {
          const { analyzeLeadsBatched } = await import("./ai-analysis");
          const AI_TIMEOUT_MS = 30000;
          const aiPromise = analyzeLeadsBatched([{
            id: lead.id,
            title: lead.title,
            price: lead.price,
            description: null,
          }]);
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("AI analysis timeout")), AI_TIMEOUT_MS)
          );
          const aiResults = await Promise.race([aiPromise, timeoutPromise]) as any[];
          if (aiResults[0]) {
            const r = aiResults[0];
            await storage.updateLead(id, {
              motivationScore: r.motivation_score,
              aiReasoning: r.reasoning,
              agentStatus: "Completed",
              isHot: r.motivation_score >= 85 ? 1 : lead.isHot,
            });
          }
        } catch (e) {
          log(`Command promotion AI analysis failed for lead ${id}: ${(e as Error).message}`, "promote");
          await storage.updateLead(id, {
            agentStatus: "Failed",
            aiReasoning: "Analysis unavailable — retry from Command Center",
          });
        }

        if (lead.vin && lead.vin.length >= 11) {
          try {
            const recallRes = await fetch(
              `https://api.nhtsa.gov/recalls/recallsByVehicle?make=&model=&modelYear=&vinNumber=${encodeURIComponent(lead.vin)}`
            );
            if (recallRes.ok) {
              const data = await recallRes.json();
              const count = data?.results?.length || 0;
              if (count > 0) {
                await storage.updateLead(id, {
                  agentStatus: "Flagged",
                });
                await storage.createAuditLog({
                  message: `NHTSA: ${count} recall(s) found for promoted lead ${lead.title}`,
                  level: "Warning",
                });
              }
            }
          } catch (e) {
            log(`NHTSA recall scan failed for lead ${id}: ${(e as Error).message}`, "promote");
          }
        }

        broadcastToClients({ type: "lead_promoted", leadId: id });
      });

    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== PROMOTE LEAD TO CLASSIC APPRAISER =====
  app.post("/api/leads/:id/promote-to-classic", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid lead ID" });
      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const make = lead.make || "";
      const model = lead.model || "";
      const year = lead.year || 1970;
      const currentYear = new Date().getFullYear();
      const age = currentYear - year;

      // ── Source A: Hagerty Enthusiast Estimate ──────────────────────────────
      // Classic cars appreciate differently by era. We apply a documented
      // Hagerty market-index multiplier based on the vehicle's decade.
      const getHagertyMultiplier = (yr: number): number => {
        if (yr <= 1949) return 3.2;   // Pre-war / early post-war: strong collector demand
        if (yr <= 1959) return 2.8;   // Fabulous 50s
        if (yr <= 1969) return 3.5;   // Golden era muscle / pony cars
        if (yr <= 1979) return 2.1;   // Late muscle, early malaise
        if (yr <= 1989) return 1.6;   // Malaise era, rising bubble
        if (yr <= 1999) return 1.3;   // Modern classic, appreciating
        return 1.1;                   // Early 2000s, still emerging
      };

      // Use listing price or market value as baseline; fall back to rough MSRP proxy
      const baseline = lead.marketValue || lead.adjMmrManual || lead.price || 0;
      const multiplier = getHagertyMultiplier(year);
      const hagertyEstimate = Math.round(baseline > 0 ? baseline * multiplier : 0);

      // ── Source B: Auction Comps Average ───────────────────────────────────
      const comps = await storage.getAuctionComps(make, model, { min: year - 3, max: year + 3 });
      const soldComps = comps.filter((c) => c.soldPrice && c.soldPrice > 0);
      const auctionAvg = soldComps.length > 0
        ? Math.round(soldComps.reduce((sum, c) => sum + (c.soldPrice || 0), 0) / soldComps.length)
        : 0;

      // ── Classic Consensus: 70% enthusiast / 30% auction ───────────────────
      // If we have no auction data, lean 100% on Hagerty estimate.
      let classicConsensus: number;
      if (auctionAvg > 0 && hagertyEstimate > 0) {
        classicConsensus = Math.round(hagertyEstimate * 0.7 + auctionAvg * 0.3);
      } else if (hagertyEstimate > 0) {
        classicConsensus = hagertyEstimate;
      } else if (auctionAvg > 0) {
        classicConsensus = auctionAvg;
      } else {
        classicConsensus = lead.price || 0;
      }

      // Recommended safe buy = consensus minus transport + basic recon (no heavy profit buffer
      // on classics — the model flips: you make money on appreciation, not spread)
      const classicSafeBuy = Math.round(classicConsensus * 0.85 - 800);

      // ── Persist ───────────────────────────────────────────────────────────
      const pg = await import("pg");
      const client = new pg.default.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      try {
        await client.query(
          `UPDATE leads SET valuation_tier = 'CLASSIC',
            classic_consensus_value = $1,
            classic_enthusiast_value = $2,
            classic_auction_avg = $3,
            classic_promoted_at = NOW()
           WHERE id = $4`,
          [classicConsensus, hagertyEstimate, auctionAvg || null, id]
        );
      } finally {
        await client.end();
      }

      const updatedLead = await storage.getLeadById(id);

      log(`Lead ${id} promoted to CLASSIC tier — consensus $${classicConsensus.toLocaleString()}`, "classic");

      res.json({
        success: true,
        lead: updatedLead,
        classicValuation: {
          enthusiastEstimate: hagertyEstimate,
          enthusiastLabel: `Hagerty-Style Index (${multiplier}× baseline)`,
          enthusiastMultiplier: multiplier,
          auctionAvg,
          auctionCompsUsed: soldComps.length,
          classicConsensus,
          classicSafeBuy,
          weights: { enthusiast: 0.7, auction: 0.3 },
          vehicleAge: age,
          era: year <= 1969 ? "Golden Era" : year <= 1979 ? "Late Muscle" : year <= 1989 ? "Malaise Era" : "Modern Classic",
        },
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/triage", async (_req: Request, res: Response) => {
    try {
      const triageLeads = await storage.getTriageLeads();
      res.json(triageLeads);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/leads/:id/push-to-dashboard", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      const updated = await storage.updateLead(id, { pipelineStatus: "New" });
      if (!updated) return res.status(404).json({ message: "Lead not found" });
      res.json(updated);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/leads/:id/pipeline", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id as string);
      const { leadType } = req.body;
      if (leadType === "classic") {
        await storage.updateClassicLead(id, { pipelineStatus: null });
      } else {
        await storage.updateLead(id, { pipelineStatus: null });
      }
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/pipeline/clear", async (_req: Request, res: Response) => {
    try {
      const [regularLeads, classicLeads] = await Promise.all([
        storage.getAllLeadsForPipeline(),
        storage.getAllClassicLeadsForPipeline(),
      ]);
      const updates: Promise<any>[] = [];
      for (const lead of regularLeads) {
        if (lead.pipelineStatus) {
          updates.push(storage.updateLead(lead.id, { pipelineStatus: null }));
        }
      }
      for (const lead of classicLeads) {
        if (lead.pipelineStatus) {
          updates.push(storage.updateClassicLead(lead.id, { pipelineStatus: null }));
        }
      }
      await Promise.all(updates);
      res.json({ success: true, cleared: updates.length });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== AUCTION COMPS =====

  app.get("/api/auction-comps", async (req: Request, res: Response) => {
    try {
      const { make, model, yearMin, yearMax } = req.query;
      if (make && model) {
        const yearRange = yearMin && yearMax ? { min: parseInt(yearMin as string), max: parseInt(yearMax as string) } : undefined;
        const comps = await storage.getAuctionComps(make as string, model as string, yearRange);
        res.json(comps);
      } else {
        const comps = await storage.getRecentAuctionComps(50);
        res.json(comps);
      }
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== SMS MESSAGING =====

  app.post("/api/sms/send", async (req: Request, res: Response) => {
    try {
      const { leadId, leadType, phoneNumber, message } = req.body;
      if (!phoneNumber || !message) {
        return res.status(400).json({ message: "Phone number and message are required" });
      }

      let smsStatus = "sent";
      let errorMsg = "";

      try {
        const { sendSms } = await import("./sms.js");
        await sendSms(phoneNumber, message);
      } catch (smsError: any) {
        smsStatus = "failed";
        errorMsg = smsError.message;
      }

      const record = await storage.createSmsMessage({
        leadId: leadId || null,
        leadType: leadType || "regular",
        phoneNumber,
        message,
        status: smsStatus,
        direction: "outbound",
      });

      if (smsStatus === "failed") {
        return res.status(500).json({ message: `SMS failed: ${errorMsg}`, record });
      }
      res.json(record);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/sms/send-bulk", async (req: Request, res: Response) => {
    try {
      const { leads, message, leadType } = req.body;
      if (!leads || !Array.isArray(leads) || leads.length === 0 || !message) {
        return res.status(400).json({ message: "Leads array and message are required" });
      }

      const results = [];
      const { sendSms } = await import("./sms.js");

      for (const lead of leads) {
        if (!lead.phoneNumber) continue;
        let smsStatus = "sent";
        try {
          await sendSms(lead.phoneNumber, message);
        } catch {
          smsStatus = "failed";
        }
        const record = await storage.createSmsMessage({
          leadId: lead.id || null,
          leadType: leadType || "regular",
          phoneNumber: lead.phoneNumber,
          message,
          status: smsStatus,
          direction: "outbound",
        });
        results.push(record);
      }

      const sent = results.filter(r => r.status === "sent").length;
      const failed = results.filter(r => r.status === "failed").length;
      res.json({ sent, failed, total: results.length, results });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/sms/history/:leadId", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.leadId as string);
      const leadType = (req.query.leadType as string) || "regular";
      const messages = await storage.getSmsMessagesByLeadId(leadId, leadType);
      res.json(messages);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== FAST-CASH SMS (TIER 3 LEADS) =====

  app.post("/api/leads/:id/fast-cash-sms", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id);
      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const phone = lead.sellerPhone;
      if (!phone) return res.status(400).json({ message: "Lead has no phone number on file" });

      const mmr = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
      const roughTradeIn = mmr > 0 ? Math.round(mmr * 0.20) : 0;
      const safeBuyPrice = roughTradeIn + 500;

      const modelLabel = [lead.year, lead.make, lead.model].filter(Boolean).join(" ") || lead.title;
      const sellerFirstName = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";

      const messageText = `Hi ${sellerFirstName}, this is Alex with FLCarbuys. I've reviewed the mileage/age of your ${modelLabel}. Based on local Central FL cash-buy rates, I can offer $${safeBuyPrice.toLocaleString()} cash and pick it up today. No inspection, no hassle. Does that work for you?`;

      let smsStatus = "sent";
      let errorMsg = "";
      try {
        const { sendSms } = await import("./sms.js");
        await sendSms(phone, messageText);
      } catch (err: any) {
        smsStatus = "failed";
        errorMsg = err.message;
      }

      await storage.createSmsMessage({
        leadId,
        leadType: "regular",
        phoneNumber: phone,
        message: messageText,
        status: smsStatus,
        direction: "outbound",
      });

      const now = new Date();
      const followUpAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);

      await storage.updateLead(leadId, {
        pipelineStatus: "CashOfferSent" as any,
        cashOfferSentAt: now,
        cashOfferFollowUpAt: followUpAt,
      } as any);

      if (smsStatus === "failed") {
        return res.status(500).json({ message: `SMS failed: ${errorMsg}`, messageText, safeBuyPrice });
      }
      res.json({ message: "Cash offer SMS sent", messageText, safeBuyPrice, followUpAt });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ── Ping Wholesalers (D2D SMS blast from card) ───────────────────────────────
  app.post("/api/leads/:id/ping-wholesalers", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id);
      if (isNaN(leadId)) return res.status(400).json({ message: "Invalid lead id" });
      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const { readFileSync, existsSync } = await import("fs");
      const networkPath = "dealer_network.json";
      if (!existsSync(networkPath)) return res.status(404).json({ message: "dealer_network.json not found" });
      const network = JSON.parse(readFileSync(networkPath, "utf8"));
      const dealers: any[] = network.dealers ?? [];

      // Infer tags from vehicle data
      const makeL  = (lead.make ?? "").toLowerCase();
      const modelL = (lead.model ?? "").toLowerCase();
      const price  = lead.estimateLow ?? lead.price ?? 0;
      const miles  = lead.mileage ?? 0;
      const yr     = lead.year ?? 2000;
      const tags = new Set<string>();
      const truckModels = ["f-150","f150","f-250","silverado","sierra","tacoma","tundra","ram","ranger","colorado","frontier","ridgeline","canyon","titan"];
      const suvModels   = ["explorer","expedition","tahoe","suburban","yukon","navigator","highlander","4runner","pilot","pathfinder","murano","rav4","cr-v","escape","equinox","traverse","durango","grand cherokee","wrangler","bronco","blazer"];
      const japanese    = ["toyota","honda","mazda","nissan","subaru","mitsubishi","lexus","infiniti","acura"];
      const european    = ["bmw","mercedes","mercedes-benz","audi","volkswagen","vw","volvo","porsche","jaguar","land rover","mini"];
      const muscleM     = ["mustang","camaro","challenger","charger","corvette","firebird"];
      const hybridM     = ["prius","hybrid","ioniq","leaf","insight"];
      const minivanM    = ["sienna","odyssey","caravan","pacifica","quest","sedona","carnival"];
      if (truckModels.some(m => modelL.includes(m))) tags.add("Trucks");
      if (suvModels.some(m => modelL.includes(m)))   tags.add("SUVs");
      if (japanese.includes(makeL))  tags.add("Japanese Sedans");
      if (european.includes(makeL))  { tags.add("European"); if (makeL.includes("bmw")) tags.add("BMW"); if (makeL.includes("mercedes")) tags.add("Mercedes"); if (makeL.includes("audi")) tags.add("Audi"); }
      if (muscleM.some(m => modelL.includes(m)))  tags.add("American Muscle");
      if (hybridM.some(m => modelL.includes(m)))  tags.add("Hybrids");
      if (minivanM.some(m => modelL.includes(m))) { tags.add("Minivans"); tags.add("Family Cars"); }
      if (price > 0 && price < 5000) tags.add("Budget < $5k");
      if (miles > 100_000) tags.add("High Mileage");
      if (miles > 0 && miles < 60_000) tags.add("Low Mileage");
      if (yr <= 1999) { tags.add("Classic"); tags.add("Collector"); }
      if (modelL.includes("4x4") || modelL.includes("4wd") || modelL.includes("awd")) tags.add("4x4");

      const matched = dealers.filter((d: any) => {
        if (!d.active) return false;
        const dTags: string[] = d.tags ?? [];
        return dTags.some(t => tags.has(t));
      });
      const targets = matched.length > 0 ? matched : dealers.filter((d: any) => d.active);

      const retail   = lead.adjMmrManual ?? lead.retailCeiling ?? lead.marketValue ?? lead.estimateHigh ?? 0;
      const wholesale = retail > 0 ? Math.round(retail * 0.73) : price;
      const vehicleLabel = [yr || "", lead.make || "", lead.model || ""].filter(Boolean).join(" ") || lead.title || "Vehicle";
      const mileageStr  = lead.mileage ? `${lead.mileage.toLocaleString()} miles` : "mileage TBD";
      const smsBody = `D2D Alert: ${vehicleLabel} available. ${mileageStr}. Est. Wholesale Exit: $${wholesale.toLocaleString()}. Text YES to lock it in.`;

      const results: any[] = [];
      let sentCount = 0;
      const twilioEnabled = !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER);

      for (const d of targets) {
        if (!d.phone) continue;
        if (twilioEnabled) {
          try {
            const { sendSms } = await import("./sms.js");
            await sendSms(d.phone, smsBody);
            results.push({ dealer: d.name, phone: d.phone, status: "sent" });
            sentCount++;
          } catch (e: any) {
            results.push({ dealer: d.name, phone: d.phone, status: `error: ${e.message}` });
          }
        } else {
          results.push({ dealer: d.name, phone: d.phone, status: "demo" });
          sentCount++;
        }
      }

      return res.json({
        message: twilioEnabled ? `Blast sent to ${sentCount} dealers` : `Demo mode — would blast ${sentCount} dealers`,
        sentCount, smsBody, dealers: results, demoMode: !twilioEnabled,
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.get("/api/leads/:id/fast-cash-preview", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id);
      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const currentYear = new Date().getFullYear();
      const vehicleAge = lead.year ? currentYear - lead.year : 0;
      const isTier3 = (lead.mileage && lead.mileage > 150000) || vehicleAge > 15;

      const mmr = lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh || 0;
      const roughTradeIn = mmr > 0 ? Math.round(mmr * 0.20) : 0;
      const safeBuyPrice = roughTradeIn + 500;

      const modelLabel = [lead.year, lead.make, lead.model].filter(Boolean).join(" ") || lead.title;
      const sellerFirstName = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";

      const messageText = `Hi ${sellerFirstName}, this is Alex with FLCarbuys. I've reviewed the mileage/age of your ${modelLabel}. Based on local Central FL cash-buy rates, I can offer $${safeBuyPrice.toLocaleString()} cash and pick it up today. No inspection, no hassle. Does that work for you?`;

      res.json({
        isTier3,
        vehicleAge,
        mileage: lead.mileage,
        mmr,
        roughTradeIn,
        safeBuyPrice,
        messageText,
        phone: lead.sellerPhone,
        cashOfferSentAt: lead.cashOfferSentAt,
        cashOfferFollowUpAt: lead.cashOfferFollowUpAt,
        pipelineStatus: lead.pipelineStatus,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== POUNCE SMS CLOSER — HOT CASH LEAD TAGGER =====

  app.post("/api/leads/:id/pounce-sms", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id);
      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const phone = lead.sellerPhone;
      if (!phone) return res.status(400).json({ message: "Lead has no phone number on file" });

      const sellerFirstName = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";
      const yearModel = [lead.year, lead.model].filter(Boolean).join(" ") || lead.title || "vehicle";

      const messageText = `Hi ${sellerFirstName}, I'm a local buyer in Dundee. I saw your ${yearModel}. Because of the high mileage, most dealers will turn this down, but I can do a $1,100 Cash Buy today. I'll bring the paperwork and a tow truck, no inspection needed. Interested?`;

      let smsStatus = "sent";
      let errorMsg = "";
      try {
        const { sendSms } = await import("./sms.js");
        await sendSms(phone, messageText);
      } catch (err: any) {
        smsStatus = "failed";
        errorMsg = err.message;
      }

      await storage.createSmsMessage({
        leadId,
        leadType: "regular",
        phoneNumber: phone,
        message: messageText,
        status: smsStatus,
        direction: "outbound",
      });

      await storage.updateLead(leadId, {
        pipelineStatus: "HotCashLead" as any,
        cashOfferSentAt: new Date(),
        cashOfferFollowUpAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
      } as any);

      if (smsStatus === "failed") {
        return res.status(500).json({ message: `SMS failed: ${errorMsg}`, messageText });
      }
      res.json({ message: "Pounce SMS sent — lead tagged HOT CASH LEAD", messageText });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/leads/:id/pounce-preview", async (req: Request, res: Response) => {
    try {
      const leadId = parseInt(req.params.id);
      const lead = await storage.getLeadById(leadId);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const sellerFirstName = lead.sellerName ? lead.sellerName.split(" ")[0] : "there";
      const yearModel = [lead.year, lead.model].filter(Boolean).join(" ") || lead.title || "vehicle";

      const messageText = `Hi ${sellerFirstName}, I'm a local buyer in Dundee. I saw your ${yearModel}. Because of the high mileage, most dealers will turn this down, but I can do a $1,100 Cash Buy today. I'll bring the paperwork and a tow truck, no inspection needed. Interested?`;

      res.json({ messageText, phone: lead.sellerPhone, pipelineStatus: lead.pipelineStatus });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== INSPECTION TOOL & LEGAL ENGINE (Bill of Sale / HSMV 82050) =====

  // GET lead + deduction settings for the inspection tool
  app.get("/api/leads/:id/inspection", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const [mechRaw, interiorRaw, titleRaw, targetProfitRaw, dealerProfilesRaw] = await Promise.all([
        storage.getSetting("deduction_mechanical"),
        storage.getSetting("deduction_detail"),
        storage.getSetting("deduction_title"),
        storage.getSetting("target_profit_spread"),
        storage.getDealerProfiles(),
      ]);

      const defaultProfile = (dealerProfilesRaw || []).find((p: any) => p.isDefault) || (dealerProfilesRaw || [])[0] || null;

      res.json({
        lead,
        deductionSettings: {
          mechanical: parseInt(mechRaw || "1000"),
          interior: parseInt(interiorRaw || "150"),
          title: parseInt(titleRaw || "500"),
        },
        targetProfit: parseInt(targetProfitRaw || "2500"),
        dealerProfile: defaultProfile,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // POST complete inspection — generate PDF, email seller, update lead status
  app.post("/api/leads/:id/inspection-complete", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const lead = await storage.getLeadById(id);
      if (!lead) return res.status(404).json({ message: "Lead not found" });

      const { finalOfferPrice, signatureDataUrl, deductions, sellerNameOverride, emailSeller } = req.body as {
        finalOfferPrice: number;
        signatureDataUrl?: string;
        deductions?: { label: string; amount: number }[];
        sellerNameOverride?: string;
        emailSeller?: boolean;
      };

      const { generateBillOfSalePDF, emailBillOfSale } = await import("./inspection.js");

      const [dealerProfiles] = await Promise.all([storage.getDealerProfiles()]);
      const defaultProfile = (dealerProfiles || []).find((p: any) => p.isDefault) || (dealerProfiles || [])[0] || null;

      const sellerName = sellerNameOverride || lead.sellerName || "Seller";
      const vehicleDesc = `${lead.year || ""} ${lead.make || ""} ${lead.model || ""}`.trim() || "Vehicle";

      const billData = {
        sellerName,
        sellerAddress: lead.location || "",
        sellerEmail: lead.sellerEmail || "",
        sellerPhone: lead.sellerPhone || "",
        buyerName: defaultProfile?.businessName || "FLCarbuys, LLC",
        buyerAddress: defaultProfile?.address || "Dundee, FL 33838",
        vin: lead.vin || "",
        year: lead.year,
        make: lead.make,
        model: lead.model,
        color: "",
        odometer: lead.mileage || undefined,
        salePrice: finalOfferPrice,
        saleDate: new Date().toLocaleDateString("en-US"),
        signatureDataUrl: signatureDataUrl || null,
        deductions: deductions || [],
      };

      const pdfBuffer = await generateBillOfSalePDF(billData);

      // Store PDF as base64 and update lead
      const pdfBase64 = pdfBuffer.toString("base64");
      await storage.updateLead(id, {
        pipelineStatus: "BoughtInventory" as any,
        finalOfferPrice,
        signatureDataUrl: signatureDataUrl || null,
        purchasedAt: new Date(),
        price: finalOfferPrice,
      });

      // Try to email seller if requested and email is configured
      let emailSent = false;
      let emailError: string | null = null;

      if (emailSeller && lead.sellerEmail) {
        const [smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom] = await Promise.all([
          storage.getSetting("smtp_host"),
          storage.getSetting("smtp_port"),
          storage.getSetting("smtp_user"),
          storage.getSetting("smtp_pass"),
          storage.getSetting("smtp_from"),
        ]);

        if (smtpHost && smtpUser && smtpPass) {
          try {
            await emailBillOfSale(
              lead.sellerEmail,
              sellerName,
              vehicleDesc,
              pdfBuffer,
              {
                host: smtpHost,
                port: parseInt(smtpPort || "587"),
                secure: (smtpPort || "587") === "465",
                user: smtpUser,
                pass: smtpPass,
                from: smtpFrom || smtpUser,
              }
            );
            emailSent = true;
          } catch (err: any) {
            emailError = err.message;
          }
        } else {
          emailError = "SMTP not configured. Add SMTP settings in the Settings page to enable automatic email delivery.";
        }
      }

      res.json({
        success: true,
        pdfBase64,
        filename: `FLCarbuys_BillOfSale_${vehicleDesc.replace(/\s+/g, "_")}_${id}.pdf`,
        emailSent,
        emailError,
        lead: await storage.getLeadById(id),
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== LOGISTICS MANAGER — PICKUP COST CALCULATOR =====

  app.get("/api/logistics", async (req: Request, res: Response) => {
    try {
      const { zip, nonRunner } = req.query as { zip?: string; nonRunner?: string };
      if (!zip) return res.status(400).json({ message: "zip parameter is required" });

      const { calculateLogistics } = await import("./logistics.js");

      const hqZipSetting = await storage.getSetting("headquarters_zip");
      const hqZip = hqZipSetting || "33838";
      const isNonRunner = nonRunner === "true";

      const result = await calculateLogistics(zip.trim(), isNonRunner, hqZip);
      if (!result) {
        return res.status(404).json({
          message: "Could not resolve one or both zip codes. Verify the zip code is a valid US zip.",
          zip,
          hqZip,
        });
      }

      res.json(result);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== SCRAP GUARD — ZERO-RISK FLOOR PROTECTION =====

  app.get("/api/scrap-floor", async (req: Request, res: Response) => {
    try {
      const { model, safeBuy } = req.query as { model?: string; safeBuy?: string };
      const { computeScrapFloor, guardSafeBuy, SCRAP_GUARD_BUFFER } = await import("./scrap-guard.js");

      const scrapPricePerTonSetting = await storage.getSetting("scrap_price_per_ton");
      const scrapPricePerTon = scrapPricePerTonSetting ? parseFloat(scrapPricePerTonSetting) : 210;

      const result = computeScrapFloor(model, scrapPricePerTon);
      if (!result) {
        return res.json({
          found: false,
          model: model || null,
          message: "Model not found in curb weight database",
          scrapPricePerTon,
        });
      }

      const { scrapFloor, curbWeight } = result;
      const safeBuyNum = safeBuy ? parseFloat(safeBuy) : null;
      const guardedSafeBuy = safeBuyNum !== null ? guardSafeBuy(safeBuyNum, scrapFloor) : null;
      const wasGuarded = guardedSafeBuy !== null && guardedSafeBuy > (safeBuyNum ?? 0);

      res.json({
        found: true,
        model,
        curbWeight,
        scrapPricePerTon,
        scrapFloor,
        buffer: SCRAP_GUARD_BUFFER,
        minimumOffer: scrapFloor + SCRAP_GUARD_BUFFER,
        safeBuy: safeBuyNum,
        guardedSafeBuy,
        wasGuarded,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ===== LOCAL PULSE — CENTRAL FL REGIONAL REALITY CHECK =====

  app.get("/api/local-pulse", async (req: Request, res: Response) => {
    try {
      const { make, model, year } = req.query as { make?: string; model?: string; year?: string };
      const apiKey = process.env.MARKETCHECK_API_KEY;

      if (!apiKey) {
        return res.status(503).json({ message: "MARKETCHECK_API_KEY not configured", localAnchor: null });
      }

      const FL_ZIPS = ["33801", "32801", "33602"];
      const mileageMin = 150000;

      const params = new URLSearchParams({
        api_key: apiKey,
        zip: FL_ZIPS.join(","),
        radius: "75",
        mileage_min: String(mileageMin),
        rows: "50",
        start: "0",
        stats: "price",
      });

      if (make) params.set("make", make);
      if (model) params.set("model", model);
      if (year) {
        const y = parseInt(year);
        if (!isNaN(y)) {
          params.set("year_min", String(y - 2));
          params.set("year_max", String(y + 2));
        }
      }

      const mcUrl = `https://mc-api.marketcheck.com/v2/sales/car?${params.toString()}`;

      let data: any;
      try {
        const resp = await fetch(mcUrl, {
          headers: { "Accept": "application/json" },
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          const errText = await resp.text();
          throw new Error(`MarketCheck ${resp.status}: ${errText.slice(0, 200)}`);
        }
        data = await resp.json();
      } catch (fetchErr: any) {
        return res.status(502).json({ message: `MarketCheck API error: ${fetchErr.message}`, localAnchor: null });
      }

      const listings: any[] = data?.listings || [];

      const cityMap: Record<string, number[]> = {};
      const prices: number[] = [];

      for (const l of listings) {
        const p = l.price || l.sold_price || l.asking_price;
        if (typeof p !== "number" || p <= 500 || p >= 250000) continue;
        prices.push(p);
        const rawCity: string =
          l.city || l.dealer_city || l.location?.city || l.seller_info?.dealer_city || "";
        const city = rawCity
          ? rawCity.trim().replace(/\b\w/g, (c: string) => c.toUpperCase())
          : "Other FL";
        if (!cityMap[city]) cityMap[city] = [];
        cityMap[city].push(p);
      }

      if (prices.length === 0) {
        return res.json({
          localAnchor: null,
          avgSoldPrice: null,
          sampleSize: 0,
          zips: FL_ZIPS,
          mileageMin,
          byCity: [],
          message: "No local sales data found for this vehicle in Central FL",
        });
      }

      prices.sort((a, b) => a - b);
      const avgSoldPrice = Math.round(prices.reduce((s, p) => s + p, 0) / prices.length);
      const localAnchor = Math.max(0, avgSoldPrice - 500);

      const byCity = Object.entries(cityMap)
        .map(([city, cityPrices]) => ({
          city,
          avgPrice: Math.round(cityPrices.reduce((s, p) => s + p, 0) / cityPrices.length),
          count: cityPrices.length,
          minPrice: Math.min(...cityPrices),
          maxPrice: Math.max(...cityPrices),
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

      res.json({
        localAnchor,
        avgSoldPrice,
        sampleSize: prices.length,
        priceMin: prices[0],
        priceMax: prices[prices.length - 1],
        byCity,
        zips: FL_ZIPS,
        mileageMin,
        make: make || null,
        model: model || null,
        year: year || null,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message, localAnchor: null });
    }
  });

  // ===== REGIONAL VELOCITY ENGINE (Market Days Supply) =====
  app.get("/api/velocity", async (req: Request, res: Response) => {
    const HOLDING_RATE = 45; // $ per day holding cost
    try {
      const { make, model, year, miles, vin, zip = "33838", radius = "100" } = req.query as {
        make?: string; model?: string; year?: string; miles?: string;
        vin?: string; zip?: string; radius?: string;
      };

      const apiKey = process.env.MARKETCHECK_API_KEY;
      if (!apiKey) {
        return res.json({ mds: null, tier: "unknown", multiplier: 1.0, error: "MARKETCHECK_API_KEY not configured" });
      }
      if (!vin && (!make || !model || !year)) {
        return res.status(400).json({ error: "Provide vin OR make+model+year" });
      }

      const params = new URLSearchParams({
        api_key: apiKey,
        car_type: "used",
        zip,
        radius,
      });
      if (vin) {
        params.set("vin", vin);
      } else {
        if (make) params.set("make", make);
        if (model) params.set("model", model);
        if (year) params.set("year", year);
        if (miles) params.set("miles", miles);
      }

      const mcResp = await fetch(`https://mc-api.marketcheck.com/v2/mds/car?${params.toString()}`, {
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
      });

      if (mcResp.status === 429) {
        return res.json({ mds: null, tier: "unknown", multiplier: 1.0, error: "Rate limit" });
      }
      if (!mcResp.ok) {
        const errText = await mcResp.text();
        return res.json({ mds: null, tier: "unknown", multiplier: 1.0, error: `MarketCheck ${mcResp.status}` });
      }

      const data = await mcResp.json();
      const mds: number | null = data.mds ?? data.market_days_supply ?? data.days_supply ?? null;

      let tier: string;
      let multiplier: number;
      if (mds === null) {
        tier = "unknown"; multiplier = 1.0;
      } else if (mds < 30) {
        tier = "hot"; multiplier = 1.05;
      } else if (mds > 60) {
        tier = "slow"; multiplier = 0.90;
      } else {
        tier = "normal"; multiplier = 1.0;
      }

      const holdingCost   = mds !== null ? Math.round(mds * HOLDING_RATE) : 0;

      return res.json({ mds, tier, multiplier, holdingCost, zip, raw: data, error: null });
    } catch (err: any) {
      return res.json({ mds: null, tier: "unknown", multiplier: 1.0, error: err.message });
    }
  });

  // ===== CONSENSUS OF 3 VALUATION ENGINE =====
  app.get("/api/consensus-valuation", async (req: Request, res: Response) => {
    try {
      const { make, model, year, mileage } = req.query as {
        make?: string; model?: string; year?: string; mileage?: string;
      };

      if (!make || !model || !year) {
        return res.status(400).json({ message: "make, model, and year are required" });
      }

      const yearNum = parseInt(year);
      const mileageNum = parseInt(mileage || "0") || 0;
      const currentYear = new Date().getFullYear();
      const apiKey = process.env.MARKETCHECK_API_KEY;

      // ── MSRP Lookup (shared with profitGuard) ──────────────────────────────
      const msrpTable: Record<string, number> = {
        "FORD F-150": 35000, "FORD F-250": 45000, "FORD F-350": 55000, "FORD EXPLORER": 38000,
        "FORD ESCAPE": 30000, "FORD BRONCO": 38000, "FORD MUSTANG": 32000, "FORD EXPEDITION": 55000,
        "FORD RANGER": 30000, "FORD MAVERICK": 24000, "FORD TRANSIT": 38000,
        "CHEVROLET SILVERADO": 38000, "CHEVROLET EQUINOX": 28000, "CHEVROLET TAHOE": 55000,
        "CHEVROLET TRAVERSE": 35000, "CHEVROLET CAMARO": 30000, "CHEVROLET SUBURBAN": 58000,
        "CHEVROLET MALIBU": 25000, "CHEVROLET TRAX": 22000,
        "GMC SIERRA": 42000, "GMC YUKON": 58000, "GMC TERRAIN": 30000, "GMC ACADIA": 36000,
        "RAM 1500": 38000, "RAM 2500": 45000, "RAM 3500": 50000,
        "DODGE CHARGER": 33000, "DODGE CHALLENGER": 35000, "DODGE DURANGO": 38000,
        "TOYOTA CAMRY": 28000, "TOYOTA RAV4": 30000, "TOYOTA TACOMA": 30000,
        "TOYOTA HIGHLANDER": 38000, "TOYOTA TUNDRA": 40000, "TOYOTA COROLLA": 22000, "TOYOTA 4RUNNER": 40000,
        "HONDA CIVIC": 24000, "HONDA ACCORD": 28000, "HONDA CR-V": 30000,
        "HONDA PILOT": 38000, "HONDA ODYSSEY": 38000, "HONDA RIDGELINE": 40000,
        "HYUNDAI TUCSON": 28000, "HYUNDAI SANTA FE": 30000, "HYUNDAI ELANTRA": 22000, "HYUNDAI PALISADE": 38000,
        "KIA TELLURIDE": 36000, "KIA SPORTAGE": 28000, "KIA SORENTO": 32000, "KIA FORTE": 20000,
        "NISSAN ROGUE": 28000, "NISSAN ALTIMA": 26000, "NISSAN PATHFINDER": 36000, "NISSAN FRONTIER": 30000,
        "SUBARU OUTBACK": 30000, "SUBARU FORESTER": 28000, "SUBARU CROSSTREK": 26000, "SUBARU ASCENT": 35000,
        "JEEP WRANGLER": 35000, "JEEP GRAND CHEROKEE": 40000, "JEEP CHEROKEE": 32000, "JEEP GLADIATOR": 38000,
        "BMW 3 SERIES": 45000, "BMW 5 SERIES": 58000, "BMW X3": 48000, "BMW X5": 65000,
        "MERCEDES-BENZ C-CLASS": 45000, "MERCEDES-BENZ E-CLASS": 60000, "MERCEDES-BENZ GLC": 48000,
        "AUDI A4": 42000, "AUDI Q5": 48000, "AUDI A6": 58000, "AUDI Q7": 60000,
        "LEXUS RX": 50000, "LEXUS ES": 42000, "LEXUS NX": 42000, "LEXUS GX": 60000,
        "TESLA MODEL 3": 42000, "TESLA MODEL Y": 48000, "TESLA MODEL S": 85000, "TESLA MODEL X": 90000,
        "VOLKSWAGEN JETTA": 21000, "VOLKSWAGEN TIGUAN": 28000, "VOLKSWAGEN ATLAS": 36000,
        "MAZDA CX-5": 28000, "MAZDA CX-9": 38000, "MAZDA MAZDA3": 24000,
        "BUICK ENCLAVE": 45000, "CADILLAC ESCALADE": 82000, "LINCOLN NAVIGATOR": 80000,
        "VOLVO XC90": 55000, "VOLVO XC60": 45000, "LAND ROVER RANGE ROVER": 100000,
        "PORSCHE CAYENNE": 75000, "PORSCHE MACAN": 60000,
      };
      const makeAvgTable: Record<string, number> = {
        "FORD": 38000, "CHEVROLET": 36000, "GMC": 42000, "RAM": 42000, "DODGE": 35000,
        "TOYOTA": 32000, "HONDA": 30000, "HYUNDAI": 28000, "KIA": 28000, "NISSAN": 30000,
        "SUBARU": 28000, "JEEP": 36000, "BMW": 52000, "MERCEDES-BENZ": 52000, "AUDI": 50000,
        "LEXUS": 48000, "TESLA": 55000, "VOLKSWAGEN": 28000, "MAZDA": 28000, "BUICK": 38000,
        "CADILLAC": 55000, "LINCOLN": 55000, "VOLVO": 48000, "LAND ROVER": 70000, "PORSCHE": 70000,
        "ACURA": 42000, "INFINITI": 48000, "GENESIS": 48000, "JAGUAR": 55000,
      };
      function getMsrp(mk: string, mdl: string): number {
        const key = `${mk.toUpperCase()} ${mdl.toUpperCase()}`;
        if (msrpTable[key]) return msrpTable[key];
        const partial = Object.keys(msrpTable).find(k => key.startsWith(k) || k.startsWith(key));
        if (partial) return msrpTable[partial];
        return makeAvgTable[mk.toUpperCase()] || 30000;
      }

      // ── Age + Mileage-Adjusted Depreciated Retail (NADA-proxy basis) ────────
      const msrp = getMsrp(make, model);
      const age = Math.max(0, currentYear - yearNum);
      let dep = 0;
      if (age >= 1) dep += 0.15;
      if (age >= 2) dep += Math.min(age - 1, 4) * 0.10;
      if (age > 5) dep += (age - 5) * 0.07;
      dep = Math.min(dep, 0.80);
      let depreciatedRetail = Math.round(msrp * (1 - dep));
      const avgMiles = age * 12000;
      const mileageDiff = mileageNum - avgMiles;
      if (mileageDiff > 0) depreciatedRetail = Math.round(depreciatedRetail * (1 - Math.min(0.15, (mileageDiff / 100000) * 0.15)));
      else if (mileageDiff < -10000) depreciatedRetail = Math.round(depreciatedRetail * (1 + Math.min(0.08, (Math.abs(mileageDiff) / 50000) * 0.08)));
      depreciatedRetail = Math.max(depreciatedRetail, 2000);

      // ── Source A: MarketCheck FL Avg Retail (live listings) ─────────────────
      let sourceA: { value: number; sampleSize: number; status: "live" | "estimated" } = {
        value: Math.round(depreciatedRetail * 1.10),
        sampleSize: 0,
        status: "estimated",
      };

      if (apiKey) {
        try {
          const mcParams = new URLSearchParams({
            api_key: apiKey,
            zip: "33801,32801,33602",
            radius: "150",
            rows: "50",
            start: "0",
            stats: "price",
          });
          if (make) mcParams.set("make", make);
          if (model) mcParams.set("model", model);
          if (!isNaN(yearNum)) {
            mcParams.set("year_min", String(yearNum - 1));
            mcParams.set("year_max", String(yearNum + 1));
          }
          const mcResp = await fetch(`https://mc-api.marketcheck.com/v2/search/car/active?${mcParams.toString()}`, {
            headers: { "Accept": "application/json" },
            signal: AbortSignal.timeout(8000),
          });
          if (mcResp.ok) {
            const mcData = await mcResp.json();
            const listings: any[] = mcData?.listings || [];
            const prices: number[] = listings
              .map((l: any) => l.price || l.asking_price)
              .filter((p: any) => typeof p === "number" && p > 500 && p < 250000);
            if (prices.length >= 2) {
              prices.sort((a, b) => a - b);
              const trimmed = prices.slice(Math.floor(prices.length * 0.1), Math.ceil(prices.length * 0.9));
              sourceA = {
                value: Math.round(trimmed.reduce((s, p) => s + p, 0) / trimmed.length),
                sampleSize: prices.length,
                status: "live",
              };
            }
          }
        } catch (_) {}
      }

      // ── Source B: NADA Clean Trade-In (MSRP-depreciation proxy × 0.83) ──────
      // NADA Clean Trade-In runs ~83% of clean retail for well-maintained vehicles
      const sourceB = {
        value: Math.round(depreciatedRetail * 0.83),
        sampleSize: 0,
        status: "estimated" as const,
      };

      // ── Consensus + Regional Correction ──────────────────────────────────────
      const REGIONAL_CORRECTION = 0.12; // 12% FL heavy-supply discount
      const rawAverage = Math.round((sourceA.value + sourceB.value) / 2);
      const consensusValue = Math.round(rawAverage * (1 - REGIONAL_CORRECTION));

      // ── Safe Buy Offer ────────────────────────────────────────────────────────
      const RECON = 1200;
      const TRANSPORT = 500;
      const TARGET_PROFIT = 1500;
      const safeBuyOffer = Math.max(0, consensusValue - RECON - TRANSPORT - TARGET_PROFIT);

      // ── Local Dealer Average (what dealers are retailing for) ─────────────────
      const localDealerAvg = sourceA.value;

      // ── No Margin Alert (Safe Buy within 10% of Dealer Retail) ───────────────
      const marginPct = localDealerAvg > 0 ? (localDealerAvg - safeBuyOffer) / localDealerAvg : 1;
      const noMarginAlert = safeBuyOffer >= localDealerAvg * 0.90;

      res.json({
        make,
        model,
        year: yearNum,
        mileage: mileageNum,
        sources: {
          a: { label: "MarketCheck FL Avg Retail", ...sourceA },
          b: { label: "NADA Clean Trade-In (Est.)", ...sourceB },
        },
        rawAverage,
        regionalCorrection: REGIONAL_CORRECTION,
        consensusValue,
        localDealerAvg,
        safeBuyOffer,
        marginPct: Math.round(marginPct * 100),
        noMarginAlert,
        costs: { recon: RECON, transport: TRANSPORT, targetProfit: TARGET_PROFIT },
      });
    } catch (err: any) {
      res.status(500).json({ message: err.message });
    }
  });

  app.post("/api/quick-scan", async (req: Request, res: Response) => {
    try {
      const { vin } = req.body;
      if (!vin || typeof vin !== "string") {
        return res.status(400).json({ message: "VIN is required" });
      }

      const cleanVin = vin.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
      if (cleanVin.length !== 17) {
        return res.status(400).json({ message: "VIN must be 17 characters" });
      }

      let year = 0;
      let make = "";
      let model = "";
      let trim = "";
      let bodyStyle = "";
      let engineType = "";
      let cylinders = "";
      let displacement = "";
      let transmission = "";
      let driveType = "";
      let estimatedValueLow = 0;
      let estimatedValueHigh = 0;
      let wholesaleValue = 0;
      let retailValue = 0;
      let summary = "";

      try {
        const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${cleanVin}?format=json`;
        const nhtsaRes = await fetch(nhtsaUrl, {
          headers: { "User-Agent": "LeadHunter/1.0", "Accept": "application/json" },
        });
        if (nhtsaRes.ok) {
          const nhtsaText = await nhtsaRes.text();
          if (nhtsaText.startsWith("{")) {
            const nhtsaData = JSON.parse(nhtsaText);
            const result = nhtsaData?.Results?.[0];
            if (result && result.Make) {
              year = parseInt(result.ModelYear) || 0;
              make = result.Make || "";
              model = result.Model || "";
              trim = result.Trim || "";
              bodyStyle = result.BodyClass || "";
              engineType = result.EngineModel || result.FuelTypePrimary || "";
              cylinders = result.EngineCylinders || "";
              displacement = result.DisplacementL ? `${result.DisplacementL}L` : "";
              transmission = result.TransmissionStyle || "";
              driveType = result.DriveType || "";
            }
          }
        }
      } catch (e: any) {
        log(`NHTSA API error (falling back to AI): ${e.message}`, "vin");
      }

      const openaiKey = process.env.OPENAI_API_KEY;
      if (openaiKey) {
        try {
          const OpenAI = (await import("openai")).default;
          const openai = new OpenAI({ apiKey: openaiKey });
          const needsDecode = !make;
          const decodeInstruction = needsDecode
            ? `First decode this VIN: ${cleanVin}. Identify the year, make, model, trim, body style, engine type, cylinders, displacement, transmission, and drive type.`
            : "";
          const vehicleDesc = needsDecode ? `VIN: ${cleanVin}` : `${year} ${make} ${model} ${trim}`;
          const valPrompt = `You are a car valuation expert. ${decodeInstruction}
Provide a quick market valuation for this vehicle: ${vehicleDesc}
Assume average condition, average mileage for the year.
Return ONLY valid JSON: {"year": number, "make": "string", "model": "string", "trim": "string", "bodyStyle": "string", "engineType": "string", "cylinders": "string", "displacement": "string", "transmission": "string", "driveType": "string", "wholesaleValue": number, "retailValue": number, "summary": "one sentence summary"}`;
          const valRes = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: valPrompt }],
            temperature: 0.3,
            max_tokens: 500,
            response_format: { type: "json_object" },
          });
          const valContent = valRes.choices[0]?.message?.content;
          if (valContent) {
            const valParsed = JSON.parse(valContent);
            wholesaleValue = valParsed.wholesaleValue || 0;
            retailValue = valParsed.retailValue || 0;
            estimatedValueLow = wholesaleValue;
            estimatedValueHigh = retailValue;
            summary = valParsed.summary || "";
            if (needsDecode) {
              year = valParsed.year || year;
              make = valParsed.make || make;
              model = valParsed.model || model;
              trim = valParsed.trim || trim;
              bodyStyle = valParsed.bodyStyle || bodyStyle;
              engineType = valParsed.engineType || engineType;
              cylinders = valParsed.cylinders || cylinders;
              displacement = valParsed.displacement || displacement;
              transmission = valParsed.transmission || transmission;
              driveType = valParsed.driveType || driveType;
            }
          }
        } catch (e: any) {
          log(`Quick scan AI valuation error: ${e.message}`, "vin");
        }
      }

      if (!make) {
        return res.status(404).json({ message: "Could not decode VIN. Please check the VIN and try again." });
      }

      res.json({
        vin: cleanVin,
        year,
        make,
        model,
        trim,
        bodyStyle,
        engineType,
        cylinders,
        displacement,
        transmission,
        driveType,
        wholesaleValue,
        retailValue,
        estimatedValueLow,
        estimatedValueHigh,
        summary: `${year} ${make} ${model}${trim ? ` ${trim}` : ""}`,
      });
    } catch (error: any) {
      log(`Quick scan error: ${error.message}`, "vin");
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/leads/recalculate-deal-scores", async (req: Request, res: Response) => {
    try {
      const { scrapeId } = req.body;
      if (!scrapeId) {
        return res.status(400).json({ message: "scrapeId required" });
      }
      const leads = await storage.getLeadsByScrapeId(scrapeId);
      let updated = 0;
      for (const lead of leads) {
        const result = computeDealScore(lead);
        await storage.updateLead(lead.id, {
          dealScore: result.score,
          dealScoreBreakdown: JSON.stringify(result.breakdown),
        });
        updated++;
      }
      res.json({ updated, total: leads.length });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/admin/rescore-leads", async (req: Request, res: Response) => {
    try {
      const allLeads = await db
        .select()
        .from(leadsTable)
        .where(and(isNotNull(leadsTable.price), isNotNull(leadsTable.make)))
        .limit(1000);

      let rescored = 0;
      let skipped  = 0;

      for (const lead of allLeads) {
        try {
          const result = computeDealScore({
            motivationScore:    lead.motivationScore,
            price:              lead.price,
            make:               lead.make,
            model:              lead.model,
            year:               lead.year,
            mileage:            lead.mileage,
            title:              lead.title,
            createdAt:          (lead as any).createdAt,
            mmrAtTimeOfLead:    lead.mmrAtTimeOfLead,
            mmrRetailAtTime:    lead.mmrRetailAtTime,
            crossListingCount:  (lead as any).crossListingCount,
            relistCount:        (lead as any).relistCount,
            priceDropCount:     (lead as any).priceDropCount,
            inventoryPressure:  (lead as any).inventoryPressure,
            daysToTurnEstimate: (lead as any).daysToTurnEstimate,
            trim:               (lead as any).trim,
            description:        (lead as any).description,
            dealerName:         lead.dealerName,
            recallOpenCount:    (lead as any).recallOpenCount    || 0,
            recallCriticalCount: (lead as any).recallCriticalCount || 0,
            hasCriticalRecall:  (lead as any).hasCriticalRecall === 1,
            recallMmrImpact:    (lead as any).recallMmrImpact   || 0,
          });

          await db
            .update(leadsTable)
            .set({
              dealScore:          result.score,
              dealScoreBreakdown: JSON.stringify(result.breakdown),
            })
            .where(eq(leadsTable.id, lead.id));

          rescored++;
        } catch {
          skipped++;
        }
      }

      res.json({
        success:  true,
        rescored,
        skipped,
        message: `Rescored ${rescored} leads with new Deal Intelligence Score`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ── Recall Routes ────────────────────────────────────────────────────────────

  app.post("/api/leads/:id/refresh-recalls", async (req: Request, res: Response) => {
    const leadId = parseInt(req.params.id);
    const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId)).limit(1);
    if (!lead) return res.status(404).json({ error: "Not found" });

    try {
      const recallData = await checkRecalls(lead.vin || null, lead.make, lead.model, lead.year);
      let mmrImpact = 0;
      if (recallData && recallData.openCount > 0 && lead.mmrAtTimeOfLead) {
        const calc = calcRecallMmrImpact(recallData.openCount, recallData.criticalCount, lead.mmrAtTimeOfLead);
        mmrImpact = calc.impact;
        recallData.mmrImpact = mmrImpact;
      }
      await db.update(leadsTable).set({
        recallCount:          recallData?.totalCount      || 0,
        recallOpenCount:      recallData?.openCount       || 0,
        recallCriticalCount:  recallData?.criticalCount   || 0,
        recallCompletedCount: recallData?.completedCount  || 0,
        recallSummary:        recallData?.recalls ? JSON.stringify(recallData.recalls.slice(0, 10)) : null,
        recallCheckedAt:      recallData?.checkedAt       || null,
        recallCheckSource:    recallData?.source          || null,
        hasCriticalRecall:    recallData?.hasCritical ? 1 : 0,
        recallMmrImpact:      mmrImpact,
      }).where(eq(leadsTable.id, leadId));

      res.json({
        success: true,
        message: recallData?.openCount > 0
          ? `${recallData.openCount} open recall(s) found — MMR reduced by $${mmrImpact}`
          : "No open recalls found",
        recallData,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/vehicle/recalls-by-ymmt", async (req: Request, res: Response) => {
    const { make, model, year } = req.query;
    if (!make || !model || !year) return res.status(400).json({ error: "make, model, year required" });
    try {
      const result = await checkRecalls(null, make as string, model as string, parseInt(year as string));
      res.json(result || { totalCount: 0, openCount: 0, recalls: [] });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/admin/backfill-recalls", async (req: Request, res: Response) => {
    try {
      const unprocessed = await db.select().from(leadsTable)
        .where(and(isNull(leadsTable.recallCheckedAt), isNotNull(leadsTable.make)))
        .limit(300);

      let checked = 0, withRecalls = 0, critical = 0, skipped = 0;

      for (const lead of unprocessed) {
        try {
          const recallData = await checkRecalls(lead.vin || null, lead.make, lead.model, lead.year);
          if (!recallData) { skipped++; continue; }

          let mmrImpact = 0;
          if (recallData.openCount > 0 && lead.mmrAtTimeOfLead) {
            const calc = calcRecallMmrImpact(recallData.openCount, recallData.criticalCount, lead.mmrAtTimeOfLead);
            mmrImpact = calc.impact;
          }

          await db.update(leadsTable).set({
            recallCount:          recallData.totalCount,
            recallOpenCount:      recallData.openCount,
            recallCriticalCount:  recallData.criticalCount,
            recallCompletedCount: recallData.completedCount,
            recallSummary:        JSON.stringify(recallData.recalls.slice(0, 10)),
            recallCheckedAt:      recallData.checkedAt,
            recallCheckSource:    recallData.source,
            hasCriticalRecall:    recallData.hasCritical ? 1 : 0,
            recallMmrImpact:      mmrImpact,
          }).where(eq(leadsTable.id, lead.id));

          checked++;
          if (recallData.openCount > 0)    withRecalls++;
          if (recallData.criticalCount > 0) critical++;
          await new Promise(r => setTimeout(r, 200));
        } catch { skipped++; }
      }

      res.json({
        success: true, checked, withRecalls, critical, skipped,
        message: `Checked ${checked} leads. ${withRecalls} have open recalls. ${critical} have critical recalls. ${skipped} skipped.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/saved-appraisals", async (req: Request, res: Response) => {
    try {
      const { insertSavedAppraisalSchema } = await import("@shared/schema");
      const parsed = insertSavedAppraisalSchema.parse(req.body);
      const appraisal = await storage.createSavedAppraisal(parsed);
      res.json(appraisal);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: "Invalid appraisal data", errors: error.errors });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/saved-appraisals", async (req: Request, res: Response) => {
    try {
      const { make, model, limit } = req.query;
      let appraisals = await storage.getSavedAppraisals();
      if (make) appraisals = appraisals.filter((a: any) => a.make?.toLowerCase() === (make as string).toLowerCase());
      if (model) appraisals = appraisals.filter((a: any) => a.model?.toLowerCase() === (model as string).toLowerCase());
      const maxResults = parseInt(limit as string) || 20;
      res.json(appraisals.slice(0, maxResults));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/saved-appraisals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const appraisal = await storage.getSavedAppraisalById(id);
      if (!appraisal) return res.status(404).json({ message: "Not found" });
      res.json(appraisal);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/api/saved-appraisals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const { z } = await import("zod");
      const patchSchema = z.object({
        folder: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
      }).strict();
      const parsed = patchSchema.parse(req.body);
      const appraisal = await storage.updateSavedAppraisal(id, parsed);
      if (!appraisal) return res.status(404).json({ message: "Not found" });
      res.json(appraisal);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: "Invalid update data", errors: error.errors });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/saved-appraisals/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteSavedAppraisal(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/arbitrage-report", async (_req: Request, res: Response) => {
    try {
      const { execSync } = await import("child_process");
      const html = execSync(
        'python3 -c "from intelligence_layers.dashboard_service import generate_arbitrage_report; print(generate_arbitrage_report())"',
        { encoding: "utf-8", timeout: 15000 }
      );
      res.setHeader("Content-Type", "text/html");
      res.send(html);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/arbitrage-report/data", async (_req: Request, res: Response) => {
    try {
      const RECON_BUFFER = 1200;
      const TRANSPORT = 500;

      const allLeads = await storage.getAllLeadsForPipeline();

      const leads = allLeads
        .filter((l) =>
          (l.price && l.price > 0) ||
          (l.mmrAtTimeOfLead && l.mmrAtTimeOfLead > 0) ||
          (l.adjMmrManual && l.adjMmrManual > 0)
        )
        .map((l) => {
          const yearInt = l.year ? parseInt(l.year, 10) : 0;
          const auctionPrice = l.price
                            || l.mmrAtTimeOfLead
                            || l.adjMmrManual
                            || 0;
          const landedCost = auctionPrice + RECON_BUFFER + TRANSPORT;
          const retailOffer =
            l.adjMmrManual ||
            l.retailCeiling ||
            l.marketValue ||
            l.estimateHigh ||
            Math.round(auctionPrice * 1.35);
          const flipMargin = retailOffer - landedCost;

          let category = "borderline";
          if (flipMargin >= 3000) category = "instant_flip";
          else if (flipMargin >= 1000) category = "arbitrage_play";

          return {
            id: l.id,
            lead_id: l.id,
            year: l.year || "",
            year_int: isNaN(yearInt) ? 0 : yearInt,
            make: l.make || "",
            model: l.model || "",
            title: l.title || "",
            source: l.source || "craigslist",
            auction_price: auctionPrice,
            landed_cost: landedCost,
            retail_offer: retailOffer,
            flip_margin: flipMargin,
            category,
            buy_score: l.sentinelScore ?? null,
            vin: l.vin || "",
            carmax_link: l.make && l.model
              ? `https://www.carmax.com/cars/${encodeURIComponent(l.make)}-${encodeURIComponent(l.model)}`
              : "",
            created_at: l.createdAt ? new Date(l.createdAt).toISOString() : new Date().toISOString(),
            retail_ceiling: l.retailCeiling ?? null,
            adj_mmr_manual: l.adjMmrManual ?? null,
            mmr_condition_grade: null,
            system_adjusted_mmr: null,
            liquidity_score: null,
            price: l.price,
            mileage: l.mileage,
            imageUrl: l.imageUrl,
            listingUrl: l.listingUrl,
            sellerPhone: l.sellerPhone,
            sellerName: l.sellerName,
            pipelineStatus: l.pipelineStatus,
            isHot: l.isHot,
            location: l.location,
            scrapeId: l.scrapeId,
            sentinelAddedAt: l.sentinelAddedAt ? new Date(l.sentinelAddedAt).toISOString() : null,
          };
        });

      // Sort: manually promoted leads first (by sentinelAddedAt DESC), then rest by flip_margin DESC
      leads.sort((a, b) => {
        const aPromoted = a.sentinelAddedAt ? new Date(a.sentinelAddedAt).getTime() : 0;
        const bPromoted = b.sentinelAddedAt ? new Date(b.sentinelAddedAt).getTime() : 0;
        if (aPromoted !== bPromoted) return bPromoted - aPromoted; // most recently promoted first
        return b.flip_margin - a.flip_margin;
      });

      res.json({ leads, generated_at: new Date().toISOString() });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  // ─── Arbitrage Engine: Golden Gap & Unicorn detection ────────────────────────
  app.get("/api/arbitrage/golden-gaps", async (_req: Request, res: Response) => {
    try {
      const minGapRaw = await storage.getSetting("min_gap");
      const minGap = parseInt(minGapRaw || "3000", 10);
      const RECON_BUFFER = 1200;
      const TRANSPORT = 500;

      const allLeads = await storage.getAllLeadsForPipeline();
      const tagged: any[] = [];

      for (const lead of allLeads) {
        const retailReality =
          lead.adjMmrManual || lead.retailCeiling || lead.marketValue || lead.estimateHigh;
        const landedCost = lead.estimateLow || lead.price;
        if (!retailReality || !landedCost) continue;

        const spread = retailReality - (landedCost + RECON_BUFFER + TRANSPORT);
        if (spread <= minGap) continue;

        // UNICORN: AI market value is also above what we'd pay (confirms intrinsic premium)
        const aiValue = lead.marketValue;
        const wholesaleFloor = landedCost;
        const isUnicorn = !!(aiValue && aiValue > wholesaleFloor);

        tagged.push({
          id: lead.id,
          title: lead.title,
          year: lead.year,
          make: lead.make,
          model: lead.model,
          vin: lead.vin,
          mileage: lead.mileage,
          source: lead.source,
          sellerPhone: lead.sellerPhone,
          sellerName: lead.sellerName,
          pipelineStatus: lead.pipelineStatus,
          estimateLow: lead.estimateLow,
          estimateHigh: lead.estimateHigh,
          adjMmrManual: lead.adjMmrManual,
          marketValue: lead.marketValue,
          retailCeiling: lead.retailCeiling,
          createdAt: lead.createdAt,
          spread,
          retailReality,
          landedCost,
          reconBuffer: RECON_BUFFER,
          transport: TRANSPORT,
          tag: isUnicorn ? "UNICORN" : "GOLDEN_GAP",
        });
      }

      tagged.sort((a, b) => b.spread - a.spread);
      res.json({ leads: tagged, minGap, count: tagged.length });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // ─── Image Proxy (bypass hotlink protection on scraped listing images) ────────
  app.get("/api/proxy-image", async (req: Request, res: Response) => {
    const rawUrl = req.query.url as string | undefined;
    if (!rawUrl) return res.status(400).send("Missing url parameter");

    let targetUrl: string;
    try {
      targetUrl = decodeURIComponent(rawUrl);
      new URL(targetUrl); // validate
    } catch {
      return res.status(400).send("Invalid URL");
    }

    try {
      const origin = new URL(targetUrl).origin;
      const fetchRes = await fetch(targetUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          "Accept-Encoding": "gzip, deflate, br",
          "Referer": origin + "/",
          "sec-fetch-dest": "image",
          "sec-fetch-mode": "no-cors",
          "sec-fetch-site": "same-site",
        },
      });

      if (!fetchRes.ok) {
        return res.status(fetchRes.status).send(`Upstream error: ${fetchRes.status}`);
      }

      const contentType = fetchRes.headers.get("content-type") || "image/jpeg";
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");

      const buffer = await fetchRes.arrayBuffer();
      res.send(Buffer.from(buffer));
    } catch (err: any) {
      res.status(502).send(`Proxy error: ${err.message}`);
    }
  });

  app.get("/api/dashboard/data", async (_req: Request, res: Response) => {
    try {
      const allScrapes = await storage.getScrapes();

      const streetLeads: any[] = [];
      const auctionLeads: any[] = [];
      const valuationLeads: any[] = [];

      for (const scrape of allScrapes) {
        const leads = await storage.getLeadsByScrapeId(scrape.id);
        for (const lead of leads) {
          if (lead.pipelineStatus === "Triage") continue;
          const entry = {
            id: lead.id,
            scrapeId: lead.scrapeId,
            title: lead.title,
            year: lead.year,
            make: lead.make,
            model: lead.model,
            trim: lead.trim,
            vin: lead.vin,
            mileage: lead.mileage,
            price: lead.price,
            source: lead.source,
            pipelineStatus: lead.pipelineStatus,
            estimateHigh: lead.estimateHigh,
            estimateLow: lead.estimateLow,
            marketValue: lead.marketValue,
            retailCeiling: lead.retailCeiling,
            adjMmrManual: lead.adjMmrManual,
            sellerName: lead.sellerName,
            sellerPhone: lead.sellerPhone,
            isHot: lead.isHot,
            imageUrl: lead.imageUrl,
            listingPhotos: lead.listingPhotos,
            createdAt: lead.createdAt,
            sentinelAddedAt: lead.sentinelAddedAt ? new Date(lead.sentinelAddedAt).toISOString() : null,
            url: lead.url ?? null,
            location: lead.dealerName ?? null,
            dealerName: lead.dealerName ?? null,
            aiReasoning: lead.aiReasoning ?? null,
            valuationTier: lead.valuationTier ?? null,
          };
          if (lead.source === "street") {
            streetLeads.push(entry);
          } else if (lead.source === "hibid" || lead.source === "auction") {
            auctionLeads.push(entry);
          } else if (lead.source === "appraisal") {
            valuationLeads.push(entry);
          } else {
            streetLeads.push(entry);
          }
        }
      }

      const auctionComps = await storage.getRecentAuctionComps?.() || [];

      // Combine all leads into single array
      // Command Center expects { leads, generated_at }
      const allLeads = [
        ...streetLeads,
        ...auctionLeads,
        ...valuationLeads,
      ];

      res.json({
        leads:        allLeads,
        streetLeads,
        auctionLeads,
        valuationLeads,
        auctionComps,
        generated_at: new Date().toISOString(),
        generatedAt:  new Date().toISOString(),
      });
    } catch (error: any) {
      log(`Dashboard data error: ${error.message}`, "dashboard");
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/search/initiate", async (req: Request, res: Response) => {
    try {
      const { location, radius, sources } = req.body;
      if (!location || typeof location !== "string") {
        return res.status(400).json({ message: "Location is required" });
      }
      if (!process.env.APIFY_API_TOKEN) {
        return res.status(400).json({ message: "APIFY_API_TOKEN is not configured. Add it as a secret to enable scraping." });
      }
      const rad = parseInt(radius) || 50;
      const requestedSources: string[] = Array.isArray(sources) && sources.length > 0
        ? sources
        : ["craigslist", "facebook", "offerup"];
      const sourcesStr = requestedSources.join(",");

      const scrape = await storage.createScrape({
        targetArea: location,
        searchRadius: rad,
        performedBy: "sentinel",
        status: "running",
        hotLeadsFound: 0,
        totalListings: 0,
        sources: sourcesStr,
      });

      log(`Sentinel launching scrape ${scrape.id}: ${location} [${sourcesStr}]`, "sentinel");

      broadcastToClients({
        type: "scrape_update",
        scrapeId: scrape.id,
        message: `Sentinel scanning ${location} (${rad} mi radius)...`,
        logType: "searching",
        status: "running",
      });

      runDirectApifyScrape(scrape.id, location, rad, requestedSources);

      res.json({
        success: true,
        scrapeId: scrape.id,
        stored: 0,
        raw_items: 0,
        targets: [location],
        message: `Scrape launched for ${location}. Results will appear in the feed as they come in.`,
      });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/search/transport-quote", async (req: Request, res: Response) => {
    try {
      const { location } = req.body;
      if (!location || typeof location !== "string") {
        return res.status(400).json({ message: "Location is required" });
      }
      const { execFileSync } = await import("child_process");
      const script = `import json,sys; from search.search_module import calculate_transport_for_lead; print(json.dumps(calculate_transport_for_lead(sys.argv[1]), default=str))`;
      const json = execFileSync("python3", ["-c", script, location], {
        encoding: "utf-8",
        timeout: 30000,
      });
      res.json(JSON.parse(json));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/acquisition-costs", async (req: Request, res: Response) => {
    try {
      const { purchasePrice, isDealerRep, dealerTransactionFee } = req.body;
      if (purchasePrice == null || typeof purchasePrice !== "number" || purchasePrice <= 0) {
        return res.status(400).json({ message: "Valid purchasePrice is required" });
      }
      if (dealerTransactionFee != null && (typeof dealerTransactionFee !== "number" || dealerTransactionFee < 0 || dealerTransactionFee > 10000)) {
        return res.status(400).json({ message: "dealerTransactionFee must be between 0 and 10000" });
      }
      const { execFileSync } = await import("child_process");
      const isDR = isDealerRep ? "True" : "False";
      const fee = dealerTransactionFee != null ? String(dealerTransactionFee) : "None";
      const script = `import json,sys; from intelligence_layers.finance_engine import calculate_acquisition_costs; print(json.dumps(calculate_acquisition_costs(float(sys.argv[1]), is_dealer_rep=(sys.argv[2]=="True"), dealer_transaction_fee=float(sys.argv[3]) if sys.argv[3]!="None" else None), default=str))`;
      const json = execFileSync("python3", ["-c", script, String(purchasePrice), isDR, fee], {
        encoding: "utf-8",
        timeout: 10000,
      });
      res.json(JSON.parse(json));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/vin-scan", async (req: Request, res: Response) => {
    try {
      const { vin } = req.body;
      if (!vin || typeof vin !== "string") {
        return res.status(400).json({ message: "VIN is required" });
      }
      const sanitized = vin.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "").slice(0, 17);
      if (sanitized.length !== 17) {
        return res.status(400).json({ message: "VIN must be exactly 17 valid characters" });
      }
      const { execFileSync } = await import("child_process");
      const script = `import json,sys; from search.vin_scanner import scan_vin_text; print(json.dumps(scan_vin_text(sys.argv[1], quiet=True), default=str))`;
      const json = execFileSync("python3", ["-c", script, sanitized], {
        encoding: "utf-8",
        timeout: 120000,
      });
      res.json(JSON.parse(json));
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/dealer-profiles", async (_req: Request, res: Response) => {
    try {
      const profiles = await storage.getDealerProfiles();
      res.json(profiles);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/dealer-profiles/active", async (_req: Request, res: Response) => {
    try {
      const profile = await storage.getActiveDealerProfile();
      res.json(profile || null);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/dealer-profiles", async (req: Request, res: Response) => {
    try {
      const parsed = insertDealerProfileSchema.parse(req.body);
      if (parsed.isActive) {
        await storage.setActiveDealerProfile(-1);
      }
      const profile = await storage.createDealerProfile(parsed);
      res.json(profile);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: error.errors.map((e: any) => e.message).join(", ") });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/dealer-profiles/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const partial = insertDealerProfileSchema.partial().parse(req.body);
      const profile = await storage.updateDealerProfile(id, partial);
      if (!profile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      res.json(profile);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: error.errors.map((e: any) => e.message).join(", ") });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.put("/api/dealer-profiles/:id/activate", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await storage.setActiveDealerProfile(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.delete("/api/dealer-profiles/:id", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteDealerProfile(id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/paperwork/:leadType/:leadId", async (req: Request, res: Response) => {
    try {
      const { leadId, leadType } = req.params;
      const id = parseInt(leadId);
      if (isNaN(id)) {
        return res.status(400).json({ message: "Invalid lead ID" });
      }
      const validTypes = ["regular", "classic"];
      const lt = validTypes.includes(leadType) ? leadType : "regular";
      const { execFileSync } = await import("child_process");
      const script = `import sys,base64; from intelligence_layers.paperwork_service import generate_paperwork_zip; data=generate_paperwork_zip(int(sys.argv[1]),sys.argv[2]); print(base64.b64encode(data).decode() if data else "")`;
      const b64 = execFileSync("python3", ["-c", script, String(id), lt], {
        encoding: "utf-8",
        timeout: 30000,
      }).trim();
      if (!b64) {
        return res.status(404).json({ message: "Lead not found or paperwork generation failed" });
      }
      const zipBuf = Buffer.from(b64, "base64");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="paperwork_lead_${id}.zip"`);
      res.send(zipBuf);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/retail-estimates/bulk", async (req: Request, res: Response) => {
    try {
      const vinsParam = req.query.vins as string;
      if (!vinsParam) {
        return res.json([]);
      }
      const vins = vinsParam.split(",").map(v => v.trim().toUpperCase()).filter(Boolean);
      const estimates = await storage.getRetailEstimatesByVins(vins);
      res.json(estimates);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/retail-estimates/:vin", async (req: Request, res: Response) => {
    try {
      const vin = req.params.vin.toUpperCase();
      const estimates = await storage.getRetailEstimatesByVin(vin);
      res.json(estimates);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/retail-estimates/check", async (req: Request, res: Response) => {
    try {
      const checkSchema = z.object({
        vin: z.string().min(1),
        leadId: z.number().int().positive().optional().nullable(),
        title: z.string().optional().nullable(),
        mileage: z.number().int().min(0).max(999999).optional().nullable(),
      });
      const parsed_body = checkSchema.parse(req.body);
      const sanitized = parsed_body.vin.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "").slice(0, 17);
      if (sanitized.length < 11) {
        return res.status(400).json({ message: "VIN too short" });
      }

      const { execFile } = await import("child_process");
      const { promisify } = await import("util");
      const execFileAsync = promisify(execFile);
      const script = `
import json, sys
from scrapers.retail_checker import get_retail_value
r = get_retail_value(
    vin=sys.argv[1],
    mileage=int(sys.argv[2]) if sys.argv[2] != 'None' else None,
    title=sys.argv[3] if sys.argv[3] != 'None' else None,
    quiet=True
)
print(json.dumps(r, default=str))
`;
      const { stdout } = await execFileAsync("python3", [
        "-c", script,
        sanitized,
        parsed_body.mileage ? String(parsed_body.mileage) : "None",
        parsed_body.title || "None",
      ], { encoding: "utf-8", timeout: 180000 });
      const result = stdout.trim();

      const parsed = JSON.parse(result);

      if (parsed.retail_price != null) {
        await storage.createRetailEstimate({
          leadId: parsed_body.leadId || null,
          vin: sanitized,
          source: parsed.source || "unknown",
          retailPrice: parsed.retail_price,
          retailLow: parsed.retail_low || null,
          retailHigh: parsed.retail_high || null,
          matchType: parsed.match_type || null,
          compsCount: parsed.comps_count || null,
          method: parsed.method || null,
          error: null,
        });
      } else {
        await storage.createRetailEstimate({
          leadId: parsed_body.leadId || null,
          vin: sanitized,
          source: parsed.source || "none",
          retailPrice: null,
          retailLow: null,
          retailHigh: null,
          matchType: parsed.match_type || "failed",
          compsCount: null,
          method: null,
          error: parsed.error || "Lookup failed",
        });
      }

      res.json(parsed);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/msrp-lookup", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        vin: z.string().optional(),
        year: z.number().int().min(1990).max(2030),
        make: z.string().min(1),
        model: z.string().min(1),
        trim: z.string().optional(),
      });
      const body = schema.parse(req.body);

      const { readFileSync, existsSync } = await import("fs");
      const { resolve } = await import("path");
      const msrpPathPrimary = resolve(process.cwd(), "server", "msrp_reference.json");
      const msrpPathFallback = resolve(import.meta.dirname || __dirname, "msrp_reference.json");
      const msrpPath = existsSync(msrpPathPrimary) ? msrpPathPrimary : msrpPathFallback;
      const db: Record<string, Record<string, Record<string, number>>> = JSON.parse(readFileSync(msrpPath, "utf-8"));

      const makeKey = body.make.toLowerCase().trim();
      const modelKey = body.model.toLowerCase().trim();
      const yearStr = String(body.year);

      let msrp: number | null = null;
      let source = "";

      const makeData = db[makeKey];
      if (makeData) {
        const exactModel = makeData[modelKey];
        if (exactModel && exactModel[yearStr]) {
          msrp = exactModel[yearStr];
          source = "Local Database";
        } else {
          for (const [mKey, mData] of Object.entries(makeData)) {
            if (modelKey.includes(mKey) || mKey.includes(modelKey)) {
              if (mData[yearStr]) {
                msrp = mData[yearStr];
                source = "Local Database (fuzzy match)";
                break;
              }
            }
          }
        }
      }

      if (!msrp) {
        try {
          const serpKey = process.env.SERPAPI_KEY;
          if (serpKey) {
            const { execFile } = await import("child_process");
            const { resolve: resolvePath } = await import("path");
            const scraperPath = resolvePath(process.cwd(), "scrapers", "google_msrp_scraper.py");
            const args = [scraperPath, String(body.year), body.make, body.model];
            if (body.trim) args.push(body.trim);
            const output = await new Promise<string>((resolve, reject) => {
              const proc = execFile("python3", args, { timeout: 20000 }, (err, stdout, stderr) => {
                if (err) return reject(err);
                resolve(stdout || "");
              });
            });
            const googleResult = JSON.parse(output.trim());
            if (googleResult.msrp && typeof googleResult.msrp === "number" && googleResult.msrp > 0) {
              msrp = Math.round(googleResult.msrp);
              source = googleResult.source || "Google Search";
              log(`MSRP Google lookup found: $${msrp} for ${body.year} ${body.make} ${body.model}`, "msrp");
            }
          }
        } catch (googleErr: any) {
          log(`MSRP Google lookup failed: ${googleErr.message || googleErr}`, "msrp");
        }
      }

      if (!msrp) {
        try {
          const openaiKey = process.env.OPENAI_API_KEY;
          if (openaiKey) {
            const trimStr = body.trim ? ` ${body.trim}` : "";
            const prompt = `What was the original base MSRP (manufacturer's suggested retail price when new) for a ${body.year} ${body.make} ${body.model}${trimStr} in US dollars? Reply with ONLY a JSON object: {"msrp": <number>, "confidence": "high"|"medium"|"low"}. No explanation.`;
            const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
              body: JSON.stringify({
                model: "gpt-4o-mini",
                messages: [{ role: "user", content: prompt }],
                temperature: 0.1,
                max_tokens: 100,
              }),
            });
            if (aiRes.ok) {
              const aiData = await aiRes.json();
              const content = aiData.choices?.[0]?.message?.content?.trim() || "";
              const jsonMatch = content.match(/\{[\s\S]*\}/);
              if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                if (parsed.msrp && typeof parsed.msrp === "number" && parsed.msrp > 0) {
                  msrp = Math.round(parsed.msrp);
                  source = `AI Estimate (${parsed.confidence || "medium"} confidence)`;
                }
              }
            }
          }
        } catch (aiErr) {
          log(`MSRP AI lookup failed: ${aiErr}`, "msrp");
        }
      }

      if (msrp) {
        res.json({ msrp, source, year: body.year, make: body.make, model: body.model });
      } else {
        res.json({ msrp: null, source: "not_found", year: body.year, make: body.make, model: body.model });
      }
    } catch (err: any) {
      log(`MSRP lookup error: ${err.message}`, "msrp");
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/reliability-scout", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        year: z.number().int().min(1900).max(2030),
        make: z.string().min(1),
        model: z.string().min(1),
        vin: z.string().optional(),
      });
      const body = schema.parse(req.body);

      type IssueItem = { title: string; description: string; estimatedCost: number };
      type CategoryGroup = { category: string; issues: IssueItem[] };

      let categories: CategoryGroup[] = [];
      let issueSource = "none";
      let status: "ok" | "partial" | "unavailable" = "ok";

      const aiPrompt = `List the common problems for a ${body.year} ${body.make} ${body.model}. Return ONLY a JSON array — no markdown, no code fences, no extra text. Each element: {"category":"Engine & Performance","issues":[{"title":"Oil Leaks","description":"Valve cover gaskets are a frequent issue, often leading to oil burning and smells.","estimatedCost":800}]}. Categories to use (only include ones with known issues): Engine & Performance, Transmission, Electrical & Sensors, Suspension & Steering, Brakes, Cooling & Climate, Interior & Exterior. Each issue: short 2-4 word title, then 1 concise sentence description of the specific problem for this exact year/make/model. estimatedCost = typical repair cost USD.`;

      // Step 1: Gather raw search context from SerpAPI
      let rawContext = "";
      try {
        const serpKey = process.env.SERPAPI_KEY;
        if (serpKey) {
          const { execFile } = await import("child_process");
          const { resolve: resolvePath } = await import("path");
          const scraperPath = resolvePath(process.cwd(), "scrapers", "reliability_scout.py");
          const output = await new Promise<string>((resolve, reject) => {
            execFile("python3", [scraperPath, String(body.year), body.make, body.model], { timeout: 25000 }, (err, stdout) => {
              if (err) return reject(err);
              resolve(stdout || "");
            });
          });
          const parsed = JSON.parse(output.trim());
          if (parsed.raw_snippets && Array.isArray(parsed.raw_snippets) && parsed.raw_snippets.length > 0) {
            rawContext = parsed.raw_snippets.join("\n").slice(0, 3000);
          }
        }
      } catch (scoutErr: any) {
        log(`Reliability scout scraper failed: ${scoutErr.message || scoutErr}`, "reliability");
      }

      // Step 2: Use OpenAI to produce clean categorized output
      if (process.env.OPENAI_API_KEY) {
        try {
          const systemMsg = "You are a vehicle reliability expert who produces structured JSON reports. Return ONLY valid JSON arrays, no markdown fences, no commentary.";
          const userMsg = rawContext
            ? `Here is real search data about ${body.year} ${body.make} ${body.model} problems:\n\n${rawContext}\n\nBased on this data, ${aiPrompt}`
            : aiPrompt;

          const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.OPENAI_API_KEY}` },
            body: JSON.stringify({
              model: "gpt-4o-mini",
              temperature: 0.2,
              max_tokens: 1500,
              messages: [
                { role: "system", content: systemMsg },
                { role: "user", content: userMsg },
              ],
            }),
          });
          if (openaiRes.ok) {
            const aiData = await openaiRes.json() as any;
            const content = (aiData.choices?.[0]?.message?.content || "").trim();
            const jsonStr = content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
            const jsonMatch = jsonStr.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (Array.isArray(parsed) && parsed.length > 0) {
                categories = parsed.map((cat: any) => ({
                  category: cat.category || "General",
                  issues: (cat.issues || []).slice(0, 5).map((i: any) => ({
                    title: i.title || "Issue",
                    description: i.description || "",
                    estimatedCost: typeof i.estimatedCost === "number" ? i.estimatedCost : 500,
                  })),
                })).filter((c: CategoryGroup) => c.issues.length > 0);
                issueSource = rawContext ? "Google + AI" : "AI Analysis";
                status = "ok";
              }
            }
          }
        } catch (aiErr: any) {
          log(`Reliability scout AI failed: ${aiErr.message || aiErr}`, "reliability");
        }
      }

      // Step 3: NHTSA complaints fallback if no AI results
      if (categories.length === 0) {
        try {
          const complaintsRes = await fetch(
            `https://api.nhtsa.gov/complaints/complaintsByVehicle?make=${encodeURIComponent(body.make)}&model=${encodeURIComponent(body.model)}&modelYear=${body.year}`
          );
          if (complaintsRes.ok) {
            const cData = await complaintsRes.json() as any;
            if (cData.results && Array.isArray(cData.results) && cData.results.length > 0) {
              const componentCounts: Record<string, { count: number; samples: string[] }> = {};
              for (const c of cData.results) {
                const comp = (c.components || "UNKNOWN").split(":")[0].trim();
                if (!componentCounts[comp]) componentCounts[comp] = { count: 0, samples: [] };
                componentCounts[comp].count++;
                if (componentCounts[comp].samples.length < 2 && c.summary) {
                  componentCounts[comp].samples.push(c.summary.slice(0, 200));
                }
              }

              const catMap: Record<string, string> = {
                "ENGINE": "Engine & Performance", "POWER TRAIN": "Transmission",
                "ELECTRICAL SYSTEM": "Electrical & Sensors", "AIR BAGS": "Electrical & Sensors",
                "SERVICE BRAKES": "Brakes", "STEERING": "Suspension & Steering",
                "FUEL SYSTEM": "Engine & Performance", "SUSPENSION": "Suspension & Steering",
                "SEATS": "Interior & Exterior", "EXTERIOR LIGHTING": "Electrical & Sensors",
                "VISIBILITY": "Interior & Exterior",
              };
              const costMap: Record<string, number> = {
                "ENGINE": 2500, "POWER TRAIN": 3000, "ELECTRICAL SYSTEM": 800,
                "AIR BAGS": 800, "SERVICE BRAKES": 600, "STEERING": 900,
                "FUEL SYSTEM": 650, "SUSPENSION": 800,
              };

              const catGroups: Record<string, IssueItem[]> = {};
              const sorted = Object.entries(componentCounts).sort((a, b) => b[1].count - a[1].count).slice(0, 8);

              for (const [comp, data] of sorted) {
                const catName = catMap[comp] || "General";
                if (!catGroups[catName]) catGroups[catName] = [];
                catGroups[catName].push({
                  title: `${comp.charAt(0)}${comp.slice(1).toLowerCase()}`,
                  description: `${data.count} NHTSA complaint${data.count > 1 ? "s" : ""} filed. ${data.samples[0]?.slice(0, 150) || ""}`,
                  estimatedCost: costMap[comp] || 500,
                });
              }

              for (const cn of ["Engine & Performance", "Transmission", "Electrical & Sensors", "Suspension & Steering", "Brakes", "Interior & Exterior", "General"]) {
                if (catGroups[cn]) categories.push({ category: cn, issues: catGroups[cn] });
              }
              issueSource = "NHTSA Complaints";
              status = categories.length > 0 ? "partial" : "unavailable";
            }
          }
        } catch (nhtsaErr: any) {
          log(`NHTSA complaints fallback failed: ${nhtsaErr.message || nhtsaErr}`, "reliability");
          status = "unavailable";
        }
      }

      let recalls: Array<{ campaignNumber: string; component: string; summary: string; consequence: string; remedy: string }> = [];
      try {
        const recallRes = await fetch(
          `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(body.make)}&model=${encodeURIComponent(body.model)}&modelYear=${body.year}`
        );
        if (recallRes.ok) {
          const recallData = await recallRes.json() as any;
          if (recallData.results && Array.isArray(recallData.results)) {
            recalls = recallData.results.slice(0, 10).map((r: any) => ({
              campaignNumber: r.NHTSACampaignNumber || "",
              component: r.Component || "",
              summary: r.Summary || "",
              consequence: r.Consequence || "",
              remedy: r.Remedy || "",
            }));
          }
        }
      } catch (recallErr: any) {
        log(`NHTSA recall check failed: ${recallErr.message || recallErr}`, "reliability");
      }

      res.json({ categories, issueSource, recalls, recallCount: recalls.length, status });
    } catch (err: any) {
      log(`Reliability scout error: ${err.message}`, "reliability");
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/regional-saturation", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        modelString: z.string().min(1),
      });
      const body = schema.parse(req.body);

      const serpKey = process.env.SERPAPI_KEY;
      if (!serpKey) {
        res.json({ cities: [], warnings: [], error: "SERPAPI_KEY not configured" });
        return;
      }

      const { execFile } = await import("child_process");
      const { promisify } = await import("util");
      const execFileAsync = promisify(execFile);
      const { resolve: resolvePath } = await import("path");
      const scraperPath = resolvePath(process.cwd(), "scrapers", "serp_market_scout.py");

      const { stdout } = await execFileAsync("python3", [scraperPath, "saturation", body.modelString], {
        timeout: 60000,
        env: { ...process.env },
      });

      const result = JSON.parse(stdout.trim());
      log(`Regional saturation for "${body.modelString}": ${JSON.stringify(result.cities?.map((c: any) => `${c.city}:${c.count}`))}`, "saturation");
      res.json(result);
    } catch (error: any) {
      log(`Regional saturation error: ${error.message}`, "saturation");
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/vin-ocr", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        image: z.string().min(100),
      });
      const body = schema.parse(req.body);

      const openaiKey = process.env.OPENAI_API_KEY;
      if (!openaiKey) {
        res.status(500).json({ error: "OpenAI API key not configured" });
        return;
      }

      const OpenAI = (await import("openai")).default;
      const openai = new OpenAI({ apiKey: openaiKey });

      let imageUrl = body.image;
      if (!imageUrl.startsWith("data:")) {
        imageUrl = `data:image/jpeg;base64,${imageUrl}`;
      }

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "You are a VIN (Vehicle Identification Number) reader. Extract the VIN from the image. A VIN is exactly 17 characters, using digits 0-9 and uppercase letters A-H, J-N, P, R-Z (letters I, O, Q are never used). Look for the VIN printed as text, stamped on metal, on a barcode label, on a dashboard plate, or on a door jamb sticker. Return ONLY the 17-character VIN with no other text. If you cannot find a valid VIN, respond with exactly: NO_VIN_FOUND",
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Read the VIN from this image. Return only the 17-character VIN, nothing else.",
              },
              {
                type: "image_url",
                image_url: { url: imageUrl, detail: "high" },
              },
            ],
          },
        ],
        max_tokens: 50,
        temperature: 0,
      });

      const rawResult = response.choices[0]?.message?.content?.trim() || "";
      log(`VIN OCR raw result: "${rawResult}"`, "ocr");

      const cleaned = rawResult.replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();

      if (cleaned.length === 17 && /^[A-HJ-NPR-Z0-9]{17}$/.test(cleaned)) {
        log(`VIN OCR success: ${cleaned}`, "ocr");
        res.json({ vin: cleaned, raw: rawResult });
      } else {
        for (let i = 0; i <= cleaned.length - 17; i++) {
          const sub = cleaned.substring(i, i + 17);
          if (/^[A-HJ-NPR-Z0-9]{17}$/.test(sub)) {
            log(`VIN OCR extracted from longer string: ${sub}`, "ocr");
            res.json({ vin: sub, raw: rawResult });
            return;
          }
        }
        log(`VIN OCR could not find valid VIN. Raw: "${rawResult}"`, "ocr");
        res.json({ vin: null, raw: rawResult, error: "Could not identify a valid VIN in the image. Try getting closer or adjusting the angle." });
      }
    } catch (error: any) {
      log(`VIN OCR error: ${error.message}`, "ocr");
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/appraisal-report/pdf", async (req: Request, res: Response) => {
    try {
      const reportSchema = z.object({
        vin: z.string().default(""),
        year: z.union([z.string(), z.number()]).default(""),
        make: z.string().default(""),
        model: z.string().default(""),
        trim: z.string().default(""),
        bodyStyle: z.string().default(""),
        driveType: z.string().default(""),
        mileage: z.number().default(0),
        conditionGrade: z.number().default(3),
        msrp: z.number().default(0),
        wholesale: z.number().default(0),
        privateParty: z.number().default(0),
        dealerRetail: z.number().default(0),
        adjMmr: z.number().default(0),
        landedCost: z.number().default(0),
        netProfit: z.number().nullable().default(null),
        marketBuffer: z.number().nullable().default(null),
        maxBid: z.number().nullable().default(null),
        dataConfidence: z.string().default("LOW"),
        velocityScore: z.number().nullable().default(null),
        exitStrategy: z.string().nullable().default(null),
        strategyColor: z.string().nullable().default(null),
        strategyLabel: z.string().nullable().default(null),
        daysToBreakeven: z.number().nullable().default(null),
        depreciationTable: z.array(z.object({
          yearLabel: z.string(),
          wholesaleFloor: z.number(),
          retailReality: z.number(),
          intrinsicAI: z.number(),
          retainedPct: z.number(),
        })).default([]),
      });
      const validatedData = reportSchema.parse(req.body);

      const { resolve: resolvePath } = await import("path");
      const scraperPath = resolvePath(process.cwd(), "scrapers", "report_generator.py");
      const inputData = JSON.stringify(validatedData);

      const { spawn } = await import("child_process");
      let result = "";
      await new Promise<void>((resolve, reject) => {
        const proc = spawn("python3", [scraperPath, "pdf"], {
          env: { ...process.env },
        });
        proc.stdin.write(inputData);
        proc.stdin.end();
        proc.stdout.on("data", (d: Buffer) => { result += d.toString(); });
        proc.stderr.on("data", (d: Buffer) => { log(`PDF gen stderr: ${d.toString()}`, "report"); });
        proc.on("close", (code: number) => {
          if (code === 0) resolve();
          else reject(new Error(`PDF generation exited with code ${code}`));
        });
        proc.on("error", reject);
        setTimeout(() => reject(new Error("PDF generation timed out")), 30000);
      });

      const parsed = JSON.parse(result.trim());
      if (parsed.error) {
        res.status(500).json({ error: parsed.error });
        return;
      }

      const pdfBuffer = Buffer.from(parsed.pdf_base64, "base64");
      const vehicle = [req.body.year, req.body.make, req.body.model].filter(Boolean).join("_");
      const filename = `Sentinel_Appraisal_${vehicle || "Report"}.pdf`;

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Length", pdfBuffer.length);
      res.send(pdfBuffer);
    } catch (error: any) {
      log(`PDF report error: ${error.message}`, "report");
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/appraisal-report/sms", async (req: Request, res: Response) => {
    try {
      const schema = z.object({
        phoneNumber: z.string().min(10),
        reportData: z.object({
          year: z.union([z.string(), z.number()]).default(""),
          make: z.string().default(""),
          model: z.string().default(""),
          trim: z.string().default(""),
          msrp: z.number().default(0),
          adjMmr: z.number().default(0),
          strategyLabel: z.string().nullable().default(null),
          exitStrategy: z.string().nullable().default(null),
        }).passthrough(),
      });
      const body = schema.parse(req.body);

      const { resolve: resolvePath } = await import("path");
      const scraperPath = resolvePath(process.cwd(), "scrapers", "report_generator.py");

      const inputData = JSON.stringify(body.reportData);
      const { spawn: spawnSms } = await import("child_process");
      let result = "";
      await new Promise<void>((resolve, reject) => {
        const proc = spawnSms("python3", [scraperPath, "sms"], {
          env: { ...process.env },
        });
        proc.stdin.write(inputData);
        proc.stdin.end();
        proc.stdout.on("data", (d: Buffer) => { result += d.toString(); });
        proc.on("close", (code: number) => {
          if (code === 0) resolve();
          else reject(new Error(`SMS gen exited with code ${code}`));
        });
        proc.on("error", reject);
        setTimeout(() => reject(new Error("SMS generation timed out")), 10000);
      });

      const parsed = JSON.parse(result.trim());
      const message = parsed.message;

      const { sendSms } = await import("./sms");
      const smsResult = await sendSms(body.phoneNumber, message);

      log(`Appraisal SMS sent to ${smsResult.to} from ${smsResult.from} | SID=${smsResult.sid} status=${smsResult.status}`, "report");
      res.json({ success: true, message, sid: smsResult.sid, status: smsResult.status });
    } catch (error: any) {
      log(`Appraisal SMS error: ${error.message}`, "report");
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/sms/status/:sid", async (req: Request, res: Response) => {
    try {
      const { checkSmsStatus } = await import("./sms");
      const result = await checkSmsStatus(req.params.sid);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/market-intel", async (req: Request, res: Response) => {
    try {
      const marketSchema = z.object({
        make: z.string().min(1),
        model: z.string().min(1),
        year: z.number().int().min(1900).max(2030),
        leadId: z.number().int().positive().optional(),
        zipCode: z.string().default("33838"),
        radius: z.number().int().min(10).max(500).default(100),
      });
      const body = marketSchema.parse(req.body);

      const { execFile } = await import("child_process");
      const { promisify } = await import("util");
      const execFileAsync = promisify(execFile);

      const script = `
import json, sys
from scrapers.apify_connector import get_cars_dot_com_market
r = get_cars_dot_com_market(
    make=sys.argv[1],
    model=sys.argv[2],
    year=int(sys.argv[3]),
    zip_code=sys.argv[4],
    radius=int(sys.argv[5]),
    quiet=True
)
print(json.dumps(r, default=str))
`;
      const { stdout, stderr } = await execFileAsync("python3", [
        "-c", script,
        body.make,
        body.model,
        String(body.year),
        body.zipCode,
        String(body.radius),
      ], { encoding: "utf-8", timeout: 180000 });

      const lines = stdout.trim().split("\n");
      const jsonLine = lines[lines.length - 1];
      let parsed: any;
      try {
        parsed = JSON.parse(jsonLine);
      } catch (_e) {
        return res.status(500).json({ message: "Invalid response from market scanner", detail: stderr || stdout });
      }

      if (body.leadId && parsed.retail_ceiling != null) {
        await storage.updateLead(body.leadId, {
          retailCeiling: parsed.retail_ceiling,
          liquidityScore: parsed.liquidity_score,
        } as any);
        try {
          const { Pool } = await import("pg");
          const pool = new Pool({ connectionString: process.env.DATABASE_URL });
          await pool.query(
            "UPDATE intelligence_results SET retail_ceiling = $1, liquidity_score = $2 WHERE lead_id = $3",
            [parsed.retail_ceiling, parsed.liquidity_score, body.leadId]
          );
          await pool.end();
        } catch (_e) {}
      }

      res.json(parsed);
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: "Invalid request", errors: error.errors });
      }
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/appraisal/push-to-pipeline", async (req: Request, res: Response) => {
    try {
      const pushSchema = z.object({
        vin: z.string().optional().nullable(),
        year: z.number().int().min(1900).max(2030).optional().nullable(),
        make: z.string().optional().nullable(),
        model: z.string().optional().nullable(),
        trim: z.string().optional().nullable(),
        mileage: z.number().int().min(0).optional().nullable(),
        bodyStyle: z.string().optional().nullable(),
        engine: z.string().optional().nullable(),
        transmission: z.string().optional().nullable(),
        driveType: z.string().optional().nullable(),
        fuelType: z.string().optional().nullable(),
        conditionGrade: z.number().min(1).max(5).optional().nullable(),
        wholesaleValue: z.number().optional().nullable(),
        retailValue: z.number().optional().nullable(),
        adjMmr: z.number().optional().nullable(),
        mmrConditionGrade: z.number().min(1).max(5).optional().nullable(),
        bidPrice: z.number().optional().nullable(),
        transportCost: z.number().optional().nullable(),
        dealerRepFee: z.number().optional().nullable(),
        carvanaOffer: z.number().optional().nullable(),
        carmaxOffer: z.number().optional().nullable(),
        landedCost: z.number().optional().nullable(),
        netProfit: z.number().optional().nullable(),
        marketBuffer: z.number().optional().nullable(),
        visionNotes: z.string().optional().nullable(),
        manualModelMatch: z.boolean().optional(),
      });
      const body = pushSchema.parse(req.body);
      const title = [body.year, body.make, body.model, body.trim].filter(Boolean).join(" ") || "Appraisal Lead";

      let scrapeId: number;
      const { Pool } = await import("pg");
      const scrapePool = new Pool({ connectionString: process.env.DATABASE_URL });
      const existing = await scrapePool.query("SELECT id FROM scrapes WHERE sources = 'appraisal' LIMIT 1");
      if (existing.rows.length > 0) {
        scrapeId = existing.rows[0].id;
      } else {
        const ins = await scrapePool.query(
          "INSERT INTO scrapes (target_area, search_radius, sources, status) VALUES ('Appraisal Tool', 0, 'appraisal', 'completed') RETURNING id"
        );
        scrapeId = ins.rows[0].id;
      }
      await scrapePool.end();

      const leadData: any = {
        scrapeId,
        title,
        price: body.bidPrice || null,
        mileage: body.mileage || null,
        year: body.year || null,
        make: body.make || null,
        model: body.model || null,
        trim: body.trim || null,
        vin: body.vin || null,
        engine: body.engine || null,
        transmission: body.transmission || null,
        driveType: body.driveType || null,
        fuelType: body.fuelType || null,
        source: "appraisal",
        isHot: 0,
        pipelineStatus: "New",
        marketValue: body.wholesaleValue ? Math.round(body.wholesaleValue) : null,
        adjMmrManual: body.adjMmr ? Math.round(body.adjMmr) : null,
        mmrConditionGrade: body.mmrConditionGrade || null,
        agentStatus: "Completed",
        aiReasoning: body.manualModelMatch ? "Manual model-match (no VIN)" : null,
      };
      const lead = await storage.createLead(leadData);

      const { Pool: IntelPool } = await import("pg");
      const intelPool = new IntelPool({ connectionString: process.env.DATABASE_URL });
      const client = await intelPool.connect();
      let intelWarning: string | null = null;
      try {
        await client.query("BEGIN");
        const bestExit = Math.max(body.carvanaOffer || 0, body.carmaxOffer || 0);
        const landed = body.landedCost || 0;
        const maxBid = body.adjMmr ? body.adjMmr - 1500 : null;

        await client.query(
          `INSERT INTO intelligence_results
            (lead_id, lead_type, title, source, asking_price, base_value, adjusted_mmr,
             max_bid, landed_cost, profit_gap, retail_price, retail_spread, quick_flip,
             buy_score, vision_details, vin, adj_mmr_manual, mmr_condition_grade, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,NOW())`,
          [
            lead.id,
            "regular",
            title,
            body.manualModelMatch ? "appraisal-manual" : "appraisal",
            body.bidPrice || null,
            body.wholesaleValue || null,
            body.adjMmr || body.wholesaleValue || null,
            maxBid,
            landed,
            body.netProfit || null,
            bestExit || null,
            bestExit && landed ? bestExit - landed : null,
            bestExit && landed && (bestExit - landed) >= 2500,
            bestExit && landed ? Math.min(100, Math.max(0, Math.round(((bestExit - landed) / landed) * 100))) : null,
            body.visionNotes ? JSON.stringify({ notes: body.visionNotes, conditionGrade: body.conditionGrade, manualModelMatch: body.manualModelMatch }) : null,
            body.vin || null,
            body.adjMmr ? Math.round(body.adjMmr) : null,
            body.mmrConditionGrade || null,
          ]
        );
        await client.query("COMMIT");
      } catch (intelErr: any) {
        await client.query("ROLLBACK");
        intelWarning = intelErr.message || "Intelligence data insert failed";
      } finally {
        client.release();
        await intelPool.end();
      }

      broadcastToClients({ type: "new_lead", data: { leadId: lead.id, source: "appraisal" } });

      res.json({ success: true, leadId: lead.id, title, intelWarning });
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({ message: "Invalid request", errors: error.errors });
      }
      res.status(500).json({ message: error.message });
    }
  });

  // ========== SELL PAGE (Consumer-facing street lead submission) ==========
  const multerImport = await import("multer");
  const multerLib = multerImport.default;
  const path = await import("path");
  const fs = await import("fs");

  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const leadsMediaDir = path.join(process.cwd(), "public", "leads");
  if (!fs.existsSync(leadsMediaDir)) {
    fs.mkdirSync(leadsMediaDir, { recursive: true });
  }

  const uploadStorage = multerLib.diskStorage({
    destination: (_req: any, _file: any, cb: any) => cb(null, uploadsDir),
    filename: (_req: any, file: any, cb: any) => {
      const ext = path.extname(file.originalname) || ".jpg";
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  });

  const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
  const fileFilter = (_req: any, file: any, cb: any) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only image files (JPEG, PNG, WebP, HEIC) are allowed"), false);
    }
  };
  const upload = multerLib({ storage: uploadStorage, fileFilter, limits: { fileSize: 10 * 1024 * 1024, files: 5 } });

  app.use("/uploads", (await import("express")).default.static(uploadsDir));
  app.use("/leads", (await import("express")).default.static(leadsMediaDir));

  app.post("/api/sell/plate-lookup", async (req: Request, res: Response) => {
    try {
      const { plate, state } = req.body;
      if (!plate || !state) {
        return res.status(400).json({ message: "Plate and state are required" });
      }

      const cleanPlate = String(plate).replace(/[^A-Z0-9]/gi, "").toUpperCase();
      if (cleanPlate.length < 2 || cleanPlate.length > 8) {
        return res.status(400).json({ message: "Invalid plate number" });
      }

      log(`Plate lookup: ${cleanPlate} (${state})`, "sell");

      try {
        const plateApiUrl = `https://platetovin.com/api/convert/${cleanPlate}/${state}`;
        const plateRes = await fetch(plateApiUrl, {
          headers: { "User-Agent": "LeadHunter/1.0", "Accept": "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (plateRes.ok) {
          const plateData = await plateRes.json();
          if (plateData?.vin) {
            const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${plateData.vin}?format=json`;
            const nhtsaRes = await fetch(nhtsaUrl, {
              headers: { "User-Agent": "LeadHunter/1.0", "Accept": "application/json" },
            });
            let year = "", make = "", model = "";
            if (nhtsaRes.ok) {
              const nhtsaText = await nhtsaRes.text();
              if (nhtsaText.startsWith("{")) {
                const nhtsaData = JSON.parse(nhtsaText);
                const result = nhtsaData?.Results?.[0];
                if (result) {
                  year = result.ModelYear || "";
                  make = result.Make || "";
                  model = result.Model || "";
                }
              }
            }
            return res.json({ vin: plateData.vin, year, make, model });
          }
        }
      } catch (e: any) {
        log(`External plate API failed: ${e.message}, trying NHTSA fallback`, "sell");
      }

      return res.status(404).json({ message: "Could not find a VIN for this plate. Try entering your VIN directly." });
    } catch (error: any) {
      log(`Plate lookup error: ${error.message}`, "sell");
      res.status(500).json({ message: "Plate lookup failed. Please try VIN entry instead." });
    }
  });

  const sellRateLimit = new Map<string, { count: number; resetAt: number }>();
  const SELL_RATE_LIMIT = 5;
  const SELL_RATE_WINDOW = 60 * 60 * 1000;

  app.post("/api/sell/submit", (req: Request, res: Response, next: any) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const entry = sellRateLimit.get(ip);
    if (entry && now < entry.resetAt) {
      if (entry.count >= SELL_RATE_LIMIT) {
        return res.status(429).json({ message: "Too many submissions. Please try again later." });
      }
      entry.count++;
    } else {
      sellRateLimit.set(ip, { count: 1, resetAt: now + SELL_RATE_WINDOW });
    }
    next();
  }, upload.array("photos", 4), async (req: Request, res: Response) => {
    try {
      const { vin, mileage, sellerName, sellerPhone, sellerEmail, entryMode } = req.body;
      const isYmmMode = entryMode === "ymm";

      if (!isYmmMode && !vin) {
        return res.status(400).json({ message: "VIN is required" });
      }
      if (!mileage) {
        return res.status(400).json({ message: "Mileage is required" });
      }

      let cleanVin = "";
      if (!isYmmMode) {
        cleanVin = (vin as string).replace(/[^A-HJ-NPR-Z0-9]/gi, "").toUpperCase();
        if (cleanVin.length !== 17) {
          return res.status(400).json({ message: "VIN must be 17 characters" });
        }
      }

      const mileageNum = parseInt(mileage as string);
      if (isNaN(mileageNum) || mileageNum < 0) {
        return res.status(400).json({ message: "Invalid mileage" });
      }

      let year = 0, make = "", model = "", trim = "";
      let isPartial = false;

      if (isYmmMode) {
        year = parseInt(req.body.year as string) || 0;
        make = (req.body.make as string) || "";
        model = (req.body.model as string) || "";
        trim = (req.body.trim as string) || "";
        isPartial = true;

        if (!year || !make || !model) {
          return res.status(400).json({ message: "Year, Make, and Model are required" });
        }

        log(`Street Lead submission (YMM): ${year} ${make} ${model} ${trim}, Mileage=${mileageNum}`, "sell");
      } else {
        log(`Street Lead submission: VIN=${cleanVin}, Mileage=${mileageNum}`, "sell");

        try {
          const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${cleanVin}?format=json`;
          const nhtsaRes = await fetch(nhtsaUrl, {
            headers: { "User-Agent": "LeadHunter/1.0", "Accept": "application/json" },
          });
          if (nhtsaRes.ok) {
            const nhtsaText = await nhtsaRes.text();
            if (nhtsaText.startsWith("{")) {
              const nhtsaData = JSON.parse(nhtsaText);
              const result = nhtsaData?.Results?.[0];
              if (result && result.Make) {
                year = parseInt(result.ModelYear) || 0;
                make = result.Make || "";
                model = result.Model || "";
                trim = result.Trim || "";
              }
            }
          }
        } catch (e: any) {
          log(`NHTSA decode error for street lead: ${e.message}`, "sell");
        }

        if (!make || !year) {
          return res.status(400).json({ message: "Could not decode VIN. Please check and try again." });
        }
      }

      const title = `${year} ${make} ${model}${trim ? ` ${trim}` : ""}`;
      log(`Street Lead decoded: ${title}`, "sell");

      let bestExit = 0;
      let estimateHigh = 0;
      let estimateLow = 0;

      const msrpLookup: Record<string, number> = {
        "FORD F-150": 35000, "FORD F-250": 45000, "FORD F-350": 55000, "FORD RANGER": 30000,
        "FORD EXPLORER": 38000, "FORD ESCAPE": 30000, "FORD BRONCO": 38000, "FORD EDGE": 35000,
        "FORD MUSTANG": 35000, "FORD EXPEDITION": 55000, "FORD MAVERICK": 25000,
        "CHEVROLET SILVERADO": 38000, "CHEVROLET TAHOE": 55000, "CHEVROLET SUBURBAN": 58000,
        "CHEVROLET TRAVERSE": 36000, "CHEVROLET EQUINOX": 28000, "CHEVROLET CAMARO": 30000,
        "CHEVROLET COLORADO": 30000, "CHEVROLET CORVETTE": 65000, "CHEVROLET BLAZER": 36000,
        "GMC SIERRA": 40000, "GMC YUKON": 58000, "GMC CANYON": 32000, "GMC ACADIA": 38000,
        "RAM 1500": 38000, "RAM 2500": 45000, "RAM 3500": 50000,
        "DODGE CHARGER": 33000, "DODGE CHALLENGER": 33000, "DODGE DURANGO": 40000,
        "TOYOTA CAMRY": 28000, "TOYOTA COROLLA": 22000, "TOYOTA RAV4": 30000,
        "TOYOTA TACOMA": 30000, "TOYOTA TUNDRA": 40000, "TOYOTA HIGHLANDER": 40000,
        "TOYOTA 4RUNNER": 42000, "TOYOTA SEQUOIA": 60000, "TOYOTA PRIUS": 28000,
        "HONDA CIVIC": 24000, "HONDA ACCORD": 28000, "HONDA CR-V": 30000,
        "HONDA PILOT": 38000, "HONDA RIDGELINE": 40000, "HONDA HR-V": 24000,
        "HYUNDAI TUCSON": 28000, "HYUNDAI SANTA FE": 32000, "HYUNDAI ELANTRA": 22000,
        "HYUNDAI SONATA": 27000, "HYUNDAI PALISADE": 38000, "HYUNDAI KONA": 24000,
        "KIA TELLURIDE": 38000, "KIA SORENTO": 32000, "KIA SPORTAGE": 30000,
        "KIA FORTE": 20000, "KIA K5": 25000, "KIA CARNIVAL": 35000,
        "NISSAN ALTIMA": 26000, "NISSAN ROGUE": 30000, "NISSAN PATHFINDER": 36000,
        "NISSAN FRONTIER": 32000, "NISSAN TITAN": 42000, "NISSAN SENTRA": 21000,
        "SUBARU OUTBACK": 30000, "SUBARU FORESTER": 30000, "SUBARU CROSSTREK": 26000,
        "JEEP WRANGLER": 35000, "JEEP GRAND CHEROKEE": 42000, "JEEP GLADIATOR": 40000,
        "JEEP CHEROKEE": 35000, "JEEP COMPASS": 28000,
        "BMW 3 SERIES": 45000, "BMW 5 SERIES": 58000, "BMW X3": 48000, "BMW X5": 65000,
        "MERCEDES-BENZ C-CLASS": 45000, "MERCEDES-BENZ E-CLASS": 60000, "MERCEDES-BENZ GLC": 48000,
        "AUDI A4": 42000, "AUDI Q5": 48000, "AUDI A6": 58000, "AUDI Q7": 60000,
        "LEXUS RX": 50000, "LEXUS ES": 42000, "LEXUS NX": 42000, "LEXUS GX": 60000,
        "TESLA MODEL 3": 42000, "TESLA MODEL Y": 48000, "TESLA MODEL S": 85000, "TESLA MODEL X": 90000,
        "VOLKSWAGEN JETTA": 21000, "VOLKSWAGEN TIGUAN": 28000, "VOLKSWAGEN ATLAS": 36000,
        "MAZDA CX-5": 28000, "MAZDA CX-9": 38000, "MAZDA MAZDA3": 24000,
        "BUICK ENCLAVE": 45000, "CADILLAC ESCALADE": 82000, "LINCOLN NAVIGATOR": 80000,
        "VOLVO XC90": 55000, "VOLVO XC60": 45000, "LAND ROVER RANGE ROVER": 100000,
        "PORSCHE CAYENNE": 75000, "PORSCHE MACAN": 60000,
      };

      function estimateMSRP(mk: string, mdl: string): number {
        const key = `${mk.toUpperCase()} ${mdl.toUpperCase()}`;
        if (msrpLookup[key]) return msrpLookup[key];
        const partialMatch = Object.keys(msrpLookup).find(k => key.startsWith(k) || k.startsWith(key));
        if (partialMatch) return msrpLookup[partialMatch];
        const makeAvg: Record<string, number> = {
          "FORD": 38000, "CHEVROLET": 36000, "GMC": 42000, "RAM": 42000, "DODGE": 35000,
          "TOYOTA": 32000, "HONDA": 30000, "HYUNDAI": 28000, "KIA": 28000, "NISSAN": 30000,
          "SUBARU": 28000, "JEEP": 36000, "BMW": 52000, "MERCEDES-BENZ": 52000, "AUDI": 50000,
          "LEXUS": 48000, "TESLA": 55000, "VOLKSWAGEN": 28000, "MAZDA": 28000, "BUICK": 38000,
          "CADILLAC": 55000, "LINCOLN": 55000, "VOLVO": 48000, "LAND ROVER": 70000, "PORSCHE": 70000,
          "ACURA": 42000, "INFINITI": 48000, "GENESIS": 48000, "JAGUAR": 55000,
        };
        return makeAvg[mk.toUpperCase()] || 30000;
      }

      function computeStreetEstimate(yr: number, mk: string, mdl: string, miles: number): { high: number; low: number; bestExit: number } {
        const msrp = estimateMSRP(mk, mdl);
        const age = Math.max(0, 2026 - yr);
        const depRateYear1 = 0.15;
        const depRateYears2to5 = 0.10;
        const depRateAfter5 = 0.07;
        let depreciation = 0;
        if (age >= 1) depreciation += depRateYear1;
        if (age >= 2) depreciation += Math.min(age - 1, 4) * depRateYears2to5;
        if (age > 5) depreciation += (age - 5) * depRateAfter5;
        depreciation = Math.min(depreciation, 0.80);
        let currentValue = Math.round(msrp * (1 - depreciation));
        const avgAnnualMiles = 12000;
        const expectedMiles = age * avgAnnualMiles;
        const mileageDiff = miles - expectedMiles;
        if (mileageDiff > 0) {
          const excessFactor = Math.min(0.15, (mileageDiff / 100000) * 0.15);
          currentValue = Math.round(currentValue * (1 - excessFactor));
        } else if (mileageDiff < -10000) {
          const lowMileBonus = Math.min(0.08, (Math.abs(mileageDiff) / 50000) * 0.08);
          currentValue = Math.round(currentValue * (1 + lowMileBonus));
        }
        currentValue = Math.max(currentValue, 2000);
        const be = currentValue;
        const high = Math.round(be * 0.92);
        const low = Math.round(be * 0.78);
        return { high: Math.max(high, low + 500), low: Math.max(low, 1500), bestExit: be };
      }

      const streetEst = computeStreetEstimate(year, make, model, mileageNum);
      bestExit = streetEst.bestExit;
      estimateHigh = streetEst.high;
      estimateLow = streetEst.low;

      log(`Street estimate: MSRP=${estimateMSRP(make, model)}, bestExit=${bestExit}, range=$${estimateLow}-$${estimateHigh}`, "sell");

      const conditionInput = (req.body.condition as string) || "good";
      const competitorOfferInput = parseInt(req.body.competitorOffer as string) || 0;

      const adjMmr = bestExit;
      const wholesaleMargin = Math.round(adjMmr * 0.12);
      const transportFee = 500;
      let reconBuffer = 0;
      if (conditionInput === "fair") reconBuffer = 1200;

      let quickCashBase = adjMmr - wholesaleMargin - transportFee - reconBuffer;
      quickCashBase = Math.max(quickCashBase, 500);

      const landedCost = Math.round(quickCashBase * 0.92);

      let quickCashOffer = quickCashBase;
      let competitorBeat: number | null = null;
      let canBeatCompetitor = false;

      if (competitorOfferInput > 0) {
        const beatTarget = competitorOfferInput + 100;
        const minFloor = landedCost + 1000;
        const maxBeatOffer = Math.round(adjMmr * 0.95);
        const candidateOffer = Math.max(quickCashOffer, beatTarget);
        if (candidateOffer >= minFloor && candidateOffer <= maxBeatOffer && candidateOffer > competitorOfferInput) {
          quickCashOffer = candidateOffer;
          canBeatCompetitor = true;
          competitorBeat = quickCashOffer - competitorOfferInput;
        } else {
          canBeatCompetitor = false;
          competitorBeat = null;
        }
      }

      const offerExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();

      log(`Trade-in calc: ADJ MMR=${adjMmr}, Margin=${wholesaleMargin}, Transport=${transportFee}, Recon=${reconBuffer}, QuickCash=${quickCashOffer}, Condition=${conditionInput}${competitorOfferInput ? `, CompOffer=${competitorOfferInput}, CanBeat=${canBeatCompetitor}` : ""}`, "sell");

      if (isPartial) {
        const midpoint = Math.round((estimateHigh + estimateLow) / 2);
        estimateHigh = Math.round(midpoint * 1.15);
        estimateLow = Math.round(midpoint * 0.85);
        if (estimateLow < 1500) estimateLow = 1500;
      }

      const uploadedFiles = (req.files as any[]) || [];
      const photoUrls = uploadedFiles.map((f: any) => `/uploads/${f.filename}`);

      let photoPositionsArr: string[] = [];
      if (req.body.photoPositions) {
        try { photoPositionsArr = JSON.parse(req.body.photoPositions as string); } catch {}
      }
      if (photoPositionsArr.length !== photoUrls.length) {
        photoPositionsArr = photoUrls.map((_: any, i: number) => ["Front", "Rear", "Left Side", "Right Side", "Interior"][i] || `Photo ${i + 1}`);
      }

      let scrape;
      const existingScrapes = await storage.getScrapes();
      const streetScrape = existingScrapes.find((s) => s.targetArea === "Street Leads");
      if (streetScrape) {
        scrape = streetScrape;
      } else {
        scrape = await storage.createScrape({
          targetArea: "Street Leads",
          searchRadius: 0,
          performedBy: "consumer",
          sources: "street",
        });
      }

      const initialAiData = photoUrls.length > 0
        ? JSON.stringify({ photoPositions: photoPositionsArr, findings: null })
        : null;

      const lead = await storage.createLead({
        scrapeId: scrape.id,
        title,
        price: null,
        mileage: mileageNum,
        year,
        make,
        model,
        trim,
        vin: cleanVin || null,
        source: "street",
        isHot: 1,
        pipelineStatus: "Street Lead",
        agentStatus: "Completed",
        photos: photoUrls.length > 0 ? photoUrls : null,
        sellerName: (sellerName as string) || null,
        sellerPhone: (sellerPhone as string) || null,
        sellerEmail: (sellerEmail as string) || null,
        estimateHigh,
        estimateLow,
        aiDamageFindings: initialAiData,
      });

      const spread = bestExit > 0 ? estimateLow : 0;
      const profitEstimate = spread > 0 ? bestExit - estimateHigh : 0;

      // Move uploaded photos into leads/[lead_id]/ for organized lead history storage
      let finalPhotoUrls = photoUrls;
      if (uploadedFiles.length > 0) {
        try {
          const leadDir = path.join(leadsMediaDir, String(lead.id));
          fs.mkdirSync(leadDir, { recursive: true });
          const movedUrls: string[] = [];
          for (const file of uploadedFiles) {
            const srcPath = file.path;
            const destFilename = path.basename(file.path);
            const destPath = path.join(leadDir, destFilename);
            fs.renameSync(srcPath, destPath);
            movedUrls.push(`/leads/${lead.id}/${destFilename}`);
          }
          finalPhotoUrls = movedUrls;
          await storage.updateLead(lead.id, {
            photos: finalPhotoUrls,
            aiDamageFindings: finalPhotoUrls.length > 0
              ? JSON.stringify({ photoPositions: photoPositionsArr, findings: null })
              : null,
          });
          log(`Lead ${lead.id}: ${uploadedFiles.length} photos archived to leads/${lead.id}/`, "sell");
        } catch (moveErr: any) {
          log(`Lead ${lead.id}: photo move failed — ${moveErr.message}`, "sell");
        }
      }

      log(`Street Lead created: ID=${lead.id}, ${title}, Estimate: $${estimateLow.toLocaleString()}-$${estimateHigh.toLocaleString()}, Est. Profit: $${profitEstimate.toLocaleString()}`, "sell");

      broadcastToClients({
        type: "street_lead",
        data: {
          leadId: lead.id,
          title,
          estimateLow,
          estimateHigh,
          sellerName: sellerName || "Unknown",
          sellerPhone: sellerPhone || null,
        },
      });

      await storage.createAuditLog({
        message: `New Street Lead: ${title}${cleanVin ? ` — VIN: ${cleanVin}` : " (YMM only)"}, Mileage: ${mileageNum.toLocaleString()}, Est: $${estimateLow.toLocaleString()}-$${estimateHigh.toLocaleString()}${isPartial ? " (Partial)" : ""}`,
        level: "Success",
      });

      try {
        const { sendSms } = await import("./sms");
        const adminPhone = await storage.getSetting("admin_phone") || process.env.ADMIN_PHONE;
        if (adminPhone) {
          const smsBody = `🚗 New Street Lead!\n${title}\n${cleanVin ? `VIN: ${cleanVin}` : "Entry: YMM Only"}\nMileage: ${mileageNum.toLocaleString()}\nEstimate: $${estimateLow.toLocaleString()} - $${estimateHigh.toLocaleString()}${isPartial ? " (Partial)" : ""}\nEst. Profit: $${profitEstimate.toLocaleString()}\nSeller: ${sellerName || "Not provided"}\nPhone: ${sellerPhone || "Not provided"}`;
          await sendSms(adminPhone, smsBody);
          log(`SMS alert sent to ${adminPhone} for street lead`, "sell");
        }
      } catch (e: any) {
        log(`SMS notification failed for street lead: ${e.message}`, "sell");
      }

      if (finalPhotoUrls.length > 0 && process.env.OPENAI_API_KEY) {
        setImmediate(async () => {
          try {
            const { OpenAI } = await import("openai");
            const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
            const findings: { position: string; issues: string[] }[] = [];
            const damageTags: string[] = [];

            for (let i = 0; i < Math.min(finalPhotoUrls.length, 5); i++) {
              const pos = photoPositionsArr[i] || `Photo ${i + 1}`;
              const fullUrl = `http://localhost:5000${finalPhotoUrls[i]}`;
              try {
                const resp = await openai.chat.completions.create({
                  model: "gpt-4o-mini",
                  messages: [{
                    role: "user",
                    content: [
                      {
                        type: "text",
                        text: `You are a professional vehicle appraiser inspecting the ${pos} of a vehicle. Identify every visible defect and return them as a JSON array of short, specific damage tags. Each tag must be prefixed with the panel location. Examples: "Front Bumper — Surface Scuff", "Hood — Paint Chip", "Headlight — Foggy Lens", "Rear Quarter — Dent", "Windshield — Rock Chip", "Left Door — Deep Scratch", "Seat — Tear", "Carpet — Stain", "Tire — Worn Tread", "Wheel — Curb Rash", "AC Vent — Broken Slat". Be specific and concise. Return ONLY the JSON array. Return [] if the vehicle is clean.`,
                      },
                      { type: "image_url", image_url: { url: fullUrl, detail: "low" } },
                    ],
                  }],
                  max_tokens: 300,
                });
                const raw = resp.choices[0]?.message?.content?.trim() || "[]";
                const match = raw.match(/\[[\s\S]*\]/);
                const issues: string[] = match ? JSON.parse(match[0]).filter((s: any) => typeof s === "string") : [];
                if (issues.length > 0) {
                  findings.push({ position: pos, issues });
                  damageTags.push(...issues);
                }
              } catch {}
            }

            const newData = {
              photoPositions: photoPositionsArr,
              findings,
              damageTags,
              analyzedAt: new Date().toISOString(),
            };
            await storage.updateLead(lead.id, { aiDamageFindings: JSON.stringify(newData) });
            log(`Vision AI complete for lead ${lead.id}: ${damageTags.length} damage tags across ${finalPhotoUrls.length} photos`, "vision");
          } catch (e: any) {
            log(`Vision AI failed for lead ${lead.id}: ${e.message}`, "vision");
          }
        });
      }

      res.json({
        year,
        make,
        model,
        estimateLow,
        estimateHigh,
        leadId: lead.id,
        isPartial,
        quickCashOffer: isPartial ? undefined : quickCashOffer,
        adjMmr: isPartial ? undefined : adjMmr,
        wholesaleMargin: isPartial ? undefined : wholesaleMargin,
        transportFee: isPartial ? undefined : transportFee,
        reconBuffer: isPartial ? undefined : reconBuffer,
        competitorOffer: competitorOfferInput > 0 ? competitorOfferInput : undefined,
        competitorBeat: isPartial ? undefined : competitorBeat,
        canBeatCompetitor: isPartial ? undefined : canBeatCompetitor,
        landedCost: isPartial ? undefined : landedCost,
        offerExpiresAt: isPartial ? undefined : offerExpiresAt,
      });
    } catch (error: any) {
      log(`Street lead submission error: ${error.message}`, "sell");
      res.status(500).json({ message: "Unable to process your request. Please try again." });
    }
  });

  // ─── Sell Wizard Valuation Endpoint ───────────────────────────────────────
  app.post("/api/sell-wizard", async (req, res) => {
    try {
      const { year, make, model, name, phone, mileageUnder100k, runsDrives, hasDamage } = req.body;
      const currentYear = new Date().getFullYear();
      const vehicleAge = Math.max(0, currentYear - (parseInt(year) || currentYear));

      // Base value using declining-balance depreciation
      const msrpProxy = Math.max(8000, 42000 - vehicleAge * 2800);

      // Condition multipliers
      let value = msrpProxy;
      if (!mileageUnder100k) value *= 0.72;
      if (!runsDrives)        value *= 0.58;
      if (hasDamage)          value *= 0.81;

      // Dealer wholesale spread (cash offer)
      const offerLow  = Math.round((value * 0.73) / 100) * 100;
      const offerHigh = Math.round((value * 0.85) / 100) * 100;

      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7);

      // Log the submission
      if (name || phone) {
        await storage.createAuditLog({
          message: `Sell Wizard submission: ${year} ${make} ${model} — ${name || "unknown"} ${phone || ""}`.trim(),
          level: "Info",
        });
      }

      res.json({ offerLow, offerHigh, expiresAt: expiresAt.toISOString(), year, make, model });
    } catch (err: any) {
      res.status(500).json({ message: "Unable to calculate offer. Please try again." });
    }
  });

  // ── AUCTION HOUSES ────────────────────────────────────────────────────────
  app.get("/api/auction-houses", async (_req, res) => {
    const houses = await db.select().from(auctionHouses)
      .where(eq(auctionHouses.isActive, 1))
      .orderBy(sql`last_visited DESC NULLS LAST, name ASC`);
    res.json(houses);
  });

  app.post("/api/auction-houses", async (req, res) => {
    const { name, location, type, notes, color } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "Name required" });
    const [house] = await db.insert(auctionHouses).values({
      name: name.trim(), location, type, notes, color: color || "#3b82f6",
    }).returning();
    res.json(house);
  });

  app.patch("/api/auction-houses/:id", async (req, res) => {
    const [updated] = await db.update(auctionHouses).set(req.body)
      .where(eq(auctionHouses.id, parseInt(req.params.id))).returning();
    res.json(updated);
  });

  app.delete("/api/auction-houses/:id", async (req, res) => {
    await db.update(auctionHouses).set({ isActive: 0 })
      .where(eq(auctionHouses.id, parseInt(req.params.id)));
    res.json({ success: true });
  });

  // ── AUCTION SESSIONS ──────────────────────────────────────────────────────
  app.get("/api/auction-sessions", async (req, res) => {
    const { limit } = req.query;
    const sessions = await db.select({ session: auctionSessions, house: auctionHouses })
      .from(auctionSessions)
      .leftJoin(auctionHouses, eq(auctionSessions.auctionHouseId, auctionHouses.id))
      .orderBy(sql`session_date DESC, auction_sessions.created_at DESC`)
      .limit(parseInt(limit as string) || 50);
    res.json(sessions);
  });

  app.get("/api/auction-sessions/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const [session] = await db.select().from(auctionSessions).where(eq(auctionSessions.id, id));
    if (!session) return res.status(404).json({ error: "Session not found" });
    const vehicles = await db.select().from(sessionVehicles)
      .where(eq(sessionVehicles.sessionId, id))
      .orderBy(sql`scanned_at ASC`);
    const house = session.auctionHouseId
      ? await db.select().from(auctionHouses).where(eq(auctionHouses.id, session.auctionHouseId)).limit(1)
      : [];
    res.json({ session, vehicles, house: house[0] || null });
  });

  app.post("/api/auction-sessions", async (req, res) => {
    const { auctionHouseId, name, sessionDate, startTime, location, notes } = req.body;
    if (!sessionDate) return res.status(400).json({ error: "Session date required" });
    let sessionName = name;
    if (!sessionName && auctionHouseId) {
      const [house] = await db.select().from(auctionHouses)
        .where(eq(auctionHouses.id, parseInt(auctionHouseId)));
      if (house) {
        const dateStr = new Date(sessionDate + "T12:00:00")
          .toLocaleDateString("en-US", { month: "short", day: "numeric" });
        sessionName = `${house.name} · ${dateStr}`;
      }
    }
    if (!sessionName) {
      sessionName = new Date(sessionDate + "T12:00:00")
        .toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
    }
    const [session] = await db.insert(auctionSessions).values({
      auctionHouseId: auctionHouseId ? parseInt(auctionHouseId) : null,
      name: sessionName, sessionDate, startTime, location, notes, status: "active",
    }).returning();
    if (auctionHouseId) {
      await db.update(auctionHouses).set({
        lastVisited: new Date().toISOString(),
        visitCount: sql`visit_count + 1`,
      }).where(eq(auctionHouses.id, parseInt(auctionHouseId)));
    }
    res.json(session);
  });

  app.patch("/api/auction-sessions/:id", async (req, res) => {
    const [updated] = await db.update(auctionSessions).set(req.body)
      .where(eq(auctionSessions.id, parseInt(req.params.id))).returning();
    res.json(updated);
  });

  app.delete("/api/auction-sessions/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    await db.delete(sessionVehicles).where(eq(sessionVehicles.sessionId, id));
    await db.delete(auctionSessions).where(eq(auctionSessions.id, id));
    res.json({ success: true });
  });

  // ── SESSION VEHICLES ──────────────────────────────────────────────────────
  app.post("/api/auction-sessions/:id/vehicles", async (req, res) => {
    const sessionId = parseInt(req.params.id);
    const v = req.body;
    const [vehicle] = await db.insert(sessionVehicles).values({
      sessionId,
      lotNumber:       v.lotNumber || null,
      year:            v.year || null,
      make:            v.make || null,
      model:           v.model || null,
      trim:            v.trim || null,
      mileage:         v.mileage || null,
      vin:             v.vin || null,
      askingPrice:     v.askingPrice || null,
      mmrWholesale:    v.mmrWholesale || null,
      mmrRetail:       v.mmrRetail || null,
      mmrLow:          v.mmrLow || null,
      mmrHigh:         v.mmrHigh || null,
      maxBid:          v.maxBid || null,
      mmrVerdict:      v.mmrVerdict || null,
      mmrVerdictLabel: v.mmrVerdictLabel || null,
      flipNetProfit:   v.flipNetProfit || null,
      flipVerdict:     v.flipVerdict || null,
      conditionGrade:  v.conditionGrade ? Math.round(v.conditionGrade * 10) : null,
      trimBoost:       v.trimBoost ? Math.round(v.trimBoost * 100) : null,
      driveBoost:      v.driveBoost ? Math.round(v.driveBoost * 100) : null,
      engineBoost:     v.engineBoost ? Math.round(v.engineBoost * 100) : null,
      notes:           v.notes || null,
      isHot:           v.isHot ? 1 : 0,
      scannedAt:       new Date().toISOString(),
    }).returning();
    await db.update(auctionSessions).set({ vehicleCount: sql`vehicle_count + 1` })
      .where(eq(auctionSessions.id, sessionId));
    res.json(vehicle);
  });

  app.patch("/api/session-vehicles/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const { outcome, actualSalePrice, outcomeBidAmount, notes } = req.body;
    let mmrVariance = null;
    if (actualSalePrice) {
      const [existing] = await db.select().from(sessionVehicles).where(eq(sessionVehicles.id, id));
      if (existing?.mmrWholesale) {
        mmrVariance = Math.round(((existing.mmrWholesale - actualSalePrice) / existing.mmrWholesale) * 100);
      }
    }
    const updateFields: any = {};
    if (outcome !== undefined) updateFields.outcome = outcome;
    if (actualSalePrice !== undefined) updateFields.actualSalePrice = actualSalePrice;
    if (outcomeBidAmount !== undefined) updateFields.outcomeBidAmount = outcomeBidAmount;
    if (notes !== undefined) updateFields.notes = notes;
    if (mmrVariance !== null) updateFields.mmrVariance = mmrVariance;
    const [updated] = await db.update(sessionVehicles).set(updateFields)
      .where(eq(sessionVehicles.id, id)).returning();
    if (updated.sessionId) {
      const allVehicles = await db.select().from(sessionVehicles)
        .where(eq(sessionVehicles.sessionId, updated.sessionId));
      const boughtCount  = allVehicles.filter(v => v.outcome === "bought").length;
      const passedCount  = allVehicles.filter(v => v.outcome === "passed").length;
      const outbidCount  = allVehicles.filter(v => v.outcome === "outbid").length;
      const withVar      = allVehicles.filter(v => v.mmrVariance !== null);
      const avgVar       = withVar.length
        ? Math.round(withVar.reduce((s, v) => s + (v.mmrVariance || 0), 0) / withVar.length)
        : null;
      await db.update(auctionSessions)
        .set({ boughtCount, passedCount, outbidCount, avgMmrVariance: avgVar })
        .where(eq(auctionSessions.id, updated.sessionId));
    }
    res.json(updated);
  });

  app.delete("/api/session-vehicles/:id", async (req, res) => {
    const id = parseInt(req.params.id);
    const [vehicle] = await db.select().from(sessionVehicles).where(eq(sessionVehicles.id, id));
    await db.delete(sessionVehicles).where(eq(sessionVehicles.id, id));
    if (vehicle?.sessionId) {
      await db.update(auctionSessions).set({ vehicleCount: sql`vehicle_count - 1` })
        .where(eq(auctionSessions.id, vehicle.sessionId));
    }
    res.json({ success: true });
  });

  app.post("/api/session-vehicles/:id/import-as-lead", async (req, res) => {
    const id = parseInt(req.params.id);
    const [vehicle] = await db.select().from(sessionVehicles).where(eq(sessionVehicles.id, id));
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    const [lead] = await db.insert(leadsTable).values({
      title: `${vehicle.year} ${vehicle.make} ${vehicle.model}${vehicle.trim ? ` ${vehicle.trim}` : ""}`,
      make:            vehicle.make,
      model:           vehicle.model,
      year:            vehicle.year,
      mileage:         vehicle.mileage,
      price:           vehicle.actualSalePrice || vehicle.askingPrice,
      vin:             vehicle.vin,
      source:          "AUCTION_IMPORT",
      mmrAtTimeOfLead: vehicle.mmrWholesale,
      mmrRetailAtTime: vehicle.mmrRetail,
      isHot:           vehicle.isHot ? true : false,
      dealScore:       vehicle.mmrVerdict === "snipe" ? 85
                       : vehicle.mmrVerdict === "good" ? 70
                       : vehicle.mmrVerdict === "fair" ? 50 : 30,
    } as any).returning();
    await db.update(sessionVehicles).set({ leadId: lead.id }).where(eq(sessionVehicles.id, id));
    res.json({ success: true, leadId: lead.id, lead });
  });

  app.get("/api/auction-sessions/:id/report", async (req, res) => {
    const id = parseInt(req.params.id);
    const [session] = await db.select().from(auctionSessions).where(eq(auctionSessions.id, id));
    if (!session) return res.status(404).json({ error: "Not found" });
    const vehicles = await db.select().from(sessionVehicles).where(eq(sessionVehicles.sessionId, id));
    const house = session.auctionHouseId
      ? await db.select().from(auctionHouses).where(eq(auctionHouses.id, session.auctionHouseId)).limit(1)
      : [];
    const withSalePrice = vehicles.filter(v => v.actualSalePrice !== null);
    const withVariance  = vehicles.filter(v => v.mmrVariance !== null);
    const avgVariance   = withVariance.length
      ? Math.round(withVariance.reduce((s, v) => s + (v.mmrVariance || 0), 0) / withVariance.length)
      : null;
    const accurateCount = withVariance.filter(v => Math.abs(v.mmrVariance || 0) <= 8).length;
    const totalPotentialProfit = vehicles.filter(v => v.flipNetProfit && v.flipNetProfit > 0)
      .reduce((s, v) => s + (v.flipNetProfit || 0), 0);
    const grades: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
    withVariance.forEach(v => {
      const variance = v.mmrVariance || 0;
      if (Math.abs(variance) <= 5)           grades.A++;
      else if (variance > 5 && variance <= 10) grades.B++;
      else if (variance > 10)                grades.C++;
      else if (variance < -5 && variance >= -15) grades.D++;
      else                                   grades.F++;
    });
    res.json({
      session, house: house[0] || null,
      totalVehicles: vehicles.length, withSalePrice: withSalePrice.length,
      avgVariance, accurateCount,
      accuracyRate: withVariance.length ? Math.round((accurateCount / withVariance.length) * 100) : null,
      grades, boughtVehicles: vehicles.filter(v => v.outcome === "bought"),
      totalPotentialProfit, vehicles,
    });
  });

  return httpServer;
}

import type { Express } from "express";
import { type Server } from "http";
import { storage } from "./storage";
import { insertScrapeSchema } from "@shared/schema";
import { z } from "zod";
import { WebSocketServer, WebSocket } from "ws";
import { log } from "./index";
import { createLeadSheet, appendLeadsToSheet, getSheetTitle } from "./google-sheets";
import { analyzeLeadsBatched } from "./ai-analysis";

const connectedClients = new Set<WebSocket>();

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
          recalls = d.results.map((r: any) => ({
            nhtsaCampaignNumber: r.NHTSACampaignNumber || null,
            component: r.Component || null,
            summary: r.Summary || null,
            consequence: r.Consequence || null,
            remedy: r.Remedy || null,
            reportDate: r.ReportReceivedDate || null,
            manufacturer: r.Manufacturer || null,
          }));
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
  const hotKeywords = ["must sell", "obo", "or best offer", "price reduced", "below market", "motivated", "moving", "need gone", "urgent", "quick sale", "low miles", "one owner", "clean title", "runs great", "no issues", "well maintained", "priced to sell", "make offer", "sacrifice", "cheap", "deal", "bargain", "desperate"];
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

function parsePrice(val: any): number | null {
  if (val == null) return null;
  if (typeof val === "number") return val;
  const cleaned = String(val).replace(/[^0-9]/g, "");
  return cleaned ? parseInt(cleaned) : null;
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

async function triggerN8nAiWorkflow(
  n8nAiWebhookUrl: string,
  leadsToAnalyze: Array<{ id: number; title: string; price: number | null; dealerName: string | null }>,
  scrapeId: number
) {
  try {
    const callbackBaseUrlSetting = await storage.getSetting("callback_base_url");
    const baseUrl = callbackBaseUrlSetting
      ? callbackBaseUrlSetting.replace(/\/$/, "")
      : (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : "http://localhost:5000");
    const callbackUrl = `${baseUrl}/api/webhook/n8n-ai`;

    const payload = {
      scrape_id: scrapeId,
      callback_url: callbackUrl,
      leads: leadsToAnalyze.map((l) => ({
        id: l.id,
        title: l.title,
        price: l.price,
        location: l.dealerName || "Unknown",
      })),
    };

    log(`Triggering n8n AI workflow for ${leadsToAnalyze.length} leads (scrape ${scrapeId})...`, "scraper");
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Sending ${leadsToAnalyze.length} leads to n8n AI Agent for analysis...`,
      logType: "info",
      status: "running",
    });

    const resp = await fetch(n8nAiWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      throw new Error(`n8n AI webhook responded with status ${resp.status}`);
    }

    log(`n8n AI workflow triggered successfully for scrape ${scrapeId}`, "scraper");
  } catch (error: any) {
    log(`Failed to trigger n8n AI workflow: ${error.message}. Falling back to server-side AI.`, "scraper");
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `n8n AI Agent unavailable, using built-in AI analysis...`,
      logType: "warning",
      status: "running",
    });

    if (process.env.OPENAI_API_KEY) {
      runBackgroundAiAnalysis(leadsToAnalyze as any, scrapeId, 0);
    }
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
      const leadType = req.body.leadType || "cars";

      const webhookUrl = await storage.getSetting("n8n_webhook_url");
      if (!webhookUrl) {
        res.status(400).json({ message: "n8n Webhook URL not configured. Go to Settings to add it." });
        return;
      }

      const callbackBaseUrl = await storage.getSetting("callback_base_url");
      const callbackUrl = callbackBaseUrl
        ? `${callbackBaseUrl.replace(/\/$/, "")}/api/webhook/n8n`
        : `${req.protocol}://${req.get("host")}/api/webhook/n8n`;

      const scrape = await storage.createScrape({
        targetArea: parsed.targetArea,
        searchRadius: parsed.searchRadius,
        performedBy: "system",
        status: "running",
        hotLeadsFound: 0,
        totalListings: 0,
      });

      broadcastToClients({
        type: "scrape_update",
        scrapeId: scrape.id,
        message: `Sending request to n8n workflow...`,
        logType: "searching",
        status: "running",
      });

      try {
        const n8nResponse = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scrape_id: scrape.id,
            area: parsed.targetArea,
            radius: parsed.searchRadius,
            lead_type: leadType,
            callback_url: callbackUrl,
          }),
        });

        if (!n8nResponse.ok) {
          throw new Error(`n8n responded with status ${n8nResponse.status}`);
        }

        log(`n8n webhook triggered for scrape ${scrape.id}: ${parsed.targetArea}`, "scraper");

        broadcastToClients({
          type: "scrape_update",
          scrapeId: scrape.id,
          message: `n8n workflow triggered. Scanning ${parsed.targetArea} (${parsed.searchRadius} mi)...`,
          logType: "searching",
          status: "running",
        });

      } catch (err: any) {
        log(`n8n webhook call failed: ${err.message}`, "scraper");

        await storage.updateScrape(scrape.id, { status: "failed" });

        broadcastToClients({
          type: "scrape_update",
          scrapeId: scrape.id,
          message: `Failed to reach n8n: ${err.message}`,
          logType: "warning",
          status: "failed",
        });
      }

      res.json({ scrapeId: scrape.id });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post("/api/webhook/n8n", async (req, res) => {
    try {
      log(`n8n webhook raw body keys: ${JSON.stringify(Object.keys(req.body))}`, "scraper");
      log(`n8n webhook raw body preview: ${JSON.stringify(req.body).substring(0, 500)}`, "scraper");

      let body = req.body;
      if (body.payload && typeof body.payload === "object") {
        body = body.payload;
      }
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }

      const { scrape_id, leads: incomingLeads, status, message } = body;

      log(`n8n webhook received for scrape ${scrape_id}: ${incomingLeads?.length || 0} leads`, "scraper");

      if (scrape_id == null) {
        res.status(400).json({ message: "scrape_id is required" });
        return;
      }

      const scrapeId = parseInt(scrape_id);
      const scrape = await storage.getScrapeById(scrapeId);
      if (!scrape) {
        res.status(404).json({ message: "Scrape not found" });
        return;
      }

      if (message) {
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message,
          logType: "info",
          status: status || "running",
        });
      }

      if (incomingLeads && Array.isArray(incomingLeads) && incomingLeads.length > 0) {
        let hotLeadCount = 0;
        const leadsToInsert = incomingLeads.map((item: any) => {
          const title = item.title || item.name || "Untitled";
          const price = parsePrice(item.price);
          const isHot = classifyHotLead(title, price);
          if (isHot) hotLeadCount++;

          const parsed = parseTitleForVehicleInfo(title);

          const motivationScore = item.motivation_score != null ? parseInt(String(item.motivation_score)) : null;
          const aiReasoning = item.ai_reasoning || item.aiReasoning || null;
          const rawStatus = String(item.agent_status || item.agentStatus || "Completed").toLowerCase();
          const statusMap: Record<string, "Analyzing" | "Completed" | "Flagged"> = {
            analyzing: "Analyzing",
            completed: "Completed",
            flagged: "Flagged",
          };
          const finalAgentStatus = statusMap[rawStatus] || "Completed";

          if (motivationScore != null && motivationScore > 85) {
            if (!isHot) hotLeadCount++;
          }

          return {
            scrapeId,
            title,
            price,
            mileage: item.mileage ? parseInt(String(item.mileage).replace(/[^0-9]/g, "")) : null,
            year: item.year ? parseInt(item.year) : parsed.year,
            make: item.make || parsed.make,
            model: item.model || parsed.model,
            trim: item.trim || null,
            vin: item.vin || null,
            exteriorColor: item.exterior_color || item.exteriorColor || null,
            interiorColor: item.interior_color || item.interiorColor || null,
            engine: item.engine || null,
            transmission: item.transmission || null,
            driveType: item.drive_type || item.driveType || null,
            fuelType: item.fuel_type || item.fuelType || null,
            dealerName: item.dealer_name || item.dealerName || item.location || null,
            dealerPhone: item.dealer_phone || item.dealerPhone || null,
            dealerAddress: item.dealer_address || item.dealerAddress || null,
            listingUrl: item.listing_url || item.listingUrl || item.url || null,
            imageUrl: item.image_url || item.imageUrl || null,
            isHot: (isHot || (motivationScore != null && motivationScore > 85)) ? 1 : 0,
            motivationScore: motivationScore,
            aiReasoning: aiReasoning,
            agentStatus: finalAgentStatus,
          };
        });

        const insertedLeads = await storage.createLeads(leadsToInsert);

        for (const lead of insertedLeads) {
          const priceStr = lead.price ? `$${lead.price.toLocaleString()}` : "N/A";
          const auditMsg = lead.motivationScore != null
            ? `Agent analyzed ${lead.title}: Score ${lead.motivationScore}/100`
            : `Received lead: ${lead.title} (${priceStr})`;
          const auditLevel = lead.motivationScore != null && lead.motivationScore >= 85 ? "Success" : "Info";
          await storage.createAuditLog({ message: auditMsg, level: auditLevel as "Info" | "Success" | "Warning" });
          broadcastToClients({
            type: "audit_log",
            message: auditMsg,
            level: auditLevel,
            timestamp: new Date().toISOString(),
          });
          if (lead.motivationScore != null || lead.aiReasoning) {
            const shortReason = lead.aiReasoning
              ? lead.aiReasoning.substring(0, 100)
              : (lead.motivationScore != null && lead.motivationScore > 85 ? "High intent seller" : "Standard listing");
            const scoreLabel = lead.motivationScore != null ? `Motivation ${lead.motivationScore}/100` : "Score pending";
            const decision = `Agent analyzed ${lead.title}: ${scoreLabel} - ${shortReason}`;
            await storage.createAiActivity({
              leadId: lead.id,
              leadTitle: lead.title,
              motivationScore: lead.motivationScore,
              decision,
            });

            broadcastToClients({
              type: "ai_activity",
              leadId: lead.id,
              leadTitle: lead.title,
              motivationScore: lead.motivationScore,
              decision,
              timestamp: new Date().toISOString(),
            });
          }
        }

        const leadsNeedingAi = insertedLeads.filter(
          (l) => l.motivationScore == null && l.aiReasoning == null
        );

        if (leadsNeedingAi.length > 0) {
          const n8nAiWebhookUrl = await storage.getSetting("n8n_ai_webhook_url");
          if (n8nAiWebhookUrl) {
            triggerN8nAiWorkflow(n8nAiWebhookUrl, leadsNeedingAi, scrapeId);
          } else if (process.env.OPENAI_API_KEY) {
            runBackgroundAiAnalysis(leadsNeedingAi, scrapeId, hotLeadCount);
          }
        }

        const existingScrape = await storage.getScrapeById(scrapeId);
        const prevHot = existingScrape?.hotLeadsFound || 0;
        const prevTotal = existingScrape?.totalListings || 0;

        await storage.updateScrape(scrapeId, {
          status: status || "completed",
          hotLeadsFound: prevHot + hotLeadCount,
          totalListings: prevTotal + leadsToInsert.length,
        });

        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Received ${leadsToInsert.length} listings (${hotLeadCount} HOT leads).`,
          logType: "info",
          status: status || "completed",
        });

        if (status === "completed" || !status) {
          broadcastToClients({
            type: "scrape_update",
            scrapeId,
            message: `Scrape complete! Found ${prevHot + hotLeadCount} HOT leads from ${prevTotal + leadsToInsert.length} total listings.`,
            logType: "success",
            status: "completed",
            hotLeads: prevHot + hotLeadCount,
          });
        }
      } else if (status === "completed") {
        const existingScrape = await storage.getScrapeById(scrapeId);
        await storage.updateScrape(scrapeId, { status: "completed" });
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: `Scrape complete! Found ${existingScrape?.hotLeadsFound || 0} HOT leads from ${existingScrape?.totalListings || 0} total listings.`,
          logType: "success",
          status: "completed",
          hotLeads: existingScrape?.hotLeadsFound || 0,
        });
      } else if (status === "failed") {
        await storage.updateScrape(scrapeId, { status: "failed" });
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message: message || "Scrape failed.",
          logType: "warning",
          status: "failed",
        });
      }

      res.json({ success: true });
    } catch (error: any) {
      log(`n8n webhook processing error: ${error.message}`, "scraper");
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/webhook/n8n-ai", async (req, res) => {
    try {
      log(`n8n AI webhook received: ${JSON.stringify(req.body).substring(0, 500)}`, "scraper");

      let body = req.body;
      if (body.payload && typeof body.payload === "object") {
        body = body.payload;
      }

      const { scrape_id, results } = body;

      if (scrape_id == null) {
        res.status(400).json({ message: "scrape_id is required" });
        return;
      }

      if (!results || !Array.isArray(results) || results.length === 0) {
        res.status(400).json({ message: "results array is required" });
        return;
      }

      const scrapeId = parseInt(scrape_id);
      let newHotCount = 0;

      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `n8n AI Agent returned ${results.length} analysis results. Processing...`,
        logType: "info",
        status: "running",
      });

      for (const result of results) {
        const leadId = result.lead_id || result.leadId;
        if (!leadId) continue;

        const motivationScore = parseInt(String(result.motivation_score || result.motivationScore || 0));
        const aiReasoning = result.ai_reasoning || result.aiReasoning || "";
        const rawStatus = String(result.agent_status || result.agentStatus || "Completed").toLowerCase();
        const statusMap: Record<string, "Analyzing" | "Completed" | "Flagged"> = {
          analyzing: "Analyzing",
          completed: "Completed",
          flagged: "Flagged",
        };
        const agentStatus = statusMap[rawStatus] || "Completed";

        const existingLead = await storage.getLeadsByIds([leadId]);
        const lead = existingLead[0];
        if (!lead) continue;

        const isNewHot = motivationScore >= 85 && !lead.isHot;
        if (isNewHot) newHotCount++;

        await storage.updateLead(leadId, {
          motivationScore,
          aiReasoning,
          agentStatus,
          isHot: isNewHot ? 1 : (lead.isHot || 0),
        });

        const shortReason = aiReasoning
          ? aiReasoning.substring(0, 100)
          : (motivationScore > 85 ? "High intent seller" : "Standard listing");
        const decision = `Agent analyzed ${lead.title}: Motivation ${motivationScore}/100 - ${shortReason}`;
        await storage.createAiActivity({
          leadId: lead.id,
          leadTitle: lead.title,
          motivationScore,
          decision,
        });

        const auditMsg = `Agent analyzed ${lead.title}: Score ${motivationScore}/100`;
        const auditLevel = motivationScore >= 85 ? "Success" : "Info";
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
          motivationScore,
          decision,
          timestamp: new Date().toISOString(),
        });
      }

      if (newHotCount > 0) {
        const scrape = await storage.getScrapeById(scrapeId);
        if (scrape) {
          await storage.updateScrape(scrapeId, {
            hotLeadsFound: (scrape.hotLeadsFound || 0) + newHotCount,
          });
        }
      }

      log(`n8n AI analysis complete: ${results.length} leads processed, ${newHotCount} new HOT leads.`, "scraper");
      broadcastToClients({
        type: "scrape_update",
        scrapeId,
        message: `n8n AI Agent complete: analyzed ${results.length} leads, found ${newHotCount} new high-intent sellers.`,
        logType: "success",
        status: "completed",
      });

      res.json({ success: true, processed: results.length, newHotLeads: newHotCount });
    } catch (error: any) {
      log(`n8n AI webhook error: ${error.message}`, "scraper");
      res.status(500).json({ message: error.message });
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
      const grade = conditionGrade && typeof conditionGrade === "number" && conditionGrade >= 1 && conditionGrade <= 5 ? conditionGrade : 3;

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
        log(`Decoding VIN: ${cleaned} via NHTSA API directly`, "vin");
        const nhtsaUrl = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${cleaned}?format=json`;
        const nhtsaResponse = await fetch(nhtsaUrl);
        if (!nhtsaResponse.ok) {
          throw new Error(`NHTSA API responded with status ${nhtsaResponse.status}`);
        }
        const nhtsaData = await nhtsaResponse.json();
        if (nhtsaData.Results && Array.isArray(nhtsaData.Results) && nhtsaData.Results.length > 0) {
          data = nhtsaData.Results[0];
        } else {
          throw new Error("No results returned from NHTSA API");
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

      log(`VIN decode parsed for ${cleaned}: year=${year}, make=${make}, model=${model}, trim=${trim}, body=${bodyStyle}, engine=${engineType}`, "vin");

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

      const conditionLabels: Record<number, string> = {
        1: "Rough — significant mechanical/cosmetic issues, may not pass inspection",
        2: "Below Average — noticeable wear, minor mechanical issues, cosmetic damage",
        3: "Average — normal wear for age/miles, runs and drives, no major issues",
        4: "Clean — above average condition, well maintained, minimal wear",
        5: "Outstanding — exceptional condition, like new, no visible wear",
      };
      const conditionLabel = conditionLabels[grade] || conditionLabels[3];

      const conditionAdjustments: Record<number, string> = {
        1: "Deduct 24-34% from baseline wholesale value. These vehicles often sell at auction for bottom-dollar.",
        2: "Deduct 9-16% from baseline wholesale value.",
        3: "Use baseline wholesale value (no condition adjustment).",
        4: "Add 4-9% to baseline wholesale value.",
        5: "Add 9-16% to baseline wholesale value.",
      };
      const conditionAdj = conditionAdjustments[grade] || conditionAdjustments[3];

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
                content: `You are a wholesale vehicle valuation algorithm modeled after Manheim MMR (Manheim Market Report) — the gold standard for wholesale auction pricing. You produce WHOLESALE AUCTION values, NOT retail or private-party values.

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

=== WHOLESALE VALUATION METHODOLOGY (MMR-STYLE) ===

STEP 1 — BASE DEPRECIATION FROM MSRP:
- Year 1: lose 22-28% of MSRP (avg 24%)
- Year 2: lose additional 14-18% (cumulative ~38-42%)
- Year 3: lose additional 11-14% (cumulative ~48-54%)
- Year 4: lose additional 8-11% (cumulative ~56-63%)
- Year 5: lose additional 7-9% (cumulative ~62-71%)
- Years 6-10: lose 4-7% per year
- Years 10+: lose 3-4% per year, floor at 8-12% of original MSRP
- WHOLESALE values are typically 18-28% BELOW retail/private-party asking prices

STEP 2 — MILEAGE ADJUSTMENT (per-mile depreciation):
- Average depreciation: $0.11/mile for ICE, $0.27/mile for EV
- Segment rates per 1,000 miles ABOVE expected:
  * Compact/sedan: -$125 to -$175 per 1,000 excess miles
  * Midsize sedan: -$150 to -$200 per 1,000 excess miles
  * Full-size/luxury sedan: -$200 to -$325 per 1,000 excess miles
  * Compact SUV: -$150 to -$225 per 1,000 excess miles
  * Midsize/Full SUV: -$175 to -$275 per 1,000 excess miles
  * Pickup truck: -$150 to -$250 per 1,000 excess miles
  * Sports car: -$225 to -$375 per 1,000 excess miles
- Below-average mileage: add 60-75% of the above rates per 1,000 miles below expected
- HARD CAP: Any vehicle over 200,000 miles wholesale max is $2,400-$6,750

STEP 3 — CONDITION GRADE ADJUSTMENT:
${conditionAdj}

STEP 4 — VEHICLE HISTORY ADJUSTMENT (AutoCheck-style):
- 1 owner: no deduction. 2 owners: -3%. 3 owners: -7%. 4+ owners: -12%
- 1 accident: -12%. 2 accidents: -23%. 3+ accidents: -35%
- Rebuilt title: -28%. Salvage title: -48%. Lemon/buyback: -38%
- Frame/structural damage: -32%. Airbag deployment: -18%. Flood damage: -42%
- These percentages stack (capped at 85% max total history deduction)
- Apply these BEFORE calculating the three output values

STEP 5 — SEGMENT & MARKET FACTORS:
- Pickup trucks and body-on-frame SUVs hold value 12-18% better than sedans
- Luxury vehicles depreciate 28-42% faster than mainstream
- Japanese brands (Toyota, Honda, Subaru) retain 6-12% more value
- Korean brands retain 3-7% more than domestic
- German luxury (BMW, Mercedes, Audi) depreciates fastest after year 3
- EVs depreciate ~2.4x faster per mile than ICE
- Diesel trucks command 8-14% premium over gas equivalents

STEP 6 — OUTPUT THREE VALUES:
1. "wholesale" = What this vehicle would sell for TODAY at a Manheim wholesale auction (the core MMR value)
2. "retail" = Estimated dealer retail asking price (wholesale + 22-34% dealer markup + reconditioning)
3. "privateParty" = What a private seller could realistically get (between wholesale and retail, typically wholesale + 11-18%)

=== CRITICAL RULES ===
- Your wholesale value should match what a dealer would actually pay at auction, NOT what they'd sell it for
- If you know the original MSRP, start from there. If not, estimate MSRP for the vehicle.
- NEVER output round numbers ending in 000 or 500. Use precise values like $14,275 or $8,825 or $22,350. Real auction prices are never round.
- Be AGGRESSIVE with depreciation. Dealers complain when tools overvalue vehicles. It is MUCH better to be 8% too low than 4% too high.
- The spread between wholesale and retail should be 22-34% (dealer gross margin + reconditioning)

Respond ONLY with valid JSON (no markdown):
{"wholesale": 12275, "retail": 16450, "privateParty": 14325, "note": "Brief explanation of key valuation factors"}`,
              },
              {
                role: "user",
                content: `Calculate the wholesale auction value (MMR-style) for: ${vehicleDesc}. Mileage: ${mileageForValuation.toLocaleString()} (${mileageSource}). Condition: Grade ${grade}/5. History: ${histOwners} owner(s), ${histAccidents} accident(s), ${histTitleStatus} title${histFrameDamage ? ", frame damage" : ""}${histAirbagDeploy ? ", airbag deployed" : ""}${histFloodDamage ? ", flood damage" : ""}.`,
              },
            ],
            temperature: 0.15,
            max_tokens: 200,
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
      const grade = conditionGrade && typeof conditionGrade === "number" && conditionGrade >= 1 && conditionGrade <= 5 ? conditionGrade : 3;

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

      const conditionLabels: Record<number, string> = {
        1: "Rough — significant mechanical/cosmetic issues, may not pass inspection",
        2: "Below Average — noticeable wear, minor mechanical issues, cosmetic damage",
        3: "Average — normal wear for age/miles, runs and drives, no major issues",
        4: "Clean — above average condition, well maintained, minimal wear",
        5: "Outstanding — exceptional condition, like new, no visible wear",
      };
      const conditionLabel = conditionLabels[grade] || conditionLabels[3];

      const conditionAdjustments: Record<number, string> = {
        1: "Deduct 24-34% from baseline wholesale value. These vehicles often sell at auction for bottom-dollar.",
        2: "Deduct 9-16% from baseline wholesale value.",
        3: "Use baseline wholesale value (no condition adjustment).",
        4: "Add 4-9% to baseline wholesale value.",
        5: "Add 9-16% to baseline wholesale value.",
      };
      const conditionAdj = conditionAdjustments[grade] || conditionAdjustments[3];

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
                content: `You are a wholesale vehicle valuation algorithm modeled after Manheim MMR (Manheim Market Report) — the gold standard for wholesale auction pricing. You produce WHOLESALE AUCTION values, NOT retail or private-party values.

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

=== WHOLESALE VALUATION METHODOLOGY (MMR-STYLE) ===

STEP 1 — BASE DEPRECIATION FROM MSRP:
- Year 1: lose 22-28% of MSRP (avg 24%)
- Year 2: lose additional 14-18% (cumulative ~38-42%)
- Year 3: lose additional 11-14% (cumulative ~48-54%)
- Year 4: lose additional 8-11% (cumulative ~56-63%)
- Year 5: lose additional 7-9% (cumulative ~62-71%)
- Years 6-10: lose 4-7% per year
- Years 10+: lose 3-4% per year, floor at 8-12% of original MSRP
- WHOLESALE values are typically 18-28% BELOW retail/private-party asking prices

STEP 2 — MILEAGE ADJUSTMENT (per-mile depreciation):
- Average depreciation: $0.11/mile for ICE, $0.27/mile for EV
- Segment rates per 1,000 miles ABOVE expected:
  * Compact/sedan: -$125 to -$175 per 1,000 excess miles
  * Midsize sedan: -$150 to -$200 per 1,000 excess miles
  * Full-size/luxury sedan: -$200 to -$325 per 1,000 excess miles
  * Compact SUV: -$150 to -$225 per 1,000 excess miles
  * Midsize/Full SUV: -$175 to -$275 per 1,000 excess miles
  * Pickup truck: -$150 to -$250 per 1,000 excess miles
  * Sports car: -$225 to -$375 per 1,000 excess miles
- Below-average mileage: add 60-75% of the above rates per 1,000 miles below expected
- HARD CAP: Any vehicle over 200,000 miles wholesale max is $2,400-$6,750

STEP 3 — CONDITION GRADE ADJUSTMENT:
${conditionAdj}

STEP 4 — VEHICLE HISTORY ADJUSTMENT (AutoCheck-style):
- 1 owner: no deduction. 2 owners: -3%. 3 owners: -7%. 4+ owners: -12%
- 1 accident: -12%. 2 accidents: -23%. 3+ accidents: -35%
- Rebuilt title: -28%. Salvage title: -48%. Lemon/buyback: -38%
- Frame/structural damage: -32%. Airbag deployment: -18%. Flood damage: -42%
- These percentages stack (capped at 85% max total history deduction)
- Apply these BEFORE calculating the three output values

STEP 5 — SEGMENT & MARKET FACTORS:
- Pickup trucks and body-on-frame SUVs hold value 12-18% better than sedans
- Luxury vehicles depreciate 28-42% faster than mainstream
- Japanese brands (Toyota, Honda, Subaru) retain 6-12% more value
- Korean brands retain 3-7% more than domestic
- German luxury (BMW, Mercedes, Audi) depreciates fastest after year 3
- EVs depreciate ~2.4x faster per mile than ICE
- Diesel trucks command 8-14% premium over gas equivalents

STEP 6 — OUTPUT THREE VALUES:
1. "wholesale" = What this vehicle would sell for TODAY at a Manheim wholesale auction (the core MMR value)
2. "retail" = Estimated dealer retail asking price (wholesale + 22-34% dealer markup + reconditioning)
3. "privateParty" = What a private seller could realistically get (between wholesale and retail, typically wholesale + 11-18%)

Also identify the vehicle's body type, engine info, drivetrain, and other details based on your knowledge.

=== CRITICAL RULES ===
- Your wholesale value should match what a dealer would actually pay at auction, NOT what they'd sell it for
- Estimate the original MSRP for the vehicle and start from there.
- NEVER output round numbers ending in 000 or 500. Use precise values like $14,275 or $8,825 or $22,350. Real auction prices are never round.
- Be AGGRESSIVE with depreciation. Dealers complain when tools overvalue vehicles. It is MUCH better to be 8% too low than 4% too high.
- The spread between wholesale and retail should be 22-34% (dealer gross margin + reconditioning)

Respond ONLY with valid JSON (no markdown):
{"wholesale": 12275, "retail": 16450, "privateParty": 14325, "note": "Brief explanation of key valuation factors", "bodyStyle": "Sedan", "vehicleType": "PASSENGER CAR", "engineType": "2.5L 4-Cylinder", "driveType": "FWD", "transmission": "Automatic", "fuelType": "Gasoline", "cylinders": "4", "displacement": "2.5", "doors": "4", "msrp": 28500}`,
              },
              {
                role: "user",
                content: `Calculate the wholesale auction value (MMR-style) for: ${vehicleDesc}. Mileage: ${mileageForValuation.toLocaleString()} (${mileageSource}). Condition: Grade ${grade}/5. History: ${histOwners} owner(s), ${histAccidents} accident(s), ${histTitleStatus} title${histFrameDamage ? ", frame damage" : ""}${histAirbagDeploy ? ", airbag deployed" : ""}${histFloodDamage ? ", flood damage" : ""}.`,
              },
            ],
            temperature: 0.15,
            max_tokens: 350,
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

  return httpServer;
}

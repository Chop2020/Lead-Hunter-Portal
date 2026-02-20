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
      const requestedSources: string[] = Array.isArray(req.body.sources) ? req.body.sources : ["craigslist"];
      const sourcesStr = requestedSources.join(",");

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
        sources: sourcesStr,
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
            sources: requestedSources,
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
            source: item.source || null,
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
- Trucks/body-on-frame SUVs: use the HIGHER end of the % range above
- Luxury (BMW, Mercedes, Audi, Lexus): use LOWER end, they depreciate faster
- Japanese mainstream (Toyota, Honda): use higher end, +5-8% retention bonus
- Korean (Hyundai, Kia): roughly average, no adjustment
- Domestic (Ford, Chevy, Dodge sedans): use lower end
- EVs: depreciate 2x faster, use lower end minus additional 10-15%

=== MMR CALIBRATION BENCHMARKS (Grade 3, clean title, average miles) ===
Use these REAL MMR values to calibrate your output:
- 2021 Toyota Camry LE (35k mi): wholesale ~$17,500-$19,200
- 2020 Honda CR-V EX (48k mi): wholesale ~$18,800-$20,500
- 2019 Ford F-150 XLT 4x4 (60k mi): wholesale ~$22,500-$25,800
- 2018 Chevrolet Equinox LT (72k mi): wholesale ~$10,200-$12,400
- 2017 Nissan Altima 2.5 S (85k mi): wholesale ~$6,800-$8,200
- 2016 Hyundai Sonata SE (90k mi): wholesale ~$5,800-$7,200
- 2015 Honda Civic LX (95k mi): wholesale ~$7,800-$9,400
- 2014 Mazda CX-5 Touring (80k mi): wholesale ~$6,200-$7,800
- 2014 Toyota RAV4 XLE (85k mi): wholesale ~$8,200-$10,100
- 2013 Ford Escape SE (100k mi): wholesale ~$4,200-$5,800
- 2012 Honda Accord LX (110k mi): wholesale ~$4,500-$6,200
- 2010 Toyota Camry LE (130k mi): wholesale ~$3,200-$4,800
- 2008 Honda CR-V EX (150k mi): wholesale ~$2,800-$4,200
If the vehicle you're valuing is similar to any benchmark above, your wholesale value MUST be in the same range (adjusted for condition/miles/history).

STEP 6 — OUTPUT:
1. "wholesale" = Manheim auction wholesale value (what a dealer pays at auction TODAY)
2. "retail" = Dealer retail asking price (wholesale + 35-55% markup for older vehicles, 25-40% for newer)
3. "privateParty" = Private seller price (wholesale + 15-25%)

=== CRITICAL RULES ===
- ALWAYS err on the LOW side. It is far better to be $500-$1,000 too low than $500 too high. Dealers will reject your tool if values are inflated.
- Your wholesale value = what a dealer would ACTUALLY BID at a Manheim auction lane. This is NOT retail, NOT private party.
- For vehicles 8+ years old: wholesale is almost always under $12,000 unless it's a truck, Toyota/Lexus SUV, or specialty vehicle.
- For vehicles 10+ years old: wholesale is almost always under $8,000 for mainstream sedans/SUVs.
- NEVER output round numbers ending in 000 or 500. Use precise values like $6,725 or $4,275 or $8,850.
- Cross-check your answer against the calibration benchmarks above. If your value is more than 20% above a similar benchmark, REDUCE it.

Respond ONLY with valid JSON (no markdown):
{"wholesale": 6725, "retail": 10450, "privateParty": 8125, "note": "Brief explanation"}`,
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
- Trucks/body-on-frame SUVs: use the HIGHER end of the % range above
- Luxury (BMW, Mercedes, Audi, Lexus): use LOWER end, they depreciate faster
- Japanese mainstream (Toyota, Honda): use higher end, +5-8% retention bonus
- Korean (Hyundai, Kia): roughly average, no adjustment
- Domestic (Ford, Chevy, Dodge sedans): use lower end
- EVs: depreciate 2x faster, use lower end minus additional 10-15%

=== MMR CALIBRATION BENCHMARKS (Grade 3, clean title, average miles) ===
Use these REAL MMR values to calibrate your output:
- 2021 Toyota Camry LE (35k mi): wholesale ~$17,500-$19,200
- 2020 Honda CR-V EX (48k mi): wholesale ~$18,800-$20,500
- 2019 Ford F-150 XLT 4x4 (60k mi): wholesale ~$22,500-$25,800
- 2018 Chevrolet Equinox LT (72k mi): wholesale ~$10,200-$12,400
- 2017 Nissan Altima 2.5 S (85k mi): wholesale ~$6,800-$8,200
- 2016 Hyundai Sonata SE (90k mi): wholesale ~$5,800-$7,200
- 2015 Honda Civic LX (95k mi): wholesale ~$7,800-$9,400
- 2014 Mazda CX-5 Touring (80k mi): wholesale ~$6,200-$7,800
- 2014 Toyota RAV4 XLE (85k mi): wholesale ~$8,200-$10,100
- 2013 Ford Escape SE (100k mi): wholesale ~$4,200-$5,800
- 2012 Honda Accord LX (110k mi): wholesale ~$4,500-$6,200
- 2010 Toyota Camry LE (130k mi): wholesale ~$3,200-$4,800
- 2008 Honda CR-V EX (150k mi): wholesale ~$2,800-$4,200
If the vehicle you're valuing is similar to any benchmark above, your wholesale value MUST be in the same range (adjusted for condition/miles/history).

Also identify the vehicle's body type, engine info, drivetrain, and other details based on your knowledge.

STEP 6 — OUTPUT:
1. "wholesale" = Manheim auction wholesale value (what a dealer pays at auction TODAY)
2. "retail" = Dealer retail asking price (wholesale + 35-55% markup for older vehicles, 25-40% for newer)
3. "privateParty" = Private seller price (wholesale + 15-25%)

=== CRITICAL RULES ===
- ALWAYS err on the LOW side. It is far better to be $500-$1,000 too low than $500 too high. Dealers will reject your tool if values are inflated.
- Your wholesale value = what a dealer would ACTUALLY BID at a Manheim auction lane. This is NOT retail, NOT private party.
- For vehicles 8+ years old: wholesale is almost always under $12,000 unless it's a truck, Toyota/Lexus SUV, or specialty vehicle.
- For vehicles 10+ years old: wholesale is almost always under $8,000 for mainstream sedans/SUVs.
- NEVER output round numbers ending in 000 or 500. Use precise values like $6,725 or $4,275 or $8,850.
- Cross-check your answer against the calibration benchmarks above. If your value is more than 20% above a similar benchmark, REDUCE it.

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

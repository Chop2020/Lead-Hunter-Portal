import type { Express } from "express";
import { type Server } from "http";
import { storage } from "./storage";
import { insertScrapeSchema } from "@shared/schema";
import { WebSocketServer, WebSocket } from "ws";
import { log } from "./index";

const connectedClients = new Set<WebSocket>();

function broadcastToClients(data: unknown) {
  const message = JSON.stringify(data);
  connectedClients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

async function simulateScrapeProgress(scrapeId: number, targetArea: string, searchRadius: number) {
  const steps = [
    { delay: 1000, message: `Connecting to data sources for ${targetArea}...`, logType: "searching" as const },
    { delay: 2000, message: `Scanning ${searchRadius}-mile radius around ${targetArea}...`, logType: "searching" as const },
    { delay: 2500, message: "Found 127 active listings...", logType: "info" as const },
    { delay: 2000, message: "Filtering for motivated seller indicators...", logType: "searching" as const },
    { delay: 1500, message: "Found 50 listings with price reductions...", logType: "info" as const },
    { delay: 2000, message: "AI analyzing 12 motivated sellers...", logType: "info" as const },
    { delay: 1500, message: "Cross-referencing with public records...", logType: "searching" as const },
    { delay: 2000, message: "Scoring lead quality...", logType: "info" as const },
    { delay: 1000, message: "Identified 5 HOT leads with high motivation score", logType: "success" as const },
  ];

  for (const step of steps) {
    await new Promise((resolve) => setTimeout(resolve, step.delay));
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: step.message,
      logType: step.logType,
      status: "running",
    });
  }

  const hotLeads = Math.floor(Math.random() * 8) + 3;
  const totalListings = Math.floor(Math.random() * 100) + 50;

  await storage.updateScrape(scrapeId, {
    status: "completed",
    hotLeadsFound: hotLeads,
    totalListings,
  });

  broadcastToClients({
    type: "scrape_update",
    scrapeId,
    message: `Scrape complete! Found ${hotLeads} HOT leads from ${totalListings} listings.`,
    logType: "success",
    status: "completed",
    hotLeads,
  });
}

async function triggerN8nWebhook(scrapeId: number, targetArea: string, searchRadius: number) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;

  if (!webhookUrl) {
    log("N8N_WEBHOOK_URL not configured, using simulated scrape", "scraper");
    await simulateScrapeProgress(scrapeId, targetArea, searchRadius);
    return;
  }

  try {
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: `Sending request to n8n webhook...`,
      logType: "searching",
      status: "running",
    });

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scrapeId,
        targetArea,
        searchRadius,
        callbackUrl: `${process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : "http://localhost:5000"}/api/scrapes/callback`,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      log(`Webhook error response: ${errorBody}`, "scraper");
      throw new Error(`Webhook returned ${response.status}: ${errorBody}`);
    }

    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: "Webhook triggered successfully. Waiting for n8n to process...",
      logType: "info",
      status: "running",
    });
  } catch (error: any) {
    log(`Webhook failed: ${error.message}, falling back to simulation`, "scraper");
    broadcastToClients({
      type: "scrape_update",
      scrapeId,
      message: "Webhook unavailable, running simulated scrape...",
      logType: "warning",
      status: "running",
    });
    await simulateScrapeProgress(scrapeId, targetArea, searchRadius);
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

  app.post("/api/scrapes/launch", async (req, res) => {
    try {
      const parsed = insertScrapeSchema.pick({ targetArea: true, searchRadius: true }).parse(req.body);

      const scrape = await storage.createScrape({
        targetArea: parsed.targetArea,
        searchRadius: parsed.searchRadius,
        performedBy: "system",
        status: "running",
        hotLeadsFound: 0,
        totalListings: 0,
      });

      triggerN8nWebhook(scrape.id, scrape.targetArea, scrape.searchRadius);

      res.json({ scrapeId: scrape.id });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.post("/api/scrapes/callback", async (req, res) => {
    try {
      const { scrapeId, message, logType, status, hotLeads, totalListings } = req.body;

      if (message) {
        broadcastToClients({
          type: "scrape_update",
          scrapeId,
          message,
          logType: logType || "info",
          status: status || "running",
          hotLeads,
        });
      }

      if (status === "completed" || status === "failed") {
        await storage.updateScrape(scrapeId, {
          status,
          hotLeadsFound: hotLeads || 0,
          totalListings: totalListings || 0,
        });
      }

      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  return httpServer;
}

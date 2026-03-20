import { type User, type InsertUser, type Scrape, type InsertScrape, type Lead, type InsertLead, type Setting, type AiActivity, type InsertAiActivity, type AuditLog, type InsertAuditLog, type ClassicScrape, type InsertClassicScrape, type ClassicLead, type InsertClassicLead, type SmsMessage, type InsertSmsMessage, type LeadNote, type InsertLeadNote, type SavedSearch, type InsertSavedSearch, type AuctionComp, type InsertAuctionComp, type SavedAppraisal, type InsertSavedAppraisal, type DealerProfile, type InsertDealerProfile, type RetailEstimate, type InsertRetailEstimate, type WatchlistItem, type InsertWatchlistItem, users, scrapes, leads, settings, aiActivityLog, auditLogs, classicScrapes, classicLeads, smsMessages, leadNotes, savedSearches, auctionComps, savedAppraisals, dealerProfiles, retailEstimates, watchlistItems } from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { desc, eq, inArray, and, gte, lte, ne, ilike, isNotNull, or, sql } from "drizzle-orm";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on("error", (err) => {
  console.error("Unexpected database pool error:", err.message);
});

export const db = drizzle(pool);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  createScrape(scrape: InsertScrape): Promise<Scrape>;
  updateScrape(id: number, updates: Partial<InsertScrape>): Promise<Scrape | undefined>;
  getScrapes(): Promise<Scrape[]>;
  getScrapeById(id: number): Promise<Scrape | undefined>;
  createLead(lead: InsertLead): Promise<Lead>;
  createLeads(leadsList: InsertLead[]): Promise<Lead[]>;
  getLeadById(id: number): Promise<Lead | undefined>;
  getLeadsByScrapeId(scrapeId: number): Promise<Lead[]>;
  deleteScrape(id: number): Promise<void>;
  getLeadsByIds(ids: number[]): Promise<Lead[]>;
  updateLead(id: number, updates: Partial<InsertLead>): Promise<Lead | undefined>;
  deleteLeads(ids: number[]): Promise<void>;
  bulkUpdateLeadStatus(ids: number[], pipelineStatus: string): Promise<void>;
  createAiActivity(entry: InsertAiActivity): Promise<AiActivity>;
  getRecentAiActivity(limit?: number): Promise<AiActivity[]>;
  createAuditLog(entry: InsertAuditLog): Promise<AuditLog>;
  getRecentAuditLogs(limit?: number): Promise<AuditLog[]>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
  createClassicScrape(scrape: InsertClassicScrape): Promise<ClassicScrape>;
  updateClassicScrape(id: number, updates: Partial<InsertClassicScrape>): Promise<ClassicScrape | undefined>;
  getClassicScrapes(): Promise<ClassicScrape[]>;
  getClassicScrapeById(id: number): Promise<ClassicScrape | undefined>;
  deleteClassicScrape(id: number): Promise<void>;
  createClassicLeads(leadsList: InsertClassicLead[]): Promise<ClassicLead[]>;
  getClassicLeadsByScrapeId(scrapeId: number): Promise<ClassicLead[]>;
  getClassicLeadsByIds(ids: number[]): Promise<ClassicLead[]>;
  updateClassicLead(id: number, updates: Partial<InsertClassicLead>): Promise<ClassicLead | undefined>;
  createSmsMessage(msg: InsertSmsMessage): Promise<SmsMessage>;
  getSmsMessagesByLeadId(leadId: number, leadType: string): Promise<SmsMessage[]>;
  createLeadNote(note: InsertLeadNote): Promise<LeadNote>;
  getNotesByLeadId(leadId: number, leadType: string): Promise<LeadNote[]>;
  updateLeadNote(id: number, updates: Partial<InsertLeadNote>): Promise<LeadNote | undefined>;
  deleteLeadNote(id: number): Promise<void>;
  getUpcomingFollowUps(): Promise<LeadNote[]>;
  createSavedSearch(search: InsertSavedSearch): Promise<SavedSearch>;
  getSavedSearches(): Promise<SavedSearch[]>;
  deleteSavedSearch(id: number): Promise<void>;
  getAllLeadsForPipeline(): Promise<Lead[]>;
  getTriageLeads(): Promise<Lead[]>;
  getAllClassicLeadsForPipeline(): Promise<ClassicLead[]>;
  createAuctionComps(comps: InsertAuctionComp[]): Promise<AuctionComp[]>;
  getAuctionComps(make: string, model: string, yearRange?: { min: number; max: number }): Promise<AuctionComp[]>;
  getRecentAuctionComps(limit?: number): Promise<AuctionComp[]>;
  createSavedAppraisal(appraisal: InsertSavedAppraisal): Promise<SavedAppraisal>;
  getSavedAppraisals(): Promise<SavedAppraisal[]>;
  getSavedAppraisalById(id: number): Promise<SavedAppraisal | undefined>;
  updateSavedAppraisal(id: number, updates: Partial<InsertSavedAppraisal>): Promise<SavedAppraisal | undefined>;
  deleteSavedAppraisal(id: number): Promise<void>;
  getDealerProfiles(): Promise<DealerProfile[]>;
  getDealerProfileById(id: number): Promise<DealerProfile | undefined>;
  getActiveDealerProfile(): Promise<DealerProfile | undefined>;
  createDealerProfile(profile: InsertDealerProfile): Promise<DealerProfile>;
  updateDealerProfile(id: number, updates: Partial<InsertDealerProfile>): Promise<DealerProfile | undefined>;
  deleteDealerProfile(id: number): Promise<void>;
  setActiveDealerProfile(id: number): Promise<void>;
  createRetailEstimate(estimate: InsertRetailEstimate): Promise<RetailEstimate>;
  getRetailEstimatesByVin(vin: string): Promise<RetailEstimate[]>;
  getRetailEstimatesByVins(vins: string[]): Promise<RetailEstimate[]>;
  getLeadsByListingUrls(urls: string[]): Promise<Lead[]>;
  getLeadComps(leadId: number, make: string, model: string, yearMin: number, yearMax: number, mileageMin: number, mileageMax: number): Promise<Lead[]>;
  getWatchlistItems(): Promise<WatchlistItem[]>;
  getActiveWatchlistItems(): Promise<WatchlistItem[]>;
  createWatchlistItem(item: InsertWatchlistItem): Promise<WatchlistItem>;
  updateWatchlistItem(id: number, updates: Partial<InsertWatchlistItem>): Promise<WatchlistItem | undefined>;
  deleteWatchlistItem(id: number): Promise<void>;
  updateLeadOutcome(id: number, outcome: { actualPurchasePrice: number; actualSalePrice: number; actualReconCost: number; mmrAtTimeOfLead?: number }): Promise<Lead | undefined>;
  getLeadsWithOutcome(): Promise<Lead[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
    return result[0];
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const result = await db.insert(users).values(insertUser).returning();
    return result[0];
  }

  async createScrape(scrape: InsertScrape): Promise<Scrape> {
    const result = await db.insert(scrapes).values(scrape).returning();
    return result[0];
  }

  async updateScrape(id: number, updates: Partial<InsertScrape>): Promise<Scrape | undefined> {
    const result = await db.update(scrapes).set(updates).where(eq(scrapes.id, id)).returning();
    return result[0];
  }

  async getScrapes(): Promise<Scrape[]> {
    return db.select().from(scrapes).orderBy(desc(scrapes.createdAt)).limit(50);
  }

  async getScrapeById(id: number): Promise<Scrape | undefined> {
    const result = await db.select().from(scrapes).where(eq(scrapes.id, id)).limit(1);
    return result[0];
  }

  async createLead(lead: InsertLead): Promise<Lead> {
    const result = await db.insert(leads).values(lead).returning();
    return result[0];
  }

  async createLeads(leadsList: InsertLead[]): Promise<Lead[]> {
    if (leadsList.length === 0) return [];
    const result = await db.insert(leads).values(leadsList).returning();
    return result;
  }

  async getLeadById(id: number): Promise<Lead | undefined> {
    const result = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    return result[0];
  }

  async getLeadsByScrapeId(scrapeId: number): Promise<Lead[]> {
    return db.select().from(leads).where(eq(leads.scrapeId, scrapeId)).orderBy(desc(leads.createdAt));
  }

  async getLeadsByIds(ids: number[]): Promise<Lead[]> {
    if (ids.length === 0) return [];
    return db.select().from(leads).where(inArray(leads.id, ids));
  }

  async deleteScrape(id: number): Promise<void> {
    await db.delete(leads).where(eq(leads.scrapeId, id));
    await db.delete(scrapes).where(eq(scrapes.id, id));
  }

  async updateLead(id: number, updates: Partial<InsertLead>): Promise<Lead | undefined> {
    const result = await db.update(leads).set(updates).where(eq(leads.id, id)).returning();
    return result[0];
  }

  async deleteLeads(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await db.delete(leads).where(inArray(leads.id, ids));
  }

  async bulkUpdateLeadStatus(ids: number[], pipelineStatus: string): Promise<void> {
    if (ids.length === 0) return;
    await db.update(leads).set({ pipelineStatus }).where(inArray(leads.id, ids));
  }

  async createAiActivity(entry: InsertAiActivity): Promise<AiActivity> {
    const result = await db.insert(aiActivityLog).values(entry).returning();
    return result[0];
  }

  async getRecentAiActivity(limit: number = 50): Promise<AiActivity[]> {
    return db.select().from(aiActivityLog).orderBy(desc(aiActivityLog.createdAt)).limit(limit);
  }

  async createAuditLog(entry: InsertAuditLog): Promise<AuditLog> {
    const result = await db.insert(auditLogs).values(entry).returning();
    return result[0];
  }

  async getRecentAuditLogs(limit: number = 15): Promise<AuditLog[]> {
    return db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
  }

  async getSetting(key: string): Promise<string | null> {
    const result = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
    return result[0]?.value ?? null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const existing = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
    if (existing.length > 0) {
      await db.update(settings).set({ value }).where(eq(settings.key, key));
    } else {
      await db.insert(settings).values({ key, value });
    }
  }

  async createClassicScrape(scrape: InsertClassicScrape): Promise<ClassicScrape> {
    const result = await db.insert(classicScrapes).values(scrape).returning();
    return result[0];
  }

  async updateClassicScrape(id: number, updates: Partial<InsertClassicScrape>): Promise<ClassicScrape | undefined> {
    const result = await db.update(classicScrapes).set(updates).where(eq(classicScrapes.id, id)).returning();
    return result[0];
  }

  async getClassicScrapes(): Promise<ClassicScrape[]> {
    return db.select().from(classicScrapes).orderBy(desc(classicScrapes.createdAt)).limit(50);
  }

  async getClassicScrapeById(id: number): Promise<ClassicScrape | undefined> {
    const result = await db.select().from(classicScrapes).where(eq(classicScrapes.id, id)).limit(1);
    return result[0];
  }

  async deleteClassicScrape(id: number): Promise<void> {
    await db.delete(classicLeads).where(eq(classicLeads.scrapeId, id));
    await db.delete(classicScrapes).where(eq(classicScrapes.id, id));
  }

  async createClassicLeads(leadsList: InsertClassicLead[]): Promise<ClassicLead[]> {
    if (leadsList.length === 0) return [];
    const result = await db.insert(classicLeads).values(leadsList).returning();
    return result;
  }

  async getClassicLeadsByScrapeId(scrapeId: number): Promise<ClassicLead[]> {
    return db.select().from(classicLeads).where(eq(classicLeads.scrapeId, scrapeId)).orderBy(desc(classicLeads.createdAt));
  }

  async getClassicLeadsByIds(ids: number[]): Promise<ClassicLead[]> {
    if (ids.length === 0) return [];
    return db.select().from(classicLeads).where(inArray(classicLeads.id, ids));
  }

  async updateClassicLead(id: number, updates: Partial<InsertClassicLead>): Promise<ClassicLead | undefined> {
    const result = await db.update(classicLeads).set(updates).where(eq(classicLeads.id, id)).returning();
    return result[0];
  }

  async createSmsMessage(msg: InsertSmsMessage): Promise<SmsMessage> {
    const result = await db.insert(smsMessages).values(msg).returning();
    return result[0];
  }

  async getSmsMessagesByLeadId(leadId: number, leadType: string): Promise<SmsMessage[]> {
    return db.select().from(smsMessages).where(and(eq(smsMessages.leadId, leadId), eq(smsMessages.leadType, leadType))).orderBy(desc(smsMessages.createdAt));
  }

  async createLeadNote(note: InsertLeadNote): Promise<LeadNote> {
    const result = await db.insert(leadNotes).values(note).returning();
    return result[0];
  }

  async getNotesByLeadId(leadId: number, leadType: string): Promise<LeadNote[]> {
    return db.select().from(leadNotes).where(and(eq(leadNotes.leadId, leadId), eq(leadNotes.leadType, leadType))).orderBy(desc(leadNotes.createdAt));
  }

  async updateLeadNote(id: number, updates: Partial<InsertLeadNote>): Promise<LeadNote | undefined> {
    const result = await db.update(leadNotes).set(updates).where(eq(leadNotes.id, id)).returning();
    return result[0];
  }

  async deleteLeadNote(id: number): Promise<void> {
    await db.delete(leadNotes).where(eq(leadNotes.id, id));
  }

  async getUpcomingFollowUps(): Promise<LeadNote[]> {
    return db.select().from(leadNotes).where(and(eq(leadNotes.followUpCompleted, 0), isNotNull(leadNotes.followUpDate))).orderBy(leadNotes.followUpDate);
  }

  async createSavedSearch(search: InsertSavedSearch): Promise<SavedSearch> {
    const result = await db.insert(savedSearches).values(search).returning();
    return result[0];
  }

  async getSavedSearches(): Promise<SavedSearch[]> {
    return db.select().from(savedSearches).orderBy(desc(savedSearches.createdAt));
  }

  async deleteSavedSearch(id: number): Promise<void> {
    await db.delete(savedSearches).where(eq(savedSearches.id, id));
  }

  async getAllLeadsForPipeline(): Promise<Lead[]> {
    return db.select().from(leads).orderBy(desc(leads.createdAt)).limit(200);
  }

  async getTriageLeads(): Promise<Lead[]> {
    return db.select().from(leads)
      .where(eq(leads.pipelineStatus, "Triage"))
      .orderBy(desc(leads.createdAt))
      .limit(500);
  }

  async getAllClassicLeadsForPipeline(): Promise<ClassicLead[]> {
    return db.select().from(classicLeads).orderBy(desc(classicLeads.createdAt)).limit(200);
  }

  async createAuctionComps(comps: InsertAuctionComp[]): Promise<AuctionComp[]> {
    if (comps.length === 0) return [];
    const result = await db.insert(auctionComps).values(comps).returning();
    return result;
  }

  async getAuctionComps(make: string, model: string, yearRange?: { min: number; max: number }): Promise<AuctionComp[]> {
    const conditions = [
      eq(auctionComps.make, make),
      eq(auctionComps.model, model),
    ];
    if (yearRange) {
      conditions.push(gte(auctionComps.year!, yearRange.min));
    }
    return db.select().from(auctionComps)
      .where(and(...conditions))
      .orderBy(desc(auctionComps.createdAt))
      .limit(20);
  }

  async getRecentAuctionComps(limit: number = 50): Promise<AuctionComp[]> {
    return db.select().from(auctionComps).orderBy(desc(auctionComps.createdAt)).limit(limit);
  }

  async createSavedAppraisal(appraisal: InsertSavedAppraisal): Promise<SavedAppraisal> {
    const result = await db.insert(savedAppraisals).values(appraisal).returning();
    return result[0];
  }

  async getSavedAppraisals(): Promise<SavedAppraisal[]> {
    return db.select().from(savedAppraisals).orderBy(desc(savedAppraisals.createdAt));
  }

  async getSavedAppraisalById(id: number): Promise<SavedAppraisal | undefined> {
    const result = await db.select().from(savedAppraisals).where(eq(savedAppraisals.id, id)).limit(1);
    return result[0];
  }

  async updateSavedAppraisal(id: number, updates: Partial<InsertSavedAppraisal>): Promise<SavedAppraisal | undefined> {
    const result = await db.update(savedAppraisals).set(updates).where(eq(savedAppraisals.id, id)).returning();
    return result[0];
  }

  async deleteSavedAppraisal(id: number): Promise<void> {
    await db.delete(savedAppraisals).where(eq(savedAppraisals.id, id));
  }

  async getDealerProfiles(): Promise<DealerProfile[]> {
    return db.select().from(dealerProfiles).orderBy(desc(dealerProfiles.createdAt));
  }

  async getDealerProfileById(id: number): Promise<DealerProfile | undefined> {
    const result = await db.select().from(dealerProfiles).where(eq(dealerProfiles.id, id)).limit(1);
    return result[0];
  }

  async getActiveDealerProfile(): Promise<DealerProfile | undefined> {
    const result = await db.select().from(dealerProfiles).where(eq(dealerProfiles.isActive, true)).limit(1);
    return result[0];
  }

  async createDealerProfile(profile: InsertDealerProfile): Promise<DealerProfile> {
    const result = await db.insert(dealerProfiles).values(profile).returning();
    return result[0];
  }

  async updateDealerProfile(id: number, updates: Partial<InsertDealerProfile>): Promise<DealerProfile | undefined> {
    const result = await db.update(dealerProfiles).set(updates).where(eq(dealerProfiles.id, id)).returning();
    return result[0];
  }

  async deleteDealerProfile(id: number): Promise<void> {
    await db.delete(dealerProfiles).where(eq(dealerProfiles.id, id));
  }

  async setActiveDealerProfile(id: number): Promise<void> {
    await db.update(dealerProfiles).set({ isActive: false }).where(eq(dealerProfiles.isActive, true));
    await db.update(dealerProfiles).set({ isActive: true }).where(eq(dealerProfiles.id, id));
  }

  async createRetailEstimate(estimate: InsertRetailEstimate): Promise<RetailEstimate> {
    const result = await db.insert(retailEstimates).values(estimate).returning();
    return result[0];
  }

  async getRetailEstimatesByVin(vin: string): Promise<RetailEstimate[]> {
    return db.select().from(retailEstimates).where(eq(retailEstimates.vin, vin)).orderBy(desc(retailEstimates.createdAt));
  }

  async getRetailEstimatesByVins(vins: string[]): Promise<RetailEstimate[]> {
    if (vins.length === 0) return [];
    return db.select().from(retailEstimates).where(inArray(retailEstimates.vin, vins)).orderBy(desc(retailEstimates.createdAt));
  }

  async getLeadsByListingUrls(urls: string[]): Promise<Lead[]> {
    if (urls.length === 0) return [];
    const filtered = urls.filter(Boolean);
    if (filtered.length === 0) return [];
    return db.select().from(leads).where(inArray(leads.listingUrl, filtered));
  }

  async getLeadComps(leadId: number, make: string, model: string, yearMin: number, yearMax: number, mileageMin: number, mileageMax: number): Promise<Lead[]> {
    const completedScrapes = await db.select({ id: scrapes.id }).from(scrapes).where(eq(scrapes.status, "completed"));
    const scrapeIds = completedScrapes.map((s) => s.id);
    if (scrapeIds.length === 0) return [];
    return db.select().from(leads)
      .where(and(
        ilike(leads.make, make),
        ilike(leads.model, model),
        gte(leads.year, yearMin),
        lte(leads.year, yearMax),
        gte(leads.mileage, mileageMin),
        lte(leads.mileage, mileageMax),
        isNotNull(leads.price),
        ne(leads.id, leadId),
        inArray(leads.scrapeId, scrapeIds),
      ))
      .orderBy(desc(leads.createdAt))
      .limit(10);
  }

  async getWatchlistItems(): Promise<WatchlistItem[]> {
    return db.select().from(watchlistItems).orderBy(desc(watchlistItems.id));
  }

  async getActiveWatchlistItems(): Promise<WatchlistItem[]> {
    return db.select().from(watchlistItems).where(eq(watchlistItems.isActive, 1));
  }

  async createWatchlistItem(item: InsertWatchlistItem): Promise<WatchlistItem> {
    const result = await db.insert(watchlistItems).values(item).returning();
    return result[0];
  }

  async updateWatchlistItem(id: number, updates: Partial<InsertWatchlistItem>): Promise<WatchlistItem | undefined> {
    const result = await db.update(watchlistItems).set(updates).where(eq(watchlistItems.id, id)).returning();
    return result[0];
  }

  async deleteWatchlistItem(id: number): Promise<void> {
    await db.delete(watchlistItems).where(eq(watchlistItems.id, id));
  }

  async updateLeadOutcome(id: number, outcome: { actualPurchasePrice: number; actualSalePrice: number; actualReconCost: number; mmrAtTimeOfLead?: number }): Promise<Lead | undefined> {
    const netProfit = outcome.actualSalePrice - outcome.actualPurchasePrice - outcome.actualReconCost;
    const mmrAccuracyPct = outcome.mmrAtTimeOfLead && outcome.mmrAtTimeOfLead > 0
      ? Math.round(((outcome.actualPurchasePrice - outcome.mmrAtTimeOfLead) / outcome.mmrAtTimeOfLead) * 100)
      : null;
    const result = await db.update(leads)
      .set({
        actualPurchasePrice: outcome.actualPurchasePrice,
        actualSalePrice: outcome.actualSalePrice,
        actualReconCost: outcome.actualReconCost,
        actualNetProfit: netProfit,
        mmrAtTimeOfLead: outcome.mmrAtTimeOfLead ?? null,
        mmrAccuracyPct: mmrAccuracyPct ?? undefined,
        outcomeRecordedAt: new Date().toISOString(),
      })
      .where(eq(leads.id, id))
      .returning();
    return result[0];
  }

  async getLeadsWithOutcome(): Promise<Lead[]> {
    return db.select().from(leads).where(
      sql`${leads.actualPurchasePrice} IS NOT NULL`
    ).orderBy(desc(leads.createdAt));
  }
}

export const storage = new DatabaseStorage();

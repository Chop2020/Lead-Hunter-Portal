import { type User, type InsertUser, type Scrape, type InsertScrape, type Lead, type InsertLead, type Setting, type AiActivity, type InsertAiActivity, type AuditLog, type InsertAuditLog, users, scrapes, leads, settings, aiActivityLog, auditLogs } from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { desc, eq, inArray } from "drizzle-orm";
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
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
  getLeadsByScrapeId(scrapeId: number): Promise<Lead[]>;
  deleteScrape(id: number): Promise<void>;
  getLeadsByIds(ids: number[]): Promise<Lead[]>;
  updateLead(id: number, updates: Partial<InsertLead>): Promise<Lead | undefined>;
  createAiActivity(entry: InsertAiActivity): Promise<AiActivity>;
  getRecentAiActivity(limit?: number): Promise<AiActivity[]>;
  createAuditLog(entry: InsertAuditLog): Promise<AuditLog>;
  getRecentAuditLogs(limit?: number): Promise<AuditLog[]>;
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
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
}

export const storage = new DatabaseStorage();

import { type User, type InsertUser, type Scrape, type InsertScrape, users, scrapes } from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { desc, eq } from "drizzle-orm";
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
}

export const storage = new DatabaseStorage();

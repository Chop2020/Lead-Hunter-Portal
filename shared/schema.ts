import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, serial } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const scrapes = pgTable("scrapes", {
  id: serial("id").primaryKey(),
  targetArea: text("target_area").notNull(),
  searchRadius: integer("search_radius").notNull(),
  performedBy: text("performed_by").notNull().default("system"),
  hotLeadsFound: integer("hot_leads_found").notNull().default(0),
  totalListings: integer("total_listings").notNull().default(0),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertScrapeSchema = createInsertSchema(scrapes).omit({
  id: true,
  createdAt: true,
});

export type InsertScrape = z.infer<typeof insertScrapeSchema>;
export type Scrape = typeof scrapes.$inferSelect;

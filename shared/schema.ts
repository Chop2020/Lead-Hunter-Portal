import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, serial, jsonb } from "drizzle-orm/pg-core";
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

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  scrapeId: integer("scrape_id").notNull(),
  title: text("title").notNull(),
  price: integer("price"),
  mileage: integer("mileage"),
  year: integer("year"),
  make: text("make"),
  model: text("model"),
  trim: text("trim"),
  vin: text("vin"),
  exteriorColor: text("exterior_color"),
  interiorColor: text("interior_color"),
  engine: text("engine"),
  transmission: text("transmission"),
  driveType: text("drive_type"),
  fuelType: text("fuel_type"),
  dealerName: text("dealer_name"),
  dealerPhone: text("dealer_phone"),
  dealerAddress: text("dealer_address"),
  listingUrl: text("listing_url"),
  imageUrl: text("image_url"),
  isHot: integer("is_hot").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertLeadSchema = createInsertSchema(leads).omit({
  id: true,
  createdAt: true,
});

export type InsertLead = z.infer<typeof insertLeadSchema>;
export type Lead = typeof leads.$inferSelect;

export const settings = pgTable("settings", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
});

export const insertSettingSchema = createInsertSchema(settings).omit({
  id: true,
});

export type InsertSetting = z.infer<typeof insertSettingSchema>;
export type Setting = typeof settings.$inferSelect;

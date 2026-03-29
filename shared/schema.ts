import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, real, timestamp, serial, jsonb, pgEnum, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const agentStatusEnum = pgEnum("agent_status", ["Analyzing", "Completed", "Flagged"]);
export const pipelineStatusEnum = pgEnum("pipeline_status", ["New", "Contacted", "Negotiating", "Purchased", "Passed", "Street Lead", "Triage", "CashOfferSent", "HotCashLead", "BoughtInventory"]);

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
  sources: text("sources").notNull().default("craigslist"),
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
  source: text("source").default("craigslist"),
  isHot: integer("is_hot").notNull().default(0),
  motivationScore: integer("motivation_score"),
  aiReasoning: text("ai_reasoning"),
  agentStatus: agentStatusEnum("agent_status").default("Analyzing"),
  pipelineStatus: pipelineStatusEnum("pipeline_status").default("New"),
  duplicateOf: integer("duplicate_of"),
  dealScore: integer("deal_score"),
  marketValue: integer("market_value"),
  daysOnMarket: integer("days_on_market"),
  dealScoreBreakdown: text("deal_score_breakdown"),
  retailCeiling: integer("retail_ceiling"),
  liquidityScore: integer("liquidity_score"),
  adjMmrManual: integer("adj_mmr_manual"),
  mmrConditionGrade: real("mmr_condition_grade"),
  photos: text("photos").array(),
  listingPhotos: text("listing_photos").array(),
  sellerName: text("seller_name"),
  sellerPhone: text("seller_phone"),
  sellerEmail: text("seller_email"),
  estimateHigh: integer("estimate_high"),
  estimateLow: integer("estimate_low"),
  deductions: text("deductions"),
  aiDamageFindings: text("ai_damage_findings"),
  cashOfferSentAt: timestamp("cash_offer_sent_at"),
  cashOfferFollowUpAt: timestamp("cash_offer_follow_up_at"),
  finalOfferPrice: integer("final_offer_price"),
  signatureDataUrl: text("signature_data_url"),
  purchasedAt: timestamp("purchased_at"),
  valuationTier: text("valuation_tier").default("STANDARD"),
  classicConsensusValue: integer("classic_consensus_value"),
  classicEnthusiastValue: integer("classic_enthusiast_value"),
  classicAuctionAvg: integer("classic_auction_avg"),
  classicPromotedAt: timestamp("classic_promoted_at"),
  sentinelAddedAt: timestamp("sentinel_added_at"),
  priceHistory: text("price_history").default("[]"),
  priceDropCount: integer("price_drop_count").default(0),
  originalPrice: integer("original_price"),
  lastPriceDrop: integer("last_price_drop"),
  priceDropPct: integer("price_drop_pct"),
  actualPurchasePrice: integer("actual_purchase_price"),
  actualSalePrice: integer("actual_sale_price"),
  actualReconCost: integer("actual_recon_cost"),
  actualNetProfit: integer("actual_net_profit"),
  mmrAtTimeOfLead: integer("mmr_at_time_of_lead"),
  mmrRetailAtTime: integer("mmr_retail_at_time"),
  mmrAccuracyPct: integer("mmr_accuracy_pct"),
  outcomeRecordedAt: text("outcome_recorded_at"),
  auctionEndsAt: text("auction_ends_at"),
  // Regional market data — stamped at scrape time, refreshable on-demand
  zipCode: text("zip_code"),
  regionalMarketValue: integer("regional_market_value"),
  regionalRetailValue: integer("regional_retail_value"),
  regionalTradeIn: integer("regional_trade_in"),
  regionalDataSource: text("regional_data_source"),
  regionalCompsCount: integer("regional_comps_count"),
  regionalAvgDOM: integer("regional_avg_dom"),
  regionalAvgPrice: integer("regional_avg_price"),
  regionalMinPrice: integer("regional_min_price"),
  regionalMarketDaysSupply: integer("regional_market_days_supply"),
  regionalDataFetchedAt: text("regional_data_fetched_at"),
  regionalConfidence: integer("regional_confidence"),
  // Recall & safety data — stamped at scrape time, refreshable on-demand
  recallCount: integer("recall_count").default(0),
  recallOpenCount: integer("recall_open_count").default(0),
  recallCriticalCount: integer("recall_critical_count").default(0),
  recallCompletedCount: integer("recall_completed_count").default(0),
  recallSummary: text("recall_summary"),
  recallCheckedAt: text("recall_checked_at"),
  recallCheckSource: text("recall_check_source"),
  hasCriticalRecall: integer("has_critical_recall").default(0),
  recallMmrImpact: integer("recall_mmr_impact").default(0),
  // Mileage estimation — set when no mileage found in listing
  mileageEstimated: integer("mileage_estimated").default(0),
  estimatedMileage: integer("estimated_mileage"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertLeadSchema = createInsertSchema(leads).omit({
  id: true,
  createdAt: true,
});

export type InsertLead = z.infer<typeof insertLeadSchema>;
export type Lead = typeof leads.$inferSelect;

export const aiActivityLog = pgTable("ai_activity_log", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id"),
  leadTitle: text("lead_title").notNull(),
  motivationScore: integer("motivation_score"),
  decision: text("decision").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAiActivitySchema = createInsertSchema(aiActivityLog).omit({
  id: true,
  createdAt: true,
});

export type InsertAiActivity = z.infer<typeof insertAiActivitySchema>;
export type AiActivity = typeof aiActivityLog.$inferSelect;

export const auditLevelEnum = pgEnum("audit_level", ["Info", "Success", "Warning"]);

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  message: text("message").notNull(),
  level: auditLevelEnum("level").notNull().default("Info"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAuditLogSchema = createInsertSchema(auditLogs).omit({
  id: true,
  createdAt: true,
});

export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;
export type AuditLog = typeof auditLogs.$inferSelect;

export const classicScrapes = pgTable("classic_scrapes", {
  id: serial("id").primaryKey(),
  targetArea: text("target_area").notNull(),
  searchRadius: integer("search_radius").notNull(),
  performedBy: text("performed_by").notNull().default("system"),
  hotLeadsFound: integer("hot_leads_found").notNull().default(0),
  totalListings: integer("total_listings").notNull().default(0),
  status: text("status").notNull().default("pending"),
  sources: text("sources").notNull().default("craigslist"),
  searchKeywords: text("search_keywords"),
  era: text("era"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertClassicScrapeSchema = createInsertSchema(classicScrapes).omit({
  id: true,
  createdAt: true,
});

export type InsertClassicScrape = z.infer<typeof insertClassicScrapeSchema>;
export type ClassicScrape = typeof classicScrapes.$inferSelect;

export const classicLeads = pgTable("classic_leads", {
  id: serial("id").primaryKey(),
  scrapeId: integer("scrape_id").notNull(),
  title: text("title").notNull(),
  price: integer("price"),
  year: integer("year"),
  make: text("make"),
  model: text("model"),
  trim: text("trim"),
  bodyStyle: text("body_style"),
  engine: text("engine"),
  transmission: text("transmission"),
  exteriorColor: text("exterior_color"),
  mileage: integer("mileage"),
  vin: text("vin"),
  listingUrl: text("listing_url"),
  imageUrl: text("image_url"),
  source: text("source").default("craigslist"),
  location: text("location"),
  era: text("era"),
  restorationStatus: text("restoration_status"),
  auctionEstimateLow: integer("auction_estimate_low"),
  auctionEstimateHigh: integer("auction_estimate_high"),
  valuationConfidence: integer("valuation_confidence"),
  isHot: integer("is_hot").notNull().default(0),
  dealScore: integer("deal_score"),
  aiReasoning: text("ai_reasoning"),
  agentStatus: agentStatusEnum("agent_status").default("Analyzing"),
  pipelineStatus: pipelineStatusEnum("pipeline_status").default("New"),
  duplicateOf: integer("duplicate_of"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertClassicLeadSchema = createInsertSchema(classicLeads).omit({
  id: true,
  createdAt: true,
});

export type InsertClassicLead = z.infer<typeof insertClassicLeadSchema>;
export type ClassicLead = typeof classicLeads.$inferSelect;

export const smsMessages = pgTable("sms_messages", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id"),
  leadType: text("lead_type").notNull().default("regular"),
  phoneNumber: text("phone_number").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("sent"),
  direction: text("direction").notNull().default("outbound"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSmsMessageSchema = createInsertSchema(smsMessages).omit({
  id: true,
  createdAt: true,
});

export type InsertSmsMessage = z.infer<typeof insertSmsMessageSchema>;
export type SmsMessage = typeof smsMessages.$inferSelect;

export const leadNotes = pgTable("lead_notes", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull(),
  leadType: text("lead_type").notNull().default("regular"),
  note: text("note").notNull(),
  followUpDate: timestamp("follow_up_date"),
  followUpCompleted: integer("follow_up_completed").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertLeadNoteSchema = createInsertSchema(leadNotes).omit({
  id: true,
  createdAt: true,
});

export type InsertLeadNote = z.infer<typeof insertLeadNoteSchema>;
export type LeadNote = typeof leadNotes.$inferSelect;

export const savedSearches = pgTable("saved_searches", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  searchType: text("search_type").notNull().default("regular"),
  targetArea: text("target_area").notNull(),
  searchRadius: integer("search_radius").notNull(),
  sources: text("sources").notNull().default("craigslist"),
  searchKeywords: text("search_keywords"),
  era: text("era"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSavedSearchSchema = createInsertSchema(savedSearches).omit({
  id: true,
  createdAt: true,
});

export type InsertSavedSearch = z.infer<typeof insertSavedSearchSchema>;
export type SavedSearch = typeof savedSearches.$inferSelect;

export const auctionComps = pgTable("auction_comps", {
  id: serial("id").primaryKey(),
  source: text("source").notNull().default("hibid"),
  title: text("title").notNull(),
  year: integer("year"),
  make: text("make"),
  model: text("model"),
  trim: text("trim"),
  vin: text("vin"),
  mileage: integer("mileage"),
  soldPrice: integer("sold_price"),
  auctionDate: text("auction_date"),
  auctionHouse: text("auction_house"),
  location: text("location"),
  condition: text("condition"),
  imageUrl: text("image_url"),
  listingUrl: text("listing_url"),
  lotNumber: text("lot_number"),
  bidCount: integer("bid_count"),
  buyerPremium: text("buyer_premium"),
  status: text("status").notNull().default("sold"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertAuctionCompSchema = createInsertSchema(auctionComps).omit({
  id: true,
  createdAt: true,
});

export type InsertAuctionComp = z.infer<typeof insertAuctionCompSchema>;
export type AuctionComp = typeof auctionComps.$inferSelect;

export const savedAppraisals = pgTable("saved_appraisals", {
  id: serial("id").primaryKey(),
  vin: text("vin"),
  year: text("year"),
  make: text("make"),
  model: text("model"),
  trim: text("trim"),
  bodyStyle: text("body_style"),
  mileage: integer("mileage"),
  conditionGrade: real("condition_grade"),
  wholesaleValue: integer("wholesale_value"),
  privatePartyValue: integer("private_party_value"),
  retailValue: integer("retail_value"),
  adjustedWholesale: integer("adjusted_wholesale"),
  adjustedPrivateParty: integer("adjusted_private_party"),
  adjustedRetail: integer("adjusted_retail"),
  totalDeductions: integer("total_deductions"),
  reconCosts: integer("recon_costs"),
  auctionSource: text("auction_source"),
  maxBid: integer("max_bid"),
  buyerPremium: real("buyer_premium"),
  transportCost: integer("transport_cost"),
  psiCost: integer("psi_cost"),
  targetProfit: integer("target_profit"),
  notes: text("notes"),
  folder: text("folder"),
  historyDeductionPct: integer("history_deduction_pct"),
  conditionDeductionAmt: integer("condition_deduction_amt"),
  reliabilityDeductionAmt: integer("reliability_deduction_amt"),
  recallDeductionAmt: integer("recall_deduction_amt"),
  regionalAvgDom: integer("regional_avg_dom"),
  regionalListingCount: integer("regional_listing_count"),
  nhtsaSafetyRating: integer("nhtsa_safety_rating"),
  recallOpenCount: integer("recall_open_count"),
  recallCriticalCount: integer("recall_critical_count"),
  dealVerdict: text("deal_verdict"),
  velocityScore: real("velocity_score"),
  daysToBreakeven: integer("days_to_breakeven"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertSavedAppraisalSchema = createInsertSchema(savedAppraisals).omit({
  id: true,
  createdAt: true,
});

export type InsertSavedAppraisal = z.infer<typeof insertSavedAppraisalSchema>;
export type SavedAppraisal = typeof savedAppraisals.$inferSelect;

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

export const dealerProfiles = pgTable("dealer_profiles", {
  id: serial("id").primaryKey(),
  businessName: text("business_name").notNull(),
  licenseNumber: text("license_number").notNull(),
  taxId: text("tax_id").notNull(),
  address: text("address").notNull(),
  contactPhone: text("contact_phone"),
  isActive: boolean("is_active").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertDealerProfileSchema = createInsertSchema(dealerProfiles).omit({
  id: true,
  createdAt: true,
});

export type InsertDealerProfile = z.infer<typeof insertDealerProfileSchema>;
export type DealerProfile = typeof dealerProfiles.$inferSelect;

export const retailEstimates = pgTable("retail_estimates", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id"),
  vin: text("vin").notNull(),
  source: text("source").notNull(),
  retailPrice: integer("retail_price"),
  retailLow: integer("retail_low"),
  retailHigh: integer("retail_high"),
  matchType: text("match_type"),
  compsCount: integer("comps_count"),
  method: text("method"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertRetailEstimateSchema = createInsertSchema(retailEstimates).omit({
  id: true,
  createdAt: true,
});

export type InsertRetailEstimate = z.infer<typeof insertRetailEstimateSchema>;
export type RetailEstimate = typeof retailEstimates.$inferSelect;

export const watchlistItems = pgTable("watchlist_items", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  make: text("make"),
  model: text("model"),
  yearMin: integer("year_min"),
  yearMax: integer("year_max"),
  mileageMax: integer("mileage_max"),
  priceMax: integer("price_max"),
  minDealScore: integer("min_deal_score").default(60),
  location: text("location"),
  radiusMiles: integer("radius_miles").default(100),
  isActive: integer("is_active").default(1),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
  lastTriggered: text("last_triggered"),
  triggerCount: integer("trigger_count").default(0),
});

export const insertWatchlistItemSchema = createInsertSchema(watchlistItems).omit({
  id: true,
  createdAt: true,
});

export type InsertWatchlistItem = z.infer<typeof insertWatchlistItemSchema>;
export type WatchlistItem = typeof watchlistItems.$inferSelect;

export const auctionHouses = pgTable("auction_houses", {
  id:          serial("id").primaryKey(),
  name:        text("name").notNull(),
  location:    text("location"),
  type:        text("type").default("physical"),
  notes:       text("notes"),
  color:       text("color").default("#3b82f6"),
  isActive:    integer("is_active").default(1),
  createdAt:   text("created_at").default(sql`CURRENT_TIMESTAMP`),
  lastVisited: text("last_visited"),
  visitCount:  integer("visit_count").default(0),
  avgAccuracy: integer("avg_accuracy"),
  avgProfit:   integer("avg_profit"),
});

export const auctionSessions = pgTable("auction_sessions", {
  id:               serial("id").primaryKey(),
  auctionHouseId:   integer("auction_house_id").references(() => auctionHouses.id),
  name:             text("name"),
  sessionDate:      text("session_date").notNull(),
  startTime:        text("start_time"),
  location:         text("location"),
  notes:            text("notes"),
  status:           text("status").default("active"),
  vehicleCount:     integer("vehicle_count").default(0),
  boughtCount:      integer("bought_count").default(0),
  passedCount:      integer("passed_count").default(0),
  outbidCount:      integer("outbid_count").default(0),
  avgMmrVariance:   integer("avg_mmr_variance"),
  totalOpportunity: integer("total_opportunity"),
  createdAt:        text("created_at").default(sql`CURRENT_TIMESTAMP`),
  completedAt:      text("completed_at"),
});

export const sessionVehicles = pgTable("session_vehicles", {
  id:                  serial("id").primaryKey(),
  sessionId:           integer("session_id").references(() => auctionSessions.id),
  lotNumber:           text("lot_number"),
  year:                integer("year"),
  make:                text("make"),
  model:               text("model"),
  trim:                text("trim"),
  mileage:             integer("mileage"),
  vin:                 text("vin"),
  askingPrice:         integer("asking_price"),
  mmrWholesale:        integer("mmr_wholesale"),
  mmrRetail:           integer("mmr_retail"),
  mmrLow:              integer("mmr_low"),
  mmrHigh:             integer("mmr_high"),
  maxBid:              integer("max_bid"),
  mmrVerdict:          text("mmr_verdict"),
  mmrVerdictLabel:     text("mmr_verdict_label"),
  flipNetProfit:       integer("flip_net_profit"),
  flipVerdict:         text("flip_verdict"),
  conditionGrade:      integer("condition_grade"),
  trimBoost:           integer("trim_boost"),
  driveBoost:          integer("drive_boost"),
  engineBoost:         integer("engine_boost"),
  actualSalePrice:     integer("actual_sale_price"),
  outcome:             text("outcome").default("pending"),
  outcomeBidAmount:    integer("outcome_bid_amount"),
  mmrVariance:         integer("mmr_variance"),
  notes:               text("notes"),
  isHot:               integer("is_hot").default(0),
  hasConditionConcern: integer("has_condition_concern").default(0),
  photos:              text("photos").default("[]"),
  leadId:              integer("lead_id"),
  recallOpenCount:     integer("recall_open_count").default(0),
  recallCriticalCount: integer("recall_critical_count").default(0),
  recallCompletedCount: integer("recall_completed_count").default(0),
  hasCriticalRecall:   integer("has_critical_recall").default(0),
  recallMmrImpact:     integer("recall_mmr_impact").default(0),
  createdAt:           text("created_at").default(sql`CURRENT_TIMESTAMP`),
  scannedAt:           text("scanned_at").default(sql`CURRENT_TIMESTAMP`),
});

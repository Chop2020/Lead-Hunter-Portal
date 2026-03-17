# Overview

Lead Hunter is an application for car dealerships designed to improve lead acquisition, valuation, and management. It scrapes car-by-owner listings, identifies high-potential "HOT" leads using keyword and price analysis, and stores this data in a PostgreSQL database. The system offers real-time scrape progress, integrates with advanced appraisal tools for instant deal analysis and classic vehicle valuation, and allows lead export to Google Sheets. Its main goal is to increase efficiency and profitability for dealerships by optimizing lead generation, communication, and profit calculation.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend
The frontend is built with React, TypeScript, Vite, `wouter` for routing, TanStack React Query for state management, and `shadcn/ui` (Radix UI + Tailwind CSS) for components. It supports real-time updates via WebSockets and defaults to dark mode.

## Backend
The backend uses Express 5, Node.js, and TypeScript, featuring a WebSocket server for real-time communication and RESTful API endpoints. It integrates with Apify for scraping and OpenAI GPT-4o-mini for asynchronous AI analysis of seller motivation and vision-based tasks.

## Data Layer
A PostgreSQL database, managed by Drizzle ORM, handles all persistent storage, including user, lead, appraisal, and logging data.

## Core Features and Modules
-   **Lead Management**: Real-time scraping, "HOT" lead classification, duplicate detection, and a Kanban-style Lead Pipeline. Leads are assigned a **Sentinel Score** and can be manually imported, triggering async AI analysis and NHTSA recall scans.
-   **Valuation & Appraisal Tools**: Includes a comprehensive **Appraisal Tool** for single-view vehicle valuation with AI-estimated market values, local comparables, acquisition costs, and advanced depreciation modeling. A **Classic Valuation Tool** provides auction-based valuation for vintage vehicles.
-   **Communication**: Integrated SMS messaging via Twilio for individual and bulk lead communication with templates.
-   **Search & Discovery**: Features saved search profiles, mobile-optimized Quick Scan for VINs, and Retail Checker for competitor values.
-   **Dealer Command Dashboard**: Consolidates street leads, auction leads, and appraisal valuations. It includes a Recent Offers table with countdown timers, an Evaluation Grid showing profit spread, **Risk Factor**, and a **Margin Meter**, and a Triage Deal Sheet with AI damage tags, a Net Offer Calculator, and a **Margin Meter** bar. The dashboard also features an **Arbitrage Engine "High-Value Deals" panel**.
-   **Margin Meter**: Displayed on every Triage Deal Sheet card and Evaluation Grid row. Calculates `Deal Score = (YourOffer / RetailExit) × 100`. Color-coded: Green (<70%), Yellow (70–80%), Red (>80%). Features a vertical **Sniper Line** at 70% (shifted to 80% for CLASSIC leads). `YourOffer = estimateLow`; `RetailExit = adjMmrManual || retailCeiling || marketValue || estimateHigh`.
-   **Local Pulse**: Provides a regional reality check by fetching local sold-price data to establish a `Local Cash Anchor`.
-   **Consensus of 3 Valuation Engine**: Market-linked valuation replacing pure MSRP-anchoring. Sources: (A) MarketCheck FL Avg Retail (live listings), (B) NADA Clean Trade-In estimate (MSRP-depreciation proxy ×0.83), (C) Black Book Wholesale Rough (retail ×0.73). Applies a flat −12% Florida Regional Correction to the three-source average. Produces a **Consensus Market Value**, **Local Dealer Average**, and **Safe Buy Offer**. Triggers a **⚠️ NO MARGIN** alert when Safe Buy is within 10% of Dealer Retail. Exposed via `GET /api/consensus-valuation?make=&model=&year=&mileage=`. Displayed in the Evaluation Grid expanded row (compact Reality Check panel) and as a full "Market Consensus" section on the Lead Detail page.
-   **High-Mileage Guardrail**: Identifies "TIER 3: CASH/WHOLESALE ONLY" vehicles (over 150K miles or 15 years old) and calculates a Safe Buy ceiling, flagging potential valuation model discrepancies.
-   **Fast-Cash Offer (SMS Closer)**: Automates personalized cash offers for Tier 3 leads via SMS, updating lead status upon sending.
-   **Live Inspection Tool & Legal Engine**: Mobile-optimized page at `/inspect/:leadId` (reach via green "Live Inspect" button on Lead Detail). Real-time tap-to-deduct buttons (Mechanical/Interior/Title), live Net Offer counter, HTML5 Canvas finger-signature pad, and a "Generate Bill of Sale & Complete Purchase" button. Generates a Florida HSMV 82050 Notice of Sale PDF (`server/inspection.ts` using `pdf-lib`), moves lead to `BoughtInventory` status, and emails a signed copy via SMTP (configurable in Settings). Completion screen shows "DEAL CLOSED!" with PDF download.
-   **Logistics Manager**: Calculates estimated vehicle pickup costs based on distance and vehicle condition (runner/non-runner).
-   **ScrapGuard**: Establishes a **Minimum Offer** based on vehicle curb weight and scrap price to provide a zero-risk floor for acquisitions.
-   **Pounce SMS Closer**: Provides a specialized, urgent cash offer SMS option for leads.
-   **Arbitrage Engine**: Identifies "GOLDEN GAP" and "UNICORN ARBITRAGE" deals based on profit spread potential between retail reality and landed costs.
-   **Lead Detail View**: A dedicated page for each lead with visual triage, Red Flag Scanner (NHTSA recalls), Strategy Sync (MSRP depreciation), Profit Guard, and a Communication Log. It includes a Condition Ledger with **Vision AI Damage Detection** for photo analysis and a live Net Offer Calculator.
-   **Lead History Storage**: Organizes and stores uploaded street-lead photos per lead for visual archiving.
-   **Sentinel (Command Center)**: A split-pane interface providing real-time lead feeds, detailed lead intelligence (Vision AI, Landed Cost, Exit Prices, Market Intel), an interactive map, and monitoring for street leads. The Sentinel feed (`GET /api/arbitrage-report/data`) now reads directly from the leads database (same data as Lead Hunter), mapping each lead's price/valuation data to a flip-margin classification (instant_flip/arbitrage_play/borderline). The search panel (`POST /api/search/initiate`) uses the same Apify scraper engine as Lead Hunter — accepting location, radius, and sources (Craigslist, Facebook, OfferUp, Reddit) and launching a `runDirectApifyScrape` job that stores results in the shared leads table, causing them to appear in the feed automatically.
-   **Financial & Paperwork**: Includes ADJ MMR Override, a Florida-specific Finance Engine, Dealer Profiles, and PDF generation for sales documents.
-   **HiBid Auction Integration**: Scrapes HiBid for leads and auction comparables, including buyer's premium calculations. Results stored in `auction_comps` table and available via `GET /api/auction-comps?make=&model=&yearMin=&yearMax=`. Checkboxes in both Lead Hunter and Classic Hunter source selectors.
-   **Classic Appraiser Tier System**: Promotes eligible leads to `CLASSIC` valuation tier via `POST /api/leads/:id/promote-to-classic`. Uses Hagerty-style era multipliers (≤1949: 3.2×, ≤1959: 2.8×, ≤1969: 3.5×, ≤1979: 2.1×, ≤1989: 1.6×, ≤1999: 1.3×, else 1.1×) blended 70% enthusiast / 30% auction comps. Stores `valuationTier`, `classicConsensusValue`, `classicEnthusiastValue`, `classicAuctionAvg`, `classicPromotedAt` in the `leads` table. CLASSIC leads display gold borders and a Trophy badge throughout the Dashboard (Triage Deal Sheet cards and Evaluation Grid rows) and a dedicated Classic Consensus panel on the Lead Detail page.
-   **Listing Image Wall**: Displays all scraped listing photos in a responsive, lazy-loaded grid with original listing links, using a proxy for hotlink-blocked images.
-   **Reliability Scout**: Uses SerpAPI and NHTSA for known issues and safety recalls, integrating repair costs into the Recon Buffer.
-   **Market Intelligence**: Utilizes Apify to scrape Cars.com for market data, including Days on Market and Liquidity Scores.
-   **Share Report**: Generates and shares appraisal reports via PDF or SMS.
-   **AI VIN Scanner (OCR)**: Camera-based AI-powered VIN reading with fallback to `BarcodeDetector` API.
-   **Sell Your Car (Street Leads)**: A public-facing submission page for vehicle appraisals, supporting license plate, VIN, or YMM input, with integrated photo uploads and async Vision AI damage analysis.
-   **Trade-In Offer Engine**: Calculates "Quick Cash" offers based on MSRP depreciation, wholesale margins, and competitive offer beat-logic.
-   **Lead Map** (`/map`): Interactive Leaflet map (dark CartoCDN tiles) displaying all lead locations as color-coded pins — red for HOT, gold for CLASSIC, orange for appraised, grey for regular. Orange dashed circles show historical search target zones and radii. Blue star marks FLCarbuys HQ (Dundee, FL 33838). Filters: All / HOT / Classic / Street / Auction / With Offer. Stats bar shows total, hot, classic, with-offer, and mappable counts. Clicking any pin opens a popup with vehicle details and a direct link to the Lead Detail page. Geocodes Florida city names from the lead's `location` field using a built-in city coordinate table.
-   **Mobile-Friendly Design**: Responsive design with Tailwind CSS, including a VIN barcode/QR scanner.
-   **Realtime Valuation Graph** (`realtime_valuation_graph.py`): Standalone Streamlit + Plotly tool running on port 8080 ("Valuation Graph" workflow). Triple-line interactive graph — Red=Landed Cost, Gold=70% Sniper Target, Green=Retail Reality — with a green profit zone fill. Sliders for Buy Price ($0–$50k), Recon ($0–$5k), Retail Exit. Condition Checklist (8 items: Mechanical +$800, Paint +$600, Interior +$500, Tires +$400, Title +$1,200, Missing Parts +$350, AC +$600, Transmission +$1,500) that add to Recon in real-time. Live ✅ SNIPE IT / ⚠️ RISK DETECTED verdict banner. Fixed logistics fee of $250.
-   **Regional Velocity Engine** (`velocity_engine.py`): Standalone Streamlit tool running on port 8090 ("Velocity Engine" workflow). Queries MarketCheck `/v2/mds/car` for Market Days Supply (MDS) within 100-mile radius of dealer zip 33838. Velocity Multiplier: MDS < 30 → ×1.05 (Hot, bid higher); MDS > 60 → ×0.90 (Slow, bid lower). Live Decay Predictor: `Holding_Cost = MDS × $45/day`, subtracted from Retail Exit before applying 70% rule. Velocity Gauge (Plotly indicator dial) shows green zone (0–30 days), yellow zone (30–60), blue zone (60+). Dashboard Velocity Badges appear next to lead titles in both the Triage Deal Sheet and Evaluation Grid: 🔥 "High Velocity — Xd Turn" (green), 🧊 "Slow Mover — Xd Turn" (blue), ⚡ "Xd Turn" (yellow). Backend endpoint: `GET /api/velocity?make=&model=&year=&miles=&vin=&zip=`.
-   **D2D Wholesale Exit Engine** (`wholesale_exit.py`): Standalone Streamlit tool running on port 8000 ("Wholesale Exit" workflow). Inputs: Year/Make/Model/Mileage/Buy Price/Recon/Retail Exit/Wholesale Exit. Auto-calculates Landed Cost, Sniper Target (70% of retail), and Est. Profit. Auto-detects vehicle type tags (Trucks, SUVs, Japanese Sedans, European, Muscle, Hybrids, etc.) and matches against the **Dealer Network**. Shows a live SMS preview and a "Ping Wholesalers" button (locked until Sniper Rule is met). Sends a Twilio SMS blast: "D2D Alert: [Year] [Model] available. [Mileage] miles. Est. Wholesale Exit: $[X]. Text YES to lock it in." Blast Log tracks sent blasts, polls Twilio inbox for YES replies, auto-locks first responder, and calculates confirmed gross profit. Falls back to Demo Mode when Twilio is not configured.
-   **Dealer Network** (`dealer_network.json`): JSON file storing 8 pre-loaded wholesale dealer profiles. Each dealer has: id, name, business, phone, tags (Target Inventory categories), notes, active flag. Tags include: Trucks, SUVs, 4x4, American Muscle, Japanese Sedans, Imports, European, Luxury, BMW, Mercedes, Audi, Hybrids, Minivans, Family Cars, Classic, Collector, Budget < $5k, High Mileage, Low Mileage, Project Cars, Cash Cars. Editable via the Wholesale Exit app sidebar (Add New Dealer form). Blast log persisted in `blast_log.json`.

# External Dependencies

-   **PostgreSQL**: Main database.
-   **Apify Client**: For scraping online marketplaces (e.g., HiBid, Cars.com).
-   **OpenAI GPT-4o-mini**: For AI analysis (seller motivation, valuation, VIN OCR, Vision AI damage detection).
-   **Twilio**: For SMS communication.
-   **SerpAPI (Google Search)**: For Google-based MSRP lookups and regional data.
-   **NHTSA vPIC API**: For VIN decoding and vehicle data. The `/api/recalls/:vin` endpoint first decodes the VIN via vPIC to extract make/model/year, then calls `recallsByVehicle` with those values (the correct NHTSA endpoint). Supports optional `?make=&model=&year=` query params to bypass VIN decode.
-   **Google Sheets API**: For exporting leads.
-   **Drizzle ORM**: For database management.
-   **`ws` library**: For WebSocket communication.
-   **Radix UI**: UI primitives.
-   **TanStack React Query**: Frontend server state management.
-   **Zippopotam.us**: For geocoding in Logistics Manager.
-   **MarketCheck Sales API**: For local sold-price data.
-   **Streamlit + Plotly (Python)**: For the Realtime Valuation Graph (port 8080) and D2D Wholesale Exit Engine (port 8000) standalone tools.
-   **Twilio Python SDK**: Used in `wholesale_exit.py` for SMS blasting to wholesale dealers.
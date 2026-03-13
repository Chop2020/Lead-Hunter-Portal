# Overview

Lead Hunter is a specialized application designed for car dealerships to streamline and enhance their lead acquisition, valuation, and management processes. It scrapes car-by-owner listings from online marketplaces, identifies "HOT" leads using keyword and price analysis, and stores this data in a PostgreSQL database. The system provides real-time scrape progress, integrates with advanced appraisal tools for instant deal analysis and classic vehicle valuation, and enables lead export to Google Sheets. Its primary purpose is to boost efficiency and profitability for dealerships by optimizing lead generation, communication, and profit calculation.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend
The frontend uses React with TypeScript, Vite, `wouter` for routing, TanStack React Query for state management, and `shadcn/ui` (Radix UI + Tailwind CSS) for components. It features real-time updates via WebSockets and defaults to dark mode.

## Backend
The backend is built with Express 5, Node.js, and TypeScript, featuring a WebSocket server for real-time client communication and RESTful API endpoints. It integrates directly with Apify for scraping and uses OpenAI GPT-4o-mini for asynchronous AI analysis of seller motivation.

## Data Layer
A PostgreSQL database, managed by Drizzle ORM, handles persistent storage. The schema includes tables for users, scrapes, leads, classic leads, AI activity, audit logs, SMS messages, lead notes, saved searches, auction comparables, saved appraisals, and settings.

## Core Features and Modules
-   **Lead Management**: Real-time scraping, "HOT" lead classification, duplicate detection, and a Kanban-style Lead Pipeline/Status Board. Each listing in the Lead Hunter results panel shows a **Sentinel Score** badge (color-coded: emerald=HIGH VALUE ≥75, blue=STRONG ≥60, amber=WATCH ≥45, red=WEAK <45) and an **"Import to Command Central"** button. Clicking it: sets `source='MANUAL_IMPORT'` and `pipelineStatus='New'`, then fires async AI seller motivation analysis and NHTSA recall scan in the background. MANUAL_IMPORT leads are tracked separately from auto-injected HOT leads for hunting success rate analysis.
-   **Valuation & Appraisal Tools**:
    -   **Appraisal Tool (Single-View Valuation Toolbox)**: Comprehensive vehicle valuation including VIN decoding, AI-estimated market values, local comparables, and integration of acquisition costs, market intelligence, and risk adjusters. Features an Auto-MSRP Engine with multi-tiered lookup (local, Google SerpAPI, OpenAI GPT-4o-mini, manual) and an MSRP-Anchored Depreciation model (linear smoothing + anchor-based forecasting). Incorporates multi-point non-linear analysis with retail comps, mileage cliffs, ownership/accident toggles, and an analog flatline for vintage vehicles. Includes a Depreciation Velocity Module for calculating monthly/daily burn rates and an Advanced Strategy Map for 12-month projections, MMR reality checks, "Death Date" logic, and arbitrage zone visualization.
    -   **Classic Valuation Tool**: Auction-based valuation for vintage vehicles with AI-powered VIN decoding, provenance multipliers, market velocity analytics, and condition adjustments.
-   **Communication**: Integrated SMS messaging via Twilio for individual and bulk lead communication with templates and history.
-   **Search & Discovery**: Saved search profiles, mobile-optimized Quick Scan for VINs, and Retail Checker for Carvana/CarMax values.
-   **Dealer Command Dashboard**: Aggregates street leads, auction leads, and appraisal valuations into a single view. Features a Recent Offers table (street lead submissions with 72-hour countdown timers), an Evaluation Grid (color-coded profit spread: Green >$3K, Yellow $1.5K–$3K, Red <$1K), sortable columns, source badges, and 5-minute auto-refresh. Replaces the old Arbitrage Dashboard. Includes a Triage Deal Sheet (expandable per-lead accordion) with AI damage tags, Condition Ledger with Mute AI toggles, real-time Net Offer Calculator, and a Photo History lightbox (keyboard navigation, thumbnail strip). Features the **Arbitrage Engine "High-Value Deals" panel** (see below). Evaluation Grid also shows a **Risk Factor** column (CRITICAL/HIGH/ELEVATED/MODERATE/LOW) computed from vehicle age and mileage.
-   **Local Pulse (Regional Reality Check)**: `/api/local-pulse` endpoint calls MarketCheck Sales API (`MARKETCHECK_API_KEY`) to fetch actual sold-price data for the last 90 days in Central FL ZIPs 33801, 32801, 33602 — filtered to vehicles with >150K miles. Computes `Local Cash Anchor = avg sold price − $500 inconvenience fee`. Displayed as a compact cyan **📍 Backyard Reality** badge next to MMR in the Evaluation Grid (Tier 3 leads only) and as a full detail card inside the expanded accordion. Falls back to "No local data" gracefully if MarketCheck returns nothing.
-   **High-Mileage Guardrail (Tier 3 System)**: Triggers when mileage >150K or vehicle age >15 years. Labels the vehicle "TIER 3: CASH/WHOLESALE ONLY". Computes Rough Trade-In (MMR × 20%) and Safe Buy ceiling (Trade-In + $500). Fires **⚠️ ALGORITHM BLOAT** warning when MMR > 2× Rough Trade-In, indicating the valuation model is anchored to clean low-mileage comps irrelevant to this vehicle. Displayed as a prominent banner in the Appraisal Tool.
-   **Fast-Cash Offer (SMS Closer)**: Appears exclusively on Tier 3 leads in the dashboard's expanded accordion. Generates a pre-filled cash offer SMS: "Hi [Name], this is Alex with FLCarbuys. I've reviewed the mileage/age of your [Model]. Based on local Central FL cash-buy rates, I can offer $[Safe Buy] cash and pick it up today. No inspection, no hassle. Does that work for you?" Three send options: Twilio (direct API send), WhatsApp (deep link), or iMessage/SMS (native). After sending: lead status updates to `CashOfferSent`, `cashOfferSentAt` and `cashOfferFollowUpAt` (12 hours later) recorded in DB. Button changes to "CASH OFFER SENT" badge with follow-up time displayed.
-   **Arbitrage Engine**: `/api/arbitrage/golden-gaps` endpoint scans all leads and tags deals where `Spread = Retail Reality − (Landed Cost + $1,200 Recon + $500 Transport) > MIN_GAP`. 🔥 **GOLDEN GAP** tag when spread exceeds the configurable MIN_GAP (default $3,000). 💎 **UNICORN ARBITRAGE** tag when spread exceeds MIN_GAP AND AI market value also exceeds the landed cost. Results displayed as a collapsible card grid at the top of the Dealer Command Dashboard, sorted by spread descending. MIN_GAP is configurable in Settings → Profit Margin Manager.
-   **Lead Detail View**: Single-lead summary page at `/lead/:id` with sections: Visual Triage (uploaded photos with labeled thumbnails), Red Flag Scanner (NHTSA recall lookup with Critical/Standard/Info severity), Strategy Sync (MSRP depreciation curve SVG), Profit Guard (Best Exit − Purchase − Recon − Transport = Net Profit), and Communication Log. Features a Condition Ledger sidebar with Vision AI Scan (OpenAI GPT-4o-mini analyzes each labeled photo for damage), Manual Override toggles per AI-detected deduction (sets deduction to $0 without deleting the AI finding note), and a live Net Offer Calculator.
-   **Vision AI Damage Detection**: `/api/analyze-damage/:leadId` endpoint uses OpenAI Vision to scan each uploaded vehicle photo by position label (Front, Rear, Left Side, Right Side, Interior), identifying issues like "Deep Scratch", "Faded Clearcoat", "Worn Tires", etc. Tags are position-prefixed (e.g., `"Front Bumper — Surface Scuff"`). Results stored as structured `findings` + flat `damageTags` array in `ai_damage_findings` on leads table. Auto-mapped to Condition Ledger deduction checkboxes. Triggered async after `/sell` submissions; can be manually re-run from lead detail.
-   **Lead History Storage**: Uploaded street-lead photos are moved from flat `public/uploads/` into `public/leads/[lead_id]/` after lead creation. DB photo URLs updated to `/leads/[lead_id]/filename`. Served statically, providing an organized visual archive per lead.
-   **Sentinel (Command Center)**: A split-pane interface providing a real-time lead feed, detailed lead intelligence (Vision AI, Landed Cost, Exit Prices, Market Intel, ADJ MMR Override), an interactive map, and an FLCarbuys tab for monitoring street leads.
-   **Financial & Paperwork**: ADJ MMR Override and anchoring, Florida-specific Finance Engine for acquisition costs, Dealer Profiles, and PDF generation for FL Bill of Sale and Resale Affidavit.
-   **HiBid Auction Integration**: Scrapes HiBid for leads and auction comparables via Apify, storing completed sales in `auction_comps` table with buyer's premium calculations. Available in both Lead Hunter and Classic Hunter source selection.
-   **Listing Image Wall**: Every Apify scrape captures the full `images` array from each listing into a `listing_photos` (text array) column on the `leads` table. Lead detail page displays all scraped photos in a responsive lazy-loaded grid (2–4 cols) with a "View original listing →" link. Dashboard Evaluation Grid shows a 40×40px thumbnail beside each lead title. If a site blocks hotlinking, images automatically fall back through `/api/proxy-image?url=...` which re-fetches with spoofed Referer/User-Agent headers and caches for 24 h.
-   **Reliability Scout**: Auto-triggered on VIN decode, uses SerpAPI and NHTSA for known issues and safety recalls, adding estimated repair costs to the Recon Buffer.
-   **Market Intelligence**: Uses Apify to scrape Cars.com for market data, including listing prices, Days on Market, and Liquidity Scores.
-   **Share Report**: Generates and shares appraisal reports via PDF download or SMS summary.
-   **AI VIN Scanner (OCR)**: Camera-based AI-powered VIN reading via OpenAI GPT-4o-mini vision, with fallback to `BarcodeDetector` API.
-   **Sell Your Car (Street Leads)**: Public-facing `/sell` page with triple-entry toggle (License Plate with Plate-to-VIN lookup, VIN input with camera scanner, or Year/Make/Model/Trim dropdowns). YMM-only submissions produce a wider ±15% "Partial Appraisal" range with disclaimer. VIN/Plate entries get "Guaranteed" Sentinel-Verified offers. 3-step wizard (vehicle → mileage/condition/competitor → photos+phone). Step 3 features 5 labeled photo slots (Front, Rear, Left Side, Right Side, Interior) with camera capture and thumbnail preview. Submissions auto-inject into the Sentinel Pipeline. After submission, async Vision AI scans each labeled photo for damage findings.
-   **Trade-In Offer Engine**: MSRP-anchored depreciation model with 100+ vehicle MSRP lookup table. Calculates "Quick Cash" offer from ADJ MMR minus 12% Wholesale Margin and $500 Central FL Transport Fee. Condition-based Recon Buffer ($1,200 for "Fair"). GMTV Beat-Logic: if user enters a Carvana/CarMax offer, system tries to beat it by $100 while staying $1,000 above Landed Cost (capped at 95% of ADJ MMR). Results display as "72-Hour Guaranteed Cash Price" with live countdown timer.
-   **Mobile-Friendly Design**: Responsive design with Tailwind CSS, including a VIN barcode/QR scanner.

# External Dependencies

-   **PostgreSQL**: Main database.
-   **Apify Client**: For scraping online marketplaces (e.g., HiBid, Cars.com).
-   **OpenAI GPT-4o-mini**: For AI analysis (seller motivation, valuation, VIN OCR).
-   **Twilio**: For SMS communication.
-   **SerpAPI (Google Search)**: For Google-based MSRP lookups and regional saturation data.
-   **NHTSA vPIC API**: For VIN decoding and vehicle data.
-   **Google Sheets API**: For exporting leads.
-   **Drizzle ORM + Drizzle Kit**: For database management.
-   **`ws` library**: For WebSocket communication.
-   **Radix UI**: UI primitives.
-   **TanStack React Query**: Frontend server state management.
-   **Vite**: Frontend build tool.
-   **`html5-qrcode`**: For mobile VIN scanning.
-   **Leaflet.js**: For interactive maps.
-   **Multer**: For file upload handling (street lead photos).
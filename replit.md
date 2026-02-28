# Overview

This project is a **Lead Hunter** application designed for car dealerships. It scrapes car-by-owner listings from various online marketplaces (Craigslist, Facebook Marketplace, Reddit, OfferUp, Hemmings, ClassicCars.com, Copart, Bring a Trailer, Cars & Bids, HiBid) based on user-defined criteria. The application provides real-time scrape progress, classifies "HOT" leads using keyword analysis and price thresholds, and stores all data in a PostgreSQL database. Key features include exporting leads to Google Sheets, sending leads to an integrated Appraisal Tool for instant deal analysis, and a Classic Valuation Tool for vintage vehicles. The system aims to streamline the lead acquisition and valuation process for car dealerships, offering tools for lead management, communication, and profit calculation.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend (React + Vite)

The frontend is built with React and TypeScript, using Vite for bundling. It leverages `wouter` for routing, TanStack React Query for server state management, and `shadcn/ui` (built on Radix UI and Tailwind CSS) for UI components. Real-time updates are handled via WebSocket connections. Dark mode is enforced by default.

## Backend (Express + Node.js)

The backend uses Express 5 on Node.js with TypeScript. It integrates a WebSocket server for real-time client updates. It exposes RESTful API endpoints and directly integrates with Apify for scraping various sources. A key feature is server-side AI analysis using OpenAI GPT-4o-mini for scoring seller motivation on leads, performed asynchronously in batches.

## Data Layer

A PostgreSQL database is used for persistent storage, managed by Drizzle ORM. The schema is defined in `shared/schema.ts` and includes tables for `users`, `scrapes`, `leads`, `classic_scrapes`, `classic_leads`, `ai_activity_log`, `audit_logs`, `sms_messages`, `lead_notes`, `saved_searches`, `auction_comps`, `saved_appraisals`, and `settings`.

## Features and Modules

-   **Appraisal Tool**: A comprehensive tool for vehicle valuation. It decodes VINs via NHTSA API, performs make/model/year lookups, provides AI-estimated market value ranges, and searches for local comparables. Includes detailed vehicle history deductions, condition adjustments, profit calculator, auction bid calculator with source-specific fee breakdowns (HiBid 15%, Cars & Bids 5%, Wholesale tiered), and auction comparables section showing sold HiBid auction data. Appraisals can be saved to a `saved_appraisals` table and revisited from the `/saved-appraisals` page. Saved appraisals support named folders for organization (e.g., "Auction XYZ") — appraisals can be moved between folders or left unfiled, with collapsible folder groups on the listing page.
-   **Classic Valuation Tool**: An auction-based valuation tool for classic/vintage vehicles, with AI-powered classic VIN decoding (supports pre-1981 short VINs, 5-13 characters), provenance & paperwork multiplier (Matching Numbers, Paper Trail, Survivor Status bonuses), "tribal knowledge" known issues/value killers with severity ratings and buyer questions, market velocity & demand analytics (sell-through rate, days on market, 12-month trend, bubble risk, buyer profile), and detailed condition adjustments.
-   **Direct Apify Scraping**: The application directly utilizes Apify actors for scraping various online marketplaces without external workflow tools like n8n.
-   **HiBid Integration**: Dual-purpose HiBid scraping — active listings with bids feed both Lead Hunter and Classic Hunter as leads, completed/sold listings are stored in `auction_comps` table for valuation comparables. Zero-bid listings are excluded, and location proximity filtering ensures results match the search area.
-   **SMS Messaging**: Integration with Twilio for sending individual and bulk SMS messages to leads, including template support and message history tracking. SMS settings page for configuring default message template.
-   **Lead Notes & Follow-up Tracking**: Functionality to add notes to leads (both regular and classic), set follow-up dates, and track completion.
-   **Saved Search Profiles**: Users can save search configurations for quick re-use on both Lead Hunter and Classic Hunter.
-   **Lead Pipeline / Status Board**: A Kanban-style board (`/pipeline`) to manage lead status through different stages (New, Contacted, Negotiating, Purchased, Passed). Supports both regular and classic leads.
-   **Profit Calculator**: Built into the Appraisal Tool, calculates total investment, projected sale price, estimated profit, and profit margin with color-coded display.
-   **Deal Score v2**: Composite lead scoring (0-100) combining seller motivation (40%), price-vs-market-value (35%), and listing age (25%) with bonus/penalty signals. Computed server-side after AI analysis, stored in `deal_score` and `deal_score_breakdown` columns. Displayed as a visual bar with component breakdown on lead cards and detail views.
-   **Quick Scan Mode**: Mobile-optimized page (`/quick-scan`) for rapid VIN scanning at auctions or lots. Opens camera, scans VIN barcode, instantly decodes via NHTSA + AI valuation — no extra taps. Shows wholesale/retail estimates with option to go to full appraisal.
-   **Retail Checker**: `scrapers/retail_checker.py` — Looks up retail/ICO values for leads by VIN. Tries Carvana search scraper first, then CarMax, then falls back to an algorithmic Market Average estimate using NHTSA VIN decode + depreciation curve. Supports single and batch lookups.
-   **Search Module**: `search/search_module.py` — Primary entry point for lead discovery. Accepts location (ZIP, City/State, or State name), geocodes with geopy, maps states to top 5 auction hub cities, calculates transport distance/cost from Dundee FL (33838) using 2026 rates ($1.50/mi under 200mi, $1.10/mi over 200mi), triggers HiBid scraping, and stores leads in SQLite with `source_region` tags and `transport_quote`. API endpoints: POST `/api/search/initiate` and POST `/api/search/transport-quote`.
-   **VIN Scanner**: `search/vin_scanner.py` — OCR-based VIN extraction from images using Tesseract. Validates VINs via standard Mod 11 check digit algorithm. Decodes via NHTSA API, then runs full valuation engine + retail arbitrage to return Max Bid, Retail Spread, and Quick Flip status. Supports image input (file path, URL, or bytes) and direct text VIN input. API endpoint: POST `/api/vin-scan` with `{vin}` body.
-   **Arbitrage Dashboard**: A dedicated `/dashboard` page showing all leads with retail offers in a card-based layout. Color-coded by flip margin: Green (Instant Flip > $2,500), Yellow (Safe Buy $500-$2,499), Red (Pass). Green leads with VINs get a prominent "GET CARMAX QUOTE" button linking to CarMax with VIN pre-filled. Safe Buy leads get a "VERIFY ON CARMAX" button. Includes "Only Analog Era" (1995-2012) filter toggle, "Last Updated" timestamp, buy score progress bars, and stat summary cards. **Global "Buying Mode: Private / Dealer Rep" toggle** in header with dealer fee input (default $300) — flipping the toggle instantly recalculates Landed Cost and Instant Flip profit on all lead cards without page refresh; categories re-classify in real-time. "Tax Exempt" badge appears on each card when Dealer Rep mode is active. Data served via `/api/arbitrage-report/data` (JSON) and `/api/arbitrage-report` (full HTML report). Powered by `intelligence_layers/dashboard_service.py`.
-   **Sentinel (Command Center)**: Unified `/sentinel` page combining Lead Hunter search (City/State, ZIP, or State with 0-500mi radius slider), VIN Scout (camera scan + manual entry with Dundee Landed Cost and Retail Exit display), Live Lead Grid (card-based with green border for Instant Flips, gold ANALOG ERA badge for 1995-2012 vehicles, Bid/Adj. MMR/Max Bid data, buy score bars), Leaflet.js Map Toggle plotting green leads relative to Dundee FL (33838) on a dark CartoDB basemap, and Acquisition Cost Panel with Private/Dealer toggle (Private: FL 6% state tax + 1% Polk County surtax capped at $5K base + $75.75 title; Dealer: configurable transaction fee, default $300, $0 tax/title).
-   **Finance Engine**: `intelligence_layers/finance_engine.py` — Calculates FL acquisition costs. Mode A (Private Party): 6% FL state tax + 1% Polk County surtax (capped at $5,000 taxable base) + $75.75 title transfer. Mode B (Dealer Rep): $0 tax/title + configurable dealer transaction fee (default $300). API endpoint: POST `/api/acquisition-costs` with `{purchasePrice, isDealerRep, dealerTransactionFee}`. Integrated into Sentinel page VIN Scout results and lead detail panels via `AcquisitionCostPanel` component with real-time toggle.
-   **Dealer Profiles**: Multi-profile dealer management in Settings (`/settings`). CRUD with active profile selection (radio button). Active profile auto-populates Bill of Sale and Resale Affidavit paperwork. Schema: `dealer_profiles` table with `business_name`, `license_number`, `tax_id`, `address`, `contact_phone`, `is_active`. API: `/api/dealer-profiles` (GET, POST), `/api/dealer-profiles/:id` (PUT, DELETE), `/api/dealer-profiles/:id/activate` (PUT).
-   **Paperwork Generation**: `intelligence_layers/paperwork_service.py` generates FL Bill of Sale (HSMV 82050 reference) and Resale Affidavit (FL Statute 212) as PDFs using ReportLab. Downloads as a ZIP via GET `/api/paperwork/:leadType/:leadId`. Pulls active dealer profile from PostgreSQL for buyer info auto-fill.
-   **Retail Estimates**: `retail_estimates` table stores per-VIN Carvana (CVNA) and CarMax (KMX) retail price lookups. Exit Strategy section on every Sentinel lead card displays CVNA/KMX prices (green if above landed cost). "Get Live" lightning bolt button triggers `scrapers/retail_checker.py` to fetch fresh retail offers via Apify. API: GET `/api/retail-estimates/bulk?vins=`, GET `/api/retail-estimates/:vin`, POST `/api/retail-estimates/check` with `{vin, leadId, title, mileage}`.
-   **Market Intel (Apify Connector)**: `scrapers/apify_connector.py` — Cars.com market intelligence via `jgleesti/cars-com-scraper` Apify actor. Function `get_cars_dot_com_market(make, model, year, zip_code='33838', radius=100)` scrapes top 10 listings, extracts average listing price as Retail Ceiling, calculates average Days on Market, and produces a Liquidity Score (1-10 scale: 10=high demand <15 days, 1=slow mover >60 days). Results saved to `leads.retail_ceiling` and `leads.liquidity_score` columns (also mirrored to `intelligence_results`). "Scan Market" button on Sentinel lead cards triggers POST `/api/market-intel` with `{make, model, year, leadId}`. Color-coded Liquidity display: green ≥7, yellow 4-6, red ≤3.
-   **Duplicate Detection**: Flags duplicate listings across scrapes.
-   **Mobile-Friendly Design**: The application is designed to be responsive and mobile-friendly using Tailwind CSS, including features like a VIN barcode/QR scanner.

# External Dependencies

-   **PostgreSQL**: Primary database for all application data.
-   **Apify Client**: Used for programmatic interaction with Apify scrapers (`apify/cheerio-scraper`, `apify/facebook-marketplace-scraper`, `trudax/reddit-scraper`, `igolaizola/offerup-scraper`, `ecomscrape/hemmings-cars-search-scraper`, `ecomscrape/classiccars-com-search-scraper`, `parseforge/copart-public-search-scraper`, `parseforge/bringatrailer-auctions-scraper`, `ivanvs/cars-and-bids-scraper`, `lexis-solutions/hibid-com-scraper`).
-   **OpenAI GPT-4o-mini**: Integrated for server-side AI analysis of lead motivation and vehicle valuation.
-   **Twilio**: For sending SMS messages to leads. User declined Replit connector — needs manual secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER via Secrets panel.
-   **NHTSA API**: Used for VIN decoding and vehicle information retrieval in the Appraisal Tool.
-   **`ws` library**: For WebSocket communication.
-   **Drizzle ORM + Drizzle Kit**: For database interaction and schema management.
-   **Radix UI**: Headless UI primitives used by `shadcn/ui`.
-   **TanStack React Query**: For server state management in the frontend.
-   **Vite**: Frontend build tool.
-   **Google Sheets API**: For exporting selected leads to Google Sheets.
-   **`html5-qrcode`**: For VIN barcode/QR scanning on mobile.
-   **Leaflet.js**: For interactive map display in the Sentinel page, plotting leads relative to Dundee, FL.

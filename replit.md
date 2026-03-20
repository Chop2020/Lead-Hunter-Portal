# Overview

Lead Hunter is a comprehensive application designed for car dealerships to optimize lead acquisition, valuation, and management. It automates the scraping of car-by-owner listings, intelligently identifies high-potential leads using advanced analytics, and stores this data for efficient access. The system integrates real-time appraisal tools, including AI-driven market value estimations and specialized classic vehicle valuations, to facilitate instant deal analysis. By streamlining lead generation, communication, and profit calculation, Lead Hunter aims to significantly enhance efficiency and profitability for dealerships.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Core Application
The application features a React, TypeScript, Vite, and `shadcn/ui` based frontend for a responsive user experience with `wouter` for routing and TanStack React Query for state management. The backend is built with Express 5, Node.js, and TypeScript, providing RESTful APIs and real-time communication via WebSockets. Data persistence is handled by a PostgreSQL database managed with Drizzle ORM.

Navigation uses a collapsible sidebar (`client/src/components/sidebar.tsx`) organized into groups: HUNT, INTELLIGENCE, VALUATION, PIPELINE, and ALERTS. The sidebar persists its collapsed state in `localStorage` and is hidden on mobile with a hamburger overlay. The `/sell` route is full-screen without a sidebar.

## Key Features and Modules
-   **Lead Management**: Includes real-time scraping from Craigslist, Facebook, OfferUp, HiBid (multi-keyword), and Cars & Bids. Features "HOT" lead classification, duplicate detection, a Kanban-style pipeline, and a Sentinel Score for lead prioritization. Supports manual lead import with asynchronous AI analysis and NHTSA recall scans. HiBid scraping runs each keyword independently and deduplicates URLs.
-   **Valuation & Appraisal**: Offers a comprehensive Appraisal Tool with AI-estimated market values, local comparables, and depreciation modeling. A Classic Valuation Tool provides auction-based valuation for vintage vehicles, utilizing a tiered system with era multipliers. The **Consensus of 2 Valuation Engine** provides market-linked valuations from two sources (Source A: MarketCheck FL live retail; Source B: NADA Trade-In × 0.83), averaged and adjusted with a Florida Regional Correction. An `auction_comps` table stores completed HiBid/auction results as valuation comparables, surfaced in the appraisal tool. The Single-View Valuation Toolbox has been removed from the appraisal tool page.
-   **Server-Side MMR Engine**: `server/lib/mmr-engine.ts` — exact copy of `client/src/lib/mmr.ts` logic. Used to stamp `mmrAtTimeOfLead`, `mmrRetailAtTime`, and `mmrConditionGrade` on every lead at scrape time. Never re-derived after initial write. Backfill available via `POST /api/admin/backfill-mmr`.
-   **MMR Engine (Tier 1)**: `client/src/lib/mmr.ts` implements a multi-tier wholesale valuation model:
    -   **Tier 1A**: Segment-specific per-mileage-band depreciation curves (truck/suv/sedan/ev/conv × 4 bands: 0-50k, 50-100k, 100-150k, 150k+).
    -   **Tier 1B**: `extractConditionGrade(title, description)` — parses listing text for rough/below-avg/clean/extra-clean signals and returns a grade (1.5–4.8) applied as an 8%/grade-point multiplier.
    -   **Tier 1C**: `getRegionalMultiplier(location, vType)` — region-aware market index (Southeast, Southwest, West, Midwest, Northeast) per vehicle segment, wired into every `calcMmr()` call.
    -   **Retail margin**: `×1.15 + min(age×0.006, 0.08)` — scales from 15% new to 23% at 13+ years, matching real dealer margins.
    -   **DOM staleness penalty**: −1%/−2%/−3% for listings >14/30/60 days on market; `daysOnMarket` computed in `useMmr` from `firstSeenAt` or `createdAt`.
    -   **EV battery penalty**: make-aware degradation after year 3. Premium (Tesla/Lucid/Rivian): $280/yr; Budget (Nissan/Chevy/BMW): $480/yr; Others: $360/yr. +30% extra post-warranty (after age 8).
    -   `useMmr` hook auto-passes `lead.title`, listing description (falls back to aiReasoning), `lead.dealerName` (location), and computed `daysOnMarket` so every lead card benefits automatically.
-   **Intelligence Engine (Tier 2)**: Advanced lead analysis layer built on top of core scraping:
    -   **Tier 2A – Price Drop Detection**: `processIncomingLeads` tracks price history per listing URL. Detects price drops, stores `priceDropCount`, `originalPrice`, `lastPriceDrop`, `priceDropPct`. Purple 📉 badge on cards; full price history timeline in detail panel.
    -   **Tier 2B – VIN Auto-Extraction**: `server/lib/vin-extractor.ts` auto-extracts 17-char VINs from listing title+description. VIN ✓ badge on cards; VIN display with Copy + NHTSA Decode link in detail specs grid.
    -   **Tier 2C – Market Comps Engine**: `GET /api/leads/:id/comps` returns similar sold listings. `useComps` hook. Detail panel shows avg/min/max market prices, vs-avg delta, and up to 4 recent comps.
    -   **Tier 2D – Watchlist/Deal Alerts**: `watchlist_items` table; `POST/GET/PATCH/DELETE /api/watchlist` routes; `checkWatchlistMatches()` fires after every scrape and broadcasts matches via WebSocket audit feed. `/watchlist` page with full alert CRUD UI and Min Deal Score slider.
-   **Business Intelligence Engine (Tier 3)**:
    -   **Tier 3A – Flip Profit Estimator**: `client/src/lib/flip-estimator.ts` (`calcFlipEstimate`) — computes estimated net profit, ROI, total investment, and itemized P&L breakdown for any lead. Verdict tiers: STRONG FLIP / VIABLE FLIP / TIGHT MARGIN / PASS. Card shown in lead detail view and compact inline line under each LeadCard. Acquisition uses actual asking price (never hidden). Recon table calibrated to real-world dealer averages. Transport and auction fees vary by source (craigslist/facebook = $0–250; hibid/carsandbids = distance-based up to $900). Holding cost is fixed $360 (45-day × $8/day). `overpaidRisk` flag auto-downgrades verdict when asking > wholesale × 1.10.
    -   **Tier 3B – MMR Heat Map**: Lead Map (`/map`) pins are now colored by MMR deal quality: emerald = SNIPE IT, blue = GOOD DEAL, orange = FAIR, red = HOT, amber = Classic. Legend overlaid. Powered by `calcMmr` with `dealerName` + `aiReasoning` from the API.
    -   **Tier 3C – Historical Accuracy Tracking**: Outcome tracking schema fields on leads (`actualPurchasePrice`, `actualSalePrice`, `actualReconCost`, `actualNetProfit`, `mmrAtTimeOfLead`, `mmrAccuracyPct`, `outcomeRecordedAt`). "Record Outcome" button + dialog in lead detail panel. `POST /api/leads/:id/outcome` route stores actuals and auto-computes accuracy %.
    -   **Tier 3D – MMR Calibration Dashboard**: `/calibration` page with stats cards (avg MMR accuracy, avg deal profit, win rate, total deals) and full deal history table. `GET /api/mmr/calibration` aggregates all outcome-recorded leads.
    -   **Tier 3E – Auction Intel** (`/auction`): Full auction workflow with two input modes: (1) CSV drag-and-drop auto-detecting Year/Make/Model/Price/Mileage/VIN columns from any auction format (Manheim, Adesa, HiBid, OPENLANE); (2) URL scraper via `POST /api/auction/scrape-url` that fetches auction pages server-side and extracts vehicle data using `server/lib/auction-parsers.ts` (HiBid/Cars&Bids/generic parsers). All vehicles instantly scored against MMR client-side. Scored results table shows Bid/Ask, MMR, Retail, Gap, Verdict, and Est Net Profit. Filter by Snipe/Good/Profitable, sort by biggest gap or best profit, select individual or bulk rows. Export to a color-coded Google Sheet via `POST /api/auction/export-to-sheets`. Import selected, good-deals-only, or single vehicles as leads via `POST /api/leads/manual` with MMR pre-stamped. Saved run lists persisted in localStorage (max 10) with reload and sheet link. Sidebar label: "Auction Intel".
-   **Communication**: Integrated SMS messaging via Twilio for lead communication.
-   **Dealer Command Dashboard**: A centralized dashboard consolidating various lead types (street, auction) and appraisal valuations. It features an Evaluation Grid with profit spread, Risk Factor, and a Margin Meter (Deal Score), and a Triage Deal Sheet with AI damage tags and a Net Offer Calculator. The Arbitrage Engine highlights "High-Value Deals."
-   **Live Inspection Tool & Legal Engine**: A mobile-optimized page for on-site inspections, featuring real-time offer adjustments, a digital signature pad, and automatic generation of Bill of Sale PDFs, moving leads to `BoughtInventory` status.
-   **Sentinel (Command Center)**: A split-pane interface offering real-time lead feeds, detailed lead intelligence (Vision AI, Landed Cost, Exit Prices, Market Intel), an interactive map, and monitoring.
-   **Financial & Paperwork**: Includes ADJ MMR Override, Florida-specific Finance Engine, Dealer Profiles, and PDF generation for sales documents.
-   **Search & Discovery**: Features saved search profiles, mobile-optimized Quick Scan for VINs, and Retail Checker for competitor values.
-   **Public Sell Wizard** (`/sell`): A clean, givemethevin.com-inspired 3-step mobile wizard for private sellers — plate/VIN/YMM entry, mileage/condition/competitor offer, photo upload with AI damage scan, and an instant guaranteed cash offer display with countdown timer. Light-themed with trust badges and Sentinel AI branding.
-   **Mapping**: An interactive Leaflet map displays lead locations with color-coded pins, filters, and quick access to lead details.
-   **AI & Automation**: Includes Vision AI for damage detection, AI VIN Scanner (OCR), Fast-Cash Offer automation for specific lead tiers, and Pounce SMS Closer for urgent offers.
-   **Market Intelligence & Analytics**: Reliability Scout uses NHTSA for recalls, Market Intelligence scrapes Cars.com for Days on Market and Liquidity Scores, and the Regional Velocity Engine provides market days supply and decay prediction.
-   **Wholesale Exit**: D2D Wholesale Exit Engine facilitates direct-to-dealer wholesale offers via SMS, leveraging a configurable Dealer Network.
-   **Standalone Python Tools**:
    -   **Realtime Valuation Graph**: A Streamlit + Plotly tool visualizing Landed Cost, Sniper Target, and Retail Reality with interactive controls and a condition checklist.
    -   **Regional Velocity Engine**: A Streamlit tool querying MarketCheck for Market Days Supply and calculating a Velocity Multiplier and Decay Predictor.
    -   **D2D Wholesale Exit Engine**: A Streamlit tool for managing wholesale deals, calculating profit, and sending SMS blasts to a predefined dealer network.

# Key Files
-   `client/src/lib/mmr.ts` — MMR valuation engine (Tier 1A/B/C). Exports: `calcMmr`, `extractConditionGrade`, `getRegionalMultiplier`.
-   `client/src/hooks/use-mmr.ts` — React hook wiring lead fields into `calcMmr`.
-   `client/src/hooks/use-comps.ts` — React hook for Tier 2C Market Comps Engine.
-   `server/lib/vin-extractor.ts` — Tier 2B VIN auto-extraction utility.
-   `client/src/pages/lead-hunter.tsx` — Lead Hunter with HiBid multi-keyword support.
-   `client/src/pages/classic-hunter.tsx` — Classic Hunter with HiBid multi-keyword support.
-   `client/src/pages/watchlist.tsx` — Deal Alerts / Watchlist management page (`/watchlist`).
-   `client/src/components/leads-panel.tsx` — Lead detail panel with MMR card, price history, comps, VIN, Flip P&L, Record Outcome.
-   `client/src/pages/appraisal-tool.tsx` — Full appraisal tool (Single-View Toolbox removed).
-   `client/src/pages/sell.tsx` — Public /sell wizard.
-   `client/src/lib/flip-estimator.ts` — Tier 3A Flip Profit Estimator (`calcFlipEstimate`).
-   `client/src/pages/mmr-calibration.tsx` — Tier 3D MMR Calibration Dashboard at `/calibration`.
-   `client/src/pages/auction-importer.tsx` — Tier 3E Auction Run List Importer at `/auction`.
-   `client/src/pages/lead-map.tsx` — Lead Map with Tier 3B MMR Heat Map pin coloring.
-   `server/routes.ts` — All API routes (includes `POST /api/leads/:id/outcome`, `GET /api/mmr/calibration`).
-   `server/storage.ts` — Database storage interface (`updateLeadOutcome`, `getLeadsWithOutcome`).
-   `shared/schema.ts` — Drizzle ORM schema (includes `auction_comps`, `watchlist_items` tables; price drop + outcome fields on `leads`).

# External Dependencies

-   **PostgreSQL**: Main database.
-   **Apify Client**: For scraping online marketplaces (e.g., HiBid, Cars.com).
-   **OpenAI GPT-4o-mini**: For AI analysis (seller motivation, valuation, VIN OCR, Vision AI damage detection).
-   **Twilio**: For SMS communication.
-   **SerpAPI (Google Search)**: For Google-based MSRP lookups and regional data.
-   **NHTSA vPIC API**: For VIN decoding and vehicle data, including recall information.
-   **Google Sheets API**: For exporting leads.
-   **Drizzle ORM**: For database management.
-   **`ws` library**: For WebSocket communication.
-   **Radix UI**: UI primitives.
-   **TanStack React Query**: Frontend server state management.
-   **Zippopotam.us**: For geocoding.
-   **MarketCheck Sales API**: For local sold-price data.
-   **Streamlit + Plotly (Python)**: For standalone valuation and wholesale tools.
-   **Twilio Python SDK**: Used in `wholesale_exit.py` for SMS blasting.
-   **apify-client (Python)**: For triggering Apify scrapes in Python CLI tools.

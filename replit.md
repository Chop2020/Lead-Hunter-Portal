# Overview

Lead Hunter is a comprehensive application designed for car dealerships to optimize lead acquisition, valuation, and management. It automates the scraping of car-by-owner listings, intelligently identifies high-potential leads using advanced analytics, and stores this data for efficient access. The system integrates real-time appraisal tools, including AI-driven market value estimations and specialized classic vehicle valuations, to facilitate instant deal analysis. By streamlining lead generation, communication, and profit calculation, Lead Hunter aims to significantly enhance efficiency and profitability for dealerships.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Core Application
The application features a React, TypeScript, Vite, and `shadcn/ui` based frontend for a responsive user experience with `wouter` for routing and TanStack React Query for state management. The backend is built with Express 5, Node.js, and TypeScript, providing RESTful APIs and real-time communication via WebSockets. Data persistence is handled by a PostgreSQL database managed with Drizzle ORM.

## Key Features and Modules
-   **Lead Management**: Includes real-time scraping from Craigslist, Facebook, OfferUp, HiBid (multi-keyword), and Cars & Bids. Features "HOT" lead classification, duplicate detection, a Kanban-style pipeline, and a Sentinel Score for lead prioritization. Supports manual lead import with asynchronous AI analysis and NHTSA recall scans. HiBid scraping runs each keyword independently and deduplicates URLs.
-   **Valuation & Appraisal**: Offers a comprehensive Appraisal Tool with AI-estimated market values, local comparables, and depreciation modeling. A Classic Valuation Tool provides auction-based valuation for vintage vehicles, utilizing a tiered system with era multipliers. The **Consensus of 2 Valuation Engine** provides market-linked valuations from two sources (Source A: MarketCheck FL live retail; Source B: NADA Trade-In × 0.83), averaged and adjusted with a Florida Regional Correction. An `auction_comps` table stores completed HiBid/auction results as valuation comparables, surfaced in the appraisal tool. The Single-View Valuation Toolbox has been removed from the appraisal tool page.
-   **MMR Engine (Tier 1)**: `client/src/lib/mmr.ts` implements a multi-tier wholesale valuation model:
    -   **Tier 1A**: Segment-specific per-mileage-band depreciation curves (truck/suv/sedan/ev/conv × 4 bands: 0-50k, 50-100k, 100-150k, 150k+).
    -   **Tier 1B**: `extractConditionGrade(title, description)` — parses listing text for rough/below-avg/clean/extra-clean signals and returns a grade (1.5–4.8) applied as an 8%/grade-point multiplier.
    -   **Tier 1C**: `getRegionalMultiplier(location, vType)` — region-aware market index (Southeast, Southwest, West, Midwest, Northeast) per vehicle segment, wired into every `calcMmr()` call.
    -   `useMmr` hook auto-passes `lead.title`, `lead.aiReasoning`, and `lead.dealerName` (location) so every lead card and lead detail panel benefits automatically.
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
-   `client/src/pages/lead-hunter.tsx` — Lead Hunter with HiBid multi-keyword support.
-   `client/src/pages/classic-hunter.tsx` — Classic Hunter with HiBid multi-keyword support.
-   `client/src/components/leads-panel.tsx` — Lead detail panel with MMR card.
-   `client/src/pages/appraisal-tool.tsx` — Full appraisal tool (Single-View Toolbox removed).
-   `client/src/pages/sell.tsx` — Public /sell wizard.
-   `server/routes.ts` — All API routes.
-   `server/storage.ts` — Database storage interface.
-   `shared/schema.ts` — Drizzle ORM schema (includes `auction_comps` table).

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

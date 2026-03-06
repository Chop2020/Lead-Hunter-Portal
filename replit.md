# Overview

This project, named **Lead Hunter**, is a specialized application for car dealerships. Its core function is to scrape car-by-owner listings from various online marketplaces based on user-defined criteria. It provides real-time scrape progress, identifies "HOT" leads through keyword and price analysis, and stores all data in a PostgreSQL database. The application enhances the lead acquisition and valuation process by enabling lead export to Google Sheets, integration with an Appraisal Tool for instant deal analysis, and a Classic Valuation Tool for vintage vehicles. The system is designed to streamline lead management, communication, and profit calculation, ultimately boosting efficiency and profitability for dealerships.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend
The frontend is built with React and TypeScript using Vite, employing `wouter` for routing, TanStack React Query for server state management, and `shadcn/ui` (leveraging Radix UI and Tailwind CSS) for components. It supports real-time updates via WebSockets and enforces a dark mode by default.

## Backend
The backend utilizes Express 5 with Node.js and TypeScript, incorporating a WebSocket server for real-time client communication. It offers RESTful API endpoints and directly integrates with Apify for scraping. Server-side AI analysis using OpenAI GPT-4o-mini asynchronously scores seller motivation for leads.

## Data Layer
A PostgreSQL database, managed by Drizzle ORM, handles persistent storage. The schema (`shared/schema.ts`) includes tables for users, scrapes, leads, classic leads, AI activity, audit logs, SMS messages, lead notes, saved searches, auction comparables, saved appraisals, and settings.

## Core Features and Modules
-   **Lead Management**: Real-time scraping of car listings, classification of "HOT" leads, duplicate detection, and a Kanban-style Lead Pipeline/Status Board for managing lead stages.
-   **Valuation & Appraisal Tools**:
    -   **Appraisal Tool (Single-View Valuation Toolbox)**: Comprehensive vehicle valuation including VIN decoding (NHTSA), AI-estimated market values, local comparables, and integration of "The Buy" (acquisition costs), "Market Intelligence" (MMR, retail floors/ceilings), and "Risk Adjusters" (CR Factor, Recon Buffer). Features a dynamic "Live Spread Banner" for real-time profit and max bid calculation. **Auto-MSRP Engine**: 4-tier MSRP lookup — Priority 1: local `server/msrp_reference.json` (Toyota, Lexus, Porsche 1995-2026), Priority 2: Google SerpAPI scraper (`scrapers/google_msrp_scraper.py` — searches Google answer box, knowledge graph, and organic results for MSRP dollar amounts), Priority 3: OpenAI GPT-4o-mini Smart Estimate, Priority 4: manual entry. Shows loading state during lookup, source indicator (lucide Info icon) with labels: "Local Database", "Google (Answer Box/Knowledge Graph/Search Result)" (shown as "🔍 Sourced from Google" in blue), "AI Estimate", "VIN Decode (NHTSA)", "Manual Override". User can always override. AbortController guards against stale lookups. **MSRP-Anchored Depreciation (Linear Smoothing + Anchor-Based Forecasting)**: Uses live ADJ MMR (or Carvana data) as the absolute Anchor Point at the current year. **Backward Smoothing**: From anchor, adds segment-specific appreciation factor per year going back to MSRP (Trucks/SUVs +12%, EVs +18%, Luxury/Analog +8%, Standard varies by age); if backward extrapolation exceeds MSRP, clamps to MSRP at vehicle year and linearly interpolates between MSRP and anchor. **Forward Smoothing**: From anchor, subtracts monthly burn rate (anchor × forward dep rate / 12) continuously — no jumps between current day and projections. Floor at 5% of MSRP. **Segment Detection**: Trucks/SUVs (F-150, Tacoma, 4Runner, Wrangler, etc.), EVs, Luxury/Analog, Standard. Result: single continuous smooth curve passing directly through the live market data point. **Multi-Point Non-Linear Analysis**: Retail comps from Apify scraper plotted as scatter dots on chart showing price spread. **Mileage Cliffs**: Sharp drops at 100k miles (-15%) and 150k miles (-28%) reflecting 2026 buyer psychology. **Three-Tier Values**: Wholesale Floor (×0.85), Retail Reality (×1.12), Intrinsic AI Value shown in chart, table, and value breakdown display. **Ownership & Accident Toggles**: 1-Owner (+5%) and Accident History (-15%) checkboxes instantly shift the entire curve. **Analog Flatline**: Vehicles 12+ years old with luxury/analog keywords get a 15% MSRP minimum floor value based on historic scrap and enthusiast demand. Retained Value % dial, Total Depreciation from New, Curve-to-New Recharts ComposedChart, 5-year forecast table, visual flags for Stabilized Value, High Premium/Short Supply, and Analog Flatline. Backend: `depreciation_curve()` in `intelligence_layers/valuation_engine.py`. API: `POST /api/msrp-lookup`. **Depreciation Velocity Module (Interactive Velocity Dashboard)**: Calculates Monthly Burn = (Current MMR - MMR Forecast) / 12, Daily Burn = Monthly Burn / 30. V-Score dial (1-10): 1-3 green Slow Burn (hold), 4-7 amber Steady (30-day flip), 8-10 red High Velocity (wholesale exit). Segment-aware depreciation rates: EV 18%, Luxury/Analog 8% (analog keywords: manual, V8, V10, V12, naturally aspirated, flat six, boxer, 6-speed, 5-speed), Standard varies by age. **Interactive Chart**: Recharts AreaChart from MSRP (Year 0) through current year to 5-year projection; custom hover tooltip shows Projected Value, Total Loss from New, and % of MSRP at each point. **Velocity & Countdown Header**: V-Score gauge and Days to Breakeven countdown embedded in sticky Live Spread banner; timer turns red with pulse animation when <14 days of profit remain. **Deep-Dive Table**: Year-by-year breakdown with columns: Period, Market Value, % MSRP Retained, Annual Loss ($). All values react instantly to ADJ MMR and Recon Buffer changes (React useMemo). Exit Strategy Countdown: Days to Breakeven = (Current Offer - Landed Cost) / Daily Burn Rate. Shows Profit Expiry date. Backend logic mirrored in `intelligence_layers/valuation_engine.py` (`depreciation_velocity()`).
    -   **Advanced Strategy Map**: 12-month visual strategy projection below the Valuation Toolbox. **MMR Reality Check**: Toggle overlay of ADJ MMR Forecast on chart with 30-Day and 1-Year Wholesale markers. **Death Date Logic**: Daily Holding Cost = Daily Depreciation + $15 lot/insurance; horizontal Landed Cost line; intersection marks "DEATH DATE" (zero profit). **Arbitrage Zone**: Green shaded area between wholesale (ADJ MMR) and Cars.com retail ceiling representing negotiation room. **Local Heat (Saturation) Factor**: Pulls total local listings from Cars.com scraper; if >15 listings, applies 10% saturation penalty to 30-day forecast. **Strategy Recommendation**: GREEN = "High Arbitrage. Hold for Retail." / YELLOW = "Low Spread. Quick-Flip/Wholesale Exit." / RED = "High Velocity. Execute Carvana/CarMax Exit IMMEDIATELY." Backend logic mirrored in `intelligence_layers/valuation_engine.py` (`advanced_strategy_map()`). State persists via sessionStorage.
    -   **Classic Valuation Tool**: Auction-based valuation for vintage vehicles, featuring AI-powered classic VIN decoding, provenance multipliers, "tribal knowledge" integration for known issues, market velocity analytics, and condition adjustments.
-   **Communication**: Integrated SMS messaging via Twilio for individual and bulk communication with leads, including templates and history tracking.
-   **Search & Discovery**: Allows saving search profiles for re-use, includes a mobile-optimized Quick Scan mode for rapid VIN scanning and valuation, and a Retail Checker for obtaining Carvana/CarMax retail values.
-   **Arbitrage Dashboard**: Provides a dedicated view of leads with retail offers, color-coded by flip margin, with options to get CarMax quotes. Features a global "Buying Mode: Private / Dealer Rep" toggle for instant recalculation of landed costs and profit.
-   **Sentinel (Command Center)**: A split-pane interface for real-time lead feed, detailed lead intelligence (Vision AI, Landed Cost, Exit Prices, Market Intel, ADJ MMR Override), and an interactive map.
-   **Financial & Paperwork**:
    -   **ADJ MMR Override**: Allows manual adjustment of MMR and condition grade within Sentinel.
    -   **Finance Engine**: Calculates Florida-specific acquisition costs based on private party or dealer representation modes.
    -   **Dealer Profiles**: Manages multiple dealer profiles for auto-filling paperwork.
    -   **Paperwork Generation**: Generates FL Bill of Sale and Resale Affidavit PDFs.
-   **HiBid Auction Integration**: Scrapes HiBid auction listings via `lexis-solutions/hibid-com-scraper` Apify actor for both Lead Hunter and Classic Hunter. Active listings become leads; completed/sold listings are stored as `auction_comps` for valuation comparables in the Appraisal Tool. 15% buyer's premium applied. Schema: `auction_comps` table with soldPrice, auctionDate, auctionHouse, buyerPremium fields.
-   **Reliability Scout (Critical Checkpoints)**: Auto-triggered on VIN decode in the Appraisal Tool. Backend (`POST /api/reliability-scout`) uses SerpAPI scraper (`scrapers/reliability_scout.py`) as primary source with NHTSA Complaints API as fallback. Displays known issues as checkboxes — checking an issue adds its estimated repair cost to the Recon Buffer. Also shows NHTSA safety recalls. Returns `status` field ("ok", "partial", "unavailable") for proper UX messaging.
-   **Market Intelligence**: Utilizes Apify to scrape Cars.com for market data, including average listing prices (Retail Ceiling), Days on Market, and Liquidity Scores.
-   **Mobile-Friendly Design**: Responsive design using Tailwind CSS, including a VIN barcode/QR scanner.

# External Dependencies

-   **PostgreSQL**: Main database.
-   **Apify Client**: Used for scraping various online marketplaces.
-   **OpenAI GPT-4o-mini**: For AI-powered lead motivation and valuation analysis.
-   **Twilio**: For SMS communication.
-   **SerpAPI (Google Search)**: For Google-based MSRP lookups via `scrapers/google_msrp_scraper.py`.
-   **NHTSA API**: For VIN decoding.
-   **Google Sheets API**: For exporting leads.
-   **Drizzle ORM + Drizzle Kit**: For database management.
-   **`ws` library**: For WebSocket communication.
-   **Radix UI**: UI primitives.
-   **TanStack React Query**: Frontend server state management.
-   **Vite**: Frontend build tool.
-   **`html5-qrcode`**: For mobile VIN scanning.
-   **Leaflet.js**: For interactive maps.
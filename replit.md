# Overview
Lead Hunter is an application designed for car dealerships to optimize lead acquisition, valuation, and management. It automates the scraping of car-by-owner listings, intelligently identifies high-potential leads, and stores this data for efficient access. The system integrates real-time appraisal tools, including AI-driven market value estimations and specialized classic vehicle valuations, to facilitate instant deal analysis. Lead Hunter aims to significantly enhance efficiency and profitability for dealerships by streamlining lead generation, communication, and profit calculation.

# User Preferences
Preferred communication style: Simple, everyday language.

# System Architecture
## Core Application
The application features a React, TypeScript, Vite, and `shadcn/ui` based frontend with `wouter` for routing and TanStack React Query for state management. The backend is built with Express 5, Node.js, and TypeScript, providing RESTful APIs and real-time communication via WebSockets. Data persistence is handled by a PostgreSQL database managed with Drizzle ORM.
Navigation uses a collapsible sidebar organized into groups: HUNT, INTELLIGENCE, VALUATION, PIPELINE, and ALERTS.

## Key Features and Modules
-   **Lead Management**: Real-time scraping from Craigslist, Facebook, OfferUp, HiBid (multi-keyword), and Cars & Bids for Lead Hunter; Craigslist, Facebook, Hemmings, ClassicCars.com, Copart, Bring a Trailer, Cars & Bids, and HiBid (multi-keyword) for Classic Hunter. Includes "HOT" lead classification, duplicate detection, a Kanban-style pipeline, Sentinel Score for prioritization, and manual lead import with AI analysis and NHTSA recall scans. Both Lead Hunter and Classic Hunter use a compact horizontal top-bar layout (no sidebar): ROW1 has area input, radius, launch/stop, live indicator, and bookmark toggle; ROW2 has source checkboxes and Advanced toggle; Advanced panel exposes keywords, HiBid-specific keywords, and Save Search. Past hunts appear in a horizontal scrollable strip below the controls bar. The full remaining height is given to the leads panel.
-   **Valuation & Appraisal**: Offers an Appraisal Tool with AI-estimated market values, local comparables, and depreciation modeling. A Classic Valuation Tool provides auction-based valuation for vintage vehicles. The Consensus of 2 Valuation Engine provides market-linked valuations from two sources, averaged and adjusted with a Florida Regional Correction. Completed HiBid and Cars & Bids auction results are stored in the `auction_comps` table as valuation comparables and surfaced in the Appraisal Tool via the `AuctionCompsSection` component (`GET /api/auction-comps?make=&model=&yearMin=&yearMax=`).
-   **MMR Engine**: A server-side engine stamps `mmrAtTimeOfLead`, `mmrRetailAtTime`, and `mmrConditionGrade` on every lead at scrape time, never re-derived. A client-side MMR engine implements a multi-tier wholesale valuation model including segment-specific depreciation curves, condition grade extraction, region-aware market indexing, dynamic retail margins, DOM staleness penalties, and EV battery degradation penalties. Live regional data from VinAudit (ZIP-specific) overrides the static regional multiplier table when available (confidence ≥50). Static multiplier table remains as fallback. New fields: `zipCode`, `regionalMarketValue`, `regionalRetailValue`, `regionalTradeIn`, `regionalDataSource`, `regionalCompsCount`, `regionalAvgDOM`, `regionalAvgPrice`, `regionalMinPrice`, `regionalMarketDaysSupply`, `regionalDataFetchedAt`, `regionalConfidence`. On-demand refresh via `POST /api/leads/:id/refresh-regional`. Bulk backfill via `POST /api/admin/backfill-regional`. ZIP extraction utility in `server/lib/zip-extractor.ts` with full FL city→ZIP mapping.
-   **Estimated Mileage System**: When a listing title contains no mileage, the server estimates it using segment-aware rates (trucks 14k/yr, luxury 11k/yr, vans 15k/yr, default 13k/yr) via `estimateMileage()` in `server/lib/mmr-engine.ts`. Two new schema fields: `mileageEstimated` (0/1 flag) and `estimatedMileage` (the computed value). When `mileageEstimated=1`, the MMR engine skips the mileage-deviation penalty and applies the segment average. An amber "Mileage Estimated" banner appears in the lead detail panel with an input to enter real mileage; on save the `PATCH /api/leads/:id` route re-stamps `mmrAtTimeOfLead`, `mmrRetailAtTime`, and `mmrConditionGrade` using the corrected value and clears the estimated flag. Quick Scan also auto-fills estimated mileage from vehicle age with a dismissible amber note.
-   **Intelligence Engine**: Advanced lead analysis including price drop detection, VIN auto-extraction, market comparables engine for similar sold listings, and a watchlist/deal alert system.
-   **Business Intelligence Engine**: Features a Flip Profit Estimator, MMR Heat Map for deal quality visualization, Historical Accuracy Tracking for lead outcomes, an MMR Calibration Dashboard, and Auction Intel for scoring auction run lists against MMR.
-   **Communication**: Integrated SMS messaging via Twilio for lead communication.
-   **Dealer Command Dashboard**: Consolidates lead types and appraisal valuations, featuring an Evaluation Grid with profit spread, Risk Factor, Margin Meter, and a Triage Deal Sheet with AI damage tags and a Net Offer Calculator. Highlights "High-Value Deals" via an Arbitrage Engine.
-   **Live Inspection Tool & Legal Engine**: Mobile-optimized for on-site inspections, with real-time offer adjustments, digital signature, and automatic Bill of Sale PDF generation.
-   **Sentinel (Command Center)**: A split-pane interface providing real-time lead feeds, detailed lead intelligence, an interactive map, and monitoring.
-   **Financial & Paperwork**: Includes ADJ MMR Override, Florida-specific Finance Engine, Dealer Profiles, and PDF generation for sales documents.
-   **Send to Appraisal Flow**: Shared utility `client/src/lib/send-to-appraisal.ts` navigates to the Appraisal Tool with vehicle data pre-filled via URL params and `autoTrigger=1`, which fires the VIN decode or MMY valuation automatically after 300ms. "Full Appraisal →" buttons appear in Quick Scan (after result), Command Center feed cards and IntelPanel, and the Lead Hunter leads panel. The leads-panel preserves listing photos in sessionStorage before navigating.
-   **Field Valuation Tool (`/quick-scan`)**: Mobile-first auction tool with VIN scanning, manual entry with offline MMR calculation, field log, and live session integration — "Add to Session" button saves directly to DB when a session is active. "Full Appraisal →" button launches the Appraisal Tool pre-filled with the scanned vehicle's data.
-   **Auction Session Management (`/auction-sessions`, `/auction-sessions/:id`)**: Full auction session lifecycle — create/manage auction houses (name, location, type, color tag), create dated sessions linked to houses, log vehicles per session via Quick Scan, record outcomes (Bought/Passed/Outbid/No Sale) with actual sale prices, auto-calculate MMR variance, import bought vehicles as leads. Session history grouped by auction house with accuracy stats.
-   **Session Selector Component**: Dropdown panel shown in Quick Scan header for creating or switching sessions without leaving the scanning flow.
-   **Auction Day Report (`/field-report`)**: Post-auction analysis page summarizing logged vehicles, accuracy, and key insights.
-   **Search & Discovery**: Features saved search profiles, mobile-optimized Quick Scan for VINs, and Retail Checker for competitor values.
-   **Public Sell Wizard (`/sell`)**: A 3-step mobile wizard for private sellers, offering plate/VIN/YMM entry, mileage/condition/competitor offer, photo upload with AI damage scan, and an instant guaranteed cash offer display.
-   **Mapping**: An interactive Leaflet map displaying lead locations with color-coded pins.
-   **AI & Automation**: Includes Vision AI for damage detection, AI VIN Scanner (Quagga2 barcode auto-scan on Android/desktop + GPT-4o-mini Vision SNAP fallback on iOS), Fast-Cash Offer automation, and Pounce SMS Closer.
-   **Recall & Safety System**: Full NHTSA recall integration stamped at scrape time. 9 recall fields on the leads table (`recallCount`, `recallOpenCount`, `recallCriticalCount`, `recallCompletedCount`, `recallSummary`, `recallCheckedAt`, `recallCheckSource`, `hasCriticalRecall`, `recallMmrImpact`). Recall deduction of 8%/critical recall and 3%/standard recall (max 25%) applied to MMR. Deal scores penalized up to -15 pts for open recalls. `RecallBadge`, `RecallCard`, `RecallInline` components surface recall data throughout the UI (leads-panel, command-center, pipeline, appraisal-tool). Routes: `POST /api/leads/:id/refresh-recalls`, `GET /api/vehicle/recalls-by-ymmt`, `POST /api/admin/backfill-recalls`. Backfill button on MMR Calibration Dashboard.
-   **Market Intelligence & Analytics**: Reliability Scout uses NHTSA for recalls, Market Intelligence scrapes Cars.com for Days on Market and Liquidity Scores, and the Regional Velocity Engine provides market days supply and decay prediction.
-   **Wholesale Exit**: D2D Wholesale Exit Engine facilitates direct-to-dealer wholesale offers via SMS to a configurable Dealer Network.
-   **Standalone Python Tools**: Realtime Valuation Graph (Streamlit + Plotly), Regional Velocity Engine (Streamlit), and D2D Wholesale Exit Engine (Streamlit).

# External Dependencies
-   **PostgreSQL**: Main database.
-   **Apify Client**: For scraping online marketplaces (e.g., HiBid, Cars.com).
-   **OpenAI GPT-4o-mini**: For AI analysis (seller motivation, valuation, VIN OCR, Vision AI damage detection).
-   **Twilio**: For SMS communication.
-   **SerpAPI (Google Search)**: For Google-based MSRP lookups and regional data.
-   **NHTSA vPIC API**: For VIN decoding and recall information.
-   **Google Sheets API**: For exporting leads.
-   **Drizzle ORM**: For database management.
-   **`ws` library**: For WebSocket communication.
-   **Quagga2 (`@ericblade/quagga2`)**: Barcode scanning library for VIN scanner (Code 39 / Code 128).
-   **Radix UI**: UI primitives.
-   **TanStack React Query**: Frontend server state management.
-   **Zippopotam.us**: For geocoding.
-   **MarketCheck Sales API**: For local sold-price data.
-   **Streamlit + Plotly**: For standalone Python tools.
-   **Twilio Python SDK**: Used in Python scripts for SMS blasting.
-   **apify-client (Python)**: For triggering Apify scrapes in Python CLI tools.
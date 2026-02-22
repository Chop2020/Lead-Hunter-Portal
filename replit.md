# Overview

This is a **Lead Hunter** application — a car dealership lead scraping tool that allows users to specify a target area, search radius, and marketplace sources (Craigslist and/or Facebook Marketplace), then scrapes car-by-owner listings using Apify scrapers via n8n workflows. The app displays real-time scrape progress via WebSocket updates, shows a radar animation during active scrapes, classifies HOT leads using keyword analysis and price thresholds, maintains a status log, and stores all scraped car listings in a PostgreSQL database. Users can select individual leads via checkboxes and export them to a Google Sheet with full listing details and date added. Leads can be sent directly to the Appraisal Tool via "Send to Appraisal" buttons, pre-filling vehicle data and showing the original asking price alongside MMR wholesale valuation for instant deal analysis.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend (React + Vite)

- **Framework**: React with TypeScript, bundled by Vite
- **Routing**: Uses `wouter` for lightweight client-side routing
- **State Management**: TanStack React Query for server state; local React state for UI concerns like logs and hunting status
- **UI Components**: shadcn/ui component library (new-york style) built on Radix UI primitives with Tailwind CSS
- **Styling**: Tailwind CSS with CSS variables for theming; dark mode is forced on by default via `document.documentElement.classList.add("dark")`
- **Real-time Updates**: Native WebSocket connection from the client to receive scrape progress updates
- **Path Aliases**: `@/` maps to `client/src/`, `@shared/` maps to `shared/`

**Key frontend files:**
- `client/src/App.tsx` — App shell with routing and providers
- `client/src/pages/lead-hunter.tsx` — Main page with scrape form, radar animation, status log, and history table
- `client/src/components/radar-animation.tsx` — Animated radar UI during active scrapes
- `client/src/components/status-log.tsx` — Real-time log display component
- `client/src/components/scrape-history-table.tsx` — Table showing past scrapes
- `client/src/lib/queryClient.ts` — Centralized API request helper and React Query configuration

## Backend (Express + Node.js)

- **Framework**: Express 5 running on Node.js with TypeScript (executed via `tsx`)
- **HTTP Server**: Node's `http.createServer` wrapping Express, enabling WebSocket upgrades on the same port
- **WebSocket**: `ws` library for real-time scrape progress broadcasting to connected clients
- **API Pattern**: REST endpoints under `/api/` prefix; JSON request/response
- **Apify Integration**: Uses `apify-client` to run `apify/cheerio-scraper` actor against Craigslist car-by-owner listings. Requires APIFY_API_TOKEN secret
- **HOT Lead Classification**: Keyword analysis ("must sell", "obo", "price reduced", etc.) and price threshold (<$5000) to identify motivated sellers
- **Server-side AI Analysis**: When leads arrive without AI scores, the server runs background OpenAI GPT-4o-mini analysis in batches of 5, scoring seller motivation (0-100) with reasoning. Runs asynchronously so webhook responds instantly. Requires OPENAI_API_KEY secret.
- **Build**: Production build uses esbuild for the server and Vite for the client; outputs to `dist/`

**Key backend files:**
- `server/index.ts` — Express app setup, middleware, logging
- `server/routes.ts` — API route registration, WebSocket server setup, Apify scrape logic, background AI analysis orchestration
- `server/ai-analysis.ts` — OpenAI-powered batched lead motivation analysis (GPT-4o-mini)
- `server/storage.ts` — Database access layer using Drizzle ORM
- `server/vite.ts` — Vite dev server middleware integration for development
- `server/static.ts` — Static file serving for production builds

## Data Layer

- **Database**: PostgreSQL (required via `DATABASE_URL` environment variable)
- **ORM**: Drizzle ORM with `drizzle-zod` for schema-to-validation integration
- **Schema location**: `shared/schema.ts` — shared between client and server
- **Schema push**: Use `npm run db:push` (runs `drizzle-kit push`) to sync schema to database
- **Tables**:
  - `users` — id (UUID, auto-generated), username (unique), password
  - `scrapes` — id (serial), target_area, search_radius, performed_by, hot_leads_found, total_listings, status, sources (text, comma-separated: "craigslist", "facebook"), created_at
  - `leads` — id (serial), scrape_id, title, price, mileage, year, make, model, trim, vin, exterior_color, interior_color, engine, transmission, drive_type, fuel_type, dealer_name, dealer_phone, dealer_address, listing_url, image_url, source (text: "craigslist" or "facebook"), is_hot, motivation_score, ai_reasoning, agent_status (enum: Analyzing/Completed/Flagged), created_at
  - `ai_activity_log` — id (serial), lead_id, lead_title, motivation_score, decision, created_at
  - `audit_logs` — id (serial), message (text), level (enum: Info/Success/Warning), created_at

## Storage Interface

The `IStorage` interface in `server/storage.ts` defines the data access contract. `DatabaseStorage` implements it using Drizzle ORM queries against PostgreSQL. The exported `storage` instance is used throughout the server routes.

## Development vs Production

- **Development**: `npm run dev` starts the server with Vite middleware for HMR; uses `tsx` for TypeScript execution
- **Production**: `npm run build` compiles both client (Vite) and server (esbuild) to `dist/`; `npm start` runs the compiled output

# External Dependencies

- **PostgreSQL** — Primary database, connected via `DATABASE_URL` environment variable, using `pg` (node-postgres) driver
- **Apify Client** — `apify-client` npm package for running the `apify/cheerio-scraper` actor to scrape Craigslist listings
- **APIFY_API_TOKEN** — Required secret for Apify API access; stored as environment secret
- **WebSocket (ws)** — Real-time communication for scrape progress updates
- **Drizzle ORM + Drizzle Kit** — Database ORM and migration/push tooling
- **Radix UI** — Headless UI primitives for accessible components (used via shadcn/ui)
- **TanStack React Query** — Server state management and data fetching
- **Vite** — Frontend build tool and dev server
- **Replit Plugins** — `@replit/vite-plugin-runtime-error-modal`, `@replit/vite-plugin-cartographer`, `@replit/vite-plugin-dev-banner` for Replit-specific development experience

**Key frontend files (additional):**
- `client/src/components/leads-panel.tsx` — Panel displaying individual car listings with HOT lead indicators, checkboxes for selection, and Google Sheets export
- `client/src/components/ai-activity-feed.tsx` — Live AI Activity feed showing scrolling log of agent decisions with motivation scores
- `client/src/pages/appraisal-tool.tsx` — Appraisal Tool page with VIN Decoder: VIN input, Decode VIN button, auto-filled read-only fields (Year, Make, Model, Trim, Body Style, Engine Type)

**Key backend files (additional):**
- `server/google-sheets.ts` — Google Sheets integration (Replit connection) for creating sheets and appending lead data

## VIN Decoder (Appraisal Tool)

- **Route**: `/appraisal` — Appraisal Tool page with tabbed search (VIN Search / Make-Model-Year Search), AI valuation, condition adjustments, and local market comparisons
- **API**: `POST /api/vin/decode` — Validates VIN (17 chars, A-HJ-NPR-Z0-9), decodes via NHTSA API (with optional n8n fallback), returns 15+ vehicle fields + AI-estimated market value range. Accepts optional `mileage`, `conditionGrade` (1-5), and `vehicleHistory` object (owners, accidents, titleStatus, frameDamage, airbagDeploy, floodDamage).
- **API**: `POST /api/vehicle/lookup` — Make/Model/Year search: validates year range, cross-references NHTSA `GetModelsForMakeYear` for vehicle type, then uses OpenAI GPT-4o-mini for MMR-style valuation + vehicle detail inference. Returns same `VinDecodeResult` shape as VIN decode. Accepts same optional `mileage`, `conditionGrade`, `vehicleHistory` params.
- **API**: `POST /api/comparables/search` — Uses Apify cheerio-scraper to search Craigslist for similar vehicles by make/model/year in a selected metro area. Returns up to 15 listings with titles, prices, locations, and URLs.
- **Setting**: `vin_decoder_webhook_url` — Configurable in Settings page; optional external endpoint that decodes VINs (falls back to NHTSA direct)
- **Flow**: User enters VIN + optional mileage → decode → auto-fill 15+ fields + MSRP + AI value range → search local comparables → check condition items → see adjusted resale value
- **Vehicle History (AutoCheck-style)**: Input owners count (1-5+), accidents (0-3+), title status (clean/rebuilt/salvage/lemon), frame damage, airbag deployment, flood damage. Each factor applies percentage-based deductions: 2 owners -3%, 3 owners -7%, 4+ owners -12%; 1 accident -12%, 2 accidents -23%, 3+ -35%; salvage title -48%, rebuilt -28%, lemon -38%; frame damage -32%, airbag deploy -18%, flood -42%. Total capped at 85%. History sent to AI prompt for initial valuation and also applied client-side to adjusted values.
- **Condition Adjustments**: 40+ repair/reconditioning items in 6 categories with vehicle-type cost multipliers (truck 1.2x, SUV 1.15x, etc.) deducted from valuation
- **Local Comparisons**: Search 30 major US metro areas on Craigslist for similar owner listings; displays lowest/average/highest asking prices and individual listing details

## Classic Valuation Tool (Auction-Based)

- **Route**: `/classic-valuator` — Auction-based valuation tool for classic/vintage vehicles, mirrors Appraisal Tool structure with VIN/MMY tabs
- **API**: `POST /api/classic-valuator` — Accepts {year, make, model, trim?, conditionGrade (1-5), mileage?, area?}. Uses OpenAI GPT-4o-mini for auction-based valuation (Bring a Trailer, Cars & Bids, Mecum, Barrett-Jackson, Hagerty knowledge) + Apify Craigslist scraping for current comparable listings. Returns estimated value, range, condition multiplier, market heat indicator, confidence score, notable auction results, desirability factors, investment outlook, appraisal narrative, and comparable listings with prices.
- **VIN Decode**: Uses NHTSA API via `POST /api/vin/decode` for vehicle identification, then auto-triggers classic valuation for pricing
- **MMY Search**: Directly calls `/api/classic-valuator` for combined identification + auction-based pricing
- **Condition Tiers**: 1=Concours (1.35-1.50x), 2=Excellent (1.10-1.25x), 3=Good (1.00x baseline), 4=Fair (0.65-0.80x), 5=Project (0.30-0.50x)
- **Market Heat**: Rising/Stable/Cooling based on recent sales trends vs historical average
- **Appraisal Certificate**: Rich display with fair market value, value range, market heat badge, confidence bar, notable auction results, desirability factors, investment outlook, and appraisal narrative
- **Classic Condition Items**: 35 restoration-specific items across 6 categories (Chrome & Trim, Paint & Body, Interior, Mechanical, Glass & Weather, Wheels & Tires)
- **Send from Classic Hunter**: URL param prefill with asking price comparison banner
- **No DB storage**: Valuations are transient (not persisted to database)
- **Frontend**: `client/src/pages/classic-valuator.tsx`

## Direct Apify Scraping (No n8n)

The app scrapes directly via Apify — no external workflow tools needed:

1. **Craigslist** — Uses `apify/cheerio-scraper` actor to scrape car-by-owner listings for the target area
2. **Facebook Marketplace** — Uses `apify/facebook-marketplace-scraper` actor with startUrls pointing to marketplace vehicle category pages
3. **Reddit** — Uses `trudax/reddit-scraper` actor to search car-selling subreddits and posts by area, filtering for sale-related keywords
4. **OfferUp** — Uses `igolaizola/offerup-scraper` actor with zip code lookup for the target area
5. **Hemmings** — Uses `ecomscrape/hemmings-cars-search-scraper` actor for classic/vintage car marketplace listings (Classic Hunter only)
6. **ClassicCars.com** — Uses `ecomscrape/classiccars-com-search-scraper` actor for collector vehicle marketplace (Classic Hunter only)
7. **Copart** — Uses `parseforge/copart-public-search-scraper` actor for salvage/auction vehicles with bid data (Classic Hunter only)
8. **Bring a Trailer** — Uses `parseforge/bringatrailer-auctions-scraper` actor for enthusiast car auction listings (Classic Hunter only)
9. **Cars & Bids** — Uses `ivanvs/cars-and-bids-scraper` actor for modern enthusiast auction listings (Classic Hunter only)
5. **AI Analysis** — After leads are saved, built-in server-side AI analysis runs via `server/ai-analysis.ts` using OpenAI GPT-4o-mini (requires OPENAI_API_KEY secret). Leads are analyzed in batches of 5 for seller motivation scoring.
6. **Background Processing** — Scrapes run in background with WebSocket progress updates. The `/api/scrapes/launch` endpoint returns immediately with a scrape ID.

Required secret: `APIFY_API_TOKEN` for Apify API access.

## Mobile-Friendly Design

All pages use responsive Tailwind CSS classes for mobile-first design:
- Container padding: `px-3 sm:px-4 py-4 sm:py-8`
- Page titles: `text-xl sm:text-2xl`
- Grid layouts: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` (collapse on small screens)
- Card internal padding: `p-4 sm:p-6`
- Touch-friendly: delete buttons always visible on mobile (hidden behind hover on desktop)
- VIN barcode/QR scanner: Camera scan button on Appraisal Tool VIN input, hidden on desktop (lg:hidden), uses html5-qrcode library
- Viewport meta tag configured in `client/index.html`
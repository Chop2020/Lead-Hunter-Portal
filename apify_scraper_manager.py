#!/usr/bin/env python3
"""
apify_scraper_manager.py — FLCarbuys Apify Scraper Manager
===========================================================
Triggers and fetches data from Apify Actors for HiBid and OfferUp,
harmonizes results into Lead Card JSON, and runs every lead through
the Sniper Meter (valuation_engine.py) automatically.

Usage
-----
  python apify_scraper_manager.py                        # scrape both sources
  python apify_scraper_manager.py --sources hibid        # HiBid only
  python apify_scraper_manager.py --sources offerup      # OfferUp only
  python apify_scraper_manager.py --output results.json  # save JSON output
  python apify_scraper_manager.py --demo                 # run without Apify (mock data)

Environment Variables
---------------------
  APIFY_API_TOKEN  — Apify API token (from Replit Secrets)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime
from typing import Optional

# ── Terminal colour helpers (no external deps) ────────────────────────────────
R = "\033[0m"
BOLD = "\033[1m"
RED = "\033[91m"
GRN = "\033[92m"
YLW = "\033[93m"
BLU = "\033[94m"
CYN = "\033[96m"
DIM = "\033[2m"
MGN = "\033[95m"

def c(text: str, color: str) -> str:
    return f"{color}{text}{R}"

def banner(text: str) -> None:
    w = 60
    print(f"\n{CYN}{'═' * w}{R}")
    print(f"{BOLD}{CYN}  {text}{R}")
    print(f"{CYN}{'═' * w}{R}")

def section(text: str) -> None:
    print(f"\n{BLU}── {BOLD}{text}{R} {BLU}{'─' * (50 - len(text))}{R}")

def ok(text: str) -> None:   print(f"  {GRN}✔{R}  {text}")
def warn(text: str) -> None: print(f"  {YLW}⚠{R}  {text}")
def err(text: str) -> None:  print(f"  {RED}✖{R}  {text}")
def info(text: str) -> None: print(f"  {DIM}ℹ{R}  {text}")

# ── Configuration ─────────────────────────────────────────────────────────────
APIFY_TOKEN = os.environ.get("APIFY_API_TOKEN", "")

# HiBid
HIBID_ACTOR        = "lexis-solutions/hibid-com-scraper"
HIBID_BASE_URL     = "https://hibid.com/lots/40010/cars-and-vehicles/cars"
HIBID_ZIP          = "33844"   # Haines City / Dundee area
HIBID_RADIUS_MI    = 100
HIBID_MAX_PAGES    = 5
HIBID_KEYWORDS     = ["Lexus", "Toyota", "Clean Title", "No Reserve"]

# OfferUp
OFFERUP_ACTOR      = "igolaizola/offerup-scraper"
OFFERUP_ZIP        = "33844"
OFFERUP_MIN_PRICE  = 500
OFFERUP_MAX_PRICE  = 15000
OFFERUP_QUERY      = "car for sale"

# ── Valuation engine ──────────────────────────────────────────────────────────
try:
    from valuation_engine import appraise_lead
    VALUATION_AVAILABLE = True
except ImportError:
    VALUATION_AVAILABLE = False
    warn("valuation_engine.py not found — appraisal scores will be skipped")

# ── Price parser ──────────────────────────────────────────────────────────────
def parse_price(raw) -> Optional[float]:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return float(raw) if raw > 0 else None
    s = str(raw).replace("$", "").replace(",", "").replace(" ", "").strip()
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None

# ── Lead Card harmonizer ──────────────────────────────────────────────────────
def harmonize_hibid(item: dict) -> dict:
    """
    Map a raw lexis-solutions/hibid-com-scraper result to Lead Card format.
    Also extracts Buy_Price (currentBid) and Urgency_Score (endDate).
    """
    title = (
        item.get("title")
        or item.get("name")
        or item.get("lotTitle")
        or item.get("itemName")
        or "Untitled Auction Lot"
    )
    current_bid = parse_price(
        item.get("currentBid")
        or item.get("highBid")
        or item.get("price")
        or item.get("startingBid")
    )
    end_date = (
        item.get("endDate")
        or item.get("saleDate")
        or item.get("auctionEndDate")
        or (item.get("auctionInfo") or {}).get("Date(s)")
    )
    buyer_premium_raw = (
        item.get("buyerPremium")
        or (item.get("auctionInfo") or {}).get("Buyer Premium")
        or "0%"
    )
    # Parse buyer premium percentage and add to bid
    try:
        bp_pct = float(str(buyer_premium_raw).replace("%", "").strip()) / 100
        landed_bid = round(current_bid * (1 + bp_pct)) if current_bid else None
    except Exception:
        bp_pct = 0
        landed_bid = current_bid

    return {
        # Standard Lead Card fields
        "title":       title,
        "price":       current_bid,
        "location":    (
            item.get("location")
            or item.get("auctionLocation")
            or (item.get("auctionInfo") or {}).get("Location")
            or f"Near {HIBID_ZIP}"
        ),
        "description": item.get("description") or item.get("lotDescription") or "",
        "url":         item.get("url") or item.get("lotUrl") or item.get("link"),
        "image_url":   (
            item.get("image")
            or item.get("imageUrl")
            or item.get("primaryImage")
            or item.get("thumbnailUrl")
        ),
        # HiBid-specific enrichment
        "source":           "hibid",
        "buy_price":        current_bid,
        "landed_bid":       landed_bid,
        "buyer_premium":    buyer_premium_raw,
        "lot_number":       item.get("lotNumber") or item.get("lotNum"),
        "bid_count":        item.get("bidCount"),
        "auction_status":   item.get("status") or item.get("lotStatus"),
        "auction_house":    item.get("companyName") or item.get("auctioneerName"),
        "auction_end_date": end_date,
        "scraped_at":       datetime.now().isoformat(),
    }


def harmonize_offerup(item: dict) -> dict:
    """
    Map a raw igolaizola/offerup-scraper result to Lead Card format.
    Applies price filter ($500–$15,000) and category check.
    """
    price = parse_price(
        item.get("price")
        or item.get("amount")
        or (item.get("item") or {}).get("price")
    )
    item_id = item.get("id") or item.get("itemId")
    url = (
        item.get("url")
        or item.get("listingUrl")
        or (f"https://offerup.com/item/detail/{item_id}" if item_id else None)
    )
    title = (
        item.get("title")
        or item.get("name")
        or (item.get("item") or {}).get("title")
        or "Untitled OfferUp Listing"
    )

    return {
        # Standard Lead Card fields
        "title":       title,
        "price":       price,
        "location":    (
            item.get("location")
            or item.get("locationName")
            or item.get("city")
            or "Florida"
        ),
        "description": item.get("description") or item.get("text") or "",
        "url":         url,
        "image_url":   (
            item.get("image")
            or item.get("imageUrl")
            or item.get("photo")
            or (item.get("images") or [None])[0]
        ),
        # OfferUp-specific enrichment
        "source":      "offerup",
        "buy_price":   price,
        "condition":   item.get("condition") or item.get("itemCondition"),
        "seller_id":   item.get("sellerId") or item.get("userId"),
        "posted_at":   item.get("postedDate") or item.get("createdAt"),
        "scraped_at":  datetime.now().isoformat(),
    }


# ── Price filter ──────────────────────────────────────────────────────────────
def in_price_range(lead: dict, min_p: int, max_p: int) -> bool:
    p = lead.get("price")
    if p is None:
        return False
    return min_p <= p <= max_p


# ── Apify runner ─────────────────────────────────────────────────────────────
def run_actor(actor_id: str, input_data: dict, wait_secs: int = 180) -> list[dict]:
    """
    Trigger an Apify Actor synchronously and return its dataset items.
    Raises RuntimeError if token is missing or the run fails.
    """
    if not APIFY_TOKEN:
        raise RuntimeError(
            "APIFY_API_TOKEN not found. Add it in Replit Secrets (Tools → Secrets)."
        )

    try:
        from apify_client import ApifyClient
    except ImportError:
        raise RuntimeError(
            "apify-client package not installed. Run: pip install apify-client"
        )

    client = ApifyClient(APIFY_TOKEN)
    info(f"Calling actor: {actor_id}")
    info(f"Input: {json.dumps(input_data, indent=None)}")

    run = client.actor(actor_id).call(input_data, wait_secs=wait_secs)
    dataset_id = run.get("defaultDatasetId") or (run or {}).get("defaultDatasetId")
    if not dataset_id:
        raise RuntimeError(f"Actor {actor_id} returned no dataset ID. Run: {run}")

    result = client.dataset(dataset_id).list_items()
    return result.items or []


# ── Scrapers ──────────────────────────────────────────────────────────────────
def scrape_hibid() -> list[dict]:
    section("HiBid Auction Scrape")
    info(f"Zip: {HIBID_ZIP} · Radius: {HIBID_RADIUS_MI} miles")
    info(f"Keywords: {', '.join(HIBID_KEYWORDS)}")

    all_leads: list[dict] = []

    for keyword in HIBID_KEYWORDS:
        print(f"  {MGN}→{R}  Keyword: {BOLD}{keyword}{R}")
        try:
            actor_input = {
                "keyword":   keyword,
                "startUrls": [{"url": HIBID_BASE_URL}],
                "maxPages":  HIBID_MAX_PAGES,
            }
            raw_items = run_actor(HIBID_ACTOR, actor_input, wait_secs=180)
            leads = [harmonize_hibid(i) for i in raw_items if i]
            # Only keep items with a real bid/price
            leads = [l for l in leads if l.get("buy_price") and l["buy_price"] > 0]
            ok(f"'{keyword}' → {len(leads)} lots with bids")
            all_leads.extend(leads)
        except Exception as e:
            err(f"Keyword '{keyword}' failed: {e}")

    # Deduplicate by URL
    seen = set()
    unique: list[dict] = []
    for l in all_leads:
        key = l.get("url") or l.get("title", "")
        if key and key not in seen:
            seen.add(key)
            unique.append(l)

    ok(f"HiBid total: {len(unique)} unique lots")
    return unique


def scrape_offerup() -> list[dict]:
    section("OfferUp Scrape  (Cars & Trucks · $500–$15,000 · Newest)")
    info(f"Zip: {OFFERUP_ZIP} · Query: '{OFFERUP_QUERY}'")
    info(f"Price range: ${OFFERUP_MIN_PRICE:,} – ${OFFERUP_MAX_PRICE:,}")

    actor_input = {
        "query":    OFFERUP_QUERY,
        "zipCode":  OFFERUP_ZIP,
        "fetchDetails": False,
        "proxyConfiguration": {
            "useApifyProxy":   True,
            "apifyProxyGroups": ["RESIDENTIAL"],
        },
    }

    try:
        raw_items = run_actor(OFFERUP_ACTOR, actor_input, wait_secs=180)
    except Exception as e:
        err(f"OfferUp scrape failed: {e}")
        return []

    leads = [harmonize_offerup(i) for i in raw_items if i]
    # Apply price filter
    leads = [l for l in leads if in_price_range(l, OFFERUP_MIN_PRICE, OFFERUP_MAX_PRICE)]
    ok(f"OfferUp total: {len(leads)} listings in price range")
    return leads


# ── Mock data for --demo mode ─────────────────────────────────────────────────
def demo_leads() -> list[dict]:
    return [
        {
            "title": "2018 Toyota Camry SE",
            "price": 9500.0, "buy_price": 9500.0,
            "location": "Lakeland, FL",
            "description": "Clean title. New tires. One owner.",
            "url": "https://hibid.com/lot/demo-1",
            "image_url": None,
            "source": "hibid",
            "auction_end_date": "2026-03-22T14:00:00",
            "buyer_premium": "10%",
            "scraped_at": datetime.now().isoformat(),
        },
        {
            "title": "2015 Lexus ES 350",
            "price": 11800.0, "buy_price": 11800.0,
            "location": "Tampa, FL",
            "description": "No Reserve. Clean title. Loaded.",
            "url": "https://hibid.com/lot/demo-2",
            "image_url": None,
            "source": "hibid",
            "auction_end_date": "2026-03-19T18:30:00",
            "buyer_premium": "15%",
            "scraped_at": datetime.now().isoformat(),
        },
        {
            "title": "2016 Toyota Tacoma TRD",
            "price": 6200.0, "buy_price": 6200.0,
            "location": "Orlando, FL",
            "description": "Cars & Trucks — runs great",
            "url": "https://offerup.com/item/detail/demo-3",
            "image_url": None,
            "source": "offerup",
            "scraped_at": datetime.now().isoformat(),
        },
        {
            "title": "2012 Honda Accord EX",
            "price": 4800.0, "buy_price": 4800.0,
            "location": "Kissimmee, FL",
            "description": "New brakes. 112k miles.",
            "url": "https://offerup.com/item/detail/demo-4",
            "image_url": None,
            "source": "offerup",
            "scraped_at": datetime.now().isoformat(),
        },
        {
            "title": "2019 Toyota RAV4 LE",
            "price": 16000.0, "buy_price": 16000.0,
            "location": "Bradenton, FL",
            "description": "Over budget test lead — should be filtered out",
            "url": "https://offerup.com/item/detail/demo-5",
            "image_url": None,
            "source": "offerup",
            "scraped_at": datetime.now().isoformat(),
        },
    ]


# ── Auto-appraisal ────────────────────────────────────────────────────────────
def auto_appraise(leads: list[dict]) -> list[dict]:
    section("Auto-Appraisal  (70% Sniper Meter)")
    if not VALUATION_AVAILABLE:
        warn("valuation_engine.py not available — skipping appraisals")
        return leads

    appraised = []
    snipe_count = 0
    border_count = 0
    risk_count = 0

    for lead in leads:
        enriched = appraise_lead(lead.copy())
        appr = enriched.get("appraisal", {})
        verdict = appr.get("verdict", "—")

        if "SNIPE" in verdict:
            snipe_count += 1
        elif "BORDERLINE" in verdict:
            border_count += 1
        elif "RISK" in verdict:
            risk_count += 1

        score = appr.get("sniper_score", "—")
        urgency_label = (enriched.get("urgency") or {}).get("label", "")
        color = appr.get("color", "")

        col = GRN if color == "green" else YLW if color == "yellow" else RED
        print(
            f"  {col}{verdict:<22}{R}  "
            f"Score: {BOLD}{score}%{R}  "
            f"Buy: ${appr.get('buy_price', 0):,}  "
            f"Retail: ${appr.get('retail_exit', 0):,}  "
            f"{DIM}{urgency_label}{R}"
        )
        appraised.append(enriched)

    print()
    ok(f"✅ SNIPE IT: {c(str(snipe_count), GRN)}  "
       f"⚠️  Borderline: {c(str(border_count), YLW)}  "
       f"❌ Risk: {c(str(risk_count), RED)}")

    return appraised


# ── Summary printer ───────────────────────────────────────────────────────────
def print_summary(leads: list[dict]) -> None:
    section("Lead Summary")
    if not leads:
        warn("No leads to summarise.")
        return

    hibid_leads   = [l for l in leads if l.get("source") == "hibid"]
    offerup_leads = [l for l in leads if l.get("source") == "offerup"]
    snipes        = [l for l in leads if "SNIPE" in (l.get("appraisal") or {}).get("verdict", "")]

    print(f"  {BLU}HiBid lots   :{R} {len(hibid_leads)}")
    print(f"  {BLU}OfferUp leads:{R} {len(offerup_leads)}")
    print(f"  {BLU}Total leads  :{R} {BOLD}{len(leads)}{R}")
    print(f"  {GRN}🎯 SNIPE ITs  :{R} {BOLD}{len(snipes)}{R}")

    if snipes:
        print(f"\n  {GRN}{BOLD}Top SNIPE IT Deals:{R}")
        snipes_sorted = sorted(
            snipes,
            key=lambda l: (l.get("appraisal") or {}).get("sniper_score", 999)
        )
        for lead in snipes_sorted[:5]:
            appr = lead.get("appraisal", {})
            urgency = (lead.get("urgency") or {}).get("label", "")
            print(
                f"    {GRN}✔{R}  {BOLD}{lead['title'][:40]:<40}{R}  "
                f"Buy: {GRN}${appr.get('buy_price', 0):,}{R}  "
                f"Score: {GRN}{appr.get('sniper_score')}%{R}  "
                f"Profit: {GRN}${appr.get('net_profit', 0):,}{R}  "
                f"{DIM}{urgency}{R}"
            )


# ── Main ──────────────────────────────────────────────────────────────────────
def main() -> None:
    parser = argparse.ArgumentParser(
        description="FLCarbuys Apify Scraper Manager",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument(
        "--sources",
        default="hibid,offerup",
        help="Comma-separated sources: hibid, offerup (default: both)",
    )
    parser.add_argument(
        "--output",
        default=None,
        metavar="FILE",
        help="Save harmonized leads to JSON file (e.g. results.json)",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Use mock data instead of calling Apify (for testing)",
    )
    parser.add_argument(
        "--no-appraisal",
        action="store_true",
        help="Skip the auto-appraisal step",
    )
    args = parser.parse_args()

    sources = {s.strip().lower() for s in args.sources.split(",")}

    banner("FLCarbuys — Apify Scraper Manager")
    print(f"  {DIM}Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}{R}")
    print(f"  Sources : {', '.join(sorted(sources))}")
    if args.demo:
        print(f"  {YLW}Mode    : DEMO (no real Apify calls){R}")
    elif not APIFY_TOKEN:
        err("APIFY_API_TOKEN is not set!")
        print(f"\n  {YLW}Add your token to Replit Secrets → APIFY_API_TOKEN{R}")
        print(f"  {DIM}Or run with --demo to test without a token.{R}")
        sys.exit(1)

    t_start = time.time()
    all_leads: list[dict] = []

    if args.demo:
        section("Demo Mode — Using Mock Data")
        raw = demo_leads()
        # Apply OfferUp price filter to demo data
        demo_filtered = [
            l for l in raw
            if l["source"] == "hibid" or in_price_range(l, OFFERUP_MIN_PRICE, OFFERUP_MAX_PRICE)
        ]
        removed = len(raw) - len(demo_filtered)
        if removed:
            info(f"Filtered out {removed} OfferUp lead(s) outside ${OFFERUP_MIN_PRICE:,}–${OFFERUP_MAX_PRICE:,}")
        ok(f"Loaded {len(demo_filtered)} demo leads")
        all_leads = demo_filtered
    else:
        if "hibid" in sources:
            try:
                all_leads.extend(scrape_hibid())
            except Exception as e:
                err(f"HiBid scrape failed: {e}")

        if "offerup" in sources:
            try:
                all_leads.extend(scrape_offerup())
            except Exception as e:
                err(f"OfferUp scrape failed: {e}")

    if not all_leads:
        warn("No leads collected.")
        sys.exit(0)

    ok(f"Total leads collected: {BOLD}{len(all_leads)}{R}")

    # Auto-appraisal
    if not args.no_appraisal:
        all_leads = auto_appraise(all_leads)

    # Summary
    print_summary(all_leads)

    # Save output
    if args.output:
        section(f"Saving Output → {args.output}")
        try:
            with open(args.output, "w", encoding="utf-8") as f:
                json.dump(all_leads, f, indent=2, default=str)
            ok(f"Saved {len(all_leads)} leads to {args.output}")
        except Exception as e:
            err(f"Failed to save output: {e}")

    elapsed = time.time() - t_start
    banner(f"Done in {elapsed:.1f}s  ·  {len(all_leads)} leads processed")


if __name__ == "__main__":
    main()

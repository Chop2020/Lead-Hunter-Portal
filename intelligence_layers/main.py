import os
import re
import json
import psycopg2
from intelligence_layers.vision_appraiser import analyze_vehicle_photos
from intelligence_layers.finance_engine import get_fee_breakdown
from intelligence_layers.valuation_engine import adjusted_mmr, full_valuation
from intelligence_layers.arbitrage_logic import calculate_retail_spread, print_arbitrage_result
from intelligence_layers.dashboard_service import print_verification_section, enrich_result_with_links

ANALOG_ERA_MIN = 1995
ANALOG_ERA_MAX = 2012
MECHANICAL_MYSTERY_BUFFER = 1000

DATABASE_URL = os.environ.get("DATABASE_URL")

CREATE_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS intelligence_results (
    id SERIAL PRIMARY KEY,
    lead_id INTEGER,
    lead_type TEXT DEFAULT 'regular',
    title TEXT,
    source TEXT,
    asking_price REAL,
    base_value REAL,
    predicted_autograde REAL,
    critical_flag BOOLEAN DEFAULT FALSE,
    adjustment_label TEXT,
    adjusted_mmr REAL,
    max_bid REAL,
    buyer_premium REAL,
    landed_cost REAL,
    profit_gap REAL,
    repair_buffer REAL DEFAULT 0,
    retail_price REAL,
    retail_spread REAL,
    quick_flip BOOLEAN DEFAULT FALSE,
    buy_score INTEGER,
    vision_details JSONB,
    vin TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);
"""

GREEN = "\033[92m"
RED = "\033[91m"
YELLOW = "\033[93m"
CYAN = "\033[96m"
BOLD = "\033[1m"
RESET = "\033[0m"
BAR_CHAR = "█"


def _extract_year(title):
    match = re.search(r'\b(19|20)\d{2}\b', title or "")
    return int(match.group()) if match else None


def _is_analog_era(year):
    return year is not None and ANALOG_ERA_MIN <= year <= ANALOG_ERA_MAX


def _profit_bar(profit_gap, width=30):
    if profit_gap >= 3000:
        color = GREEN
        label = "STRONG BUY"
    elif profit_gap > 0:
        color = YELLOW
        label = "MARGINAL"
    else:
        color = RED
        label = "NO DEAL"

    max_range = 6000
    ratio = max(0, min(1, abs(profit_gap) / max_range))
    filled = int(ratio * width)
    bar = BAR_CHAR * filled + "░" * (width - filled)
    sign = "+" if profit_gap >= 0 else "-"
    return f"{color}{bar} {sign}${abs(profit_gap):,.0f} [{label}]{RESET}"


def _init_db():
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    cur.execute(CREATE_TABLE_SQL)
    conn.commit()
    cur.close()
    conn.close()


def _store_result(result):
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    cur.execute(
        """INSERT INTO intelligence_results
           (lead_id, lead_type, title, source, asking_price, base_value,
            predicted_autograde, critical_flag, adjustment_label, adjusted_mmr,
            max_bid, buyer_premium, landed_cost, profit_gap, repair_buffer,
            retail_price, retail_spread, quick_flip, buy_score, vision_details, vin)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
           RETURNING id""",
        (
            result.get("lead_id"),
            result.get("lead_type", "regular"),
            result.get("title"),
            result.get("source"),
            result.get("asking_price"),
            result.get("base_value"),
            result.get("predicted_autograde"),
            result.get("critical_flag", False),
            result.get("adjustment_label"),
            result.get("adjusted_mmr"),
            result.get("max_bid"),
            result.get("buyer_premium"),
            result.get("landed_cost"),
            result.get("profit_gap"),
            result.get("repair_buffer", 0),
            result.get("retail_price"),
            result.get("retail_spread"),
            result.get("quick_flip", False),
            result.get("buy_score"),
            json.dumps(result.get("vision_details")) if result.get("vision_details") else None,
            result.get("vin"),
        ),
    )
    row_id = cur.fetchone()[0]
    conn.commit()
    cur.close()
    conn.close()
    return row_id


def process_lead(lead, photo_urls=None, target_profit=2000):
    title = lead.get("title", "Unknown Vehicle")
    source = lead.get("source", "hibid")
    asking_price = lead.get("price", 0)
    base_value = lead.get("wholesale_value") or lead.get("base_value") or asking_price
    lead_id = lead.get("id")
    lead_type = lead.get("lead_type", "regular")
    vin = lead.get("vin")
    mileage = lead.get("mileage")
    zip_code = lead.get("zip_code") or lead.get("location")

    print(f"\n{CYAN}{BOLD}{'='*60}{RESET}")
    print(f"{CYAN}{BOLD}  INTELLIGENCE PIPELINE: {title}{RESET}")
    print(f"{CYAN}{'='*60}{RESET}")

    predicted_autograde = None
    critical_flag = False
    vision_details = None

    if photo_urls:
        print(f"\n  {BOLD}[1] Vision AI{RESET} — Analyzing {len(photo_urls)} photo(s)...")
        try:
            vision = analyze_vehicle_photos(photo_urls)
            predicted_autograde = vision.get("predicted_autograde")
            critical_flag = vision.get("critical_flag", False)
            vision_details = vision.get("findings")
            grade_color = GREEN if predicted_autograde >= 4 else (YELLOW if predicted_autograde >= 2.5 else RED)
            print(f"      AutoGrade: {grade_color}{predicted_autograde}/5.0{RESET}")
            if critical_flag:
                print(f"      {RED}{BOLD}⚠ CRITICAL: Warning light detected — Buy Score forced to 0{RESET}")
            if vision.get("detected_warning_lights"):
                print(f"      Lights: {', '.join(vision['detected_warning_lights'])}")
        except Exception as e:
            print(f"      {YELLOW}Vision skipped: {e}{RESET}")
    else:
        print(f"\n  {BOLD}[1] Vision AI{RESET} — No photos provided, skipping")

    print(f"\n  {BOLD}[2] Finance Engine{RESET} — Calculating landed cost...")
    fees = get_fee_breakdown(asking_price, source)
    landed_cost = fees["total_out_of_pocket"]
    print(f"      Hammer Price:  ${asking_price:>10,.0f}")
    print(f"      Buyer Premium: ${fees['buyer_premium']:>10,.0f}  ({fees['buyer_premium_rate']})")
    print(f"      Transport:     ${fees['transport_buffer']:>10,}")
    print(f"      PSI:           ${fees['psi_fee']:>10,}")
    print(f"      {BOLD}Landed Cost:   ${landed_cost:>10,.0f}{RESET}")

    print(f"\n  {BOLD}[3] Valuation Engine{RESET} — Computing Adjusted MMR...")
    val = full_valuation(base_value, source, predicted_autograde, critical_flag, target_profit, title=title)
    mmr = val["mmr"]
    bid = val["bid_calculator"]
    print(f"      Base Value:    ${mmr['base_value']:>10,.0f}")
    print(f"      Adjustment:    {mmr['adjustment_label']}")
    if mmr.get("pre_market_value") and mmr["pre_market_value"] != mmr["adjusted_value"]:
        print(f"      Pre-Market:    ${mmr['pre_market_value']:>10,.0f}")
    market = mmr.get("market_condition", {})
    if market.get("applied_labels"):
        print(f"      Market:        {', '.join(market['applied_labels'])} ({market['combined_multiplier']}x)")
    print(f"      {BOLD}Adjusted MMR:  ${mmr['adjusted_value']:>10,.0f}{RESET}")
    print(f"      Max Bid:       ${bid['max_bid']:>10,.0f}")
    print(f"      Buy Score:     {mmr['buy_score']}/100")

    raw_profit = mmr["adjusted_value"] - landed_cost

    vehicle_year = _extract_year(title)
    repair_buffer = 0
    if _is_analog_era(vehicle_year):
        repair_buffer = MECHANICAL_MYSTERY_BUFFER

    profit_gap = raw_profit - repair_buffer

    step = 4
    if repair_buffer > 0:
        print(f"\n  {BOLD}[{step}] Repair Buffer{RESET}")
        print(f"      {YELLOW}Analog Era ({vehicle_year}) — ${repair_buffer:,} Mechanical Mystery buffer applied{RESET}")
        print(f"      Raw Profit:    ${raw_profit:>10,.0f}")
        print(f"      Buffer:        ${repair_buffer:>10,}")
        print(f"      {BOLD}Net Profit:    ${profit_gap:>10,.0f}{RESET}")
        step += 1

    arb = {"retail_price": None, "retail_spread": None, "quick_flip": False}
    if vin:
        print(f"\n  {BOLD}[{step}] Retail Arbitrage{RESET} — Checking instant retail offers...")
        arb = calculate_retail_spread(
            landed_cost=landed_cost, vin=vin, mileage=mileage,
            zip_code=zip_code, title=title,
        )
        print_arbitrage_result(arb)
        step += 1
    else:
        print(f"\n  {BOLD}[{step}] Retail Arbitrage{RESET} — {YELLOW}No VIN, skipping retail check{RESET}")
        step += 1

    print(f"\n  {BOLD}[{step}] Profit Bar{RESET}")
    print(f"      {_profit_bar(profit_gap)}")
    step += 1

    if vin:
        print(f"\n  {BOLD}[{step}] Manual Verification{RESET}")
        print_verification_section(
            vin=vin,
            buy_score=mmr["buy_score"],
            retail_spread=arb.get("retail_spread"),
            quick_flip=arb.get("quick_flip", False),
            title=title,
        )

    result = {
        "lead_id": lead_id,
        "lead_type": lead_type,
        "title": title,
        "vin": vin,
        "source": source,
        "asking_price": asking_price,
        "base_value": base_value,
        "predicted_autograde": predicted_autograde,
        "critical_flag": critical_flag,
        "adjustment_label": mmr["adjustment_label"],
        "adjusted_mmr": mmr["adjusted_value"],
        "max_bid": bid["max_bid"],
        "buyer_premium": bid["buyer_premium"],
        "landed_cost": landed_cost,
        "profit_gap": profit_gap,
        "repair_buffer": repair_buffer,
        "retail_price": arb.get("retail_price"),
        "retail_spread": arb.get("retail_spread"),
        "quick_flip": arb.get("quick_flip", False),
        "buy_score": mmr["buy_score"],
        "vision_details": vision_details,
    }

    result = enrich_result_with_links(result)

    try:
        _init_db()
        row_id = _store_result(result)
        print(f"\n  {GREEN}Stored as intelligence_results #{row_id}{RESET}")
    except Exception as e:
        print(f"\n  {RED}DB store failed: {e}{RESET}")

    print(f"{CYAN}{'='*60}{RESET}\n")
    return result


def process_leads_batch(leads, target_profit=2000):
    results = []
    for lead in leads:
        photo_urls = lead.get("photo_urls") or lead.get("photos")
        r = process_lead(lead, photo_urls=photo_urls, target_profit=target_profit)
        results.append(r)

    buys = [r for r in results if r["buy_score"] > 0 and r["profit_gap"] >= 3000]
    marginal = [r for r in results if r["buy_score"] > 0 and 0 < r["profit_gap"] < 3000]
    passes = [r for r in results if r["buy_score"] == 0 or r["profit_gap"] <= 0]

    flips = [r for r in results if r.get("quick_flip")]

    print(f"\n{BOLD}{'='*60}{RESET}")
    print(f"{BOLD}  BATCH SUMMARY: {len(leads)} leads processed{RESET}")
    print(f"    {GREEN}Strong Buys:  {len(buys)}{RESET}")
    print(f"    {YELLOW}Marginal:     {len(marginal)}{RESET}")
    print(f"    {RED}Pass:         {len(passes)}{RESET}")
    if flips:
        print(f"    {GREEN}{BOLD}⚡ Quick Flips: {len(flips)}{RESET}")
        for f in flips:
            print(f"      → {f['title']} (spread ${f['retail_spread']:,})")
    print(f"{BOLD}{'='*60}{RESET}\n")

    return results


if __name__ == "__main__":
    test_leads = [
        {
            "id": 1,
            "title": "2019 Honda Accord EX-L — Clean Title",
            "source": "hibid",
            "price": 12000,
            "wholesale_value": 16500,
            "lead_type": "regular",
        },
        {
            "id": 2,
            "title": "2017 Ford F-150 XLT — Runs Great",
            "source": "cars_and_bids",
            "price": 18000,
            "wholesale_value": 22000,
            "lead_type": "regular",
        },
        {
            "id": 3,
            "title": "2015 BMW 328i — Needs Work",
            "source": "wholesale",
            "price": 6000,
            "wholesale_value": 8500,
            "lead_type": "regular",
        },
    ]

    print(f"\n{BOLD}Running Intelligence Pipeline (no photos — vision skipped){RESET}\n")
    process_leads_batch(test_leads)

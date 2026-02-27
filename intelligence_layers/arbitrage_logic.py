from scrapers.retail_checker import get_retail_value

QUICK_FLIP_THRESHOLD = 2500

BOLD = "\033[1m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
CYAN = "\033[96m"
RESET = "\033[0m"


def calculate_retail_spread(landed_cost, vin=None, mileage=None, zip_code=None, title=None, quiet=False):
    retail_result = get_retail_value(
        vin=vin,
        mileage=mileage,
        zip_code=zip_code,
        title=title,
        quiet=quiet,
    )

    retail_price = retail_result.get("retail_price")
    if retail_price is None:
        return {
            "retail_source": retail_result.get("source", "none"),
            "retail_price": None,
            "landed_cost": landed_cost,
            "retail_spread": None,
            "quick_flip": False,
            "error": "No retail value available",
        }

    spread = retail_price - landed_cost
    quick_flip = spread > QUICK_FLIP_THRESHOLD

    return {
        "retail_source": retail_result.get("source"),
        "match_type": retail_result.get("match_type"),
        "retail_price": retail_price,
        "retail_low": retail_result.get("retail_low"),
        "retail_high": retail_result.get("retail_high"),
        "landed_cost": landed_cost,
        "retail_spread": spread,
        "quick_flip": quick_flip,
        "comps_count": retail_result.get("comps_count"),
    }


def print_arbitrage_result(arb):
    spread = arb.get("retail_spread")
    if spread is None:
        print(f"      {RED}No retail data — spread unavailable{RESET}")
        return

    retail = arb["retail_price"]
    landed = arb["landed_cost"]
    source = arb.get("retail_source", "unknown")
    match_type = arb.get("match_type", "")

    print(f"      Retail ({source}): ${retail:>10,}")
    print(f"      Landed Cost:      ${landed:>10,.0f}")

    if spread > 0:
        spread_color = GREEN if arb["quick_flip"] else YELLOW
    else:
        spread_color = RED

    print(f"      {BOLD}Spread:         {spread_color}${int(spread):>10,}{RESET}")

    if arb["quick_flip"]:
        print(f"      {GREEN}{BOLD}⚡ INSTANT RETAIL FLIP — sell to {source.title()} for immediate ${int(spread):,} profit{RESET}")
    elif spread > 0:
        print(f"      {YELLOW}Positive spread but below ${QUICK_FLIP_THRESHOLD:,} Quick Flip threshold{RESET}")
    else:
        print(f"      {RED}Negative spread — retail offer below landed cost{RESET}")

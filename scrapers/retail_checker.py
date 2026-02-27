import os
import re
import time
import requests

APIFY_API_TOKEN = os.environ.get("APIFY_API_TOKEN")
APIFY_BASE = "https://api.apify.com/v2"

CARVANA_SEARCH_ACTOR = "ecomscrape/carvana-vehicle-search-scraper"
CARMAX_SEARCH_ACTOR = "epctex/carmax-scraper"

BOLD = "\033[1m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
CYAN = "\033[96m"
RESET = "\033[0m"


def _run_apify_actor(actor_id, run_input, timeout_secs=120):
    if not APIFY_API_TOKEN:
        raise RuntimeError("APIFY_API_TOKEN not configured")

    actor_slug = actor_id.replace("/", "~")
    start_url = f"{APIFY_BASE}/acts/{actor_slug}/runs?token={APIFY_API_TOKEN}"
    resp = requests.post(start_url, json=run_input, timeout=30)
    resp.raise_for_status()
    run_data = resp.json()["data"]
    run_id = run_data["id"]

    status_url = f"{APIFY_BASE}/actor-runs/{run_id}?token={APIFY_API_TOKEN}"
    deadline = time.time() + timeout_secs
    while time.time() < deadline:
        time.sleep(5)
        check = requests.get(status_url, timeout=15).json()["data"]
        status = check.get("status")
        if status in ("SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"):
            break

    if status != "SUCCEEDED":
        raise RuntimeError(f"Apify actor {actor_id} finished with status: {status}")

    dataset_id = run_data["defaultDatasetId"]
    items_url = f"{APIFY_BASE}/datasets/{dataset_id}/items?token={APIFY_API_TOKEN}&format=json"
    items_resp = requests.get(items_url, timeout=30)
    items_resp.raise_for_status()
    return items_resp.json()


def _extract_year_make_model(title):
    match = re.match(r"(\d{4})\s+(\w+)\s+(.+)", title or "")
    if match:
        return match.group(1), match.group(2), match.group(3).split()[0]
    return None, None, None


def _build_search_query(vin, year, make, model):
    if make and model and year:
        return f"{year} {make} {model}"
    return None


def check_carvana_retail(vin, mileage, zip_code, title=None):
    year, make, model = _extract_year_make_model(title)
    search_query = _build_search_query(vin, year, make, model)

    if not search_query:
        raise ValueError("Cannot determine vehicle make/model from title")

    run_input = {
        "searchQuery": search_query,
        "maxResults": 10,
        "sort": "bestMatch",
    }

    items = _run_apify_actor(CARVANA_SEARCH_ACTOR, run_input, timeout_secs=90)

    if not items:
        raise RuntimeError("Carvana returned no results")

    exact_match = None
    for item in items:
        item_vin = item.get("vin", "")
        if item_vin and item_vin.upper() == vin.upper():
            exact_match = item
            break

    if exact_match:
        price = exact_match.get("price") or exact_match.get("listPrice")
        return {
            "source": "carvana",
            "match_type": "exact_vin",
            "vin": vin,
            "retail_price": price,
            "title": exact_match.get("title") or exact_match.get("name"),
            "mileage": exact_match.get("mileage"),
            "url": exact_match.get("url"),
        }

    prices = []
    for item in items:
        p = item.get("price") or item.get("listPrice")
        if p and isinstance(p, (int, float)) and p > 0:
            prices.append(p)

    if not prices:
        raise RuntimeError("No valid prices found in Carvana results")

    avg_retail = int(sum(prices) / len(prices))
    low_retail = int(min(prices))
    high_retail = int(max(prices))

    return {
        "source": "carvana",
        "match_type": "comparable_avg",
        "vin": vin,
        "retail_price": avg_retail,
        "retail_low": low_retail,
        "retail_high": high_retail,
        "comps_count": len(prices),
        "search_query": search_query,
    }


def check_carmax_retail(vin, mileage, zip_code, title=None):
    year, make, model = _extract_year_make_model(title)
    search_query = _build_search_query(vin, year, make, model)

    if not search_query:
        raise ValueError("Cannot determine vehicle make/model from title")

    run_input = {
        "search": search_query,
        "maxItems": 10,
        "zipCode": str(zip_code) if zip_code else "33801",
    }

    items = _run_apify_actor(CARMAX_SEARCH_ACTOR, run_input, timeout_secs=90)

    if not items:
        raise RuntimeError("CarMax returned no results")

    prices = []
    for item in items:
        p = item.get("price") or item.get("basePrice")
        if p and isinstance(p, (int, float)) and p > 0:
            prices.append(p)

    if not prices:
        raise RuntimeError("No valid prices found in CarMax results")

    avg_retail = int(sum(prices) / len(prices))
    return {
        "source": "carmax",
        "match_type": "comparable_avg",
        "vin": vin,
        "retail_price": avg_retail,
        "retail_low": int(min(prices)),
        "retail_high": int(max(prices)),
        "comps_count": len(prices),
        "search_query": search_query,
    }


def _fallback_market_estimate(vin, year, make, model, mileage):
    nhtsa_url = f"https://vpic.nhtsa.dot.gov/api/vehicles/decodevin/{vin}?format=json"
    try:
        resp = requests.get(nhtsa_url, timeout=15)
        resp.raise_for_status()
        results = resp.json().get("Results", [])
        decoded = {}
        for r in results:
            if r.get("Value") and r["Value"].strip():
                decoded[r["VariableId"]] = r["Value"].strip()

        if not year:
            year = decoded.get(29)
        if not make:
            make = decoded.get(26)
        if not model:
            model = decoded.get(28)
    except Exception:
        pass

    if not all([year, make, model]):
        return None

    try:
        year_int = int(year)
    except (TypeError, ValueError):
        return None

    age = 2026 - year_int
    base_msrp_lookup = {
        "sedan": 32000, "suv": 42000, "truck": 45000, "coupe": 36000,
        "van": 38000, "wagon": 34000, "convertible": 40000, "hatchback": 30000,
    }
    base = 35000

    luxury_makes = {"bmw", "mercedes", "audi", "lexus", "porsche", "cadillac",
                    "lincoln", "infiniti", "acura", "genesis", "maserati", "jaguar",
                    "land rover", "range rover", "volvo"}
    if make and make.lower() in luxury_makes:
        base = 52000

    truck_keywords = {"f-150", "silverado", "sierra", "ram", "tundra", "tacoma",
                      "ranger", "colorado", "frontier", "gladiator", "wrangler"}
    if model and any(kw in model.lower() for kw in truck_keywords):
        base = 45000

    depreciation = 0.15 * min(age, 1) + 0.10 * max(0, min(age - 1, 4)) + 0.05 * max(0, age - 5)
    depreciation = min(depreciation, 0.80)

    mileage_penalty = 0
    if mileage:
        expected_miles = age * 12000
        excess = max(0, mileage - expected_miles)
        mileage_penalty = excess * 0.10 / 1000

    estimated_retail = int(base * (1 - depreciation) * (1 - mileage_penalty))
    estimated_retail = max(estimated_retail, 2000)

    return {
        "source": "market_estimate",
        "match_type": "algorithmic_fallback",
        "vin": vin,
        "retail_price": estimated_retail,
        "retail_low": int(estimated_retail * 0.85),
        "retail_high": int(estimated_retail * 1.15),
        "method": "depreciation_curve",
        "year": year,
        "make": make,
        "model": model,
        "age": age,
        "depreciation_pct": round(depreciation * 100, 1),
    }


def get_retail_value(vin, mileage=None, zip_code=None, title=None, quiet=False):
    year, make, model = _extract_year_make_model(title)

    def _log(msg):
        if not quiet:
            print(msg)

    _log(f"\n  {BOLD}[Retail Checker]{RESET} — Looking up ICO / retail value")
    _log(f"      VIN:      {vin}")
    _log(f"      Vehicle:  {title or 'Unknown'}")
    _log(f"      Mileage:  {mileage or 'N/A'}")
    _log(f"      Zip:      {zip_code or 'N/A'}")

    try:
        _log(f"      {CYAN}Trying Carvana...{RESET}")
        result = check_carvana_retail(vin, mileage, zip_code, title)
        _log(f"      {GREEN}Carvana: ${result['retail_price']:,} ({result['match_type']}, {result.get('comps_count', 1)} comps){RESET}")
        return result
    except Exception as e:
        _log(f"      {YELLOW}Carvana failed: {e}{RESET}")

    try:
        _log(f"      {CYAN}Trying CarMax...{RESET}")
        result = check_carmax_retail(vin, mileage, zip_code, title)
        _log(f"      {GREEN}CarMax: ${result['retail_price']:,} ({result['match_type']}, {result.get('comps_count', 1)} comps){RESET}")
        return result
    except Exception as e:
        _log(f"      {YELLOW}CarMax failed: {e}{RESET}")

    _log(f"      {YELLOW}Falling back to Market Average estimate...{RESET}")
    fallback = _fallback_market_estimate(vin, year, make, model, mileage)
    if fallback:
        _log(f"      {GREEN}Market Est: ${fallback['retail_price']:,} (${fallback['retail_low']:,} - ${fallback['retail_high']:,}){RESET}")
        _log(f"      Method: {fallback['depreciation_pct']}% depreciation over {fallback['age']} years")
        return fallback

    _log(f"      {RED}All sources failed — no estimate available{RESET}")
    return {
        "source": "none",
        "match_type": "failed",
        "vin": vin,
        "retail_price": None,
        "error": "All retail check sources failed",
    }


def check_retail_batch(leads):
    results = []
    for lead in leads:
        vin = lead.get("vin")
        if not vin:
            print(f"\n  {YELLOW}Skipping lead #{lead.get('id', '?')} — no VIN{RESET}")
            continue

        r = get_retail_value(
            vin=vin,
            mileage=lead.get("mileage"),
            zip_code=lead.get("zip_code") or lead.get("location"),
            title=lead.get("title"),
        )
        r["lead_id"] = lead.get("id")
        results.append(r)

    print(f"\n  {BOLD}Retail Check Summary: {len(results)} leads checked{RESET}")
    successes = [r for r in results if r.get("retail_price")]
    print(f"    {GREEN}Successful: {len(successes)}{RESET}")
    print(f"    {RED}Failed: {len(results) - len(successes)}{RESET}")

    return results

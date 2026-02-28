import os
import json
import time
import requests
import statistics

APIFY_API_TOKEN = os.environ.get("APIFY_API_TOKEN")
APIFY_BASE = "https://api.apify.com/v2"

CARS_COM_ACTOR = "jgleesti/cars-com-scraper"

DEFAULT_ZIP = "33838"
DEFAULT_RADIUS = 100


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
        time.sleep(3)
        sr = requests.get(status_url, timeout=15)
        sr.raise_for_status()
        status = sr.json()["data"]["status"]
        if status in ("SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"):
            break

    dataset_id = sr.json()["data"]["defaultDatasetId"]
    items_url = f"{APIFY_BASE}/datasets/{dataset_id}/items?token={APIFY_API_TOKEN}&format=json"
    items_resp = requests.get(items_url, timeout=30)
    items_resp.raise_for_status()
    return items_resp.json()


def _build_cars_com_url(make, model, year, zip_code, radius):
    make_slug = make.strip().lower().replace(" ", "-")
    model_slug = model.strip().lower().replace(" ", "-")
    return (
        f"https://www.cars.com/shopping/results/"
        f"?stock_type=all"
        f"&makes[]={make_slug}"
        f"&models[]={make_slug}-{model_slug}"
        f"&year_min={year}&year_max={year}"
        f"&zip={zip_code}"
        f"&maximum_distance={radius}"
        f"&sort=best_match_desc"
    )


def _calculate_liquidity_score(avg_days_on_market):
    if avg_days_on_market is None:
        return 5
    if avg_days_on_market <= 7:
        return 10
    elif avg_days_on_market <= 15:
        return 9
    elif avg_days_on_market <= 20:
        return 8
    elif avg_days_on_market <= 25:
        return 7
    elif avg_days_on_market <= 30:
        return 6
    elif avg_days_on_market <= 35:
        return 5
    elif avg_days_on_market <= 40:
        return 4
    elif avg_days_on_market <= 45:
        return 3
    elif avg_days_on_market <= 50:
        return 2
    elif avg_days_on_market <= 60:
        return 1
    else:
        return 1


def _extract_price(item):
    for key in ("price", "Price", "listPrice", "list_price", "currentPrice"):
        val = item.get(key)
        if val is not None:
            if isinstance(val, (int, float)) and val > 0:
                return int(val)
            if isinstance(val, str):
                cleaned = val.replace("$", "").replace(",", "").strip()
                try:
                    p = int(float(cleaned))
                    if p > 0:
                        return p
                except (ValueError, TypeError):
                    pass
    return None


def _extract_days_on_market(item):
    for key in ("daysOnMarket", "days_on_market", "dom", "daysonmarket", "DaysOnMarket"):
        val = item.get(key)
        if val is not None:
            try:
                d = int(val)
                if d >= 0:
                    return d
            except (ValueError, TypeError):
                pass
    return None


def get_cars_dot_com_market(make, model, year, zip_code=DEFAULT_ZIP, radius=DEFAULT_RADIUS, quiet=False):
    result = {
        "make": make,
        "model": model,
        "year": year,
        "zip_code": zip_code,
        "radius": radius,
        "retail_ceiling": None,
        "avg_listing_price": None,
        "avg_days_on_market": None,
        "liquidity_score": None,
        "listings_found": 0,
        "listings_analyzed": 0,
        "error": None,
    }

    try:
        search_url = _build_cars_com_url(make, model, year, zip_code, radius)

        actor_input = {
            "startUrls": [{"url": search_url}],
            "maxItems": 20,
        }

        if not quiet:
            print(f"Searching Cars.com for {year} {make} {model} near {zip_code} ({radius}mi)...")

        items = _run_apify_actor(CARS_COM_ACTOR, actor_input, timeout_secs=120)
        result["listings_found"] = len(items)

        if not items:
            result["error"] = "No listings found on Cars.com"
            return result

        prices = []
        days_list = []

        for item in items[:10]:
            price = _extract_price(item)
            if price and 500 < price < 500000:
                prices.append(price)

            dom = _extract_days_on_market(item)
            if dom is not None:
                days_list.append(dom)

        result["listings_analyzed"] = len(prices)

        if prices:
            avg_price = int(statistics.mean(prices))
            result["avg_listing_price"] = avg_price
            result["retail_ceiling"] = avg_price
        else:
            result["error"] = "Could not extract prices from listings"
            return result

        if days_list:
            avg_dom = round(statistics.mean(days_list), 1)
            result["avg_days_on_market"] = avg_dom
            result["liquidity_score"] = _calculate_liquidity_score(avg_dom)
        else:
            result["liquidity_score"] = 5

        if not quiet:
            print(f"  Retail Ceiling: ${result['retail_ceiling']:,}")
            print(f"  Avg Days on Market: {result['avg_days_on_market'] or 'N/A'}")
            print(f"  Liquidity Score: {result['liquidity_score']}/10")
            print(f"  Listings Analyzed: {result['listings_analyzed']}/{result['listings_found']}")

    except Exception as e:
        result["error"] = str(e)

    return result


if __name__ == "__main__":
    import sys
    if len(sys.argv) >= 4:
        make = sys.argv[1]
        model = sys.argv[2]
        year = int(sys.argv[3])
        zip_code = sys.argv[4] if len(sys.argv) > 4 else DEFAULT_ZIP
        radius = int(sys.argv[5]) if len(sys.argv) > 5 else DEFAULT_RADIUS
        result = get_cars_dot_com_market(make, model, year, zip_code, radius)
        print(json.dumps(result, indent=2))
    else:
        print("Usage: python apify_connector.py <make> <model> <year> [zip_code] [radius]")

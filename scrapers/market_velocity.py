import os
import json
import sys
import time
import requests
import statistics

APIFY_API_TOKEN = os.environ.get("APIFY_API_TOKEN")
APIFY_BASE = "https://api.apify.com/v2"
CARS_COM_ACTOR = "jgleesti/cars-com-scraper"

FL_REGIONS = {
    "Orlando": {"zip": "32801", "radius": 50},
    "Tampa": {"zip": "33602", "radius": 50},
    "Miami": {"zip": "33101", "radius": 50},
    "Jacksonville": {"zip": "32202", "radius": 50},
}

TRANSPORT_COSTS = {
    "Orlando": {"Orlando": 0, "Tampa": 200, "Miami": 400, "Jacksonville": 300},
    "Tampa": {"Orlando": 200, "Tampa": 0, "Miami": 350, "Jacksonville": 400},
    "Miami": {"Orlando": 400, "Tampa": 350, "Miami": 0, "Jacksonville": 550},
    "Jacksonville": {"Orlando": 300, "Tampa": 400, "Miami": 550, "Jacksonville": 0},
}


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
    final_status = "UNKNOWN"
    while time.time() < deadline:
        time.sleep(3)
        sr = requests.get(status_url, timeout=15)
        sr.raise_for_status()
        final_status = sr.json()["data"]["status"]
        if final_status in ("SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"):
            break

    if final_status != "SUCCEEDED":
        raise RuntimeError(f"Apify actor run ended with status: {final_status}")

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


def _scrape_region(make, model, year, region_name, region_config):
    result = {
        "region": region_name,
        "zip": region_config["zip"],
        "totalListings": 0,
        "avgPrice": None,
        "avgDaysOnMarket": None,
        "heatScore": None,
        "isHot": False,
        "label": "",
        "error": None,
    }

    try:
        url = _build_cars_com_url(make, model, year, region_config["zip"], region_config["radius"])
        actor_input = {"startUrls": [{"url": url}], "maxItems": 20}
        items = _run_apify_actor(CARS_COM_ACTOR, actor_input, timeout_secs=120)
        result["totalListings"] = len(items)

        if not items:
            result["error"] = "No listings found"
            return result

        prices = []
        days_list = []

        for item in items[:15]:
            price = _extract_price(item)
            if price and 500 < price < 500000:
                prices.append(price)
            dom = _extract_days_on_market(item)
            if dom is not None:
                days_list.append(dom)

        if prices:
            result["avgPrice"] = int(statistics.mean(prices))

        if days_list:
            result["avgDaysOnMarket"] = round(statistics.mean(days_list), 1)

        total = result["totalListings"]
        avg_dom = result["avgDaysOnMarket"]

        if avg_dom and avg_dom > 0:
            result["heatScore"] = round(total / avg_dom, 2)
        elif total > 0:
            result["heatScore"] = round(total / 1.0, 2)
        else:
            result["heatScore"] = 0

        if total <= 8 and avg_dom is not None and avg_dom <= 20:
            result["isHot"] = True
            result["label"] = "\U0001f525 HOT MARKET"
        elif result["heatScore"] and result["heatScore"] >= 1.5:
            result["label"] = "Warm"
        elif total > 15:
            result["label"] = "Saturated"
        else:
            result["label"] = "Normal"

    except Exception as e:
        result["error"] = str(e)

    return result


def get_regional_heatmap(make, model, year):
    regions_data = []
    for name, config in FL_REGIONS.items():
        region_result = _scrape_region(make, model, int(year), name, config)
        regions_data.append(region_result)

    valid_regions = [r for r in regions_data if r["avgPrice"] is not None and r["error"] is None]
    best_exit = None

    if len(valid_regions) >= 2:
        sorted_by_price = sorted(valid_regions, key=lambda r: r["avgPrice"], reverse=True)
        highest = sorted_by_price[0]
        base_region = "Orlando"

        base = next((r for r in valid_regions if r["region"] == base_region), sorted_by_price[-1])

        if highest["region"] != base["region"]:
            transport = TRANSPORT_COSTS.get(base["region"], {}).get(highest["region"], 400)
            net_advantage = highest["avgPrice"] - base["avgPrice"] - transport

            if net_advantage >= 1600:
                best_exit = {
                    "recommendation": f"Ship to {highest['region']}",
                    "fromRegion": base["region"],
                    "toRegion": highest["region"],
                    "priceDifference": highest["avgPrice"] - base["avgPrice"],
                    "transportCost": transport,
                    "netAdvantage": net_advantage,
                    "reason": f"{highest['region']} avg price is ${highest['avgPrice'] - base['avgPrice']:,} higher than {base['region']}. After ${transport} transport, net gain is ${net_advantage:,}.",
                }

    if best_exit is None and valid_regions:
        local_best = max(valid_regions, key=lambda r: r["avgPrice"])
        best_exit = {
            "recommendation": f"Sell locally in {local_best['region']}",
            "fromRegion": local_best["region"],
            "toRegion": local_best["region"],
            "priceDifference": 0,
            "transportCost": 0,
            "netAdvantage": 0,
            "reason": f"No region offers a sufficient price advantage after transport costs. Best local market: {local_best['region']} at ${local_best['avgPrice']:,} avg.",
        }

    return {
        "make": make,
        "model": model,
        "year": year,
        "regions": regions_data,
        "bestExit": best_exit,
    }


if __name__ == "__main__":
    if len(sys.argv) >= 4:
        yr = sys.argv[1]
        mk = sys.argv[2]
        mdl = " ".join(sys.argv[3:])
        result = get_regional_heatmap(mk, mdl, yr)
        print(json.dumps(result, indent=2))
    else:
        print(json.dumps({"error": "Usage: python market_velocity.py <year> <make> <model>"}))

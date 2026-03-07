import os
import re
import json
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed

try:
    from serpapi import GoogleSearch
except ImportError:
    pass

SERPAPI_KEY = os.environ.get("SERPAPI_KEY", "")

FL_CITIES = ["Miami", "Orlando", "Tampa", "Jacksonville"]


def get_msrp_serp(query):
    if not SERPAPI_KEY:
        return {"msrp": None, "source": "error", "error": "SERPAPI_KEY not configured"}

    try:
        params = {
            "engine": "google",
            "q": f"{query} original MSRP",
            "api_key": SERPAPI_KEY,
            "num": 5,
        }

        search = GoogleSearch(params)
        results = search.get_dict()

        price = _extract_price(results.get("answer_box", {}))
        if price:
            return {"msrp": price, "source": "Google (Answer Box)"}

        price = _extract_price(results.get("knowledge_graph", {}))
        if price:
            return {"msrp": price, "source": "Google (Knowledge Graph)"}

        for result in results.get("organic_results", [])[:3]:
            snippet = result.get("snippet", "")
            title = result.get("title", "")
            combined = f"{title} {snippet}"
            price = _find_dollar_amount(combined)
            if price and 5000 <= price <= 500000:
                return {"msrp": price, "source": "Google (Search Result)"}

        return {"msrp": None, "source": "not_found"}

    except Exception as e:
        return {"msrp": None, "source": "error", "error": str(e)}


def get_regional_saturation(model_string):
    if not SERPAPI_KEY:
        return {"error": "SERPAPI_KEY not configured", "cities": []}

    def search_city(city):
        try:
            query = f'site:cars.com OR site:autotrader.com "{model_string}" in {city}, FL'
            params = {
                "engine": "google",
                "q": query,
                "api_key": SERPAPI_KEY,
                "num": 1,
            }
            search = GoogleSearch(params)
            results = search.get_dict()
            search_info = results.get("search_information", {})
            total = search_info.get("total_results", 0)
            if isinstance(total, str):
                total = int(total.replace(",", ""))
            return {"city": city, "count": total}
        except Exception as e:
            return {"city": city, "count": 0, "error": str(e)}

    cities_data = []
    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(search_city, city): city for city in FL_CITIES}
        for future in as_completed(futures):
            cities_data.append(future.result())

    city_order = {c: i for i, c in enumerate(FL_CITIES)}
    cities_data.sort(key=lambda x: city_order.get(x["city"], 99))

    counts = [c["count"] for c in cities_data]
    max_count = max(counts) if counts else 0
    min_count = min(counts) if counts else 0
    avg_count = sum(counts) / len(counts) if counts else 0

    warnings = []
    if max_count > 0 and min_count > 0:
        for c in cities_data:
            ratio = c["count"] / min_count if min_count > 0 else 0
            if ratio >= 5:
                warnings.append(
                    f"High {c['city']} Saturation - Expect Lower Retail Exit"
                )

    return {
        "cities": cities_data,
        "maxCount": max_count,
        "avgCount": round(avg_count),
        "warnings": warnings,
        "modelString": model_string,
    }


def _extract_price(data):
    if not data or not isinstance(data, dict):
        return None
    text = json.dumps(data)
    return _find_dollar_amount(text)


def _find_dollar_amount(text):
    patterns = [
        r'\$\s*([\d,]+(?:\.\d{2})?)',
        r'MSRP[:\s]*\$?\s*([\d,]+)',
        r'(?:starting|base|from)\s*(?:at\s*)?\$?\s*([\d,]+)',
    ]
    for pattern in patterns:
        matches = re.findall(pattern, text, re.IGNORECASE)
        for match in matches:
            cleaned = match.replace(",", "").replace(" ", "")
            try:
                value = float(cleaned)
                if 5000 <= value <= 500000:
                    return int(round(value))
            except ValueError:
                continue
    return None


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: python serp_market_scout.py <command> [args]"}))
        sys.exit(0)

    command = sys.argv[1]

    if command == "msrp" and len(sys.argv) >= 3:
        query = " ".join(sys.argv[2:])
        result = get_msrp_serp(query)
        print(json.dumps(result))
    elif command == "saturation" and len(sys.argv) >= 3:
        model_string = " ".join(sys.argv[2:])
        result = get_regional_saturation(model_string)
        print(json.dumps(result))
    else:
        print(json.dumps({"error": "Commands: msrp <query> | saturation <model_string>"}))

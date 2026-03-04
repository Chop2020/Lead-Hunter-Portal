import os
import re
import json
import sys

try:
    from serpapi import GoogleSearch
except ImportError:
    print(json.dumps({"msrp": None, "source": "error", "error": "serpapi not installed"}))
    sys.exit(0)

SERPAPI_KEY = os.environ.get("SERPAPI_KEY", "")


def fetch_msrp_from_google(year, make, model, trim=None):
    if not SERPAPI_KEY:
        return {"msrp": None, "source": "error", "error": "SERPAPI_KEY not configured"}

    trim_str = f" {trim}" if trim else ""
    query = f"{year} {make} {model}{trim_str} original MSRP"

    try:
        params = {
            "engine": "google",
            "q": query,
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
    if len(sys.argv) < 4:
        print(json.dumps({"msrp": None, "source": "error", "error": "Usage: year make model [trim]"}))
        sys.exit(0)

    year = sys.argv[1]
    make = sys.argv[2]
    model = sys.argv[3]
    trim = sys.argv[4] if len(sys.argv) > 4 else None

    result = fetch_msrp_from_google(year, make, model, trim)
    print(json.dumps(result))

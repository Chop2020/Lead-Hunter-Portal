import os
import json
import sys

try:
    from serpapi import GoogleSearch
except ImportError:
    print(json.dumps({"raw_snippets": [], "source": "error", "error": "serpapi not installed"}))
    sys.exit(0)

SERPAPI_KEY = os.environ.get("SERPAPI_KEY", "")


def fetch_raw_snippets(year, make, model):
    if not SERPAPI_KEY:
        return {"raw_snippets": [], "source": "error", "error": "SERPAPI_KEY not configured"}

    query = f"{year} {make} {model} common problems reliability issues"

    try:
        params = {
            "engine": "google",
            "q": query,
            "api_key": SERPAPI_KEY,
            "num": 10,
        }

        search = GoogleSearch(params)
        results = search.get_dict()

        raw_snippets = []

        ai_overview = results.get("ai_overview", {})
        if ai_overview:
            text_blocks = ai_overview.get("text_blocks", [])
            for block in text_blocks:
                if isinstance(block, dict):
                    text = block.get("snippet", "") or block.get("text", "")
                    if text and len(text) > 15:
                        raw_snippets.append(text)
                elif isinstance(block, str) and len(block) > 15:
                    raw_snippets.append(block)

        answer_box = results.get("answer_box", {})
        if answer_box:
            ab = answer_box.get("snippet", "") or answer_box.get("answer", "")
            if ab and len(ab) > 15:
                raw_snippets.append(ab)

        for result in results.get("organic_results", [])[:8]:
            snippet = result.get("snippet", "")
            title = result.get("title", "")
            if snippet and len(snippet) > 20:
                raw_snippets.append(f"{title}: {snippet}")

        return {"raw_snippets": raw_snippets, "source": "Google Search"}

    except Exception as e:
        return {"raw_snippets": [], "source": "error", "error": str(e)}


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(json.dumps({"raw_snippets": [], "source": "error", "error": "Usage: year make model"}))
        sys.exit(0)

    year = sys.argv[1]
    make = sys.argv[2]
    model = sys.argv[3]

    result = fetch_raw_snippets(year, make, model)
    print(json.dumps(result))

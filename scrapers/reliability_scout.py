import os
import re
import json
import sys

try:
    from serpapi import GoogleSearch
except ImportError:
    print(json.dumps({"issues": [], "source": "error", "error": "serpapi not installed"}))
    sys.exit(0)

SERPAPI_KEY = os.environ.get("SERPAPI_KEY", "")

KNOWN_ISSUES_COSTS = {
    "transmission": 3500,
    "cvt": 3200,
    "head gasket": 2500,
    "timing chain": 1800,
    "timing belt": 1200,
    "turbo": 2800,
    "turbocharger": 2800,
    "oil consumption": 1500,
    "oil leak": 800,
    "engine mount": 600,
    "water pump": 700,
    "alternator": 500,
    "starter": 450,
    "catalytic converter": 1500,
    "exhaust manifold": 900,
    "fuel pump": 650,
    "fuel injector": 400,
    "ignition coil": 250,
    "spark plug": 200,
    "brake rotor": 350,
    "warped rotor": 350,
    "brake caliper": 400,
    "ball joint": 350,
    "control arm": 500,
    "strut": 600,
    "shock": 500,
    "wheel bearing": 450,
    "tie rod": 300,
    "power steering": 800,
    "steering rack": 1200,
    "ac compressor": 900,
    "air conditioning": 900,
    "heater core": 1000,
    "radiator": 600,
    "thermostat": 250,
    "window regulator": 300,
    "door lock actuator": 250,
    "infotainment": 500,
    "bluetooth": 200,
    "navigation": 400,
    "battery": 300,
    "hybrid battery": 4000,
    "ev battery": 8000,
    "suspension": 800,
    "rust": 1500,
    "paint": 600,
    "clear coat": 500,
    "valve cover": 400,
    "pcv valve": 150,
    "egr valve": 400,
    "mass air flow": 300,
    "oxygen sensor": 250,
    "abs": 600,
    "airbag": 800,
}


def estimate_repair_cost(issue_text):
    text_lower = issue_text.lower()
    for keyword, cost in sorted(KNOWN_ISSUES_COSTS.items(), key=lambda x: -len(x[0])):
        if keyword in text_lower:
            return cost, keyword
    return 500, None


def fetch_reliability_issues(year, make, model):
    if not SERPAPI_KEY:
        return {"issues": [], "source": "error", "error": "SERPAPI_KEY not configured"}

    query = f"{year} {make} {model} common reliability issues and recalls"

    try:
        params = {
            "engine": "google",
            "q": query,
            "api_key": SERPAPI_KEY,
            "num": 10,
        }

        search = GoogleSearch(params)
        results = search.get_dict()

        issues = []
        seen = set()

        for result in results.get("organic_results", [])[:8]:
            snippet = result.get("snippet", "")
            title = result.get("title", "")
            combined = f"{title}. {snippet}"

            extracted = _extract_issues(combined, year, make, model)
            for issue in extracted:
                normalized = issue.lower().strip()
                short_key = re.sub(r'[^a-z]', '', normalized)[:30]
                if short_key not in seen and len(issues) < 5:
                    seen.add(short_key)
                    cost, matched_keyword = estimate_repair_cost(issue)
                    issues.append({
                        "issue": issue,
                        "estimatedCost": cost,
                        "matchedKeyword": matched_keyword,
                    })

        return {"issues": issues, "source": "Google Search"}

    except Exception as e:
        return {"issues": [], "source": "error", "error": str(e)}


def _extract_issues(text, year, make, model):
    issues = []

    problem_patterns = [
        r'(?:common\s+)?(?:problem|issue|complaint|defect|failure|trouble|concern|flaw)s?\s*(?:include|are|with|:)\s*([^.]+)',
        r'(?:known\s+(?:for|to\s+have))\s+([^.]+)',
        r'(?:suffer|prone|susceptible)\s+(?:from|to)\s+([^.]+)',
        r'(?:recall|recalled)\s+(?:for|due\s+to|over|because\s+of)\s+([^.]+)',
    ]

    for pattern in problem_patterns:
        matches = re.findall(pattern, text, re.IGNORECASE)
        for match in matches:
            parts = re.split(r',\s*(?:and\s+)?|;\s*', match.strip())
            for part in parts:
                cleaned = part.strip().rstrip('.')
                if 5 < len(cleaned) < 120:
                    cleaned = re.sub(r'^(?:the|a|an)\s+', '', cleaned, flags=re.IGNORECASE)
                    issues.append(cleaned.capitalize())

    for keyword in KNOWN_ISSUES_COSTS:
        if keyword in text.lower() and not any(keyword in i.lower() for i in issues):
            sentences = re.split(r'[.!]', text)
            for sent in sentences:
                if keyword in sent.lower() and len(sent.strip()) > 10:
                    cleaned = sent.strip()[:100]
                    if cleaned and len(cleaned) > 10:
                        issues.append(cleaned.capitalize())
                        break

    return issues[:5]


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print(json.dumps({"issues": [], "source": "error", "error": "Usage: year make model"}))
        sys.exit(0)

    year = sys.argv[1]
    make = sys.argv[2]
    model = sys.argv[3]

    result = fetch_reliability_issues(year, make, model)
    print(json.dumps(result))

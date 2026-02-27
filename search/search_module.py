import os
import re
import sqlite3
import requests
from datetime import datetime
from geopy.geocoders import Nominatim
from geopy.distance import geodesic

BOLD = "\033[1m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
CYAN = "\033[96m"
DIM = "\033[2m"
RESET = "\033[0m"

DUNDEE_FL = (28.0247, -81.6117)
DUNDEE_ZIP = "33838"

SHORT_HAUL_RATE = 1.50
LONG_HAUL_RATE = 1.10
SHORT_HAUL_THRESHOLD = 200

APIFY_TOKEN = os.environ.get("APIFY_API_TOKEN")

STATE_AUCTION_HUBS = {
    "FL": [
        ("Orlando", 28.5383, -81.3792),
        ("Miami", 25.7617, -80.1918),
        ("Tampa", 27.9506, -82.4572),
        ("Jacksonville", 30.3322, -81.6557),
        ("Fort Lauderdale", 26.1224, -80.1373),
    ],
    "GA": [
        ("Atlanta", 33.7490, -84.3880),
        ("Savannah", 32.0809, -81.0912),
        ("Augusta", 33.4735, -81.9748),
        ("Macon", 32.8407, -83.6324),
        ("Columbus", 32.4610, -84.9877),
    ],
    "TX": [
        ("Houston", 29.7604, -95.3698),
        ("Dallas", 32.7767, -96.7970),
        ("San Antonio", 29.4241, -98.4936),
        ("Austin", 30.2672, -97.7431),
        ("Fort Worth", 32.7555, -97.3308),
    ],
    "CA": [
        ("Los Angeles", 34.0522, -118.2437),
        ("San Diego", 32.7157, -117.1611),
        ("Sacramento", 38.5816, -121.4944),
        ("San Jose", 37.3382, -121.8863),
        ("Fresno", 36.7378, -119.7871),
    ],
    "NC": [
        ("Charlotte", 35.2271, -80.8431),
        ("Raleigh", 35.7796, -78.6382),
        ("Greensboro", 36.0726, -79.7920),
        ("Durham", 35.9940, -78.8986),
        ("Winston-Salem", 36.0999, -80.2442),
    ],
    "SC": [
        ("Charleston", 32.7765, -79.9311),
        ("Columbia", 34.0007, -81.0348),
        ("Greenville", 34.8526, -82.3940),
        ("Myrtle Beach", 33.6891, -78.8867),
        ("Spartanburg", 34.9496, -81.9320),
    ],
    "AL": [
        ("Birmingham", 33.5207, -86.8025),
        ("Montgomery", 32.3792, -86.3077),
        ("Huntsville", 34.7304, -86.5861),
        ("Mobile", 30.6954, -88.0399),
        ("Tuscaloosa", 33.2098, -87.5692),
    ],
    "TN": [
        ("Nashville", 36.1627, -86.7816),
        ("Memphis", 35.1495, -90.0490),
        ("Knoxville", 35.9606, -83.9207),
        ("Chattanooga", 35.0456, -85.3097),
        ("Murfreesboro", 35.8456, -86.3903),
    ],
    "VA": [
        ("Virginia Beach", 36.8529, -75.9780),
        ("Richmond", 37.5407, -77.4360),
        ("Norfolk", 36.8508, -76.2859),
        ("Chesapeake", 36.7682, -76.2875),
        ("Arlington", 38.8799, -77.1068),
    ],
    "PA": [
        ("Philadelphia", 39.9526, -75.1652),
        ("Pittsburgh", 40.4406, -79.9959),
        ("Allentown", 40.6023, -75.4714),
        ("Erie", 42.1292, -80.0851),
        ("Harrisburg", 40.2732, -76.8867),
    ],
    "OH": [
        ("Columbus", 39.9612, -82.9988),
        ("Cleveland", 41.4993, -81.6944),
        ("Cincinnati", 39.1031, -84.5120),
        ("Toledo", 41.6528, -83.5379),
        ("Dayton", 39.7589, -84.1916),
    ],
    "NY": [
        ("New York City", 40.7128, -74.0060),
        ("Buffalo", 42.8864, -78.8784),
        ("Rochester", 43.1566, -77.6088),
        ("Syracuse", 43.0481, -76.1474),
        ("Albany", 42.6526, -73.7562),
    ],
    "NJ": [
        ("Newark", 40.7357, -74.1724),
        ("Jersey City", 40.7178, -74.0431),
        ("Trenton", 40.2171, -74.7429),
        ("Edison", 40.5187, -74.4121),
        ("Cherry Hill", 39.9348, -75.0308),
    ],
    "MI": [
        ("Detroit", 42.3314, -83.0458),
        ("Grand Rapids", 42.9634, -85.6681),
        ("Lansing", 42.7325, -84.5555),
        ("Ann Arbor", 42.2808, -83.7430),
        ("Flint", 43.0125, -83.6875),
    ],
    "IL": [
        ("Chicago", 41.8781, -87.6298),
        ("Springfield", 39.7817, -89.6501),
        ("Rockford", 42.2711, -89.0940),
        ("Peoria", 40.6936, -89.5890),
        ("Champaign", 40.1164, -88.2434),
    ],
    "MS": [
        ("Jackson", 32.2988, -90.1848),
        ("Gulfport", 30.3674, -89.0928),
        ("Hattiesburg", 31.3271, -89.2903),
        ("Meridian", 32.3643, -88.7037),
        ("Tupelo", 34.2576, -88.7034),
    ],
    "LA": [
        ("New Orleans", 29.9511, -90.0715),
        ("Baton Rouge", 30.4515, -91.1871),
        ("Shreveport", 32.5252, -93.7502),
        ("Lafayette", 30.2241, -92.0198),
        ("Lake Charles", 30.2266, -93.2174),
    ],
}

US_STATE_NAMES = {
    "alabama": "AL", "alaska": "AK", "arizona": "AZ", "arkansas": "AR",
    "california": "CA", "colorado": "CO", "connecticut": "CT", "delaware": "DE",
    "florida": "FL", "georgia": "GA", "hawaii": "HI", "idaho": "ID",
    "illinois": "IL", "indiana": "IN", "iowa": "IA", "kansas": "KS",
    "kentucky": "KY", "louisiana": "LA", "maine": "ME", "maryland": "MD",
    "massachusetts": "MA", "michigan": "MI", "minnesota": "MN", "mississippi": "MS",
    "missouri": "MO", "montana": "MT", "nebraska": "NE", "nevada": "NV",
    "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
    "north carolina": "NC", "north dakota": "ND", "ohio": "OH", "oklahoma": "OK",
    "oregon": "OR", "pennsylvania": "PA", "rhode island": "RI", "south carolina": "SC",
    "south dakota": "SD", "tennessee": "TN", "texas": "TX", "utah": "UT",
    "vermont": "VT", "virginia": "VA", "washington": "WA", "west virginia": "WV",
    "wisconsin": "WI", "wyoming": "WY",
}


DB_PATH = os.path.join(os.path.dirname(__file__), "search_leads.db")

CREATE_LEADS_TABLE = """
CREATE TABLE IF NOT EXISTS search_leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    price REAL,
    location TEXT,
    listing_url TEXT,
    image_url TEXT,
    source TEXT,
    source_region TEXT,
    transport_miles REAL,
    transport_quote REAL,
    hub_city TEXT,
    hub_state TEXT,
    search_timestamp TEXT,
    raw_data TEXT
)
"""


def _init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute(CREATE_LEADS_TABLE)
    conn.commit()
    return conn


def _calculate_transport(lead_lat, lead_lon):
    if lead_lat is None or lead_lon is None:
        return None, None

    lead_coords = (lead_lat, lead_lon)
    miles = geodesic(DUNDEE_FL, lead_coords).miles
    miles = round(miles, 1)

    if miles <= SHORT_HAUL_THRESHOLD:
        quote = round(miles * SHORT_HAUL_RATE, 2)
    else:
        quote = round(miles * LONG_HAUL_RATE, 2)

    return miles, quote


def _geocode_location(location_str):
    geolocator = Nominatim(user_agent="lead_hunter_search", timeout=10)
    loc = geolocator.geocode(location_str + ", USA")
    if loc:
        return loc.latitude, loc.longitude
    return None, None


def _parse_location_input(location):
    location = location.strip()

    if re.match(r"^\d{5}(-\d{4})?$", location):
        return "zip", location, None

    lower = location.lower().strip()
    if lower in US_STATE_NAMES:
        return "state", None, US_STATE_NAMES[lower]

    if len(location) == 2 and location.upper() in STATE_AUCTION_HUBS:
        return "state", None, location.upper()
    if len(location) == 2 and location.upper() in [v for v in US_STATE_NAMES.values()]:
        return "state", None, location.upper()

    parts = [p.strip() for p in location.split(",")]
    if len(parts) == 2:
        city = parts[0]
        state_part = parts[1].strip().upper()
        if len(state_part) == 2:
            return "city_state", location, state_part
        state_lower = parts[1].strip().lower()
        if state_lower in US_STATE_NAMES:
            return "city_state", location, US_STATE_NAMES[state_lower]

    return "freeform", location, None


def _get_hubs_for_state(state_code):
    hubs = STATE_AUCTION_HUBS.get(state_code)
    if hubs:
        return [(name, lat, lon, state_code) for name, lat, lon in hubs]

    lat, lon = _geocode_location(f"{state_code}, USA")
    if lat:
        return [(state_code, lat, lon, state_code)]
    return []


def _run_hibid_scrape(keyword="car", max_pages=3):
    if not APIFY_TOKEN:
        print(f"      {RED}No APIFY_API_TOKEN set{RESET}")
        return []

    url = f"https://api.apify.com/v2/acts/lexis-solutions~hibid-com-scraper/runs?token={APIFY_TOKEN}"
    run_input = {
        "keyword": keyword,
        "startUrls": [{"url": "https://hibid.com/lots/40010/cars-and-vehicles/cars"}],
        "maxPages": max_pages,
    }

    try:
        resp = requests.post(url, json=run_input, timeout=10)
        resp.raise_for_status()
        run_data = resp.json().get("data", {})
        run_id = run_data.get("id")

        if not run_id:
            print(f"      {YELLOW}No run ID returned{RESET}")
            return []

        import time
        for _ in range(60):
            status_resp = requests.get(
                f"https://api.apify.com/v2/actor-runs/{run_id}?token={APIFY_TOKEN}",
                timeout=10,
            )
            status = status_resp.json().get("data", {}).get("status")
            if status in ("SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"):
                break
            time.sleep(3)

        if status != "SUCCEEDED":
            print(f"      {RED}HiBid scrape status: {status}{RESET}")
            return []

        dataset_id = run_data.get("defaultDatasetId")
        items_resp = requests.get(
            f"https://api.apify.com/v2/datasets/{dataset_id}/items?token={APIFY_TOKEN}",
            timeout=30,
        )
        items = items_resp.json()
        return items

    except Exception as e:
        print(f"      {RED}HiBid scrape error: {e}{RESET}")
        return []


def _store_leads(conn, leads, source_region, hub_city, hub_state, hub_coords):
    stored = 0
    for lead in leads:
        title = lead.get("title") or lead.get("name") or "Unknown"
        price = lead.get("currentBid") or lead.get("highBid") or lead.get("price") or 0
        try:
            price = float(price)
        except (ValueError, TypeError):
            price = 0

        has_bid = price > 0
        if not has_bid:
            continue

        location = lead.get("location") or lead.get("auctionLocation") or ""
        listing_url = lead.get("url") or lead.get("lotUrl") or lead.get("link") or ""
        image_url = lead.get("image") or lead.get("imageUrl") or lead.get("thumbnailUrl") or ""

        lead_lat, lead_lon = None, None
        if hub_coords:
            lead_lat, lead_lon = hub_coords

        transport_miles, transport_quote = _calculate_transport(lead_lat, lead_lon)

        import json
        conn.execute(
            """INSERT INTO search_leads
               (title, price, location, listing_url, image_url, source, source_region,
                transport_miles, transport_quote, hub_city, hub_state, search_timestamp, raw_data)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                title, price, location, listing_url, image_url,
                "hibid", source_region,
                transport_miles, transport_quote,
                hub_city, hub_state,
                datetime.utcnow().isoformat(),
                json.dumps(lead, default=str),
            ),
        )
        stored += 1

    conn.commit()
    return stored


def initiate_search(location, radius=50, keyword="car", max_pages=3, quiet=False):
    def _log(msg):
        if not quiet:
            print(msg)

    _log(f"\n{CYAN}{BOLD}{'='*60}{RESET}")
    _log(f"{CYAN}{BOLD}  SEARCH MODULE — Lead Discovery{RESET}")
    _log(f"{CYAN}{'='*60}{RESET}")

    loc_type, loc_value, state_code = _parse_location_input(location)
    _log(f"\n  {BOLD}[1] Location Parse{RESET}")
    _log(f"      Input:    {location}")
    _log(f"      Type:     {loc_type}")
    _log(f"      Radius:   {radius} miles")

    search_targets = []

    if loc_type == "state":
        _log(f"      State:    {state_code}")
        hubs = _get_hubs_for_state(state_code)
        if not hubs:
            _log(f"      {RED}No auction hubs found for state {state_code}{RESET}")
            return {"success": False, "error": f"No hubs for state {state_code}"}

        _log(f"      Hubs:     {len(hubs)} auction hub(s)")
        for name, lat, lon, st in hubs:
            tag = f"{name.replace(' ', '_')}_{st}_Hub"
            search_targets.append({
                "city": name,
                "state": st,
                "lat": lat,
                "lon": lon,
                "source_region": tag,
            })
            transport_miles, transport_quote = _calculate_transport(lat, lon)
            _log(f"      - {name}, {st} | {transport_miles} mi from Dundee | ~${transport_quote:,.0f} transport")

    elif loc_type == "city_state":
        _log(f"      Geocoding: {loc_value}")
        lat, lon = _geocode_location(loc_value)
        if lat is None:
            _log(f"      {RED}Geocoding failed for {loc_value}{RESET}")
            return {"success": False, "error": f"Could not geocode {loc_value}"}

        city = loc_value.split(",")[0].strip()
        tag = f"{city.replace(' ', '_')}_{state_code}_Hub"
        transport_miles, transport_quote = _calculate_transport(lat, lon)
        _log(f"      Center:   ({lat:.4f}, {lon:.4f})")
        _log(f"      Distance: {transport_miles} mi from Dundee, FL")
        _log(f"      Transport: ~${transport_quote:,.0f}")

        search_targets.append({
            "city": city,
            "state": state_code,
            "lat": lat,
            "lon": lon,
            "source_region": tag,
        })

    elif loc_type == "zip":
        _log(f"      Geocoding ZIP: {loc_value}")
        lat, lon = _geocode_location(loc_value)
        if lat is None:
            _log(f"      {RED}Geocoding failed for ZIP {loc_value}{RESET}")
            return {"success": False, "error": f"Could not geocode ZIP {loc_value}"}

        tag = f"ZIP_{loc_value}_Hub"
        transport_miles, transport_quote = _calculate_transport(lat, lon)
        _log(f"      Center:   ({lat:.4f}, {lon:.4f})")
        _log(f"      Distance: {transport_miles} mi from Dundee, FL")
        _log(f"      Transport: ~${transport_quote:,.0f}")

        search_targets.append({
            "city": loc_value,
            "state": state_code or "US",
            "lat": lat,
            "lon": lon,
            "source_region": tag,
        })

    else:
        _log(f"      Geocoding: {loc_value}")
        lat, lon = _geocode_location(loc_value)
        if lat is None:
            _log(f"      {RED}Geocoding failed for {loc_value}{RESET}")
            return {"success": False, "error": f"Could not geocode {loc_value}"}

        tag = f"{loc_value.replace(' ', '_').replace(',', '')}_Hub"
        transport_miles, transport_quote = _calculate_transport(lat, lon)
        _log(f"      Center:   ({lat:.4f}, {lon:.4f})")
        _log(f"      Distance: {transport_miles} mi from Dundee, FL")
        _log(f"      Transport: ~${transport_quote:,.0f}")

        search_targets.append({
            "city": loc_value,
            "state": "US",
            "lat": lat,
            "lon": lon,
            "source_region": tag,
        })

    _log(f"\n  {BOLD}[2] Dundee Logistics{RESET}")
    _log(f"      Base:       Dundee, FL ({DUNDEE_ZIP})")
    _log(f"      Short haul: ${SHORT_HAUL_RATE:.2f}/mi (under {SHORT_HAUL_THRESHOLD} mi)")
    _log(f"      Long haul:  ${LONG_HAUL_RATE:.2f}/mi (over {SHORT_HAUL_THRESHOLD} mi)")

    _log(f"\n  {BOLD}[3] Scraping HiBid{RESET}")
    _log(f"      Keyword:    {keyword}")
    _log(f"      Max pages:  {max_pages}")

    items = _run_hibid_scrape(keyword=keyword, max_pages=max_pages)
    _log(f"      Raw items:  {len(items)}")

    _log(f"\n  {BOLD}[4] Storing Leads{RESET}")
    conn = _init_db()
    total_stored = 0

    for target in search_targets:
        hub_coords = (target["lat"], target["lon"])
        stored = _store_leads(
            conn, items,
            source_region=target["source_region"],
            hub_city=target["city"],
            hub_state=target["state"],
            hub_coords=hub_coords,
        )
        total_stored += stored
        _log(f"      {GREEN}{target['source_region']}: {stored} leads stored{RESET}")

    conn.close()

    _log(f"\n  {BOLD}Summary{RESET}")
    _log(f"      Targets:    {len(search_targets)} hub(s)")
    _log(f"      Raw items:  {len(items)}")
    _log(f"      Stored:     {total_stored} leads (zero-bid excluded)")
    _log(f"\n{CYAN}{'='*60}{RESET}\n")

    return {
        "success": True,
        "location": location,
        "radius": radius,
        "loc_type": loc_type,
        "targets": [t["source_region"] for t in search_targets],
        "raw_items": len(items),
        "stored": total_stored,
        "db_path": DB_PATH,
    }


def get_search_leads(source_region=None, limit=50):
    conn = _init_db()
    if source_region:
        rows = conn.execute(
            "SELECT * FROM search_leads WHERE source_region = ? ORDER BY id DESC LIMIT ?",
            (source_region, limit),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM search_leads ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    conn.close()

    columns = [
        "id", "title", "price", "location", "listing_url", "image_url",
        "source", "source_region", "transport_miles", "transport_quote",
        "hub_city", "hub_state", "search_timestamp", "raw_data",
    ]
    return [dict(zip(columns, row)) for row in rows]


def calculate_transport_for_lead(lead_location):
    lat, lon = _geocode_location(lead_location)
    if lat is None:
        return {"error": f"Could not geocode {lead_location}", "miles": None, "quote": None}

    miles, quote = _calculate_transport(lat, lon)
    rate = SHORT_HAUL_RATE if miles <= SHORT_HAUL_THRESHOLD else LONG_HAUL_RATE

    return {
        "from": lead_location,
        "to": f"Dundee, FL ({DUNDEE_ZIP})",
        "miles": miles,
        "rate_per_mile": rate,
        "quote": quote,
        "rate_tier": "short_haul" if miles <= SHORT_HAUL_THRESHOLD else "long_haul",
    }


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python search/search_module.py <location> [radius]")
        print("  Examples:")
        print("    python search/search_module.py FL")
        print("    python search/search_module.py 'Atlanta, GA'")
        print("    python search/search_module.py 33838")
        print("    python search/search_module.py 'Georgia' 100")
        sys.exit(1)

    loc = sys.argv[1]
    rad = int(sys.argv[2]) if len(sys.argv) > 2 else 50

    result = initiate_search(loc, radius=rad)

    import json
    print(json.dumps(result, indent=2, default=str))

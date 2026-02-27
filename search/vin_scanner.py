import re
import io
import requests
import pytesseract
from PIL import Image, ImageFilter, ImageEnhance

from intelligence_layers.valuation_engine import full_valuation
from intelligence_layers.arbitrage_logic import calculate_retail_spread
from intelligence_layers.finance_engine import get_fee_breakdown

BOLD = "\033[1m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
CYAN = "\033[96m"
RESET = "\033[0m"

VIN_REGEX = re.compile(r"\b[A-HJ-NPR-Z0-9]{17}\b")

TRANSLITERATION = {
    "A": 1, "B": 2, "C": 3, "D": 4, "E": 5, "F": 6, "G": 7, "H": 8,
    "J": 1, "K": 2, "L": 3, "M": 4, "N": 5, "P": 7, "R": 9,
    "S": 2, "T": 3, "U": 4, "V": 5, "W": 6, "X": 7, "Y": 8, "Z": 9,
}

POSITION_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]


def validate_vin_check_digit(vin):
    vin = vin.upper().strip()
    if len(vin) != 17:
        return False

    if re.search(r"[IOQ]", vin):
        return False

    total = 0
    for i, char in enumerate(vin):
        if char.isdigit():
            value = int(char)
        else:
            value = TRANSLITERATION.get(char)
            if value is None:
                return False
        total += value * POSITION_WEIGHTS[i]

    remainder = total % 11
    check_char = vin[8]

    if remainder == 10:
        return check_char == "X"
    return check_char == str(remainder)


def _preprocess_image(img):
    gray = img.convert("L")
    enhanced = ImageEnhance.Contrast(gray).enhance(2.0)
    enhanced = ImageEnhance.Sharpness(enhanced).enhance(2.0)
    threshold = enhanced.point(lambda x: 0 if x < 128 else 255, "1")
    return threshold


def _decode_vin_nhtsa(vin):
    try:
        resp = requests.get(
            f"https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/{vin}?format=json",
            timeout=10,
        )
        resp.raise_for_status()
        results = resp.json().get("Results", [{}])[0]
        year = results.get("ModelYear", "")
        make = results.get("Make", "")
        model = results.get("Model", "")
        trim = results.get("Trim", "")
        body = results.get("BodyClass", "")
        engine = results.get("DisplacementL", "")
        fuel = results.get("FuelTypePrimary", "")
        title = f"{year} {make} {model}".strip()
        if trim:
            title += f" {trim}"
        return {
            "year": year,
            "make": make,
            "model": model,
            "trim": trim,
            "body_class": body,
            "engine_liters": engine,
            "fuel_type": fuel,
            "title": title,
        }
    except Exception as e:
        return {"error": str(e), "title": "Unknown Vehicle"}


def extract_vins_from_image(image_input):
    if isinstance(image_input, str):
        if image_input.startswith("http"):
            resp = requests.get(image_input, timeout=15)
            resp.raise_for_status()
            img = Image.open(io.BytesIO(resp.content))
        else:
            img = Image.open(image_input)
    elif isinstance(image_input, bytes):
        img = Image.open(io.BytesIO(image_input))
    else:
        img = image_input

    processed = _preprocess_image(img)

    raw_text = pytesseract.image_to_string(processed, config="--psm 6 -c tessedit_char_whitelist=ABCDEFGHJKLMNPRSTUVWXYZ0123456789")

    cleaned = raw_text.upper().replace("O", "0").replace("I", "1").replace("Q", "0")

    candidates = VIN_REGEX.findall(cleaned)

    seen = set()
    unique = []
    for v in candidates:
        if v not in seen:
            seen.add(v)
            unique.append(v)

    return unique


def scan_and_validate(image_input):
    print(f"\n{CYAN}{BOLD}{'='*60}{RESET}")
    print(f"{CYAN}{BOLD}  VIN SCANNER{RESET}")
    print(f"{CYAN}{'='*60}{RESET}")

    print(f"\n  {BOLD}[1] OCR Extraction{RESET}")
    candidates = extract_vins_from_image(image_input)

    if not candidates:
        print(f"      {RED}No 17-character VIN candidates found in image{RESET}")
        return {"success": False, "error": "No VIN candidates found", "candidates": []}

    print(f"      Found {len(candidates)} candidate(s): {', '.join(candidates)}")

    print(f"\n  {BOLD}[2] Check Digit Validation (Mod 11){RESET}")
    valid_vins = []
    for vin in candidates:
        is_valid = validate_vin_check_digit(vin)
        status = f"{GREEN}VALID{RESET}" if is_valid else f"{RED}INVALID{RESET}"
        print(f"      {vin} — {status}")
        if is_valid:
            valid_vins.append(vin)

    if not valid_vins:
        print(f"\n      {YELLOW}No VINs passed check digit validation{RESET}")
        print(f"      {YELLOW}Proceeding with first candidate for NHTSA decode...{RESET}")
        valid_vins = [candidates[0]]

    results = []
    for vin in valid_vins:
        result = _process_single_vin(vin)
        results.append(result)

    print(f"\n{CYAN}{'='*60}{RESET}\n")

    if len(results) == 1:
        return results[0]
    return {"success": True, "results": results}


def _process_single_vin(vin, asking_price=None, source="hibid", mileage=None, zip_code=None, quiet=False):
    def _log(msg):
        if not quiet:
            print(msg)

    _log(f"\n  {BOLD}[3] NHTSA Decode{RESET} — {vin}")
    decode = _decode_vin_nhtsa(vin)

    if decode.get("error"):
        _log(f"      {RED}Decode failed: {decode['error']}{RESET}")
        return {"success": False, "vin": vin, "error": decode["error"]}

    title = decode["title"]
    year = decode.get("year", "")
    make = decode.get("make", "")
    model = decode.get("model", "")

    _log(f"      Vehicle: {GREEN}{title}{RESET}")
    _log(f"      Body:    {decode.get('body_class', 'N/A')}")
    _log(f"      Engine:  {decode.get('engine_liters', 'N/A')}L {decode.get('fuel_type', '')}")

    base_value = asking_price or _estimate_base_value(year, make, model)

    _log(f"\n  {BOLD}[4] Valuation Engine{RESET}")
    valuation = full_valuation(
        base_value=base_value,
        source=source,
        title=title,
    )

    mmr = valuation["mmr"]
    bid = valuation["bid_calculator"]

    _log(f"      Adjusted MMR: ${mmr['adjusted_value']:>10,.0f}")
    _log(f"      Max Bid:      ${bid['max_bid']:>10,.0f}")
    _log(f"      Buy Score:    {mmr['buy_score']}/100")

    _log(f"\n  {BOLD}[5] Retail Arbitrage{RESET}")
    landed_cost = bid["max_bid"] + bid["buyer_premium"]
    arb = calculate_retail_spread(
        landed_cost=landed_cost,
        vin=vin,
        mileage=mileage,
        zip_code=zip_code,
        title=title,
        quiet=quiet,
    )

    retail_price = arb.get("retail_price")
    retail_spread = arb.get("retail_spread")
    quick_flip = arb.get("quick_flip", False)

    if retail_spread is not None:
        spread_color = GREEN if quick_flip else (YELLOW if retail_spread > 0 else RED)
        _log(f"      Retail Offer: ${retail_price:>10,.0f}")
        _log(f"      Spread:       {spread_color}${int(retail_spread):>10,}{RESET}")
        if quick_flip:
            _log(f"      {GREEN}{BOLD}⚡ INSTANT FLIP OPPORTUNITY{RESET}")

    return {
        "success": True,
        "vin": vin,
        "check_digit_valid": validate_vin_check_digit(vin),
        "decode": decode,
        "title": title,
        "adjusted_mmr": mmr["adjusted_value"],
        "max_bid": bid["max_bid"],
        "buyer_premium": bid["buyer_premium"],
        "landed_cost": landed_cost,
        "buy_score": mmr["buy_score"],
        "retail_price": retail_price,
        "retail_spread": retail_spread,
        "quick_flip": quick_flip,
    }


def _estimate_base_value(year, make, model):
    try:
        y = int(year)
        age = max(0, 2026 - y)
        base = 35000
        depreciation = min(0.85, age * 0.08)
        return round(base * (1 - depreciation))
    except (ValueError, TypeError):
        return 15000


def scan_vin_text(vin_text, quiet=False):
    vin_text = vin_text.upper().strip()
    candidates = VIN_REGEX.findall(vin_text)

    valid = [v for v in candidates if validate_vin_check_digit(v)]
    if not valid:
        valid = candidates[:1] if candidates else []

    if not valid:
        return {"success": False, "error": "No valid VIN found in text"}

    return _process_single_vin(valid[0], quiet=quiet)


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python search/vin_scanner.py <image_path_or_url_or_vin>")
        sys.exit(1)

    arg = sys.argv[1]

    if len(arg) == 17 and VIN_REGEX.match(arg.upper()):
        print(f"Direct VIN input detected: {arg.upper()}")
        is_valid = validate_vin_check_digit(arg)
        print(f"Check digit valid: {is_valid}")
        result = _process_single_vin(arg.upper())
    else:
        result = scan_and_validate(arg)

    import json
    print(json.dumps(result, indent=2, default=str))

from urllib.parse import quote

CARMAX_OFFER_URL = "https://www.carmax.com/sell-my-car"
CARVANA_OFFER_URL = "https://www.carvana.com/sell-my-car"
KBB_ICO_URL = "https://www.kbb.com/instant-cash-offer"

CONFIDENCE_THRESHOLD = 50

BOLD = "\033[1m"
GREEN = "\033[92m"
YELLOW = "\033[93m"
RED = "\033[91m"
CYAN = "\033[96m"
DIM = "\033[2m"
RESET = "\033[0m"


def generate_verification_links(vin, title=None):
    links = {
        "carmax": f"{CARMAX_OFFER_URL}?vin={quote(vin)}",
        "carvana": f"{CARVANA_OFFER_URL}?vin={quote(vin)}",
        "kbb": f"{KBB_ICO_URL}?vin={quote(vin)}",
    }
    return links


def should_flag_for_verification(buy_score, retail_spread=None, quick_flip=False):
    if buy_score is not None and buy_score < CONFIDENCE_THRESHOLD:
        return True, "Low confidence score"
    if quick_flip and retail_spread and retail_spread > 5000:
        return True, "High-value flip — verify before committing"
    if retail_spread is not None and retail_spread < 0:
        return True, "Negative retail spread"
    return False, None


def print_verification_section(vin, buy_score, retail_spread=None, quick_flip=False, title=None):
    if not vin:
        return

    needs_verify, reason = should_flag_for_verification(buy_score, retail_spread, quick_flip)
    links = generate_verification_links(vin, title)

    if needs_verify:
        print(f"      {YELLOW}{BOLD}⚠ MANUAL VERIFICATION RECOMMENDED{RESET}")
        print(f"      {YELLOW}Reason: {reason}{RESET}")
    else:
        print(f"      {DIM}Verification links (optional):{RESET}")

    print(f"      {CYAN}CarMax:{RESET}  {links['carmax']}")
    print(f"      {CYAN}Carvana:{RESET} {links['carvana']}")
    print(f"      {CYAN}KBB ICO:{RESET} {links['kbb']}")


def enrich_result_with_links(result):
    vin = result.get("vin")
    if not vin:
        return result

    links = generate_verification_links(vin, result.get("title"))
    needs_verify, reason = should_flag_for_verification(
        result.get("buy_score"),
        result.get("retail_spread"),
        result.get("quick_flip", False),
    )

    result["verification_links"] = links
    result["needs_verification"] = needs_verify
    result["verification_reason"] = reason
    return result

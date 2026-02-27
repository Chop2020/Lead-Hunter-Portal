from datetime import date
from intelligence_layers.finance_engine import calculate_max_bid, get_fee_breakdown

PREMIUM_THRESHOLD = 4.0
PREMIUM_BONUS = 0.07

PENALTY_THRESHOLD = 2.5
CONDITION_PENALTY = 0.15

SPRING_FLUSH_START = (2, 1)
SPRING_FLUSH_END = (4, 30)
SPRING_FLUSH_MULTIPLIER = 1.03

LUXURY_ANALOG_MULTIPLIER = 1.05
EV_PENALTY_MULTIPLIER = 0.92

LUXURY_KEYWORDS = [
    "mercedes", "benz", "bmw", "audi", "porsche", "lexus", "infiniti",
    "cadillac", "lincoln", "jaguar", "land rover", "range rover",
    "maserati", "bentley", "rolls royce", "rolls-royce", "aston martin",
    "ferrari", "lamborghini", "mclaren", "genesis",
]
ANALOG_KEYWORDS = [
    "manual", "stick shift", "6-speed", "5-speed", "6 speed", "5 speed",
    "naturally aspirated", "na ", "n/a ", "analog", "no turbo",
    "v8", "v10", "v12", "flat six", "flat-6", "boxer",
]
EV_KEYWORDS = [
    "electric", " ev ", " ev,", "bev", "battery electric",
    "tesla", "rivian", "lucid", "polestar", "ioniq", "mach-e",
    "bolt ev", "bolt euv", "leaf", "id.4", "id.buzz", "e-tron",
    "i4", "ix", "iq4", "eq", "eqs", "eqe", "eqb",
    "mustang mach", "f-150 lightning", "lightning electric",
    "hummer ev", "lyriq", "blazer ev", "equinox ev", "silverado ev",
]


def _detect_segment(title):
    lower = f" {(title or '').lower()} "
    is_luxury = any(kw in lower for kw in LUXURY_KEYWORDS)
    is_analog = any(kw in lower for kw in ANALOG_KEYWORDS)
    is_ev = any(kw in lower for kw in EV_KEYWORDS)

    if is_ev:
        return "ev"
    if is_luxury and is_analog:
        return "luxury_analog"
    if is_luxury:
        return "luxury_analog"
    if is_analog:
        return "luxury_analog"
    return "standard"


def market_condition_multiplier(title=None, ref_date=None):
    today = ref_date or date.today()
    month_day = (today.month, today.day)

    seasonal = 1.0
    seasonal_label = None
    if SPRING_FLUSH_START <= month_day <= SPRING_FLUSH_END:
        seasonal = SPRING_FLUSH_MULTIPLIER
        seasonal_label = "Spring Flush (+3%)"

    segment = _detect_segment(title)
    segment_mult = 1.0
    segment_label = None
    if segment == "luxury_analog":
        segment_mult = LUXURY_ANALOG_MULTIPLIER
        segment_label = "Luxury/Analog Era (+5%)"
    elif segment == "ev":
        segment_mult = EV_PENALTY_MULTIPLIER
        segment_label = "Used EV Penalty (-8%)"

    combined = round(seasonal * segment_mult, 4)

    labels = [l for l in [seasonal_label, segment_label] if l]

    return {
        "seasonal_multiplier": seasonal,
        "seasonal_label": seasonal_label,
        "segment": segment,
        "segment_multiplier": segment_mult,
        "segment_label": segment_label,
        "combined_multiplier": combined,
        "applied_labels": labels,
    }


def adjusted_mmr(base_value, predicted_autograde=None, critical_flag=False):
    adjustment_pct = 0.0
    adjustment_label = "None"

    if predicted_autograde is not None:
        if predicted_autograde > PREMIUM_THRESHOLD:
            adjustment_pct = PREMIUM_BONUS
            adjustment_label = "Premium (+7%)"
        elif predicted_autograde < PENALTY_THRESHOLD:
            adjustment_pct = -CONDITION_PENALTY
            adjustment_label = "Condition Penalty (-15%)"

    adjusted_value = round(base_value * (1 + adjustment_pct), 2)

    buy_score = _compute_buy_score(base_value, adjusted_value)
    if critical_flag:
        buy_score = 0

    return {
        "base_value": base_value,
        "predicted_autograde": predicted_autograde,
        "adjustment_pct": adjustment_pct,
        "adjustment_label": adjustment_label,
        "adjusted_value": adjusted_value,
        "critical_flag": critical_flag,
        "buy_score": buy_score,
    }


def _compute_buy_score(base_value, adjusted_value):
    if base_value <= 0:
        return 0
    ratio = adjusted_value / base_value
    if ratio >= 1.05:
        return min(100, int(70 + (ratio - 1.0) * 200))
    elif ratio >= 0.90:
        return int(40 + (ratio - 0.90) * 200)
    else:
        return max(0, int(ratio * 44))


def full_valuation(base_value, source, predicted_autograde=None,
                   critical_flag=False, target_profit=2000, title=None):
    mmr = adjusted_mmr(base_value, predicted_autograde, critical_flag)

    market = market_condition_multiplier(title)
    pre_market = mmr["adjusted_value"]
    final_value = round(pre_market * market["combined_multiplier"], 2)
    mmr["pre_market_value"] = pre_market
    mmr["adjusted_value"] = final_value
    mmr["market_condition"] = market

    bid = calculate_max_bid(final_value, source, target_profit)
    fees = get_fee_breakdown(bid["max_bid"], source)

    return {
        "mmr": mmr,
        "bid_calculator": bid,
        "fee_breakdown": fees,
    }

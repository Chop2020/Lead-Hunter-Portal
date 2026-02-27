from intelligence_layers.finance_engine import calculate_max_bid, get_fee_breakdown

PREMIUM_THRESHOLD = 4.0
PREMIUM_BONUS = 0.07

PENALTY_THRESHOLD = 2.5
CONDITION_PENALTY = 0.15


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
                   critical_flag=False, target_profit=2000):
    mmr = adjusted_mmr(base_value, predicted_autograde, critical_flag)
    bid = calculate_max_bid(mmr["adjusted_value"], source, target_profit)
    fees = get_fee_breakdown(bid["max_bid"], source)

    return {
        "mmr": mmr,
        "bid_calculator": bid,
        "fee_breakdown": fees,
    }

TARGET_MILES_PER_YEAR = 13500
OVER_MILE_PENALTY = 0.25
UNDER_MILE_CREDIT = 0.15
MAX_UNDER_CREDIT = 5000
HIGH_MILEAGE_THRESHOLD = 100000
HIGH_MILEAGE_PENALTY_PCT = 0.08


def calculate_mileage_adjustment(current_miles, car_age_years):
    target_miles = car_age_years * TARGET_MILES_PER_YEAR
    diff = current_miles - target_miles

    if diff > 0:
        adjustment_amount = -(diff * OVER_MILE_PENALTY)
    else:
        credit = abs(diff) * UNDER_MILE_CREDIT
        adjustment_amount = min(credit, MAX_UNDER_CREDIT)

    return float(adjustment_amount)


def apply_mileage_to_value(base_value, current_miles, car_age_years):
    adjustment = calculate_mileage_adjustment(current_miles, car_age_years)
    adjusted = base_value + adjustment

    high_mileage_penalty = 0.0
    if current_miles > HIGH_MILEAGE_THRESHOLD:
        high_mileage_penalty = adjusted * HIGH_MILEAGE_PENALTY_PCT
        adjusted -= high_mileage_penalty

    return {
        "base_value": base_value,
        "current_miles": current_miles,
        "car_age_years": car_age_years,
        "target_miles": car_age_years * TARGET_MILES_PER_YEAR,
        "miles_over_under": current_miles - (car_age_years * TARGET_MILES_PER_YEAR),
        "mileage_adjustment": round(adjustment, 2),
        "over_100k_penalty": round(high_mileage_penalty, 2),
        "final_value": round(max(adjusted, 0), 2),
    }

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
TRUCK_SUV_KEYWORDS = [
    "truck", "pickup", "f-150", "f-250", "f-350", "silverado", "sierra",
    "ram", "tundra", "tacoma", "ranger", "colorado", "canyon", "frontier",
    "gladiator", "titan", "ridgeline", "maverick", "santa cruz",
    "suv", "4runner", "wrangler", "bronco", "tahoe", "suburban",
    "expedition", "sequoia", "land cruiser", "defender", "g-wagon",
    "g wagon", "gx", "lx",
]


def _detect_segment(title):
    lower = f" {(title or '').lower()} "
    is_truck_suv = any(kw in lower for kw in TRUCK_SUV_KEYWORDS)
    is_luxury = any(kw in lower for kw in LUXURY_KEYWORDS)
    is_analog = any(kw in lower for kw in ANALOG_KEYWORDS)
    is_ev = any(kw in lower for kw in EV_KEYWORDS)

    if is_ev:
        return "ev"
    if is_truck_suv:
        return "truck_suv"
    if is_luxury or is_analog:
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


def _get_segment_rates(segment, vehicle_age_years=0):
    if segment == "ev":
        return 0.18, 0.18
    elif segment == "truck_suv":
        return 0.12, 0.10
    elif segment == "luxury_analog":
        return 0.08, 0.08
    else:
        if vehicle_age_years <= 1:
            return 0.20, 0.20
        elif vehicle_age_years <= 3:
            return 0.12, 0.12
        elif vehicle_age_years <= 6:
            return 0.08, 0.08
        else:
            return 0.05, 0.05


def depreciation_curve(msrp, anchor_value, vehicle_year, title=None,
                       projection_years=5, mileage=0,
                       is_one_owner=False, has_accident=False):
    current_year = date.today().year
    vehicle_age = current_year - vehicle_year
    segment = _detect_segment(title)
    backward_rate, forward_rate = _get_segment_rates(segment, vehicle_age)

    is_analog_era = segment == "luxury_analog" and vehicle_age >= 12
    analog_floor = round(msrp * 0.15) if is_analog_era else round(msrp * 0.05)

    effective_anchor = anchor_value if anchor_value > 0 else round(msrp * 0.5)
    monthly_burn = (effective_anchor * forward_rate) / 12

    if mileage >= 150000:
        mileage_mult = 0.72
    elif mileage >= 100000:
        mileage_mult = 0.85
    else:
        mileage_mult = 1.0
    accident_mult = 0.85 if has_accident else 1.0
    owner_mult = 1.05 if is_one_owner else 1.0

    def apply_mods(val):
        return round(val * mileage_mult * accident_mult * owner_mult)

    year_values = {}
    year_values[current_year] = effective_anchor

    if vehicle_age > 0 and effective_anchor < msrp:
        for y in range(current_year - 1, vehicle_year - 1, -1):
            extrapolated = round(year_values[y + 1] * (1 + backward_rate))
            year_values[y] = min(extrapolated, msrp)
        if year_values.get(vehicle_year, 0) >= msrp:
            year_values[vehicle_year] = msrp
            for y in range(vehicle_year + 1, current_year):
                t = (y - vehicle_year) / vehicle_age
                year_values[y] = round(msrp + (effective_anchor - msrp) * t)
    elif vehicle_age > 0 and effective_anchor >= msrp:
        for y in range(current_year - 1, vehicle_year - 1, -1):
            t = (y - vehicle_year) / vehicle_age
            year_values[y] = round(msrp + (effective_anchor - msrp) * t)
        year_values[vehicle_year] = msrp

    end_year = current_year + projection_years
    for y in range(current_year + 1, end_year + 1):
        months_out = (y - current_year) * 12
        year_values[y] = max(round(year_values[current_year] - monthly_burn * months_out), analog_floor)

    curve_data = []
    prev_value = msrp
    for y in range(vehicle_year, end_year + 1):
        raw_val = year_values.get(y, analog_floor)
        value = apply_mods(raw_val) if y >= current_year else raw_val
        value = max(value, analog_floor)
        ws = max(round(value * 0.85), round(analog_floor * 0.85))
        rt = max(round(value * 1.12), round(analog_floor * 1.12))
        annual_loss = max(prev_value - value, 0)
        if y == vehicle_year:
            label = "MSRP"
        elif y == current_year:
            label = "NOW"
        elif y > current_year:
            label = f"+{y - current_year}yr"
        else:
            label = str(y)
        curve_data.append({
            "year": y,
            "value": value,
            "wholesale_floor": ws,
            "retail_reality": rt,
            "intrinsic_ai": value,
            "depreciation": annual_loss,
            "label": label,
            "is_projected": y > current_year,
        })
        prev_value = value

    now_val = apply_mods(year_values.get(current_year, effective_anchor))
    now_val = max(now_val, analog_floor)

    table_data = []
    for i in range(projection_years + 1):
        target_year = current_year + i
        raw_val = year_values.get(target_year, analog_floor)
        value = max(apply_mods(raw_val), analog_floor)
        ws = max(round(value * 0.85), round(analog_floor * 0.85))
        rt = max(round(value * 1.12), round(analog_floor * 1.12))
        table_data.append({
            "year_label": "Now" if i == 0 else f"+{i}yr ({target_year})",
            "year": target_year,
            "wholesale_floor": ws,
            "retail_reality": rt,
            "intrinsic_ai": value,
            "dep_from_new": value - msrp,
            "retained_pct": round((value / msrp) * 100, 1) if msrp > 0 else 0,
        })

    retained_pct = round((now_val / msrp) * 100, 1) if msrp > 0 and now_val > 0 else 0

    return {
        "segment": segment,
        "backward_appreciation": backward_rate,
        "forward_annual_dep": forward_rate,
        "monthly_burn": round(monthly_burn, 2),
        "anchor_value": anchor_value,
        "retained_pct": retained_pct,
        "now_wholesale": round(now_val * 0.85),
        "now_retail": round(now_val * 1.12),
        "now_intrinsic": now_val,
        "analog_floor": analog_floor,
        "is_analog_era": is_analog_era,
        "mileage_multiplier": mileage_mult,
        "accident_multiplier": accident_mult,
        "owner_multiplier": owner_mult,
        "curve_data": curve_data,
        "table_data": table_data,
    }


def depreciation_velocity(current_mmr, mmr_forecast_12mo=None, landed_cost=0,
                          current_offer=0, vehicle_age_years=0, title=None):
    if not mmr_forecast_12mo:
        segment = _detect_segment(title)
        _, forward_rate = _get_segment_rates(segment, vehicle_age_years)
        annual_dep_rate = forward_rate
        mmr_forecast_12mo = round(current_mmr * (1 - annual_dep_rate))

    monthly_burn = round((current_mmr - mmr_forecast_12mo) / 12, 2)
    daily_burn = round(monthly_burn / 30, 2)

    if monthly_burn <= 0:
        velocity_score = 1
    else:
        burn_pct = (monthly_burn / current_mmr * 100) if current_mmr > 0 else 0
        if burn_pct <= 0.3:
            velocity_score = 1
        elif burn_pct <= 0.5:
            velocity_score = 2
        elif burn_pct <= 0.7:
            velocity_score = 3
        elif burn_pct <= 0.9:
            velocity_score = 4
        elif burn_pct <= 1.1:
            velocity_score = 5
        elif burn_pct <= 1.3:
            velocity_score = 6
        elif burn_pct <= 1.5:
            velocity_score = 7
        elif burn_pct <= 1.8:
            velocity_score = 8
        elif burn_pct <= 2.2:
            velocity_score = 9
        else:
            velocity_score = 10

    if velocity_score <= 3:
        exit_strategy = "Slow Burn — Hold for max profit"
    elif velocity_score <= 7:
        exit_strategy = "Steady — Standard 30-day flip"
    else:
        exit_strategy = "High Velocity — Move immediately (Wholesale Exit)"

    days_to_breakeven = None
    profit_expiry_date = None
    if daily_burn > 0 and current_offer > 0 and landed_cost > 0:
        current_margin = current_offer - landed_cost
        if current_margin > 0:
            days_to_breakeven = round(current_margin / daily_burn)
            from datetime import timedelta
            profit_expiry_date = (date.today() + timedelta(days=days_to_breakeven)).isoformat()

    return {
        "current_mmr": current_mmr,
        "mmr_forecast_12mo": mmr_forecast_12mo,
        "monthly_burn": monthly_burn,
        "daily_burn": daily_burn,
        "velocity_score": velocity_score,
        "exit_strategy": exit_strategy,
        "days_to_breakeven": days_to_breakeven,
        "profit_expiry_date": profit_expiry_date,
    }


LOT_INSURANCE_DAILY = 15

def advanced_strategy_map(current_mmr, mmr_forecast_12mo=None, landed_cost=0,
                          current_offer=0, retail_ceiling=0, vehicle_age_years=0,
                          title=None, total_local_listings=0):
    dep = depreciation_velocity(
        current_mmr, mmr_forecast_12mo, landed_cost,
        current_offer, vehicle_age_years, title
    )

    daily_holding_cost = round(dep["daily_burn"] + LOT_INSURANCE_DAILY, 2)

    mmr_30day = round(current_mmr - dep["monthly_burn"])
    mmr_1year = dep["mmr_forecast_12mo"]

    saturation_penalty = 0
    saturated = total_local_listings > 15
    if saturated:
        saturation_penalty = 0.10
        mmr_30day = round(mmr_30day * (1 - saturation_penalty))

    death_date = None
    death_days = None
    if daily_holding_cost > 0 and landed_cost > 0 and current_mmr > landed_cost:
        margin = current_mmr - landed_cost
        death_days = int(margin / daily_holding_cost)
        from datetime import timedelta
        death_date = (date.today() + timedelta(days=death_days)).isoformat()

    arbitrage_spread = None
    if retail_ceiling and retail_ceiling > 0 and current_mmr > 0:
        arbitrage_spread = round(retail_ceiling - current_mmr)

    if dep["velocity_score"] >= 8 or (arbitrage_spread is not None and arbitrage_spread < 0):
        strategy = "RED"
        strategy_label = "High Velocity. Execute Carvana/CarMax Exit IMMEDIATELY."
    elif arbitrage_spread is not None and arbitrage_spread >= 3000:
        strategy = "GREEN"
        strategy_label = "High Arbitrage. Hold for Retail."
    elif arbitrage_spread is not None and arbitrage_spread >= 1000:
        strategy = "YELLOW"
        strategy_label = "Low Spread. Recommend Quick-Flip/Wholesale Exit."
    elif dep["velocity_score"] <= 3:
        strategy = "GREEN"
        strategy_label = "High Arbitrage. Hold for Retail."
    else:
        strategy = "YELLOW"
        strategy_label = "Low Spread. Recommend Quick-Flip/Wholesale Exit."

    return {
        "daily_holding_cost": daily_holding_cost,
        "mmr_30day": mmr_30day,
        "mmr_1year": mmr_1year,
        "death_date": death_date,
        "death_days": death_days,
        "arbitrage_spread": arbitrage_spread,
        "saturation_penalty": saturation_penalty if saturated else 0,
        "saturated": saturated,
        "total_local_listings": total_local_listings,
        "strategy": strategy,
        "strategy_label": strategy_label,
        "velocity": dep,
    }


def reconcile_nhtsa_serp(nhtsa_data=None, serp_data=None, regional_data=None):
    confidence = "LOW"
    confidence_sources = []
    trim_for_mmr = None
    msrp_anchor = None
    msrp_source = None
    velocity_multiplier = 1.0
    velocity_reason = None

    if nhtsa_data:
        trim_for_mmr = nhtsa_data.get("trim") or nhtsa_data.get("Trim")
        if trim_for_mmr:
            confidence_sources.append("NHTSA Trim")

        body_class = nhtsa_data.get("bodyClass") or nhtsa_data.get("BodyClass")
        if body_class:
            confidence_sources.append("NHTSA Body Class")

        drive_type = nhtsa_data.get("driveType") or nhtsa_data.get("DriveType")
        if drive_type:
            confidence_sources.append("NHTSA Drive Type")

    if serp_data:
        serp_msrp = serp_data.get("msrp")
        serp_source = serp_data.get("source", "")
        if serp_msrp and isinstance(serp_msrp, (int, float)) and serp_msrp > 0:
            msrp_anchor = int(serp_msrp)
            msrp_source = serp_source
            confidence_sources.append("SerpApi MSRP")

    has_nhtsa = bool(nhtsa_data and (trim_for_mmr or nhtsa_data.get("make") or nhtsa_data.get("Make")))
    has_serp = bool(msrp_anchor and msrp_anchor > 0)
    if has_nhtsa and has_serp:
        confidence = "HIGH"
    elif has_nhtsa or has_serp:
        confidence = "MEDIUM"

    if regional_data and isinstance(regional_data, dict):
        cities = regional_data.get("cities", [])
        if cities and len(cities) >= 1:
            orlando_count = 0
            for c in cities:
                city_name = (c.get("city") or "").lower()
                if city_name in ("orlando", "dundee"):
                    orlando_count += c.get("count", 0)
            avg_count = regional_data.get("avgCount", 0)
            if avg_count <= 0 and len(cities) > 0:
                avg_count = sum(c.get("count", 0) for c in cities) / len(cities)
            if orlando_count > 0 and avg_count > 0 and orlando_count > avg_count * 1.2:
                velocity_multiplier = 1.5
                velocity_reason = "Central FL inventory rising - 1.5x velocity applied"

    return {
        "confidence": confidence,
        "confidence_sources": confidence_sources,
        "trim_for_mmr": trim_for_mmr,
        "msrp_anchor": msrp_anchor,
        "msrp_source": msrp_source,
        "velocity_multiplier": velocity_multiplier,
        "velocity_reason": velocity_reason,
    }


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

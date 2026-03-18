"""
valuation_engine.py — FLCarbuys Sniper Meter
Reusable module for calculating the 70% Sniper Score on any lead dict.
Can be imported by apify_scraper_manager.py or called standalone.
"""

from __future__ import annotations
import re
from datetime import datetime, timezone
from typing import Optional

# ── Constants ────────────────────────────────────────────────────────────────
LOGISTICS_FEE       = 250     # Fixed pickup cost ($)
RECON_BUFFER        = 800     # Default recon estimate when unknown ($)
SNIPER_THRESHOLD    = 0.70    # 70% of retail — the rule
CLASSIC_THRESHOLD   = 0.80    # 80% for classics (wider margin due to scarcity)
YELLOW_ZONE         = 0.78    # Yellow warning band start (standard)

# Conservative retail multipliers by vehicle age
# buy_price ÷ multiplier ≈ retail estimate when no retail data is available
RETAIL_MULTIPLIER_BY_AGE = {
    (0,   3):  1.15,   # Near-new: low margin, retail ≈ 1.15× wholesale
    (4,   7):  1.35,
    (8,  12):  1.45,
    (13, 20):  1.55,   # Sweet spot — most profit here
    (21, 99):  1.30,   # Older/classic: more variable
}

def _get_multiplier(year: Optional[int]) -> float:
    if not year:
        return 1.40
    age = datetime.now().year - year
    for (lo, hi), mult in RETAIL_MULTIPLIER_BY_AGE.items():
        if lo <= age <= hi:
            return mult
    return 1.40

def calculate_urgency(end_date_str: Optional[str]) -> dict:
    """
    Convert an auction end-date string to an Urgency_Score 1–10
    and a human-readable label.
    """
    if not end_date_str:
        return {"score": 3, "label": "Unknown End Date", "hours_left": None}

    # Try multiple date formats
    fmts = [
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%dT%H:%M:%SZ",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
        "%m/%d/%Y %H:%M",
        "%m/%d/%Y",
        "%B %d, %Y",
    ]
    end_dt = None
    for fmt in fmts:
        try:
            end_dt = datetime.strptime(end_date_str.strip(), fmt)
            break
        except ValueError:
            continue

    if not end_dt:
        return {"score": 3, "label": f"Unrecognised date: {end_date_str}", "hours_left": None}

    now = datetime.now()
    delta = end_dt - now
    hours = delta.total_seconds() / 3600

    if hours < 0:
        return {"score": 1, "label": "Auction Ended", "hours_left": 0}
    elif hours < 6:
        return {"score": 10, "label": f"🚨 ENDS IN {int(hours)}h {int((hours%1)*60)}m", "hours_left": round(hours, 1)}
    elif hours < 24:
        return {"score": 9, "label": f"🔥 Ends today ({int(hours)}h left)", "hours_left": round(hours, 1)}
    elif hours < 48:
        return {"score": 7, "label": f"⚡ Ends tomorrow ({int(hours)}h left)", "hours_left": round(hours, 1)}
    elif hours < 72:
        return {"score": 5, "label": f"⏳ {int(hours)}h left", "hours_left": round(hours, 1)}
    elif hours < 168:
        days = int(hours / 24)
        return {"score": 3, "label": f"📅 {days}d left", "hours_left": round(hours, 1)}
    else:
        days = int(hours / 24)
        return {"score": 1, "label": f"🗓 {days} days left", "hours_left": round(hours, 1)}


def calculate_sniper_score(
    buy_price: float,
    retail_exit: Optional[float] = None,
    year: Optional[int] = None,
    recon: float = RECON_BUFFER,
    logistics: float = LOGISTICS_FEE,
    is_classic: bool = False,
) -> dict:
    """
    Core Sniper Meter calculation.

    Parameters
    ----------
    buy_price   : What we'd pay (current bid / asking price)
    retail_exit : Known retail value; estimated from buy_price if None
    year        : Model year (improves retail estimate accuracy)
    recon       : Recon cost estimate
    logistics   : Transport cost
    is_classic  : Use 80% threshold instead of 70%

    Returns
    -------
    dict with keys:
        buy_price, retail_exit, landed_cost, sniper_target,
        wholesale_floor, net_profit, sniper_score, verdict,
        color, margin_pct
    """
    if not retail_exit or retail_exit <= 0:
        multiplier  = _get_multiplier(year)
        retail_exit = round(buy_price * multiplier)

    landed_cost     = buy_price + recon + logistics
    sniper_target   = round(retail_exit * SNIPER_THRESHOLD)
    wholesale_floor = round(retail_exit * 0.73)
    net_profit      = retail_exit - landed_cost
    sniper_score    = (buy_price / retail_exit) * 100 if retail_exit > 0 else 999

    threshold = CLASSIC_THRESHOLD if is_classic else SNIPER_THRESHOLD

    if sniper_score < threshold * 100:
        verdict = "✅ SNIPE IT"
        color   = "green"
    elif sniper_score < YELLOW_ZONE * 100:
        verdict = "⚠️  BORDERLINE"
        color   = "yellow"
    else:
        verdict = "❌ RISK DETECTED"
        color   = "red"

    margin_pct = (net_profit / retail_exit * 100) if retail_exit > 0 else 0

    return {
        "buy_price":       round(buy_price),
        "retail_exit":     round(retail_exit),
        "landed_cost":     round(landed_cost),
        "sniper_target":   sniper_target,
        "wholesale_floor": wholesale_floor,
        "net_profit":      round(net_profit),
        "sniper_score":    round(sniper_score, 1),
        "margin_pct":      round(margin_pct, 1),
        "verdict":         verdict,
        "color":           color,
        "recon":           round(recon),
        "logistics":       round(logistics),
    }


def appraise_lead(lead: dict) -> dict:
    """
    Top-level call: pass any Lead Card dict, get back an enriched dict
    with sniper_score, urgency, and verdict injected.
    """
    buy_price   = float(lead.get("buy_price") or lead.get("price") or 0)
    retail_exit = float(lead.get("retail_exit") or lead.get("market_value") or 0) or None
    year        = lead.get("year")
    is_classic  = lead.get("is_classic", False)

    if buy_price <= 0:
        lead["appraisal"] = {"error": "No price available — cannot score"}
        return lead

    valuation = calculate_sniper_score(
        buy_price   = buy_price,
        retail_exit = retail_exit,
        year        = year,
        is_classic  = is_classic,
    )

    urgency_raw = lead.get("auction_end_date") or lead.get("end_date")
    urgency     = calculate_urgency(urgency_raw)

    lead["appraisal"]     = valuation
    lead["urgency"]       = urgency
    lead["urgency_score"] = urgency["score"]

    return lead


# ── Standalone usage ──────────────────────────────────────────────────────────
if __name__ == "__main__":
    import json, sys

    if len(sys.argv) > 1:
        try:
            data = json.loads(sys.argv[1])
            result = appraise_lead(data)
            print(json.dumps(result, indent=2))
        except Exception as e:
            print(f"Error: {e}")
            sys.exit(1)
    else:
        # Demo
        demo = {"title": "2015 Toyota Camry LE", "price": 8500, "year": 2015, "location": "Lakeland, FL"}
        result = appraise_lead(demo)
        print(json.dumps(result, indent=2))

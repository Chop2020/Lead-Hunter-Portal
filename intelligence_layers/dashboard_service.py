import os
import re
import psycopg2
from urllib.parse import quote
from datetime import datetime

CARMAX_OFFER_URL = "https://www.carmax.com/sell-my-car"
CARVANA_OFFER_URL = "https://www.carvana.com/sell-my-car"
KBB_ICO_URL = "https://www.kbb.com/instant-cash-offer"

DATABASE_URL = os.environ.get("DATABASE_URL")

CONFIDENCE_THRESHOLD = 50
INSTANT_FLIP_THRESHOLD = 2500
SAFE_BUY_MIN = 500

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


def _parse_title(title):
    match = re.match(r"(\d{4})\s+(\S+)\s+(.+)", title or "")
    if match:
        return match.group(1), match.group(2), match.group(3)
    return "—", "—", title or "Unknown"


def _flip_category(margin):
    if margin >= INSTANT_FLIP_THRESHOLD:
        return "instant_flip", "#22c55e"
    elif margin >= SAFE_BUY_MIN:
        return "safe_buy", "#eab308"
    else:
        return "pass", "#ef4444"


def _fetch_leads_with_retail():
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    cur.execute("""
        SELECT id, title, source, asking_price, landed_cost, retail_price,
               retail_spread, quick_flip, buy_score, created_at, vin,
               retail_ceiling, liquidity_score, lead_id, adj_mmr_manual,
               mmr_condition_grade, adjusted_mmr
        FROM intelligence_results
        WHERE retail_price IS NOT NULL
        ORDER BY retail_spread DESC NULLS LAST
    """)
    columns = [desc[0] for desc in cur.description]
    rows = [dict(zip(columns, row)) for row in cur.fetchall()]
    cur.close()
    conn.close()
    return rows


def generate_arbitrage_report():
    leads = _fetch_leads_with_retail()

    instant_flips = []
    safe_buys = []
    passes = []

    table_rows = []
    for lead in leads:
        year, make, model = _parse_title(lead["title"])
        auction_price = lead["asking_price"] or 0
        landed_cost = lead["landed_cost"] or 0
        retail_offer = lead["retail_price"] or 0
        flip_margin = retail_offer - landed_cost
        category, color = _flip_category(flip_margin)

        if category == "instant_flip":
            instant_flips.append(lead)
            badge = '<span style="background:#22c55e;color:#fff;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">INSTANT FLIP</span>'
        elif category == "safe_buy":
            safe_buys.append(lead)
            badge = '<span style="background:#eab308;color:#fff;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">SAFE BUY</span>'
        else:
            passes.append(lead)
            badge = '<span style="background:#ef4444;color:#fff;padding:2px 8px;border-radius:4px;font-size:12px;font-weight:600;">PASS</span>'

        profit_style = f"color:{color};font-weight:700;"
        table_rows.append(f"""
            <tr style="border-bottom:1px solid #333;">
                <td style="padding:10px 12px;">{year}</td>
                <td style="padding:10px 12px;">{make}</td>
                <td style="padding:10px 12px;">{model}</td>
                <td style="padding:10px 12px;">{lead.get('source','—').upper()}</td>
                <td style="padding:10px 12px;text-align:right;">${auction_price:,.0f}</td>
                <td style="padding:10px 12px;text-align:right;">${landed_cost:,.0f}</td>
                <td style="padding:10px 12px;text-align:right;">${retail_offer:,.0f}</td>
                <td style="padding:10px 12px;text-align:right;{profit_style}">${flip_margin:,.0f}</td>
                <td style="padding:10px 12px;text-align:center;">{badge}</td>
            </tr>""")

    now = datetime.now().strftime("%B %d, %Y at %I:%M %p")

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Arbitrage Report</title>
    <style>
        * {{ margin:0; padding:0; box-sizing:border-box; }}
        body {{ background:#0a0a0a; color:#e5e5e5; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; padding:24px; }}
        .container {{ max-width:1200px; margin:0 auto; }}
        h1 {{ font-size:24px; font-weight:700; margin-bottom:4px; }}
        .subtitle {{ color:#888; font-size:14px; margin-bottom:24px; }}
        .stats {{ display:flex; gap:16px; margin-bottom:24px; flex-wrap:wrap; }}
        .stat-card {{ background:#1a1a1a; border:1px solid #333; border-radius:8px; padding:16px 20px; min-width:140px; }}
        .stat-card .label {{ font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#888; margin-bottom:4px; }}
        .stat-card .value {{ font-size:28px; font-weight:700; }}
        .green {{ color:#22c55e; }}
        .yellow {{ color:#eab308; }}
        .red {{ color:#ef4444; }}
        table {{ width:100%; border-collapse:collapse; background:#1a1a1a; border:1px solid #333; border-radius:8px; overflow:hidden; }}
        thead {{ background:#111; }}
        th {{ padding:12px; text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#888; font-weight:600; }}
        th.right {{ text-align:right; }}
        th.center {{ text-align:center; }}
        td {{ font-size:14px; }}
        tr:hover {{ background:#222; }}
        .footer {{ margin-top:16px; color:#555; font-size:12px; text-align:center; }}
    </style>
</head>
<body>
    <div class="container">
        <h1>Retail Arbitrage Report</h1>
        <p class="subtitle">Generated {now} &mdash; {len(leads)} leads with retail offers</p>

        <div class="stats">
            <div class="stat-card">
                <div class="label">Instant Flips</div>
                <div class="value green">{len(instant_flips)}</div>
            </div>
            <div class="stat-card">
                <div class="label">Safe Buys</div>
                <div class="value yellow">{len(safe_buys)}</div>
            </div>
            <div class="stat-card">
                <div class="label">Pass</div>
                <div class="value red">{len(passes)}</div>
            </div>
            <div class="stat-card">
                <div class="label">Total Leads</div>
                <div class="value">{len(leads)}</div>
            </div>
        </div>

        <table>
            <thead>
                <tr>
                    <th>Year</th>
                    <th>Make</th>
                    <th>Model</th>
                    <th>Source</th>
                    <th class="right">Auction Price</th>
                    <th class="right">Landed Cost</th>
                    <th class="right">Retail Offer</th>
                    <th class="right">Profit</th>
                    <th class="center">Signal</th>
                </tr>
            </thead>
            <tbody>
                {''.join(table_rows) if table_rows else '<tr><td colspan="9" style="padding:24px;text-align:center;color:#555;">No leads with retail offers found. Run the intelligence pipeline with VINs first.</td></tr>'}
            </tbody>
        </table>

        <p class="footer">
            Green = Flip Margin &gt; $2,500 (Instant Flip) &nbsp;|&nbsp;
            Yellow = $500 &ndash; $2,499 (Safe Buy) &nbsp;|&nbsp;
            Red = Below $500 or negative (Pass)
        </p>
    </div>
</body>
</html>"""

    return html


def generate_arbitrage_data():
    leads = _fetch_leads_with_retail()
    now = datetime.utcnow().isoformat() + "Z"
    results = []
    for lead in leads:
        year, make, model = _parse_title(lead["title"])
        auction_price = lead["asking_price"] or 0
        landed_cost = lead["landed_cost"] or 0
        retail_offer = lead["retail_price"] or 0
        flip_margin = retail_offer - landed_cost
        category, _ = _flip_category(flip_margin)

        vin = lead.get("vin") or ""
        year_int = 0
        try:
            year_int = int(year)
        except (ValueError, TypeError):
            pass

        carmax_link = ""
        if vin:
            carmax_link = f"{CARMAX_OFFER_URL}?vin={quote(vin)}"

        adj_mmr_manual = lead.get("adj_mmr_manual")
        mmr_condition_grade = lead.get("mmr_condition_grade")
        system_adjusted_mmr = lead.get("adjusted_mmr")

        results.append({
            "id": lead["id"],
            "lead_id": lead.get("lead_id"),
            "year": year,
            "year_int": year_int,
            "make": make,
            "model": model,
            "source": lead.get("source", ""),
            "auction_price": auction_price,
            "landed_cost": landed_cost,
            "retail_offer": retail_offer,
            "flip_margin": flip_margin,
            "category": category,
            "buy_score": lead.get("buy_score"),
            "vin": vin,
            "carmax_link": carmax_link,
            "created_at": str(lead.get("created_at", "")),
            "retail_ceiling": lead.get("retail_ceiling"),
            "liquidity_score": lead.get("liquidity_score"),
            "adj_mmr_manual": adj_mmr_manual,
            "mmr_condition_grade": mmr_condition_grade,
            "system_adjusted_mmr": system_adjusted_mmr,
        })
    return {"leads": results, "generated_at": now}


if __name__ == "__main__":
    html = generate_arbitrage_report()
    with open("arbitrage_report.html", "w") as f:
        f.write(html)
    print(f"Report written to arbitrage_report.html ({len(html)} bytes)")

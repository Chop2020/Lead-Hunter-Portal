import os
import time
import requests
import streamlit as st
import plotly.graph_objects as go

st.set_page_config(
    page_title="FLCarbuys — Sentinel-Max Valuation",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown("""
<style>
body, .stApp { background-color: #0f0f1a; color: #f0f0f0; }
[data-testid="stSidebar"] { background-color: #141428; border-right: 1px solid #2a2a4a; }
.block-container { padding-top: 1.4rem; }
hr { border-color: #2a2a4a !important; }
.stCheckbox label { font-size: 0.84rem; color: #ddd; }
.stMetric label { font-size: 0.72rem !important; color: #aaa !important; }
.stMetric [data-testid="stMetricValue"] { font-size: 1.35rem !important; font-weight: 700 !important; }
.verdict-snipe {
    background: rgba(39,174,96,0.14);
    border: 2px solid #27ae60;
    border-radius: 12px;
    padding: 14px 24px;
    font-size: 1.4rem;
    font-weight: 800;
    color: #27ae60;
    text-align: center;
}
.verdict-risk {
    background: rgba(231,76,60,0.12);
    border: 2px solid #e74c3c;
    border-radius: 12px;
    padding: 14px 24px;
    font-size: 1.4rem;
    font-weight: 800;
    color: #e74c3c;
    text-align: center;
}
.supply-badge {
    border-radius: 8px;
    padding: 8px 16px;
    font-size: 0.85rem;
    font-weight: 700;
    display: inline-block;
    margin-top: 4px;
}
.supply-penalty { background: rgba(231,76,60,0.15); border: 1px solid #e74c3c; color: #e74c3c; }
.supply-neutral { background: rgba(255,255,255,0.05); border: 1px solid #555; color: #aaa; }
.supply-premium { background: rgba(39,174,96,0.15); border: 1px solid #27ae60; color: #27ae60; }
</style>
""", unsafe_allow_html=True)

LOGISTICS_FEE  = 250
SNIPER_MARGIN  = 0.30   # 30% minimum gross margin from retail
MARKETCHECK_KEY = os.environ.get("MARKETCHECK_API_KEY", "")

# ── 12-Step Deduction Multiplier Dictionary ────────────────────────────────────
# Each entry: (label, deduction_pct, category, color_emoji)
DEDUCTION_ITEMS = [
    ("Frame / Structural Damage",  0.20, "Structural",   "🔴"),
    ("Transmission Issues",        0.18, "Mechanical",   "🔴"),
    ("Check Engine / Major Codes", 0.15, "Mechanical",   "🔴"),
    ("Title Issues (Salvage/Lien)",0.15, "Legal",        "🔴"),
    ("Body Damage / Dents",        0.10, "Exterior",     "🟠"),
    ("Electrical Issues",          0.09, "Electrical",   "🟠"),
    ("Engine Oil Leak",            0.08, "Mechanical",   "🟠"),
    ("Faded / Rough Paint",        0.08, "Exterior",     "🟠"),
    ("AC / Heat Failure",          0.07, "Interior",     "🟡"),
    ("Interior Damage",            0.06, "Interior",     "🟡"),
    ("Needs Tires",                0.05, "Maintenance",  "🟡"),
    ("Missing Parts / Trim",       0.04, "Misc",         "🟢"),
]

# ── Supply check via MarketCheck ───────────────────────────────────────────────
@st.cache_data(ttl=300, show_spinner=False)
def fetch_listing_count(make: str, model: str, year: int, zip_code: str) -> dict:
    """Return listing count within ~100 miles for supply-adjusted bidding."""
    if not MARKETCHECK_KEY or not make or not model:
        return {"count": None, "error": "No API key or vehicle data"}
    try:
        params = {
            "api_key": MARKETCHECK_KEY,
            "make":    make,
            "model":   model,
            "year":    year,
            "zip":     zip_code,
            "radius":  100,
            "rows":    1,
            "start":   0,
        }
        r = requests.get(
            "https://mc-api.marketcheck.com/v2/search/car/active",
            params=params, timeout=8,
        )
        data = r.json()
        count = data.get("num_found", None)
        return {"count": count, "error": None}
    except Exception as e:
        return {"count": None, "error": str(e)}


def supply_adjustment(count) -> tuple[float, str, str]:
    """Return (adjustment_pct, badge_class, label)."""
    if count is None:
        return 0.0, "supply-neutral", "N/A — API unavailable"
    if count > 20:
        return -0.10, "supply-penalty", f"⚠️ Oversupply: {count} listings  →  −10%"
    if count < 5:
        return +0.05, "supply-premium", f"✨ Scarcity: only {count} listings  →  +5%"
    return 0.0, "supply-neutral", f"Balanced market: {count} listings  →  ±0%"


# ── SIDEBAR ───────────────────────────────────────────────────────────────────
with st.sidebar:
    st.markdown("## ⚙️ Deal Inputs")

    buy_price   = st.slider("Buy Price ($)", 0, 50_000, 8_000, 500, format="$%d")
    retail_exit = st.slider("Retail Exit / Market Value ($)", 2_000, 100_000, 18_000, 500, format="$%d")

    st.divider()

    st.markdown("## 🔍 Supply Check (MarketCheck)")
    st.caption("Counts local listings to adjust your offer automatically.")

    chk_make    = st.text_input("Make",     value="Toyota",  key="mc_make")
    chk_model   = st.text_input("Model",    value="Camry",   key="mc_model")
    chk_year    = st.number_input("Year",   min_value=1970, max_value=2026, value=2018, step=1)
    chk_zip     = st.text_input("Zip Code", value="33601",   key="mc_zip")

    run_supply  = st.button("🔄 Run Supply Check", use_container_width=True)

    st.divider()

    st.markdown("## 🔧 12-Step Inspection Wizard")
    st.caption("Each item deducts a % of Retail — offer updates instantly.")

    checks: dict[str, bool] = {}
    for (label, pct, cat, emoji) in DEDUCTION_ITEMS:
        key = f"chk_{label}"
        checks[key] = st.checkbox(f"{emoji} {label}  (−{int(pct*100)}%)", key=key)

# ── Supply fetch (cached unless button pressed) ───────────────────────────────
if run_supply:
    st.cache_data.clear()

supply_result  = fetch_listing_count(chk_make, chk_model, int(chk_year), chk_zip)
listing_count  = supply_result["count"]
supply_pct, supply_badge_cls, supply_label = supply_adjustment(listing_count)

# ── Core Calculations ─────────────────────────────────────────────────────────
#   Formula: Offer = Retail * (1.0 − sniper_margin − recon_pcts − logistics_ratio − supply_adj)
#
#   The sniper margin is the minimum gross margin we need (30%).
#   Each inspection item deducts its % from Retail.
#   Logistics is expressed as a ratio of retail.
#   Supply penalty/bonus adjusts further.

recon_pct_total = sum(
    pct for (label, pct, cat, emoji) in DEDUCTION_ITEMS
    if checks.get(f"chk_{label}", False)
)

recon_dollar    = retail_exit * recon_pct_total
logistics_pct   = LOGISTICS_FEE / retail_exit if retail_exit > 0 else 0
supply_dollar   = retail_exit * abs(supply_pct) * (-1 if supply_pct < 0 else 1)

# The net deduction ratio from retail (excluding the base sniper margin)
total_deduction_pct = recon_pct_total + logistics_pct - supply_pct
# Clamp: can't deduct more than 65% on top of the 30% sniper margin
total_deduction_pct = min(total_deduction_pct, 0.65)

sniper_offer    = retail_exit * (1.0 - SNIPER_MARGIN - total_deduction_pct)
sniper_offer    = max(sniper_offer, 500)   # floor at $500

landed_cost     = buy_price + LOGISTICS_FEE
deal_margin_pct = (landed_cost / retail_exit * 100) if retail_exit > 0 else 0
hits_sniper     = buy_price <= sniper_offer

# ── Header Verdict ────────────────────────────────────────────────────────────
st.markdown("# 📡 Sentinel-Max Valuation Engine")

if hits_sniper:
    st.markdown(f"""
<div class="verdict-snipe">
    ✅ SNIPE IT — Sniper Offer ${sniper_offer:,.0f} &gt;= Ask ${buy_price:,.0f}
    &nbsp;·&nbsp; You have ${sniper_offer - buy_price:,.0f} of headroom
</div>""", unsafe_allow_html=True)
else:
    gap = buy_price - sniper_offer
    st.markdown(f"""
<div class="verdict-risk">
    ⚠️ RISK DETECTED — Re-negotiate. Ask ${buy_price:,.0f} is ${gap:,.0f} above Sniper Offer ${sniper_offer:,.0f}
</div>""", unsafe_allow_html=True)

st.markdown("<br/>", unsafe_allow_html=True)

# ── Metric Row ────────────────────────────────────────────────────────────────
m1, m2, m3, m4, m5, m6 = st.columns(6)
m1.metric("Retail Exit",      f"${retail_exit:,.0f}")
m2.metric("Sniper Offer",     f"${sniper_offer:,.0f}", help="Max you should pay")
m3.metric("Buy Price",        f"${buy_price:,.0f}")
m4.metric("Recon Deductions", f"−${recon_dollar:,.0f}",  f"−{recon_pct_total*100:.0f}% of retail")
m5.metric("Logistics",        f"−${LOGISTICS_FEE:,}")
m6.metric("Supply Adj.",
          f"{'+'if supply_pct>=0 else ''}{supply_pct*100:.0f}%",
          supply_label[:30],
          delta_color="normal" if supply_pct >= 0 else "inverse")

st.divider()

# ── Supply Status Badge ───────────────────────────────────────────────────────
st.markdown(f"""
<div class="supply-badge {supply_badge_cls}">
    📊 Local Market (100mi): {supply_label}
</div>
<br/>
""", unsafe_allow_html=True)

if supply_result.get("error") and MARKETCHECK_KEY:
    st.caption(f"⚠️ Supply check error: {supply_result['error']}")
elif not MARKETCHECK_KEY:
    st.caption("ℹ️ Add MARKETCHECK_API_KEY secret to enable live supply data.")

st.divider()

# ── WATERFALL CHART ───────────────────────────────────────────────────────────
st.markdown("### 📊 Offer Breakdown — Sentinel Waterfall")

# Build the waterfall segments
wf_labels  = ["Retail Reality"]
wf_values  = [retail_exit]
wf_types   = ["absolute"]
wf_colors  = ["#27ae60"]
wf_text    = [f"${retail_exit:,.0f} (100%)"]

# Base sniper margin (the 30% gross we need to keep)
sniper_margin_dollar = retail_exit * SNIPER_MARGIN
wf_labels.append("Min. Gross Margin (30%)")
wf_values.append(-sniper_margin_dollar)
wf_types.append("relative")
wf_colors.append("#e74c3c")
wf_text.append(f"−${sniper_margin_dollar:,.0f}")

# Inspection deductions (only checked items)
checked_items = [
    (label, pct, cat, emoji)
    for (label, pct, cat, emoji) in DEDUCTION_ITEMS
    if checks.get(f"chk_{label}", False)
]

for (label, pct, cat, emoji) in checked_items:
    dollar = retail_exit * pct
    wf_labels.append(f"{emoji} {label}")
    wf_values.append(-dollar)
    wf_types.append("relative")
    wf_colors.append("#e67e22" if pct >= 0.10 else "#f39c12" if pct >= 0.07 else "#f1c40f")
    wf_text.append(f"−${dollar:,.0f} (−{int(pct*100)}%)")

# Logistics
wf_labels.append("Logistics / Transport")
wf_values.append(-LOGISTICS_FEE)
wf_types.append("relative")
wf_colors.append("#8e44ad")
wf_text.append(f"−${LOGISTICS_FEE:,}")

# Supply adjustment
if supply_pct != 0:
    sign   = "+" if supply_pct > 0 else "−"
    dollar = retail_exit * abs(supply_pct)
    wf_labels.append("Supply Adjustment" + (" (Scarcity +5%)" if supply_pct > 0 else " (Oversupply −10%)"))
    wf_values.append(retail_exit * supply_pct)   # positive = good (adds back)
    wf_types.append("relative")
    wf_colors.append("#27ae60" if supply_pct > 0 else "#e74c3c")
    wf_text.append(f"{sign}${dollar:,.0f}")

# Final sniper offer (total bar)
wf_labels.append("🎯 Sniper Offer")
wf_values.append(sniper_offer)
wf_types.append("total")
wf_colors.append("#27ae60" if hits_sniper else "#e74c3c")
wf_text.append(f"${sniper_offer:,.0f}")

# Buy price reference line
fig = go.Figure(go.Waterfall(
    name            = "Deal Breakdown",
    orientation     = "v",
    measure         = wf_types,
    x               = wf_labels,
    y               = wf_values,
    text            = wf_text,
    textposition    = "outside",
    textfont        = dict(color="#f0f0f0", size=11),
    connector       = dict(line=dict(color="#2a2a4a", width=1.5, dash="dot")),
    decreasing      = dict(marker=dict(color="#e74c3c", line=dict(color="#c0392b", width=1))),
    increasing      = dict(marker=dict(color="#27ae60", line=dict(color="#1e8449", width=1))),
    totals          = dict(marker=dict(
        color="#27ae60" if hits_sniper else "#e74c3c",
        line=dict(color="#1e8449" if hits_sniper else "#c0392b", width=2)
    )),
))

# Buy price annotation line
fig.add_hline(
    y=buy_price,
    line_dash="dash",
    line_color="#3498db",
    line_width=2,
    annotation_text=f"  Your Ask: ${buy_price:,.0f}",
    annotation_font_color="#3498db",
    annotation_font_size=12,
)

fig.update_layout(
    paper_bgcolor = "#0f0f1a",
    plot_bgcolor  = "#141428",
    font          = dict(color="#f0f0f0", family="monospace"),
    title         = dict(
        text      = f"Retail ${retail_exit:,.0f}  →  Sniper Offer ${sniper_offer:,.0f}  "
                    f"({'✅ BUY' if hits_sniper else '⚠️ PASS'})",
        font      = dict(size=14, color="#f0f0f0"),
        x=0.01,
    ),
    xaxis = dict(
        gridcolor    = "#2a2a4a",
        showgrid     = False,
        tickfont     = dict(size=10, color="#ccc"),
        tickangle    = -20,
    ),
    yaxis = dict(
        gridcolor    = "#2a2a4a",
        tickformat   = "$,.0f",
        tickfont     = dict(size=11, color="#ccc"),
        title        = "Value ($)",
        title_font   = dict(color="#888"),
    ),
    showlegend    = False,
    height        = 520,
    margin        = dict(l=60, r=30, t=70, b=100),
    waterfallgap  = 0.35,
)

st.plotly_chart(fig, width="stretch")

st.divider()

# ── TRIPLE-LINE TREND GRAPH ───────────────────────────────────────────────────
st.markdown("### 📈 Price Trend — Sniper Line vs Retail")
st.caption("Shows how your Sniper Offer moves as Retail Exit changes. Blue = your ask.")

retail_range   = list(range(2_000, 100_500, 500))
landed_line    = [buy_price + LOGISTICS_FEE] * len(retail_range)
sniper_targets = [r * 0.70 for r in retail_range]
retail_line    = list(retail_range)

sniper_offers  = [
    max(r * (1.0 - SNIPER_MARGIN - total_deduction_pct), 500)
    for r in retail_range
]

fig2 = go.Figure()

fig2.add_trace(go.Scatter(
    x=retail_range, y=retail_line,
    name="Retail Reality", line=dict(color="#27ae60", width=2),
    mode="lines",
))
fig2.add_trace(go.Scatter(
    x=retail_range, y=sniper_targets,
    name="70% Sniper Line", line=dict(color="#f1c40f", width=2, dash="dash"),
    mode="lines",
))
fig2.add_trace(go.Scatter(
    x=retail_range, y=sniper_offers,
    name="Sentinel Offer (adj.)", line=dict(color="#e74c3c", width=2.5),
    mode="lines",
))
fig2.add_trace(go.Scatter(
    x=retail_range, y=landed_line,
    name=f"Your Ask (${buy_price:,.0f})", line=dict(color="#3498db", width=1.5, dash="dot"),
    mode="lines",
))

# Profit zone fill
fig2.add_trace(go.Scatter(
    x=retail_range + retail_range[::-1],
    y=sniper_offers + landed_line[::-1],
    fill="toself", fillcolor="rgba(39,174,96,0.08)",
    line=dict(color="rgba(0,0,0,0)"), showlegend=False,
    hoverinfo="skip",
))

fig2.update_layout(
    paper_bgcolor = "#0f0f1a",
    plot_bgcolor  = "#141428",
    font          = dict(color="#f0f0f0", family="monospace"),
    xaxis = dict(
        title="Retail Exit ($)",
        gridcolor="#2a2a4a", tickformat="$,.0f",
        tickfont=dict(size=11, color="#ccc"),
    ),
    yaxis = dict(
        title="Price ($)",
        gridcolor="#2a2a4a", tickformat="$,.0f",
        tickfont=dict(size=11, color="#ccc"),
    ),
    legend  = dict(
        bgcolor="rgba(0,0,0,0.4)", bordercolor="#2a2a4a",
        borderwidth=1, font=dict(size=11),
        x=0.01, y=0.99,
    ),
    hovermode = "x unified",
    height    = 380,
    margin    = dict(l=60, r=20, t=30, b=60),
)

st.plotly_chart(fig2, width="stretch")

# ── Full deal breakdown table ─────────────────────────────────────────────────
with st.expander("📋 Full Deduction Table", expanded=False):
    st.markdown(f"""
| Line Item | Deduction % | Dollar Impact |
|---|---|---|
| **Min. Gross Margin (30%)** | −30% | −${sniper_margin_dollar:,.0f} |
""")
    for (label, pct, cat, emoji) in DEDUCTION_ITEMS:
        checked = checks.get(f"chk_{label}", False)
        dollar  = retail_exit * pct if checked else 0
        row_style = f"**{emoji} {label}**" if checked else f"{emoji} {label}"
        active = "✅" if checked else "—"
        st.markdown(f"| {active} {row_style} | −{int(pct*100)}% | {'−$'+f'{dollar:,.0f}' if checked else '$0'} |")

    st.markdown(f"""
| **Logistics** | ${LOGISTICS_FEE:,} fixed | −${LOGISTICS_FEE:,} |
| **Supply Adjustment** | {'+' if supply_pct>0 else ''}{supply_pct*100:.0f}% | {'−' if supply_pct<0 else ''}${abs(supply_dollar):,.0f} |
| | | |
| **🎯 Sniper Offer** | | **${sniper_offer:,.0f}** |
| **Buy Price** | | **${buy_price:,.0f}** |
| **Headroom** | | **{'+'if hits_sniper else ''}{sniper_offer-buy_price:,.0f}** |
""")

st.divider()
st.caption("FLCarbuys · Sentinel-Max Valuation Engine · Formula: Offer = Retail × (1 − 30% margin − recon% − logistics% ± supply%)")

import os
import requests
import streamlit as st
import plotly.graph_objects as go

st.set_page_config(
    page_title="FLCarbuys — Velocity Engine",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown("""
<style>
body, .stApp { background-color: #0f0f1a; color: #f0f0f0; }
[data-testid="stSidebar"] { background-color: #141428; border-right: 1px solid #2a2a4a; }
.block-container { padding-top: 1.4rem; }
hr { border-color: #2a2a4a !important; }
.stMetric label { font-size: 0.72rem !important; color: #aaa !important; }
.stMetric [data-testid="stMetricValue"] { font-size: 1.4rem !important; font-weight: 700 !important; }
.badge-hot {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(39,174,96,0.14); border: 2px solid #27ae60;
    border-radius: 10px; padding: 10px 20px;
    font-size: 1.1rem; font-weight: 800; color: #27ae60;
}
.badge-slow {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(52,152,219,0.12); border: 2px solid #3498db;
    border-radius: 10px; padding: 10px 20px;
    font-size: 1.1rem; font-weight: 800; color: #3498db;
}
.badge-normal {
    display: inline-flex; align-items: center; gap: 6px;
    background: rgba(255,255,255,0.05); border: 1px solid #555;
    border-radius: 10px; padding: 10px 20px;
    font-size: 1.1rem; font-weight: 700; color: #aaa;
}
.decay-box {
    background: rgba(231,76,60,0.10); border: 1px solid rgba(231,76,60,0.4);
    border-radius: 10px; padding: 14px 18px; margin: 10px 0;
}
</style>
""", unsafe_allow_html=True)

MARKETCHECK_KEY = os.environ.get("MARKETCHECK_API_KEY", "")
DEFAULT_ZIP     = "33838"
DEFAULT_RADIUS  = 100
HOLDING_RATE    = 45    # $ per day holding cost (floor plan / lot overhead)

# ── MDS fetch ─────────────────────────────────────────────────────────────────
@st.cache_data(ttl=300, show_spinner=False)
def fetch_mds(make: str, model: str, year: int, miles: int, zip_code: str, vin: str = "") -> dict:
    if not MARKETCHECK_KEY:
        return {"mds": None, "error": "MARKETCHECK_API_KEY not set"}
    try:
        params = {
            "api_key": MARKETCHECK_KEY,
            "car_type": "used",
            "zip":     zip_code,
            "radius":  DEFAULT_RADIUS,
        }
        if vin:
            params["vin"] = vin
        else:
            params["make"]  = make
            params["model"] = model
            params["year"]  = year
            params["miles"] = miles

        r = requests.get(
            "https://mc-api.marketcheck.com/v2/mds/car",
            params=params, timeout=10,
        )
        if r.status_code == 429:
            return {"mds": None, "error": "Rate limit (429) — try again in a moment"}
        r.raise_for_status()
        data = r.json()
        mds  = data.get("mds") or data.get("market_days_supply") or data.get("days_supply")
        return {"mds": mds, "raw": data, "error": None}
    except Exception as e:
        return {"mds": None, "error": str(e)}


def velocity_tier(mds) -> tuple[str, float, str, str]:
    """Returns (tier, multiplier, badge_class, emoji)."""
    if mds is None:
        return "unknown", 1.0, "badge-normal", "❓"
    if mds < 30:
        return "hot",    1.05, "badge-hot",  "🔥"
    if mds > 60:
        return "slow",   0.90, "badge-slow", "🧊"
    return "normal", 1.0, "badge-normal", "⚡"


# ── SIDEBAR ───────────────────────────────────────────────────────────────────
with st.sidebar:
    st.markdown("## 🔍 Vehicle Input")

    vin      = st.text_input("VIN (optional — fastest lookup)", value="", placeholder="1HGBH41JXMN109186")
    st.caption("— or —")
    make     = st.text_input("Make",  value="Toyota")
    model    = st.text_input("Model", value="Camry")
    year     = st.number_input("Year",    min_value=1970, max_value=2026, value=2018, step=1)
    miles    = st.number_input("Mileage", min_value=0, max_value=500_000, value=72_000, step=1_000)

    st.divider()

    zip_code     = st.text_input("Dealer Zip Code", value=DEFAULT_ZIP)
    retail_exit  = st.slider("Retail Exit / Market Value ($)", 2_000, 100_000, 16_000, 500, format="$%d")
    buy_price    = st.slider("Your Offer / Ask Price ($)",     0,     50_000,  9_500,  500, format="$%d")

    st.divider()
    run_btn = st.button("🚀 Run Velocity Check", use_container_width=True, type="primary")

    if run_btn:
        st.cache_data.clear()

# ── Fetch MDS ─────────────────────────────────────────────────────────────────
with st.spinner("Querying MarketCheck Market Days Supply…"):
    result = fetch_mds(make, model, int(year), int(miles), zip_code, vin=vin)

mds             = result.get("mds")
fetch_error     = result.get("error")
tier, mult, badge_cls, emoji = velocity_tier(mds)

# ── Core calculations ─────────────────────────────────────────────────────────
holding_cost        = int(mds * HOLDING_RATE) if mds else 0
adjusted_retail     = max(retail_exit - holding_cost, 1_000)
sniper_base         = retail_exit * 0.70
sniper_adjusted     = adjusted_retail * 0.70 * mult      # velocity multiplier applied
landed_cost         = buy_price + 250                    # $250 logistics
hits_sniper         = buy_price <= sniper_adjusted
headroom            = sniper_adjusted - buy_price

mds_display = f"{mds:.0f}" if mds else "N/A"
tier_labels = {
    "hot":    f"🔥 High Velocity — {mds_display} Day Turn",
    "slow":   f"🧊 Slow Mover — {mds_display} Day Turn",
    "normal": f"⚡ Normal Market — {mds_display} Day Turn",
    "unknown":"❓ Market Days Supply unavailable",
}

# ── Header ────────────────────────────────────────────────────────────────────
st.markdown("# 📡 Regional Velocity Engine")
st.caption(f"Market Days Supply · 100-mile radius from {zip_code} · Powered by MarketCheck")

col_badge, col_verdict = st.columns([2, 3])
with col_badge:
    st.markdown(f'<div class="{badge_cls}">{emoji}&nbsp;{tier_labels[tier]}</div>',
                unsafe_allow_html=True)
with col_verdict:
    if mds and not fetch_error:
        if hits_sniper:
            st.success(f"✅ SNIPE IT  —  Offer ${buy_price:,.0f} ≤ Adjusted Sniper ${sniper_adjusted:,.0f}  (${headroom:,.0f} headroom)")
        else:
            st.error(f"⚠️ PASS  —  Offer ${buy_price:,.0f} exceeds Adjusted Sniper ${sniper_adjusted:,.0f}  (${abs(headroom):,.0f} over)")
    elif fetch_error:
        st.warning(f"MarketCheck: {fetch_error}")
        if not MARKETCHECK_KEY:
            st.info("Add MARKETCHECK_API_KEY secret to enable live MDS data.")

st.divider()

# ── Metric Row ────────────────────────────────────────────────────────────────
m1, m2, m3, m4, m5, m6 = st.columns(6)
m1.metric("Market Days Supply",  mds_display, help="Avg days a similar car sits before selling")
m2.metric("Velocity Multiplier", f"×{mult:.2f}",
          "+5% hot" if mult > 1 else "−10% slow" if mult < 1 else "neutral",
          delta_color="normal" if mult >= 1 else "inverse")
m3.metric("Projected Holding Cost", f"−${holding_cost:,.0f}",
          f"MDS × ${HOLDING_RATE}/day", delta_color="inverse")
m4.metric("Adjusted Retail",  f"${adjusted_retail:,.0f}",
          f"After {holding_cost:,.0f} decay")
m5.metric("Sniper Offer (adj.)", f"${sniper_adjusted:,.0f}",
          "70% × adj.retail × velocity")
m6.metric("Your Ask / Offer",  f"${buy_price:,.0f}",
          f"{'✅ Under' if hits_sniper else '⚠️ Over'} sniper",
          delta_color="normal" if hits_sniper else "inverse")

st.divider()

# ── Live Decay Predictor ──────────────────────────────────────────────────────
st.markdown("### 📉 Live Decay Predictor")

if mds:
    col_l, col_r = st.columns(2)

    with col_l:
        st.markdown(f"""
<div class="decay-box">
  <div style="font-size:0.75rem;color:#aaa;text-transform:uppercase;letter-spacing:.08em">Projected Holding Cost</div>
  <div style="font-size:2rem;font-weight:800;color:#e74c3c">−${holding_cost:,.0f}</div>
  <div style="font-size:0.82rem;color:#bbb;margin-top:4px">
    {mds_display} days × ${HOLDING_RATE}/day floor plan / lot overhead
  </div>
  <div style="font-size:0.78rem;color:#888;margin-top:6px">
    Retail ${retail_exit:,.0f} − Decay ${holding_cost:,.0f} = Adjusted Retail <b style="color:#f1c40f">${adjusted_retail:,.0f}</b>
  </div>
</div>
""", unsafe_allow_html=True)

    with col_r:
        # Decay timeline chart — holding cost compounds each week
        days_range = list(range(0, int(mds * 1.5) + 1, 5)) or list(range(0, 90, 5))
        decay_vals = [retail_exit - (d * HOLDING_RATE) for d in days_range]
        sniper_vals = [v * 0.70 for v in decay_vals]

        fig_decay = go.Figure()
        fig_decay.add_trace(go.Scatter(
            x=days_range, y=decay_vals,
            name="Adjusted Retail (decays daily)",
            line=dict(color="#f1c40f", width=2.5),
            mode="lines",
        ))
        fig_decay.add_trace(go.Scatter(
            x=days_range, y=sniper_vals,
            name="70% Sniper Line (also decaying)",
            line=dict(color="#e74c3c", width=2, dash="dash"),
            mode="lines",
        ))
        fig_decay.add_vline(
            x=mds, line_dash="dot", line_color="#27ae60", line_width=2,
            annotation_text=f"  MDS: {mds_display}d",
            annotation_font_color="#27ae60",
        )
        fig_decay.add_hline(
            y=buy_price, line_dash="dash", line_color="#3498db", line_width=1.5,
            annotation_text=f"  Your Ask: ${buy_price:,.0f}",
            annotation_font_color="#3498db",
        )

        fig_decay.update_layout(
            paper_bgcolor="#0f0f1a", plot_bgcolor="#141428",
            font=dict(color="#f0f0f0"),
            height=260,
            margin=dict(l=50, r=20, t=20, b=50),
            xaxis=dict(title="Days on Lot", gridcolor="#2a2a4a", tickfont=dict(size=10)),
            yaxis=dict(title="Value ($)", gridcolor="#2a2a4a", tickformat="$,.0f", tickfont=dict(size=10)),
            legend=dict(bgcolor="rgba(0,0,0,0.4)", font=dict(size=10), x=0, y=1),
            hovermode="x unified",
        )
        st.plotly_chart(fig_decay, width="stretch")
else:
    st.info("MDS data unavailable — enter vehicle info and run the check to see decay projections.")

st.divider()

# ── Velocity Gauge ─────────────────────────────────────────────────────────────
st.markdown("### 🎯 Velocity Gauge")

gauge_val  = min(float(mds or 45), 120)
gauge_color = "#27ae60" if tier == "hot" else "#3498db" if tier == "slow" else "#f1c40f"

fig_gauge = go.Figure(go.Indicator(
    mode  = "gauge+number+delta",
    value = gauge_val,
    title = {"text": "Market Days Supply", "font": {"color": "#f0f0f0", "size": 14}},
    number= {"suffix": " days", "font": {"color": gauge_color, "size": 28}},
    delta = {
        "reference": 45,
        "increasing": {"color": "#e74c3c"},
        "decreasing": {"color": "#27ae60"},
    },
    gauge = {
        "axis": {"range": [0, 120], "tickcolor": "#888", "tickwidth": 1,
                 "tickfont": {"color": "#888"}, "tickvals": [0, 30, 60, 90, 120]},
        "bar":  {"color": gauge_color, "thickness": 0.25},
        "bgcolor": "#141428",
        "borderwidth": 0,
        "steps": [
            {"range": [0,  30], "color": "rgba(39,174,96,0.18)"},
            {"range": [30, 60], "color": "rgba(241,196,15,0.12)"},
            {"range": [60,120], "color": "rgba(52,152,219,0.18)"},
        ],
        "threshold": {
            "line": {"color": "#e74c3c", "width": 3},
            "thickness": 0.8,
            "value": 60,
        },
    },
))
fig_gauge.update_layout(
    paper_bgcolor="#0f0f1a",
    font=dict(color="#f0f0f0"),
    height=280,
    margin=dict(l=20, r=20, t=40, b=20),
)

col_g1, col_g2 = st.columns([2, 3])
with col_g1:
    st.plotly_chart(fig_gauge, width="stretch")
with col_g2:
    st.markdown("#### Velocity Logic")
    st.markdown(f"""
| Zone | MDS Range | Multiplier | Strategy |
|---|---|---|---|
| 🔥 Hot | < 30 days | ×1.05 | Bid up to 5% higher — cars move fast |
| ⚡ Normal | 30–60 days | ×1.00 | Standard 70% sniper rule |
| 🧊 Slow | > 60 days | ×0.90 | Bid 10% lower — holding cost risk |

**This deal:**
- MDS: **{mds_display} days**
- Multiplier: **×{mult:.2f}**
- Base Sniper: **${sniper_base:,.0f}** (70% of retail ${retail_exit:,.0f})
- After Decay: **${adjusted_retail * 0.70:,.0f}** (retail adjusted for {holding_cost:,.0f} holding cost)
- **Adjusted Sniper Offer: ${sniper_adjusted:,.0f}**
""")
    if mds and mds < 30:
        st.success("🔥 This is a hot market. Cars like this turn fast — you have pricing power.")
    elif mds and mds > 60:
        st.warning("🧊 Slow market. Every extra day on the lot costs you $45. Bid lower.")
    else:
        st.info("⚡ Balanced market. Standard sniper rules apply.")

st.divider()

# ── Full breakdown table ───────────────────────────────────────────────────────
with st.expander("📋 Full Calculation Breakdown"):
    st.markdown(f"""
| Step | Formula | Result |
|---|---|---|
| Retail Exit | (input) | ${retail_exit:,.0f} |
| Market Days Supply | MarketCheck API | {mds_display} days |
| Projected Holding Cost | MDS × ${HOLDING_RATE}/day | −${holding_cost:,.0f} |
| Adjusted Retail | Retail − Holding Cost | ${adjusted_retail:,.0f} |
| Base Sniper (70%) | Adjusted Retail × 0.70 | ${adjusted_retail * 0.70:,.0f} |
| Velocity Multiplier | {tier.upper()} tier (MDS {mds_display}) | ×{mult:.2f} |
| **Final Sniper Offer** | Base × Multiplier | **${sniper_adjusted:,.0f}** |
| Your Ask / Offer | (input) | ${buy_price:,.0f} |
| **Verdict** | Ask vs Sniper | **{'✅ SNIPE IT' if hits_sniper else '⚠️ PASS / RE-NEGOTIATE'}** |
""")

st.divider()
st.caption(f"FLCarbuys · Regional Velocity Engine · Formula: Sniper = (Retail − MDS×$45) × 0.70 × velocity_multiplier")

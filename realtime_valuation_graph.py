import streamlit as st
import plotly.graph_objects as go
import numpy as np

st.set_page_config(
    page_title="FLCarbuys — Realtime Valuation Graph",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown("""
<style>
body, .stApp { background-color: #0f0f1a; color: #f0f0f0; }
.stSlider > div { color: #f0f0f0; }
.stCheckbox label { color: #ccc; font-size: 0.88rem; }
[data-testid="stSidebar"] { background-color: #141428; border-right: 1px solid #2a2a4a; }
.block-container { padding-top: 1.5rem; }
.stMetric label { font-size: 0.75rem !important; color: #aaa !important; }
.stMetric [data-testid="stMetricValue"] { font-size: 1.4rem !important; font-weight: 700 !important; }
hr { border-color: #2a2a4a !important; }
</style>
""", unsafe_allow_html=True)

LOGISTICS = 250

# ── SIDEBAR CONTROLS ──────────────────────────────────────────────────────────
with st.sidebar:
    st.markdown("## ⚙️ Deal Inputs")

    buy_price = st.slider(
        "Buy Price ($)",
        min_value=0, max_value=50000, value=8000, step=500,
        format="$%d",
    )

    recon_slider = st.slider(
        "Estimated Recon ($)",
        min_value=0, max_value=5000, value=1000, step=100,
        format="$%d",
    )

    retail_exit = st.slider(
        "Retail Exit / Market Value ($)",
        min_value=2000, max_value=100000, value=18000, step=500,
        format="$%d",
    )

    st.divider()

    st.markdown("## 🔧 Condition Checklist")
    st.caption("Tap items — recon updates live")

    CHECKLIST = [
        ("Mechanical Issues",     800),
        ("Paint / Body Damage",   600),
        ("Interior Damage",       500),
        ("Needs Tires",           400),
        ("Title Issues",        1_200),
        ("Missing Parts",         350),
        ("AC / Heat Repair",      600),
        ("Transmission Issues", 1_500),
    ]

    checklist_total = 0
    for label, cost in CHECKLIST:
        if st.checkbox(f"{label}  (+${cost:,})", key=label):
            checklist_total += cost

    st.divider()
    st.caption(f"**Checklist adds:** ${checklist_total:,}")

# ── CALCULATIONS ──────────────────────────────────────────────────────────────
recon        = recon_slider + checklist_total
landed_cost  = buy_price + recon + LOGISTICS
sniper_target = 0.7 * retail_exit
margin_pct   = (landed_cost / retail_exit * 100) if retail_exit > 0 else 0
profit       = retail_exit - landed_cost

# ── VERDICT BANNER ────────────────────────────────────────────────────────────
if landed_cost < sniper_target:
    verdict_text  = "✅ SNIPE IT"
    verdict_color = "#27ae60"
    verdict_bg    = "rgba(39,174,96,0.15)"
    verdict_border = "#27ae60"
else:
    verdict_text  = "⚠️ RISK DETECTED — RE-NEGOTIATE"
    verdict_color = "#e74c3c"
    verdict_bg    = "rgba(231,76,60,0.15)"
    verdict_border = "#e74c3c"

st.markdown(f"""
<div style="
    background:{verdict_bg};
    border: 2px solid {verdict_border};
    border-radius: 12px;
    padding: 14px 24px;
    font-size: 1.55rem;
    font-weight: 800;
    color: {verdict_color};
    text-align: center;
    letter-spacing: 0.04em;
    margin-bottom: 12px;
">
    {verdict_text}
</div>
""", unsafe_allow_html=True)

# ── METRIC ROW ────────────────────────────────────────────────────────────────
c1, c2, c3, c4, c5 = st.columns(5)
c1.metric("Buy Price",    f"${buy_price:,.0f}")
c2.metric("Total Recon",  f"${recon:,.0f}")
c3.metric("Landed Cost",  f"${landed_cost:,.0f}")
c4.metric("Margin %",     f"{margin_pct:.1f}%")
c5.metric("Profit Spread",
          f"${profit:,.0f}",
          delta=f"${profit:,.0f}" if profit > 0 else f"${profit:,.0f}",
          delta_color="normal" if profit > 0 else "inverse")

st.divider()

# ── TRIPLE-LINE GRAPH ─────────────────────────────────────────────────────────
x_max = max(retail_exit * 1.6, 40000)
x = np.linspace(0, x_max, 600)

retail_line  = x                      # Line C — 100% Retail Reality
sniper_line  = 0.70 * x               # Line B — 70% Sniper Target
landed_line  = np.full_like(x, landed_cost)  # Line A — flat Landed Cost

fig = go.Figure()

# ── Profit Zone fill (between Landed Cost and Retail Reality) ─────────────────
# Only shade where Retail > Landed (actual profit zone)
mask = x >= landed_cost
x_shade   = x[mask]
top_shade = x_shade
bot_shade = np.full_like(x_shade, landed_cost)

if len(x_shade) > 1:
    fig.add_trace(go.Scatter(
        x     = np.concatenate([x_shade, x_shade[::-1]]),
        y     = np.concatenate([top_shade, bot_shade[::-1]]),
        fill  = "toself",
        fillcolor = "rgba(39,174,96,0.13)",
        line  = dict(color="rgba(0,0,0,0)"),
        name  = "Profit Zone",
        hoverinfo = "skip",
        showlegend = True,
    ))

# ── Line C — Retail Reality (Green solid) ─────────────────────────────────────
fig.add_trace(go.Scatter(
    x    = x,
    y    = retail_line,
    name = "🟢 Line C — Retail Reality (100%)",
    line = dict(color="#27ae60", width=3),
    hovertemplate = "Exit: $%{x:,.0f} → Retail: $%{y:,.0f}<extra></extra>",
))

# ── Line B — 70% Sniper Target (Gold dashed) ──────────────────────────────────
fig.add_trace(go.Scatter(
    x    = x,
    y    = sniper_line,
    name = "🟡 Line B — Sniper Target (70%)",
    line = dict(color="#f1c40f", width=3, dash="dash"),
    hovertemplate = "Exit: $%{x:,.0f} → Sniper: $%{y:,.0f}<extra></extra>",
))

# ── Line A — Landed Cost (Red) ────────────────────────────────────────────────
fig.add_trace(go.Scatter(
    x    = x,
    y    = landed_line,
    name = f"🔴 Line A — Landed Cost (${landed_cost:,.0f})",
    line = dict(color="#e74c3c", width=3),
    hovertemplate = f"Landed Cost: ${landed_cost:,.0f}<extra></extra>",
))

# ── Vertical dotted cursor at Retail Exit price ────────────────────────────────
fig.add_vline(
    x              = retail_exit,
    line_dash      = "dot",
    line_color     = "rgba(255,255,255,0.4)",
    line_width     = 1.5,
    annotation_text = f"  ${retail_exit:,.0f}",
    annotation_position = "top right",
    annotation_font_color = "rgba(255,255,255,0.7)",
    annotation_font_size  = 12,
)

# ── Intersection dot (current deal position on the graph) ─────────────────────
fig.add_trace(go.Scatter(
    x    = [retail_exit],
    y    = [landed_cost],
    mode = "markers",
    name = "Current Position",
    marker = dict(color=verdict_color, size=14, symbol="circle",
                  line=dict(color="white", width=2)),
    hovertemplate = (
        f"Retail Exit: ${retail_exit:,.0f}<br>"
        f"Landed Cost: ${landed_cost:,.0f}<br>"
        f"Profit: ${profit:,.0f}<br>"
        f"Margin: {margin_pct:.1f}%<extra></extra>"
    ),
))

fig.update_layout(
    title = dict(
        text = "Triple-Line Profit Zone — Landed Cost vs Sniper Target vs Retail Reality",
        font = dict(size=16, color="#f0f0f0"),
        x    = 0.01,
    ),
    xaxis = dict(
        title       = "Retail Exit Price",
        tickformat  = "$,.0f",
        gridcolor   = "rgba(255,255,255,0.07)",
        zerolinecolor = "rgba(255,255,255,0.15)",
        color       = "#aaa",
        title_font  = dict(color="#ccc"),
    ),
    yaxis = dict(
        title       = "Dollar Value",
        tickformat  = "$,.0f",
        gridcolor   = "rgba(255,255,255,0.07)",
        zerolinecolor = "rgba(255,255,255,0.15)",
        color       = "#aaa",
        title_font  = dict(color="#ccc"),
    ),
    legend = dict(
        orientation = "h",
        yanchor     = "bottom",
        y           = 1.02,
        xanchor     = "right",
        x           = 1,
        font        = dict(color="#ccc", size=12),
        bgcolor     = "rgba(0,0,0,0.3)",
    ),
    plot_bgcolor  = "#141428",
    paper_bgcolor = "#0f0f1a",
    font          = dict(color="#f0f0f0"),
    height        = 520,
    hovermode     = "x unified",
    margin        = dict(l=60, r=20, t=60, b=60),
)

st.plotly_chart(fig, width="stretch")

# ── DEAL BREAKDOWN EXPANDER ────────────────────────────────────────────────────
with st.expander("📊 Full Deal Breakdown", expanded=True):
    col_l, col_r = st.columns(2)

    with col_l:
        st.markdown("**Cost Stack**")
        rows = [
            ("Buy Price",          f"${buy_price:,.0f}"),
            ("Recon (manual slider)", f"${recon_slider:,.0f}"),
            ("Checklist add-ons",  f"${checklist_total:,.0f}"),
            ("Logistics (fixed)",  "$250"),
            ("**Landed Cost**",    f"**${landed_cost:,.0f}**"),
        ]
        for label, val in rows:
            c_a, c_b = st.columns([3, 2])
            c_a.markdown(label)
            c_b.markdown(val)
        if checklist_total > 0:
            st.caption("Checklist items active: " +
                       ", ".join(lbl for lbl, _ in CHECKLIST
                                 if st.session_state.get(lbl, False)))

    with col_r:
        st.markdown("**Valuation Targets**")
        rows2 = [
            ("Retail Exit (market)",   f"${retail_exit:,.0f}"),
            ("Sniper Target (70%)",    f"${sniper_target:,.0f}"),
            ("Profit Spread",          f"${profit:,.0f}"),
            ("Margin %",               f"{margin_pct:.1f}%"),
            ("**Deal Verdict**",       f"**{verdict_text}**"),
        ]
        for label, val in rows2:
            c_a, c_b = st.columns([3, 2])
            c_a.markdown(label)
            c_b.markdown(val)

st.caption("FLCarbuys · Dealer Command · Realtime Valuation Graph · Built with Plotly + Streamlit")

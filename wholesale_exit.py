import streamlit as st
import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

st.set_page_config(
    page_title="FLCarbuys — D2D Wholesale Exit",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown("""
<style>
body, .stApp { background-color: #0f0f1a; color: #f0f0f0; }
[data-testid="stSidebar"] { background-color: #141428; border-right: 1px solid #2a2a4a; }
.block-container { padding-top: 1.5rem; }
hr { border-color: #2a2a4a !important; }
.stCheckbox label { font-size: 0.85rem; }
.locked-card {
    background: rgba(39,174,96,0.12);
    border: 2px solid #27ae60;
    border-radius: 12px;
    padding: 16px 20px;
    margin: 8px 0;
}
.pending-card {
    background: rgba(241,196,15,0.10);
    border: 1px solid rgba(241,196,15,0.4);
    border-radius: 10px;
    padding: 12px 16px;
    margin: 6px 0;
}
.dealer-card {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 10px;
    padding: 12px 16px;
    margin: 6px 0;
}
</style>
""", unsafe_allow_html=True)

NETWORK_FILE  = Path("dealer_network.json")
BLAST_LOG     = Path("blast_log.json")
LOGISTICS_FEE = 250

# ── Helpers ───────────────────────────────────────────────────────────────────

def load_dealers() -> dict:
    if NETWORK_FILE.exists():
        return json.loads(NETWORK_FILE.read_text())
    return {"dealers": [], "tag_categories": []}


def save_dealers(data: dict):
    NETWORK_FILE.write_text(json.dumps(data, indent=2))


def load_blast_log() -> list:
    if BLAST_LOG.exists():
        try:
            return json.loads(BLAST_LOG.read_text()).get("blasts", [])
        except Exception:
            return []
    return []


def save_blast_log(blasts: list):
    BLAST_LOG.write_text(json.dumps({"blasts": blasts}, indent=2))


def get_twilio_client():
    sid   = os.environ.get("TWILIO_ACCOUNT_SID", "")
    token = os.environ.get("TWILIO_AUTH_TOKEN", "")
    if not sid or not token:
        return None
    from twilio.rest import Client
    return Client(sid, token)


def get_twilio_from():
    return os.environ.get("TWILIO_PHONE_NUMBER", "")


def infer_tags(year: int, make: str, model: str, price: float, mileage: int) -> list[str]:
    """Guess relevant wholesale tags from vehicle info."""
    tags: set[str] = set()
    make_l  = make.lower()
    model_l = model.lower()

    truck_makes  = {"ford", "chevrolet", "chevy", "gmc", "ram", "dodge", "toyota", "nissan"}
    truck_models = {"f-150", "f150", "f-250", "f250", "silverado", "sierra", "tacoma", "tundra",
                    "ram", "ranger", "colorado", "frontier", "ridgeline", "canyon", "titan"}
    suv_models   = {"explorer", "expedition", "tahoe", "suburban", "yukon", "navigator",
                    "highlander", "4runner", "pilot", "pathfinder", "murano", "cx-5", "cx5",
                    "rav4", "cr-v", "crv", "escape", "equinox", "traverse", "durango",
                    "grand cherokee", "wrangler", "bronco", "blazer"}
    japanese     = {"toyota", "honda", "mazda", "nissan", "subaru", "mitsubishi", "lexus",
                    "infiniti", "acura"}
    euro         = {"bmw", "mercedes", "mercedes-benz", "audi", "volkswagen", "vw",
                    "volvo", "porsche", "jaguar", "land rover", "mini", "fiat", "alfa romeo"}
    muscle       = {"mustang", "camaro", "challenger", "charger", "corvette", "firebird",
                    "trans am", "shelby", "hellcat", "demon"}
    hybrid_kw    = {"prius", "hybrid", "plug-in", "phev", "ioniq", "leaf", "tesla",
                    "insight", "fusion hybrid", "accord hybrid", "rav4 hybrid"}
    minivan_kw   = {"sienna", "odyssey", "caravan", "pacifica", "quest", "sedona", "carnival",
                    "minivan", "van"}

    if any(t in model_l for t in truck_models) or (make_l in truck_makes and "truck" in model_l):
        tags.add("Trucks")
    if any(s in model_l for s in suv_models):
        tags.add("SUVs")
    if make_l in japanese:
        tags.add("Japanese Sedans")
    if make_l in euro:
        tags.add("European")
        if "bmw" in make_l:    tags.add("BMW")
        if "mercedes" in make_l: tags.add("Mercedes")
        if "audi" in make_l:   tags.add("Audi")
    if any(m in model_l for m in muscle):
        tags.add("American Muscle")
    if any(h in model_l for h in hybrid_kw):
        tags.add("Hybrids")
    if any(v in model_l for v in minivan_kw):
        tags.add("Minivans")
        tags.add("Family Cars")
    if price < 5000:
        tags.add("Budget < $5k")
    if mileage > 100_000:
        tags.add("High Mileage")
    elif mileage < 60_000:
        tags.add("Low Mileage")
    if year <= 1999:
        tags.add("Classic")
        tags.add("Collector")
    if "4x4" in model_l or "4wd" in model_l or "awd" in model_l:
        tags.add("4x4")
    if "luxury" in model_l or make_l in {"lexus", "infiniti", "cadillac", "lincoln", "acura", "genesis"}:
        tags.add("Luxury")

    return sorted(tags)


def match_dealers(dealers: list, car_tags: list[str]) -> list:
    matched = []
    for d in dealers:
        if not d.get("active", True):
            continue
        d_tags = set(d.get("tags", []))
        overlap = d_tags & set(car_tags)
        if overlap:
            matched.append({**d, "matched_tags": sorted(overlap)})
    return matched


def build_sms(year, make, model, mileage, wholesale_price) -> str:
    return (
        f"D2D Alert: {year} {make} {model} available. "
        f"{mileage:,} miles. "
        f"Est. Wholesale Exit: ${wholesale_price:,.0f}. "
        f"Text YES to lock it in."
    )


def send_blast(client, from_num: str, dealers: list, message: str) -> list[dict]:
    results = []
    for d in dealers:
        to_num = d.get("phone", "")
        if not to_num:
            results.append({"dealer_id": d["id"], "status": "no_phone", "sid": None})
            continue
        try:
            msg = client.messages.create(body=message, from_=from_num, to=to_num)
            results.append({"dealer_id": d["id"], "dealer_name": d["name"],
                            "phone": to_num, "sid": msg.sid, "status": "sent"})
        except Exception as e:
            results.append({"dealer_id": d["id"], "dealer_name": d["name"],
                            "phone": to_num, "sid": None, "status": f"error: {e}"})
    return results


def check_for_yes_replies(client, blast: dict) -> list[dict]:
    """Poll Twilio inbox for YES replies from dealers in this blast."""
    if not client:
        return []

    dealer_phones = {r["phone"]: r["dealer_id"]
                     for r in blast.get("recipients", [])
                     if r.get("phone")}
    blast_time_str = blast.get("timestamp", "")
    try:
        blast_dt = datetime.fromisoformat(blast_time_str)
    except Exception:
        blast_dt = None

    yes_replies = []
    try:
        messages = client.messages.list(to=get_twilio_from(), limit=100)
        for msg in messages:
            if blast_dt:
                sent_ts = msg.date_sent
                if sent_ts and sent_ts.replace(tzinfo=timezone.utc) < blast_dt.replace(tzinfo=timezone.utc):
                    continue
            sender = msg.from_
            body   = (msg.body or "").strip().upper()
            if sender in dealer_phones and body in {"YES", "YES.", "YES!"}:
                yes_replies.append({
                    "phone":      sender,
                    "dealer_id":  dealer_phones[sender],
                    "message":    msg.body,
                    "timestamp":  msg.date_sent.isoformat() if msg.date_sent else "",
                })
    except Exception as e:
        st.warning(f"Twilio reply check failed: {e}")

    return yes_replies


# ── State init ────────────────────────────────────────────────────────────────
if "active_blast_id" not in st.session_state:
    st.session_state.active_blast_id = None
if "preview_msg" not in st.session_state:
    st.session_state.preview_msg = ""

network = load_dealers()
dealers = network.get("dealers", [])
tags_all = network.get("tag_categories", [])
blasts   = load_blast_log()

# ── SIDEBAR — Dealer Network Manager ─────────────────────────────────────────
with st.sidebar:
    st.markdown("## 🏢 Dealer Network")
    st.caption(f"{sum(1 for d in dealers if d.get('active', True))} active dealers")

    for d in dealers:
        if not d.get("active", True):
            continue
        tag_str = ", ".join(d.get("tags", [])[:3])
        if len(d.get("tags", [])) > 3:
            tag_str += f" +{len(d['tags'])-3}"
        st.markdown(f"""
<div class="dealer-card">
  <b style="color:#f1c40f">{d['name']}</b> — {d['business']}<br/>
  <span style="font-size:0.75rem;color:#aaa">📱 {d['phone']}</span><br/>
  <span style="font-size:0.7rem;color:#888">{tag_str}</span>
</div>""", unsafe_allow_html=True)

    st.divider()
    with st.expander("➕ Add New Dealer"):
        n_name = st.text_input("Name", key="new_name")
        n_biz  = st.text_input("Business", key="new_biz")
        n_phone = st.text_input("Phone (+1...)", key="new_phone")
        n_tags = st.multiselect("Target Inventory Tags", tags_all, key="new_tags")
        n_notes = st.text_area("Notes", key="new_notes", height=60)
        if st.button("💾 Save Dealer", key="save_dealer"):
            if n_name and n_phone:
                new_d = {
                    "id":       f"D{len(dealers)+1:03d}",
                    "name":     n_name,
                    "business": n_biz,
                    "phone":    n_phone,
                    "tags":     n_tags,
                    "notes":    n_notes,
                    "active":   True,
                }
                network["dealers"].append(new_d)
                save_dealers(network)
                st.success(f"Dealer {n_name} added!")
                st.rerun()
            else:
                st.error("Name and phone required.")

# ── MAIN PANEL ────────────────────────────────────────────────────────────────
st.markdown("# 📡 D2D Wholesale Exit Engine")
st.caption("Find a deal → Hit the 70% Sniper Rule → Ping your wholesale network → Lock it in.")

st.divider()

# ── Deal Input ────────────────────────────────────────────────────────────────
st.markdown("## 🚗 Lead Details")

col1, col2, col3 = st.columns(3)
with col1:
    year      = st.number_input("Year", min_value=1950, max_value=2025, value=2015, step=1)
    make      = st.text_input("Make", value="Toyota")
    model     = st.text_input("Model", value="Camry")

with col2:
    mileage   = st.number_input("Mileage", min_value=0, max_value=500_000, value=85_000, step=1_000)
    buy_price = st.slider("Buy Price ($)", 0, 50_000, 7_000, step=500, format="$%d")
    recon     = st.slider("Estimated Recon ($)", 0, 5_000, 800, step=100, format="$%d")

with col3:
    retail_exit     = st.slider("Retail Exit / Market Value ($)", 2_000, 80_000, 14_000, step=500, format="$%d")
    wholesale_price = st.slider("Wholesale Exit ($)", 2_000, 60_000,
                                 int(retail_exit * 0.73), step=250, format="$%d")
    st.caption("💡 Default = Retail × 73% (Black Book Rough)")

# ── Calculations ──────────────────────────────────────────────────────────────
landed_cost    = buy_price + recon + LOGISTICS_FEE
sniper_target  = retail_exit * 0.70
hits_sniper    = landed_cost < sniper_target
margin_pct     = (landed_cost / retail_exit * 100) if retail_exit > 0 else 0
est_profit     = wholesale_price - landed_cost

# ── Metric Row ────────────────────────────────────────────────────────────────
m1, m2, m3, m4, m5 = st.columns(5)
m1.metric("Landed Cost",    f"${landed_cost:,.0f}")
m2.metric("Sniper Target",  f"${sniper_target:,.0f}", help="70% of Retail Exit")
m3.metric("Wholesale Exit", f"${wholesale_price:,.0f}")
m4.metric("Est. Profit",    f"${est_profit:,.0f}",
          delta=f"${est_profit:,.0f}" if est_profit > 0 else None,
          delta_color="normal" if est_profit > 0 else "inverse")
m5.metric("Margin %",       f"{margin_pct:.1f}%")

st.divider()

# ── Sniper Verdict ────────────────────────────────────────────────────────────
if hits_sniper:
    st.markdown(f"""
<div style="background:rgba(39,174,96,0.15);border:2px solid #27ae60;border-radius:12px;
padding:14px 24px;font-size:1.3rem;font-weight:800;color:#27ae60;text-align:center;">
    ✅ SNIPER RULE HIT — Landed Cost ${landed_cost:,.0f} &lt; 70% Target ${sniper_target:,.0f}
</div>""", unsafe_allow_html=True)
else:
    gap = landed_cost - sniper_target
    st.markdown(f"""
<div style="background:rgba(231,76,60,0.12);border:2px solid #e74c3c;border-radius:12px;
padding:14px 24px;font-size:1.3rem;font-weight:800;color:#e74c3c;text-align:center;">
    ⚠️ BELOW SNIPER LINE — Re-negotiate or pass. ${gap:,.0f} over target.
</div>""", unsafe_allow_html=True)

st.divider()

# ── Auto-match dealers ────────────────────────────────────────────────────────
st.markdown("## 🎯 Matched Wholesalers")

car_tags     = infer_tags(year, make, model, wholesale_price, mileage)
matched      = match_dealers(dealers, car_tags)

if car_tags:
    st.caption(f"Auto-detected tags: " + " · ".join(f"`{t}`" for t in car_tags))
else:
    st.caption("No tags matched — all active dealers will receive the blast.")
    matched = [d for d in dealers if d.get("active", True)]

if not matched:
    st.warning("No dealers matched for this vehicle type. Check dealer tags in the sidebar.")
else:
    for d in matched:
        mt = ", ".join(d.get("matched_tags", d.get("tags", [])))
        st.markdown(f"""
<div class="dealer-card">
  <b style="color:#f1c40f">{d['name']}</b> — <span style="color:#aaa">{d['business']}</span>
  &nbsp;&nbsp;<span style="font-size:0.75rem;color:#888">{d['phone']}</span><br/>
  <span style="font-size:0.72rem;color:#27ae60">✓ Matched: {mt}</span>
</div>""", unsafe_allow_html=True)

st.divider()

# ── SMS Preview ───────────────────────────────────────────────────────────────
sms_body = build_sms(year, make, model, mileage, wholesale_price)
st.markdown("## 📱 SMS Preview")
st.markdown(f"""
<div style="background:#1a1a2e;border:1px solid #2a2a4a;border-radius:10px;
padding:14px 18px;font-family:monospace;font-size:0.92rem;color:#e0e0e0;
border-left:4px solid #f1c40f;">
{sms_body}
</div>""", unsafe_allow_html=True)
st.caption(f"Will be sent to {len(matched)} dealer(s)  ·  {len(sms_body)} chars")

st.divider()

# ── PING WHOLESALERS BUTTON ───────────────────────────────────────────────────
st.markdown("## 📡 Blast Controls")

twilio_ok     = bool(os.environ.get("TWILIO_ACCOUNT_SID") and os.environ.get("TWILIO_AUTH_TOKEN"))
twilio_client = get_twilio_client() if twilio_ok else None

if not hits_sniper:
    st.info("🔒 Ping Wholesalers is locked until this deal hits the 70% Sniper Rule.")

elif not twilio_ok:
    st.warning("⚠️ Twilio credentials not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER as secrets to enable SMS blasting.")
    if st.button("🧪 Simulate Blast (Demo Mode)", use_container_width=True):
        blast_id = str(uuid.uuid4())[:8]
        blast_rec = {
            "id":         blast_id,
            "timestamp":  datetime.now(timezone.utc).isoformat(),
            "lead":       {"year": year, "make": make, "model": model,
                           "mileage": mileage, "wholesale_price": wholesale_price,
                           "landed_cost": landed_cost},
            "recipients": [{"dealer_id": d["id"], "dealer_name": d["name"],
                            "phone": d["phone"], "sid": "DEMO-SID", "status": "demo"} for d in matched],
            "locked_by":  None,
            "status":     "pending",
        }
        blasts.insert(0, blast_rec)
        save_blast_log(blasts)
        st.session_state.active_blast_id = blast_id
        st.success(f"✅ Demo blast recorded for {len(matched)} dealers (no SMS sent)")
        st.rerun()

else:
    col_a, col_b = st.columns([3, 1])
    with col_a:
        if st.button(
            f"📡 PING WHOLESALERS  ({len(matched)} dealers)",
            use_container_width=True,
            type="primary",
            disabled=not matched,
        ):
            with st.spinner(f"Sending to {len(matched)} dealers via Twilio…"):
                from_num = get_twilio_from()
                results  = send_blast(twilio_client, from_num, matched, sms_body)

            sent_ok = [r for r in results if r.get("status") == "sent"]
            errors  = [r for r in results if "error" in str(r.get("status", ""))]

            blast_id  = str(uuid.uuid4())[:8]
            blast_rec = {
                "id":         blast_id,
                "timestamp":  datetime.now(timezone.utc).isoformat(),
                "lead":       {"year": year, "make": make, "model": model,
                               "mileage": mileage, "wholesale_price": wholesale_price,
                               "landed_cost": landed_cost},
                "recipients": results,
                "locked_by":  None,
                "status":     "pending",
            }
            blasts.insert(0, blast_rec)
            save_blast_log(blasts)
            st.session_state.active_blast_id = blast_id

            if sent_ok:
                st.success(f"✅ Blast sent to {len(sent_ok)} dealers!")
            if errors:
                st.error(f"{len(errors)} failed: " + "; ".join(r.get("status","") for r in errors))
            st.rerun()

    with col_b:
        st.markdown(f"<br/>", unsafe_allow_html=True)
        st.caption("Sends real SMS via Twilio")

st.divider()

# ── BLAST LOG & LOCK-IN TRACKER ───────────────────────────────────────────────
st.markdown("## 🔒 Blast Log & Lock-In Tracker")

if not blasts:
    st.info("No blasts sent yet. Hit the Sniper Rule and ping your network!")
else:
    for i, blast in enumerate(blasts[:10]):
        lead       = blast.get("lead", {})
        recipients = blast.get("recipients", [])
        locked_by  = blast.get("locked_by")
        status     = blast.get("status", "pending")
        ts         = blast.get("timestamp", "")[:19].replace("T", " ")

        label_color = "#27ae60" if locked_by else "#f1c40f"
        label_text  = f"🔒 LOCKED — {locked_by['dealer_name']}" if locked_by else "⏳ PENDING"

        with st.expander(
            f"{lead.get('year','')} {lead.get('make','')} {lead.get('model','')}  "
            f"· ${lead.get('wholesale_price',0):,.0f} wholesale  "
            f"· {ts}  ·  {label_text}",
            expanded=(i == 0),
        ):
            c1, c2 = st.columns(2)
            with c1:
                st.markdown(f"**Blast ID:** `{blast['id']}`")
                st.markdown(f"**Sent to:** {len(recipients)} dealers")
                st.markdown(f"**Landed Cost:** ${lead.get('landed_cost', 0):,.0f}")
                st.markdown(f"**Wholesale Exit:** ${lead.get('wholesale_price', 0):,.0f}")
                if locked_by:
                    net_profit = lead.get("wholesale_price", 0) - locked_by.get("confirmed_price", lead.get("wholesale_price", 0))
                    confirmed  = locked_by.get("confirmed_price", lead.get("wholesale_price", 0))
                    gross      = confirmed - lead.get("landed_cost", 0)
                    st.markdown(f"""
<div class="locked-card">
  <b style="color:#27ae60;font-size:1.05rem">🔒 LOCKED IN</b><br/>
  Dealer: <b>{locked_by['dealer_name']}</b><br/>
  Confirmed Buy: <b style="color:#27ae60">${confirmed:,.0f}</b><br/>
  Your Gross Profit: <b style="color:#27ae60">${gross:,.0f}</b>
</div>""", unsafe_allow_html=True)

            with c2:
                st.markdown("**Recipients:**")
                for r in recipients:
                    icon = "✅" if r.get("status") == "sent" else "🧪" if r.get("status") == "demo" else "❌"
                    st.markdown(f"{icon} {r.get('dealer_name','?')} — `{r.get('phone','')}`")

            if not locked_by:
                st.markdown("---")
                col_check, col_lock = st.columns([2, 3])

                with col_check:
                    if twilio_ok and st.button("🔄 Check for YES Replies",
                                               key=f"check_{blast['id']}",
                                               use_container_width=True):
                        with st.spinner("Checking Twilio inbox…"):
                            replies = check_for_yes_replies(twilio_client, blast)
                        if replies:
                            first = replies[0]
                            # Find dealer name
                            d_match = next((r for r in recipients if r.get("phone") == first["phone"]), {})
                            d_name  = d_match.get("dealer_name", first.get("dealer_id", "Unknown"))
                            st.success(f"🎉 YES received from {d_name}!")

                            # Auto-lock first reply
                            blast["locked_by"] = {
                                "dealer_id":       first["dealer_id"],
                                "dealer_name":     d_name,
                                "phone":           first["phone"],
                                "reply_timestamp": first["timestamp"],
                                "confirmed_price": lead.get("wholesale_price", 0),
                            }
                            blast["status"] = "locked"
                            save_blast_log(blasts)
                            st.rerun()
                        else:
                            st.info("No YES replies yet. Check back soon.")

                    elif not twilio_ok:
                        st.caption("(Live reply check requires Twilio)")

                with col_lock:
                    st.markdown("**Manual Lock-In:**")
                    lock_col1, lock_col2 = st.columns([2, 1])
                    with lock_col1:
                        dealer_options = [r.get("dealer_name", r.get("dealer_id", "?"))
                                          for r in recipients]
                        chosen = st.selectbox("Select dealer", dealer_options,
                                              key=f"lock_dealer_{blast['id']}",
                                              label_visibility="collapsed")
                        confirmed_buy = st.number_input(
                            "Confirmed buy price ($)",
                            min_value=0,
                            value=int(lead.get("wholesale_price", 0)),
                            step=250,
                            key=f"lock_price_{blast['id']}",
                            label_visibility="collapsed",
                            format="%d",
                        )
                    with lock_col2:
                        if st.button("🔒 Lock It In", key=f"manual_lock_{blast['id']}",
                                     use_container_width=True):
                            d_match = next((r for r in recipients
                                           if r.get("dealer_name") == chosen), {})
                            blast["locked_by"] = {
                                "dealer_id":       d_match.get("dealer_id", ""),
                                "dealer_name":     chosen,
                                "phone":           d_match.get("phone", ""),
                                "reply_timestamp": datetime.now(timezone.utc).isoformat(),
                                "confirmed_price": confirmed_buy,
                            }
                            blast["status"] = "locked"
                            save_blast_log(blasts)
                            gross = confirmed_buy - lead.get("landed_cost", 0)
                            st.success(f"🔒 Locked! Gross profit: ${gross:,.0f}")
                            st.rerun()

st.divider()
st.caption("FLCarbuys · D2D Wholesale Exit Engine · Powered by Twilio SMS + Streamlit")

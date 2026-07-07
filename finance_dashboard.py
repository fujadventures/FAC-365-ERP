"""
ERP Finance & LPO Dashboard — Streamlit
Single-file prototype with editable mock data.
All monetary values in AED.  Zero-state ready.
"""

import streamlit as st
import pandas as pd
import numpy as np
from datetime import datetime, date

# ──────────────────────────────────────────────
#  MOCK DATA — Edit this dictionary to hook up
#  your real database later.
# ──────────────────────────────────────────────
MOCK = {
    "budgets": [
        {"department": "Projects",   "allocated": 0, "used": 0, "remaining": 0},
        {"department": "HR",         "allocated": 0, "used": 0, "remaining": 0},
        {"department": "IT",         "allocated": 0, "used": 0, "remaining": 0},
        {"department": "Marketing",  "allocated": 0, "used": 0, "remaining": 0},
        {"department": "Operations", "allocated": 0, "used": 0, "remaining": 0},
        {"department": "Admin",      "allocated": 0, "used": 0, "remaining": 0},
    ],
    "lpos": [],  # list of dicts: id, supplier, description, date, dept, amount, status
    "activities": [],
    "petty_cash_balance": 0.0,
    "currency": "AED",
}

# ──────────────────────────────────────────────
#  HELPERS
# ──────────────────────────────────────────────
def fmt(n):
    """Format number as AED currency."""
    return f"AED {n:,.2f}"

def status_color(s):
    palette = {
        "Draft": "#6B7280", "Manager Approval": "#C98A1B",
        "Finance Approval": "#C98A1B", "Approved": "#2E8B57",
        "Rejected": "#B4432E", "Paid": "#2E8B57",
        "Active": "#2E8B57", "Closed": "#6B7280",
    }
    return palette.get(s, "#6B7280")

# Derived totals
def compute(budgets):
    total_budget = sum(b["allocated"] for b in budgets)
    total_used   = sum(b["used"] for b in budgets)
    total_remain = sum(b["remaining"] for b in budgets)
    return total_budget, total_used, total_remain

# ──────────────────────────────────────────────
#  PAGE CONFIG & STYLING
# ──────────────────────────────────────────────
st.set_page_config(page_title="Finance Dashboard", layout="wide")

st.markdown("""
<style>
    /* ── Base ── */
    #root > div:first-child { background: #EFEEE7; }
    .main > div { background: #EFEEE7; }
    .stApp { background: #EFEEE7; }

    /* ── Typography ── */
    * { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; }
    h1, h2, h3, h4, h5, h6 { font-family: 'Poppins', sans-serif; }

    /* ── Cards ── */
    .card {
        background: #FFFFFF;
        border: 1px solid rgba(0,0,0,0.06);
        border-radius: 12px;
        padding: 16px 18px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.04), 0 4px 16px rgba(0,0,0,0.04);
        margin-bottom: 14px;
    }
    .card-title {
        font-size: 14px;
        font-weight: 700;
        color: #1E2A2F;
        margin-bottom: 4px;
    }
    .card-sub {
        font-size: 11px;
        color: #8C9A9E;
        margin-bottom: 12px;
    }

    /* ── KPI Value ── */
    .kpi-val {
        font-size: 20px;
        font-weight: 800;
        font-family: 'Poppins', sans-serif;
        letter-spacing: -0.4px;
        color: #1E2A2F;
        line-height: 1.2;
    }
    .kpi-label {
        font-size: 11px;
        color: #5C6B70;
        font-weight: 500;
    }

    /* ── Status Badge ── */
    .badge {
        display: inline-block;
        padding: 2px 10px;
        border-radius: 20px;
        font-size: 10px;
        font-weight: 600;
        white-space: nowrap;
    }
    .badge-green { background: #E4F2EA; color: #2E8B57; }
    .badge-gold  { background: #F7EFDD; color: #C98A1B; }
    .badge-red   { background: #F3E3DC; color: #B4432E; }
    .badge-gray  { background: #F0F0F0; color: #8C9A9E; }
    .badge-blue  { background: #DFEEF3; color: #005172; }

    /* ── Progress Bar ── */
    .bar-track {
        height: 5px;
        background: #EFEEE7;
        border-radius: 6px;
        overflow: hidden;
        margin-top: 4px;
    }
    .bar-fill {
        height: 100%;
        border-radius: 6px;
        transition: width 0.4s ease;
    }

    /* ── Alert / Insight Item ── */
    .alert-item {
        display: flex;
        gap: 8px;
        align-items: flex-start;
        padding: 8px 10px;
        border-radius: 8px;
        background: rgba(198,188,137,0.15);
        border: 1px solid rgba(0,0,0,0.04);
        margin-bottom: 6px;
        font-size: 12px;
        color: #3C3625;
        line-height: 1.4;
    }

    /* ── Empty State ── */
    .empty-state {
        text-align: center;
        padding: 28px 12px;
        color: #8C9A9E;
    }
    .empty-state svg {
        width: 36px;
        height: 36px;
        opacity: 0.5;
        margin-bottom: 8px;
    }
    .empty-state .title {
        font-size: 14px;
        font-weight: 600;
        color: #5C6B70;
    }
    .empty-state .desc {
        font-size: 12px;
        color: #8C9A9E;
        margin-top: 4px;
    }

    /* ── Section Header ── */
    .section-title {
        font-size: 16px;
        font-weight: 700;
        color: #1E2A2F;
        font-family: 'Poppins', sans-serif;
    }
    .section-sub {
        font-size: 12px;
        color: #5C6B70;
        margin-top: 2px;
    }

    /* ── Misc ── */
    .flex { display: flex; }
    .flex-between { display: flex; justify-content: space-between; align-items: center; }
    .gap-8 { gap: 8px; }
    .gap-12 { gap: 12px; }
    .mt-8 { margin-top: 8px; }
    .mb-8 { margin-bottom: 8px; }
    .text-muted { color: #8C9A9E; }
    .text-sub { color: #5C6B70; }
    .fw-600 { font-weight: 600; }
    .fw-700 { font-weight: 700; }
    .fw-800 { font-weight: 800; }
    .fs-10 { font-size: 10px; }
    .fs-11 { font-size: 11px; }
    .fs-12 { font-size: 12px; }
    .fs-14 { font-size: 14px; }

    hr.divider { margin: 18px 0; border: none; border-top: 1px solid rgba(0,0,0,0.06); }
</style>
""", unsafe_allow_html=True)

# ──────────────────────────────────────────────
#  DATA
# ──────────────────────────────────────────────
bgt = MOCK["budgets"]
total_budget, total_used, total_remain = compute(bgt)
lpos = MOCK["lpos"]
paid_lpos = [l for l in lpos if l.get("status") == "Paid"]
pending_lpos = [l for l in lpos if l.get("status") in ("Manager Approval", "Finance Approval")]
approved_lpos = [l for l in lpos if l.get("status") == "Approved"]

budget_pct = (total_used / total_budget * 100) if total_budget else 0
health_score = round(100 - budget_pct) if total_budget else 100
pay_pct = round(len(paid_lpos) / len(lpos) * 100) if lpos else 0

month_labels = ["Feb","Mar","Apr","May","Jun","Jul"]
month_vals   = [0, 0, 0, 0, 0, 0]

cat_names  = ["Projects","HR","IT","Marketing","Operations","Admin"]
cat_colors = ["#005172","#A85622","#4B471A","#C98A1B","#2E8B57","#B4432E"]
cat_totals = []
for c in cat_names:
    amt = sum(b["used"] for b in bgt if b["department"] == c)
    cat_totals.append(amt)
cat_grand = sum(cat_totals) or 1

# ──────────────────────────────────────────────
#  TITLE
# ──────────────────────────────────────────────
st.markdown(f"""
<div style="margin-bottom:18px">
    <div style="font-size:22px;font-weight:700;color:#1E2A2F;font-family:'Poppins',sans-serif">
        Finance & Accounts Dashboard
    </div>
    <div style="font-size:13px;color:#5C6B70;margin-top:2px">
        {datetime.now().strftime("%Y-%m-%d %H:%M")}
    </div>
</div>
""", unsafe_allow_html=True)

# ──────────────────────────────────────────────
#  ROW 1 — Recent Transactions + Upcoming Payments
# ──────────────────────────────────────────────
r1 = st.columns(2)

with r1[0]:
    st.markdown('<div class="card"><div class="card-title">Recent Transactions</div><div class="card-sub">Latest LPO activity</div>', unsafe_allow_html=True)
    if lpos:
        for l in lpos[:5]:
            cls = "badge-green" if l["status"]=="Paid" else "badge-red" if l["status"]=="Rejected" else "badge-gold"
            st.markdown(f"""
            <div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(0,0,0,0.06)">
                <div style="flex:1;min-width:0">
                    <div style="font-size:12px;font-weight:600;color:#1E2A2F">{l['supplier']} — {l['description'][:40]}</div>
                    <div style="font-size:10px;color:#8C9A9E">{l['id']} · {l['date']} · {l['dept']}</div>
                </div>
                <div style="text-align:right">
                    <div style="font-size:12px;font-weight:700;color:#1E2A2F">{fmt(l['amount'])}</div>
                    <span class="badge {cls}">{l['status']}</span>
                </div>
            </div>
            """, unsafe_allow_html=True)
    else:
        st.markdown("""
        <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5"/></svg>
            <div class="title">No transactions yet</div>
            <div class="desc">Create your first LPO to get started</div>
        </div>
        """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

with r1[1]:
    st.markdown('<div class="card"><div class="card-title">Upcoming Payments</div><div class="card-sub">Approved LPOs awaiting payment</div>', unsafe_allow_html=True)
    if approved_lpos:
        for l in approved_lpos[:5]:
            st.markdown(f"""
            <div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(0,0,0,0.06)">
                <div style="flex:1;min-width:0">
                    <div style="font-size:12px;font-weight:600;color:#1E2A2F">{l['supplier']}</div>
                    <div style="font-size:10px;color:#8C9A9E">{l['id']} · {l['dept']}</div>
                </div>
                <div style="text-align:right">
                    <div style="font-size:12px;font-weight:700;color:#B4432E">{fmt(l['amount'])}</div>
                    <span class="badge badge-red">Due Soon</span>
                </div>
            </div>
            """, unsafe_allow_html=True)
    else:
        st.markdown("""
        <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 16.5A2.5 2.5 0 0 1 6.5 14H17c.8 0 1.5.7 1.5 1.5v5A2.5 2.5 0 0 1 16 23H8a2.5 2.5 0 0 1-2.5-2.5v-4z"/><path d="M8 14V8c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v6"/></svg>
            <div class="title">No pending payments</div>
            <div class="desc">All approved LPOs have been paid</div>
        </div>
        """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ──────────────────────────────────────────────
#  ROW 2 — Approval Workflow | Cash Flow | Health
# ──────────────────────────────────────────────
r2 = st.columns(3)

# ── 2-1 Approval Workflow ──
with r2[0]:
    st.markdown('<div class="card"><div class="card-title">Approval Workflow</div><div class="card-sub">LPO approval pipeline</div>', unsafe_allow_html=True)
    steps = [
        ("Purchase Request",     len([l for l in lpos if l.get("status") in ("Manager Approval","Draft")]), "#005172"),
        ("Department Approval",  len([l for l in lpos if l.get("status")=="Manager Approval"]), "#A85622"),
        ("Finance Review",       len([l for l in lpos if l.get("status")=="Finance Approval"]), "#C98A1B"),
        ("Director Approval",    len([l for l in lpos if l.get("status")=="Approved"]), "#2E8B57"),
        ("Completed",            len(paid_lpos), "#2E8B57"),
    ]
    for i, (label, cnt, color) in enumerate(steps):
        st.markdown(f"""
        <div style="display:flex;align-items:center;gap:10px;{'margin-bottom:4px' if i<len(steps)-1 else ''}">
            <div style="width:20px;height:20px;border-radius:50%;background:{color};display:flex;align-items:center;justify-content:center;color:#fff;font-size:9px;font-weight:700;flex-shrink:0">{i+1}</div>
            <div style="flex:1;font-size:11px;font-weight:600;color:#1E2A2F">{label}</div>
            <span class="badge badge-blue" style="background:{color}20;color:{color};font-size:9px">{cnt}</span>
        </div>
        """, unsafe_allow_html=True)
        if i < len(steps) - 1:
            st.markdown('<div style="width:1px;height:10px;background:rgba(0,0,0,0.06);margin-left:10px"></div>', unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ── 2-2 Cash Flow Summary ──
with r2[1]:
    st.markdown('<div class="card"><div class="card-title">Cash Flow Summary</div><div class="card-sub">Monthly overview</div>', unsafe_allow_html=True)
    cf_rows = [
        ("Cash In",   fmt(total_budget), "#2E8B57"),
        ("Cash Out",  fmt(total_used),   "#B4432E"),
        ("Net Cash",  fmt(total_budget - total_used), "#2E8B57" if total_budget >= total_used else "#B4432E"),
    ]
    for label, val, color in cf_rows:
        st.markdown(f"""
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid rgba(0,0,0,0.06)">
            <div style="font-size:12px;font-weight:600;color:#1E2A2F">{label}</div>
            <div style="font-size:14px;font-weight:800;color:{color}">{val}</div>
        </div>
        """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ── 2-3 Financial Health ──
with r2[2]:
    st.markdown('<div class="card"><div class="card-title">Financial Health</div><div class="card-sub">Overall score</div>', unsafe_allow_html=True)
    gauge_color = "#C98A1B" if health_score < 50 else "#2E8B57"
    dash_array = health_score
    st.markdown(f"""
    <div style="display:flex;align-items:center;gap:16px;padding:4px 0">
        <div style="position:relative;width:80px;height:80px;flex-shrink:0">
            <svg viewBox="0 0 36 36" style="width:80px;height:80px">
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="rgba(0,0,0,0.06)" stroke-width="3"/>
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="{gauge_color}" stroke-width="3" stroke-dasharray="{dash_array},100" stroke-linecap="round"/>
            </svg>
            <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:900;color:{gauge_color}">{health_score}%</div>
        </div>
        <div style="flex:1">
            <div class="flex-between fs-11 mb-8"><span class="text-muted">Budget Utilized</span><span class="fw-700">{round(budget_pct)}%</span></div>
            <div class="bar-track" style="height:4px"><div class="bar-fill" style="width:{min(budget_pct,100)}%;background:{gauge_color}"></div></div>
            <div class="flex-between fs-11 mt-8"><span class="text-muted">Payment Completion</span><span class="fw-700">{pay_pct}%</span></div>
            <div class="bar-track" style="height:4px"><div class="bar-fill" style="width:{pay_pct}%;background:#005172"></div></div>
        </div>
    </div>
    """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ──────────────────────────────────────────────
#  ROW 3 — Charts + Budget / Categories
# ──────────────────────────────────────────────
r3 = st.columns(2)

# ── 3-1 Bar Chart: Budget vs Expense ──
with r3[0]:
    st.markdown('<div class="card"><div class="card-title">Budget vs Expense</div><div class="card-sub">Department allocation vs actual spend</div>', unsafe_allow_html=True)
    depts_display = [b for b in bgt[:8]]
    max_alloc = max((b["allocated"] for b in depts_display), default=1)
    if max_alloc == 0:
        max_alloc = 1
    chart_html = '<div style="display:flex;align-items:flex-end;gap:6px;height:150px;padding:8px 0">'
    for b in depts_display:
        ah = max(6, (b["allocated"] / max_alloc) * 120)
        uh = max(6, (b["used"] / max_alloc) * 120)
        label = b["department"][:8] + ("…" if len(b["department"]) > 8 else "")
        chart_html += f"""
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;height:100%;justify-content:flex-end">
            <div style="display:flex;gap:2px;width:100%;align-items:flex-end;flex:1">
                <div style="flex:1;background:#005172;opacity:0.5;border-radius:4px 4px 0 0;height:{ah}px;min-height:4px" title="Allocated: {fmt(b['allocated'])}"></div>
                <div style="flex:1;background:#A85622;border-radius:4px 4px 0 0;height:{uh}px;min-height:4px" title="Used: {fmt(b['used'])}"></div>
            </div>
            <div style="font-size:8px;color:#8C9A9E;transform:rotate(-35deg);white-space:nowrap;margin-top:2px">{label}</div>
        </div>"""
    chart_html += '</div>'
    chart_html += '<div style="display:flex;gap:14px;margin-top:8px;font-size:12px;color:#5C6B70"><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:2px;background:#005172;opacity:0.5"></span>Allocated</span><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:2px;background:#A85622"></span>Actual Spend</span></div>'
    st.markdown(chart_html, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ── 3-2 Bar Chart: Monthly Trend ──
with r3[1]:
    st.markdown('<div class="card"><div class="card-title">Monthly Expense Trend</div><div class="card-sub">Spending Feb – Jul</div>', unsafe_allow_html=True)
    max_m = max(month_vals) if month_vals else 1
    chart2 = '<div style="display:flex;align-items:flex-end;gap:4px;height:150px;padding:8px 0">'
    for lbl, val in zip(month_labels, month_vals):
        h = max(6, (val / max_m) * 130) if max_m else 6
        chart2 += f"""
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;height:100%;justify-content:flex-end">
            <div style="width:100%;background:linear-gradient(180deg,#005172,#006B97);border-radius:4px 4px 0 0;height:{h}px;min-height:4px" title="{fmt(val)}"></div>
            <div style="font-size:9px;color:#8C9A9E;white-space:nowrap">{lbl}</div>
        </div>"""
    chart2 += '</div>'
    chart2 += '<div style="display:flex;gap:14px;margin-top:8px;font-size:12px;color:#5C6B70"><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:2px;background:#005172"></span>Paid LPOs</span></div>'
    st.markdown(chart2, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ──────────────────────────────────────────────
#  ROW 4 — Dept Budget Utilization + Categories
# ──────────────────────────────────────────────
r4 = st.columns(2)

# ── 4-1 Department Budget Utilization ──
with r4[0]:
    st.markdown('<div class="card"><div class="card-title">Department Budget Utilization</div><div class="card-sub">Usage by department</div>', unsafe_allow_html=True)
    for b in bgt[:7]:
        pct = (b["used"] / b["allocated"] * 100) if b["allocated"] else 0
        bar_color = "#B4432E" if pct > 90 else "#C98A1B" if pct > 70 else "#2E8B57"
        st.markdown(f"""
        <div style="padding:6px 0;border-bottom:1px solid rgba(0,0,0,0.06)">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                <div style="font-size:12px;font-weight:600;flex:1;color:#1E2A2F">{b['department']}</div>
                <div style="font-size:11px;font-weight:700;color:{bar_color}">{pct:.0f}%</div>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:{min(pct,100)}%;background:{bar_color}"></div></div>
            <div style="display:flex;gap:6px;font-size:10px;color:#8C9A9E;margin-top:3px">
                <span>{fmt(b['used'])} / {fmt(b['allocated'])}</span>
                <span style="margin-left:auto">{fmt(b['remaining'])} remaining</span>
            </div>
        </div>
        """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

# ── 4-2 Expense Categories ──
with r4[1]:
    st.markdown('<div class="card"><div class="card-title">Expense Categories</div><div class="card-sub">Spending breakdown</div>', unsafe_allow_html=True)
    for name, amt, color in zip(cat_names, cat_totals, cat_colors):
        pct = (amt / cat_grand * 100) if cat_grand else 0
        st.markdown(f"""
        <div style="display:flex;align-items:center;padding:5px 0;border-bottom:1px dashed rgba(0,0,0,0.04)">
            <div style="display:flex;align-items:center;gap:8px;flex:1">
                <span style="width:8px;height:8px;border-radius:50%;background:{color};flex-shrink:0"></span>
                <span style="font-size:12px;font-weight:600;color:#1E2A2F">{name}</span>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
                <div class="bar-track" style="width:100px;height:5px"><div class="bar-fill" style="width:{pct}%;background:{color}"></div></div>
                <span style="font-size:11px;font-weight:700;color:#5C6B70;min-width:40px;text-align:right">{pct:.0f}%</span>
                <span style="font-size:11px;font-weight:600;color:#1E2A2F;min-width:70px;text-align:right">{fmt(amt)}</span>
            </div>
        </div>
        """, unsafe_allow_html=True)
    st.markdown('</div>', unsafe_allow_html=True)

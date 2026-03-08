import json
import sys
import os
from datetime import datetime
from io import BytesIO
import base64

try:
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.colors import HexColor
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
except ImportError:
    print(json.dumps({"error": "reportlab not installed"}))
    sys.exit(1)


def generate_appraisal_pdf(data):
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
    )

    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "ReportTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=HexColor("#22d3ee"),
        spaceAfter=4,
        alignment=TA_LEFT,
    )
    subtitle_style = ParagraphStyle(
        "ReportSubtitle",
        parent=styles["Normal"],
        fontSize=10,
        textColor=HexColor("#94a3b8"),
        spaceAfter=12,
    )
    section_style = ParagraphStyle(
        "SectionHeader",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=HexColor("#22d3ee"),
        spaceBefore=14,
        spaceAfter=6,
        borderPadding=(0, 0, 2, 0),
    )
    label_style = ParagraphStyle(
        "Label",
        parent=styles["Normal"],
        fontSize=9,
        textColor=HexColor("#94a3b8"),
    )
    value_style = ParagraphStyle(
        "Value",
        parent=styles["Normal"],
        fontSize=11,
        textColor=HexColor("#e2e8f0"),
        fontName="Helvetica-Bold",
    )
    body_style = ParagraphStyle(
        "BodyText",
        parent=styles["Normal"],
        fontSize=9,
        textColor=HexColor("#cbd5e1"),
        leading=13,
    )
    green_val = ParagraphStyle("GreenVal", parent=value_style, textColor=HexColor("#4ade80"))
    red_val = ParagraphStyle("RedVal", parent=value_style, textColor=HexColor("#f87171"))
    amber_val = ParagraphStyle("AmberVal", parent=value_style, textColor=HexColor("#fbbf24"))

    elements = []

    year = data.get("year", "")
    make = data.get("make", "")
    model = data.get("model", "")
    trim = data.get("trim", "")
    vehicle_title = f"{year} {make} {model} {trim}".strip()

    elements.append(Paragraph("SENTINEL APPRAISAL REPORT", title_style))
    elements.append(Paragraph(
        f"{vehicle_title} &nbsp;&nbsp;|&nbsp;&nbsp; Generated {datetime.now().strftime('%B %d, %Y at %I:%M %p')}",
        subtitle_style,
    ))
    elements.append(HRFlowable(width="100%", thickness=1, color=HexColor("#334155"), spaceAfter=10))

    vehicle_data = [
        [Paragraph("VIN", label_style), Paragraph(data.get("vin", "N/A"), body_style),
         Paragraph("Body Style", label_style), Paragraph(data.get("bodyStyle", "N/A"), body_style)],
        [Paragraph("Year / Make / Model", label_style), Paragraph(vehicle_title, body_style),
         Paragraph("Drive Type", label_style), Paragraph(data.get("driveType", "N/A"), body_style)],
        [Paragraph("Mileage", label_style), Paragraph(f"{data.get('mileage', 'N/A'):,}" if isinstance(data.get('mileage'), (int, float)) else str(data.get('mileage', 'N/A')), body_style),
         Paragraph("Condition", label_style), Paragraph(f"Grade {data.get('conditionGrade', 'N/A')}/5", body_style)],
    ]
    vehicle_table = Table(vehicle_data, colWidths=[1.3 * inch, 2.2 * inch, 1.3 * inch, 2.2 * inch])
    vehicle_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), HexColor("#0f172a")),
        ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#1e293b")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(vehicle_table)

    elements.append(Paragraph("VALUATION SUMMARY", section_style))

    msrp = data.get("msrp", 0)
    wholesale = data.get("wholesale", 0)
    private_party = data.get("privateParty", 0)
    dealer_retail = data.get("dealerRetail", 0)
    adj_mmr = data.get("adjMmr", 0)
    landed_cost = data.get("landedCost", 0)
    net_profit = data.get("netProfit")
    market_buffer = data.get("marketBuffer")
    confidence = data.get("dataConfidence", "LOW")

    conf_color = green_val if confidence == "HIGH" else amber_val if confidence == "MEDIUM" else value_style

    val_data = [
        [Paragraph("Original MSRP", label_style),
         Paragraph(f"${msrp:,.0f}" if msrp else "N/A", value_style),
         Paragraph("ADJ MMR", label_style),
         Paragraph(f"${adj_mmr:,.0f}" if adj_mmr else "N/A", value_style)],
        [Paragraph("Wholesale", label_style),
         Paragraph(f"${wholesale:,.0f}" if wholesale else "N/A", value_style),
         Paragraph("Private Party", label_style),
         Paragraph(f"${private_party:,.0f}" if private_party else "N/A", value_style)],
        [Paragraph("Dealer Retail", label_style),
         Paragraph(f"${dealer_retail:,.0f}" if dealer_retail else "N/A", value_style),
         Paragraph("Data Confidence", label_style),
         Paragraph(confidence, conf_color)],
    ]
    val_table = Table(val_data, colWidths=[1.3 * inch, 2.2 * inch, 1.3 * inch, 2.2 * inch])
    val_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), HexColor("#0f172a")),
        ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#1e293b")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(val_table)

    elements.append(Paragraph("DEAL ANALYSIS", section_style))

    profit_style = green_val if net_profit and net_profit >= 0 else red_val
    buffer_style = green_val if market_buffer and market_buffer >= 0 else red_val

    deal_data = [
        [Paragraph("Landed Cost", label_style),
         Paragraph(f"${landed_cost:,.0f}" if landed_cost else "N/A", value_style),
         Paragraph("Net Profit", label_style),
         Paragraph(f"{'+'if net_profit and net_profit >= 0 else '-'}${abs(net_profit):,.0f}" if net_profit is not None else "N/A", profit_style if net_profit is not None else value_style)],
        [Paragraph("Market Buffer", label_style),
         Paragraph(f"{'+'if market_buffer and market_buffer >= 0 else '-'}${abs(market_buffer):,.0f}" if market_buffer is not None else "N/A", buffer_style if market_buffer is not None else value_style),
         Paragraph("Max Bid", label_style),
         Paragraph(f"${data.get('maxBid', 0):,.0f}" if data.get('maxBid') else "N/A", value_style)],
    ]
    deal_table = Table(deal_data, colWidths=[1.3 * inch, 2.2 * inch, 1.3 * inch, 2.2 * inch])
    deal_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), HexColor("#0f172a")),
        ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#1e293b")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(deal_table)

    velocity_score = data.get("velocityScore")
    exit_strategy = data.get("exitStrategy")
    strategy_color = data.get("strategyColor", "")
    strategy_label = data.get("strategyLabel")
    days_to_breakeven = data.get("daysToBreakeven")

    if velocity_score is not None or strategy_label:
        elements.append(Paragraph("VELOCITY &amp; STRATEGY", section_style))

        v_color = green_val if velocity_score and velocity_score <= 3 else amber_val if velocity_score and velocity_score <= 7 else red_val
        s_color = green_val if strategy_color == "GREEN" else amber_val if strategy_color == "YELLOW" else red_val

        strat_data = [
            [Paragraph("V-Score", label_style),
             Paragraph(f"{velocity_score}/10" if velocity_score is not None else "N/A", v_color if velocity_score else value_style),
             Paragraph("Exit Strategy", label_style),
             Paragraph(str(exit_strategy or "N/A"), v_color if velocity_score else value_style)],
        ]
        if strategy_label:
            strat_data.append([
                Paragraph("Strategy", label_style),
                Paragraph(str(strategy_label), s_color),
                Paragraph("Days to Breakeven", label_style),
                Paragraph(str(days_to_breakeven) if days_to_breakeven is not None else "N/A", value_style),
            ])

        strat_table = Table(strat_data, colWidths=[1.3 * inch, 2.2 * inch, 1.3 * inch, 2.2 * inch])
        strat_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), HexColor("#0f172a")),
            ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#1e293b")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ]))
        elements.append(strat_table)

    dep_data = data.get("depreciationTable")
    if dep_data and isinstance(dep_data, list) and len(dep_data) > 0:
        elements.append(Paragraph("5-YEAR DEPRECIATION FORECAST", section_style))
        header = [
            Paragraph("Period", label_style),
            Paragraph("Wholesale", label_style),
            Paragraph("Retail", label_style),
            Paragraph("Intrinsic", label_style),
            Paragraph("% MSRP", label_style),
        ]
        rows = [header]
        for row in dep_data[:6]:
            rows.append([
                Paragraph(str(row.get("yearLabel", "")), body_style),
                Paragraph(f"${row.get('wholesaleFloor', 0):,.0f}", body_style),
                Paragraph(f"${row.get('retailReality', 0):,.0f}", body_style),
                Paragraph(f"${row.get('intrinsicAI', 0):,.0f}", body_style),
                Paragraph(f"{row.get('retainedPct', 0):.1f}%", body_style),
            ])
        dep_table = Table(rows, colWidths=[1.4 * inch, 1.4 * inch, 1.4 * inch, 1.4 * inch, 1.0 * inch])
        dep_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), HexColor("#1e293b")),
            ("BACKGROUND", (0, 1), (-1, -1), HexColor("#0f172a")),
            ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#1e293b")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ]))
        elements.append(dep_table)

    elements.append(Spacer(1, 20))
    elements.append(HRFlowable(width="100%", thickness=0.5, color=HexColor("#334155"), spaceAfter=6))

    footer_style = ParagraphStyle("Footer", parent=styles["Normal"], fontSize=7, textColor=HexColor("#64748b"), alignment=TA_CENTER)
    elements.append(Paragraph(
        f"Sentinel Appraisal Report &bull; Generated {datetime.now().strftime('%m/%d/%Y %I:%M %p')} &bull; For dealer use only",
        footer_style,
    ))

    doc.build(elements)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes


def build_sms_summary(data):
    year = data.get("year", "")
    make = data.get("make", "")
    model = data.get("model", "")
    trim = data.get("trim", "")
    vehicle = f"{year} {make} {model} {trim}".strip()

    msrp = data.get("msrp", 0)
    adj_mmr = data.get("adjMmr", 0)

    strategy = data.get("strategyLabel") or data.get("exitStrategy") or ""
    short_strategy = ""
    if "hold" in strategy.lower() or "retail" in strategy.lower():
        short_strategy = "HOLD FOR RETAIL"
    elif "quick" in strategy.lower() or "flip" in strategy.lower():
        short_strategy = "QUICK FLIP"
    elif "wholesale" in strategy.lower() or "immediately" in strategy.lower():
        short_strategy = "WHOLESALE EXIT"
    else:
        short_strategy = strategy[:30] if strategy else "EVALUATE"

    msrp_str = f"${msrp / 1000:.0f}k" if msrp >= 1000 else f"${msrp:,.0f}" if msrp else "N/A"
    mmr_str = f"${adj_mmr / 1000:.0f}k" if adj_mmr >= 1000 else f"${adj_mmr:,.0f}" if adj_mmr else "N/A"

    msg = f"Sentinel Report: {vehicle}. MSRP: {msrp_str}. Current MMR: {mmr_str}. Strategy: {short_strategy}."

    return msg


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: python report_generator.py <json_data>"}))
        sys.exit(0)

    cmd = sys.argv[1]

    if cmd == "pdf":
        input_data = json.loads(sys.stdin.read())
        pdf_bytes = generate_appraisal_pdf(input_data)
        encoded = base64.b64encode(pdf_bytes).decode("utf-8")
        print(json.dumps({"pdf_base64": encoded, "size": len(pdf_bytes)}))

    elif cmd == "sms":
        input_data = json.loads(sys.stdin.read())
        msg = build_sms_summary(input_data)
        print(json.dumps({"message": msg}))

    else:
        print(json.dumps({"error": f"Unknown command: {cmd}"}))

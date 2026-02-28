import os
import io
import json
import zipfile
import tempfile
from datetime import datetime

import psycopg2
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT


DATABASE_URL = os.environ.get("DATABASE_URL")


def _get_active_dealer():
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    cur.execute(
        "SELECT id, business_name, license_number, tax_id, address, contact_phone "
        "FROM dealer_profiles WHERE is_active = TRUE LIMIT 1"
    )
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row:
        return None
    return {
        "id": row[0],
        "business_name": row[1],
        "license_number": row[2],
        "tax_id": row[3],
        "address": row[4],
        "contact_phone": row[5] or "",
    }


def _get_lead_data(lead_id, lead_type="regular"):
    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()
    if lead_type == "classic":
        cur.execute(
            "SELECT title, price, vin FROM classic_leads WHERE id = %s",
            (lead_id,),
        )
    else:
        cur.execute(
            "SELECT title, price, vin FROM leads WHERE id = %s",
            (lead_id,),
        )
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row:
        return None

    title = row[0] or ""
    price = row[1]
    vin = row[2] or ""

    year, make, model = "", "", ""
    parts = title.split()
    if len(parts) >= 3:
        year = parts[0]
        make = parts[1]
        model = " ".join(parts[2:])
    elif len(parts) == 2:
        year = parts[0]
        make = parts[1]
    elif len(parts) == 1:
        make = parts[0]

    return {
        "title": title,
        "year": year,
        "make": make,
        "model": model,
        "price": price,
        "vin": vin,
        "odometer": "",
    }


def generate_bill_of_sale(lead_id, lead_type="regular"):
    dealer = _get_active_dealer()
    lead = _get_lead_data(lead_id, lead_type)
    if not lead:
        return None

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter,
                            topMargin=0.5 * inch, bottomMargin=0.5 * inch,
                            leftMargin=0.75 * inch, rightMargin=0.75 * inch)

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("DocTitle", parent=styles["Title"],
                                  fontSize=16, spaceAfter=6, alignment=TA_CENTER)
    subtitle_style = ParagraphStyle("SubTitle", parent=styles["Normal"],
                                     fontSize=9, alignment=TA_CENTER,
                                     textColor=colors.grey, spaceAfter=16)
    heading_style = ParagraphStyle("SectionHead", parent=styles["Heading3"],
                                    fontSize=11, spaceBefore=14, spaceAfter=6,
                                    textColor=colors.HexColor("#1a1a1a"))
    normal = ParagraphStyle("Body", parent=styles["Normal"], fontSize=10,
                             leading=14, spaceAfter=4)
    small = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8,
                            textColor=colors.grey)
    line_style = ParagraphStyle("Line", parent=styles["Normal"], fontSize=10,
                                 leading=18)

    elements = []

    elements.append(Paragraph("MOTOR VEHICLE BILL OF SALE", title_style))
    elements.append(Paragraph("State of Florida &mdash; Reference: HSMV 82050", subtitle_style))

    today = datetime.now().strftime("%B %d, %Y")
    elements.append(Paragraph(f"<b>Date:</b> {today}", normal))
    elements.append(Spacer(1, 8))

    elements.append(Paragraph("VEHICLE INFORMATION", heading_style))
    vehicle_data = [
        ["Year:", lead["year"], "Make:", lead["make"]],
        ["Model:", lead["model"], "VIN:", lead["vin"] or "________________"],
        ["Odometer:", lead["odometer"] or "_____________ miles", "Color:", "________________"],
    ]
    vt = Table(vehicle_data, colWidths=[1 * inch, 2 * inch, 1 * inch, 2.5 * inch])
    vt.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("LINEBELOW", (1, 0), (1, -1), 0.5, colors.grey),
        ("LINEBELOW", (3, 0), (3, -1), 0.5, colors.grey),
    ]))
    elements.append(vt)
    elements.append(Spacer(1, 8))

    price_str = ""
    if lead["price"]:
        try:
            price_str = f"${float(lead['price']):,.2f}"
        except (ValueError, TypeError):
            price_str = str(lead["price"])

    elements.append(Paragraph("SALE PRICE", heading_style))
    elements.append(Paragraph(
        f"The Seller hereby sells and transfers to the Buyer the above-described vehicle "
        f"for the total purchase price of: <b>{price_str or '$ ________________'}</b>",
        normal
    ))
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("SELLER INFORMATION", heading_style))
    seller_data = [
        ["Name:", "________________________________________"],
        ["Address:", "________________________________________"],
        ["Phone:", "________________________________________"],
        ["Signature:", "______________________  Date: __________"],
    ]
    st = Table(seller_data, colWidths=[1.2 * inch, 5 * inch])
    st.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
    ]))
    elements.append(st)
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("BUYER INFORMATION", heading_style))
    if dealer:
        buyer_data = [
            ["Business:", dealer["business_name"]],
            ["Address:", dealer["address"]],
            ["License #:", dealer["license_number"]],
            ["Phone:", dealer["contact_phone"]],
            ["Signature:", "______________________  Date: __________"],
        ]
    else:
        buyer_data = [
            ["Business:", "________________________________________"],
            ["Address:", "________________________________________"],
            ["License #:", "________________________________________"],
            ["Phone:", "________________________________________"],
            ["Signature:", "______________________  Date: __________"],
        ]
    bt = Table(buyer_data, colWidths=[1.2 * inch, 5 * inch])
    bt.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 10),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
    ]))
    elements.append(bt)
    elements.append(Spacer(1, 16))

    elements.append(Paragraph(
        "The Seller certifies that the above information is true and correct, and that the vehicle "
        "is free of all liens and encumbrances. The Seller transfers full ownership to the Buyer.",
        normal
    ))
    elements.append(Spacer(1, 8))
    elements.append(Paragraph(
        "This Bill of Sale is governed by the laws of the State of Florida.",
        small
    ))

    doc.build(elements)
    return buf.getvalue()


def generate_resale_affidavit(lead_id, lead_type="regular"):
    dealer = _get_active_dealer()
    lead = _get_lead_data(lead_id, lead_type)
    if not lead:
        return None

    dealer_name = dealer["business_name"] if dealer else "________________________"
    dealer_tax = dealer["tax_id"] if dealer else "________________________"
    dealer_addr = dealer["address"] if dealer else "________________________"
    dealer_license = dealer["license_number"] if dealer else "________________________"

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter,
                            topMargin=0.75 * inch, bottomMargin=0.75 * inch,
                            leftMargin=1 * inch, rightMargin=1 * inch)

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("DocTitle", parent=styles["Title"],
                                  fontSize=16, spaceAfter=6, alignment=TA_CENTER)
    subtitle_style = ParagraphStyle("SubTitle", parent=styles["Normal"],
                                     fontSize=10, alignment=TA_CENTER,
                                     textColor=colors.grey, spaceAfter=20)
    normal = ParagraphStyle("Body", parent=styles["Normal"], fontSize=11,
                             leading=16, spaceAfter=10)
    bold_normal = ParagraphStyle("BoldBody", parent=styles["Normal"],
                                  fontSize=11, leading=16, spaceAfter=10)
    small = ParagraphStyle("Small", parent=styles["Normal"], fontSize=9,
                            textColor=colors.grey, spaceBefore=20)

    elements = []

    elements.append(Paragraph("AFFIDAVIT FOR RESALE", title_style))
    elements.append(Paragraph("State of Florida &mdash; Sales Tax Exemption", subtitle_style))

    today = datetime.now().strftime("%B %d, %Y")
    elements.append(Paragraph(f"Date: {today}", normal))
    elements.append(Spacer(1, 12))

    elements.append(Paragraph("To Whom It May Concern:", normal))
    elements.append(Spacer(1, 8))

    vehicle_desc = f"{lead['year']} {lead['make']} {lead['model']}".strip()
    vin_str = lead["vin"] if lead["vin"] else "N/A"

    body_text = (
        f"This letter serves as an affidavit that the vehicle described below is being purchased "
        f"exclusively for resale purposes by <b>{dealer_name}</b>, a licensed motor vehicle dealer "
        f"in the State of Florida."
    )
    elements.append(Paragraph(body_text, normal))
    elements.append(Spacer(1, 8))

    elements.append(Paragraph(f"<b>Vehicle:</b> {vehicle_desc}", normal))
    elements.append(Paragraph(f"<b>VIN:</b> {vin_str}", normal))
    elements.append(Spacer(1, 8))

    exemption_text = (
        f"This vehicle is purchased for resale under Florida Sales Tax Registration "
        f"<b>{dealer_tax}</b>. No sales tax is due at the time of purchase per "
        f"<b>Florida Statute 212</b>."
    )
    elements.append(Paragraph(exemption_text, normal))
    elements.append(Spacer(1, 8))

    elements.append(Paragraph(f"<b>Dealer Name:</b> {dealer_name}", normal))
    elements.append(Paragraph(f"<b>Dealer License #:</b> {dealer_license}", normal))
    elements.append(Paragraph(f"<b>Business Address:</b> {dealer_addr}", normal))
    elements.append(Spacer(1, 24))

    elements.append(Paragraph("________________________________________", normal))
    elements.append(Paragraph("Authorized Signature", normal))
    elements.append(Spacer(1, 12))
    elements.append(Paragraph("________________________________________", normal))
    elements.append(Paragraph("Printed Name &amp; Title", normal))

    elements.append(Spacer(1, 20))
    elements.append(Paragraph(
        "This affidavit is made under penalty of perjury and in accordance with "
        "Florida Statutes Chapter 212 governing sales and use tax.",
        small
    ))

    doc.build(elements)
    return buf.getvalue()


def generate_paperwork_zip(lead_id, lead_type="regular"):
    bos_pdf = generate_bill_of_sale(lead_id, lead_type)
    affidavit_pdf = generate_resale_affidavit(lead_id, lead_type)

    if not bos_pdf or not affidavit_pdf:
        return None

    lead = _get_lead_data(lead_id, lead_type)
    name_slug = (lead["title"].replace(" ", "_")[:30] if lead else str(lead_id))

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"Bill_of_Sale_{name_slug}.pdf", bos_pdf)
        zf.writestr(f"Resale_Affidavit_{name_slug}.pdf", affidavit_pdf)

    return buf.getvalue()

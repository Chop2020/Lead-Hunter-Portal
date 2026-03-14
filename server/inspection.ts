/**
 * Inspection & Legal Engine
 *
 * Generates a Florida-style Notice of Sale (HSMV 82050) PDF using pdf-lib,
 * and optionally emails a copy to the seller via SMTP (nodemailer).
 */

import { PDFDocument, StandardFonts, rgb, PageSizes } from "pdf-lib";
import nodemailer from "nodemailer";

// ─── PDF Generation ────────────────────────────────────────────────────────────

export interface BillOfSaleData {
  sellerName: string;
  sellerAddress?: string;
  sellerEmail?: string;
  sellerPhone?: string;
  buyerName: string;
  buyerAddress?: string;
  vin: string;
  year?: string | number;
  make?: string;
  model?: string;
  color?: string;
  odometer?: number;
  salePrice: number;
  saleDate: string;
  signatureDataUrl?: string | null;
  deductions?: { label: string; amount: number }[];
}

function drawLine(
  page: ReturnType<PDFDocument["addPage"]>,
  x1: number, y1: number, x2: number, y2: number,
  thickness = 0.5
) {
  page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color: rgb(0.4, 0.4, 0.4) });
}

function field(
  page: ReturnType<PDFDocument["addPage"]>,
  font: ReturnType<typeof StandardFonts.Helvetica>,
  boldFont: ReturnType<typeof StandardFonts.Helvetica>,
  label: string,
  value: string,
  x: number,
  y: number,
  valueOffset = 120,
  fontSize = 9
) {
  page.drawText(label + ":", { x, y, size: fontSize - 1, font, color: rgb(0.4, 0.4, 0.4) });
  page.drawText(value || "—", { x: x + valueOffset, y, size: fontSize, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
  drawLine(page, x + valueOffset, y - 2, x + valueOffset + 200, y - 2);
}

export async function generateBillOfSalePDF(data: BillOfSaleData): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]); // Letter
  const { width, height } = page.getSize();

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  let y = height - 50;

  // ── Header ──
  page.drawText("STATE OF FLORIDA", { x: width / 2 - 80, y, size: 10, font: bold, color: rgb(0.1, 0.1, 0.5) });
  y -= 16;
  page.drawText("NOTICE OF SALE AND/OR BILL OF SALE FOR A MOTOR VEHICLE", { x: width / 2 - 168, y, size: 11, font: bold, color: rgb(0.1, 0.1, 0.5) });
  y -= 14;
  page.drawText("(Pursuant to Florida Statute 319.22)", { x: width / 2 - 82, y, size: 8, font: italic, color: rgb(0.4, 0.4, 0.4) });
  y -= 6;
  page.drawText("Form HSMV 82050", { x: width / 2 - 40, y, size: 7, font: regular, color: rgb(0.5, 0.5, 0.5) });
  y -= 16;
  drawLine(page, 40, y, width - 40, y, 1.5);
  y -= 24;

  // ── Vehicle Information ──
  page.drawText("VEHICLE INFORMATION", { x: 40, y, size: 10, font: bold, color: rgb(0.2, 0.2, 0.2) });
  y -= 18;

  const col1 = 40, col2 = 310;

  field(page, regular, bold, "Year", String(data.year || ""), col1, y, 80);
  field(page, regular, bold, "Make", data.make || "", col2, y, 60);
  y -= 20;
  field(page, regular, bold, "Model", data.model || "", col1, y, 80);
  field(page, regular, bold, "Color", data.color || "", col2, y, 60);
  y -= 20;
  field(page, regular, bold, "VIN", data.vin || "", col1, y, 80, 10);
  y -= 20;
  field(page, regular, bold, "Odometer", data.odometer ? `${data.odometer.toLocaleString()} miles` : "", col1, y, 80);
  y -= 24;

  drawLine(page, 40, y, width - 40, y, 0.75);
  y -= 20;

  // ── Seller / Buyer ──
  page.drawText("SELLER", { x: col1, y, size: 10, font: bold, color: rgb(0.2, 0.2, 0.2) });
  page.drawText("BUYER / DEALER", { x: col2, y, size: 10, font: bold, color: rgb(0.2, 0.2, 0.2) });
  y -= 18;

  field(page, regular, bold, "Name", data.sellerName || "", col1, y, 60);
  field(page, regular, bold, "Name", data.buyerName || "", col2, y, 60);
  y -= 20;
  field(page, regular, bold, "Address", data.sellerAddress || "", col1, y, 60);
  field(page, regular, bold, "Address", data.buyerAddress || "", col2, y, 60);
  y -= 20;
  field(page, regular, bold, "Phone", data.sellerPhone || "", col1, y, 60);
  y -= 24;

  drawLine(page, 40, y, width - 40, y, 0.75);
  y -= 20;

  // ── Transaction Details ──
  page.drawText("TRANSACTION", { x: col1, y, size: 10, font: bold, color: rgb(0.2, 0.2, 0.2) });
  y -= 18;

  field(page, regular, bold, "Sale Date", data.saleDate, col1, y, 80);
  field(page, regular, bold, "Sale Price", `$${data.salePrice.toLocaleString()}`, col2, y, 80);
  y -= 24;

  // ── Condition Deductions ──
  if (data.deductions && data.deductions.length > 0) {
    page.drawText("CONDITION DEDUCTIONS (Documented at time of inspection)", { x: 40, y, size: 9, font: bold, color: rgb(0.3, 0.3, 0.3) });
    y -= 16;
    for (const d of data.deductions) {
      page.drawText(`• ${d.label}`, { x: 52, y, size: 8, font: regular, color: rgb(0.3, 0.3, 0.3) });
      page.drawText(`-$${d.amount.toLocaleString()}`, { x: 340, y, size: 8, font: bold, color: rgb(0.7, 0.2, 0.2) });
      y -= 14;
    }
    y -= 10;
  }

  // ── Sale price box ──
  page.drawRectangle({ x: 40, y: y - 32, width: width - 80, height: 36, borderColor: rgb(0.2, 0.4, 0.8), borderWidth: 1.5, color: rgb(0.95, 0.97, 1) });
  page.drawText("AGREED FINAL SALE PRICE:", { x: 52, y: y - 12, size: 11, font: bold, color: rgb(0.2, 0.4, 0.8) });
  page.drawText(`$${data.salePrice.toLocaleString()}`, { x: 340, y: y - 12, size: 14, font: bold, color: rgb(0.1, 0.5, 0.1) });
  y -= 52;

  drawLine(page, 40, y, width - 40, y, 0.75);
  y -= 20;

  // ── Legal Statement ──
  const legalText = "Seller certifies that to the best of their knowledge, the above vehicle is free of all liens or encumbrances (except as noted), the odometer reading shown is accurate, and they have legal authority to sell this vehicle. By signing below, both parties agree to the terms of this sale.";
  const words = legalText.split(" ");
  let line = "";
  const legalLines: string[] = [];
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (regular.widthOfTextAtSize(test, 8) > 530) { legalLines.push(line); line = word; }
    else line = test;
  }
  if (line) legalLines.push(line);
  for (const ln of legalLines) {
    page.drawText(ln, { x: 40, y, size: 8, font: regular, color: rgb(0.4, 0.4, 0.4) });
    y -= 12;
  }
  y -= 16;

  // ── Signatures ──
  page.drawText("SELLER SIGNATURE", { x: col1, y, size: 9, font: bold, color: rgb(0.2, 0.2, 0.2) });
  page.drawText("BUYER / DEALER SIGNATURE", { x: col2, y, size: 9, font: bold, color: rgb(0.2, 0.2, 0.2) });
  y -= 14;

  if (data.signatureDataUrl && data.signatureDataUrl.startsWith("data:image/png;base64,")) {
    try {
      const base64 = data.signatureDataUrl.replace(/^data:image\/png;base64,/, "");
      const sigBytes = Buffer.from(base64, "base64");
      const sigImage = await doc.embedPng(sigBytes);
      const sigDims = sigImage.scaleToFit(200, 60);
      page.drawImage(sigImage, { x: col1, y: y - sigDims.height, width: sigDims.width, height: sigDims.height });
    } catch { /* skip corrupt sig */ }
  }

  // Buyer signature line (blank — for dealer countersign)
  drawLine(page, col2, y - 40, col2 + 220, y - 40);
  page.drawText("(Dealer Representative)", { x: col2, y: y - 52, size: 7, font: italic, color: rgb(0.5, 0.5, 0.5) });

  y -= 70;
  field(page, regular, bold, "Date", data.saleDate, col1, y, 50);
  field(page, regular, bold, "Date", "_______________", col2, y, 50);

  y -= 24;
  drawLine(page, 40, y, width - 40, y, 0.5);
  y -= 14;
  page.drawText("This document serves as a legally binding contract under Florida Statute 319.22. Retain a copy for your records.", {
    x: 40, y, size: 7, font: italic, color: rgb(0.55, 0.55, 0.55),
  });

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}

// ─── Email Delivery ────────────────────────────────────────────────────────────

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export async function emailBillOfSale(
  to: string,
  sellerName: string,
  vehicleDescription: string,
  pdfBuffer: Buffer,
  config: SmtpConfig
): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
  });

  await transporter.sendMail({
    from: `"FLCarbuys" <${config.from || config.user}>`,
    to,
    subject: `Your Bill of Sale — ${vehicleDescription}`,
    text: `Hi ${sellerName},\n\nThank you for selling your ${vehicleDescription} to FLCarbuys. Attached is your signed Bill of Sale / Notice of Sale (Florida Form HSMV 82050) for your records.\n\nIf you have any questions, reply to this email or call us directly.\n\nBest,\nFLCarbuys Team`,
    html: `<p>Hi <strong>${sellerName}</strong>,</p><p>Thank you for selling your <strong>${vehicleDescription}</strong> to FLCarbuys. Attached is your signed Bill of Sale / Notice of Sale (Florida Form HSMV 82050) for your records.</p><p>If you have any questions, reply to this email or call us directly.</p><p>Best,<br/>FLCarbuys Team</p>`,
    attachments: [
      {
        filename: `FLCarbuys_BillOfSale_${vehicleDescription.replace(/\s+/g, "_")}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });
}

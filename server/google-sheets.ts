import { google } from 'googleapis';
import { log } from './index';

let connectionSettings: any;

async function getAccessToken() {
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? 'repl ' + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? 'depl ' + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=google-sheet',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  const accessToken = connectionSettings?.settings?.access_token || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!connectionSettings || !accessToken) {
    throw new Error('Google Sheet not connected');
  }
  return accessToken;
}

async function getUncachableGoogleSheetClient() {
  const accessToken = await getAccessToken();
  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });
  return google.sheets({ version: 'v4', auth: oauth2Client });
}

const SHEET_HEADERS = [
  "Date Added", "HOT", "Title", "Price", "Year", "Make", "Model",
  "Mileage", "VIN", "Exterior Color", "Transmission", "Drive Type",
  "Fuel Type", "Engine", "Seller", "Phone", "Address", "Listing URL"
];

export async function createLeadSheet(title: string): Promise<string> {
  const sheets = await getUncachableGoogleSheetClient();

  const response = await sheets.spreadsheets.create({
    requestBody: {
      properties: { title },
      sheets: [{
        properties: {
          title: "Leads",
          gridProperties: { frozenRowCount: 1 }
        }
      }]
    }
  });

  const spreadsheetId = response.data.spreadsheetId!;

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: "Leads!A1",
    valueInputOption: "RAW",
    requestBody: { values: [SHEET_HEADERS] }
  });

  const sheetId = response.data.sheets?.[0]?.properties?.sheetId || 0;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.15, green: 0.15, blue: 0.2 },
              textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }
            }
          },
          fields: "userEnteredFormat(backgroundColor,textFormat)"
        }
      }]
    }
  });

  log(`Created Google Sheet: ${spreadsheetId}`, "sheets");
  return spreadsheetId;
}

export async function appendLeadsToSheet(spreadsheetId: string, leads: any[]): Promise<number> {
  const sheets = await getUncachableGoogleSheetClient();
  const now = new Date().toLocaleDateString("en-US", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit"
  });

  const rows = leads.map(lead => [
    now,
    lead.isHot === 1 ? "YES" : "",
    lead.title || "",
    lead.price ? `$${lead.price.toLocaleString()}` : "",
    lead.year || "",
    lead.make || "",
    lead.model || "",
    lead.mileage ? lead.mileage.toLocaleString() : "",
    lead.vin || "",
    lead.exteriorColor || "",
    lead.transmission || "",
    lead.driveType || "",
    lead.fuelType || "",
    lead.engine || "",
    lead.dealerName || "",
    lead.dealerPhone || "",
    lead.dealerAddress || "",
    lead.listingUrl || ""
  ]);

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "Leads!A:R",
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: rows }
  });

  log(`Appended ${rows.length} leads to sheet ${spreadsheetId}`, "sheets");
  return rows.length;
}

export async function getSheetTitle(spreadsheetId: string): Promise<string> {
  const sheets = await getUncachableGoogleSheetClient();
  const response = await sheets.spreadsheets.get({ spreadsheetId, fields: "properties.title" });
  return response.data.properties?.title || "Untitled";
}

export async function createAuctionRunListSheet(auctionName: string, vehicles: any[]): Promise<string> {
  const sheets = await getUncachableGoogleSheetClient();

  const headers = [
    "Year", "Make", "Model", "Mileage", "Asking/Bid",
    "MMR Wholesale", "Est Retail", "Gap $", "Gap %",
    "Verdict", "Est Net Profit", "VIN", "Listing URL",
    "Source", "Notes",
  ];

  const verdictColors: Record<string, { red: number; green: number; blue: number }> = {
    "SNIPE IT":  { red: 0.0,  green: 0.35, blue: 0.18 },
    "GOOD DEAL": { red: 0.0,  green: 0.18, blue: 0.45 },
    "FAIR":      { red: 0.38, green: 0.28, blue: 0.0  },
    "RISK":      { red: 0.38, green: 0.0,  blue: 0.0  },
  };

  const dataRows = vehicles.map((v: any) => {
    const mmr = v.mmr;
    const net = mmr && v.price
      ? Math.round((mmr.retail - v.price - 1900 - (v.price * 0.025 + 350) - 360 - 350) * 0.97)
      : null;

    const cells = [
      v.year        ? String(v.year) : "",
      v.make        || "",
      v.model       || "",
      v.mileage     ? v.mileage.toLocaleString() : "",
      v.price       ? `$${v.price.toLocaleString()}` : "",
      mmr           ? `$${mmr.mmr.toLocaleString()}` : "",
      mmr           ? `$${mmr.retail.toLocaleString()}` : "",
      mmr && v.price ? `$${mmr.gap.toLocaleString()}` : "",
      mmr           ? `${mmr.gapPct}%` : "",
      mmr?.verdictLabel || "",
      net !== null  ? `$${net.toLocaleString()}` : "",
      v.vin         || "",
      v.listingUrl  || "",
      v.source      || "",
      v.notes       || "",
    ];

    return {
      values: cells.map((cell, colIdx) => {
        const isVerdictCol = colIdx === 9;
        const bgColor = isVerdictCol && verdictColors[cell] ? verdictColors[cell] : null;
        return {
          userEnteredValue: { stringValue: cell },
          userEnteredFormat: bgColor ? { backgroundColor: bgColor } : {},
        };
      }),
    };
  });

  const title = `${auctionName} — ${new Date().toLocaleDateString()} — Lead Hunter`;

  const response = await sheets.spreadsheets.create({
    requestBody: {
      properties: { title },
      sheets: [{
        properties: { title: "Run List", gridProperties: { frozenRowCount: 1 } },
        data: [{
          startRow: 0,
          startColumn: 0,
          rowData: [
            {
              values: headers.map(h => ({
                userEnteredValue: { stringValue: h },
                userEnteredFormat: {
                  backgroundColor: { red: 0.067, green: 0.133, blue: 0.2 },
                  textFormat: { bold: true, foregroundColor: { red: 0.8, green: 0.9, blue: 1.0 } },
                },
              })),
            },
            ...dataRows,
          ],
        }],
      }],
    },
  });

  const spreadsheetId = response.data.spreadsheetId!;
  log(`Created auction run list sheet: ${spreadsheetId}`, "sheets");
  return spreadsheetId;
}

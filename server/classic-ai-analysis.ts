import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

interface ClassicLeadForAnalysis {
  title: string;
  price: string | number | null;
  location?: string | null;
  year?: number | null;
  make?: string | null;
  model?: string | null;
}

export interface ClassicAiResult {
  index: number;
  deal_score: number;
  auction_estimate_low: number;
  auction_estimate_high: number;
  valuation_confidence: number;
  era: string;
  restoration_status: string;
  body_style: string;
  ai_reasoning: string;
  agent_status: "Completed" | "Flagged";
}

const CLASSIC_SYSTEM_PROMPT = `You are an expert classic car appraiser and collector car market analyst. You analyze listings for classic cars, hot rods, muscle cars, and collector vehicles.

For EACH listing, return:
- deal_score (integer 0-100): How good of a deal this appears to be. 100 = incredible deal, bargain-priced gem. 0 = overpriced or uninteresting.
- auction_estimate_low (integer): Low end of estimated auction/market value in USD based on recent Bring a Trailer, Barrett-Jackson, Mecum, and Hemmings sales data.
- auction_estimate_high (integer): High end of estimated auction/market value in USD.
- valuation_confidence (integer 0-100): How confident you are in the valuation. Lower for rare/unusual vehicles, higher for well-known models with established markets.
- era (string): One of "Pre-War", "1940s", "1950s", "1960s", "1970s", "1980s", "1990s", or "Modern Classic"
- restoration_status (string): One of "Original", "Restored", "Project", "Restomod", "Modified", "Barn Find", "Unknown"
- body_style (string): e.g. "Coupe", "Convertible", "Sedan", "Truck", "Wagon", "SUV", "Roadster"
- ai_reasoning (string, 2-3 sentences): Your analysis including why the deal score is what it is, any red flags or highlights, and market context.
- agent_status (string): "Flagged" if deal_score >= 75 (potential great deal worth immediate attention), otherwise "Completed".

Deal scoring signals:
- Listed price well below typical auction results for that model/year/condition = high score
- Barn find or estate sale language = higher score (motivated seller)
- Project car priced right = moderate-high score
- Rare or desirable model (matching numbers, special editions) = boost score
- Overpriced relative to market = low score
- Missing key details (no photos mentioned, vague description) = lower confidence
- Well-documented with good photos = higher confidence

Respond with valid JSON: { "analyses": [{ "index": number, "deal_score": number, "auction_estimate_low": number, "auction_estimate_high": number, "valuation_confidence": number, "era": string, "restoration_status": string, "body_style": string, "ai_reasoning": string, "agent_status": string }] }
The "index" must match the listing number (1-based).`;

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

export async function analyzeClassicLeadsBatched(
  leads: ClassicLeadForAnalysis[],
  onBatchComplete?: (batchNum: number, totalBatches: number, results: ClassicAiResult[]) => void
): Promise<ClassicAiResult[]> {
  if (!process.env.OPENAI_API_KEY) {
    console.log("[ClassicAI] No OPENAI_API_KEY set, skipping AI analysis");
    return [];
  }

  const capped = leads.slice(0, 30);
  const totalBatches = Math.ceil(capped.length / BATCH_SIZE);
  const allResults: ClassicAiResult[] = [];

  for (let batchStart = 0; batchStart < capped.length; batchStart += BATCH_SIZE) {
    const batch = capped.slice(batchStart, batchStart + BATCH_SIZE);
    const batchNum = Math.floor(batchStart / BATCH_SIZE) + 1;

    const summaries = batch.map((l, i) => {
      const globalIndex = batchStart + i + 1;
      const yearStr = l.year ? `${l.year}` : "Unknown Year";
      const makeModel = [l.make, l.model].filter(Boolean).join(" ") || "Unknown";
      return `${globalIndex}. Title: "${l.title}" | Year: ${yearStr} | Make/Model: ${makeModel} | Price: ${l.price || "N/A"} | Location: ${l.location || "Unknown"}`;
    }).join("\n");

    try {
      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: CLASSIC_SYSTEM_PROMPT },
          {
            role: "user",
            content: `Analyze these ${batch.length} classic/collector car listings (batch ${batchNum} of ${totalBatches}) for deal quality and market valuation:\n\n${summaries}`,
          },
        ],
      });

      const content = response.choices[0]?.message?.content;
      if (content) {
        const parsed = JSON.parse(content);
        if (parsed.analyses && Array.isArray(parsed.analyses)) {
          allResults.push(...parsed.analyses);
          onBatchComplete?.(batchNum, totalBatches, parsed.analyses);
        }
      }
    } catch (e: any) {
      console.error(`[ClassicAI] Batch ${batchNum}/${totalBatches} failed: ${e.message}`);
    }

    if (batchStart + BATCH_SIZE < capped.length) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
    }
  }

  return allResults;
}

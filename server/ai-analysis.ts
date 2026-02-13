import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

interface LeadForAnalysis {
  title: string;
  price: string | number | null;
  location?: string;
}

interface AiAnalysisResult {
  index: number;
  motivation_score: number;
  ai_reasoning: string;
  agent_status: "Completed" | "Flagged";
}

const SYSTEM_PROMPT = `You are an AI agent analyzing car-for-sale listings from Craigslist to assess seller motivation and urgency. For EACH listing, return:
- motivation_score (integer 0-100): How motivated the seller appears. Higher = more urgent.
- ai_reasoning (string, 1-2 sentences): Why you assigned this score.
- agent_status (string): "Flagged" if motivation_score >= 85 (high-intent seller), otherwise "Completed".

Motivation signals to evaluate:
- Urgency language: "must sell", "need gone", "moving", "ASAP", "today only", "desperate"
- Price flexibility: "OBO", "or best offer", "negotiable", "price reduced", "price drop", "firm" (low motivation)
- Below-market pricing: Unusually low price for the vehicle year/type
- Emotional cues: "hate to sell", "divorce", "downsizing", "lost job"
- Time pressure: "this week", "by Friday", "leaving town", "deployed"
- Clean/neutral listings with fair pricing get moderate scores (30-55)
- Dealer-like or overpriced listings get low scores (10-30)

Respond with valid JSON: { "analyses": [{ "index": number, "motivation_score": number, "ai_reasoning": string, "agent_status": string }] }
The "index" must match the listing number (1-based).`;

const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;

export async function analyzeLeadsBatched(
  leads: LeadForAnalysis[],
  onBatchComplete?: (batchNum: number, totalBatches: number, results: AiAnalysisResult[]) => void
): Promise<AiAnalysisResult[]> {
  if (!process.env.OPENAI_API_KEY) {
    console.log("[AI] No OPENAI_API_KEY set, skipping AI analysis");
    return [];
  }

  const capped = leads.slice(0, 30);
  const totalBatches = Math.ceil(capped.length / BATCH_SIZE);
  const allResults: AiAnalysisResult[] = [];

  for (let batchStart = 0; batchStart < capped.length; batchStart += BATCH_SIZE) {
    const batch = capped.slice(batchStart, batchStart + BATCH_SIZE);
    const batchNum = Math.floor(batchStart / BATCH_SIZE) + 1;

    const summaries = batch.map((l, i) => {
      const globalIndex = batchStart + i + 1;
      return `${globalIndex}. Title: "${l.title}" | Price: ${l.price || "N/A"} | Location: ${l.location || "Unknown"}`;
    }).join("\n");

    try {
      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        temperature: 0.3,
        max_tokens: 1000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Analyze these ${batch.length} car listings (batch ${batchNum} of ${totalBatches}) for seller motivation:\n\n${summaries}`,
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
      console.error(`[AI] Batch ${batchNum}/${totalBatches} failed: ${e.message}`);
    }

    if (batchStart + BATCH_SIZE < capped.length) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
    }
  }

  return allResults;
}

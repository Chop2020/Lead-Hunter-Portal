export function extractVinFromText(text: string): string | null {
  if (!text) return null;
  const vinPattern = /\b([A-HJ-NPR-Z0-9]{17})\b/gi;
  const matches = text.match(vinPattern);
  if (!matches) return null;
  const valid = matches.filter((v) => {
    if (/^\d+$/.test(v)) return false;
    if (/^(.)\1+$/.test(v)) return false;
    if (v.toUpperCase().includes("IIIIIII")) return false;
    return true;
  });
  return valid[0]?.toUpperCase() ?? null;
}

import { builtinScheduleCodes } from "./departments";
import { parseCatalog, parseWebsite } from "./parser";
import type { ParsedSource } from "./types";

export async function fetchLiveSchedule() {
  const entries = await Promise.all(
    builtinScheduleCodes().map(async (code) => {
      try {
        const response = await fetch(`/local/schedule/${encodeURIComponent(code)}.html`, {
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) return null;
        const html = await response.text();
        const days = parseWebsite(html);
        if (!days.length) return null;
        return [code, { code, days, catalog: parseCatalog(html) }] as const;
      } catch {
        return null;
      }
    }),
  );
  const sources: Record<string, ParsedSource> = {};
  for (const entry of entries) {
    if (entry) sources[entry[0]] = entry[1];
  }
  return { live: Object.keys(sources).length > 0, sources };
}

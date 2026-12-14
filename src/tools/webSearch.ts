import { decodeHtmlEntities, fetchPublicPage } from "./fetchUrl";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

function getAttribute(attributes: string, name: string): string {
  const match = attributes.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim());
}

function resolveResultUrl(href: string): string | undefined {
  try {
    let url = new URL(decodeHtmlEntities(href), "https://html.duckduckgo.com");
    if (url.hostname === "duckduckgo.com" || url.hostname.endsWith(".duckduckgo.com")) {
      const target = url.searchParams.get("uddg");
      if (!target) return undefined;
      url = new URL(target);
    }
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function parseDuckDuckGoResults(html: string, limit = 8): WebSearchResult[] {
  const anchors = [...html.matchAll(/<a\b([^>]*\bclass\s*=\s*(?:"[^"]*\bresult__a\b[^"]*"|'[^']*\bresult__a\b[^']*')[^>]*)>([\s\S]*?)<\/a\s*>/gi)];
  const results: WebSearchResult[] = [];
  for (let index = 0; index < anchors.length && results.length < limit; index++) {
    const anchor = anchors[index];
    const href = getAttribute(anchor[1], "href");
    const url = resolveResultUrl(href);
    const title = htmlToPlainText(anchor[2]);
    if (!url || !title) continue;

    const start = (anchor.index ?? 0) + anchor[0].length;
    const end = index + 1 < anchors.length ? anchors[index + 1].index ?? html.length : html.length;
    const following = html.slice(start, Math.min(end, start + 6000));
    const snippetMatch = following.match(/<([a-z][\w:-]*)\b[^>]*class\s*=\s*(?:"[^"]*\bresult__snippet\b[^"]*"|'[^']*\bresult__snippet\b[^']*')[^>]*>([\s\S]*?)<\/\1\s*>/i);
    results.push({
      title,
      url,
      snippet: snippetMatch ? htmlToPlainText(snippetMatch[2]) : ""
    });
  }
  return results;
}

export async function searchPublicWeb(
  query: string,
  limit = 8,
  signal?: AbortSignal
): Promise<string> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) throw new Error("Enter a search query.");
  if (normalizedQuery.length > 400) throw new Error("Search queries must be 400 characters or fewer.");
  const resultLimit = Number.isFinite(limit) ? Math.min(10, Math.max(1, Math.floor(limit))) : 8;
  const endpoint = new URL("https://html.duckduckgo.com/html/");
  endpoint.searchParams.set("q", normalizedQuery);
  const page = await fetchPublicPage(endpoint.toString(), signal);
  if (page.status < 200 || page.status >= 300) {
    throw new Error(`DuckDuckGo search returned HTTP ${page.status}.`);
  }
  const results = parseDuckDuckGoResults(page.body, resultLimit);
  if (results.length === 0) {
    return `No web results were found for: ${normalizedQuery}`;
  }
  return [
    `Web results for: ${normalizedQuery}`,
    ...results.map((result, index) => [
      `${index + 1}. ${result.title}`,
      `URL: ${result.url}`,
      result.snippet ? `Snippet: ${result.snippet}` : ""
    ].filter(Boolean).join("\n"))
  ].join("\n\n");
}

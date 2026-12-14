import { lookup } from "node:dns";
import { isIP } from "node:net";
import * as http from "node:http";
import * as https from "node:https";
import type { IncomingMessage, RequestOptions } from "node:http";

const maxResponseBytes = 1024 * 1024;
const maxRedirects = 4;
const requestTimeoutMs = 10000;
const maxExtractedCharacters = 6000;

export interface PublicPage {
  url: URL;
  status: number;
  contentType: string;
  body: string;
}

function isPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) {
    return false;
  }
  const [a, b, c] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isPublicIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (isIP(mapped) === 4) return isPublicIpv4(mapped);
    return false;
  }
  const firstGroup = Number.parseInt(normalized.split(":")[0] || "0", 16);
  return (
    Number.isInteger(firstGroup) &&
    firstGroup >= 0x2000 &&
    firstGroup <= 0x3fff &&
    !normalized.startsWith("2001:db8:") &&
    !normalized.startsWith("2001:0000:") &&
    !normalized.startsWith("2001:0002:") &&
    !normalized.startsWith("2001:0010:") &&
    !normalized.startsWith("2001:0020:")
  );
}

function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPublicIpv4(address);
  if (version === 6) return isPublicIpv6(address);
  return false;
}

export function selectValidatedAddress(
  addresses: Array<{ address: string; family: number }>,
  family?: number
): { address: string; family: number } | undefined {
  return addresses.find((candidate) => !family || candidate.family === family) ?? addresses[0];
}

async function resolvePublicHost(hostname: string): Promise<Array<{ address: string; family: number }>> {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const version = isIP(host);
  if (version) {
    if (!isPublicAddress(host)) throw new Error("This tool only fetches public internet URLs.");
    return [{ address: host, family: version }];
  }
  if (
    !host ||
    host === "localhost" ||
    /\.(?:localhost|local|internal|test|invalid|example)$/i.test(host)
  ) {
    throw new Error("This tool only fetches public internet URLs.");
  }
  const addresses = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    lookup(host, { all: true, verbatim: true }, (error, results) => {
      if (error) reject(error);
      else resolve(results);
    });
  });
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("This URL does not resolve exclusively to public internet addresses.");
  }
  return addresses;
}

function requestPage(url: URL, signal?: AbortSignal): Promise<IncomingMessage> {
  return resolvePublicHost(url.hostname).then((addresses) => new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    let settled = false;
    const finishError = (error: Error): void => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const options: RequestOptions = {
      method: "GET",
      headers: {
        Accept: "text/html, text/plain, application/json, application/xml, text/xml;q=0.9",
        "User-Agent": "NoshahiDevs-AI-Coding-Agent/1.0"
      },
      lookup: ((hostname: string, lookupOptions: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        const family = lookupOptions && "family" in lookupOptions
          ? Number(lookupOptions.family)
          : undefined;
        const selected = selectValidatedAddress(addresses, family);
        if (!selected) {
          callback(new Error("No validated public address is available."));
        } else if (lookupOptions?.all) {
          callback(null, addresses);
        } else {
          callback(null, selected.address, selected.family);
        }
      }) as RequestOptions["lookup"]
    };
    const request = transport.request(url, options, (response) => {
      settled = true;
      resolve(response);
    });
    request.setTimeout(requestTimeoutMs, () => {
      request.destroy(new Error("The webpage request timed out."));
    });
    const abort = (): void => {
      request.destroy(new Error("The webpage request was cancelled."));
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    request.once("error", finishError);
    request.once("close", () => {
      signal?.removeEventListener("abort", abort);
    });
    request.end();
  }));
}

export function decodeHtmlEntities(text: string): string {
  const decodeCodePoint = (value: string, radix: number, original: string): string => {
    const codePoint = Number.parseInt(value, radix);
    if (
      !Number.isInteger(codePoint) ||
      codePoint < 0 ||
      codePoint > 0x10ffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) return original;
    return String.fromCodePoint(codePoint);
  };
  return text
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (match, code: string) => decodeCodePoint(code, 10, match))
    .replace(/&#x([\da-f]+);/gi, (match, code: string) => decodeCodePoint(code, 16, match))
    .replace(/&(?:#\d+|#x[\da-f]+|[a-z][\da-z]+);/gi, " ")
    .trim();
}

export function htmlToText(html: string): string {
  return decodeHtmlEntities(html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim());
}

export function extractHtmlMetadata(html: string): { title: string; description: string } {
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  let title = titleMatch ? htmlToText(titleMatch[1]) : "";
  let description = "";
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attributes: Record<string, string> = {};
    for (const match of tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
    }
    const key = (attributes.property ?? attributes.name ?? "").toLowerCase();
    if (!title && key === "og:title") title = decodeHtmlEntities(attributes.content ?? "");
    if (!description && (key === "og:description" || key === "description")) {
      description = decodeHtmlEntities(attributes.content ?? "");
    }
  }
  return { title, description };
}

export function isYoutubeVideoUrl(url: URL): boolean {
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  if (hostname === "youtu.be") return url.pathname.length > 1;
  if (hostname !== "youtube.com" && hostname !== "m.youtube.com") return false;
  return url.pathname === "/watch" || /^\/shorts\/[^/]+/.test(url.pathname);
}

async function readResponse(response: IncomingMessage, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const abort = (): void => {
      response.destroy(new Error("The webpage request was cancelled."));
    };
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    response.on("data", (chunk: Buffer | string) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > maxResponseBytes) {
        response.destroy(new Error("The webpage response exceeded the 1 MB size limit."));
        return;
      }
      chunks.push(bytes);
    });
    response.once("end", () => {
      signal?.removeEventListener("abort", abort);
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    response.once("error", (error) => {
      signal?.removeEventListener("abort", abort);
      reject(error);
    });
  });
}

export async function fetchPublicPage(input: string, signal?: AbortSignal): Promise<PublicPage> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Enter a complete public URL beginning with http:// or https://.");
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password
  ) {
    throw new Error("Only public http:// and https:// URLs without embedded credentials are supported.");
  }

  for (let redirect = 0; redirect <= maxRedirects; redirect++) {
    if (signal?.aborted) throw new Error("The webpage request was cancelled.");
    const response = await requestPage(url, signal);
    const status = response.statusCode ?? 0;
    if ([301, 302, 303, 307, 308].includes(status)) {
      const location = response.headers.location;
      response.resume();
      if (!location) throw new Error(`The webpage returned HTTP ${status} without a redirect location.`);
      if (redirect === maxRedirects) throw new Error("The webpage redirected too many times.");
      const next = new URL(location, url);
      if ((next.protocol !== "http:" && next.protocol !== "https:") || next.username || next.password) {
        throw new Error("The webpage redirected to an unsupported URL.");
      }
      url = next;
      continue;
    }

    const contentType = response.headers["content-type"] ?? "unknown";
    if (!/^text\/|^(?:application\/(?:json|xml|xhtml\+xml|javascript))\b/i.test(contentType)) {
      response.resume();
      throw new Error(`This URL returned ${contentType}, not a readable text webpage. Paste its text or HTML and I can review it.`);
    }
    const body = await readResponse(response, signal);
    return { url, status, contentType, body };
  }
  throw new Error("The webpage redirected too many times.");
}

function extractReadableText(page: PublicPage): string {
  return page.contentType.toLowerCase().includes("html")
    ? htmlToText(page.body)
    : page.body.replace(/\r\n/g, "\n").trim();
}

function formatWebpage(page: PublicPage): string {
  const metadata = page.contentType.toLowerCase().includes("html")
    ? extractHtmlMetadata(page.body)
    : { title: "", description: "" };
  const cleanContent = extractReadableText(page);
  if (!cleanContent) {
    throw new Error("This webpage did not contain readable text. Paste its text or HTML and I can review it.");
  }
  const excerpt = cleanContent.slice(0, maxExtractedCharacters);
  return [
    `URL: ${page.url.toString()}`,
    `HTTP status: ${page.status}`,
    `Content-Type: ${page.contentType}`,
    metadata.title ? `Title: ${metadata.title}` : "",
    metadata.description ? `Description: ${metadata.description}` : "",
    `Extracted text${cleanContent.length > excerpt.length ? ` (first ${maxExtractedCharacters} characters)` : ""}:`,
    excerpt
  ].filter(Boolean).join("\n");
}

export async function fetchPublicUrl(input: string, signal?: AbortSignal): Promise<string> {
  let requestedUrl: URL;
  try {
    requestedUrl = new URL(input);
  } catch {
    throw new Error("Enter a complete public URL beginning with http:// or https://.");
  }
  if (
    (requestedUrl.protocol !== "http:" && requestedUrl.protocol !== "https:") ||
    requestedUrl.username ||
    requestedUrl.password
  ) {
    throw new Error("Only public http:// and https:// URLs without embedded credentials are supported.");
  }
  if (isYoutubeVideoUrl(requestedUrl)) {
    let page: PublicPage | undefined;
    let pageError = "";
    try {
      page = await fetchPublicPage(input, signal);
    } catch (error) {
      pageError = error instanceof Error ? error.message : String(error);
    }

    const oembedUrl = new URL("https://www.youtube.com/oembed");
    oembedUrl.searchParams.set("url", requestedUrl.toString());
    oembedUrl.searchParams.set("format", "json");
    let oembed: Record<string, unknown> | undefined;
    let oembedError = "";
    try {
      const response = await fetchPublicPage(oembedUrl.toString(), signal);
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`YouTube oEmbed returned HTTP ${response.status}.`);
      }
      const parsed: unknown = JSON.parse(response.body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        oembed = parsed as Record<string, unknown>;
      } else {
        throw new Error("YouTube returned unexpected oEmbed data.");
      }
    } catch (error) {
      oembedError = error instanceof Error ? error.message : String(error);
    }

    const metadata = page ? extractHtmlMetadata(page.body) : { title: "", description: "" };
    const title = stringValue(oembed?.title) || metadata.title;
    const creator = stringValue(oembed?.author_name);
    const thumbnail = stringValue(oembed?.thumbnail_url);
    const description = metadata.description;
    if (!title && !creator && !thumbnail && !description) {
      throw new Error(`Could not retrieve YouTube video metadata. ${oembedError || pageError || "The page did not expose readable metadata."}`);
    }
    return [
      `URL: ${requestedUrl.toString()}`,
      title ? `Video title: ${title}` : "",
      creator ? `Creator/channel: ${creator}` : "",
      thumbnail ? `Thumbnail: ${thumbnail}` : "",
      description ? `Description: ${description.slice(0, maxExtractedCharacters)}` : "",
      page ? `Page HTTP status: ${page.status}` : `Page metadata unavailable: ${pageError}`,
      oembedError ? `oEmbed note: ${oembedError}` : "",
      "Video playback and audio were not streamed or analyzed."
    ].filter(Boolean).join("\n");
  }

  const page = await fetchPublicPage(input, signal);
  return formatWebpage(page);
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

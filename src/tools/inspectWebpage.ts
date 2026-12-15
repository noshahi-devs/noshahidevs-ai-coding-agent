import { fetchPublicUrl } from "./fetchUrl";

export interface WebpageInspection {
  url: string;
  title: string;
  screenshotDataUrl?: string;
  domSummary: string;
  consoleErrors: string[];
  failedRequests: string[];
  fallback?: string;
}

export function validateInspectionUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("inspect_webpage requires a valid HTTP or HTTPS URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("inspect_webpage only allows HTTP and HTTPS URLs.");
  }
  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }
  return url.toString();
}

export function truncateInspectionPayload(
  payload: WebpageInspection,
  maxCharacters = 12000
): WebpageInspection {
  return {
    ...payload,
    domSummary: payload.domSummary.slice(0, maxCharacters),
    consoleErrors: payload.consoleErrors.slice(0, 20).map((item) => item.slice(0, 1000)),
    failedRequests: payload.failedRequests.slice(0, 20).map((item) => item.slice(0, 1000))
  };
}

export async function inspectWebpage(
  value: string,
  signal?: AbortSignal,
  selector?: string
): Promise<WebpageInspection> {
  const url = validateInspectionUrl(value);
  try {
    const playwright = await import("playwright-core");
    const browser = await playwright.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const consoleErrors: string[] = [];
      const failedRequests: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("pageerror", (error) => consoleErrors.push(error.message));
      page.on("response", (response) => {
        if (response.status() >= 400) {
          failedRequests.push(`${response.status()} ${response.url()}`);
        }
      });
      await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(300);
      const target = selector ? page.locator(selector).first() : page;
      const screenshot = await target.screenshot({ fullPage: selector ? false : true, type: "png" });
      const title = await page.title();
      const domSummary = await page.evaluate((cssSelector) => {
        const browserGlobal = globalThis as any;
        const root = cssSelector
          ? browserGlobal.document.querySelector(cssSelector)
          : browserGlobal.document.body;
        if (!root) return `Selector not found: ${cssSelector}`;
        const elements: any[] = Array.from(root.querySelectorAll("header,nav,main,section,aside,footer,button,input,form"))
          .slice(0, 80);
        return elements.map((element) => {
          const style = browserGlobal.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          const tag = element.tagName.toLowerCase();
          const label = element.innerText?.trim().slice(0, 80) ||
            element.placeholder?.trim() ||
            element.getAttribute("aria-label") ||
            "";
          return [
            `<${tag}>`,
            label ? `text="${label}"` : "",
            `x=${Math.round(rect.x)},y=${Math.round(rect.y)},w=${Math.round(rect.width)},h=${Math.round(rect.height)}`,
            `display=${style.display},position=${style.position},overflow=${style.overflow}`,
            `color=${style.color},bg=${style.backgroundColor},font=${style.fontSize} ${style.fontFamily}`
          ].filter(Boolean).join(" ");
        }).join("\n");
      }, selector);
      return truncateInspectionPayload({
        url,
        title,
        screenshotDataUrl: `data:image/png;base64,${screenshot.toString("base64")}`,
        domSummary,
        consoleErrors,
        failedRequests
      });
    } finally {
      await browser.close();
    }
  } catch (error) {
    let htmlFallback = "";
    try {
      htmlFallback = await fetchPublicUrl(url, signal);
    } catch {
      // Keep the browser setup message as the primary actionable result.
    }
    return truncateInspectionPayload({
      url,
      title: "",
      domSummary: htmlFallback.slice(0, 12000),
      consoleErrors: [],
      failedRequests: [],
      fallback:
        `Browser launch failed. Install a Chromium browser and run "npx playwright install chromium". ` +
        `Using HTTP HTML/metadata fallback instead. ${error instanceof Error ? error.message : String(error)}`
    });
  }
}

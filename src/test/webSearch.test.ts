import assert from "node:assert/strict";
import test from "node:test";
import { parseDuckDuckGoResults } from "../tools/webSearch";

test("web_search extracts result titles, redirect URLs, and snippets", () => {
  const html = `<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdocs">Example &amp; Docs</a><a class="result__snippet">A <b>helpful</b> snippet.</a></div>`;
  assert.deepEqual(parseDuckDuckGoResults(html), [{
    title: "Example & Docs",
    url: "https://example.com/docs",
    snippet: "A helpful snippet."
  }]);
});

test("web_search ignores unsupported result protocols and respects its result limit", () => {
  const html = [
    `<a class="result__a" href="javascript:alert(1)">Unsafe</a>`,
    `<a class="result__a" href="https://example.com/one">One</a>`,
    `<a class="result__a" href="https://example.com/two">Two</a>`
  ].join("");
  assert.deepEqual(parseDuckDuckGoResults(html, 1).map(({ title }) => title), ["One"]);
});

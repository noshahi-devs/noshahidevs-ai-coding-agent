import assert from "node:assert/strict";
import test from "node:test";
import {
  extractHtmlMetadata,
  fetchPublicUrl,
  htmlToText,
  isYoutubeVideoUrl,
  selectValidatedAddress
} from "../tools/fetchUrl";

test("fetch_url accepts only public HTTP and HTTPS URLs", async () => {
  await assert.rejects(fetchPublicUrl("file:///C:/Windows/win.ini"), /Only public http:\/\/ and https:\/\//);
  await assert.rejects(fetchPublicUrl("http://user:password@example.com"), /without embedded credentials/);
  await assert.rejects(fetchPublicUrl("http://127.0.0.1"), /only fetches public internet URLs/);
  await assert.rejects(fetchPublicUrl("http://169.254.169.254/latest/meta-data"), /only fetches public internet URLs/);
  await assert.rejects(fetchPublicUrl("http://[::1]"), /only fetches public internet URLs/);
  await assert.rejects(fetchPublicUrl("http://localhost"), /only fetches public internet URLs/);
});

test("URL lookup falls back to another validated address when the requested family is unavailable", () => {
  const ipv6 = { address: "2606:4700:4700::1111", family: 6 };
  assert.deepEqual(selectValidatedAddress([ipv6], 4), ipv6);
});

test("fetch_url recognizes supported YouTube video URL forms", () => {
  assert.equal(isYoutubeVideoUrl(new URL("https://www.youtube.com/watch?v=abc")), true);
  assert.equal(isYoutubeVideoUrl(new URL("https://youtube.com/shorts/abc")), true);
  assert.equal(isYoutubeVideoUrl(new URL("https://youtu.be/abc")), true);
  assert.equal(isYoutubeVideoUrl(new URL("https://youtube.com/channel/abc")), false);
});

test("webpage extraction returns title and description and removes scripts and styles", () => {
  const html = `<html><head><title>Docs &amp; Guide</title><meta property="og:description" content="A useful page"></head><body><p>Readable text</p><script>secret()</script><style>.hidden{}</style></body></html>`;
  assert.deepEqual(extractHtmlMetadata(html), {
    title: "Docs & Guide",
    description: "A useful page"
  });
  assert.equal(htmlToText(html), "Docs & Guide Readable text");
});

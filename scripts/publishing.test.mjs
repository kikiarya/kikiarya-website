import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { convertBlocks, toSections } from "./notion-blocks.mjs";
import { createNotionApi } from "./notion-api.mjs";
import { materializeImages, publicIPv4, downloadImage } from "./notion-media.mjs";
import { handleWebhook } from "../lib/publishing/webhook.mjs";
import { publish, verifyDeployment } from "./publish-content.mjs";

const rich = text => [{ type: "text", text: { content: text }, annotations: { bold: true } }];
test("rich links, nested lists, code and tables retain structure and searchable text", () => {
  const blocks = convertBlocks([
    { id: "h", type: "heading_2", heading_2: { rich_text: rich("方法") } },
    { id: "list", type: "bulleted_list_item", bulleted_list_item: { rich_text: rich("第一层") }, children: [{ id: "child", type: "numbered_list_item", numbered_list_item: { rich_text: rich("第二层") } }] },
    { id: "code", type: "code", code: { language: "javascript", rich_text: rich("a();\nb();") } },
    { id: "link", type: "paragraph", paragraph: { rich_text: [{ ...rich("来源")[0], href: "https://example.com" }] } },
    { id: "table", type: "table", table: { table_width: 1, has_column_header: true }, children: [{ type: "table_row", table_row: { cells: [rich("值")] } }] },
  ]);
  const [section] = toSections(blocks);
  assert.equal(section.id, "block-h"); assert.equal(section.blocks[0].children[0].type, "numbered_list_item");
  assert.equal(section.blocks[1].text[0].text, "a();\nb();"); assert.equal(section.blocks[2].text[0].href, "https://example.com/");
  assert.match(section.paragraphs.join("\n"), /第二层/); assert.match(section.paragraphs.join("\n"), /值/);
  assert.throws(() => convertBlocks([{ id: "bad", type: "embed", embed: {} }]), /bad/);
  assert.throws(() => convertBlocks([{ type: "paragraph", paragraph: { rich_text: [{ ...rich("bad")[0], href: "javascript:alert(1)" }] } }]), /http/);
});

test("rate limits and transient failures retry; authorization errors fail immediately", async () => {
  let calls = 0; const delays = [];
  const api = createNotionApi("test", { sleep: async ms => delays.push(ms), fetcher: async () => ++calls === 1 ? new Response("", { status: 429, headers: { "retry-after": "2" } }) : Response.json({ ok: true }) });
  assert.deepEqual(await api("/test"), { ok: true }); assert.ok(delays.includes(2000));
  calls = 0;
  await assert.rejects(createNotionApi("test", { sleep: async () => {}, fetcher: async () => { calls++; return new Response("", { status: 401 }); } })("/test"), /401/);
  assert.equal(calls, 1);
});

test("media rejects private destinations and produces stable local images without dry-run writes", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1", "100.64.0.1", "::1"]) assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4("8.8.8.8"), true);
  await assert.rejects(downloadImage("http://example.com/a.png"), /HTTPS/);
  const dir = await mkdtemp(join(tmpdir(), "notion-media-test-"));
  try {
    const buffer = await sharp({ create: { width: 4, height: 3, channels: 3, background: "#ffccdd" } }).png().toBuffer();
    const blocks = [{ id: "image", type: "image", src: "https://example.com/temporary" }];
    await materializeImages(blocks, dir, { dryRun: true, download: async () => buffer });
    assert.match(blocks[0].src, /^\/notion-media\/[a-f0-9]{64}\.webp$/); assert.equal(blocks[0].width, 4); assert.deepEqual(await readdir(dir), []);
    const fresh = [{ id: "image", type: "image", src: "https://example.com/rotated-token" }];
    await materializeImages(fresh, dir, { download: async () => buffer }); assert.equal(fresh[0].src, blocks[0].src); assert.equal((await readdir(dir)).length, 1);
  } finally { await rm(dir, { recursive: true }); }
});

const env = { NOTION_WEBHOOK_SECRET: "secret", NOTION_WORKSPACE_ID: "workspace", NOTION_SUBSCRIPTION_ID: "subscription", PUBLISH_GITHUB_TOKEN: "token", PUBLISH_GITHUB_REPOSITORY: "owner/repo", PUBLISH_GITHUB_REF: "main" };
const event = { id: "event-id", type: "page.content_updated", workspace_id: "workspace", subscription_id: "subscription" };
function request(body, signed = true) { const raw = JSON.stringify(body); return new Request("https://site.test/api/notion-webhook", { method: "POST", body: raw, headers: signed ? { "x-notion-signature": `sha256=${createHmac("sha256", "secret").update(raw).digest("hex")}` } : {} }); }
test("webhook only acknowledges a verified event after durable dispatch succeeds", async () => {
  let dispatched = 0;
  const send = async () => { dispatched++; return new Response(null, { status: 204 }); };
  assert.equal((await handleWebhook(request(event, false), env, send)).status, 401);
  assert.equal((await handleWebhook(request({ ...event, workspace_id: "other" }), env, send)).status, 403);
  assert.equal(dispatched, 0);
  assert.equal((await handleWebhook(request(event), env, send)).status, 202); assert.equal(dispatched, 1);
  assert.equal((await handleWebhook(request(event), env, async () => new Response("", { status: 503 }))).status, 502);
  assert.equal((await handleWebhook(request(event), {}, send)).status, 503);
});

test("initial verification never exposes the plaintext token", async () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicKey = keys.publicKey.export({ type: "spki", format: "pem" });
  let logged;
  const response = await handleWebhook(request({ verification_token: "secret-challenge" }, false), { NOTION_SETUP_PUBLIC_KEY: Buffer.from(publicKey).toString("base64") }, undefined, value => { logged = value; });
  assert.equal(response.status, 200); assert.ok(!logged.includes("secret-challenge")); assert.ok(!(await response.text()).includes("secret-challenge"));
  const encrypted = logged.slice("NOTION_VERIFICATION_ENCRYPTED=".length);
  assert.equal(privateDecrypt({ key: keys.privateKey, oaepHash: "sha256" }, Buffer.from(encrypted, "base64")).toString(), "secret-challenge");
});

test("publishing never promotes a failed build or failed staged verification; unchanged skips deploy", async () => {
  for (const failure of ["build", "verify", null]) {
    const states = []; let promoted = false;
    const args = { live: { version: "old" }, revision: "sha", sync: async () => ({ version: "new", posts: [] }), build: async () => { if (failure === "build") throw new Error("broken"); }, deploy: async () => "https://test.vercel.app", verify: async () => { if (failure === "verify") throw new Error("wrong version"); }, promote: async () => { promoted = true; }, report: async state => states.push(state) };
    if (failure) { await assert.rejects(publish(args)); assert.equal(promoted, false); assert.equal(states.at(-1).state, "failed"); }
    else { await publish(args); assert.equal(promoted, true); assert.equal(states.at(-1).state, "published"); }
  }
  await publish({ live: { version: "same", revision: "sha" }, revision: "sha", sync: async () => ({ version: "same" }), report: async () => {}, build: async () => { throw new Error("must skip"); } });
});

test("deployment check rejects a withdrawn route still returning 200", async () => {
  const fetcher = async url => url.pathname === "/api/content-version" ? Response.json({ version: "new", paths: [] }) : new Response("", { status: 200 });
  await assert.rejects(verifyDeployment("https://site.test", { version: "new", posts: [] }, ["/notes/withdrawn"], { fetcher }), /still reachable/);
});

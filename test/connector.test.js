import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { pinId } from "../src/board.js";
import { PinterestClient } from "../src/client.js";
import { GALLERY_TYPE, GALLERY_URI } from "../src/gallery.js";
import { authorizeUrl, startLogin, waitForCode } from "../src/login.js";
import { createServer } from "../src/server.js";

let dir;
before(async () => (dir = await mkdtemp(join(tmpdir(), "pinterest-mcp-"))));
after(() => rm(dir, { recursive: true, force: true }));

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status });
const config = (extra = {}) => ({
  apiBase: "https://api.pinterest.test/v5",
  appId: "app",
  appSecret: "secret",
  redirectUri: "http://localhost:0/callback",
  tokenFile: join(dir, "none.json"),
  ...extra,
});

async function connect(cfg, handler, options) {
  const calls = [];
  const fakeFetch = async (url, options) => {
    const call = { url: new URL(url), ...options };
    calls.push(call);
    return handler(call, calls.length);
  };
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new PinterestClient(cfg, fakeFetch), options).connect(a);
  const client = new Client({ name: "test", version: "1" }, { capabilities: options?.capabilities ?? {} });
  await client.connect(b);
  return { calls, client, call: (name, args = {}) => client.callTool({ name, arguments: args }) };
}

async function savedLogin(name, tokens) {
  const tokenFile = join(dir, name);
  await writeFile(tokenFile, JSON.stringify(tokens));
  return tokenFile;
}

test("sends the token and query, and returns Pinterest's data", async () => {
  const { calls, call } = await connect(config({ accessToken: "tok" }), () => json(200, { items: [{ id: "1" }], bookmark: null }));
  const result = await call("list_boards", { privacy: "SECRET", page_size: 5 });
  assert.equal(calls[0].url.href, "https://api.pinterest.test/v5/boards?privacy=SECRET&page_size=5");
  assert.equal(calls[0].headers.Authorization, "Bearer tok");
  assert.deepEqual(JSON.parse(result.content[0].text).items, [{ id: "1" }]);
});

test("sends metric lists comma-separated", async () => {
  const { calls, call } = await connect(config({ accessToken: "tok" }), () => json(200, {}));
  await call("get_pin_analytics", { pin_id: "9", start_date: "2026-12-01", end_date: "2026-12-02" });
  assert.equal(calls[0].url.searchParams.get("metric_types"), "IMPRESSION,OUTBOUND_CLICK,PIN_CLICK,SAVE");
});

test("rejects IDs that could change the request path", async () => {
  const { calls, call } = await connect(config({ accessToken: "tok" }), () => json(200, {}));
  const result = await call("delete_pin", { pin_id: "1/../../boards/2" });
  assert.equal(result.isError, true);
  assert.equal(calls.length, 0);
});

test("creates a Pin from a URL or a local image, and refuses other files", async () => {
  const { calls, call } = await connect(config({ accessToken: "tok" }), () => json(201, { id: "5" }));
  await call("create_pin", { board_id: "1", title: "Hi", image_url: "https://example.com/a.jpg" });
  assert.deepEqual(JSON.parse(calls[0].body), {
    board_id: "1",
    title: "Hi",
    media_source: { source_type: "image_url", url: "https://example.com/a.jpg" },
  });

  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("rest")]);
  await writeFile(join(dir, "a.png"), png);
  await call("create_pin", { board_id: "1", image_path: join(dir, "a.png") });
  assert.deepEqual(JSON.parse(calls[1].body).media_source, {
    source_type: "image_base64",
    content_type: "image/png",
    data: png.toString("base64"),
  });

  await writeFile(join(dir, "secret.png"), "PASSWORD=hunter2");
  assert.equal((await call("create_pin", { board_id: "1", image_path: join(dir, "secret.png") })).isError, true);
  assert.equal((await call("create_pin", { board_id: "1" })).isError, true);
  assert.equal(calls.length, 2);
});

test("handles an empty delete response", async () => {
  const { calls, call } = await connect(config({ accessToken: "tok" }), () => json(204));
  assert.deepEqual(JSON.parse((await call("delete_pin", { pin_id: "7" })).content[0].text), { deleted: "7" });
  assert.equal(calls[0].method, "DELETE");
});

test("explains errors without leaking the token", async () => {
  const { call } = await connect(config({ accessToken: "tok-private" }), () => json(401, { code: 2, message: "Authentication failed." }));
  const { isError, content } = await call("get_account");
  assert.equal(isError, true);
  assert.match(content[0].text, /HTTP 401, code 2.*Authentication failed/);
  assert.match(content[0].text, /24 hours/);
  assert.doesNotMatch(content[0].text, /tok-private/);
});

test("says how to connect when there is no login", async () => {
  const { call } = await connect(config(), () => assert.fail("should not call Pinterest"));
  assert.match((await call("get_account")).content[0].text, /connect_account/);
});

test("refreshes an expired login once for simultaneous calls, and saves the new tokens", async () => {
  const tokenFile = await savedLogin("expired.json", { access_token: "old", refresh_token: "r1", expires_at: Date.now() - 1 });
  const { calls, call } = await connect(config({ tokenFile }), ({ url }) =>
    url.pathname.endsWith("/oauth/token")
      ? json(200, { access_token: "new", refresh_token: "r2", expires_in: 2592000 })
      : json(200, {}),
  );
  await Promise.all([call("get_account"), call("list_pins")]);
  const refreshes = calls.filter((c) => c.url.pathname.endsWith("/oauth/token"));
  assert.equal(refreshes.length, 1);
  assert.equal(refreshes[0].body, "grant_type=refresh_token&refresh_token=r1");
  assert.equal(refreshes[0].headers.Authorization, `Basic ${Buffer.from("app:secret").toString("base64")}`);
  assert.ok(calls.filter((c) => !refreshes.includes(c)).every((c) => c.headers.Authorization === "Bearer new"));
  const saved = JSON.parse(await readFile(tokenFile, "utf8"));
  assert.equal(saved.access_token, "new");
  assert.equal(saved.refresh_token, "r2");
});

test("refreshes and retries once when Pinterest rejects a saved login", async () => {
  const tokenFile = await savedLogin("revoked.json", { access_token: "old", refresh_token: "r1", expires_at: Date.now() + 1e9 });
  const { calls, call } = await connect(config({ tokenFile }), ({ url }) =>
    url.pathname.endsWith("/oauth/token") ? json(200, { access_token: "new", expires_in: 100000 }) : json(401, { code: 2, message: "no" }),
  );
  assert.equal((await call("get_account")).isError, true);
  assert.equal(calls.length, 3);
});

test("login accepts only the answer to its own request", async () => {
  const redirectUri = "http://localhost:48085/callback";
  assert.equal(new URL(authorizeUrl(config({ redirectUri }), "s")).searchParams.get("redirect_uri"), redirectUri);
  let ready;
  const listening = new Promise((resolve) => (ready = resolve));
  const code = waitForCode(redirectUri, "good", { onReady: ready });
  await listening;
  assert.equal((await fetch(`${redirectUri}?state=bad&code=evil`)).status, 400);
  assert.equal((await fetch(`${redirectUri}?state=good&code=abc`)).status, 200);
  assert.equal(await code, "abc");
});

test("connects from inside Claude, then uses the saved login", async () => {
  const redirectUri = "http://localhost:48086/callback";
  const cfg = config({ redirectUri, tokenFile: join(dir, "new", "tokens.json") });
  const opened = [];
  let started;
  const login = async (c) =>
    (started = await startLogin(c, {
      open: (url) => opened.push(url),
      fetchImpl: async () => json(200, { access_token: "fresh", refresh_token: "r", expires_in: 100000 }),
    }));
  const { calls, call } = await connect(cfg, () => json(200, { username: "me" }), { login });

  assert.ok(!(await call("connect_account")).isError);
  assert.ok(!(await call("connect_account")).isError);
  assert.equal(opened.length, 1, "a second call reuses the login in progress");
  const state = new URL(opened[0]).searchParams.get("state");
  await fetch(`${redirectUri}?state=${state}&code=abc`);
  await started.done;
  await call("get_account");
  assert.equal(calls[0].headers.Authorization, "Bearer fresh");
});

for (const entry of ["src", "dist"]) {
  test(`starts as a real MCP server from ${entry}, with blank plugin settings`, async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL(`../${entry}/index.js`, import.meta.url))],
      env: { ...process.env, PINTEREST_MCP_HOME: dir, PINTEREST_ACCESS_TOKEN: "${user_config.access_token}", PINTEREST_APP_ID: "" },
    });
    const client = new Client({ name: "test", version: "1" });
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 19);
    assert.deepEqual(
      tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name).sort(),
      ["connect_account", "create_board", "create_pin", "delete_pin", "update_pin"],
    );
    const result = await client.callTool({ name: "get_account", arguments: {} });
    assert.match(result.content[0].text, /Not connected/);
    await client.close();
  });
}

test("recognises only Pin addresses on Pinterest", () => {
  assert.equal(pinId("https://www.pinterest.com/pin/123/"), "123");
  assert.equal(pinId("https://ca.pinterest.com/pin/some-title-2025--456/"), "456");
  assert.equal(pinId("https://www.pinterest.co.uk/pin/789"), "789");
  for (const bad of [
    "https://www.pinterest.com/ideas/balcony/123/",
    "https://pinterest.com.evil.example/pin/1/",
    "https://evil.example/pin/1/",
    "nonsense",
  ]) {
    assert.equal(pinId(bad), undefined, bad);
  }
});

const PNG = Buffer.from("89504e470d0a1a0a00", "hex");
function fakePinterest(requests = []) {
  return async (url, options) => {
    requests.push({ url: String(url), options });
    if (String(url).startsWith("https://i.pinimg.com/")) return new Response(PNG, { headers: { "Content-Type": "image/png" } });
    const pin = new URL(url).searchParams.get("url");
    if (pin.includes("/404/")) return json(400, { error: "not found" });
    const host = pin.includes("/666/") ? "evil.example" : "i.pinimg.com";
    return json(200, { title: "<script>alert(1)</script>", author_name: "A & B", thumbnail_url: `https://${host}/236x/a.jpg` });
  };
}
const boardOf = (...ids) => ({
  title: "Balcony",
  directions: [{ name: "Jungle", search: "balcony jungle", pins: ids.map((n) => `https://www.pinterest.com/pin/${n}/`) }],
});

test("shows pictures in the chat when the app can draw them", async () => {
  const { client, call } = await connect(config(), () => assert.fail("needs no account"), {
    publicFetch: fakePinterest(),
    capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [GALLERY_TYPE] } } },
  });
  const { structuredContent } = await call("show_pictures", boardOf(1, 1, 404, 666, 2));
  assert.equal(structuredContent.shown_in_chat, true);
  assert.equal(structuredContent.open_this_page_instead, undefined);
  assert.deepEqual(structuredContent.directions[0].pictures.map((p) => [p.number, p.id]), [[1, "1"], [2, "2"]]);
  assert.equal(structuredContent.skipped.length, 2);

  const tool = (await client.listTools()).tools.find((t) => t.name === "show_pictures");
  assert.equal(tool._meta.ui.resourceUri, GALLERY_URI);
  const [page] = (await client.readResource({ uri: GALLERY_URI })).contents;
  assert.equal(page.mimeType, GALLERY_TYPE);
  assert.deepEqual(page._meta.ui.csp, { resourceDomains: ["https://i.pinimg.com"] });
  assert.doesNotMatch(page.text, /innerHTML/);
});

test("otherwise shows them on a page only this computer can open", async () => {
  const requests = [];
  const { call } = await connect(config({ accessToken: "tok-private" }), () => json(200, {}), { publicFetch: fakePinterest(requests) });
  const { structuredContent } = await call("show_pictures", boardOf(1, 404));
  assert.equal(structuredContent.shown_in_chat, false);
  assert.ok(!JSON.stringify(requests).includes("tok-private"));

  const address = structuredContent.open_this_page_instead;
  const page = await fetch(address);
  const html = await page.text();
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'; img-src https:\/\/i\.pinimg\.com;/);
  assert.match(html, /<img src="https:\/\/i\.pinimg\.com\/236x\/a\.jpg"/);
  assert.match(html, /1\. &lt;script&gt;/);
  assert.doesNotMatch(html, /<script/);
  assert.equal((await fetch(new URL("/guess", address))).status, 404);
  assert.equal((await fetch(address.replace("127.0.0.1", "localhost")).catch(() => ({ status: 404 }))).status, 404);
});

test("lets Claude look at one Pin's picture", async () => {
  const { call } = await connect(config(), () => assert.fail("needs no account"), { publicFetch: fakePinterest() });
  const { content } = await call("look_at_pin", { pin: "https://www.pinterest.com/pin/1/" });
  assert.deepEqual(content[0], { type: "image", data: PNG.toString("base64"), mimeType: "image/png" });
  assert.equal((await call("look_at_pin", { pin: "https://evil.example/pin/1/" })).isError, true);
});

test("the agent can only use read-only connector tools that exist", async () => {
  const agent = await readFile(new URL("../agents/pinterest-scout.md", import.meta.url), "utf8");
  const names = [...agent.matchAll(/mcp__plugin_pinterest-inspiration_pinterest__(\w+)/g)].map((m) => m[1]);
  assert.ok(names.length > 0);
  const server = await readFile(new URL("../src/server.js", import.meta.url), "utf8");
  for (const name of names) {
    assert.match(server, new RegExp(`"${name}"`));
    assert.doesNotMatch(name, /create|update|delete|connect/);
  }
});

#!/usr/bin/env node
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { exchangeCode, saveTokens } from "./auth.js";
import { loadConfig } from "./config.js";

export const SCOPES = [
  "user_accounts:read",
  "boards:read",
  "boards:read_secret",
  "boards:write",
  "pins:read",
  "pins:read_secret",
  "pins:write",
];

export function authorizeUrl(config, state) {
  const url = new URL("https://www.pinterest.com/oauth/");
  url.search = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: SCOPES.join(","),
    state,
  }).toString();
  return url.toString();
}

function openBrowser(url) {
  const [command, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

/** Waits for Pinterest to send the browser back, and resolves with the one-time code. */
export function waitForCode(redirectUri, state, { onReady, timeoutMs = 5 * 60_000 } = {}) {
  const redirect = new URL(redirectUri);
  if (redirect.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(redirect.hostname)) {
    throw new Error("PINTEREST_REDIRECT_URI must be an http://localhost address for this login.");
  }
  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      server.close();
      settle(value);
    };
    const server = createServer((req, res) => {
      const url = new URL(req.url, redirect);
      const reply = (status, text) => {
        res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" });
        res.end(text);
      };
      if (url.pathname !== redirect.pathname) return reply(404, "Not found");
      // Ignore anything that isn't the answer to this login attempt.
      if (url.searchParams.get("state") !== state) return reply(400, "This doesn't match the login in progress.");
      const code = url.searchParams.get("code");
      if (!code) {
        reply(400, "Pinterest did not approve the login. You can close this tab.");
        return finish(reject, new Error("Pinterest did not approve the login."));
      }
      reply(200, "Pinterest sent the login back. Return to the terminal to see the result.");
      finish(resolve, code);
    });
    const timer = setTimeout(() => finish(reject, new Error("Timed out waiting for the login.")), timeoutMs);
    server.on("error", (err) => finish(reject, err));
    server.listen(Number(redirect.port || 80), redirect.hostname, onReady);
  });
}

/**
 * Opens Pinterest's approval page and starts waiting for the answer.
 * Resolves once the page is open; `done` resolves when the login is saved.
 */
export async function startLogin(config, { open = openBrowser, fetchImpl = fetch } = {}) {
  if (!config.appId || !config.appSecret) {
    throw new Error("The Pinterest app ID and app secret are not set. See the README.");
  }
  const state = randomBytes(24).toString("hex");
  const url = authorizeUrl(config, state);
  let ready;
  const listening = new Promise((resolve) => (ready = resolve));
  const done = waitForCode(config.redirectUri, state, { onReady: ready })
    .then((code) => exchangeCode(config, code, fetchImpl))
    .then((response) => saveTokens(config, response));
  await Promise.race([listening, done]);
  open(url);
  return { url, done };
}

async function main() {
  const config = loadConfig();
  const { url, done } = await startLogin(config);
  console.log(`Opening Pinterest in your browser. If it doesn't open, go to:\n\n${url}\n`);
  await done;
  console.log(`Connected. The login is saved in ${config.tokenFile}`);
  if (config.accessToken) {
    console.log("PINTEREST_ACCESS_TOKEN is also set and takes priority. Remove it to use this login.");
  }
}

if (process.argv[1]?.endsWith("login.js") && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

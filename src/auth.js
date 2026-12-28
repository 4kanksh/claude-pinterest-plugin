import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export class AuthError extends Error {}

async function requestTokens(config, params, fetchImpl) {
  if (!config.appId || !config.appSecret) {
    throw new AuthError("The Pinterest app ID and app secret are not set. See the README.");
  }
  const res = await fetchImpl(`${config.apiBase}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.appId}:${config.appSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new AuthError(`Pinterest refused the login (HTTP ${res.status}): ${body.message ?? "no details given"}`);
  }
  return body;
}

export function exchangeCode(config, code, fetchImpl = fetch) {
  return requestTokens(
    config,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      continuous_refresh: "true",
    },
    fetchImpl,
  );
}

export async function saveTokens(config, response, previous = {}) {
  const tokens = {
    access_token: response.access_token,
    refresh_token: response.refresh_token ?? previous.refresh_token,
    expires_at: response.expires_in ? Date.now() + response.expires_in * 1000 : undefined,
    scope: response.scope ?? previous.scope,
  };
  await mkdir(dirname(config.tokenFile), { recursive: true, mode: 0o700 });
  const temp = `${config.tokenFile}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  await rename(temp, config.tokenFile);
  await chmod(config.tokenFile, 0o600).catch(() => {});
  return tokens;
}

/** Hands out a valid access token, refreshing the saved login when needed. */
export class TokenSource {
  #refreshing;

  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }

  /** A token pasted into the settings can't be refreshed; a saved login can. */
  get canRefresh() {
    return !this.config.accessToken;
  }

  async #read() {
    let text;
    try {
      text = await readFile(this.config.tokenFile, "utf8");
    } catch (err) {
      if (err.code === "ENOENT") {
        throw new AuthError(
          "Not connected to Pinterest yet. Use the connect_account tool, or run `npm run login` in the project folder.",
        );
      }
      throw err;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new AuthError("The saved Pinterest login is damaged. Use the connect_account tool to log in again.");
    }
  }

  async get() {
    if (this.config.accessToken) return this.config.accessToken;
    const tokens = await this.#read();
    if (tokens.expires_at && tokens.expires_at - Date.now() < REFRESH_MARGIN_MS) {
      return this.refresh(tokens.access_token);
    }
    return tokens.access_token;
  }

  /** `rejected` is the token that failed, so a newer saved one is used instead of refreshing twice. */
  refresh(rejected) {
    this.#refreshing ??= this.#refresh(rejected).finally(() => {
      this.#refreshing = undefined;
    });
    return this.#refreshing;
  }

  async #refresh(rejected) {
    const tokens = await this.#read();
    if (tokens.access_token !== rejected) return tokens.access_token;
    if (!tokens.refresh_token) {
      throw new AuthError("The Pinterest login has expired. Use the connect_account tool to log in again.");
    }
    const response = await requestTokens(
      this.config,
      { grant_type: "refresh_token", refresh_token: tokens.refresh_token },
      this.fetch,
    );
    return (await saveTokens(this.config, response, tokens)).access_token;
  }
}

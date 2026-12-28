import { TokenSource } from "./auth.js";

export class PinterestError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function hintFor(status, canRefresh) {
  if (status === 401) {
    return canRefresh
      ? "The login is no longer valid. Use the connect_account tool to log in again."
      : "The access token in the settings is invalid or expired. Tokens generated on Pinterest's developer site last 24 hours.";
  }
  if (status === 403) {
    return "The token may lack the needed scope (tokens generated on the developer site are read-only), or Pinterest may not allow this app to see that content.";
  }
  if (status === 429) return "Pinterest's rate limit was reached. Trial apps get 1,000 requests a day.";
  return "";
}

export class PinterestClient {
  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
    this.tokens = new TokenSource(config, fetchImpl);
  }

  async request(method, path, { query = {}, body } = {}) {
    const url = new URL(this.config.apiBase + path);
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      url.searchParams.set(key, Array.isArray(value) ? value.join(",") : String(value));
    }

    const send = (token) =>
      this.fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(60_000),
      });

    const token = await this.tokens.get();
    let res = await send(token);
    if (res.status === 401 && this.tokens.canRefresh) {
      await res.body?.cancel();
      res = await send(await this.tokens.refresh(token));
    }

    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = undefined;
    }
    if (!res.ok) {
      const detail = data?.message ?? "no details given";
      const code = data?.code !== undefined ? `, code ${data.code}` : "";
      const hint = hintFor(res.status, this.tokens.canRefresh);
      throw new PinterestError(
        `Pinterest returned an error (HTTP ${res.status}${code}): ${detail}${hint ? `\n${hint}` : ""}`,
        res.status,
        data?.code,
      );
    }
    return data;
  }
}

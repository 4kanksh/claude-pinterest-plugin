import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

const MAX_BOARDS = 20;

/** Returns the Pin's ID, or undefined if the address isn't a Pin on Pinterest. */
export function pinId(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (!/^([a-z]{2,3}\.)?pinterest\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(url.hostname.replace(/^www\./, ""))) {
    return undefined;
  }
  return /^\/pin\/(?:[^/]*--)?(\d+)\/?$/.exec(url.pathname)?.[1];
}

/** Looks a Pin up with Pinterest's public embed service. No login or token is sent. */
export async function lookUp(address, fetchImpl = fetch) {
  const id = pinId(address);
  if (!id) return { address, problem: "not a Pin address" };
  const link = `https://www.pinterest.com/pin/${id}/`;
  try {
    const res = await fetchImpl(`https://www.pinterest.com/oembed.json?url=${encodeURIComponent(link)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { address, problem: `Pinterest has no preview for it (HTTP ${res.status})` };
    const data = await res.json();
    const image = new URL(data.thumbnail_url);
    if (image.protocol !== "https:" || image.hostname !== "i.pinimg.com") return { address, problem: "no usable picture" };
    return {
      id,
      link,
      image: image.href,
      width: Number(data.thumbnail_width) || 236,
      height: Number(data.thumbnail_height) || 354,
      title: String(data.title ?? "").trim(),
      author: String(data.author_name ?? "").trim(),
    };
  } catch {
    return { address, problem: "the preview could not be loaded" };
  }
}

const escape = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STYLE = `
:root { color-scheme: light dark; --bg: #fff; --text: #1d1d1b; --quiet: #62625b; }
@media (prefers-color-scheme: dark) { :root { --bg: #191918; --text: #f1f1ec; --quiet: #aaaaa1; } }
* { box-sizing: border-box; }
body { margin: 0; padding: 24px 20px 40px; background: var(--bg); color: var(--text); font: 15px/1.45 system-ui, sans-serif; }
h1 { margin: 0 0 24px; font-size: 24px; line-height: 1.2; }
section { margin: 0 0 36px; }
h2 { margin: 0; font-size: 18px; }
.note { margin: 4px 0 0; max-width: 65ch; color: var(--quiet); }
.pins { columns: 170px; column-gap: 14px; margin: 14px 0 10px; }
.pin { display: block; break-inside: avoid; margin: 0 0 16px; color: inherit; text-decoration: none; }
.pin img { display: block; width: 100%; height: auto; border-radius: 14px; background: color-mix(in srgb, var(--text) 8%, transparent); }
.pin:hover img { filter: brightness(.9); }
.pin b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-top: 7px; font-size: 13px; font-weight: 600; line-height: 1.35; }
.pin span { display: block; font-size: 12px; color: var(--quiet); }
a:focus-visible { outline: 3px solid #0a7cff; outline-offset: 3px; border-radius: 14px; }
.more { color: inherit; }
footer { font-size: 12px; color: var(--quiet); }
`;

export function renderBoard({ title, directions }, nonce) {
  const pin = (p) => `<a class="pin" href="${escape(p.link)}" target="_blank" rel="noopener noreferrer">
<img src="${escape(p.image)}" width="${p.width}" height="${p.height}" alt="${escape(p.title || "Pin")}" referrerpolicy="no-referrer">
<b>${p.number}. ${escape(p.title || "Untitled Pin")}</b>${p.author ? `<span>${escape(p.author)}</span>` : ""}</a>`;
  const section = (d) => `<section><h2>${escape(d.name)}</h2>
${d.note ? `<p class="note">${escape(d.note)}</p>` : ""}
<div class="pins">${d.pins.map(pin).join("\n")}</div>
${d.search ? `<a class="more" href="https://www.pinterest.com/search/pins/?q=${encodeURIComponent(d.search)}" target="_blank" rel="noopener noreferrer">Search Pinterest for “${escape(d.search)}”</a>` : ""}</section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><style nonce="${nonce}">${STYLE}</style></head>
<body><h1>${escape(title)}</h1>
${directions.map(section).join("\n")}
<footer>Pictures are loaded from Pinterest and belong to their owners. Select one to open its Pin.</footer></body></html>`;
}

/** Looks up every Pin, drops the ones that can't be shown, and numbers the rest from 1. */
export async function collect({ title, directions }, fetchImpl = fetch) {
  const seen = new Set();
  const skipped = [];
  const found = await Promise.all(
    directions.map(async ({ pins, ...direction }) => ({
      ...direction,
      pins: await Promise.all(pins.map((address) => lookUp(address, fetchImpl))),
    })),
  );
  let number = 0;
  for (const direction of found) {
    direction.pins = direction.pins.filter((p) => {
      if (p.problem) skipped.push({ pin: p.address, reason: p.problem });
      if (p.problem || seen.has(p.id)) return false;
      p.number = ++number;
      return seen.add(p.id);
    });
  }
  const filled = found.filter((d) => d.pins.length > 0);
  if (filled.length === 0) {
    throw new Error(`None of those Pins has a picture to show. ${skipped[0] ? `First problem: ${skipped[0].reason}.` : ""}`);
  }
  return { board: { title, directions: filled }, skipped };
}

/** Serves picture boards to this computer only, for as long as the connector runs. */
export class BoardServer {
  #boards = new Map();
  #listening;

  #start() {
    this.#listening ??= new Promise((resolve, reject) => {
      const server = createServer((req, res) => {
        const board = this.#boards.get(req.url.slice(1));
        // Checking Host stops other websites from reaching this page through a renamed address.
        if (!board || req.method !== "GET" || req.headers.host !== `127.0.0.1:${server.address().port}`) {
          res.writeHead(404, { "Content-Type": "text/plain" });
          return res.end("Not found");
        }
        const nonce = randomBytes(16).toString("base64");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": `default-src 'none'; img-src https://i.pinimg.com; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(renderBoard(board, nonce));
      });
      server.on("error", (err) => {
        this.#listening = undefined;
        reject(err);
      });
      server.listen(0, "127.0.0.1", () => resolve(server.address().port));
      server.unref();
    });
    return this.#listening;
  }

  /** Returns the address of a page showing the board. */
  async show(board) {
    const port = await this.#start();
    const key = randomBytes(16).toString("hex");
    this.#boards.set(key, board);
    if (this.#boards.size > MAX_BOARDS) this.#boards.delete(this.#boards.keys().next().value);
    return `http://127.0.0.1:${port}/${key}`;
  }
}

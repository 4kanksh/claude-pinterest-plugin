export const GALLERY_URI = "ui://pinterest-inspiration/gallery.html";
export const GALLERY_TYPE = "text/html;profile=mcp-app";

/** True when the app Claude runs in can draw this plugin's gallery inside the chat. */
export function canShowInChat(clientCapabilities) {
  return Boolean(clientCapabilities?.extensions?.["io.modelcontextprotocol/ui"]?.mimeTypes?.includes(GALLERY_TYPE));
}

// Runs inside the chat, in a sandboxed frame. Pin titles are written by strangers, so they are only
// ever set as text, and never put into the message that "More like this" sends.
function view() {
  const waiting = new Map();
  let nextId = 1;
  const post = (message) => window.parent.postMessage({ jsonrpc: "2.0", ...message }, "*");
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      post({ id, method, params });
    });

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  const useTheme = (context) => {
    if (context?.theme) document.documentElement.style.colorScheme = context.theme;
    for (const [name, value] of Object.entries(context?.styles?.variables ?? {})) {
      if (value) document.documentElement.style.setProperty(name, value);
    }
  };

  const ask = async (button, text) => {
    const label = button.textContent;
    button.disabled = true;
    try {
      const result = await request("ui/message", { role: "user", content: [{ type: "text", text }] });
      if (result?.isError) throw new Error();
      button.textContent = "Added to chat";
    } catch {
      button.textContent = "Ask in the chat";
      button.title = text;
    }
    setTimeout(() => {
      button.textContent = label;
      button.disabled = false;
    }, 4000);
  };

  const picture = (pic, direction) => {
    const link = `https://www.pinterest.com/pin/${pic.id}/`;
    const image = el("img", { src: pic.image, alt: pic.title || `Picture ${pic.number}`, referrerPolicy: "no-referrer" });
    const open = el("a", { href: link, title: "Open this Pin", className: "open" }, image, el("span", { className: "number" }, String(pic.number)));
    open.addEventListener("click", (event) => {
      event.preventDefault();
      request("ui/open-link", { url: link }).catch(() => {});
    });
    const more = el("button", { type: "button" }, "More like this");
    more.setAttribute("aria-label", `More like picture ${pic.number}`);
    more.addEventListener("click", () => ask(more, `Show me more Pinterest pictures like number ${pic.number} in "${direction}": ${link}`));
    return el("figure", {}, open, el("figcaption", { title: pic.title }, pic.title || pic.author || "Untitled Pin"), more);
  };

  const draw = (board) => {
    if (!Array.isArray(board?.directions)) return;
    document.body.replaceChildren(
      ...board.directions.map((d) =>
        el(
          "section",
          {},
          el("h2", {}, d.name),
          ...(d.note ? [el("p", {}, d.note)] : []),
          el("div", { className: "grid" }, ...d.pictures.map((pic) => picture(pic, d.name))),
        ),
      ),
    );
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.jsonrpc !== "2.0") return;
    const { id, method, params, result, error } = event.data;
    if (method === undefined) {
      const pending = waiting.get(id);
      waiting.delete(id);
      if (error) pending?.reject(new Error(error.message));
      else pending?.resolve(result);
    } else if (method === "ui/notifications/tool-result") {
      if (params?.structuredContent) draw(params.structuredContent);
      else document.body.replaceChildren(el("p", {}, "There are no pictures to show."));
    } else if (method === "ui/notifications/host-context-changed") {
      useTheme(params);
    } else if (id !== undefined) {
      // ping and teardown need an answer; there is nothing to clean up.
      post({ id, result: {} });
    }
  });

  let height = 0;
  new ResizeObserver(() => {
    const now = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (now === height) return;
    height = now;
    post({ method: "ui/notifications/size-changed", params: { height } });
  }).observe(document.documentElement);

  request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "pinterest-inspiration", version: "1" },
    appCapabilities: {},
  }).then((result) => {
    useTheme(result?.hostContext);
    post({ method: "ui/notifications/initialized", params: {} });
  });
}

const STYLE = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html { height: auto; }
body { margin: 0; padding: 2px; background: transparent; color: var(--color-text-primary, light-dark(#1d1d1b, #f1f1ec)); font: 14px/1.45 var(--font-sans, system-ui, sans-serif); }
section { margin: 0 0 22px; }
h2 { margin: 0; font-size: 16px; font-weight: 500; }
p { margin: 2px 0 0; color: var(--color-text-secondary, light-dark(#62625b, #aaaaa1)); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(110px, (100% - 48px) / 5), 1fr)); gap: 14px 12px; margin-top: 10px; }
figure { display: flex; flex-direction: column; min-width: 0; margin: 0; }
.open { position: relative; display: block; border-radius: 10px; }
img { display: block; width: 100%; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 10px; background: color-mix(in srgb, currentColor 10%, transparent); }
.number { position: absolute; top: 6px; left: 6px; min-width: 24px; padding: 2px 6px; border-radius: 12px; background: #111; color: #fff; font-size: 12px; font-weight: 500; text-align: center; }
figcaption { overflow: hidden; margin: 6px 0; font-size: 12px; white-space: nowrap; text-overflow: ellipsis; color: var(--color-text-secondary, light-dark(#62625b, #aaaaa1)); }
button { min-height: 30px; margin-top: auto; padding: 4px 6px; border: 1px solid var(--color-border-primary, color-mix(in srgb, currentColor 28%, transparent)); border-radius: 8px; background: transparent; color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
button:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
:focus-visible { outline: 2px solid #0a7cff; outline-offset: 2px; }
`;

export const GALLERY_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pinterest ideas</title>
<style>${STYLE}</style></head><body><p>Loading pictures…</p><script>(${view.toString()})();</script></body></html>`;

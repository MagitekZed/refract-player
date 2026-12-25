// The pages menu on a tool's or a spike's own page (pages.ts): a button where the page keeps an element with the id
// `pages`, named for the page, and under it a link to every page of the dev server, each to the song this page has
// in hand. Links, so a middle click or ctrl+click opens one beside this page. A script of its own in each page's HTML
// (not an import of the page's script), so the way out is there when the page's own script has failed (no map for
// the track, no WebGPU). Not under the player (`?embed=1`): it has the menu on its top bar.
import { GROUPS, PAGES, VIEWER, hereOf, hrefOf, pageOf, reach } from "./pages.ts";

const CSS = `
#pages { position: relative; display: inline-block; font: 13px/1.4 system-ui, "Segoe UI", sans-serif; }
#pages > button { font: inherit; display: inline-flex; align-items: center; gap: 6px; background: #1a1b21; color: #dfe1e8; border: 1px solid #3a3c47; border-radius: 5px; padding: 2px 9px; cursor: pointer; white-space: nowrap; }
#pages > button:hover, #pages.open > button { background: #25272f; border-color: #565a69; }
#pages > button::after { content: ""; width: 0; height: 0; border: 4px solid transparent; border-top-color: currentColor; border-bottom-width: 0; opacity: 0.7; }
#pages-list { position: fixed; z-index: 1000; box-sizing: border-box; min-width: 250px; max-height: calc(100vh - 16px); overflow-y: auto; padding: 5px; background: #16171d; border: 1px solid #33353f; border-radius: 9px; box-shadow: 0 14px 44px rgba(0, 0, 0, 0.6); font: 13px/1.35 system-ui, "Segoe UI", sans-serif; text-align: left; white-space: normal; }
#pages-list .lab { padding: 7px 10px 3px; color: #6c7080; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; }
#pages-list a { display: block; padding: 6px 10px; border-radius: 6px; color: #e4e6ec; text-decoration: none; }
#pages-list a:hover, #pages-list a:focus-visible { background: rgba(255, 255, 255, 0.08); outline: none; }
#pages-list a small { display: block; color: #8d91a0; font-size: 12px; }
#pages-list a.here { color: #7cc4ff; }
#pages-list a.down { color: #8d91a0; }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function mount(at: HTMLElement): void {
  const here = pageOf(location.pathname);
  document.head.append(Object.assign(el("style"), { textContent: CSS }));
  const button = el("button", "", here?.name ?? "Pages");
  button.type = "button";
  button.title = "Switch to the player, a tool or a spike";
  button.setAttribute("aria-haspopup", "true");
  at.append(button);

  let list: HTMLElement | null = null;
  const close = () => {
    if (!list) return;
    list.remove(); list = null;
    at.classList.remove("open");
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("keydown", onKey, true);
    button.blur();   // a page's own keys (space, S, H...) are not the button's
  };
  const onDown = (e: Event) => { if (list && !list.contains(e.target as Node) && !at.contains(e.target as Node)) close(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const open = () => {
    const song = hereOf(location.search);
    const box = el("div"); box.id = "pages-list"; box.setAttribute("role", "menu");
    for (const g of GROUPS) {
      if (g.heading) box.append(el("div", "lab", g.heading));
      for (const p of PAGES.filter((x) => x.group === g.group)) {
        const a = el("a", p === here ? "here" : "", p.name);
        a.href = hrefOf(p, song); a.setAttribute("role", "menuitem");
        if (p === here) a.setAttribute("aria-current", "page");
        a.append(el("small", "", p.what));
        box.append(a);
      }
    }
    box.append(el("div", "lab", "Another server"));
    const viewer = el("a", "", VIEWER.name), note = el("small", "", VIEWER.what);
    viewer.href = VIEWER.url; viewer.target = "_blank"; viewer.rel = "noopener"; viewer.setAttribute("role", "menuitem");
    viewer.append(note);
    box.append(viewer);
    void reach(VIEWER.url).then((up) => { if (!up) { viewer.classList.add("down"); note.textContent = VIEWER.down; } });
    document.body.append(box);
    // under the button, or over it where the page keeps its controls along the bottom: the side it fits, else the side
    // with more room, and there no taller than the room (it scrolls), so it never lies over its own button
    const r = button.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12, under = h <= below || below >= above;
    box.style.maxHeight = `${Math.max(120, under ? below : above)}px`;
    box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
    box.style.top = `${under ? r.bottom + 4 : Math.max(8, r.top - Math.min(h, Math.max(120, above)) - 4)}px`;
    list = box;
    at.classList.add("open");
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
  };
  button.addEventListener("click", () => (list ? close() : open()));
}

const at = document.getElementById("pages");
if (at && new URLSearchParams(location.search).get("embed") !== "1") mount(at);

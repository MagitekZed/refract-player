// The player page's small DOM kit: elements from a line, icons, a popup menu, toasts.

type Kid = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

/** An element: `class`, `text`, `title`, `data-*` and other attributes by name; properties (value, checked, disabled,
 *  draggable...) where the element has them; `on<event>` handlers. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && !k.startsWith("data-") && k !== "list") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) el.append(typeof kid === "number" ? String(kid) : kid);
  return el;
}

/** Replace an element's children (the ones that are not there, a condition's null or false, left out). */
export function fill(el: Element, ...kids: Kid[]): void {
  el.replaceChildren(...kids.filter((k): k is Node | string | number => k !== null && k !== undefined && k !== false).map((k) => (typeof k === "number" ? String(k) : k)));
}

const FILLED = new Set(["play", "pause", "next", "prev"]);
const ICONS: Record<string, string> = {
  play: "M8 5v14l11-7z", pause: "M6 5h4v14H6zM14 5h4v14h-4z", next: "M6 5l9 7-9 7zM16 5h2v14h-2z", prev: "M18 5l-9 7 9 7zM6 5h2v14H6z",
  shuffle: "M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5",
  repeat: "M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3",
  volume: "M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13", mute: "M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6",
  menu: "M3 6h18M3 12h18M3 18h18", queue: "M3 6h13M3 12h13M3 18h9M17 14v7l5-3.5z", plus: "M12 5v14M5 12h14",
  more: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6L6 18", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3", up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", back: "M15 6l-6 6 6 6",
  folder: "M3 6h6l2 2h10v11H3z", check: "M5 12l5 5 9-10", retry: "M4 12a8 8 0 1 0 3-6.2M4 4v5h5",
  dice: "M4 4h16v16H4zM9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01", top: "M12 19V7M6 13l6-6 6 6M5 4h14",
  eye: "M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", note: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  stage: "M4 20h16M6 20v-4h12v4M5 4h14M7 4l-3 8M12 4v8M17 4l3 8", car: "M5 11l1.6-4.4A2 2 0 0 1 8.5 5.3h7a2 2 0 0 1 1.9 1.3L19 11M3 11h18v6H3zM5 17v2M19 17v2M7 14h.01M17 14h.01",
  wheel: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM3.6 9.5l6.4 1.6M20.4 9.5L14 11.1M12 14.2V21",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01", pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", stop: "M6 6h12v12H6z",
  fwd: "M9 6l6 6-6 6", camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", link: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  thumbup: "M7 10v11H3V10zM7 10l4-7c1.5 0 3 1 2.6 3L13 10h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 17.6 21H7", thumbdown: "M7 14V3H3v11zM7 14l4 7c1.5 0 3-1 2.6-3L13 14h6a2 2 0 0 0 2-2.3l-1.4-7A2 2 0 0 0 17.6 3H7", grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", dials: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
};

export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `i${FILLED.has(name) ? " fill" : ""}`);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONS[name] ?? ICONS.more);
  svg.append(p);
  return svg;
}

/** An icon button. */
export function ib(name: string, title: string, onclick: (e: MouseEvent) => void, extra: Props = {}): HTMLButtonElement {
  const { class: cls, ...rest } = extra;
  return h("button", { ...rest, class: `ib${cls ? ` ${cls}` : ""}`, title, "aria-label": title, onclick: (e: MouseEvent) => { e.stopPropagation(); onclick(e); } }, icon(name));
}

/** A line of a popup menu: a choice that runs, a link (another page: a middle click or ctrl+click opens it beside this
 *  one; `note` a second line under its name, `blank` a new tab always, `down` drawn faint), a rule, or a heading. */
export type MenuItem = { label: string; icon?: string; danger?: boolean; run: () => void } | { label: string; href: string; note?: string; blank?: boolean; down?: boolean } | { sep: true } | { heading: string };

let closeMenu: (() => void) | null = null;
/** A popup menu at an element (or a point); a click anywhere, Escape or a choice closes it. */
export function menu(at: HTMLElement | { x: number; y: number }, items: MenuItem[], onClose?: () => void): void {
  closeMenu?.();
  const box = h("div", { id: "menu", role: "menu" });
  for (const it of items) {
    if ("sep" in it) box.append(h("div", { class: "sep" }));
    else if ("heading" in it) box.append(h("div", { class: "lab", text: it.heading }));
    else if ("href" in it) box.append(h("a", { class: it.down ? "down" : "", href: it.href, role: "menuitem", target: it.blank ? "_blank" : undefined, rel: it.blank ? "noopener" : undefined, onclick: () => close() },
      h("span", null, it.label, it.note ? h("small", { text: it.note }) : null)));
    else box.append(h("button", { class: it.danger ? "danger" : "", role: "menuitem", onclick: () => { close(); it.run(); } }, it.icon ? icon(it.icon) : null, h("span", { class: "ell", text: it.label })));
  }
  document.body.append(box);
  const r = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const w = box.offsetWidth, ht = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w < 8 ? r.left : r.right - w))}px`;
  box.style.top = `${r.bottom + ht + 8 > window.innerHeight ? Math.max(8, r.top - ht - 4) : r.bottom + 4}px`;
  const onDown = (e: Event) => { if (!box.contains(e.target as Node)) close(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  function close() { box.remove(); document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey, true); closeMenu = null; onClose?.(); }
  closeMenu = close;
  setTimeout(() => { document.addEventListener("pointerdown", onDown, true); document.addEventListener("keydown", onKey, true); }, 0);
}
export const menuOpen = () => !!closeMenu;
/** Close the open menu, if one is: a press on the show or an Escape the show page passes up (the show is a frame of its
 *  own, so neither reaches this page's listeners above). Whether one was open. */
export const dropMenu = (): boolean => { if (!closeMenu) return false; closeMenu(); return true; };

/** A line that shows for a few seconds. */
export function toast(text: string, bad = false, ms = 3600): void {
  const el = h("div", { class: `toast${bad ? " bad" : ""}`, text, role: "status" });
  document.getElementById("toasts")!.append(el);
  setTimeout(() => el.remove(), bad ? Math.max(ms, 6000) : ms);
}

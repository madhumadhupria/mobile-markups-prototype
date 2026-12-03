const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const stage = $("#stage");
const view2d = $("#view2d");
const view3d = $("#view3d");
const sheet = $("#sheet");
const scribble = $("#scribble");
const pins3dLayer = $("#pins3d");
const pinMenu = $("#pinMenu");
const lpMenu = $("#lpMenu");
const markups = $("#markups");
const subbar = $("#subbar");
const dock = $("#dock");
const modeSwitch = $("#modeSwitch");

const ASPECT = 1640 / 2400; // cropped sheet image
const DEFAULT_2D = { x: 0.189, y: 0.332 };
const LONG_PRESS_MS = 500;

const state = {
  mode: "2d",
  theme: "dg",
  sel: null,
  clipboard: null,
  pins: [],
  nextId: 1,
  lpPoint: null,
};

let scene3d = null;
let Scene3DClass = null;

/* ------------------------------------------------------------------ theme */
function setTheme(t) {
  state.theme = t;
  // Weave CSS variables: LG = gray/light (default :root), DG = gray/dark, DB = blue/dark.
  for (const el of [pinMenu, lpMenu, markups, subbar, $("#annbar"), $("#dock"), modeSwitch, $("#selectBtn")]) {
    if (t === "lg") { el.removeAttribute("data-color-mode"); el.removeAttribute("data-theme"); }
    else { el.dataset.colorMode = "dark"; if (t === "db") el.dataset.theme = "weave-blue"; else el.removeAttribute("data-theme"); }
  }
  $$(".seg button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.theme === t)));
  try { localStorage.setItem("mm-theme", t); } catch {}
  positionMenus();
}
$$(".seg button").forEach((b) => b.addEventListener("click", () => setTheme(b.dataset.theme)));
{
  let t = new URLSearchParams(location.search).get("theme");
  try { t = t || localStorage.getItem("mm-theme"); } catch {}
  setTheme(["lg", "db", "dg"].includes(t) ? t : "dg");
}

/* ------------------------------------------------------------------ toast */
let toastTimer;
function toast(msg, undo) {
  $("#toastMsg").textContent = msg;
  const btn = $("#toastUndo");
  btn.hidden = !undo;
  btn.onclick = () => { undo?.(); $("#toast").classList.remove("show"); };
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), undo ? 4200 : 2200);
}

/* ------------------------------------------------------------------- pins */
function makePin(extra) {
  return { id: state.nextId++, ...extra };
}
state.pins.push(makePin({ mode: "2d", ...DEFAULT_2D }));
state.pins.push(makePin({ mode: "3d", p: null, n: [0, 0, 1] })); // placed on the facade once the building loads

function pinEl(pin) {
  const el = document.createElement("button");
  el.className = "pin";
  el.dataset.id = pin.id;
  el.setAttribute("aria-label", "Issue pin");
  el.setAttribute("aria-pressed", "false");
  el.innerHTML = `
    <img class="body" src="assets/pins/pin-body.svg" alt="">
    <img class="body-sel" src="assets/pins/pin-body-selected.svg" alt="">
    <img class="dot" src="assets/pins/pin-dot.svg" alt="">
    <img class="dot-sel" src="assets/pins/pin-dot-selected.svg" alt="">`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    hideLP();
    select(state.sel === pin.id ? null : pin.id);
  });
  return el;
}

function renderPins() {
  $$(".pin").forEach((e) => e.remove());
  for (const pin of state.pins) {
    const el = pinEl(pin);
    if (pin.mode === "2d") {
      el.style.left = `${pin.x * 100}%`;
      el.style.top = `${pin.y * 100}%`;
      sheet.appendChild(el);
    } else {
      if (pin.p) pins3dLayer.appendChild(el);
    }
  }
  applySelection();
  update3dPins();
}

function applySelection() {
  $$(".pin").forEach((el) => el.setAttribute("aria-pressed", String(Number(el.dataset.id) === state.sel)));
}

function select(id) {
  state.sel = id;
  applySelection();
  if (!id) setExpanded(false);
  pinMenu.classList.toggle("show", !!id);
  if (id) hideLP();
  positionMenus();
}

function setExpanded(on) {
  pinMenu.dataset.expanded = String(on);
  $("#moreBtn").setAttribute("aria-expanded", String(on));
  positionMenus();
}

function selectedEl() {
  return state.sel ? $(`.pin[data-id="${state.sel}"]`) : null;
}

function positionMenus() {
  const el = selectedEl();
  if (!el || !pinMenu.classList.contains("show")) return;
  if (el.style.display === "none") { pinMenu.style.visibility = "hidden"; return; }
  pinMenu.style.visibility = "";
  const sr = stage.getBoundingClientRect();
  const pr = el.getBoundingClientRect();
  const mw = pinMenu.offsetWidth;
  const mh = pinMenu.offsetHeight;
  const cx = pr.left + pr.width / 2 - sr.left;
  const left = Math.min(Math.max(cx - mw / 2, 8), sr.width - mw - 8);
  let top = pr.top - sr.top - mh - 10;
  if (top < 8) top = pr.bottom - sr.top + 10;
  pinMenu.style.left = `${left}px`;
  pinMenu.style.top = `${Math.max(8, Math.min(top, sr.height - mh - 8))}px`;
}

/* ------------------------------------------------------------ menu actions */
const NOT_WIRED = {
  info: "Issue details",
  edit: "Edit issue",
  isolate: "Isolate",
  hide: "Hide selected",
  layers: "Show all layers",
  objects: "Show all objects",
  properties: "Show properties",
};

function currentPin() {
  return state.pins.find((p) => p.id === state.sel);
}

function offsetPin(pin) {
  if (pin.mode === "2d") {
    const z = view.z || 1;
    const W = view2d.clientWidth;
    return { x: Math.min(pin.x + 28 / (z * W), 0.99), y: pin.y };
  }
  const horiz = Math.abs(pin.n[0]) > 0.5 ? [0, 0, 8] : [8, 0, 0];
  return { p: pin.p.map((v, i) => v + horiz[i]) };
}

pinMenu.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  const pin = currentPin();
  if (act === "more") return setExpanded(pinMenu.dataset.expanded !== "true");
  if (act === "delete" && pin) {
    state.pins = state.pins.filter((p) => p !== pin);
    select(null);
    renderPins();
    toast("Issue deleted", () => { state.pins.push(pin); renderPins(); });
  } else if (act === "markups") {
    openMarkups();
    toast("Markups ready");
  } else if (act === "duplicate" && pin) {
    const copy = makePin({ ...pin, ...offsetPin(pin) });
    delete copy.id; copy.id = state.nextId - 1;
    state.pins.push(copy);
    renderPins();
    select(copy.id);
    toast("Issue duplicated");
  } else if (act === "copy" && pin) {
    state.clipboard = { ...pin };
    toast("Copied to clipboard");
  } else if (NOT_WIRED[act]) {
    toast(`${NOT_WIRED[act]} isn’t part of this prototype`);
  }
});

/* --------------------------------------------------------- long-press menu */
function hideLP() {
  lpMenu.classList.remove("show");
}

function showLP(cx, cy) {
  select(null);
  state.lpPoint = { x: cx, y: cy };
  lpMenu.classList.add("show");
  const sr = stage.getBoundingClientRect();
  const mw = lpMenu.offsetWidth;
  const mh = lpMenu.offsetHeight;
  let left = cx - sr.left + 6;
  let top = cy - sr.top - 6;
  if (left + mw > sr.width - 8) left = cx - sr.left - mw - 6;
  if (top + mh > sr.height - 8) top = cy - sr.top - mh + 6;
  lpMenu.style.left = `${Math.max(8, left)}px`;
  lpMenu.style.top = `${Math.max(8, top)}px`;
  navigator.vibrate?.(8);
}

lpMenu.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act;
  hideLP();
  if (act === "clear") return select(null);
  if (act === "paste") return pasteAt(state.lpPoint);
  if (NOT_WIRED[act]) toast(`${NOT_WIRED[act]} isn’t part of this prototype`);
});

function pasteAt(pt) {
  const clip = state.clipboard;
  if (!clip) return toast("Nothing to paste. Copy an issue first");
  if (clip.mode !== state.mode) return toast(`Copied issues can only be pasted in the ${clip.mode.toUpperCase()} view`);
  let pin;
  if (state.mode === "2d") {
    const r = sheet.getBoundingClientRect();
    const x = (pt.x - r.left) / r.width;
    const y = (pt.y - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return toast("Paste inside the sheet");
    pin = makePin({ mode: "2d", x, y });
  } else {
    const hit = scene3d?.pick(pt.x, pt.y);
    if (!hit) return toast("Long press on the building to paste");
    pin = makePin({ mode: "3d", p: hit.point, n: hit.normal });
  }
  state.pins.push(pin);
  renderPins();
  select(pin.id);
}

/* Press-and-hold + tap detection shared by 2D and 3D views */
function gesture(el, { onLong, onTap }) {
  let timer, start = null, fired = false, moved = false;
  const active = new Set();
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".pin")) return;
    active.add(e.pointerId);
    if (active.size > 1) { clearTimeout(timer); moved = true; return; }
    start = { x: e.clientX, y: e.clientY };
    fired = false; moved = false;
    timer = setTimeout(() => { if (!moved) { fired = true; onLong(start.x, start.y); } }, LONG_PRESS_MS);
  });
  el.addEventListener("pointermove", (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) { moved = true; clearTimeout(timer); }
  });
  const end = (e, cancelled) => {
    active.delete(e.pointerId);
    clearTimeout(timer);
    if (active.size === 0 && start) {
      if (!cancelled && !moved && !fired) onTap?.();
      start = null;
    }
  };
  el.addEventListener("pointerup", (e) => end(e, false));
  el.addEventListener("pointercancel", (e) => end(e, true));
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); onLong(e.clientX, e.clientY); });
}

for (const el of [view2d, view3d]) {
  gesture(el, { onLong: showLP, onTap: () => { select(null); hideLP(); } });
}
stage.addEventListener("pointerdown", (e) => { if (!e.target.closest(".menu")) hideLP(); }, true);
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { hideLP(); select(null); }
});

/* ----------------------------------------------------------- 2D pan / zoom */
const view = { z: 1, tx: 0, ty: 0 };

function sheetSize() {
  const W = view2d.clientWidth;
  return { W, H: W * ASPECT };
}

function apply() {
  const { W, H } = sheetSize();
  view.z = Math.min(Math.max(view.z, 0.9), 12);
  view.tx = Math.min(Math.max(view.tx, 60 - W * view.z), view2d.clientWidth - 60);
  view.ty = Math.min(Math.max(view.ty, 60 - H * view.z), view2d.clientHeight - 60);
  // Zoom by resizing the sheet (not CSS scale) so the browser re-samples the full-resolution image and stays sharp.
  sheet.style.width = `${W * view.z}px`;
  sheet.style.transform = `translate(${view.tx}px, ${view.ty}px)`;
  positionMenus();
}

function zoomAt(px, py, f) {
  const z0 = view.z;
  view.z = Math.min(Math.max(z0 * f, 0.9), 12);
  const r = view.z / z0;
  view.tx = px - (px - view.tx) * r;
  view.ty = py - (py - view.ty) * r;
  apply();
}

function initView() {
  const { W, H } = sheetSize();
  view.z = 3.2;
  view.tx = view2d.clientWidth / 2 - DEFAULT_2D.x * W * view.z;
  view.ty = view2d.clientHeight * 0.62 - DEFAULT_2D.y * H * view.z;
  const s = pinScribblePos();
  scribble.style.left = s.left;
  scribble.style.top = s.top;
  apply();
}
function pinScribblePos() {
  return { left: `${DEFAULT_2D.x * 100}%`, top: `${(DEFAULT_2D.y + 0.012) * 100}%` };
}

{
  const pts = new Map();
  const local = (e) => {
    const r = view2d.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  view2d.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".pin") || e.button !== 0) return;
    view2d.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
    view2d.classList.add("panning");
  });
  view2d.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    const next = local(e);
    if (pts.size === 1) {
      const prev = pts.get(e.pointerId);
      view.tx += next.x - prev.x;
      view.ty += next.y - prev.y;
      pts.set(e.pointerId, next);
      if (Math.hypot(next.x - prev.x, next.y - prev.y) > 0) hideLP();
      apply();
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const prevC = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const prevD = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pts.set(e.pointerId, next);
      const [c, d] = [...pts.values()];
      const newC = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
      const newD = Math.hypot(c.x - d.x, c.y - d.y) || 1;
      view.tx += newC.x - prevC.x;
      view.ty += newC.y - prevC.y;
      zoomAt(newC.x, newC.y, newD / prevD);
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (!pts.size) view2d.classList.remove("panning");
  };
  view2d.addEventListener("pointerup", up);
  view2d.addEventListener("pointercancel", up);
  view2d.addEventListener("wheel", (e) => {
    e.preventDefault();
    const p = local(e);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  }, { passive: false });
  view2d.addEventListener("dblclick", (e) => {
    if (e.target.closest(".pin")) return;
    const p = local(e);
    zoomAt(p.x, p.y, 1.8);
  });
}

/* ----------------------------------------------------------------- 3D view */
function update3dPins() {
  if (!scene3d || state.mode !== "3d") return;
  for (const pin of state.pins) {
    if (pin.mode !== "3d" || !pin.p) continue;
    const el = $(`.pin[data-id="${pin.id}"]`, pins3dLayer);
    if (!el) continue;
    const s = scene3d.project(pin.p, pin.n);
    el.style.display = s.visible ? "" : "none";
    el.style.left = `${s.x}px`;
    el.style.top = `${s.y}px`;
    el.style.setProperty("--pin-scale", s.scale.toFixed(3));
  }
  positionMenus();
}

async function ensure3D() {
  if (scene3d) return true;
  try {
    const mod = await import("./scene3d.js?v=17");
    Scene3DClass = mod.Scene3D;
    const sc = new Scene3DClass(view3d, update3dPins);
    await sc.load();
    for (const pin of state.pins) {
      if (pin.mode === "3d" && !pin.p) {
        const h = sc.defaultPin();
        if (h) { pin.p = h.point; pin.n = h.normal; }
      }
    }
    scene3d = sc;
    renderPins();
    return true;
  } catch (err) {
    console.error(err);
    toast("The 3D view could not load. Check your connection and try again");
    return false;
  }
}

async function setMode(mode) {
  if (mode === state.mode) return;
  select(null);
  hideLP();
  if (mode === "3d") {
    if (!(await ensure3D())) return;
    scene3d.start();
  } else {
    scene3d?.stop();
  }
  state.mode = mode;
  stage.dataset.mode = mode;
  modeSwitch.textContent = mode === "2d" ? "3D" : "2D";
  modeSwitch.setAttribute("aria-label", mode === "2d" ? "Switch to 3D" : "Switch to 2D");
  if (mode === "3d") { scene3d.resize(); update3dPins(); }
}
modeSwitch.addEventListener("click", () => setMode(state.mode === "2d" ? "3d" : "2d"));

/* ------------------------------------------------------ bottom toolbar etc. */
function setDock(open) {
  dock.dataset.open = String(open);
  $("#expandBtn").setAttribute("aria-expanded", String(open));
}
$("#expandBtn").addEventListener("click", () => setDock(true));
$("#collapseBtn").addEventListener("click", () => setDock(false));

function openMarkups() {
  setDock(false);
  markups.classList.add("show");
  select(null);
}
function closeMarkups() {
  markups.classList.remove("show");
  hideSub();
}
$("#markupsTool").addEventListener("click", openMarkups);
$("#markupsClose").addEventListener("click", closeMarkups);

/* Sub-toolbars sit 4px left of the markups panel, centred on the button that opens them:
   the top Markups button opens the markup tools bar (#subbar); the shape tool opens the annotation tools bar (#annbar).
   A tap toggles; a long press (or right-click) opens too. */
const modeBtn = $('[data-mode="markups"]', markups);
const shapeBtn = $('[data-tool="shape"]', markups);
const BARS = [
  { bar: subbar, btn: modeBtn },
  { bar: $("#annbar"), btn: shapeBtn },
];
function hideSub() {
  for (const { bar, btn } of BARS) { bar.classList.remove("show"); btn.removeAttribute("aria-expanded"); }
}
function showSub(item) {
  hideSub();
  const sr = stage.getBoundingClientRect(), br = item.btn.getBoundingClientRect();
  item.bar.classList.add("show");
  const top = br.top - sr.top + (br.height - item.bar.offsetHeight) / 2;
  item.bar.style.top = Math.max(8, Math.min(top, sr.height - item.bar.offsetHeight - 8)) + "px";
  item.btn.setAttribute("aria-expanded", "true");
}
for (const item of BARS) {
  let timer = null, p0 = null, swallow = false;
  const cancel = () => { clearTimeout(timer); timer = null; };
  item.btn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    p0 = { x: e.clientX, y: e.clientY };
    swallow = false;
    timer = setTimeout(() => { swallow = true; showSub(item); }, LONG_PRESS_MS);
  });
  item.btn.addEventListener("pointermove", (e) => { if (p0 && Math.hypot(e.clientX - p0.x, e.clientY - p0.y) > 8) cancel(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) item.btn.addEventListener(ev, cancel);
  item.btn.addEventListener("contextmenu", (e) => { e.preventDefault(); cancel(); swallow = true; showSub(item); });
  // A long press has already opened the bar, so swallow the click that follows it.
  item.btn.addEventListener("click", (e) => {
    if (swallow) { swallow = false; e.stopImmediatePropagation(); return; }
    item.bar.classList.contains("show") ? hideSub() : showSub(item);
  }, true);
}
for (const { bar, btn } of BARS) {
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sub]");
    if (!b) return;
    $$("[data-sub]", bar).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    if (btn === shapeBtn) $$("[data-tool][aria-pressed]", markups).forEach((x) => x.setAttribute("aria-pressed", String(x === shapeBtn)));
    hideSub();
  });
}
stage.addEventListener("pointerdown", (e) => { if (!e.target.closest(".subbar, #markups")) hideSub(); }, true);
markups.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("button");
  if (b && b !== modeBtn && b !== shapeBtn) hideSub();
}, true);

/* Selection-mode view button (bottom left) */
$("#selectBtn").addEventListener("click", (e) => {
  const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
  e.currentTarget.setAttribute("aria-pressed", String(on));
  toast(on ? "Selection mode on" : "Selection mode off");
});

const SWATCHES = ["#4d95d0", "#e5534b", "#2fa66a", "#faa21b", "#8a63d2"];
let swatchIdx = 0;
markups.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tool]");
  if (!b) return;
  const tool = b.dataset.tool;
  if (tool === "undo") return toast("Nothing to undo");
  if (tool === "color") {
    swatchIdx = (swatchIdx + 1) % SWATCHES.length;
    $(".swatch", b).style.background = SWATCHES[swatchIdx];
    return;
  }
  $$("[data-tool][aria-pressed]", markups).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
});

/* ------------------------------------------------------------------- boot */
window.addEventListener("resize", () => { apply(); update3dPins(); });
renderPins();
requestAnimationFrame(() => { initView(); });

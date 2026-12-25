"use strict";
const root = document.getElementById("root");
let session, data = { tiles: [], host: "" }, editing = false, dragging = false, chosen = 0, timer;

const PATHS = {
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.500s-1.2 6.200-3.6 8.500c-2.4-2.300-3.6-5.200-3.6-8.500s1.200-6.200 3.600-8.500z"/>',
  pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  logout: '<path d="M10 5H5v14h5M14 8l4 4-4 4M9 12h9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.500 10.500z"/>',
};

function icon(name) {
  const box = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" })) box.setAttribute(k, v);
  box.innerHTML = PATHS[name];  // alleen vaste tekst van hierboven
  return box;
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

async function api(path, body) {
  const response = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const value = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "api/login") { start(); }
  if (!response.ok) throw new Error(value.error || "Hub geeft geen antwoord");
  return value;
}

function themeSwitch() {
  const box = h("span", { class: "segment" });
  const draw = () => box.replaceChildren(...[["auto", "Auto", "Automatisch"], ["licht", icon("sun"), "Licht"], ["donker", icon("moon"), "Donker"]].map(([value, label, title]) =>
    h("button", { type: "button", title, class: document.documentElement.dataset.keuze === value ? "active" : "", onclick: () => { window.setTheme(value); draw(); } }, label)));
  draw();
  return box;
}

const brand = () => h("div", { class: "brand" }, h("img", { src: "logo.svg", alt: "" }), "Hub");
const field = (label, attrs) => { const input = h("input", attrs); return [h("label", { class: "field" }, label, input), input]; };

// Inloggen en de eerste keer instellen: hetzelfde venster als in de andere apps.
function gate() {
  const setup = session.setup;
  const error = h("div", { class: "error" });
  const name = h("input", { placeholder: "Je voornaam", autocomplete: "given-name" });
  const password = h("input", { type: "password", placeholder: setup ? "Nieuw wachtwoord" : "Wachtwoord", autocomplete: setup ? "new-password" : "current-password", required: true });
  const again = h("input", { type: "password", placeholder: "Herhaal wachtwoord", autocomplete: "new-password", required: true });
  const submit = async (event) => {
    event.preventDefault();
    error.textContent = "";
    if (setup && password.value !== again.value) { error.textContent = "De wachtwoorden zijn niet gelijk"; return; }
    try { await api(setup ? "api/setup" : "api/login", { name: name.value, password: password.value }); start(); }
    catch (e) { error.textContent = e.message; password.select(); }
  };
  const content = setup && !session.home
    ? [h("div", { class: "soft" }, "Stel Hub de eerste keer in via het lokale adres van je server.")]
    : [setup ? name : null, password, setup ? again : null, error, h("button", { class: "btn primary", type: "submit" }, setup ? "Beginnen" : "Inloggen")];
  root.replaceChildren(h("div", { class: "login" },
    h("form", { class: "glass", onsubmit: submit }, brand(), content),
    h("div", { class: "under" }, h("span", { class: "small soft" }, `v${session.version}`), themeSwitch())));
  (setup && session.home ? name : password).focus();
}

function greeting() {
  const hour = new Date().getHours();
  const part = hour < 6 ? "Goedenacht" : hour < 12 ? "Goedemorgen" : hour < 18 ? "Goedemiddag" : "Goedenavond";
  return session.name ? `${part}, ${session.name}` : part;
}

function moment() {
  const now = new Date();
  const day = now.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
  return `${day[0].toUpperCase()}${day.slice(1)} · ${now.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`;
}

const COLORS = [["#7b6cf6", "#4f46c8"], ["#56b4f7", "#2f7fd6"], ["#f7a14c", "#e0662f"], ["#55c98a", "#2b9163"], ["#f6c34a", "#d9920f"], ["#f27b7b", "#c84256"], ["#e77ad0", "#a8429c"], ["#4fcfc4", "#218f93"]];

// Tot het logo er is (of als er geen is) staat er de beginletter.
function art(tile) {
  const [a, b] = COLORS[[...tile.title].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length];
  const box = h("div", { class: "art", style: `background:linear-gradient(160deg,${a},${b})` }, h("span", {}, (tile.title[0] || "?").toUpperCase()));
  const image = h("img", { alt: "", hidden: true, draggable: "false", src: `api/icon?id=${encodeURIComponent(tile.id)}&v=${tile.logo}` });
  image.addEventListener("load", () => { image.hidden = false; box.classList.add("picture"); });
  image.addEventListener("error", () => image.remove());
  if (tile.logo) box.append(image);
  return box;
}

// Begint op Lokaal als je Hub via een thuisadres opent, anders op Domein. Je keuze blijft per adres bewaard.
const atHome = () => /^(localhost|\[::1\]|[^.]+|.+\.(local|lan)|10\.[\d.]+|127\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+)$/.test(location.hostname);
let via = atHome() ? "lokaal" : "domein";
try { via = localStorage.getItem("hub-via") || via; } catch (e) { /* geen opslag */ }
// Ontbreekt een adres, dan het adres dat er wel is.
const address = (tile) => (via === "lokaal" ? tile.href || tile.url : tile.url || tile.href);

function viaSwitch() {
  const box = h("span", { class: "via" });
  const set = (value) => {
    via = value;
    try { localStorage.setItem("hub-via", value); } catch (e) { /* geen opslag */ }
    fill();
    draw();
  };
  const fill = () => box.replaceChildren(...[["lokaal", "home", "Lokaal openen"], ["domein", "globe", "Via domein openen"]].map(([value, name, label]) =>
    h("button", { type: "button", class: via === value ? "active" : "", title: label, "aria-label": label, "aria-pressed": String(via === value), onclick: () => set(value) }, icon(name))));
  fill();
  return box;
}
const external = { target: "_blank", rel: "noopener noreferrer" };

function tileNode(tile) {
  const inside = [art(tile), h("span", { class: "label" }, tile.title)];
  if (editing) {
    const node = h("div", { class: "tile movable", "data-id": tile.id }, h("button", { type: "button", class: "open", title: `${tile.title}: klik om te bewerken, sleep om te verplaatsen`, onclick: () => tileDialog(tile) }, inside),
      h("span", { class: "badge", "aria-hidden": "true" }, icon("pencil")));
    node.addEventListener("pointerdown", (event) => drag(event, node));
    return node;
  }
  return h("div", { class: "tile" },
    address(tile) ? h("a", { class: "open", href: address(tile), title: address(tile), ...external }, inside)
      : h("button", { type: "button", class: "open", title: "Nog geen adres", onclick: () => tileDialog(tile) }, inside));
}

// Slepen: de tegel komt los en volgt de muis of vinger, de andere schuiven opzij.
function drag(start, node) {
  if (start.button !== 0 || query.value.trim()) return;
  const box = node.getBoundingClientRect(), dx = start.clientX - box.left, dy = start.clientY - box.top;
  let ghost;
  const tiles = () => [...pad.querySelectorAll(".movable")];

  const slide = (change) => {
    const before = new Map(tiles().map((t) => [t, t.getBoundingClientRect()]));
    change();
    for (const [t, old] of before) {
      const now = t.getBoundingClientRect();
      if (old.left !== now.left || old.top !== now.top) t.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    }
  };
  const move = (event) => {
    if (event.pointerId !== start.pointerId) return;
    if (!ghost) {
      if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 6) return;
      dragging = true;
      ghost = node.cloneNode(true);
      ghost.classList.add("ghost");
      ghost.style.width = `${box.width}px`;
      document.body.append(ghost);
      node.classList.add("gap");
    }
    ghost.style.left = `${event.clientX - dx}px`;
    ghost.style.top = `${event.clientY - dy}px`;
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest(".movable");
    if (!over || over === node || !pad.contains(over) || over.getAnimations().length) return;
    const list = tiles();
    slide(() => { if (list.indexOf(node) < list.indexOf(over)) over.after(node); else over.before(node); balance(); });
  };
  const stop = async (event) => {
    if (event.pointerId !== start.pointerId) return;
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", stop);
    removeEventListener("pointercancel", stop);
    if (!ghost) return;
    // De klik die op het loslaten volgt mag niet het bewerkvenster openen.
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", swallow, true), 50);
    const end = node.getBoundingClientRect();
    await ghost.animate([{ left: ghost.style.left, top: ghost.style.top }, { left: `${end.left}px`, top: `${end.top}px` }], { duration: 160, easing: "ease-out", fill: "forwards" }).finished;
    ghost.remove();
    node.classList.remove("gap");
    const ids = tiles().map((t) => t.dataset.id);
    data.tiles.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    try { await api("api/order", { ids }); }
    finally { dragging = false; draw(); }
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", stop);
  addEventListener("pointercancel", stop);
}

let pad, query;
const found = () => data.tiles.filter((t) => t.title.toLowerCase().includes(query.value.trim().toLowerCase()));

function draw() {
  const list = found();
  const nodes = list.map(tileNode);
  if (query.value.trim() && nodes[chosen]) nodes[chosen].classList.add("chosen");
  if (!query.value.trim()) {
    nodes.push(h("div", { class: "tile add" }, h("button", { type: "button", class: "open", onclick: () => tileDialog(null) },
      h("div", { class: "art glass" }, icon("plus")), h("span", { class: "label" }, "Toevoegen"))));
  }
  pad.replaceChildren(...nodes);
  balance();
}

// Verdeelt de tegels zo over de rijen dat die hooguit één app verschillen.
function balance() {
  pad.querySelectorAll(".break").forEach((b) => b.remove());
  const tiles = [...pad.children];
  if (!tiles.length) return;
  const style = getComputedStyle(pad), gap = parseFloat(style.columnGap);
  const width = pad.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const fit = Math.max(1, Math.floor((width + gap) / (tiles[0].offsetWidth + gap)));
  const rows = Math.ceil(tiles.length / fit), size = Math.floor(tiles.length / rows);
  let longer = tiles.length % rows, next = 0;
  for (let row = 1; row < rows; row++) {
    next += size + (longer-- > 0 ? 1 : 0);
    tiles[next].before(h("i", { class: "break" }));
  }
}
addEventListener("resize", () => { if (pad?.isConnected && !dragging) balance(); });

async function refresh() {
  if (dragging) return;
  const fresh = await api("api/tiles");
  if (dragging) return;
  const changed = JSON.stringify(fresh) !== JSON.stringify(data);
  data = fresh;
  if (changed) draw();
}

function keys(event) {
  const list = found(), last = list.length - 1;
  if (event.key === "Escape") { query.value = ""; chosen = 0; draw(); }
  else if (!query.value.trim()) return;
  else if (event.key === "ArrowRight" || event.key === "ArrowDown") { event.preventDefault(); chosen = Math.min(last, chosen + 1); draw(); }
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") { event.preventDefault(); chosen = Math.max(0, chosen - 1); draw(); }
  else if (event.key === "Enter" && list[chosen] && address(list[chosen])) window.open(address(list[chosen]), "_blank", "noopener,noreferrer");
}

function board() {
  const title = h("h1", {}, greeting()), when = h("p", { class: "soft" }, moment());
  pad = h("div", { class: "pad" });
  query = h("input", { type: "search", placeholder: "Zoeken", "aria-label": "Zoeken", autocomplete: "off", oninput: () => { chosen = 0; draw(); }, onkeydown: keys });
  const pencil = h("button", { type: "button", class: "icon", title: "Tegels bewerken", onclick: () => { editing = !editing; pencil.classList.toggle("active", editing); draw(); } }, icon("pencil"));
  root.replaceChildren(
    h("div", { class: "top" }, brand(), h("div", { class: "right" }, viaSwitch(), themeSwitch(), pencil,
      h("button", { type: "button", class: "icon", title: "Instellingen", onclick: settingsDialog }, icon("gear")),
      h("button", { type: "button", class: "icon", title: "Uitloggen", onclick: async () => { await api("api/logout", {}); start(); } }, icon("logout")))),
    h("div", { class: "hero" }, title, when),
    h("div", { class: "find glass" }, icon("search"), query),
    pad);
  draw();
  if (matchMedia("(pointer: fine)").matches) query.focus();
  let ticks = 0;
  clearInterval(timer);
  timer = setInterval(() => {
    title.textContent = greeting(); when.textContent = moment();
    if (++ticks % 3 === 0 && !document.hidden) refresh().catch(() => {});
  }, 10000);
}

function dialog(...children) {
  const box = h("dialog", {}, ...children);
  box.addEventListener("close", () => box.remove());
  document.body.append(box);
  box.showModal();
  return box;
}

const read = (file) => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(file); });

function tileDialog(tile) {
  const [titleRow, title] = field("Naam", { value: tile?.title || "", required: true, maxlength: 60 });
  const [urlRow, url] = field("Adres met domein", { value: tile?.url || "", placeholder: "https://naam.jouwdomein.nl", inputmode: "url", autocapitalize: "off" });
  const [localRow, local] = field("Poort voor thuis", { value: tile?.local || "", placeholder: "8096", inputmode: "numeric", autocapitalize: "off" });
  const [logoRow, logo] = field("Logo (niet verplicht)", { type: "file", accept: "image/*" });
  const error = h("div", { class: "error" });
  const save = async (event) => {
    event.preventDefault();
    try {
      const file = logo.files[0];
      if (file && file.size > 3 * 1024 * 1024) throw new Error("Het logo is groter dan 3 MB");
      await api("api/tile", { id: tile?.id || "", title: title.value, url: url.value, local: local.value, logo: file ? await read(file) : "" });
      box.close(); await refresh();
    } catch (e) { error.textContent = e.message; }
  };
  const remove = async () => { try { await api("api/tile/remove", { id: tile.id }); box.close(); await refresh(); } catch (e) { error.textContent = e.message; } };
  const box = dialog(h("form", { onsubmit: save }, h("h2", {}, tile ? tile.title : "Nieuwe link"), titleRow, urlRow, localRow, logoRow, error,
    h("div", { class: "actions" },
      tile ? h("button", { type: "button", class: "btn left", onclick: remove }, "Verwijderen") : null,
      h("button", { type: "button", class: "btn", onclick: () => box.close() }, "Annuleren"),
      h("button", { type: "submit", class: "btn primary" }, "Opslaan"))));
}

function settingsDialog() {
  const [nameRow, name] = field("Je naam", { value: session.name, maxlength: 40 });
  const [hostRow, host] = field("IP-adres van je server", { value: data.host, placeholder: "192.168.1.10" });
  const [oldRow, old] = field("Huidig wachtwoord", { type: "password", autocomplete: "current-password" });
  const [newRow, fresh] = field("Nieuw wachtwoord", { type: "password", autocomplete: "new-password" });
  const error = h("div", { class: "error" });
  const save = async (event) => {
    event.preventDefault();
    try {
      await api("api/settings", { name: name.value, host: host.value, old: old.value, password: fresh.value });
      box.close(); session.name = name.value.trim(); await refresh(); board();
    } catch (e) { error.textContent = e.message; }
  };
  const box = dialog(h("form", { onsubmit: save }, h("h2", {}, "Instellingen"), nameRow, hostRow,
    h("details", {}, h("summary", {}, "Wachtwoord wijzigen"), h("div", { class: "stack" }, oldRow, newRow)),
    error,
    h("div", { class: "actions" }, h("button", { type: "button", class: "btn", onclick: () => box.close() }, "Annuleren"),
      h("button", { type: "submit", class: "btn primary" }, "Opslaan"))));
}

async function start() {
  clearInterval(timer);
  document.querySelectorAll("dialog").forEach((d) => d.remove());
  editing = false;
  try {
    session = await api("api/session");
    if (!session.signed) return gate();
    data = await api("api/tiles");
    board();
  } catch (e) {
    root.replaceChildren(h("div", { class: "login" }, e.message));
    timer = setTimeout(start, 3000);
  }
}
start();

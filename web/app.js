"use strict";
const root = document.getElementById("root");
let session, data = { tiles: [], host: "" }, editing = false, chosen = 0, timer;

const PATHS = {
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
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
  const image = h("img", { alt: "", hidden: true, src: `api/icon?id=${encodeURIComponent(tile.id)}&v=${tile.logo || tile.shared_logo}-${encodeURIComponent(tile.href + tile.url)}` });
  image.addEventListener("load", () => { image.hidden = false; box.classList.add("picture"); });
  image.addEventListener("error", () => image.remove());
  box.append(image);
  return box;
}

const address = (tile) => tile.url || tile.href;
const external = { target: "_blank", rel: "noopener noreferrer" };

function tileNode(tile) {
  const inside = [art(tile), h("span", { class: "label" }, tile.title)];
  if (editing) {
    return h("div", { class: "tile" }, h("button", { type: "button", class: "open", title: `${tile.title} bewerken`, onclick: () => tileDialog(tile) }, inside),
      h("span", { class: "badge", "aria-hidden": "true" }, icon("pencil")));
  }
  return h("div", { class: "tile" },
    address(tile) ? h("a", { class: "open", href: address(tile), title: address(tile), ...external }, inside)
      : h("button", { type: "button", class: "open", title: "Nog geen adres", onclick: () => tileDialog(tile) }, inside),
    tile.url && tile.href ? h("a", { class: "badge", href: tile.href, title: "Lokaal openen", "aria-label": `${tile.title} lokaal openen`, ...external }, icon("home")) : null);
}

let pad, query;
const found = () => data.tiles.filter((t) => !t.hidden && t.title.toLowerCase().includes(query.value.trim().toLowerCase()));

function draw() {
  const list = found();
  const nodes = list.map(tileNode);
  if (query.value.trim() && nodes[chosen]) nodes[chosen].classList.add("chosen");
  if (!query.value.trim()) {
    nodes.push(h("div", { class: "tile add" }, h("button", { type: "button", class: "open", onclick: () => tileDialog(null) },
      h("div", { class: "art glass" }, icon("plus")), h("span", { class: "label" }, "Toevoegen"))));
  }
  pad.replaceChildren(...nodes);
}

async function refresh() {
  const fresh = await api("api/tiles");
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
    h("div", { class: "top" }, brand(), h("div", { class: "right" }, themeSwitch(), pencil,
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
  const [localRow, local] = field("Lokaal: poort of adres", { value: tile?.local || "", placeholder: "8096", autocapitalize: "off" });
  const [logoRow, logo] = field("Eigen logo (niet verplicht)", { type: "file", accept: "image/*" });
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
      tile ? h("button", { type: "button", class: "btn left", onclick: remove }, tile.source === "glassos" ? "Verbergen" : "Verwijderen") : null,
      h("button", { type: "button", class: "btn", onclick: () => box.close() }, "Annuleren"),
      h("button", { type: "submit", class: "btn primary" }, "Opslaan"))));
}

function settingsDialog() {
  const [nameRow, name] = field("Je naam", { value: session.name, maxlength: 40 });
  const [hostRow, host] = field("IP-adres van je server", { value: data.host, placeholder: "192.168.1.10" });
  const [oldRow, old] = field("Huidig wachtwoord", { type: "password", autocomplete: "current-password" });
  const [newRow, fresh] = field("Nieuw wachtwoord", { type: "password", autocomplete: "new-password" });
  const error = h("div", { class: "error" });
  const hidden = data.tiles.filter((t) => t.hidden).map((t) => {
    const row = h("div", { class: "row" }, h("span", { class: "grow" }, t.title),
      h("button", { type: "button", class: "btn", onclick: async () => { await api("api/tile/show", { id: t.id }); row.remove(); await refresh(); } }, "Tonen"));
    return row;
  });
  const save = async (event) => {
    event.preventDefault();
    try {
      await api("api/settings", { name: name.value, host: host.value, old: old.value, password: fresh.value });
      box.close(); session.name = name.value.trim(); await refresh(); board();
    } catch (e) { error.textContent = e.message; }
  };
  const box = dialog(h("form", { onsubmit: save }, h("h2", {}, "Instellingen"), nameRow, hostRow,
    h("details", {}, h("summary", {}, "Wachtwoord wijzigen"), h("div", { class: "stack" }, oldRow, newRow)),
    hidden.length ? h("details", {}, h("summary", {}, "Verborgen apps"), h("div", { class: "stack" }, hidden)) : null,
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

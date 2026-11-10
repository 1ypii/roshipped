const pageSize = 60;
const liveUrl = "/api/live";

const state = { games: [], events: [], gaps: new Map(), query: "", from: 0, to: Infinity, sort: "newest", view: "grid", page: 1, generated: null };

const cards = document.getElementById("cards");
const feed = document.getElementById("feed-list");
const empty = document.getElementById("empty");
const search = document.getElementById("search");
const tabs = document.getElementById("tabs");
const views = document.getElementById("views");
const filters = document.getElementById("filters");
const sort = document.getElementById("sort");
const range = document.getElementById("range");
const pagers = document.querySelectorAll(".pager");
const listPage = document.getElementById("list");
const gamePage = document.getElementById("game");

const placeholder = "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 44 44%22%3E%3Crect width=%2244%22 height=%2244%22 fill=%22%23232428%22/%3E%3C/svg%3E";

const escMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function esc(s) {
  return String(s).replace(/[&<>"]/g, c => escMap[c]);
}

function digits(text) {
  return [...String(text)].map(ch => `<span class="roll">${ch}</span>`).join("");
}

function badge(on) {
  return on ? `<img class="verified" src="verified.svg" alt="verified" title="verified">` : "";
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function ago(iso) {
  const secs = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (secs < 90) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${plural(mins, "minute")} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  const days = Math.floor(hours / 24);
  if (days < 31) return `${plural(days, "day")} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${plural(months, "month")} ago`;
  return `${plural(Math.floor(days / 365), "year")} ago`;
}

function gapText(hours) {
  if (hours < 48) return plural(Math.max(Math.round(hours), 1), "hour");
  const days = Math.round(hours / 24);
  if (days < 31) return plural(days, "day");
  return plural(Math.round(days / 30), "month");
}

function compact(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "b";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "m";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return String(n);
}

function stale(iso) {
  return Date.now() - new Date(iso) > 30 * 86400000;
}

function fresh(iso) {
  return Date.now() - new Date(iso) < 86400000;
}

function card(g) {
  const gap = state.gaps.get(g.id);
  return `<a class="card${stale(g.updated) ? " is-quiet" : ""}" href="#game/${g.id}" data-id="${g.id}">
    <span class="card-name">${esc(g.name)}</span>
    <span class="thumb"><img src="${esc(g.icon || placeholder)}" alt="" loading="lazy" onerror="this.src='${placeholder}'"></span>
    <span class="rows">
      <span class="row"><i>shipped</i><b${fresh(g.updated) ? ` class="is-fresh"` : ""}>${ago(g.updated)}</b></span>
      <span class="row"><i>by</i><b>${esc(g.creator)}${badge(g.creatorVerified)}</b></span>
      <span class="row"><i>playing</i><b class="v-playing">${digits(compact(g.playing))}</b></span>
      <span class="row"><i>visits</i><b class="v-visits">${digits(compact(g.visits))}</b></span>
      <span class="row"><i>gap before</i><b>${gap ? gapText(gap) : "none seen"}</b></span>
    </span>
  </a>`;
}

function filtered() {
  const q = state.query.trim().toLowerCase();
  let list = state.games;

  if (state.from > 0 || state.to < Infinity) {
    const newest = Date.now() - state.from * 86400000;
    const oldest = state.to === Infinity ? -Infinity : Date.now() - state.to * 86400000;
    list = list.filter(g => {
      const t = new Date(g.updated).getTime();
      return t <= newest && t > oldest;
    });
  }
  if (q) {
    list = list.filter(g => (g.name + " " + g.creator).toLowerCase().includes(q));
  }

  const sorted = list.slice();
  if (state.sort === "playing") sorted.sort((a, b) => b.playing - a.playing);
  else if (state.sort === "visits") sorted.sort((a, b) => b.visits - a.visits);
  else if (state.sort === "gap") sorted.sort((a, b) => (state.gaps.get(b.id) || 0) - (state.gaps.get(a.id) || 0));
  else sorted.sort((a, b) => new Date(b.updated) - new Date(a.updated));
  return sorted;
}

function dayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((start - day) / 86400000);
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  return `${d.getDate()} ${monthNames[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? " " + d.getFullYear() : ""}`;
}

function eventRow(e) {
  const gap = e.previous ? gapText((new Date(e.at) - new Date(e.previous)) / 3600000) + " since last" : "first ship seen";
  const inner = `<img src="${esc(e.icon || placeholder)}" alt="" loading="lazy" onerror="this.src='${placeholder}'">
    <span class="event-name">${esc(e.name)}</span>
    <span class="event-gap">${gap}</span>
    <span class="event-playing">${compact(e.playing)} playing</span>
    <span class="event-when">${ago(e.at)}</span>`;
  if (state.games.some(g => g.id === e.id)) return `<a class="event" href="#game/${e.id}">${inner}</a>`;
  return `<a class="event" href="https://www.roblox.com/games/${e.place}" target="_blank" rel="noopener">${inner}</a>`;
}

function pagerHtml(page, last) {
  const nums = new Set([1, last, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4, 5].forEach(n => nums.add(n));
  if (page >= last - 2) [last - 1, last - 2, last - 3, last - 4].forEach(n => nums.add(n));
  const list = [...nums].filter(n => n >= 1 && n <= last).sort((a, b) => a - b);
  let html = `<button data-page="${page - 1}" ${page === 1 ? "disabled" : ""} aria-label="previous page">&#9664;</button>`;
  let prev = 0;
  for (const n of list) {
    if (n - prev > 1) html += `<span>...</span>`;
    html += `<button data-page="${n}" ${n === page ? 'class="on"' : ""}>${n}</button>`;
    prev = n;
  }
  return html + `<button data-page="${page + 1}" ${page === last ? "disabled" : ""} aria-label="next page">&#9654;</button>`;
}

function pageOf(list) {
  const last = Math.max(1, Math.ceil(list.length / pageSize));
  state.page = Math.min(Math.max(state.page, 1), last);
  const html = last > 1 ? pagerHtml(state.page, last) : "";
  for (const pager of pagers) pager.innerHTML = html;
  empty.hidden = list.length > 0 || !state.generated;
  const first = (state.page - 1) * pageSize;
  const slice = list.slice(first, first + pageSize);
  range.textContent = slice.length ? `showing ${(first + 1).toLocaleString()} to ${(first + slice.length).toLocaleString()} of ${list.length.toLocaleString()}` : "";
  return slice;
}

function renderFeed() {
  const slice = pageOf(state.events);
  let html = "";
  let day = "";
  for (const e of slice) {
    const label = dayLabel(e.at);
    if (label !== day) {
      if (day) html += `</div>`;
      day = label;
      html += `<h2 class="day">${label}</h2><div class="events">`;
    }
    html += eventRow(e);
  }
  feed.innerHTML = day ? html + `</div>` : "";
}

function render() {
  if (state.view === "feed") renderFeed();
  else cards.innerHTML = pageOf(filtered()).map(card).join("");
}

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

function within(days) {
  const cutoff = Date.now() - days * 86400000;
  return state.games.filter(g => new Date(g.updated).getTime() >= cutoff).length;
}

const counters = new Map();

function count(id, value) {
  const el = document.getElementById(id);
  const from = counters.get(id);
  counters.set(id, value);

  if (from === undefined || from === value || reduced) {
    el.textContent = value.toLocaleString();
    return;
  }

  const diff = value - from;
  const t0 = performance.now();
  function step(t) {
    const p = Math.min((t - t0) / 600, 1);
    el.textContent = Math.round(from + diff * (1 - Math.pow(1 - p, 3))).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function renderStats() {
  count("stat-shipped", within(1));
  count("stat-tracked", state.games.length);
  count("stat-week", within(7));
  count("stat-cold", state.games.length - within(30));
  document.getElementById("stat-checked").textContent = state.generated ? ago(state.generated) : "";

  for (const tab of tabs.querySelectorAll(".tab")) {
    const from = Number(tab.dataset.from);
    const to = tab.dataset.to ? Number(tab.dataset.to) : Infinity;
    const newest = Date.now() - from * 86400000;
    const oldest = to === Infinity ? -Infinity : Date.now() - to * 86400000;
    const n = state.games.filter(g => {
      const t = new Date(g.updated).getTime();
      return t <= newest && t > oldest;
    }).length;
    tab.querySelector(".tab-n").textContent = n.toLocaleString();
  }
}

async function load() {
  try {
    const [games, events] = await Promise.all([
      fetch("data/games.json", { cache: "no-store" }).then(r => r.json()),
      fetch("data/events.json", { cache: "no-store" }).then(r => r.json()).catch(() => ({ events: [] }))
    ]);
    if (games.generated === state.generated) return;
    state.generated = games.generated;
    state.games = games.games || [];
    state.events = (events.events || []).slice().sort((a, b) => new Date(b.at) - new Date(a.at));
    state.gaps = new Map();
    for (const e of state.events) {
      if (state.gaps.has(e.id)) continue;
      state.gaps.set(e.id, (new Date(e.at) - new Date(e.previous)) / 3600000);
    }
    document.getElementById("spinner").hidden = true;
    renderStats();
    route();
    loadLive();
  } catch {}
}

async function liveCounts() {
  const ids = listPage.hidden || cards.hidden ? [] : [...cards.querySelectorAll(".card")].map(el => el.dataset.id).slice(0, 400);
  if (!gamePage.hidden && openId && !ids.includes(String(openId))) ids.push(openId);
  if (!ids.length) return { games: {} };
  const res = await fetch(`${liveUrl}?ids=${ids.join(",")}`, { cache: "no-store" });
  if (!res.ok) return { games: {} };
  return res.json();
}

let primed = false;

function tick(el, text, delta) {
  if (!el || el.textContent === text) return;

  const chars = [...text];
  if (el.children.length !== chars.length) {
    el.innerHTML = digits(text);
    return;
  }

  const climbing = delta > 0;
  for (let i = 0; i < chars.length; i++) {
    const slot = el.children[i];
    if (slot.textContent === chars[i]) continue;

    const previous = slot.textContent;
    slot.textContent = chars[i];
    if (!primed || !delta) continue;

    slot.dataset.old = previous;
    slot.classList.remove("tick-up", "tick-down");
    void slot.offsetWidth;
    slot.classList.add(climbing ? "tick-up" : "tick-down");
  }
}

async function loadLive() {
  if (!state.games.length || document.hidden) return;
  try {
    const live = await liveCounts();
    const fresh = live.games || {};
    const moves = new Map();

    for (const g of state.games) {
      const now = fresh[g.id];
      if (!now) continue;
      if (g.playing !== now.playing || g.visits !== now.visits || g.favorites !== now.favorites) {
        moves.set(g.id, {
          playing: now.playing - g.playing,
          visits: now.visits - g.visits,
          favorites: (now.favorites || g.favorites) - g.favorites
        });
      }
      g.playing = now.playing;
      g.visits = now.visits;
      if (now.favorites) g.favorites = now.favorites;
    }

    if (!moves.size) {
      primed = true;
      return;
    }

    for (const el of cards.querySelectorAll(".card")) {
      const id = Number(el.dataset.id);
      const move = moves.get(id);
      if (!move) continue;
      const g = state.games.find(x => x.id === id);
      tick(el.querySelector(".v-playing"), compact(g.playing), move.playing);
      tick(el.querySelector(".v-visits"), compact(g.visits), move.visits);
    }

    const move = !gamePage.hidden && moves.get(openId);
    if (move) {
      const g = state.games.find(x => x.id === openId);
      tick(gamePage.querySelector(".v-playing"), g.playing.toLocaleString(), move.playing);
      tick(gamePage.querySelector(".v-visits"), g.visits.toLocaleString(), move.visits);
      tick(gamePage.querySelector(".v-favorites"), g.favorites.toLocaleString(), move.favorites);
    }

    primed = true;
  } catch {}
}

setInterval(load, 120000);
setInterval(loadLive, 12000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadLive();
});

setInterval(() => {
  if (state.generated) renderStats();
}, 60000);

load();

let extras = null;
let extrasPending = null;

function loadExtras() {
  if (extras) return Promise.resolve(extras);
  if (!extrasPending) {
    extrasPending = Promise.all([
      fetch("data/details.json", { cache: "no-store" }).then(r => r.json()),
      fetch("data/creators.json", { cache: "no-store" }).then(r => r.json()),
      fetch("data/badges.json", { cache: "no-store" }).then(r => r.json()).catch(() => ({ creators: {} }))
    ]).then(([details, creators, badges]) => {
      extras = { games: details.games || {}, creators: creators.creators || {}, badges: badges.creators || {} };
      return extras;
    });
  }
  return extrasPending;
}

function date(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${monthNames[d.getMonth()]} ${d.getFullYear()}`;
}

function ratio(g) {
  const total = g.up + g.down;
  if (!total) return "0%";
  return `${Math.round((g.up / total) * 100)}%`;
}

function fact(label, value) {
  return `<div class="fact"><span>${label}</span><b>${value}</b></div>`;
}

function box(label, value, cls) {
  return `<div class="box"><span>${label}</span><b${cls ? ` class="${cls}"` : ""}>${value}</b></div>`;
}

function person(p, sub) {
  return `<a class="person" href="https://www.roblox.com/users/${Number(p.id)}/profile" target="_blank" rel="noopener">
    <img src="${esc(p.avatar || placeholder)}" alt="" loading="lazy" onerror="this.src='${placeholder}'">
    <span>
      <span class="person-name">${esc(p.display || p.name)}${badge(p.verified)}</span>
      <span class="person-sub">${esc(sub || "@" + p.name)}</span>
    </span>
  </a>`;
}

function badgeNote(record) {
  if (!record || !record.changed) return "";
  return `<p class="badge-note">${record.verified ? "got the verified badge" : "lost the verified badge"} ${ago(record.changed)}</p>`;
}

function creatorPanel(profile, record) {
  if (!profile) return "";

  const verified = record ? record.verified : Boolean(profile.verified);

  if (profile.type === "user") {
    return `<section class="panel">
      <h3>creator</h3>
      <div class="people">${person({ ...profile, verified }, "@" + profile.name)}</div>
      ${badgeNote(record)}
      ${profile.description ? `<p class="bio">${esc(profile.description)}</p>` : ""}
      <div>${fact("joined", date(profile.created))}</div>
    </section>`;
  }

  const roles = profile.roles.map(r => `<div class="role">
    <span class="role-name">${esc(r.name)}</span>
    <span class="role-rank">rank ${Number(r.rank)}</span>
    <span class="role-count">${r.members.toLocaleString()}</span>
  </div>`).join("");

  const staff = profile.staff.length
    ? `<h4>ranked members</h4><div class="people">${profile.staff.map(s => person(s, s.role)).join("")}</div>`
    : "";

  return `<section class="panel">
    <h3>group</h3>
    <div class="group-head">
      <a class="group-name" href="https://www.roblox.com/groups/${Number(profile.id)}" target="_blank" rel="noopener">${esc(profile.name)}${badge(verified)}</a>
      <span class="group-sub">${profile.members.toLocaleString()} members<span class="genre">${profile.open ? "open to join" : "invite only"}</span></span>
    </div>
    ${badgeNote(record)}
    ${profile.description ? `<p class="bio">${esc(profile.description)}</p>` : ""}
    ${profile.shout ? `<p class="shout">shout: ${esc(profile.shout)}</p>` : ""}
    ${profile.owner ? `<h4>owner</h4><div class="people">${person(profile.owner)}</div>` : `<p class="bio">no owner, the group is unclaimed</p>`}
    ${staff}
    <h4>roles</h4>
    <div>${roles}</div>
  </section>`;
}

let openId = null;
let listScroll = 0;

function openGame(g) {
  if (!gamePage.hidden && openId === g.id) return;
  if (gamePage.hidden) listScroll = scrollY;

  const back = `<a class="pill back" href="${state.view === "feed" ? "#feed" : "#"}">back to ${state.view === "feed" ? "feed" : "games"}</a>`;

  openId = g.id;
  listPage.hidden = true;
  gamePage.hidden = false;
  gamePage.innerHTML = `${back}<div class="spinner" role="status" aria-label="loading details"></div>`;
  scrollTo(0, 0);

  loadExtras().then(data => {
    if (openId !== g.id || gamePage.hidden) return;
    const d = data.games[g.id] || {};
    const profile = d.creatorKey ? data.creators[d.creatorKey] : null;
    const record = d.creatorKey ? data.badges[d.creatorKey] : null;
    const gap = state.gaps.get(g.id);
    const history = state.events.filter(e => e.id === g.id);
    const shots = d.shots || [];
    const creator = creatorPanel(profile, record);

    const ships = history.length ? `<section class="panel">
      <h3>recent ships</h3>
      <div>${history.slice(0, 10).map(e => `<div class="ship">
        <span class="ship-when">${ago(e.at)}</span>
        <span class="ship-gap">${e.previous ? "after " + gapText((new Date(e.at) - new Date(e.previous)) / 3600000) : ""}</span>
        <span class="ship-playing">${compact(e.playing)} playing</span>
      </div>`).join("")}</div>
    </section>` : "";

    gamePage.innerHTML = `
      ${back}
      <div class="hero">
        ${shots.length ? `<img class="hero-bg" src="${esc(shots[0])}" alt="">` : ""}
        <img class="hero-icon" src="${esc(g.icon || placeholder)}" alt="" onerror="this.src='${placeholder}'">
        <div class="hero-text">
          <h2>${esc(g.name)}</h2>
          <p>by <b>${esc(g.creator)}</b>${badge(record ? record.verified : g.creatorVerified)}</p>
          <p>${(d.genres || []).map(x => `<span class="genre">${esc(x)}</span>`).join("")}</p>
        </div>
        <a class="pill" href="https://www.roblox.com/games/${g.place}" target="_blank" rel="noopener">open on roblox</a>
      </div>

      <div class="boxes">
        ${box("last shipped", ago(g.updated))}
        ${box("playing", digits(g.playing.toLocaleString()), "v-playing")}
        ${box("visits", digits(g.visits.toLocaleString()), "v-visits")}
        ${box("favourites", digits(g.favorites.toLocaleString()), "v-favorites")}
        ${box("likes", `${ratio(g)} of ${compact(g.up + g.down)}`)}
      </div>

      <div class="panels${creator ? "" : " one"}">
        <div>
          <section class="panel">
            <h3>details</h3>
            <div>
              ${fact("created", date(g.created))}
              ${fact("max players", d.maxPlayers || "unknown")}
              ${fact("private servers", d.vip ? "allowed" : "off")}
              ${fact("copy locked", d.copying ? "no" : "yes")}
              ${fact("avatar type", esc((d.avatarType || "").replace("MorphTo", "") || "unknown"))}
              ${gap ? fact("gap before this update", gapText(gap)) : ""}
              ${fact("on charts", g.chart ? "yes" : "dropped off")}
            </div>
          </section>
          ${ships}
          ${d.description ? `<section class="panel"><h3>description</h3><p class="bio">${esc(d.description)}</p></section>` : ""}
        </div>
        ${creator ? `<div>${creator}</div>` : ""}
      </div>

      ${shots.length ? `<section class="panel wide"><h3>screenshots</h3><div class="shots">${shots.map(s => `<img src="${esc(s)}" alt="" loading="lazy">`).join("")}</div></section>` : ""}
    `;
  }).catch(() => {
    gamePage.innerHTML = `${back}<p class="note">could not load the details</p>`;
  });
}

function route() {
  const hash = location.hash.slice(1);
  const match = hash.match(/^game\/(\d{1,20})$/);
  const g = match && state.games.find(x => x.id === Number(match[1]));
  if (g) {
    openGame(g);
    return;
  }

  const wasOpen = !gamePage.hidden;
  gamePage.hidden = true;
  gamePage.innerHTML = "";
  listPage.hidden = false;

  const view = hash === "feed" ? "feed" : "grid";
  if (view !== state.view) {
    state.view = view;
    state.page = 1;
  }
  views.querySelectorAll("a").forEach(a => a.classList.toggle("is-on", a.dataset.view === view));
  filters.hidden = view !== "grid";
  cards.hidden = view !== "grid";
  feed.hidden = view !== "feed";
  render();
  if (wasOpen) scrollTo(0, listScroll);
}

addEventListener("hashchange", () => {
  if (!state.generated) return;
  route();
  loadLive();
});

sort.addEventListener("change", () => {
  state.sort = sort.value;
  state.page = 1;
  render();
});

search.addEventListener("input", e => {
  state.query = e.target.value;
  state.page = 1;
  render();
});

tabs.addEventListener("click", e => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  state.from = Number(tab.dataset.from);
  state.to = tab.dataset.to ? Number(tab.dataset.to) : Infinity;
  tabs.querySelectorAll(".tab").forEach(t => t.classList.toggle("is-on", t === tab));
  state.page = 1;
  render();
});

listPage.addEventListener("click", e => {
  const btn = e.target.closest(".pager button[data-page]");
  if (!btn) return;
  state.page = Number(btn.dataset.page);
  render();
  loadLive();
  scrollTo(0, 0);
});

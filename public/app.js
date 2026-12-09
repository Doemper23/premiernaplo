// Premiernapló – kliens. Keretrendszer nélkül, hash-alapú útvonalakkal.
import { renderOnboarding, renderDistributors, renderOnboardingEditor } from "./onboarding.js";

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
// a /admin címen ugyanez a kliens admin módban fut, külön belépéssel
const ADMIN = /^\/admin(\/|$)/.test(location.pathname);
const NAV = ADMIN
  ? [
      ["", "releases", "Megjelenések"],
      ["filmek", "films", "Filmek és AI"],
      ["onboarding", "onboarding", "Onboarding"],
      ["belepes", "creds", "Belépési adatok"],
    ]
  : [
      ["", "premierek", "Premierek"],
      ["onboarding", "onboarding", "Onboarding"],
      ["forgalmazok", "forgalmazok", "Forgalmazók"],
    ];
const state = { role: null, archiveWeeks: 8, showOthers: localStorage.getItem("pn_others") !== "0", open: new Set(), pollTimer: null };

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u ?? "") ? esc(u) : "#");

export async function api(path, opts = {}) {
  const res = await fetch(path, { credentials: "same-origin", ...opts });
  if (res.status === 401) {
    showLogin();
    throw new Error("Bejelentkezés szükséges");
  }
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok && res.status !== 202) throw new Error(data?.error || `Hiba (${res.status})`);
  return data;
}

export function toast(msg, ms = 3500) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add("hidden"), ms);
}

// ---------- dátumok ----------
const DAY = 864e5;
const parseDay = (s) => new Date(s + "T00:00:00Z");
const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => ymd(new Date(parseDay(s).getTime() + n * DAY));
const todayBp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest" }).format(new Date());
const nextThursday = (s) => addDays(s, (4 - parseDay(s).getUTCDay() + 7) % 7);
const fmt = (s, o) => new Intl.DateTimeFormat("hu-HU", { timeZone: "UTC", ...o }).format(parseDay(s));
const fmtShort = (s) => fmt(s, { month: "short", day: "numeric" });
const fmtDateTime = (iso) =>
  new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const fmtDate = (iso) => new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", year: "numeric", month: "short", day: "numeric" }).format(new Date(iso));
const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY);

/** A kampányfázis az onboarding szerint: teaser a premierhét hétfőjéig, onnantól konverzió. */
function phase(week, today) {
  const monday = addDays(week, -3);
  const end = addDays(week, 6);
  if (today > end) return { key: "past", label: "Lefutott" };
  if (today >= week) return { key: "running", label: "Fut a moziban" };
  if (today >= monday) return { key: "conversion", label: "Konverziós időszak" };
  return { key: "teaser", label: "Teaser időszak" };
}

// ---------- belépés ----------
function showLogin() {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
  $("#password").focus();
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#loginError").textContent = "";
  try {
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: $("#password").value, scope: ADMIN ? "admin" : undefined }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Hiba");
    $("#password").value = "";
    start(d.role);
  } catch (err) {
    $("#loginError").textContent = err.message;
  }
});

$("#logout").addEventListener("click", async () => {
  await fetch("/api/logout");
  state.role = null;
  showLogin();
});

function start(role) {
  if (ADMIN && role !== "admin") return showLogin();
  state.role = role;
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  $("#roleBadge").textContent = role === "admin" ? "Admin" : "Kolléga";
  $("#roleBadge").classList.toggle("hidden", ADMIN);
  $("#nav").innerHTML = NAV.map(([h, key, label]) => `<a href="#/${h}" data-route="${key}">${label}</a>`).join("");
  route();
}

if (ADMIN) {
  document.title = "Premiernapló – Admin";
  $(".brand > span:last-child", $("#login")).insertAdjacentHTML("beforeend", ` <span class="pill admin-pill">Admin</span>`);
  $("#login p.muted").textContent = "Az admin felülethez külön, admin jelszóval kell belépni.";
  $("#app .brand").setAttribute("href", "#/");
  $("#app .brand > span:last-child").insertAdjacentHTML("beforeend", ` <span class="pill admin-pill">Admin</span>`);
  $(".topbar-right").insertAdjacentHTML("afterbegin", `<a class="btn ghost small" href="/" target="_blank" rel="noopener">Az app ↗</a>`);
}

// ---------- útvonalak ----------
async function route() {
  if (!state.role) return;
  clearInterval(state.pollTimer);
  const h = location.hash.replace(/^#\/?/, "").split("/")[0];
  // régi könyvjelző: #/admin → a külön admin felület
  if (!ADMIN && h === "admin") return location.replace("/admin");
  const key = (NAV.find(([x]) => x === h) ?? NAV[0])[1];
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === key));
  window.onbeforeunload = null;
  try {
    if (ADMIN) {
      if (key === "onboarding") await renderOnboardingEditor(view);
      else await renderAdmin(key);
    } else if (key === "onboarding") await renderOnboarding(view);
    else if (key === "forgalmazok") await renderDistributors(view);
    else await renderPremieres(h === "archiv");
  } catch (e) {
    view.innerHTML = `<div class="empty">Hiba: ${esc(e.message)}</div>`;
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- Premierek ----------
/** Az épp futó mozihét csütörtöke (csütörtöktől szerdáig tart). */
const currentWeek = (today) => nextThursday(addDays(today, -6));

/** A következő 3 premierhét (az AI-futtatások időtávja). */
function weekRange() {
  const first = nextThursday(todayBp());
  return [first, addDays(first, 7), addDays(first, 14)];
}

function filmView(f) {
  const ai = f.ai?.data ?? {};
  const m = f.manual ?? {};
  const r = f.release ?? {};
  return {
    titleHu: m.titleHu || r.titleHu || ai.title_hu || f.titleHu,
    titleEn: m.titleEn || r.titleOrig || ai.title_en || f.titleEn,
    poster: m.posterUrl || f.poster?.url || ai.poster_url,
    posterForeign: !m.posterUrl && !!f.poster && !f.poster.hu,
    genres: m.genresHu ? m.genresHu.split(",").map((s) => s.trim()).filter(Boolean) : ai.genres_hu?.length ? ai.genres_hu : null,
    plot: m.plotHu || ai.plot_hu,
    highlights: m.highlights ? m.highlights.split("\n").map((s) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean) : ai.highlights ?? [],
    talking: ai.talking_points ?? [],
    why: ai.why_important,
    audience: ai.audience,
    imdb: r.imdb || ai.imdb_url,
    featured: f.featuredOverride ?? f.featuredExcel,
  };
}

function materials(f, dist) {
  const q = encodeURIComponent(f.titleHu || f.titleEn);
  const links = [];
  if (dist) {
    for (const mt of dist.materials ?? []) links.push(`<a class="btn small" target="_blank" rel="noopener" href="${safeUrl(mt.url)}">⬇ ${esc(mt.label)}</a>`);
    if (dist.youtube) links.push(`<a class="btn small" target="_blank" rel="noopener" href="${safeUrl(dist.youtube.url)}/search?query=${q}">▶ YouTube keresés</a>`);
    if (dist.website) links.push(`<a class="btn small ghost" target="_blank" rel="noopener" href="${safeUrl(dist.website)}">🌐 Weboldal</a>`);
    if (dist.social) links.push(`<a class="btn small ghost" target="_blank" rel="noopener" href="${safeUrl(dist.social.url)}">👥 ${esc(dist.social.name)}</a>`);
    links.push(`<a class="btn small ghost" href="#/forgalmazok">🔑 Belépési adatok</a>`);
  } else {
    links.push(`<span class="muted small">Ehhez a forgalmazóhoz (${esc(f.distributorRaw || "nincs megadva")}) nincs adatlap.</span>`);
  }
  return links.join("");
}

function aiStatus(f) {
  const s = f.ai?.status;
  if (s === "pending" || s === "running") return `<span class="pill ai">⏳ AI dolgozik</span>`;
  if (s === "error") return `<span class="pill err" title="${esc(f.ai.error)}">AI hiba</span>`;
  if (!f.ai) return `<span class="pill muted">Még nincs AI-adat</span>`;
  return "";
}

const posterImg = (url, alt) =>
  url
    ? `<img loading="lazy" src="${safeUrl(url)}" alt="${esc(alt)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'noposter',innerHTML:'🎞️'}))" />`
    : `<div class="noposter">🎞️</div>`;

function filmRow(f, ph, dm) {
  const v = filmView(f);
  const dist = dm[f.distributor];
  const ai = f.ai?.data ?? {};
  const open = state.open.has(f.id);
  const officialWeek = f.release && f.release.week !== f.week ? f.release.week : null;
  const links = [
    ai.trailer_url && `<a target="_blank" rel="noopener" href="${safeUrl(ai.trailer_url)}">Előzetes</a>`,
    v.imdb && `<a target="_blank" rel="noopener" href="${safeUrl(v.imdb)}">IMDb</a>`,
    ai.tmdb_url && `<a target="_blank" rel="noopener" href="${safeUrl(ai.tmdb_url)}">TMDB</a>`,
  ].filter(Boolean);
  const flags = [f.titleNote, f.release?.note].filter(Boolean);
  return `<article class="row film ${v.featured ? "featured" : ""} ${open ? "open" : ""}" data-id="${esc(f.id)}">
    <div class="row-head" role="button" tabindex="0" aria-expanded="${open}">
      <div class="thumb">${posterImg(v.poster, v.titleHu)}</div>
      <div class="row-main">
        <div class="title-row">
          ${v.featured ? `<span class="pill star" title="Kiemelt premier: emelt szintű kommunikációs protokoll">★ Kiemelt</span>` : ""}
          ${aiStatus(f)}
          ${flags.length ? `<span class="pill warnpill" title="${esc(flags.join(" · "))}">⚠ ${esc(flags.join(" · "))}</span>` : ""}
          ${officialWeek ? `<span class="pill warnpill">Hivatalos premier: ${esc(fmtShort(officialWeek))}</span>` : ""}
        </div>
        <h3>${esc(v.titleHu)}${v.titleEn && v.titleEn !== v.titleHu ? ` <span class="en">${esc(v.titleEn)}</span>` : ""}</h3>
        <div class="meta">
          <span class="dist">${esc(f.distributorName || "Forgalmazó nincs megadva")}</span>
          ${(v.genres ?? (f.genresRaw ? [f.genresRaw] : [])).map((g) => `<span class="chip">${esc(g)}</span>`).join("")}
        </div>
        ${v.plot ? `<p class="plot-line">${esc(v.plot)}</p>` : ""}
      </div>
      <div class="chev" aria-hidden="true">▾</div>
    </div>
    <div class="row-body">
      <div class="body-grid">
        <div class="big-poster">${posterImg(v.poster, v.titleHu)}${
          v.posterForeign ? `<p class="muted small postnote">Nem magyar plakát: csak tájékoztató, a kampányhoz a forgalmazó anyagát használd.</p>` : ""
        }</div>
        <div class="details">
          ${f.note ? `<div class="teamnote"><b>Csapat megjegyzése:</b> ${esc(f.note)}</div>` : ""}
          ${v.plot ? `<p class="plot">${esc(v.plot)}</p>` : `<p class="muted">Még nincs tartalom. Az admin oldalon az AI kitöltheti.</p>`}
          ${v.why ? `<p class="why"><b>Miért fontos:</b> ${esc(v.why)}</p>` : ""}
          ${v.highlights.length ? `<div class="hl"><h4>Mit lehet kiemelni</h4><ul>${v.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>` : ""}
          ${v.talking.length ? `<div class="hl tp"><h4>Posztötletek, kommunikációs szögek</h4><ul>${v.talking.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>` : ""}
          ${v.audience ? `<p class="small"><b>Célcsoport:</b> ${esc(v.audience)}</p>` : ""}
          ${links.length ? `<p class="links">${links.join(" · ")}</p>` : ""}
          ${
            ai.sources?.length
              ? `<details class="sources"><summary>Források (${ai.sources.length})</summary>${ai.sources
                  .map((s) => `<a target="_blank" rel="noopener" href="${safeUrl(s)}">${esc(s.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80))}</a>`)
                  .join("")}</details>`
              : ""
          }
        </div>
        <aside class="side">
          <h4>Forgalmazói anyagok</h4>
          <div class="mat">${materials(f, dist)}</div>
        </aside>
      </div>
    </div>
  </article>`;
}

function otherRow(r) {
  const open = state.open.has(r.rid);
  return `<article class="row notplayed ${open ? "open" : ""}" data-id="${esc(r.rid)}">
    <div class="row-head" role="button" tabindex="0" aria-expanded="${open}">
      <div class="thumb"><div class="noposter">🎞️</div></div>
      <div class="row-main">
        <div class="title-row">
          <span class="pill np">AZ ETELE CINEMA NEM VESZI MŰSORRA</span>
          ${r.note ? `<span class="pill">${esc(r.note)}</span>` : ""}
        </div>
        <h3>${esc(r.titleHu || r.titleOrig)}${r.titleHu && r.titleHu !== r.titleOrig ? ` <span class="en">${esc(r.titleOrig)}</span>` : ""}</h3>
        <div class="meta">
          <span class="dist">${esc(r.distributorName || "")}</span>
          ${r.genres ? `<span class="chip">${esc(r.genres)}</span>` : ""}
        </div>
      </div>
      <div class="chev" aria-hidden="true">▾</div>
    </div>
    <div class="row-body"><div class="details pad">
      <p class="muted">A hivatalos forgalmazói megjelenési listában szerepel, de nincs a mi műsorlistánkon.</p>
      ${r.imdb ? `<p class="links"><a target="_blank" rel="noopener" href="${safeUrl(r.imdb)}">IMDb</a></p>` : ""}
    </div></div>
  </article>`;
}

let distCache = null;
async function distMap() {
  if (!distCache) distCache = (await api("/api/distributors")).distributors;
  return Object.fromEntries(distCache.map((d) => [d.key, d]));
}

/** AI-folyamat figyelése villódzás nélkül: csak egy állapotsáv frissül, az oldal akkor rajzolódik újra, ha minden kész. */
function watchAi(from, to, rerender, initial) {
  clearInterval(state.pollTimer);
  const bar = $("#aiProgress");
  const show = (s) => {
    const busy = s.pending + s.running;
    if (!bar) return busy;
    bar.classList.toggle("hidden", busy === 0);
    bar.innerHTML = `<span class="spinner"></span> Az AI dolgozik: <b>${s.done}</b> / ${s.total} film kész${s.error ? `, ${s.error} hiba` : ""}. Az oldal magától frissül, amint minden adat megvan.`;
    return busy;
  };
  if (!show(initial)) return;
  state.pollTimer = setInterval(async () => {
    try {
      const s = await api(`/api/films?from=${from}&to=${to}&status=1`);
      if (show(s) === 0) {
        clearInterval(state.pollTimer);
        rerender();
      }
    } catch {
      /* következő körben újra */
    }
  }, 10000);
}

function statusOf(films) {
  const c = (st) => films.filter((f) => f.ai?.status === st).length;
  return { total: films.length, pending: c("pending"), running: c("running"), done: c("done"), error: c("error") };
}

function bindRows(root) {
  root.querySelectorAll(".row-head").forEach((h) => {
    const toggle = () => {
      const row = h.closest(".row");
      const id = row.dataset.id;
      const open = !row.classList.contains("open");
      row.classList.toggle("open", open);
      h.setAttribute("aria-expanded", open);
      open ? state.open.add(id) : state.open.delete(id);
    };
    h.onclick = (e) => !e.target.closest("a") && toggle();
    h.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle());
  });
}

async function renderPremieres(archive = false) {
  const today = todayBp();
  const start = currentWeek(today);
  // aktuális nézet: a futó héttől minden elérhető hét; archív: a korábbi hetek visszafelé
  const from = archive ? addDays(start, -7 * state.archiveWeeks) : start;
  const to = archive ? addDays(start, -1) : "9999-12-31";
  if (!view.querySelector(".week")) view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const [data, dm] = await Promise.all([api(`/api/films?from=${from}&to=${to}`), distMap()]);
  const scrollY = window.scrollY;

  const present = [...data.films.map((f) => f.week), ...data.others.map((r) => r.week)];
  const weeks = [];
  if (archive) {
    for (let w = addDays(start, -7); w >= from; w = addDays(w, -7)) if (present.includes(w)) weeks.push(w);
  } else {
    const last = present.reduce((m, w) => (w > m ? w : m), start);
    for (let w = start; w <= last; w = addDays(w, 7)) weeks.push(w);
  }

  const header = `${
    archive
      ? `<section class="archive-banner">
          <div><b>Korábbi hetek</b> <span class="muted small">· lefutott premierek, a legutóbbitól visszafelé</span></div>
          <a class="btn small primary" href="#/">← Vissza az aktuális hetekhez</a>
        </section>`
      : ""
  }
    <section class="toolbar">
      <div class="weekjump" aria-label="Ugrás hétre">
        ${weeks
          .map(
            (w, i) =>
              (i > 0 && w.slice(0, 4) !== weeks[i - 1].slice(0, 4) ? `<span class="chip-year">${w.slice(0, 4)}</span>` : "") +
              `<button class="chip" data-w="${w}">${esc(fmtShort(w))}</button>`,
          )
          .join("")}
      </div>
      <div class="nav-tools">
        <label class="switch"><input type="checkbox" id="showOthers" ${state.showOthers ? "checked" : ""}/> Nem műsorra vett filmek is</label>
        <button class="btn small ghost" id="expandAll">Mind kinyit</button>
        <button class="btn small ghost" id="collapseAll">Mind bezár</button>
      </div>
    </section>
    <div id="aiProgress" class="progress hidden"></div>
    ${
      data.releases
        ? `<p class="muted small srcline">Hivatalos megjelenési lista: <a target="_blank" rel="noopener" href="${safeUrl(data.releases.source)}">${esc(
            data.releases.sourceTitle,
          )}</a> · szinkronizálva: ${esc(fmtDateTime(data.releases.syncedAt))}</p>`
        : `<p class="muted small srcline">A hivatalos megjelenési lista még nincs szinkronizálva (Admin → Megjelenések szinkronizálása).</p>`
    }`;

  const sections = weeks
    .map((w) => {
      const films = data.films
        .filter((f) => f.week === w)
        .sort((a, b) => (filmView(b).featured ? 1 : 0) - (filmView(a).featured ? 1 : 0) || filmView(a).titleHu.localeCompare(filmView(b).titleHu, "hu"));
      const others = state.showOthers ? data.others.filter((r) => r.week === w) : [];
      const ph = phase(w, today);
      const d = daysBetween(today, w);
      const countdown = d > 1 ? `${d} nap múlva` : d === 1 ? "holnap" : d === 0 ? "ma" : "";
      const monday = addDays(w, -3);
      const nOthers = data.others.filter((r) => r.week === w).length;
      return `<section class="week" id="w-${w}">
        <div class="week-head">
          <div>
            <h2>${esc(fmt(w, w.slice(0, 4) === today.slice(0, 4) ? { month: "long", day: "numeric" } : { year: "numeric", month: "long", day: "numeric" }))} <span class="muted">csütörtök</span></h2>
            <div class="muted small">Mozihét: ${esc(fmtShort(w))} – ${esc(fmtShort(addDays(w, 6)))} · Műsor kikerül: ${esc(fmtShort(monday))} (hétfő este) · ${films.length} műsoron${
              nOthers ? `, ${nOthers} nem` : ""
            }</div>
          </div>
          <div class="week-badges">
            ${countdown ? `<span class="pill">${esc(countdown)}</span>` : ""}
          </div>
        </div>
        ${films.map((f) => filmRow(f, ph, dm)).join("")}
        ${others.map(otherRow).join("")}
        ${!films.length && !others.length ? `<div class="empty">Erre a hétre nincs premier a listában.</div>` : ""}
      </section>`;
    })
    .join("");

  const footer = archive
    ? `<div class="archive-foot">
        <button class="btn small ghost" id="moreArchive">Még 8 korábbi hét</button>
        <a class="btn small" href="#/">← Vissza az aktuális hetekhez</a>
      </div>`
    : `<div class="archive-link"><a href="#/archiv">Korábbi hetek megtekintése</a></div>`;
  const credit = `<p class="muted small tmdb-credit">A plakátok és filmadatok egy része a <a href="https://www.themoviedb.org/" target="_blank" rel="noopener">TMDB</a> adatbázisából származik. A TMDB nem támogatja és nem hagyta jóvá ezt az alkalmazást.</p>`;
  view.innerHTML =
    header + (sections || `<div class="empty">${archive ? "Ebben az időszakban nincs lefutott premier." : "Nincs elérhető premier."}</div>`) + footer + credit;
  window.scrollTo(0, scrollY);
  bindRows(view);
  view.querySelectorAll(".weekjump .chip").forEach(
    (c) => (c.onclick = () => document.getElementById(`w-${c.dataset.w}`)?.scrollIntoView({ behavior: "smooth", block: "start" })),
  );
  const more = $("#moreArchive");
  if (more) more.onclick = () => ((state.archiveWeeks += 8), renderPremieres(true));
  $("#showOthers").onchange = (e) => {
    state.showOthers = e.target.checked;
    localStorage.setItem("pn_others", state.showOthers ? "1" : "0");
    renderPremieres(archive);
  };
  $("#expandAll").onclick = () =>
    view.querySelectorAll(".row").forEach((r) => (r.classList.add("open"), state.open.add(r.dataset.id)));
  $("#collapseAll").onclick = () =>
    view.querySelectorAll(".row").forEach((r) => (r.classList.remove("open"), state.open.delete(r.dataset.id)));
  if (!archive) watchAi(from, to, () => location.hash.match(/^#?\/?$/) && renderPremieres(), statusOf(data.films));
}

// ---------- Admin ----------
function relRow(r) {
  const origin = r.origin === "excel" ? "saját Excel" : r.origin === "manual" ? "itt felvéve" : "";
  return `<tr data-rid="${esc(r.rid)}" class="${r.played ? "played" : "notplayed-row"}" data-q="${esc(
    [r.titleHu, r.titleOrig, r.distributorName].join(" ").toLowerCase(),
  )}">
    <td class="nowrap">${esc(fmtShort(r.week))}</td>
    <td><b>${esc(r.titleHu ?? r.titleOrig)}</b>${r.titleHu && r.titleHu !== r.titleOrig ? `<br><span class="muted small">${esc(r.titleOrig)}</span>` : ""}${
      r.note ? ` <span class="pill">${esc(r.note)}</span>` : ""
    }</td>
    <td>${esc(r.distributorName ?? "")}</td>
    <td class="chk"><input type="checkbox" class="rplay" ${r.played ? "checked" : ""} aria-label="Játsszuk"/></td>
    <td class="chk"><input type="checkbox" class="rfeat" ${r.featured ? "checked" : ""} ${r.played ? "" : "disabled"} aria-label="Kiemelt"/></td>
    <td class="muted small nowrap">${esc(origin)}</td>
  </tr>`;
}

function releasesTable(rel) {
  const played = rel.rows.filter((r) => r.played).length;
  const ownOnly = rel.ownOnly.filter((f) => !f.excluded);
  return `
    <div class="reltools">
      <input type="search" id="relSearch" placeholder="Keresés címre, forgalmazóra…"/>
      <label class="switch"><input type="checkbox" id="relOnlyPlayed"/> Csak a műsorra vettek</label>
      <span class="muted small" id="relCount">${rel.rows.length} megjelenés, ebből ${played} műsoron</span>
    </div>
    <div class="tablewrap relwrap"><table class="admin rel">
      <thead><tr><th>Hét</th><th>Film</th><th>Forgalmazó</th><th>Játsszuk</th><th>Kiemelt</th><th></th></tr></thead>
      <tbody>${rel.rows.map(relRow).join("") || `<tr><td colspan="6" class="empty">Ebben az időszakban nincs megjelenés.</td></tr>`}</tbody>
    </table></div>
    ${
      ownOnly.length
        ? `<details class="ownonly"><summary>${ownOnly.length} film a saját listánkon, ami a hivatalos listában nem szerepel (vagy más címmel)</summary><ul>${ownOnly
            .map((f) => `<li>${esc(fmtShort(f.week))} – ${esc(f.titleHu)}${f.titleEn && f.titleEn !== f.titleHu ? ` <span class="muted">(${esc(f.titleEn)})</span>` : ""}</li>`)
            .join("")}</ul><p class="muted small">Ezek műsoron maradnak; ha valamelyiket nem játsszátok, a lenti „Filmek és kiemelések” táblában szerkeszd vagy töröld az Excelből.</p></details>`
        : ""
    }`;
}

function bindReleases(root) {
  const table = root.querySelector("table.rel");
  if (!table) return;
  const filter = () => {
    const q = $("#relSearch").value.trim().toLowerCase();
    const only = $("#relOnlyPlayed").checked;
    table.querySelectorAll("tbody tr[data-rid]").forEach((tr) => {
      tr.hidden = (q && !tr.dataset.q.includes(q)) || (only && !tr.querySelector(".rplay").checked);
    });
  };
  $("#relSearch").oninput = filter;
  $("#relOnlyPlayed").onchange = filter;
  const patch = async (tr, body, input) => {
    tr.classList.add("busy");
    try {
      const r = await api(`/api/releases/${tr.dataset.rid}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      tr.outerHTML = relRow(r.row);
      bindReleases(root);
      filter();
      toast(r.added ? "Felvéve a műsorra. Az adatait az „AI: hiányzók kitöltése” gomb gyűjti össze." : "Mentve");
    } catch (e) {
      input.checked = !input.checked;
      tr.classList.remove("busy");
      toast(e.message);
    }
  };
  table.querySelectorAll("tr[data-rid]").forEach((tr) => {
    const play = tr.querySelector(".rplay");
    const feat = tr.querySelector(".rfeat");
    play.onchange = () => {
      if (!play.checked && tr.querySelector("td:last-child").textContent.includes("itt felvéve") && !confirm("A kézzel felvett film (és AI-adatai) lekerül a listáról. Folytatod?"))
        return (play.checked = true);
      patch(tr, { played: play.checked }, play);
    };
    feat.onchange = () => patch(tr, { featured: feat.checked }, feat);
  });
}

async function renderAdmin(section = "releases") {
  const today = todayBp();
  const from = addDays(nextThursday(today), -7);
  const to = addDays(nextThursday(today), 7 * (state.adminWeeks ?? 8));
  view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const [data, dists, rel] = await Promise.all([
    api(`/api/films?from=${from}&to=${to}&all=1`),
    api("/api/distributors"),
    api(`/api/releases?from=${from}&to=${to}`).catch(() => null),
  ]);

  const rows = data.films
    .filter((f) => !f.excluded)
    .map((f) => {
      const v = filmView(f);
      const ov = f.featuredOverride;
      const st = f.ai?.status ?? "—";
      return `<tr data-id="${esc(f.id)}">
        <td class="nowrap">${esc(fmtShort(f.week))}</td>
        <td><b>${esc(v.titleHu)}</b>${f.excluded ? ` <span class="pill np">nem játsszuk</span>` : ""}${v.titleEn !== v.titleHu ? `<br><span class="muted small">${esc(v.titleEn)}</span>` : ""}</td>
        <td>${esc(f.distributorName ?? "")}</td>
        <td>
          <select class="feat">
            <option value="excel" ${ov === null ? "selected" : ""}>Alapértelmezett (${f.featuredExcel ? "★" : "–"})</option>
            <option value="true" ${ov === true ? "selected" : ""}>★ Kiemelt</option>
            <option value="false" ${ov === false ? "selected" : ""}>Nem kiemelt</option>
          </select>
        </td>
        <td class="nowrap"><span class="pill ${st === "error" ? "err" : st === "done" ? "ok" : "muted"}" title="${esc(f.ai?.error ?? (f.ai?.updatedAt ? fmtDateTime(f.ai.updatedAt) : ""))}">${esc(
          { done: "kész", pending: "sorban", running: "fut", error: "hiba" }[st] ?? "nincs",
        )}</span></td>
        <td class="nowrap"><button class="btn small regen">AI újra</button> <button class="btn small ghost edit">Szerkeszt</button></td>
      </tr>
      <tr class="editrow hidden" data-for="${esc(f.id)}"><td colspan="6">
        <div class="editgrid">
          <label>Magyar cím <input name="titleHu" value="${esc(f.manual?.titleHu ?? "")}" placeholder="${esc(v.titleHu)}"/></label>
          <label>Eredeti cím <input name="titleEn" value="${esc(f.manual?.titleEn ?? "")}" placeholder="${esc(v.titleEn)}"/></label>
          <label>Plakát URL <input name="posterUrl" value="${esc(f.manual?.posterUrl ?? "")}" placeholder="${esc(f.ai?.data?.poster_url ?? "https://…")}"/></label>
          <label>Zsánerek (vesszővel) <input name="genresHu" value="${esc(f.manual?.genresHu ?? "")}" placeholder="${esc((f.ai?.data?.genres_hu ?? []).join(", "))}"/></label>
          <label class="wide">Plot <textarea name="plotHu" rows="3" placeholder="${esc(f.ai?.data?.plot_hu ?? "")}">${esc(f.manual?.plotHu ?? "")}</textarea></label>
          <label class="wide">Kiemelések (soronként egy) <textarea name="highlights" rows="5" placeholder="${esc((f.ai?.data?.highlights ?? []).join("\n"))}">${esc(f.manual?.highlights ?? "")}</textarea></label>
        </div>
        <p class="muted small">Az üresen hagyott mező az AI által javasolt értéket használja (szürkével látszik). A kézi érték az AI újrafuttatása után is megmarad.</p>
        <button class="btn primary small save">Mentés</button>
      </td></tr>`;
    })
    .join("");

  const credBlocks = dists.distributors
    .map(
      (d) => `<label class="crededit"><b>${esc(d.name)}</b>
      <textarea data-key="${esc(d.key)}" rows="${Math.max(3, d.credentials.length + 1)}" placeholder="pl. FTP: ftp.example.hu — User: … / Jelszó: …">${esc(d.credentials.join("\n"))}</textarea></label>`,
    )
    .join("");

  const weeksSel = `<div class="admintools"><label class="muted small">Időtáv <select id="adminWeeks">${[8, 16, 26, 52]
    .map((n) => `<option value="${n}" ${n === (state.adminWeeks ?? 8) ? "selected" : ""}>${n} hét előre</option>`)
    .join("")}</select></label></div>`;
  view.innerHTML =
    section === "creds"
      ? `
  <section class="panel">
    <h2>Forgalmazói belépési adatok</h2>
    <p class="muted">Csak bejelentkezett kollégák látják a Forgalmazók fülön, minden adat mellett másolás gombbal. Soronként egy belépés, ebben a formában:<br><code>Megnevezés: cím vagy szerver — User: felhasználónév / Jelszó: jelszó</code><br>A „—” és a „/” elválasztók mentén bontja mezőkre. Az adatok a kódban és a GitHubon nem szerepelnek.</p>
    <div class="credgrid">${credBlocks}</div>
    <button class="btn primary" id="saveCreds">Belépési adatok mentése</button>
  </section>`
      : section === "films"
        ? weeksSel +
          `
  <section class="panel">
    <div class="panel-head">
      <h2>Filmek és kiemelések <span class="muted small">(${esc(fmtShort(from))} – ${esc(fmtShort(to))}, összesen ${data.total} film az adatbázisban)</span></h2>
      <div class="btns">
        <button class="btn small" id="aiMissing">AI: hiányzók kitöltése (következő 3 hét)</button>
        <button class="btn small ghost" id="aiAll">AI: mind újragenerálása (következő 3 hét)</button>
        <button class="btn small ghost" id="aiPosters" title="AI nélkül, ingyenes: a műsorra vett filmek hiányzó plakátjait keresi meg">Hiányzó plakátok pótlása</button>
        <button class="btn small ghost" id="postersForce" title="Minden plakátot újrakeres (pl. ha megjelent a magyar plakát)">Plakátok újrakeresése</button>
      </div>
    </div>
    ${
      data.tmdbKey
        ? `<p class="small ok-line">✓ Plakátforrás: TMDB API (magyar plakát előnyben). Szinkronizáláskor és új film bepipálásakor magától lefut.</p>`
        : `<p class="small error">Nincs beállítva TMDB API-kulcs (TMDB_API_KEY), ezért a plakátkeresés nagy valószínűséggel nem talál semmit. Az ingyenes kulcsot a themoviedb.org-on lehet kérni, és a Netlify környezeti változói közé kell felvenni.</p>`
    }
    <p class="muted small">Az AI a webet is átnézi, filmenként 1–3 perc, és Netlify-kreditbe kerül, ezért csak gombnyomásra, a műsorra vett filmekre fut. Amíg dolgozik, csak az állapotsáv frissül; az oldal akkor töltődik újra, amikor minden film elkészült.</p>
    <div id="aiProgress" class="progress hidden"></div>
    <div class="tablewrap"><table class="admin">
      <thead><tr><th>Hét</th><th>Film</th><th>Forgalmazó</th><th>Kiemelés</th><th>AI</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6" class="empty">Nincs film. Importálj egy Excelt.</td></tr>`}</tbody>
    </table></div>
  </section>

`
        : weeksSel +
          `
  <section class="panel">
    <div class="panel-head">
      <h2>Hivatalos megjelenések <span class="muted small">(${esc(fmtShort(from))} – ${esc(fmtShort(to))})</span></h2>
      <button class="btn primary small" id="syncReleases">⟳ Megjelenések szinkronizálása</button>
    </div>
    <p class="muted">Forrás: <a target="_blank" rel="noopener" href="https://filmforgalmazok.hu/category/megjelenesek/">filmforgalmazok.hu – megjelenések</a>.
    A <b>Játsszuk</b> pipa dönti el, hogy a film az ETELE Cinema műsoros filmjeként jelenik-e meg a Premierek oldalon (a többi szürkén, „nem veszi műsorra” jelöléssel).
    Új film bepipálása után az adatait az „AI: hiányzók kitöltése” gomb gyűjti össze (az AI költséges, ezért csak gombnyomásra fut). A <b>Kiemelt</b> pipa csak műsorra vett filmnél állítható. Az időtávot fent, a „hét előre” választóval módosíthatod.</p>
    <div id="syncResult" class="small">${
      data.releases
        ? `Utolsó szinkron: <b>${esc(fmtDateTime(data.releases.syncedAt))}</b> · ${esc(data.releases.sourceTitle)} · ${data.releases.count} film`
        : `<span class="error">Még nem volt szinkronizálva.</span>`
    }</div>
    ${rel ? releasesTable(rel) : ""}
  </section>

`;
  const again = () => renderAdmin(section);
  const on = (sel, ev, fn) => {
    const el = $(sel);
    if (el) el[ev] = fn;
  };
  const enrich = async (body, msg) => {
    await api("/api/enrich", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    toast(msg);
    setTimeout(again, 2500); // egyszeri frissítés, hogy az állapotsáv megjelenjen
  };
  on("#adminWeeks", "onchange", (e) => ((state.adminWeeks = +e.target.value), again()));
  const w = weekRange();
  on("#aiMissing", "onclick", () => enrich({ from: w[0], to: w[2], mode: "missing" }, "AI elindítva a hiányzó filmekre"));
  on("#aiAll", "onclick", () =>
    confirm("Újragenerálja a következő 3 hét összes műsorra vett filmjének AI-adatait? (A kézi javítások megmaradnak.)") &&
    enrich({ from: w[0], to: w[2], mode: "all" }, "AI újragenerálás elindítva"),
  );
  on("#aiPosters", "onclick", () => enrich({ from, to, mode: "posters" }, "Plakátkeresés elindítva; 1-2 perc múlva frissítsd az oldalt"));
  on("#postersForce", "onclick", () => enrich({ from, to, mode: "posters", force: true }, "Plakátok újrakeresése elindítva; 1-2 perc múlva frissítsd az oldalt"));

  view.querySelectorAll("tr[data-id]").forEach((tr) => {
    const id = tr.dataset.id;
    $(".feat", tr).onchange = async (e) => {
      const v = e.target.value;
      await api(`/api/films/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ featuredOverride: v === "excel" ? null : v === "true" }),
      });
      toast("Kiemelés mentve");
    };
    $(".regen", tr).onclick = () => enrich({ ids: [id] }, "AI újragenerálás elindítva");
    $(".edit", tr).onclick = () => view.querySelector(`tr[data-for="${id}"]`).classList.toggle("hidden");
  });
  view.querySelectorAll("tr.editrow").forEach((tr) => {
    $(".save", tr).onclick = async () => {
      const manual = {};
      tr.querySelectorAll("input[name], textarea[name]").forEach((el) => (manual[el.name] = el.value));
      await api(`/api/films/${tr.dataset.for}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ manual }) });
      toast("Mentve");
      again();
    };
  });
  on("#saveCreds", "onclick", async () => {
    const body = {};
    view.querySelectorAll(".crededit textarea").forEach((t) => (body[t.dataset.key] = { lines: t.value.split("\n") }));
    await api("/api/distributors", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    distCache = null;
    toast("Belépési adatok mentve");
  });
  on("#syncReleases", "onclick", async (e) => {
    const b = e.target;
    b.disabled = true;
    b.textContent = "Szinkronizálás…";
    try {
      const r = await api("/api/sync-releases", { method: "POST" });
      $("#syncResult").innerHTML = `<div class="ok-box">✔ ${esc(r.sourceTitle)}: ${r.count} film a hivatalos listában, ebből ${r.matched} van a mi műsorlistánkon.${r.postersStarted ? " A hiányzó plakátok keresése elindult." : ""}</div>`;
      toast("Megjelenések szinkronizálva");
      setTimeout(again, 1200);
    } catch (err) {
      $("#syncResult").innerHTML = `<div class="error">${esc(err.message)}</div>`;
    }
    b.disabled = false;
    b.textContent = "⟳ Megjelenések szinkronizálása";
  });
  bindReleases(view);
  if (section === "films")
    watchAi(from, to, () => location.hash.startsWith("#/filmek") && !view.querySelector("tr.editrow:not(.hidden)") && again(), statusOf(data.films.filter((f) => !f.excluded)));
}

// ---------- indulás ----------
(async () => {
  try {
    const { role } = await (await fetch("/api/me")).json();
    if (role) start(role);
    else showLogin();
  } catch {
    showLogin();
  }
})();

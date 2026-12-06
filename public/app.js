// Premiernapló – kliens. Keretrendszer nélkül, hash-alapú útvonalakkal.
import { renderOnboarding, renderDistributors } from "./onboarding.js";

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const state = { role: null, weekOffset: 0, compact: localStorage.getItem("pn_compact") === "1", pollTimer: null };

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
      body: JSON.stringify({ password: $("#password").value }),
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
  state.role = role;
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  $("#roleBadge").textContent = role === "admin" ? "Admin" : "Kolléga";
  document.querySelectorAll(".admin-only").forEach((el) => el.classList.toggle("hidden", role !== "admin"));
  route();
}

// ---------- útvonalak ----------
async function route() {
  if (!state.role) return;
  clearInterval(state.pollTimer);
  const h = location.hash.replace(/^#\/?/, "");
  const name = h.split("/")[0] || "premierek";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === name));
  try {
    if (name === "onboarding") renderOnboarding(view);
    else if (name === "forgalmazok") await renderDistributors(view);
    else if (name === "admin" && state.role === "admin") await renderAdmin();
    else await renderPremieres();
  } catch (e) {
    view.innerHTML = `<div class="empty">Hiba: ${esc(e.message)}</div>`;
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- Premierek ----------
function weekRange() {
  const first = addDays(nextThursday(todayBp()), state.weekOffset * 7);
  return [first, addDays(first, 7), addDays(first, 14)];
}

function filmView(f) {
  const ai = f.ai?.data ?? {};
  const m = f.manual ?? {};
  return {
    titleHu: m.titleHu || ai.title_hu || f.titleHu,
    titleEn: m.titleEn || ai.title_en || f.titleEn,
    poster: m.posterUrl || ai.poster_url,
    genres: m.genresHu ? m.genresHu.split(",").map((s) => s.trim()).filter(Boolean) : ai.genres_hu?.length ? ai.genres_hu : null,
    plot: m.plotHu || ai.plot_hu,
    highlights: m.highlights ? m.highlights.split("\n").map((s) => s.replace(/^[-•*]\s*/, "").trim()).filter(Boolean) : ai.highlights ?? [],
    talking: ai.talking_points ?? [],
    why: ai.why_important,
    audience: ai.audience,
    featured: f.featuredOverride ?? f.featuredExcel,
  };
}

function ratingBadge(rating, ph) {
  if (!rating) return "";
  const dashed = ph.key === "teaser";
  const title = dashed
    ? "Teaser időszak: előzetes, szaggatott karikás korhatár-jelölés kötelező (amíg az NMHH nem dönt)"
    : "Konverziós időszak: végleges, teli karikás korhatár-jelölés kötelező";
  return `<span class="rating ${dashed ? "dashed" : "solid"}" title="${esc(title)}">${esc(rating)}</span>`;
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

function updateBlock(f) {
  const u = f.update;
  if (!u)
    return `<div class="upd none" title="A forgalmazói YouTube csatornákon nem találtunk ilyen című videót. A címek gyakran eltérnek – nézd meg a forgalmazói felületen.">Nincs automatikus találat</div>`;
  const days = Math.floor((Date.now() - new Date(u.date)) / DAY);
  const age = days <= 0 ? "ma" : days === 1 ? "tegnap" : `${days} napja`;
  return `<div class="upd ${days <= 3 ? "fresh" : ""}"><b>${esc(fmtDate(u.date))}</b> <span class="muted">(${age})</span><br>
    <a target="_blank" rel="noopener" href="${safeUrl(u.url)}">${esc(u.title)}</a><br><span class="muted small">${esc(u.source)}</span></div>`;
}

function aiStatus(f) {
  const s = f.ai?.status;
  if (s === "pending" || s === "running") return `<span class="pill ai">⏳ AI dolgozik…</span>`;
  if (s === "error") return `<span class="pill err" title="${esc(f.ai.error)}">AI hiba</span>`;
  if (!f.ai) return `<span class="pill muted">Még nincs AI-adat</span>`;
  return "";
}

function filmCard(f, ph, distMap) {
  const v = filmView(f);
  const dist = distMap[f.distributor];
  const ai = f.ai?.data ?? {};
  const links = [
    ai.trailer_url && `<a target="_blank" rel="noopener" href="${safeUrl(ai.trailer_url)}">Előzetes</a>`,
    ai.tmdb_url && `<a target="_blank" rel="noopener" href="${safeUrl(ai.tmdb_url)}">TMDB</a>`,
    ai.imdb_url && `<a target="_blank" rel="noopener" href="${safeUrl(ai.imdb_url)}">IMDb</a>`,
  ].filter(Boolean);
  return `<article class="film ${v.featured ? "featured" : ""} ${state.compact ? "compact" : ""}">
    <div class="poster">${
      v.poster ? `<img loading="lazy" src="${safeUrl(v.poster)}" alt="${esc(v.titleHu)} plakát" />` : `<div class="noposter">🎞️<br><span>Nincs plakát</span></div>`
    }</div>
    <div class="body">
      <div class="title-row">
        ${v.featured ? `<span class="pill star" title="Kiemelt premier: emelt szintű kommunikációs protokoll">★ Kiemelt</span>` : ""}
        ${ratingBadge(f.rating, ph)}
        ${aiStatus(f)}
      </div>
      <h3>${esc(v.titleHu)}</h3>
      ${v.titleEn && v.titleEn !== v.titleHu ? `<div class="en">${esc(v.titleEn)}</div>` : ""}
      <div class="meta">
        <span class="dist">${esc(f.distributorName || "Forgalmazó nincs megadva")}</span>
        ${(v.genres ?? (f.genresRaw ? [f.genresRaw] : [])).map((g) => `<span class="chip">${esc(g)}</span>`).join("")}
      </div>
      ${f.titleNote ? `<div class="flag">⚠ ${esc(f.titleNote)}</div>` : ""}
      ${f.note ? `<div class="teamnote"><b>Csapat megjegyzése:</b> ${esc(f.note)}</div>` : ""}
      <div class="details">
        ${v.plot ? `<p class="plot">${esc(v.plot)}</p>` : ""}
        ${v.why ? `<p class="why"><b>Miért fontos:</b> ${esc(v.why)}</p>` : ""}
        ${v.highlights.length ? `<div class="hl"><h4>Mit lehet kiemelni</h4><ul>${v.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>` : ""}
        ${v.talking.length ? `<div class="hl tp"><h4>Posztötletek, kommunikációs szögek</h4><ul>${v.talking.map((h) => `<li>${esc(h)}</li>`).join("")}</ul></div>` : ""}
        ${v.audience ? `<p class="muted small"><b>Célcsoport:</b> ${esc(v.audience)}</p>` : ""}
        ${links.length ? `<p class="links">${links.join(" · ")}</p>` : ""}
        ${
          ai.sources?.length
            ? `<details class="sources"><summary>Források (${ai.sources.length})</summary>${ai.sources
                .map((s) => `<a target="_blank" rel="noopener" href="${safeUrl(s)}">${esc(s.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>`)
                .join("")}</details>`
            : ""
        }
      </div>
    </div>
    <aside class="side">
      <h4>Forgalmazói anyagok</h4>
      <div class="mat">${materials(f, dist)}</div>
      <h4>Utolsó forgalmazói frissítés</h4>
      ${updateBlock(f)}
    </aside>
  </article>`;
}

let distCache = null;
async function distMap() {
  if (!distCache) distCache = (await api("/api/distributors")).distributors;
  return Object.fromEntries(distCache.map((d) => [d.key, d]));
}

async function renderPremieres() {
  const weeks = weekRange();
  const today = todayBp();
  view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const [data, dm] = await Promise.all([api(`/api/films?from=${weeks[0]}&to=${weeks[2]}`), distMap()]);
  const byWeek = Object.fromEntries(weeks.map((w) => [w, []]));
  for (const f of data.films) (byWeek[f.week] ??= []).push(f);

  const header = `<section class="toolbar">
      <div class="nav-weeks">
        <button class="btn small" id="prevW" title="Előző hét">◀</button>
        <button class="btn small ${state.weekOffset === 0 ? "primary" : ""}" id="nowW">Következő 3 hét</button>
        <button class="btn small" id="nextW" title="Következő hét">▶</button>
        <span class="muted range">${esc(fmt(weeks[0], { year: "numeric", month: "long", day: "numeric" }))} – ${esc(fmtShort(addDays(weeks[2], 6)))}</span>
      </div>
      <div class="nav-tools">
        <label class="switch"><input type="checkbox" id="compact" ${state.compact ? "checked" : ""}/> Tömör nézet</label>
        <button class="btn small" id="checkUpd" title="A forgalmazói YouTube csatornák átnézése most">↻ Forgalmazói frissítések</button>
        <span class="muted small">${data.updatesCheckedAt ? `Utolsó ellenőrzés: ${esc(fmtDateTime(data.updatesCheckedAt))}` : "Még nem volt ellenőrzés"}</span>
      </div>
    </section>`;

  const sections = weeks
    .map((w) => {
      const films = (byWeek[w] || []).sort((a, b) => (filmView(b).featured ? 1 : 0) - (filmView(a).featured ? 1 : 0));
      const ph = phase(w, today);
      const d = daysBetween(today, w);
      const countdown = d > 1 ? `${d} nap múlva` : d === 1 ? "holnap" : d === 0 ? "ma" : "";
      const monday = addDays(w, -3);
      return `<section class="week">
        <div class="week-head">
          <div>
            <h2>${esc(fmt(w, { month: "long", day: "numeric" }))} <span class="muted">csütörtök</span></h2>
            <div class="muted small">Mozihét: ${esc(fmtShort(w))} – ${esc(fmtShort(addDays(w, 6)))} · Műsor kikerül: ${esc(fmtShort(monday))} (hétfő este)</div>
          </div>
          <div class="week-badges">
            ${countdown ? `<span class="pill">${esc(countdown)}</span>` : ""}
            <span class="pill phase ${ph.key}">${esc(ph.label)}</span>
          </div>
        </div>
        ${films.length ? films.map((f) => filmCard(f, ph, dm)).join("") : `<div class="empty">Erre a hétre nincs premier a listában.</div>`}
      </section>`;
    })
    .join("");

  view.innerHTML = header + sections;
  $("#prevW").onclick = () => ((state.weekOffset -= 1), renderPremieres());
  $("#nextW").onclick = () => ((state.weekOffset += 1), renderPremieres());
  $("#nowW").onclick = () => ((state.weekOffset = 0), renderPremieres());
  $("#compact").onchange = (e) => {
    state.compact = e.target.checked;
    localStorage.setItem("pn_compact", state.compact ? "1" : "0");
    renderPremieres();
  };
  $("#checkUpd").onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = "Ellenőrzés…";
    try {
      const r = await api("/api/check-updates", { method: "POST" });
      toast(r.errors?.length ? `Kész, de hibák: ${r.errors.join("; ")}` : "Forgalmazói frissítések ellenőrizve");
    } catch (err) {
      toast(err.message);
    }
    renderPremieres();
  };
  const busy = data.films.some((f) => f.ai && ["pending", "running"].includes(f.ai.status));
  if (busy) state.pollTimer = setInterval(() => location.hash.match(/^#?\/?$/) && renderPremieres(), 15000);
}

// ---------- Admin ----------
async function renderAdmin() {
  const today = todayBp();
  const from = addDays(nextThursday(today), -7);
  const to = addDays(nextThursday(today), 7 * (state.adminWeeks ?? 8));
  view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const [data, dists] = await Promise.all([api(`/api/films?from=${from}&to=${to}`), api("/api/distributors")]);

  const rows = data.films
    .map((f) => {
      const v = filmView(f);
      const ov = f.featuredOverride;
      const st = f.ai?.status ?? "—";
      return `<tr data-id="${esc(f.id)}">
        <td class="nowrap">${esc(fmtShort(f.week))}</td>
        <td><b>${esc(v.titleHu)}</b>${v.titleEn !== v.titleHu ? `<br><span class="muted small">${esc(v.titleEn)}</span>` : ""}</td>
        <td>${esc(f.distributorName ?? "")}</td>
        <td>
          <select class="feat">
            <option value="excel" ${ov === null ? "selected" : ""}>Excel szerint (${f.featuredExcel ? "★" : "–"})</option>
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
      (d) => `<label class="cred"><b>${esc(d.name)}</b>
      <textarea data-key="${esc(d.key)}" rows="${Math.max(3, d.credentials.length + 1)}" placeholder="pl. FTP: ftp.example.hu — User: … / Jelszó: …">${esc(d.credentials.join("\n"))}</textarea></label>`,
    )
    .join("");

  view.innerHTML = `
  <section class="panel">
    <h2>Excel import</h2>
    <p class="muted">Húzd ide a premierlistát (.xlsx). Oszlopok: <i>Műsorhét, Cím, Eredeti cím, Forgalmazó, Műfaj, Megjegyzés</i>. A pirossal jelölt címek kiemeltként érkeznek. Minden munkalapot feldolgoz; a meglévő AI-adatok és kézi javítások megmaradnak. A fájl által lefedett időszakból hiányzó filmek törlődnek.</p>
    <div id="drop" class="drop">
      <input type="file" id="file" accept=".xlsx" />
      <div>📄 Fájl kiválasztása vagy ide húzása</div>
    </div>
    <label class="switch"><input type="checkbox" id="autoAi" checked /> Import után az AI töltse ki a következő 5 hét hiányzó filmjeit</label>
    <div id="importResult"></div>
  </section>

  <section class="panel">
    <div class="panel-head">
      <h2>Filmek és kiemelések <span class="muted small">(${esc(fmtShort(from))} – ${esc(fmtShort(to))}, összesen ${data.total} film az adatbázisban)</span></h2>
      <div class="btns">
        <select id="adminWeeks" title="Időtáv">${[8, 16, 26, 52].map((n) => `<option value="${n}" ${n === (state.adminWeeks ?? 8) ? "selected" : ""}>${n} hét előre</option>`).join("")}</select>
        <button class="btn small" id="aiMissing">AI: hiányzók kitöltése</button>
        <button class="btn small ghost" id="aiAll">AI: mind újragenerálása (következő 3 hét)</button>
      </div>
    </div>
    <p class="muted small">Az AI a webet is átnézi, filmenként 1–3 perc. A „Premierek” oldal automatikusan frissül, amíg dolgozik.</p>
    <div class="tablewrap"><table class="admin">
      <thead><tr><th>Hét</th><th>Film</th><th>Forgalmazó</th><th>Kiemelés</th><th>AI</th><th></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="6" class="empty">Nincs film. Importálj egy Excelt.</td></tr>`}</tbody>
    </table></div>
  </section>

  <section class="panel">
    <h2>Forgalmazói belépési adatok</h2>
    <p class="muted">Csak bejelentkezett kollégák látják (Forgalmazók fül). Soronként egy adat. A kódban és a GitHubon nem szerepelnek.</p>
    <div class="credgrid">${credBlocks}</div>
    <button class="btn primary" id="saveCreds">Belépési adatok mentése</button>
  </section>`;

  // import
  const doImport = async (file) => {
    const out = $("#importResult");
    out.innerHTML = `<div class="loading">Feldolgozás: ${esc(file.name)}…</div>`;
    try {
      const r = await api(`/api/import?ai=${$("#autoAi").checked ? 1 : 0}`, { method: "POST", body: file });
      const s = r.summary;
      out.innerHTML = `<div class="ok-box">✔ Kész: ${s.added} új, ${s.updated} frissítve, ${s.removed} törölve, ${s.kept} régi megtartva. Időszak: ${esc(
        s.range?.[0],
      )} – ${esc(s.range?.[1])}. ${r.aiStarted ? "Az AI-feldolgozás elindult a háttérben." : ""}
      ${s.removedTitles.length ? `<details><summary>Törölt filmek</summary><ul>${s.removedTitles.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>` : ""}</div>`;
      distCache = null;
      setTimeout(renderAdmin, 1500);
    } catch (e) {
      out.innerHTML = `<div class="error">${esc(e.message)}</div>`;
    }
  };
  $("#file").onchange = (e) => e.target.files[0] && doImport(e.target.files[0]);
  const drop = $("#drop");
  drop.ondragover = (e) => (e.preventDefault(), drop.classList.add("over"));
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    const f = e.dataTransfer.files[0];
    if (f) doImport(f);
  };

  const enrich = async (body, msg) => {
    await api("/api/enrich", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    toast(msg);
    setTimeout(renderAdmin, 2500);
  };
  $("#adminWeeks").onchange = (e) => ((state.adminWeeks = +e.target.value), renderAdmin());
  const w = weekRange();
  $("#aiMissing").onclick = () => enrich({ from, to, mode: "missing" }, "AI elindítva a hiányzó filmekre");
  $("#aiAll").onclick = () =>
    confirm("Újragenerálja a következő 3 hét összes filmjének AI-adatait? (A kézi javítások megmaradnak.)") &&
    enrich({ from: w[0], to: w[2], mode: "all" }, "AI újragenerálás elindítva");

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
      renderAdmin();
    };
  });
  $("#saveCreds").onclick = async () => {
    const body = {};
    view.querySelectorAll(".cred textarea").forEach((t) => (body[t.dataset.key] = { lines: t.value.split("\n") }));
    await api("/api/distributors", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    distCache = null;
    toast("Belépési adatok mentve");
  };
  if (data.films.some((f) => f.ai && ["pending", "running"].includes(f.ai.status)))
    state.pollTimer = setInterval(() => location.hash.startsWith("#/admin") && !view.querySelector("tr.editrow:not(.hidden)") && renderAdmin(), 20000);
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

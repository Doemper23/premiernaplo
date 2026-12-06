// Onboarding fül és forgalmazói adatlapok – barátságosabb, vizuális változat a belső dokumentumból.
import { api, esc, toast } from "./app.js";

const DAYS = [
  { d: "Cs", name: "Csütörtök", tag: "PREMIER", cls: "premier", note: "Új filmek bemutatója" },
  { d: "P", name: "Péntek" },
  { d: "Szo", name: "Szombat" },
  { d: "V", name: "Vasárnap" },
  { d: "H", name: "Hétfő", tag: "Monday's Originals", cls: "promo", note: "Este kikerül a jövő heti műsor" },
  { d: "K", name: "Kedd", tag: "Mozikedd", cls: "promo", note: "Comfort jegy 1990 Ft" },
  { d: "Sze", name: "Szerda", tag: "SzerdART", cls: "promo", note: "Független és művészfilmek, néha premier előtti vetítés" },
];

// A beépített alapváltozat. Az admin felületen szerkeszthető; a mentett változat a szerveren él.
export const DEFAULT_ONBOARDING = `
    <section class="hero">
      <h1>Üdv a csapatban! 👋</h1>
      <p>Ez az oldal röviden összefoglalja, hogyan működik nálunk egy mozihét, hogyan épül fel egy filmkampány, és honnan szerezzük a hivatalos anyagokat.
      A legfontosabb, amit érdemes megjegyezni: <b>egy film „szavatossági ideje” nagyon rövid</b>, többnyire 1–2 hét dönti el a sikerét. Ezért a kampányban nincs helye hibának.</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">1</span> A mozihét</h2>
      <p>A mozihét <b>csütörtöktől szerdáig</b> tart. Az új filmek mindig <b>csütörtökön</b> indulnak; a forgalmazó döntése alapján néha már szerdán is vannak premier előtti vetítések.</p>
      <div class="weekline">
        ${DAYS.map(
          (x) => `<div class="day ${x.cls ?? ""}">
            <div class="dname">${x.d}</div>
            ${x.tag ? `<div class="dtag">${x.tag}</div>` : ""}
            ${x.note ? `<div class="dnote">${x.note}</div>` : ""}
          </div>`,
        ).join("")}
      </div>
      <p class="tip">💡 <b>Hétfő este</b> kerül fel a weboldalra a következő heti műsor. Ettől a pillanattól lehet jegyet venni a csütörtöki premierekre, ezért ekkor indul a konverziós kommunikáció.</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">2</span> Állandó heti promóciók</h2>
      <div class="cards3">
        <div class="card"><div class="ic">🎧</div><h3>Monday's Originals</h3><p>Hétfőnként a feliratos és eredeti nyelvű (OV) előadások kedvezményes áron.</p></div>
        <div class="card"><div class="ic">🎟️</div><h3>Mozikedd</h3><p>Kedvezményes mozinap: a Comfort szinten minden jegy 1990 Ft (kivéve a KIDS előadásokat).</p></div>
        <div class="card"><div class="ic">🎨</div><h3>SzerdART</h3><p>Szerdánként kisebb, független és művészfilmek. Az alapanyag nagy részét a Mozinet adja.</p></div>
      </div>
      <p class="tip">ℹ️ A filmek formátumáról (szinkron, felirat, 2D, 3D) <b>kizárólag a forgalmazó dönt</b>, nem a mozi. Ha hiányzik egy feliratos verzió, az sosem a mi döntésünk. Érdemes így kommunikálni a kérdezőknek is.</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">3</span> Egy filmkampány két fázisa</h2>
      <div class="phases">
        <div class="ph teaser">
          <div class="ph-top"><span class="rating dashed big">12</span><div><h3>Teaser időszak</h3><div class="muted small">hetekkel vagy hónapokkal előtte → a premierhét hétfőjéig</div></div></div>
          <p><b>Cél:</b> figyelemfelkeltés, a hype építése, a közönség megismertetése a filmmel, eladási nyomás nélkül.</p>
          <p><b>Eszközök:</b> kedvcsináló előzetesek, karakterposzterek, hangulatkeltő kreatívok, minden, ami a forgalmazótól beszerezhető.</p>
          <p class="rule">⚠ Kötelező: az <b>előzetes, szaggatott karikás</b> korhatár-jelölés, amíg az NMHH nem dönt véglegesen.</p>
        </div>
        <div class="ph-arrow">➜<span>hétfő este<br>műsor kikerül</span></div>
        <div class="ph conv">
          <div class="ph-top"><span class="rating solid big">12</span><div><h3>Konverziós időszak</h3><div class="muted small">a premierhét hétfő estéjétől</div></div></div>
          <p><b>Cél:</b> az érdeklődésből jegyvásárlás legyen: forgalom a weboldalra, jegy- és online büféeladás, FOMO-érzés.</p>
          <p><b>Eszközök:</b> jegyvásárlási linkes tartalmak, hivatalos trailerek, visszaszámlálók, konverziós hirdetések.</p>
          <p class="rule">⚠ Kötelező: a <b>végleges, teli karikás</b> korhatár-jelölés.</p>
        </div>
      </div>
      <p class="tip">💡 A Premierek oldalon minden hétnél látod, melyik fázisban vagyunk. Az aktuális korhatár-jelölést mindig a forgalmazó friss anyagán ellenőrizd.</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">4</span> Kiemelt premierek ★</h2>
      <p>A kiemelt filmeknél (a táblázatban pirossal, itt ★-gal jelölve) az átlagosnál jóval nagyobb forgalmat várunk, ezért emelt szintű kommunikáció jár nekik:</p>
      <div class="cards2">
        <div class="card"><div class="ic">📈</div><h3>Fokozott jelenlét</h3><p>Sűrűbb posztolás és kiemelt hirdetési büdzsé.</p></div>
        <div class="card"><div class="ic">🎁</div><h3>Kiterjesztett eszköztár</h3><p>Nyereményjátékok, interaktív formátumok és saját gyártású tartalmak.</p></div>
      </div>
      <p class="tip warn">🎯 A filmünk egy gyorsan romló termék: ha egy kampányt elrontunk, az időszakot és a filmet <b>végleg elbuktuk</b>, utólag nem javítható. Kivételt csak a sokáig futó nagy kasszasikerek jelentenek (Marvel, Star Wars, Dűne).</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">5</span> Hivatalos anyagok: szabályok</h2>
      <div class="dodont">
        <div class="do"><h3>✅ Így jó</h3><ul>
          <li>Csak a <b>hazai forgalmazótól</b> származó kreatívot használunk.</li>
          <li>Minden anyagon szerepel a <b>magyar cím</b> és az <b>aktuális korhatár-jelölés</b>.</li>
          <li>Saját kreatívot csak <b>forgalmazói jóváhagyás után</b> teszünk ki.</li>
        </ul></div>
        <div class="dont"><h3>⛔ Ezt soha</h3><ul>
          <li>Külföldi vagy eredeti (nem magyar) plakát használata.</li>
          <li>Hivatalos anyag módosítása engedély nélkül.</li>
          <li>Korhatár-jelölés nélküli vagy rossz fázisú karika.</li>
        </ul></div>
      </div>
      <p>A forgalmazók elérhetőségeit és letöltési felületeit a <a href="#/forgalmazok">Forgalmazók</a> fülön találod.</p>
    </section>

    <section class="onb-sec">
      <h2><span class="num">6</span> Hogyan használd ezt az appot?</h2>
      <ol class="howto">
        <li><b>Premierek:</b> az épp futó héttől kezdve minden ismert premierhét látszik, a lefutott hetek maguktól eltűnnek a lista elejéről. Felül a dátumokra kattintva ugorhatsz egy hétre; a korábbi heteket az oldal alján, a „Korábbi hetek megtekintése” linkkel nézheted meg. Minden sor egyforma magas, kattintásra lenyílik.</li>
        <li>Lenyitva látod a <b>plakátot, a magyar és az eredeti címet, a forgalmazót, a zsánereket, a rövid tartalmat</b> és az <b>AI által javasolt kiemeléseket</b> (alkotók, előzmények, buzz), valamint a forgalmazói anyagok gombjait. Az AI-szöveg javaslat: a tényeket kiküldés előtt mindig ellenőrizd a forrásokban.</li>
        <li><b>Szürke sorok:</b> a hivatalos forgalmazói listában (filmforgalmazok.hu) szereplő, de nálunk <b>nem műsorra vett</b> filmek. Ezekről nem kommunikálunk.</li>
        <li>A listát, a kiemeléseket és a hivatalos megjelenések szinkronját az admin tartja karban.</li>
      </ol>
    </section>

    <section class="onb-sec soon">
      <h2>Hamarosan</h2>
      <p class="muted">A következő témák még szerkesztés alatt vannak: Comfort és Premium szint, KIDS, online büfé, foglalás és elővétel, a mozi egyedi jellemzőinek (USP) pontos kommunikációja.</p>
    </section>
`;

// ---------- HTML-tisztítás (a szerkesztett tartalom csak engedélyezett elemeket tartalmazhat) ----------
const ALLOWED = new Set("SECTION DIV SPAN P H1 H2 H3 H4 B STRONG I EM U UL OL LI A BR HR BLOCKQUOTE CODE DETAILS SUMMARY SMALL".split(" "));
const DROP = new Set("SCRIPT STYLE IFRAME OBJECT EMBED LINK META TEMPLATE SVG MATH FORM INPUT BUTTON TEXTAREA SELECT IMG VIDEO AUDIO".split(" "));

export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  const walk = (el) => {
    for (const child of [...el.children]) {
      if (DROP.has(child.tagName)) {
        child.remove();
        continue;
      }
      walk(child);
      if (!ALLOWED.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        continue;
      }
      for (const at of [...child.attributes]) {
        const keep = at.name === "class" || (child.tagName === "A" && at.name === "href" && /^(https?:\/\/|#\/|mailto:)/i.test(at.value.trim()));
        if (!keep) child.removeAttribute(at.name);
      }
      if (child.tagName === "A" && /^https?:/i.test(child.getAttribute("href") ?? "")) {
        child.setAttribute("target", "_blank");
        child.setAttribute("rel", "noopener");
      }
    }
  };
  walk(root);
  return root.innerHTML;
}

export async function renderOnboarding(view) {
  view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const d = await api("/api/onboarding").catch(() => ({ html: null }));
  view.innerHTML = `<div class="onb">${d.html ? sanitize(d.html) : DEFAULT_ONBOARDING}</div>`;
}

// ---------- admin: onboarding szerkesztő ----------
const SECTION_TEMPLATE = `<section class="onb-sec"><h2>Új szakasz címe</h2><p>Szöveg…</p></section>`;

export async function renderOnboardingEditor(root) {
  const d = await api("/api/onboarding");
  root.innerHTML = `
  <section class="panel">
    <div class="panel-head">
      <h2>Onboarding szerkesztése</h2>
      <div class="btns">
        <a class="btn small ghost" href="/#/onboarding" target="_blank" rel="noopener">Megnézem az appban ↗</a>
        <button class="btn small ghost" id="onbReset">Alapváltozat visszaállítása</button>
        <button class="btn small primary" id="onbSave">Mentés</button>
      </div>
    </div>
    <p class="muted small">Kattints a szövegbe, és írd át közvetlenül. ${
      d.updatedAt ? `Utoljára mentve: <b>${esc(new Date(d.updatedAt).toLocaleString("hu-HU", { timeZone: "Europe/Budapest" }))}</b>.` : "Jelenleg a beépített alapváltozat látszik."
    } A mentés után a kollégák azonnal az új változatot látják.</p>
    <div class="edtools" role="toolbar">
      <button class="btn tiny" data-cmd="bold" title="Félkövér"><b>B</b></button>
      <button class="btn tiny" data-cmd="italic" title="Dőlt"><i>I</i></button>
      <button class="btn tiny" data-block="h2">Cím</button>
      <button class="btn tiny" data-block="h3">Alcím</button>
      <button class="btn tiny" data-block="p">Bekezdés</button>
      <button class="btn tiny" data-cmd="insertUnorderedList">• Lista</button>
      <button class="btn tiny" data-cmd="insertOrderedList">1. Lista</button>
      <button class="btn tiny" id="edLink">Link</button>
      <button class="btn tiny" id="edTip">💡 Tipp doboz</button>
      <button class="btn tiny" id="edSection">+ Új szakasz</button>
      <button class="btn tiny" data-cmd="undo" title="Visszavonás">↶</button>
      <button class="btn tiny" data-cmd="redo" title="Újra">↷</button>
    </div>
    <div class="onb oneditor" id="onbEditor" contenteditable="true" spellcheck="true">${d.html ? sanitize(d.html) : DEFAULT_ONBOARDING}</div>
    <p class="muted small">Egy szakasz törléséhez jelöld ki a teljes szövegét, és nyomj Delete-et. A visszavonás (Ctrl/⌘+Z) mentés előtt mindig működik.</p>
  </section>`;
  const ed = root.querySelector("#onbEditor");
  let dirty = false;
  ed.addEventListener("input", () => (dirty = true));
  const exec = (cmd, val = null) => {
    ed.focus();
    document.execCommand(cmd, false, val);
    dirty = true;
  };
  root.querySelectorAll("[data-cmd]").forEach((b) => (b.onmousedown = (e) => (e.preventDefault(), exec(b.dataset.cmd))));
  root.querySelectorAll("[data-block]").forEach((b) => (b.onmousedown = (e) => (e.preventDefault(), exec("formatBlock", b.dataset.block))));
  root.querySelector("#edLink").onmousedown = (e) => {
    e.preventDefault();
    const url = prompt("Link címe (https://… vagy #/forgalmazok):");
    if (url) exec("createLink", url);
  };
  root.querySelector("#edTip").onmousedown = (e) => (e.preventDefault(), exec("insertHTML", `<p class="tip">💡 Tipp szövege…</p>`));
  root.querySelector("#edSection").onmousedown = (e) => {
    e.preventDefault();
    ed.insertAdjacentHTML("beforeend", SECTION_TEMPLATE);
    ed.lastElementChild.scrollIntoView({ behavior: "smooth", block: "center" });
    dirty = true;
  };
  root.querySelector("#onbSave").onclick = async () => {
    const html = sanitize(ed.innerHTML);
    await api("/api/onboarding", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ html }) });
    dirty = false;
    toast("Onboarding mentve");
  };
  root.querySelector("#onbReset").onclick = async () => {
    if (!confirm("Visszaállítod a beépített alapváltozatot? A szerkesztett szöveg elvész.")) return;
    await api("/api/onboarding", { method: "DELETE" });
    dirty = false;
    toast("Visszaállítva az alapváltozatra");
    renderOnboardingEditor(root);
  };
  window.onbeforeunload = () => (dirty ? true : undefined);
}

// ---------- belépési adatok: soronként megnevezés + másolható mezők ----------
/** "Webes FTP: http://x — User: a / Jelszó: b" → { label, items: [{ k, v, url }] } */
export function parseCred(line) {
  const segs = line.split(/\s+[—–]\s+|\s+\/\s+/).map((x) => x.trim()).filter(Boolean);
  let label = "";
  const items = [];
  segs.forEach((seg, i) => {
    const m = seg.match(/^([^:]{1,40}?):\s+(.+)$/);
    let k = m ? m[1].trim() : "";
    let v = m ? m[2].trim() : seg;
    if (i === 0 && m && !/^(user|felhasználó|jelszó|password|port)$/i.test(k)) {
      label = k;
      k = /^https?:\/\//i.test(v) ? "Cím" : "Szerver";
    }
    const port = v.match(/^(.*?)\s*\(Port:\s*(\d+)\)?$/i);
    if (port) {
      items.push({ k, v: port[1] });
      items.push({ k: "Port", v: port[2] });
      return;
    }
    items.push({ k, v, url: /^https?:\/\/\S+$/i.test(v) ? v : null });
  });
  return { label, items };
}

export async function renderDistributors(view) {
  view.innerHTML = `<div class="loading">Betöltés…</div>`;
  const { distributors } = await api("/api/distributors");
  view.innerHTML = `
  <div class="onb">
    <section class="hero slim">
      <h1>Forgalmazók</h1>
      <p>Filmes kreatív anyagot <b>csak a hazai forgalmazótól</b> használunk. Itt találod az adatlapjukat, a csatornáikat és a letöltési felületeket.
      A belépési adatok bizalmasak: ne tedd ki őket nyilvános helyre, és ne küldd tovább a csapaton kívülre.</p>
    </section>
    <div class="distgrid">
      ${distributors
        .map(
          (d) => `<article class="distcard">
        <h3>${esc(d.name)}</h3>
        <p class="muted">${esc(d.profile)}</p>
        <div class="dlinks">
          ${d.website ? `<a class="btn small ghost" target="_blank" rel="noopener" href="${esc(d.website)}">🌐 Weboldal</a>` : ""}
          ${d.youtube ? `<a class="btn small ghost" target="_blank" rel="noopener" href="${esc(d.youtube.url)}">▶ YouTube</a>` : ""}
          ${d.social ? `<a class="btn small ghost" target="_blank" rel="noopener" href="${esc(d.social.url)}" title="${esc(d.social.note ?? "")}">👥 ${esc(d.social.name)}</a>` : ""}
          ${(d.materials ?? []).map((m) => `<a class="btn small" target="_blank" rel="noopener" href="${esc(m.url)}">⬇ ${esc(m.label)}</a>`).join("")}
        </div>
        ${
          d.credentials.length
            ? `<div class="creds"><h4>🔑 Belépési adatok</h4>${d.credentials
                .map((c) => {
                  const { label, items } = parseCred(c);
                  return `<div class="cred">
                    ${label ? `<div class="cred-label">${esc(label)}</div>` : ""}
                    ${items
                      .map(
                        (it) => `<div class="cred-item ${it.k ? "" : "nok"}">
                          ${it.k ? `<span class="cred-k">${esc(it.k)}</span>` : ""}
                          <code title="${esc(it.v)}">${esc(it.v)}</code>
                          ${it.url ? `<a class="btn tiny ghost" target="_blank" rel="noopener" href="${esc(it.url)}" title="Megnyitás új lapon">↗</a>` : "<span></span>"}
                          <button class="btn tiny copy" data-v="${esc(it.v)}" data-k="${esc(it.k)}">Másolás</button>
                        </div>`,
                      )
                      .join("")}
                  </div>`;
                })
                .join("")}</div>`
            : `<p class="muted small">Ehhez a forgalmazóhoz nincs megadva belépési adat.</p>`
        }
      </article>`,
        )
        .join("")}
    </div>
  </div>`;
  view.querySelectorAll(".copy").forEach((b) => {
    b.onclick = async () => {
      await navigator.clipboard.writeText(b.dataset.v);
      b.textContent = "✓ Másolva";
      b.classList.add("done");
      setTimeout(() => ((b.textContent = "Másolás"), b.classList.remove("done")), 1500);
      toast(`${b.dataset.k || "Érték"} a vágólapon`);
    };
  });
}

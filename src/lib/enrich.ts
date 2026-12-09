// AI-gazdagítás: Claude (Netlify AI Gateway-en keresztül) webkereséssel összegyűjti a film
// magyar adatait és a social/marketing csapatnak javasolt kiemeléseket.
import Anthropic from "@anthropic-ai/sdk";
import type { AiResult, Film } from "./store.ts";
import { imdbId, type Release } from "./releases.ts";
import { getDistributor } from "./distributors.ts";

const DEFAULT_MODEL = "claude-sonnet-5-5";

function model(): string {
  return (globalThis as any).Netlify?.env?.get("AI_MODEL") || process.env.AI_MODEL || DEFAULT_MODEL;
}

const SYSTEM = `Egy magyarországi multiplex mozi social media és marketing csapatának dolgozol.
A feladatod: egy közelgő mozifilmről összegyűjteni azokat az információkat, amelyekből a csapat posztokat, hirdetéseket és kampányt tervez.

Szabályok:
- Használd a webkeresést. Elsődleges források: a magyar forgalmazó oldala és YouTube-csatornája, port.hu, mafab.hu, themoviedb.org, imdb.com, a stúdió hivatalos oldala, megbízható szaksajtó (Variety, Deadline, The Hollywood Reporter, Screen Daily, magyar filmes portálok).
- Semmit ne találj ki. Ha egy adatot nem találsz, írj null-t vagy hagyd ki. Bevételi, nézettségi, díj- és kritikai adatot csak forrással együtt írj, a highlights szövegében röviden megnevezve a forrást is.
- Vigyázz a névrokon filmekre: a megadott évre, forgalmazóra és premierdátumra illeszkedő filmet keresd.
- Minden szöveg magyarul legyen, természetes, tömör marketinges nyelven, de túlzás nélkül.
- A plot legyen spoilermentes, 2–3 mondat.
- A "highlights" 3–6 rövid, konkrét pont arról, mit érdemes kiemelni: rendező és korábbi ismert filmjei, főszereplők, alapanyag (könyv, játék, igaz történet), franchise / előzmények / folytatás, díjak és fesztiválok, kritikai fogadtatás, online buzz (pl. előzetes megtekintések, trendek), zene, különleges technológia (IMAX, 3D).
- A "talking_points" 2–4 social media posztötlet vagy kommunikációs szög (pl. "Nézd meg Tom Cruise-t, ahogy még soha nem láttad"). Ne használj külföldi plakátot vagy saját kreatívot javasló ötletet: a hivatalos anyagokat kizárólag a magyar forgalmazó adja.
- Plakáthoz: keresd meg a film themoviedb.org oldalát (https://www.themoviedb.org/movie/<id>-<slug>), és add vissza a tmdb_url mezőben. Ha a magyar plakát közvetlen kép-URL-jét (image.tmdb.org vagy media.themoviedb.org) is megtalálod, add meg a poster_url mezőben.

A válaszod legvégén pontosan egy \`\`\`json kódblokk legyen ezzel a szerkezettel (a kulcsok kötelezőek, ismeretlen értéknél null vagy üres lista):
{
  "title_hu": string|null,
  "title_en": string|null,
  "year": number|null,
  "genres_hu": string[],
  "plot_hu": string|null,
  "why_important": string|null,
  "highlights": string[],
  "talking_points": string[],
  "audience": string|null,
  "tmdb_url": string|null,
  "imdb_url": string|null,
  "trailer_url": string|null,
  "poster_url": string|null,
  "sources": string[]
}
A "why_important" 1–2 mondat: miért fontos ez a film a mozi számára (várható közönség, franchise, buzz). Az "audience" egy rövid célcsoport-leírás.`;

function userPrompt(f: Film, r: Release | null): string {
  const dist = getDistributor(f.distributor);
  return [
    `Film adatai a belső táblázatból:`,
    r?.imdb ? `- IMDb (hivatalos forgalmazói listából, megbízható azonosító): ${r.imdb}` : "",
    r?.titleHu ? `- Hivatalos magyar cím (forgalmazói lista): ${r.titleHu}` : "",
    r?.titleOrig ? `- Hivatalos eredeti cím (forgalmazói lista): ${r.titleOrig}` : "",
    `- Magyar cím (lehet pontatlan): ${f.titleHu}`,
    `- Eredeti / angol cím (lehet pontatlan): ${f.titleEn}`,
    f.titles.length > 1 ? `- A táblázatban szereplő címváltozatok: ${f.titles.join(" / ")}` : "",
    `- Magyar premier: ${f.week} (csütörtök)`,
    `- Magyar forgalmazó: ${dist?.name ?? f.distributorRaw ?? "ismeretlen"}`,
    dist?.website ? `- Forgalmazó weboldala: ${dist.website}` : "",
    dist?.youtube ? `- Forgalmazó YouTube csatornája: ${dist.youtube.url}` : "",
    f.genresRaw ? `- Műfaj a táblázatban: ${f.genresRaw}` : "",
    f.rating ? `- Korhatár: ${f.rating}` : "",
    f.note ? `- Belső megjegyzés a csapattól: ${f.note}` : "",
    ``,
    `Gyűjtsd össze az adatokat, és add vissza a megadott JSON-t. Ha a belső megjegyzés tartalmaz kommunikációs szöget, építs rá.`,
  ]
    .filter(Boolean)
    .join("\n");
}

function extractJson(text: string): any {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  const raw = blocks.length ? blocks[blocks.length - 1][1] : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return JSON.parse(raw);
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const arr = (v: unknown) => (Array.isArray(v) ? v.map(str).filter((x): x is string => !!x) : []);
const url = (v: unknown) => {
  const s = str(v);
  return s && /^https?:\/\//.test(s) ? s : null;
};

type Tools = Anthropic.Messages.ToolUnion[];

async function runClaude(client: Anthropic, f: Film, r: Release | null, tools: Tools): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt(f, r) }];
  for (let i = 0; i < 6; i++) {
    const res = await client.messages.create({
      model: model(),
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "medium" },
      tools,
      messages,
    } as any);
    if (res.stop_reason === "refusal") throw new Error("A modell elutasította a kérést (refusal).");
    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      continue;
    }
    const text = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    if (res.stop_reason === "max_tokens" && !text.includes("```json")) throw new Error("A válasz túl hosszú lett (max_tokens).");
    return text;
  }
  throw new Error("Túl sok pause_turn kör.");
}

const UA = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  "accept-language": "hu-HU,hu;q=0.9,en;q=0.8",
};

function env(name: string): string | undefined {
  return (globalThis as any).Netlify?.env?.get(name) || process.env[name] || undefined;
}

/** TMDB kép-URL normalizálása w500-as méretre (image.tmdb.org és media.themoviedb.org is). */
function tmdbImage(u: string): string | null {
  const m = u.match(/^https?:\/\/(?:image\.tmdb\.org|media\.themoviedb\.org)\/t\/p\/[^/]+\/([\w-]+\.(?:jpg|jpeg|png|webp))/i);
  return m ? `https://image.tmdb.org/t/p/w500/${m[1]}` : null;
}

function ogImage(html: string): string | null {
  const m =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  return m ? m[1].replace(/&amp;/g, "&") : null;
}

async function getText(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Csak olyan URL-t fogadunk el, ami ténylegesen képet ad vissza. */
async function isImage(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(10000) });
    const ok = r.ok && (r.headers.get("content-type") ?? "").startsWith("image/");
    await r.body?.cancel();
    return ok;
  } catch {
    return false;
  }
}

export interface PosterHit {
  url: string;
  source: string;
  hu: boolean; // magyar nyelvű plakát-e
}

/** TMDB API hívás. A kulcs lehet v3 API-kulcs vagy v4 olvasási token (eyJ…). */
async function tmdb(path: string, params: Record<string, string> = {}): Promise<any | null> {
  const key = env("TMDB_API_KEY");
  if (!key) return null;
  const u = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const bearer = key.startsWith("eyJ");
  if (!bearer) u.searchParams.set("api_key", key);
  try {
    const r = await fetch(u, {
      headers: { accept: "application/json", ...(bearer ? { authorization: `Bearer ${key}` } : {}) },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) {
      console.error("TMDB", path, r.status);
      return null;
    }
    return await r.json();
  } catch (e) {
    console.error("TMDB", path, e);
    return null;
  }
}

const W500 = "https://image.tmdb.org/t/p/w500";

/** TMDB API: a film azonosítása (TMDB link → IMDb-azonosító → cím alapján), majd magyar plakát előnyben. */
async function tmdbPoster(o: { imdb: string | null; tmdbUrl: string | null; title: string | null; year: string | null }): Promise<PosterHit | null> {
  let id: string | number | undefined = o.tmdbUrl?.match(/themoviedb\.org\/movie\/(\d+)/)?.[1];
  const tt = imdbId(o.imdb);
  if (!id && tt) id = (await tmdb(`/find/${tt}`, { external_source: "imdb_id" }))?.movie_results?.[0]?.id;
  if (!id && o.title) {
    const q = { query: o.title, include_adult: "false" };
    id =
      (o.year && (await tmdb("/search/movie", { ...q, year: o.year }))?.results?.[0]?.id) ||
      (await tmdb("/search/movie", q))?.results?.[0]?.id;
  }
  if (!id) return null;
  const imgs = await tmdb(`/movie/${id}/images`, { include_image_language: "hu,null,en" });
  const hu = (imgs?.posters ?? []).find((p: any) => p.iso_639_1 === "hu");
  if (hu?.file_path) return { url: W500 + hu.file_path, source: "TMDB", hu: true };
  const m = await tmdb(`/movie/${id}`, { language: "hu-HU" });
  if (m?.poster_path) return { url: W500 + m.poster_path, source: "TMDB", hu: false };
  const any = imgs?.posters?.[0]?.file_path;
  return any ? { url: W500 + any, source: "TMDB", hu: false } : null;
}

/** Plakát: TMDB API (ha van kulcs) → TMDB oldal → IMDb oldal → az AI által talált URL. Csak valóban betölthető kép. */
export async function findPoster(opts: {
  imdb: string | null;
  tmdbUrl: string | null;
  aiPoster: string | null;
  title?: string | null;
  year?: string | null;
}): Promise<PosterHit | null> {
  const api = await tmdbPoster({ imdb: opts.imdb, tmdbUrl: opts.tmdbUrl, title: opts.title ?? null, year: opts.year ?? null });
  if (api && (await isImage(api.url))) return api;
  const candidates: PosterHit[] = [];
  const tt = imdbId(opts.imdb);
  if (opts.tmdbUrl && /themoviedb\.org\/(movie|tv)\/\d+/.test(opts.tmdbUrl)) {
    const u = new URL(opts.tmdbUrl);
    u.searchParams.set("language", "hu-HU");
    const html = await getText(u.toString());
    const og = html && ogImage(html);
    const img = og && tmdbImage(og);
    if (img) candidates.push({ url: img, source: "TMDB oldal", hu: false });
  }
  if (tt) {
    const html = await getText(`https://www.imdb.com/title/${tt}/`);
    const og = html && ogImage(html);
    if (og && /^https:\/\/m\.media-amazon\.com\//.test(og))
      candidates.push({ url: og.replace(/\._V1_.*\.(jpg|png)$/i, "._V1_SX500.$1"), source: "IMDb", hu: false });
  }
  if (opts.aiPoster) candidates.push({ url: tmdbImage(opts.aiPoster) ?? opts.aiPoster, source: "AI", hu: false });
  for (const c of candidates) if (await isImage(c.url)) return c;
  return null;
}

export async function enrichFilm(f: Film, release: Release | null = null): Promise<AiResult> {
  const client = new Anthropic();
  const full: Tools = [
    { type: "web_search_20260318", name: "web_search", max_uses: 3 } as any,
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 2 } as any,
  ];
  let text: string;
  try {
    text = await runClaude(client, f, release, full);
  } catch (e) {
    // ha a gateway nem engedi a web_fetch eszközt, csak kereséssel próbáljuk újra
    if (e instanceof Anthropic.BadRequestError) text = await runClaude(client, f, release, [full[0]]);
    else throw e;
  }
  const j = extractJson(text);
  const data: NonNullable<AiResult["data"]> = {
    title_hu: str(j.title_hu),
    title_en: str(j.title_en),
    year: typeof j.year === "number" ? j.year : null,
    genres_hu: arr(j.genres_hu),
    plot_hu: str(j.plot_hu),
    why_important: str(j.why_important),
    highlights: arr(j.highlights),
    talking_points: arr(j.talking_points),
    audience: str(j.audience),
    tmdb_url: url(j.tmdb_url),
    imdb_url: url(j.imdb_url),
    trailer_url: url(j.trailer_url),
    poster_url: url(j.poster_url),
    sources: arr(j.sources).filter((s) => /^https?:\/\//.test(s)).slice(0, 12),
  };
  if (!data.imdb_url && release?.imdb) data.imdb_url = release.imdb;
  data.poster_url =
    (
      await findPoster({
        imdb: release?.imdb ?? data.imdb_url,
        tmdbUrl: data.tmdb_url,
        aiPoster: data.poster_url,
        title: release?.titleOrig ?? f.titleEn,
        year: f.week.slice(0, 4),
      })
    )?.url ?? null;
  return { status: "done", updatedAt: new Date().toISOString(), model: model(), data };
}

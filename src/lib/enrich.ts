// AI-gazdagítás: Claude (Netlify AI Gateway-en keresztül) webkereséssel összegyűjti a film
// magyar adatait és a social/marketing csapatnak javasolt kiemeléseket.
import Anthropic from "@anthropic-ai/sdk";
import type { AiResult, Film } from "./store.ts";
import { getDistributor } from "./distributors.ts";

const DEFAULT_MODEL = "claude-opus-5-5";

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
- Plakáthoz: keresd meg a film themoviedb.org oldalát (https://www.themoviedb.org/movie/<id>-<slug>), és add vissza a tmdb_url mezőben. Ha a magyar plakát közvetlen kép-URL-jét (image.tmdb.org) is megtalálod, add meg a poster_url mezőben.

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

function userPrompt(f: Film): string {
  const dist = getDistributor(f.distributor);
  return [
    `Film adatai a belső táblázatból:`,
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

async function runClaude(client: Anthropic, f: Film, tools: Tools): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userPrompt(f) }];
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

/** A TMDB oldal og:image metaadatából kinyeri a (lehetőleg magyar) plakátot. */
export async function posterFromTmdb(tmdbUrl: string | null): Promise<string | null> {
  if (!tmdbUrl || !/themoviedb\.org\/(movie|tv)\/\d+/.test(tmdbUrl)) return null;
  try {
    const u = new URL(tmdbUrl);
    u.searchParams.set("language", "hu-HU");
    const html = await (await fetch(u, { headers: { "accept-language": "hu-HU,hu;q=0.9" } })).text();
    const m = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
    if (m && /image\.tmdb\.org/.test(m[1])) return m[1].replace(/\/t\/p\/[^/]+\//, "/t/p/w500/");
  } catch {
    /* plakát nélkül is mehet tovább */
  }
  return null;
}

export async function enrichFilm(f: Film): Promise<AiResult> {
  const client = new Anthropic();
  const full: Tools = [
    { type: "web_search_20260318", name: "web_search", max_uses: 6 } as any,
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: 4 } as any,
  ];
  let text: string;
  try {
    text = await runClaude(client, f, full);
  } catch (e) {
    // ha a gateway nem engedi a web_fetch eszközt, csak kereséssel próbáljuk újra
    if (e instanceof Anthropic.BadRequestError) text = await runClaude(client, f, [full[0]]);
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
  const tmdbPoster = await posterFromTmdb(data.tmdb_url);
  if (tmdbPoster) data.poster_url = tmdbPoster;
  return { status: "done", updatedAt: new Date().toISOString(), model: model(), data };
}

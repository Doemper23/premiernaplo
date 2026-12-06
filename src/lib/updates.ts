// "Utolsó forgalmazói frissítés": a forgalmazók YouTube csatornáinak RSS feedjéből megkeresi
// a film címével egyező legfrissebb videót. Best effort: a címek nem mindig pontosak,
// ezért a felületen mindig van közvetlen gomb a forgalmazói anyagokhoz is.
import { DISTRIBUTORS } from "./distributors.ts";
import { normTitle } from "./parse.ts";
import { addDays, nextThursday, todayBudapest } from "./dates.ts";
import { loadAi, loadFilms, loadUpdates, saveUpdates, store, type DistUpdate, type Film, type UpdatesDoc } from "./store.ts";

interface Video {
  title: string;
  url: string;
  published: string;
}

const UA = { "user-agent": "Mozilla/5.0 (premiernaplo; +https://netlify.app)", "accept-language": "hu-HU,hu;q=0.9,en;q=0.8" };

async function channelId(handle: string, cache: Record<string, string>): Promise<string | null> {
  if (cache[handle]) return cache[handle];
  const html = await (await fetch(`https://www.youtube.com/@${handle}`, { headers: UA })).text();
  const m =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) ||
    html.match(/"channelId":"(UC[\w-]{22})"/) ||
    html.match(/"externalId":"(UC[\w-]{22})"/);
  if (!m) return null;
  cache[handle] = m[1];
  return m[1];
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function feed(id: string): Promise<Video[]> {
  const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: UA })).text();
  const out: Video[] = [];
  for (const e of xml.split("<entry>").slice(1)) {
    const title = e.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const vid = e.match(/<yt:videoId>([\w-]+)<\/yt:videoId>/)?.[1];
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1];
    if (title && vid && published) out.push({ title: decode(title), url: `https://www.youtube.com/watch?v=${vid}`, published });
  }
  return out;
}

/** Egész szavas címegyezés a videó címében (ékezet- és írásjelfüggetlen). */
export function titleMatches(videoTitle: string, filmTitle: string): boolean {
  const t = normTitle(filmTitle);
  if (t.length < 4) return false;
  const v = ` ${normTitle(videoTitle)} `;
  return v.includes(` ${t} `);
}

function filmTitles(f: Film, extra: string[] = []): string[] {
  const base = [...f.titles, f.titleHu, f.titleEn, ...extra].filter(Boolean);
  // "Dűne – Harmadik rész" esetén a kettőspont/gondolatjel előtti fő cím is jó jel, ha elég hosszú
  const short = base.map((t) => t.split(/[:–—]/)[0].trim()).filter((t) => t.length >= 8);
  return [...new Set([...base, ...short])];
}

export async function checkUpdates(opts: { fromWeek: string; toWeek: string; aiTitles?: Record<string, string[]> }): Promise<UpdatesDoc> {
  const films = (await loadFilms()).filter((f) => f.week >= opts.fromWeek && f.week <= opts.toWeek);
  const doc = await loadUpdates();
  const s = store();
  const cache = ((await s.get("channels.json", { type: "json" })) as Record<string, string> | null) ?? {};
  const errors: string[] = [];
  const videos: Record<string, (Video & { source: string })[]> = {};

  await Promise.all(
    DISTRIBUTORS.filter((d) => d.youtube).map(async (d) => {
      try {
        const id = await channelId(d.youtube!.handle, cache);
        if (!id) throw new Error("csatorna ID nem található");
        videos[d.key] = (await feed(id)).map((v) => ({ ...v, source: `YouTube – ${d.name}` }));
      } catch (e) {
        errors.push(`${d.name}: ${(e as Error).message}`);
      }
    }),
  );
  await s.setJSON("channels.json", cache);

  const all = Object.values(videos).flat();
  for (const f of films) {
    // először a film saját forgalmazójánál keresünk, utána mindenhol (rossz forgalmazó a táblában)
    const pool = f.distributor && videos[f.distributor] ? [...videos[f.distributor], ...all] : all;
    const titles = filmTitles(f, opts.aiTitles?.[f.id]);
    const hits = pool.filter((v) => titles.some((t) => titleMatches(v.title, t)));
    hits.sort((a, b) => b.published.localeCompare(a.published));
    const best: DistUpdate | null = hits[0] ? { date: hits[0].published, title: hits[0].title, url: hits[0].url, source: hits[0].source } : null;
    // korábbi találatot nem dobunk el, ha most (pl. feed-limit miatt) nincs újabb
    const prev = doc.byFilm[f.id];
    doc.byFilm[f.id] = best && (!prev || best.date >= prev.date) ? best : prev ?? null;
  }
  doc.checkedAt = new Date().toISOString();
  doc.errors = errors;
  await saveUpdates(doc);
  return doc;
}

export async function aiTitles(from: string, to: string): Promise<Record<string, string[]>> {
  const films = (await loadFilms()).filter((f) => f.week >= from && f.week <= to);
  const out: Record<string, string[]> = {};
  await Promise.all(
    films.map(async (f) => {
      const ai = await loadAi(f.id);
      const t = [ai?.data?.title_hu, ai?.data?.title_en, f.manual?.titleHu, f.manual?.titleEn].filter(Boolean) as string[];
      if (t.length) out[f.id] = t;
    }),
  );
  return out;
}

export function defaultRange() {
  const today = todayBudapest();
  return { from: addDays(nextThursday(today), -7), to: addDays(nextThursday(today), 7 * 8) };
}


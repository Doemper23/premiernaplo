import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { enrichFilm, findPoster } from "../../src/lib/enrich.ts";
import { matchReleases } from "../../src/lib/releases.ts";
import { loadAi, loadFilms, loadReleases, saveAi, type Film } from "../../src/lib/store.ts";

// Háttérfüggvény (max. 15 perc). POST /api/enrich (admin)
// body: { ids?: string[] } vagy { from, to, mode: "missing" | "all" | "posters" }
// "posters": AI nélkül, csak a hiányzó plakátokat keresi meg újra (gyors, nincs AI-költség)
// Az eredmények az ai/<id> kulcsokra kerülnek; a felület ezeket olvassa vissza.
const MAX_FILMS = 15;
const CONCURRENCY = 3;

export default async (req: Request) => {
  const deny = await requireRole(req, "admin");
  if (deny) return;
  const body = (await req.json().catch(() => ({}))) as { ids?: string[]; from?: string; to?: string; mode?: string };
  const films = await loadFilms();
  const releases = await loadReleases();
  const matches = releases ? matchReleases(films, releases.rows) : new Map();

  if (body.mode === "posters") {
    const inRange = films.filter((f) => f.week >= (body.from ?? "") && f.week <= (body.to ?? "9999") && !f.manual?.posterUrl && !f.excluded);
    for (const f of inRange) {
      const ai = await loadAi(f.id);
      if (ai?.status !== "done" || !ai.data || ai.data.poster_url) continue;
      const r = matches.get(f.id) ?? null;
      const poster = await findPoster({ imdb: r?.imdb ?? ai.data.imdb_url, tmdbUrl: ai.data.tmdb_url, aiPoster: null });
      if (poster) await saveAi(f.id, { ...ai, data: { ...ai.data, poster_url: poster } });
    }
    return;
  }

  let targets: Film[];
  if (Array.isArray(body.ids) && body.ids.length) {
    targets = films.filter((f) => body.ids!.includes(f.id));
  } else {
    const inRange = films.filter((f) => f.week >= (body.from ?? "") && f.week <= (body.to ?? "9999") && !f.excluded);
    if (body.mode === "all") targets = inRange;
    else {
      const states = await Promise.all(inRange.map((f) => loadAi(f.id)));
      targets = inRange.filter((_, i) => !states[i] || states[i]!.status === "error");
    }
  }
  targets = targets.slice(0, MAX_FILMS);
  const now = () => new Date().toISOString();
  await Promise.all(
    targets.map(async (f) => {
      const prev = await loadAi(f.id);
      await saveAi(f.id, { ...(prev ?? {}), status: "pending", updatedAt: now(), error: undefined });
    }),
  );

  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const f = targets[next++];
      const prev = await loadAi(f.id);
      await saveAi(f.id, { ...(prev ?? {}), status: "running", updatedAt: now() });
      try {
        await saveAi(f.id, await enrichFilm(f, matches.get(f.id) ?? null));
      } catch (e) {
        console.error("enrich failed", f.id, f.titleEn, e);
        await saveAi(f.id, { ...(prev ?? {}), status: "error", updatedAt: now(), error: String((e as Error).message ?? e).slice(0, 500) });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
};

export const config: Config = { path: "/api/enrich", method: "POST", background: true };

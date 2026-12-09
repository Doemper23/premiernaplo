import type { Config, Context } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { loadAi, loadFilms, loadPosters, loadReleases, saveFilms, type Film } from "../../src/lib/store.ts";
import { getDistributor } from "../../src/lib/distributors.ts";
import { matchReleases } from "../../src/lib/releases.ts";

// GET  /api/films?from=YYYY-MM-DD&to=YYYY-MM-DD
//      → a saját (műsorra vett) filmek AI-adatokkal + a hivatalos listából a nem műsorra vett megjelenések
// GET  /api/films?from=…&to=…&status=1 → csak az AI-feldolgozás állapota (könnyű lekérdezés a frissítéshez)
// PATCH /api/films/:id (admin) – kiemelés és kézi felülírások
export default async (req: Request, context: Context) => {
  if (req.method === "PATCH") {
    const deny = await requireRole(req, "admin");
    if (deny) return deny;
    const id = context.params.id;
    const body = (await req.json().catch(() => ({}))) as Partial<Pick<Film, "featuredOverride" | "manual">>;
    const films = await loadFilms();
    const f = films.find((x) => x.id === id);
    if (!f) return Response.json({ error: "Nincs ilyen film" }, { status: 404 });
    if ("excluded" in body) f.excluded = !!(body as any).excluded;
    if ("featuredOverride" in body) f.featuredOverride = body.featuredOverride === null ? null : !!body.featuredOverride;
    if (body.manual && typeof body.manual === "object") {
      const m: Record<string, string> = { ...(f.manual ?? {}) };
      for (const k of ["posterUrl", "plotHu", "highlights", "genresHu", "titleHu", "titleEn"] as const) {
        if (k in body.manual) {
          const v = String((body.manual as any)[k] ?? "").trim();
          if (v) m[k] = v;
          else delete m[k];
        }
      }
      f.manual = m;
    }
    await saveFilms(films);
    return Response.json({ ok: true, film: f });
  }

  const deny = await requireRole(req, "user");
  if (deny) return deny;
  const u = new URL(req.url);
  const from = u.searchParams.get("from") ?? "0000-00-00";
  const to = u.searchParams.get("to") ?? "9999-99-99";
  const films = await loadFilms();
  const all = u.searchParams.get("all") === "1"; // admin: a kizárt (nem műsorra vett) filmek is
  const sel = films.filter((f) => f.week >= from && f.week <= to && (all || !f.excluded));
  const ai = await Promise.all(sel.map((f) => loadAi(f.id)));

  if (u.searchParams.get("status") === "1") {
    const count = (s: string) => ai.filter((a) => a?.status === s).length;
    return Response.json({
      total: sel.length,
      pending: count("pending"),
      running: count("running"),
      done: count("done"),
      error: count("error"),
      // ha ez változik, a kliens újrarajzol
      stamp: ai.map((a) => a?.updatedAt ?? "").join("|"),
    });
  }

  const [releases, posters] = await Promise.all([loadReleases(), loadPosters()]);
  const matches = releases ? matchReleases(films, releases.rows) : new Map();
  // a kizárt filmek megjelenése is a „nem műsorra vett” sorok közé kerül
  const used = new Set([...matches].filter(([fid]) => !films.find((f) => f.id === fid)?.excluded).map(([, r]) => r.rid));
  const others = (releases?.rows ?? [])
    .filter((r) => r.week >= from && r.week <= to && !used.has(r.rid))
    .map((r) => ({ ...r, distributorName: getDistributor(r.distributor)?.name ?? r.distributorRaw }));

  return Response.json({
    films: sel.map((f, i) => ({
      ...f,
      distributorName: getDistributor(f.distributor)?.name ?? f.distributorRaw,
      ai: ai[i],
      release: matches.get(f.id) ?? null,
      poster: posters[f.id] ?? null,
    })),
    tmdbKey: !!((globalThis as any).Netlify?.env?.get("TMDB_API_KEY") || process.env.TMDB_API_KEY),
    others,
    releases: releases ? { syncedAt: releases.syncedAt, source: releases.source, sourceTitle: releases.sourceTitle, count: releases.rows.length } : null,
    total: films.length,
  });
};

export const config: Config = { path: ["/api/films", "/api/films/:id"] };

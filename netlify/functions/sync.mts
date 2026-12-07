import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { fetchLatestReleases, matchReleases } from "../../src/lib/releases.ts";
import { loadFilms, saveReleases } from "../../src/lib/store.ts";

// POST /api/sync-releases (admin) – a hivatalos megjelenési lista frissítése a filmforgalmazok.hu-ról
export default async (req: Request) => {
  const deny = await requireRole(req, "admin");
  if (deny) return deny;
  try {
    const doc = await fetchLatestReleases();
    await saveReleases(doc);
    const films = await loadFilms();
    const matched = matchReleases(films, doc.rows).size;
    return Response.json({
      ok: true,
      sourceTitle: doc.sourceTitle,
      source: doc.source,
      count: doc.rows.length,
      matched,
      syncedAt: doc.syncedAt,
    });
  } catch (e) {
    return Response.json({ error: `Szinkronizálási hiba: ${(e as Error).message}` }, { status: 502 });
  }
};

export const config: Config = { path: "/api/sync-releases", method: "POST" };

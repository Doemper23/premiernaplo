import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { aiTitles, checkUpdates, defaultRange } from "../../src/lib/updates.ts";

// POST /api/check-updates – bárki bejelentkezve elindíthatja (gyors, csak RSS-olvasás)
export default async (req: Request) => {
  const deny = requireRole(req, "user");
  if (deny) return deny;
  const { from, to } = defaultRange();
  const doc = await checkUpdates({ fromWeek: from, toWeek: to, aiTitles: await aiTitles(from, to) });
  return Response.json({ checkedAt: doc.checkedAt, errors: doc.errors });
};

export const config: Config = { path: "/api/check-updates", method: "POST" };

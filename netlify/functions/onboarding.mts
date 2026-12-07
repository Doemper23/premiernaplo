import type { Config } from "@netlify/functions";
import { requireRole } from "../../src/lib/auth.ts";
import { loadOnboarding, saveOnboarding } from "../../src/lib/store.ts";

// GET    /api/onboarding        – a szerkesztett onboarding (null, ha a beépített alapváltozat érvényes)
// PUT    /api/onboarding (admin) – { html } mentése (a kliens megjelenítéskor tisztítja)
// DELETE /api/onboarding (admin) – vissza az alapváltozatra
const MAX = 300_000;

export default async (req: Request) => {
  if (req.method === "GET") {
    const deny = await requireRole(req, "user");
    if (deny) return deny;
    return Response.json((await loadOnboarding()) ?? { html: null, updatedAt: null });
  }
  const deny = await requireRole(req, "admin");
  if (deny) return deny;
  if (req.method === "DELETE") {
    await saveOnboarding(null);
    return Response.json({ ok: true });
  }
  const body = (await req.json().catch(() => null)) as { html?: unknown } | null;
  const html = typeof body?.html === "string" ? body.html.trim() : "";
  if (!html) return Response.json({ error: "Üres tartalom" }, { status: 400 });
  if (html.length > MAX) return Response.json({ error: "Túl hosszú tartalom" }, { status: 413 });
  const doc = { html, updatedAt: new Date().toISOString() };
  await saveOnboarding(doc);
  return Response.json({ ok: true, updatedAt: doc.updatedAt });
};

export const config: Config = { path: "/api/onboarding", method: ["GET", "PUT", "DELETE"] };

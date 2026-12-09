// Háttérfeladat indítása a bejelentkezett admin sütijével (a háttérfüggvény 202-vel azonnal visszatér).
export async function startEnrich(req: Request, body: Record<string, unknown>): Promise<boolean> {
  const r = await fetch(new URL("/api/enrich", req.url), {
    method: "POST",
    headers: { cookie: req.headers.get("cookie") ?? "", "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  return !!r && r.status === 202;
}

// Közös jelszavas belépés: aláírt (HMAC) süti, két szerepkör: "user" és "admin".
// Szükséges környezeti változók (Netlify UI → Environment variables, scope: Functions):
//   APP_PASSWORD   – a kollégák közös jelszava
//   ADMIN_PASSWORD – az admin jelszó (admin felület, import, AI futtatás)
//   SESSION_SECRET – hosszú véletlen szöveg a süti aláírásához
import { createHmac, timingSafeEqual } from "node:crypto";

export type Role = "user" | "admin";
const COOKIE = "pn_session";
const MAX_AGE_DAYS = 30;

function env(name: string): string {
  const v = (globalThis as any).Netlify?.env?.get(name) ?? process.env[name];
  if (!v) throw new Error(`Hiányzó környezeti változó: ${name}`);
  return v;
}

function sign(payload: string): string {
  return createHmac("sha256", env("SESSION_SECRET")).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function checkPassword(password: string): Role | null {
  if (!password) return null;
  if (safeEqual(password, env("ADMIN_PASSWORD"))) return "admin";
  if (safeEqual(password, env("APP_PASSWORD"))) return "user";
  return null;
}

export function sessionCookie(role: Role): string {
  const exp = Date.now() + MAX_AGE_DAYS * 864e5;
  const payload = `${role}.${exp}`;
  const token = `${payload}.${sign(payload)}`;
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE_DAYS * 86400}`;
}

export function clearCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function getRole(req: Request): Role | null {
  const raw = req.headers.get("cookie") || "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const parts = m[1].split(".");
  if (parts.length !== 3) return null;
  const [role, exp, sig] = parts;
  if (role !== "user" && role !== "admin") return null;
  if (!safeEqual(sig, sign(`${role}.${exp}`))) return null;
  if (Number(exp) < Date.now()) return null;
  return role;
}

export function requireRole(req: Request, needed: Role): Response | null {
  const role = getRole(req);
  if (!role) return Response.json({ error: "Bejelentkezés szükséges" }, { status: 401 });
  if (needed === "admin" && role !== "admin")
    return Response.json({ error: "Admin jogosultság szükséges" }, { status: 403 });
  return null;
}

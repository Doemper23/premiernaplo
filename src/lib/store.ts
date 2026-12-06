import { getStore } from "@netlify/blobs";

// Tárolási szerkezet (Netlify Blobs, "premiernaplo" store):
//   films.json        – az importált filmlista + admin szerkesztések (egy író: admin)
//   ai/<filmId>       – a film AI-gazdagítása (egy író: enrich háttérfüggvény)
//   updates.json      – forgalmazói YouTube-frissítések (egy író: check-updates)
//   credentials.json  – forgalmazói belépési adatok (admin szerkeszti)
//   channels.json     – YouTube csatorna ID cache

export interface Film {
  id: string;
  week: string; // a premierhét csütörtöke, YYYY-MM-DD
  titles: string[]; // az Excel B és C oszlopa, korhatár nélkül
  titleHu: string;
  titleEn: string;
  rating: string | null; // pl. "12E", "16", "KN E"
  distributorRaw: string | null;
  distributor: string | null; // kulcs a DISTRIBUTORS listából
  genresRaw: string | null; // Excel "Műfaj" (többnyire angol)
  note: string | null; // Excel "Megjegyzés"
  titleNote: string | null; // címből leválasztott megjegyzés, pl. "06.10-től!"
  featuredExcel: boolean; // pirossal jelölt az Excelben
  featuredOverride: boolean | null; // admin felülírás
  manual: {
    posterUrl?: string;
    plotHu?: string;
    highlights?: string;
    genresHu?: string;
    titleHu?: string;
    titleEn?: string;
  };
  sheet: string;
  importedAt: string;
}

export interface AiResult {
  status: "pending" | "running" | "done" | "error";
  updatedAt: string;
  model?: string;
  error?: string;
  data?: {
    title_hu: string | null;
    title_en: string | null;
    year: number | null;
    genres_hu: string[];
    plot_hu: string | null;
    why_important: string | null;
    highlights: string[];
    talking_points: string[];
    audience: string | null;
    tmdb_url: string | null;
    imdb_url: string | null;
    trailer_url: string | null;
    poster_url: string | null;
    sources: string[];
  };
}

export interface DistUpdate {
  date: string; // a legfrissebb egyező videó feltöltési ideje
  title: string;
  url: string;
  source: string; // pl. "YouTube – InterCom"
}

export interface UpdatesDoc {
  checkedAt: string | null;
  byFilm: Record<string, DistUpdate | null>;
  errors: string[];
}

export function store() {
  return getStore({ name: "premiernaplo", consistency: "strong" });
}

export async function loadFilms(): Promise<Film[]> {
  const v = (await store().get("films.json", { type: "json" })) as Film[] | null;
  return v ?? [];
}

export async function saveFilms(films: Film[]): Promise<void> {
  films.sort((a, b) => a.week.localeCompare(b.week) || a.titleHu.localeCompare(b.titleHu, "hu"));
  await store().setJSON("films.json", films);
}

export async function loadAi(id: string): Promise<AiResult | null> {
  return (await store().get(`ai/${id}`, { type: "json" })) as AiResult | null;
}

export async function saveAi(id: string, v: AiResult): Promise<void> {
  await store().setJSON(`ai/${id}`, v);
}

export async function loadUpdates(): Promise<UpdatesDoc> {
  const v = (await store().get("updates.json", { type: "json" })) as UpdatesDoc | null;
  return v ?? { checkedAt: null, byFilm: {}, errors: [] };
}

export async function saveUpdates(v: UpdatesDoc): Promise<void> {
  await store().setJSON("updates.json", v);
}

export type Credentials = Record<string, { lines: string[] }>;

export async function loadCredentials(): Promise<Credentials> {
  return ((await store().get("credentials.json", { type: "json" })) as Credentials | null) ?? {};
}

export async function saveCredentials(v: Credentials): Promise<void> {
  await store().setJSON("credentials.json", v);
}

export function isFeatured(f: Film): boolean {
  return f.featuredOverride ?? f.featuredExcel;
}

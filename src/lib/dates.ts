// Mozihét: csütörtöktől szerdáig. A premier mindig csütörtök.
export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Budapesti "ma" (YYYY-MM-DD). */
export function todayBudapest(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Budapest" }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}

/** Az első csütörtök, ami ma vagy később van. */
export function nextThursday(today: string): string {
  const d = new Date(today + "T00:00:00Z");
  const diff = (4 - d.getUTCDay() + 7) % 7;
  return addDays(today, diff);
}

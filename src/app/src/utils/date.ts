/** Local date as "YYYY-MM-DD" (never UTC, so it doesn't shift a day in Spain). */
export function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function isDateStr(value: string | null): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** First letter in upper case; the rest stays as Spanish writes it ("Enero de 2027"). */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Viernes, 1 de enero" */
export function formatDayTitle(d: Date): string {
  return capitalizeFirst(d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" }));
}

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

/** "YYYY-MM-DD" as local midnight (new Date(str) would read it as UTC). */
export function parseDateStr(value: string): Date {
  return new Date(`${value}T00:00:00`);
}

/** Same day of another month, or its last day when it is shorter (31 Jan + 1 = 28 Feb). */
export function addMonths(d: Date, months: number): Date {
  const lastDay = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), lastDay));
}

/** Monday of that week */
export function startOfWeek(d: Date): Date {
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
}

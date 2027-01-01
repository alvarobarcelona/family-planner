/**
 * Datos de demo para la "Familia Barcelona" de la BD local (docker-compose).
 *
 *   npm run seed:demo
 *
 * - No lee .env ni DATABASE_URL: solo se conecta a localhost:5433.
 * - Solo borra lo que creó él mismo (ver "Identificadores"); el resto no se toca.
 * - Reinicia el backend después: guarda los avisos pendientes en memoria.
 */
import { Client } from "pg";

// Credenciales de docker-compose.yml
const LOCAL_DB = {
  host: "localhost",
  port: 5433,
  user: "admin",
  password: "password123",
  database: "family_planner",
};

const HOUSEHOLD_ID = "00000000-0000-0000-0000-000000000000";

// Identificadores: permiten reconocer y borrar solo las filas de demo.
// Las series editadas desde la app cambian de id, pero conservan series_id.
const ID_PREFIX = "de300000-0000-4000-8000-";
const SERIES_PREFIX = "demo-";
// En las tablas con id SERIAL se usan ids negativos, que la app nunca genera.

let idCounter = 0;
const demoId = () => ID_PREFIX + String(++idCounter).padStart(12, "0");

// --- Fechas en hora de Madrid, igual que los avisos del backend ---

function madridAt(offsetMinutes: number): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(Date.now() + offsetMinutes * 60_000));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

const today = madridAt(0).date;

function day(offset: number, from = today): string {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function month(offset: number, dayOfMonth: number): string {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset, dayOfMonth);
  return d.toISOString().slice(0, 10);
}

// --- Tareas ---

type MemberId = "mama" | "papa" | "familia" | "mamaWork";

interface DemoTask {
  title: string;
  date: string;
  member: MemberId;
  time?: string;
  endTime?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH";
  description?: string;
  completed?: boolean;
  notify?: number; // minutos de antelación
  color?: string;
  privateTo?: MemberId;
  recurrence?: "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";
  series?: string;
  daysOfWeek?: number[]; // 1 = lunes ... 7 = domingo
  count?: number;
}

const singles: DemoTask[] = [
  // Pasadas
  { title: "Llevar el coche al taller", date: day(-3), time: "09:00", member: "papa", priority: "HIGH", completed: true },
  { title: "Devolver libros a la biblioteca", date: day(-1), member: "mama", priority: "LOW" },
  // Hoy
  { title: "Comprar el pan", date: today, member: "papa", priority: "LOW", completed: true },
  { title: "Cena en familia", date: today, time: "21:00", endTime: "22:30", member: "familia", description: "Toca pizza casera", color: "#f97316" },
  // Futuras
  { title: "Dentista", date: day(1), time: "10:30", endTime: "11:15", member: "mama", priority: "HIGH", notify: 60, description: "Llevar la tarjeta sanitaria" },
  { title: "Presentación de proyecto", date: day(2), time: "12:00", endTime: "13:00", member: "mamaWork", priority: "HIGH", notify: 1440 },
  { title: "Revisión de la caldera", date: day(5), time: "16:00", member: "papa", notify: 0 },
  { title: "Cumpleaños de la abuela", date: day(12), member: "familia", priority: "HIGH", color: "#ec4899" },
  // Privada
  { title: "Comprar regalo sorpresa", date: day(3), time: "18:00", member: "mama", privateTo: "mama", description: "Privada: solo debe verla Maria" },
];

// Avisos: las horas son relativas al momento de ejecutar el seed
const notices: DemoTask[] = [
  { title: "Aviso en 2-3 min", ...madridAt(13), member: "familia", notify: 10 },
  { title: "Aviso a la hora exacta (4-5 min)", ...madridAt(5), member: "familia", notify: 0 },
  { title: "Aviso atrasado 5 min (debe llegar)", ...madridAt(5), member: "familia", notify: 10 },
  { title: "Aviso caducado (no debe llegar)", ...madridAt(-20), member: "familia", notify: 0 },
];

function series(key: string, dates: string[], base: Omit<DemoTask, "date" | "series">): DemoTask[] {
  return dates.map((date) => ({ ...base, date, series: SERIES_PREFIX + key }));
}

const weekday = new Date(`${today}T12:00:00Z`).getUTCDay() || 7;
const monday = day(1 - weekday);

const repeated: DemoTask[] = [
  // Varios días: la app lo guarda como una tarea por día, sin recurrencia
  ...series("viaje", [7, 8, 9].map((n) => day(n)), {
    title: "Escapada a la montaña", member: "familia", color: "#22c55e",
  }),
  ...series("diaria", Array.from({ length: 10 }, (_, i) => day(i)), {
    title: "Sacar al perro", time: "08:00", member: "papa", priority: "LOW", recurrence: "DAILY", count: 10,
  }),
  ...series("semanal", [0, 1, 2, 3].flatMap((w) => [day(w * 7, monday), day(w * 7 + 2, monday)]), {
    title: "Clase de natación", time: "17:30", endTime: "18:30", member: "mama",
    recurrence: "WEEKLY", daysOfWeek: [1, 3], count: 4,
  }),
  ...series("mensual", [0, 1, 2, 3].map((m) => month(m, 5)), {
    title: "Pagar el alquiler", member: "papa", priority: "HIGH", recurrence: "MONTHLY", count: 4,
  }),
  ...series("privada", [1, 2, 3, 4].map((n) => day(n)), {
    title: "Rutina de yoga", time: "07:00", member: "mama", privateTo: "mama",
    recurrence: "DAILY", count: 4, description: "Serie privada: solo debe verla Maria",
  }),
];

const tasks = [...singles, ...notices, ...repeated];

// --- Compra: nombre, categoría, cantidad, comprado, nota ---

const shopping: [string, string, number, boolean, string?][] = [
  ["Manzanas", "fruitsVegetables", 6, false],
  ["Tomates", "fruitsVegetables", 4, false, "Maduros, para ensalada"],
  ["Pechuga de pollo", "meat", 2, false],
  ["Salmón", "fish", 3, false],
  ["Leche", "milk", 6, false, "Semidesnatada"],
  ["Huevos", "milk", 12, true],
  ["Pan de molde", "bread", 1, true],
  ["Espaguetis", "pasta/rice", 2, false],
  ["Zumo de naranja", "drinks", 2, false],
  ["Helado", "frozen", 1, false],
  ["Detergente", "cleaning", 1, true],
  ["Pasta de dientes", "hygiene", 2, false],
];

// nombre, categoría, veces usado, última cantidad
const favorites: [string, string, number, number][] = [
  ["Leche", "milk", 9, 6],
  ["Huevos", "milk", 7, 12],
  ["Manzanas", "fruitsVegetables", 5, 6],
  ["Pan de molde", "bread", 4, 1],
];

// --- Muro: texto, autor, color, rotación ---

const notes: [string, MemberId, string, number][] = [
  ["¡Acordaos de regar las plantas! 🌱", "mama", "bg-green-200", -2],
  ["El sábado vienen los abuelos a comer", "papa", "bg-blue-200", 1.5],
  ["Reunión del cole el jueves a las 18:00", "mamaWork", "bg-pink-200", -1],
  ["Ideas para el verano: ¿playa o montaña?", "familia", "bg-purple-200", 2.5],
];

async function main() {
  const db = new Client(LOCAL_DB);
  await db.connect();
  try {
    await db.query("BEGIN");

    const members = new Map<string, { id: string; name: string; color: string }>(
      (
        await db.query(
          "SELECT id, name, color FROM family_members WHERE household_id = $1",
          [HOUSEHOLD_ID],
        )
      ).rows.map((m) => [m.id, m]),
    );
    const missing = ["mama", "papa", "familia", "mamaWork"].filter((id) => !members.has(id));
    if (missing.length > 0) {
      throw new Error(
        `Faltan miembros en Familia Barcelona: ${missing.join(", ")}. Arranca antes el backend contra la BD local.`,
      );
    }

    // 1. Borrar solo los datos de una ejecución anterior
    await db.query(
      "DELETE FROM tasks WHERE household_id = $1 AND (id::text LIKE $2 OR series_id LIKE $3)",
      [HOUSEHOLD_ID, `${ID_PREFIX}%`, `${SERIES_PREFIX}%`],
    );
    await db.query("DELETE FROM shopping_items WHERE household_id = $1 AND id < 0", [HOUSEHOLD_ID]);
    await db.query("DELETE FROM shopping_favorites WHERE household_id = $1 AND id < 0", [HOUSEHOLD_ID]);
    await db.query(
      "DELETE FROM family_wall_notes WHERE household_id = $1 AND id::text LIKE $2",
      [HOUSEHOLD_ID, `${ID_PREFIX}%`],
    );

    // 2. Insertar
    for (const t of tasks) {
      await db.query(
        `INSERT INTO tasks (id, household_id, title, date, time_label, end_time, priority, recurrence, description,
           assignees, series_id, days_of_week, notification_time, color, is_completed, created_by,
           recurrence_interval, recurrence_count, is_private, created_by_member_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 1, $17, $18, $19)`,
        [
          demoId(),
          HOUSEHOLD_ID,
          t.title,
          t.date,
          t.time ?? null,
          t.endTime ?? null,
          t.priority ?? "MEDIUM",
          t.recurrence ?? "NONE",
          t.description ?? null,
          JSON.stringify([members.get(t.member)]),
          t.series ?? null,
          t.daysOfWeek ?? null,
          t.notify ?? null,
          t.color ?? null,
          t.completed ?? false,
          members.get(t.privateTo ?? t.member)!.name,
          t.count ?? null,
          t.privateTo !== undefined,
          t.privateTo ?? t.member,
        ],
      );
    }

    for (const [i, [name, category, quantity, completed, note]] of shopping.entries()) {
      await db.query(
        `INSERT INTO shopping_items (id, household_id, name, category, quantity, completed, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [-(i + 1), HOUSEHOLD_ID, name, category, quantity, completed, note ?? null],
      );
    }

    // Sin duplicar los favoritos que ya existan con ese nombre
    for (const [i, [name, category, usage, last]] of favorites.entries()) {
      await db.query(
        `INSERT INTO shopping_favorites (id, household_id, name, category, usage_count, last_quantity)
         SELECT $1, $2, $3::text, $4, $5, $6
         WHERE NOT EXISTS (
           SELECT 1 FROM shopping_favorites WHERE household_id = $2 AND lower(name) = lower($3::text)
         )`,
        [-(i + 1), HOUSEHOLD_ID, name, category, usage, last],
      );
    }

    for (const [content, author, color, rotation] of notes) {
      await db.query(
        `INSERT INTO family_wall_notes (id, household_id, content, author_id, color, rotation)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [demoId(), HOUSEHOLD_ID, content, author, color, rotation],
      );
    }

    await db.query("COMMIT");
    console.log(
      `Seed listo en Familia Barcelona (local): ${tasks.length} tareas, ${shopping.length} productos, ${notes.length} notas.`,
    );
    console.log("Reinicia ahora el backend para que cargue los avisos.");
  } catch (err) {
    await db.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error("Seed cancelado, no se ha guardado nada:", err.message || err);
  process.exit(1);
});

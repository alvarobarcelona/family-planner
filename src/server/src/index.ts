//dotenv debe ir al principio de todos los archivos
import "dotenv/config";
import path from "path";
import cors from "cors";
import express from "express";
import { randomUUID } from "crypto";
import { pool } from "./db";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { sendNotification } from "./services/pushService";

// Cache for notifications to prevent hitting Neon limits
let cachedNotificationTasks: any[] | null = null;
let tasksDirty: boolean = true;

// Margen para enviar avisos atrasados (servidor dormido, reinicios, etc.)
const NOTIFICATION_GRACE_MS = 15 * 60 * 1000;

// Try explicit load if missing
if (!process.env.VAPID_PUBLIC_KEY) {
  const envPath = path.resolve(process.cwd(), ".env");
  require("dotenv").config({ path: envPath });
}

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      user?: {
        householdId: string;
        name: string;
        role: string;
        memberId?: string;    // ID del miembro seleccionado (member-aware token)
        memberName?: string;  // Nombre del miembro seleccionado
      };
    }
  }
}

const app = express();

// CORS
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:4000",
  "https://family-planner-tau.vercel.app",
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);

      if (allowedOrigins.indexOf(origin) !== -1) {
        return callback(null, true);
      }

      // Allow mostly any local network IP for development (192.168.x.x)
      // This is crucial for testing on mobile via LAN
      const localNetworkRegex = /^http:\/\/192\.168\.\d+\.\d+:\d+$/;
      if (localNetworkRegex.test(origin)) {
        return callback(null, true);
      }

      const msg =
        "The CORS policy for this site does not allow access from the specified Origin.";
      return callback(new Error(msg), false);
    },
    credentials: true,
  }),
);

app.use(express.json({ limit: "10mb" }));

// Tipos
type Priority = "LOW" | "MEDIUM" | "HIGH";
type Recurrence =
  | "NONE"
  | "DAILY"
  | "WEEKLY"
  | "MONTHLY"
  | "CUSTOM_WEEKLY"
  | "YEARLY";

interface Assignee {
  id: string;
  name: string;
  color: string;
}

interface Task {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (start date)
  endDate?: string; // YYYY-MM-DD (end date, optional for multi-day events)
  timeLabel?: string;
  endTime?: string;
  assignees: Assignee[];
  priority: Priority;
  recurrence?: Recurrence;
  description?: string;
  seriesId?: string;
  daysOfWeek?: number[];
  durationWeeks?: number;
  notificationTime?: number; // minutes before event
  color?: string;
  isCompleted?: boolean; // whether task is marked as done
  createdBy?: string;
  createdAt?: string;
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  recurrenceCount?: number;
  isPrivate?: boolean;          // whether the task is private to its creator
  createdByMemberId?: string;   // ID del miembro que creó la tarea
}

// Helper function to get Central European Time offset (UTC+1 or UTC+2)
// `date` lleva la hora local de Madrid puesta como si fuera UTC
function getCETOffset(date: Date): number {
  // CET (Central European Time) rules:
  // - Winter: UTC+1 (60 minutes)
  // - Summer (DST): UTC+2 (120 minutes)
  // DST starts: Last Sunday of March at 2:00 AM
  // DST ends: Last Sunday of October at 3:00 AM

  const year = date.getFullYear();

  // Find last Sunday of March
  const marchLastDay = new Date(Date.UTC(year, 2, 31)); // March 31
  const marchLastSunday = new Date(marchLastDay);
  marchLastSunday.setUTCDate(31 - marchLastDay.getUTCDay());
  marchLastSunday.setUTCHours(2, 0, 0, 0); // 2:00 AM hora local

  // Find last Sunday of October
  const octoberLastDay = new Date(Date.UTC(year, 9, 31)); // October 31
  const octoberLastSunday = new Date(octoberLastDay);
  octoberLastSunday.setUTCDate(31 - octoberLastDay.getUTCDay());
  octoberLastSunday.setUTCHours(3, 0, 0, 0); // 3:00 AM hora local

  // Check if date is in DST period
  const isDST = date >= marchLastSunday && date < octoberLastSunday;

  return isDST ? 120 : 60; // 120 minutes (UTC+2) in summer, 60 minutes (UTC+1) in winter
}

// Helpers de fechas
function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

// Auth Middleware
// Secretos obligatorios: si falta uno, el servidor no arranca (igual que
// DATABASE_URL en db.ts). Devuelve string para que TS lo estreche dentro
// de los middlewares, donde el narrowing de un const no se propaga.
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} no está definida`);
  }
  return value;
}

const APP_SECRET_PASSWORD = process.env.APP_SECRET_PASSWORD;

// Sin fallback: firmar y verificar tokens con un secreto conocido permitiría
// forjar un JWT con cualquier householdId.
const JWT_SECRET = requireEnv("JWT_SECRET");

if (!APP_SECRET_PASSWORD) {
  console.warn(
    "WARNING: APP_SECRET_PASSWORD is not set in environment variables.",
  );
}

function authMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ message: "No token provided" });
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "Invalid token format" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    req.user = {
      householdId: decoded.householdId,
      name: decoded.name,
      role: decoded.role,
      memberId: decoded.memberId ?? undefined,
      memberName: decoded.memberName ?? undefined,
    };
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

// Sin fallback a APP_SECRET_PASSWORD: eso daría acceso al panel de admin
// (crear/borrar households) a cualquiera con la contraseña familiar de login.
const ADMIN_PASSWORD = requireEnv("ADMIN_PASSWORD");

function adminMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const adminAuth = req.headers["x-admin-password"];
  if (adminAuth !== ADMIN_PASSWORD) {
    return res.status(403).json({ message: "Admin unauthorized" });
  }
  next();
}

// --- ADMIN ENDPOINTS ---

// GET List Households
app.get("/api/admin/households", adminMiddleware, async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name FROM households ORDER BY name",
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error fetching households:", err);
    res.status(500).json({ message: "Error fetching households" });
  }
});

// POST Create Household
app.post("/api/admin/households", adminMiddleware, async (req, res) => {
  const { name, password } = req.body;
  if (!name || !password)
    return res.status(400).json({ message: "Missing fields" });

  try {
    const saltRounds = 10;
    const hash = await bcrypt.hash(password, saltRounds);
    const id = randomUUID();

    await pool.query(
      "INSERT INTO households (id, name, password_hash) VALUES ($1, $2, $3)",
      [id, name, hash],
    );

    // Seed Members with UUIDs
    const members = [
      { name: "Mamá", color: "#f97316" },
      { name: "Papá", color: "#22c55e" },
      { name: "Todos", color: "#6366f1" },
    ];

    for (const m of members) {
      await pool.query(
        "INSERT INTO family_members (id, household_id, name, color) VALUES ($1, $2, $3, $4)",
        [randomUUID(), id, m.name, m.color],
      );
    }

    res.status(201).json({ id, name });
  } catch (err: any) {
    console.error("Error creating household:", err);
    if (err.code === "23505") {
      // Unique violation
      return res.status(409).json({ message: "Household name already exists" });
    }
    res.status(500).json({ message: "Error creating household" });
  }
});

// DELETE Household
app.delete("/api/admin/households/:id", adminMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    // Basic cleanup - in a real app, strict constraints would handle this via CASCADE or we'd delete related data first
    await pool.query("DELETE FROM tasks WHERE household_id = $1", [id]);
    await pool.query("DELETE FROM shopping_items WHERE household_id = $1", [
      id,
    ]);
    await pool.query("DELETE FROM shopping_favorites WHERE household_id = $1", [
      id,
    ]);
    await pool.query("DELETE FROM family_wall_notes WHERE household_id = $1", [
      id,
    ]);
    await pool.query("DELETE FROM push_subscriptions WHERE household_id = $1", [
      id,
    ]);
    await pool.query("DELETE FROM family_members WHERE household_id = $1", [
      id,
    ]);

    await pool.query("DELETE FROM households WHERE id = $1", [id]);

    res.json({ message: "Household deleted" });
  } catch (err: any) {
    console.error("Error deleting household:", err);
    // Devuelve el mensaje/detalle técnico para saber qué tabla falla
    res.status(500).json({
      message: "Error deleting household",
      error: err.message,
      detail: err.detail,
    });
  }
});

// PUT Update Household Password
app.put(
  "/api/admin/households/:id/password",
  adminMiddleware,
  async (req, res) => {
    const { id } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ message: "Password required" });
    }

    try {
      const saltRounds = 10;
      const hash = await bcrypt.hash(password, saltRounds);

      const result = await pool.query(
        "UPDATE households SET password_hash = $1 WHERE id = $2",
        [hash, id],
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "Household not found" });
      }

      res.json({ message: "Password updated" });
    } catch (err: any) {
      console.error("Error updating password:", err);
      res.status(500).json({
        message: "Error updating password",
        error: err.message,
      });
    }
  },
);

// PUT Update Household Name
app.put("/api/admin/households/:id/name", adminMiddleware, async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;

  if (!name) {
    return res.status(400).json({ message: "Name required" });
  }

  try {
    const result = await pool.query(
      "UPDATE households SET name = $1 WHERE id = $2",
      [name, id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Household not found" });
    }

    res.json({ message: "Name updated" });
  } catch (err: any) {
    console.error("Error updating name:", err);
    if (err.code === "23505") {
      return res.status(409).json({ message: "Name already taken" });
    }
    res.status(500).json({
      message: "Error updating name",
      error: err.message,
    });
  }
});

// --- APP ENDPOINTS ---

// Login Endpoint
app.post("/api/login", async (req, res) => {
  const { name, password } = req.body;

  if (!name || !password) {
    return res
      .status(400)
      .json({ message: "Nombre de familia y contraseña requeridos" });
  }

  try {
    const result = await pool.query(
      "SELECT * FROM households WHERE lower(name) = lower($1)",
      [name],
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ message: "Credenciales inválidas" });
    }

    const household = result.rows[0];

    const match = await bcrypt.compare(password, household.password_hash || "");
    if (!match) {
      return res.status(401).json({ message: "Credenciales inválidas" });
    }

    const token = jwt.sign(
      { householdId: household.id, name: household.name, role: "family" },
      JWT_SECRET,
      {
        expiresIn: "365d",
      },
    );
    return res.json({ token, householdId: household.id, name: household.name });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Error interno" });
  }
});

// GET Public VAPID Key
app.get("/api/vapid-public-key", (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

// first cron Job for wakeup render
app.get("/api/cron/wakeup", async (_req, res) => {
  res.json({ message: "Server is awake" });
});


// second Cron Job Endpoint - for external cron services to trigger notification checks on db NEON
app.get("/api/cron/check-notifications", async (req, res) => {
  // Verify cron secret
  const authHeader = req.headers.authorization;
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return res.status(500).json({
      error: "CRON_SECRET not configured on server",
    });
  }

  const providedSecret = authHeader?.replace("Bearer ", "");

  if (providedSecret !== cronSecret) {
    return res.status(401).json({
      error: "Unauthorized - Invalid cron secret",
    });
  }

  try {
    const result = await checkAndSendNotifications();
    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      notificationsSent: result.sent,
      errors: result.errors,
    });
  } catch (error) {
    console.error("Cron job error:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to check notifications",
    });
  }
});

// POST Subscribe to Push Notifications
app.post("/api/subscribe", authMiddleware, async (req, res) => {
  const { subscription, familyMemberId, familyMemberIds } = req.body;

  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ message: "Invalid subscription" });
  }

  const householdId = req.user?.householdId;
  if (!householdId) return res.status(401).json({ message: "No autorizado" });

  // Normalize familyMemberIds
  let finalFamilyMemberIds: string[] = [];
  if (Array.isArray(familyMemberIds)) {
    finalFamilyMemberIds = familyMemberIds;
  } else if (familyMemberId) {
    finalFamilyMemberIds = [familyMemberId];
  }

  try {
    await pool.query(
      `
      INSERT INTO push_subscriptions (id, household_id, family_member_id, family_member_ids, endpoint, keys, user_agent)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (endpoint) DO UPDATE
      SET family_member_ids = EXCLUDED.family_member_ids,
          family_member_id = EXCLUDED.family_member_id, -- Keep updating legacy column for now
          last_used_at = now(),
          is_active = true,
          household_id = EXCLUDED.household_id -- Update household if needed
    `,
      [
        randomUUID(),
        householdId,
        finalFamilyMemberIds.length > 0 ? finalFamilyMemberIds[0] : null, // Legacy support: pick first one
        finalFamilyMemberIds,
        subscription.endpoint,
        JSON.stringify(subscription.keys),
        req.headers["user-agent"],
      ],
    );

    res.status(201).json({ message: "Subscribed successfully" });
  } catch (err) {
    console.error("Error subscribing:", err);
    res.status(500).json({ message: "Error subscribing" });
  }
});

// POST Unsubscribe from Push Notifications
app.post("/api/unsubscribe", async (req, res) => {
  const { endpoint } = req.body;

  if (!endpoint) {
    return res.status(400).json({ message: "Endpoint required" });
  }

  try {
    const result = await pool.query(
      "DELETE FROM push_subscriptions WHERE endpoint = $1",
      [endpoint],
    );

    if (result.rowCount === 0) {
      // It's okay if it didn't exist, we achieved the goal: it's not there anymore.
      // But maybe we want to know? mostly irrelevent for client.
    }

    res.status(200).json({ message: "Unsubscribed successfully" });
  } catch (err) {
    console.error("Error unsubscribing:", err);
    res.status(500).json({ message: "Error unsubscribing" });
  }
});

// GET Check Subscription Status
app.get("/api/subscription-status", authMiddleware, async (req, res) => {
  const { endpoint } = req.query;
  const householdId = req.user?.householdId;

  if (!endpoint || typeof endpoint !== "string") {
    return res.status(400).json({ message: "Endpoint required" });
  }

  try {
    const result = await pool.query(
      "SELECT id FROM push_subscriptions WHERE endpoint = $1 AND household_id = $2",
      [endpoint, householdId],
    );

    res.json({ isSubscribed: result.rowCount! > 0 });
  } catch (err) {
    console.error("Error checking subscription:", err);
    res.status(500).json({ message: "Error checking subscription" });
  }
});

// Init DB
async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id          uuid PRIMARY KEY,
      title       text        NOT NULL,
      date        date        NOT NULL,
      time_label  text,
      priority    text        NOT NULL,
      recurrence  text,
      description text,
      assignees   jsonb       NOT NULL,
      series_id   text,
      days_of_week integer[],
      duration_weeks integer
    );
  `);

  // Add notification_time column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS notification_time integer;
    `);
  } catch (err) {
    console.log(
      "Column notification_time might already exist or error adding it:",
      err,
    );
  }

  // Add color column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS color text;
    `);
  } catch (err) {
    console.log("Column color might already exist or error adding it:", err);
  }

  // Add notification_sent column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS notification_sent boolean DEFAULT false;
    `);
  } catch (err) {
    console.log(
      "Column notification_sent might already exist or error adding it:",
      err,
    );
  }

  // Add end_date column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS end_date date;
    `);
  } catch (err) {
    console.log("Column end_date might already exist or error adding it:", err);
  }

  // Add end_time column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS end_time text;
    `);
  } catch (err) {
    console.log("Column end_time might already exist or error adding it:", err);
  }

  // Add is_completed column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS is_completed boolean DEFAULT false;
    `);
  } catch (err) {
    console.log(
      "Column is_completed might already exist or error adding it:",
      err,
    );
  }

  // Add created_by column
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS created_by text;
    `);
  } catch (err) {
    console.log(
      "Column created_by might already exist or error adding it:",
      err,
    );
  }

  // Add created_at column
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
    `);
  } catch (err) {
    console.log(
      "Column created_at might already exist or error adding it:",
      err,
    );
  }

  // Add recurrence_interval column
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS recurrence_interval integer DEFAULT 1;
    `);
  } catch (err) {
    console.log("Column recurrence_interval error:", err);
  }

  // Add recurrence_end_date column
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS recurrence_end_date date;
    `);
  } catch (err) {
    console.log("Column recurrence_end_date error:", err);
  }

  // Add recurrence_count column
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS recurrence_count integer;
    `);
  } catch (err) {
    console.log("Column recurrence_count error:", err);
  }

  // Add privacy columns
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS is_private boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS created_by_member_id text;
    `);
  } catch (err) {
    console.log("Privacy columns error:", err);
  }

  // 1. Households
  await pool.query(`
    CREATE TABLE IF NOT EXISTS households (
      id uuid PRIMARY KEY,
      name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  try {
    await pool.query(
      `ALTER TABLE households ADD COLUMN IF NOT EXISTS password_hash text;`,
    );
    await pool.query(
      `ALTER TABLE households ADD COLUMN IF NOT EXISTS last_donation_prompt timestamptz;`,
    );
    await pool.query(
      `ALTER TABLE households ADD CONSTRAINT unique_household_name UNIQUE (name);`,
    );
  } catch (err) {
    // Ignore constraint already exists error
  }

  // 2. Family Members
  await pool.query(`
    CREATE TABLE IF NOT EXISTS family_members (
      id text PRIMARY KEY,
      household_id uuid NOT NULL REFERENCES households(id),
      name text NOT NULL,
      color text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  // 3. Push Subscriptions
  await pool.query(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL REFERENCES households(id),
      family_member_id text REFERENCES family_members(id),
      endpoint text UNIQUE NOT NULL,
      keys jsonb NOT NULL,
      user_agent text,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_used_at timestamptz,
      is_active boolean NOT NULL DEFAULT true
    );
  `);

  // Add family_member_ids column if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE push_subscriptions 
      ADD COLUMN IF NOT EXISTS family_member_ids text[];
    `);

    // Migration: If we have family_member_id but empty family_member_ids, copy it over.
    await pool.query(`
        UPDATE push_subscriptions
        SET family_member_ids = ARRAY[family_member_id]
        WHERE family_member_ids IS NULL AND family_member_id IS NOT NULL;
    `);
  } catch (err) {
    console.log("Error adding family_member_ids or migrating:", err);
  }

  // Seed Data
  const householdId = "00000000-0000-0000-0000-000000000000"; // Fixed ID for simplicity

  // Check if household exists
  // Check if household exists
  const householdRes = await pool.query(
    "SELECT id FROM households WHERE id = $1",
    [householdId],
  );
  if (householdRes.rowCount === 0) {
    try {
      await pool.query("INSERT INTO households (id, name) VALUES ($1, $2)", [
        householdId,
        "Familia Barcelona",
      ]);
    } catch (err: any) {
      if (err.code === "23505") {
        console.log(
          "Seed household 'Familia Barcelona' name already exists (probably used by real household). Skipping seed.",
        );
      } else {
        throw err;
      }
    }
  }

  // Seed Members
  const members = [
    { id: "mamaWork", name: "Maria/Work", color: "#c5e03aff" },
    { id: "mama", name: "Maria", color: "#f97316" },
    { id: "papa", name: "Alvaro", color: "#22c55e" },
    { id: "familia", name: "Todos", color: "#6366f1" },
  ];

  for (const m of members) {
    const memberRes = await pool.query(
      "SELECT id FROM family_members WHERE id = $1",
      [m.id],
    );
    if (memberRes.rowCount === 0) {
      await pool.query(
        "INSERT INTO family_members (id, household_id, name, color) VALUES ($1, $2, $3, $4)",
        [m.id, householdId, m.name, m.color],
      );
    }
  }
  // Add household_id column to tasks if it doesn't exist
  try {
    await pool.query(`
      ALTER TABLE tasks 
      ADD COLUMN IF NOT EXISTS household_id uuid REFERENCES households(id);
    `);
    // Backfill if null
    const defaultHouseholdId = "00000000-0000-0000-0000-000000000000";
    await pool.query(
      `UPDATE tasks SET household_id = $1 WHERE household_id IS NULL`,
      [defaultHouseholdId],
    );
    await pool.query(
      `ALTER TABLE tasks ALTER COLUMN household_id SET NOT NULL`,
    );
  } catch (err) {
    console.log(
      "Column household_id might already exist or error adding it:",
      err,
    );
  }

  // 4. Shopping List Items
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopping_items (
      id SERIAL PRIMARY KEY,
      household_id uuid NOT NULL REFERENCES households(id),
      name text NOT NULL,
      category text NOT NULL,
      quantity integer NOT NULL DEFAULT 1,
      completed boolean NOT NULL DEFAULT false,
      notes text,
      created_at timestamptz DEFAULT now()
    );
  `);

  // Add household_id to shopping_items if existing
  try {
    await pool.query(
      `ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS household_id uuid REFERENCES households(id);`,
    );
    const defaultHouseholdId = "00000000-0000-0000-0000-000000000000";
    await pool.query(
      `UPDATE shopping_items SET household_id = $1 WHERE household_id IS NULL`,
      [defaultHouseholdId],
    );
    await pool.query(
      `ALTER TABLE shopping_items ALTER COLUMN household_id SET NOT NULL`,
    );
  } catch (e) {
    console.log(e);
  }

  // 5. Shopping List Favorites
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shopping_favorites (
      id SERIAL PRIMARY KEY,
      household_id uuid NOT NULL REFERENCES households(id),
      name text NOT NULL,
      category text NOT NULL,
      usage_count integer NOT NULL DEFAULT 1,
      last_quantity integer DEFAULT 1
    );
  `);

  // Add household_id to shopping_favorites if existing
  try {
    await pool.query(
      `ALTER TABLE shopping_favorites ADD COLUMN IF NOT EXISTS household_id uuid REFERENCES households(id);`,
    );
    const defaultHouseholdId = "00000000-0000-0000-0000-000000000000";
    await pool.query(
      `UPDATE shopping_favorites SET household_id = $1 WHERE household_id IS NULL`,
      [defaultHouseholdId],
    );
    await pool.query(
      `ALTER TABLE shopping_favorites ALTER COLUMN household_id SET NOT NULL`,
    );
  } catch (e) {
    console.log(e);
  }

  // 6. Family Wall Notes
  await pool.query(`
    CREATE TABLE IF NOT EXISTS family_wall_notes (
      id uuid PRIMARY KEY,
      household_id uuid NOT NULL,
      content text NOT NULL,
      author_id text NOT NULL,
      color text NOT NULL,
      rotation real NOT NULL,
      image_url text,
      created_at timestamptz DEFAULT now()
    );
  `);
}

// ----------------------------------------------------------------------
// Shopping List Endpoints
// ----------------------------------------------------------------------

// GET /api/shopping
app.get("/api/shopping", authMiddleware, async (req, res) => {
  try {
    const householdId = req.user?.householdId;
    const result = await pool.query(
      "SELECT * FROM shopping_items WHERE household_id = $1 ORDER BY created_at DESC",
      [householdId],
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error al obtener lista de compras:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// POST /api/shopping (Add item)
app.post("/api/shopping", authMiddleware, async (req, res) => {
  const { name, category, quantity, notes } = req.body;
  if (!name || !category) {
    return res.status(400).json({ message: "Faltan datos" });
  }

  const householdId = req.user?.householdId;
  if (!householdId) return res.status(401).json({ message: "No autorizado" });

  try {
    // 1. Insert item
    const newItem = await pool.query(
      "INSERT INTO shopping_items (name, category, quantity, notes, household_id) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [name, category, quantity || 1, notes || null, householdId],
    );

    // 2. Update/Insert favorite
    // Check if exists (case insensitive for name)
    const favRes = await pool.query(
      "SELECT * FROM shopping_favorites WHERE lower(name) = lower($1) AND household_id = $2",
      [name, householdId],
    );

    if (favRes.rowCount && favRes.rowCount > 0) {
      // Update
      await pool.query(
        "UPDATE shopping_favorites SET usage_count = usage_count + 1, last_quantity = $1 WHERE id = $2",
        [quantity || 1, favRes.rows[0].id],
      );
    } else {
      // Insert
      await pool.query(
        "INSERT INTO shopping_favorites (name, category, last_quantity, household_id) VALUES ($1, $2, $3, $4)",
        [name, category, quantity || 1, householdId],
      );
    }

    res.json(newItem.rows[0]);
  } catch (err) {
    console.error("Error al añadir item:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// PUT /api/shopping/:id (Update item)
app.put("/api/shopping/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { completed, quantity, name, category, notes } = req.body;
  const householdId = req.user?.householdId;

  try {
    // Dynamic update
    // We can just update specific fields if provided
    // For simplicity, let's assuming we principally toggle completed or change quantity
    let query = "UPDATE shopping_items SET ";
    const params = [];
    let idx = 1;

    if (typeof completed === "boolean") {
      query += `completed = $${idx++}, `;
      params.push(completed);
    }
    if (quantity !== undefined) {
      query += `quantity = $${idx++}, `;
      params.push(quantity);
    }
    if (name !== undefined) {
      query += `name = $${idx++}, `;
      params.push(name);
    }
    if (category !== undefined) {
      query += `category = $${idx++}, `;
      params.push(category);
    }
    if (notes !== undefined) {
      query += `notes = $${idx++}, `;
      params.push(notes);
    }

    // Remove last comma
    query = query.slice(0, -2);
    query += ` WHERE id = $${idx++} AND household_id = $${idx} RETURNING *`;
    params.push(id);
    params.push(householdId);

    const result = await pool.query(query, params);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Item no encontrado" });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Error actualizando item:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// DELETE /api/shopping/:id (Remove item)
app.delete("/api/shopping/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const householdId = req.user?.householdId;
  try {
    await pool.query(
      "DELETE FROM shopping_items WHERE id = $1 AND household_id = $2",
      [id, householdId],
    );
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error("Error borrando item:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// GET /api/shopping/favorites
app.get("/api/shopping/favorites", authMiddleware, async (req, res) => {
  const householdId = req.user?.householdId;
  try {
    const result = await pool.query(
      "SELECT * FROM shopping_favorites WHERE household_id = $1 ORDER BY usage_count DESC",
      [householdId],
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error obteniendo favoritos:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// DELETE /api/shopping/favorites/:id
app.delete("/api/shopping/favorites/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const householdId = req.user?.householdId;
  try {
    await pool.query(
      "DELETE FROM shopping_favorites WHERE id = $1 AND household_id = $2",
      [id, householdId],
    );
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error("Error borrando favorito:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// ----------------------------------------------------------------------
// Family Wall Endpoints
// ----------------------------------------------------------------------

// GET /api/family-wall
app.get("/api/family-wall", authMiddleware, async (req, res) => {
  try {
    const householdId = req.user?.householdId;
    const result = await pool.query(
      "SELECT * FROM family_wall_notes WHERE household_id = $1 ORDER BY created_at DESC",
      [householdId],
    );

    // Convert snake_case to camelCase for frontend
    const notes = result.rows.map((row: any) => ({
      id: row.id,
      content: row.content,
      authorId: row.author_id,
      color: row.color,
      rotation: row.rotation,
      imageUrl: row.image_url,
      createdAt: new Date(row.created_at).getTime(),
    }));

    res.json(notes);
  } catch (err) {
    console.error("Error getting family wall notes:", err);
    res.status(500).json({ message: "Error interno" });
  }
});

// POST /api/family-wall
app.post("/api/family-wall", authMiddleware, async (req, res) => {
  const { content, authorId, color, rotation, imageUrl } = req.body;

  if (!content && !imageUrl) {
    return res.status(400).json({ message: "Content or Image required" });
  }

  const householdId = req.user?.householdId;
  const id = randomUUID();

  try {
    const result = await pool.query(
      `INSERT INTO family_wall_notes (id, household_id, content, author_id, color, rotation, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [id, householdId, content || "", authorId, color, rotation, imageUrl],
    );

    const row = result.rows[0];
    res.status(201).json({
      id: row.id,
      content: row.content,
      authorId: row.author_id,
      color: row.color,
      rotation: row.rotation,
      imageUrl: row.image_url,
      createdAt: new Date(row.created_at).getTime(),
    });
  } catch (err) {
    console.error("Error creating note:", err);
    res.status(500).json({ message: "Error creando nota" });
  }
});

// DELETE /api/family-wall/:id
app.delete("/api/family-wall/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const householdId = req.user?.householdId;
  try {
    await pool.query(
      "DELETE FROM family_wall_notes WHERE id = $1 AND household_id = $2",
      [id, householdId],
    );
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error("Error deleting note:", err);
    res.status(500).json({ message: "Error eliminando nota" });
  }
});

// PUT /api/family-wall/:id
app.put("/api/family-wall/:id", authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { content } = req.body;
  const householdId = req.user?.householdId;
  try {
    const result = await pool.query(
      "UPDATE family_wall_notes SET content = $1 WHERE id = $2 AND household_id = $3 RETURNING *",
      [content, id, householdId],
    );
    if (result.rowCount === 0)
      return res.status(404).json({ message: "Not found" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Error updating note:", err);
    res.status(500).json({ message: "Error actualizando nota" });
  }
});

// Texto del aviso según los minutos que faltan (negativo = ya ha empezado)
function formatNotificationBody(minutesLeft: number): string {
  if (minutesLeft === 0) return "¡Comienza ahora!";

  const total = Math.abs(minutesLeft);
  let amount = total;
  let unit = ["minuto", "minutos"];
  if (total % 10080 === 0) {
    amount = total / 10080;
    unit = ["semana", "semanas"];
  } else if (total % 1440 === 0) {
    amount = total / 1440;
    unit = ["día", "días"];
  } else if (total % 60 === 0) {
    amount = total / 60;
    unit = ["hora", "horas"];
  }

  const timeText = `${amount} ${amount === 1 ? unit[0] : unit[1]}`;
  return minutesLeft > 0 ? `Comienza en ${timeText}` : `Comenzó hace ${timeText}`;
}

// Notification Checker Function (used by scheduler and cron job)
async function checkAndSendNotifications(): Promise<{
  sent: number;
  errors: number;
}> {
  let sentCount = 0;
  let errorCount = 0;

  try {
    const now = new Date();
    
    // Refresh cache only if dirty or cache doesn't exist
    if (tasksDirty || !cachedNotificationTasks) {
      const todayStr = now.toISOString().slice(0, 10);
      // Se limpia antes de consultar: si una tarea cambia durante la consulta,
      // el flag vuelve a true y se recarga en la siguiente pasada.
      tasksDirty = false;
      try {
        const result = await pool.query(
          `
        SELECT * FROM tasks 
        WHERE date >= $1 
        AND notification_time IS NOT NULL 
        AND time_label IS NOT NULL
        AND (notification_sent IS NULL OR notification_sent = false)
      `,
          [todayStr],
        );
        cachedNotificationTasks = result.rows;
      } catch (err) {
        tasksDirty = true;
        throw err;
      }
      console.log(`Loaded scheduled notifications from DB into memory. Count: ${cachedNotificationTasks?.length ?? 0}`);
    }

    const tasksToProcess = [...(cachedNotificationTasks ?? [])];

    for (const task of tasksToProcess) {
      const [hours, minutes] = task.time_label.split(":").map(Number);

      // Construct target date in Europe/Madrid timezone
      let dateStr = "";
      if (task.date instanceof Date) {
        const y = task.date.getFullYear();
        const m = String(task.date.getMonth() + 1).padStart(2, "0");
        const d = String(task.date.getDate()).padStart(2, "0");
        dateStr = `${y}-${m}-${d}`;
      } else {
        dateStr = task.date;
      }

      // Create date in Europe/Madrid timezone (CET/CEST)
      // Parse the date components
      const [year, month, day] = dateStr.split("-").map(Number);

      // Create a date in UTC, then adjust for CET timezone
      const utcDate = new Date(
        Date.UTC(year, month - 1, day, hours, minutes, 0),
      );

      // Get the correct timezone offset (60 or 120 minutes) based on DST
      const cetOffsetMinutes = getCETOffset(utcDate);
      const targetDate = new Date(utcDate.getTime() - cetOffsetMinutes * 60000);

      // Subtract notification time
      const notifyTime = new Date(
        targetDate.getTime() - task.notification_time * 60000,
      );

      const diff = now.getTime() - notifyTime.getTime();

      if (diff >= 0 && diff < NOTIFICATION_GRACE_MS) {
        const householdId = task.household_id; // Now dynamic!
        if (!householdId) {
          console.error("Task missing household_id", task.id);
          continue;
        }

        // Reserva atómica antes de enviar: evita duplicados si coinciden dos
        // comprobaciones o si falla algo a mitad del envío.
        const claim = await pool.query(
          `UPDATE tasks SET notification_sent = true
           WHERE id = $1 AND notification_sent IS NOT TRUE`,
          [task.id],
        );
        cachedNotificationTasks = (cachedNotificationTasks ?? []).filter(
          (t) => t.id !== task.id,
        );
        if (claim.rowCount === 0) continue;

        console.log(`Sending notification for task: ${task.title}`);

        const assignees = task.assignees;
        const assigneeIds = assignees.map((a: any) => a.id);

        /**
         * Logic update: check if any of the assigneeIds are present in the subscription's family_member_ids
         * using the Postgres overlap operator '&&' or checking if 'family_member_ids' contains any of the assigneeIds.
         *
         * Also fallback for older records: OR family_member_id = ANY($2)
         */
        const subsRes = await pool.query(
          `
          SELECT * FROM push_subscriptions 
          WHERE household_id = $1 
          AND is_active = true
          AND (
            family_member_ids && $2::text[] 
            OR 
            family_member_id = ANY($2::text[])
          );
        `,
          [householdId, assigneeIds],
        );

        for (const sub of subsRes.rows) {
          // Con antelaciones de un día o más, unos minutos de retraso no importan
          const minutesLeft =
            task.notification_time >= 1440
              ? task.notification_time
              : task.notification_time - Math.floor(diff / 60000);
          const bodyText = formatNotificationBody(minutesLeft);

          const payload = {
            title: `${task.title}`,
            body: bodyText,
            url: "/",
            icon: "/icon-192x192.png",
          };

          // Construct subscription object expected by web-push
          const pushSub = {
            endpoint: sub.endpoint,
            keys: sub.keys,
          };

          const success = await sendNotification(pushSub, payload);
          if (success) {
            sentCount++;
            // Update last_used_at to track when subscription was last used
            await pool.query(
              "UPDATE push_subscriptions SET last_used_at = now() WHERE endpoint = $1",
              [sub.endpoint],
            );
          } else {
            errorCount++;
          }
        }
      }
    }
  } catch (err) {
    console.error("Notification check error:", err);
    errorCount++;
  }

  return { sent: sentCount, errors: errorCount };
}

initDb()
  .then(() => {
    const PORT = process.env.PORT ?? 4000;
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);

      // Start Scheduler

      // Start Scheduler (backup for when cron jobs work)
      setInterval(async () => {
        await checkAndSendNotifications();
      }, 30000); // Check every 30 seconds
    });

    // GET todas las tareas
    app.get("/api/tasks", authMiddleware, async (req, res) => {
      try {
        const householdId = req.user?.householdId;
        const memberId = req.user?.memberId ?? null;

        // Si hay memberId en el token, filtramos tareas privadas ajenas en SQL.
        // Si no hay memberId (sesión de hogar sin perfil), solo se devuelven públicas.
        const result = await pool.query(
          `
      SELECT id, title, date, end_date, time_label, end_time, priority, recurrence, description, assignees, series_id, days_of_week, duration_weeks, notification_time, color, is_completed, created_by, created_at, recurrence_interval, recurrence_end_date, recurrence_count, is_private, created_by_member_id
      FROM tasks
      WHERE household_id = $1
        AND (
          COALESCE(is_private, false) = false
          OR created_by_member_id = $2
        )
      ORDER BY date, time_label NULLS FIRST, title;
    `,
          [householdId, memberId],
        );

        const rows = result.rows as any[];

        const tasks: Task[] = rows.map((row) => ({
          id: row.id as string,
          title: row.title as string,
          date: row.date as string, // "YYYY-MM-DD"
          endDate: (row.end_date ?? undefined) as string | undefined,
          timeLabel: (row.time_label ?? undefined) as string | undefined,
          endTime: (row.end_time ?? undefined) as string | undefined,
          priority: row.priority as Priority,
          recurrence: (row.recurrence ?? undefined) as Recurrence | undefined,
          description: (row.description ?? undefined) as string | undefined,
          assignees: row.assignees as Assignee[],
          seriesId: (row.series_id ?? undefined) as string | undefined,
          daysOfWeek: (row.days_of_week ?? undefined) as number[] | undefined,
          durationWeeks: (row.duration_weeks ?? undefined) as
            | number
            | undefined,
          notificationTime: (row.notification_time ?? undefined) as
            | number
            | undefined,
          color: (row.color ?? undefined) as string | undefined,
          isCompleted: (row.is_completed ?? undefined) as boolean | undefined,
          createdBy: (row.created_by ?? undefined) as string | undefined,
          createdAt: (row.created_at ?? undefined) as string | undefined,
          recurrenceInterval: (row.recurrence_interval ?? undefined) as number | undefined,
          recurrenceEndDate: (row.recurrence_end_date ?? undefined) as string | undefined,
          recurrenceCount: (row.recurrence_count ?? undefined) as number | undefined,
          isPrivate: (row.is_private ?? false) as boolean,
          createdByMemberId: (row.created_by_member_id ?? undefined) as string | undefined,
        }));

        res.json(tasks);
      } catch (err) {
        console.error("Error en GET /api/tasks", err);
        res.status(500).json({ message: "Error interno" });
      }
    });

    // POST seleccionar perfil de miembro — emite un member-aware token
    app.post("/api/auth/member", authMiddleware, async (req, res) => {
      const { memberId } = req.body;
      const householdId = req.user?.householdId;

      if (!memberId || !householdId) {
        return res.status(400).json({ message: "memberId requerido" });
      }

      try {
        const memberRes = await pool.query(
          "SELECT id, name, color FROM family_members WHERE id = $1 AND household_id = $2",
          [memberId, householdId],
        );

        if ((memberRes.rowCount ?? 0) === 0) {
          return res.status(400).json({ message: "Miembro no válido" });
        }

        const member = memberRes.rows[0];

        const memberToken = jwt.sign(
          {
            householdId,
            name: req.user!.name,
            role: "family",
            memberId: member.id,
            memberName: member.name,
          },
          JWT_SECRET,
          { expiresIn: "30d" },
        );

        return res.json({
          memberToken,
          memberId: member.id,
          memberName: member.name,
          memberColor: member.color,
        });
      } catch (err) {
        console.error("Error en POST /api/auth/member", err);
        return res.status(500).json({ message: "Error interno" });
      }
    });


    // GET count of instances in a series
    app.get(
      "/api/tasks/series/:seriesId/count",
      authMiddleware,
      async (req, res) => {
        try {
          const { seriesId } = req.params;
          const householdId = req.user?.householdId;

          const result = await pool.query(
            `SELECT COUNT(*) as count 
           FROM tasks 
           WHERE series_id = $1 AND household_id = $2`,
            [seriesId, householdId],
          );

          const count = parseInt(result.rows[0].count, 10);
          res.json({ count });
        } catch (err) {
          console.error("Error counting series instances:", err);
          res.status(500).json({ message: "Error interno" });
        }
      },
    );

    // POST crear tarea(s)
    app.post("/api/tasks", authMiddleware, async (req, res) => {
      const {
        title,
        date,
        endDate,
        time,
        endTime,
        assigneeId,
        priority,
        recurrence,
        description,
        daysOfWeek,
        durationWeeks,
        notificationTime,
        color,
        createdBy,
        isPrivate,
      } = req.body as {
        title?: string;
        date?: string;
        endDate?: string;
        time?: string;
        endTime?: string;
        assigneeId?: string;
        priority?: Priority;
        recurrence?: Recurrence;
        description?: string;
        daysOfWeek?: number[];
        durationWeeks?: number;
        seriesId?: string;
        notificationTime?: number;
        color?: string;
        createdBy?: string;
        createdAt?: string;
        isPrivate?: boolean;
      };
      const createdByMemberId = req.user?.memberId ?? null;

      const householdId = req.user?.householdId;
      if (!householdId)
        return res.status(401).json({ message: "No autorizado" });

      if (!title || !date || !assigneeId || !priority || !recurrence) {
        return res.status(400).json({ message: "Faltan campos obligatorios" });
      }

      // Validate Assignee against DB
      const memberRes = await pool.query(
        "SELECT id, name, color FROM family_members WHERE id = $1 AND household_id = $2",
        [assigneeId, householdId],
      );

      // Handle legacy "familia" or "todos" if needed, but for now strict check:
      if (memberRes.rowCount === 0) {
        return res
          .status(400)
          .json({ message: "Miembro de familia no válido" });
      }
      const member = memberRes.rows[0];

      const base: Omit<Task, "id"> = {
        title: title.trim(),
        date,
        endDate,
        timeLabel: time || undefined,
        endTime: endTime || undefined,
        priority,
        assignees: [member],
        recurrence,
        description: description?.trim() || undefined,
        seriesId: recurrence !== "NONE" ? randomUUID() : undefined,
        daysOfWeek,
        durationWeeks,
        notificationTime,
        color,
        createdBy: req.body.createdBy,
        recurrenceInterval: (req.body as any).recurrenceInterval,
        recurrenceEndDate: (req.body as any).recurrenceEndDate,
        recurrenceCount: (req.body as any).recurrenceCount,
      };

      const tasksToAdd: Task[] = [];

      let eventDurationDays = 0;
      if (endDate && endDate > date) {
        const d1 = new Date(date);
        const d2 = new Date(endDate);
        d1.setHours(0,0,0,0);
        d2.setHours(0,0,0,0);
        eventDurationDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
      }

      // 1. RANGO DE FECHAS (Prioridad especial: llena todos los días entre start/end independiente de recurrencia)
      if ((!recurrence || recurrence === "NONE") && endDate && endDate > date) {
        const start = new Date(date);
        const end = new Date(endDate);
        const diffTime = Math.abs(end.getTime() - start.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const rangeSeriesId = base.seriesId || randomUUID();

        for (let i = 0; i <= diffDays; i++) {
          tasksToAdd.push({
            ...base,
            id: randomUUID(),
            date: addDays(date, i),
            endDate: undefined,
            seriesId: rangeSeriesId,
            recurrence: "NONE",
          });
        }
      }
      // 2. RECURRENCIA (DAILY, WEEKLY, MONTHLY, YEARLY, CUSTOM_WEEKLY)
      else {
        if (recurrence && recurrence !== "NONE") {
          const interval = (req.body as any).recurrenceInterval || 1;
          const limitDateStr = (req.body as any).recurrenceEndDate;
          const limitCount = (req.body as any).recurrenceCount;

          // DEBUG: Log recurrence parameters
          console.log("🔍 Recurrence Debug:", {
            recurrence,
            daysOfWeek,
            interval,
            limitDateStr,
            limitCount,
            startDate: date,
          });

          // SPECIAL CASE: WEEKLY/CUSTOM_WEEKLY with specific days
          if (
            (recurrence === "CUSTOM_WEEKLY" || recurrence === "WEEKLY") &&
            Array.isArray(daysOfWeek) &&
            daysOfWeek.length > 0
          ) {
            // Handle weekly recurrence with specific days of the week
            let weekIndex = 0;
            let totalEvents = 0;

            // For weekly with specific days, limitCount means "number of weeks"
            const MAX_WEEKS = limitCount || 52;

            // Parse date manually to avoid timezone issues
            const [year, month, day] = date.split("-").map(Number);
            const anchor = new Date(year, month - 1, day, 12, 0, 0, 0); // Use noon to avoid DST issues

            // Get ISO day of week (1=Monday, 7=Sunday)
            // JavaScript getDay() returns 0=Sunday, 1=Monday, ..., 6=Saturday
            // We need to convert to ISO: Monday=1, Sunday=7
            const jsDay = anchor.getDay(); // 0-6
            const isoDay = jsDay === 0 ? 7 : jsDay; // Convert Sunday from 0 to 7

            // Smart start week logic:
            // - If any selected day is >= today's day of week, start from current week
            // - Otherwise, start from next week
            const hasUpcomingDayThisWeek = daysOfWeek.some((d) => d >= isoDay);

            let mondayOfStartWeek: Date;
            if (hasUpcomingDayThisWeek) {
              // Start from current week's Monday
              const daysToMonday = isoDay - 1;
              mondayOfStartWeek = new Date(anchor);
              mondayOfStartWeek.setDate(
                mondayOfStartWeek.getDate() - daysToMonday,
              );
            } else {
              // Start from next week's Monday
              const daysUntilNextMonday = isoDay === 1 ? 7 : (8 - isoDay) % 7;
              mondayOfStartWeek = new Date(anchor);
              mondayOfStartWeek.setDate(
                mondayOfStartWeek.getDate() + daysUntilNextMonday,
              );
            }

            console.log("🔍 Weekly with days - Start:", {
              creationDate: date,
              creationDayOfWeek: isoDay,
              selectedDays: daysOfWeek,
              hasUpcomingDayThisWeek,
              startMonday: mondayOfStartWeek.toISOString().slice(0, 10),
              maxWeeks: MAX_WEEKS,
              interval,
            });

            while (weekIndex < MAX_WEEKS) {
              // Calculate Monday of current week iteration
              const thisWeekMonday = new Date(mondayOfStartWeek);
              thisWeekMonday.setDate(
                thisWeekMonday.getDate() + weekIndex * interval * 7,
              );
              thisWeekMonday.setHours(0, 0, 0, 0);

              // Check if we've exceeded the end date limit
              if (limitDateStr) {
                const limitDate = new Date(limitDateStr);
                limitDate.setHours(23, 59, 59, 999);
                if (thisWeekMonday.getTime() > limitDate.getTime()) break;
              }

              // Legacy durationWeeks support
              const durationWeeks = (req.body as any).durationWeeks;
              if (
                !limitDateStr &&
                !limitCount &&
                durationWeeks &&
                weekIndex >= durationWeeks
              )
                break;

              console.log(
                `  Week ${weekIndex}: Monday = ${thisWeekMonday.toISOString().slice(0, 10)}`,
              );

              // Generate tasks for each selected day of this week
              for (const weekday of daysOfWeek) {
                const targetDayDate = new Date(thisWeekMonday);
                // weekday is 1-7 where 1=Monday, 7=Sunday
                targetDayDate.setDate(targetDayDate.getDate() + (weekday - 1));

                // Check end date limit
                if (limitDateStr) {
                  const [limitYear, limitMonth, limitDay] = limitDateStr
                    .split("-")
                    .map(Number);
                  const limitDate = new Date(
                    limitYear,
                    limitMonth - 1,
                    limitDay,
                    23,
                    59,
                    59,
                    999,
                  );
                  if (targetDayDate.getTime() > limitDate.getTime()) continue;
                }

                // Format date as YYYY-MM-DD using local date components
                const taskYear = targetDayDate.getFullYear();
                const taskMonth = String(targetDayDate.getMonth() + 1).padStart(
                  2,
                  "0",
                );
                const taskDay = String(targetDayDate.getDate()).padStart(
                  2,
                  "0",
                );
                const taskDateStr = `${taskYear}-${taskMonth}-${taskDay}`;

                const newEndDate = eventDurationDays > 0 ? addDays(taskDateStr, eventDurationDays) : undefined;
                tasksToAdd.push({
                  ...base,
                  id: randomUUID(),
                  date: taskDateStr,
                  endDate: newEndDate || base.endDate,
                });
                totalEvents++;
              }

              weekIndex++;

              // Safety break
              if (weekIndex > 500) break;
            }

            console.log(
              `✅ Weekly with days: Created ${tasksToAdd.length} tasks across ${weekIndex} weeks`,
            );
          }
          // SIMPLE RECURRENCES: DAILY, MONTHLY, YEARLY, plain WEEKLY (no specific days)
          else {
            let currentDate = new Date(date);
            let count = 0;

            // Safety limits
            const MAX_YEARS = 3;
            const absoluteMaxDate = new Date(currentDate);
            absoluteMaxDate.setFullYear(
              absoluteMaxDate.getFullYear() + MAX_YEARS,
            );

            // Helper to check stop condition
            const shouldContinue = (d: Date, c: number) => {
              if (limitDateStr && d > new Date(limitDateStr)) return false;
              if (limitCount && c >= limitCount) return false;
              if (!limitDateStr && !limitCount) {
                // Default limits when no end condition specified
                if (recurrence === "DAILY" && c >= 30) return false; // 30 days
                if (recurrence === "WEEKLY" && c >= 12) return false; // 12 weeks
                if (recurrence === "MONTHLY" && c >= 12) return false; // 12 months
                if (recurrence === "YEARLY" && c >= 3) return false; // 3 years
              }
              if (d > absoluteMaxDate) return false;
              return true;
            };

            while (shouldContinue(currentDate, count)) {
              // Add current instance
              const currentStr = currentDate.toISOString().slice(0, 10);
              const newEndDate = eventDurationDays > 0 ? addDays(currentStr, eventDurationDays) : undefined;
              tasksToAdd.push({
                ...base,
                id: randomUUID(),
                date: currentStr,
                endDate: newEndDate || base.endDate,
              });
              count++;

              // Calculate next date based on recurrence type
              const nextDate = new Date(currentDate);

              if (recurrence === "DAILY") {
                nextDate.setDate(nextDate.getDate() + interval);
              } else if (recurrence === "WEEKLY") {
                nextDate.setDate(nextDate.getDate() + interval * 7);
              } else if (recurrence === "MONTHLY") {
                nextDate.setMonth(nextDate.getMonth() + interval);
              } else if (recurrence === "YEARLY") {
                nextDate.setFullYear(nextDate.getFullYear() + interval);
              }

              currentDate = nextDate;

              // Check condition again after increment
              if (!shouldContinue(currentDate, count)) break;
            }
          }
        } else {
          // No recurrence, just add single task
          tasksToAdd.push({ ...base, id: randomUUID() });
        }
      }

      try {
        const insertPromises = tasksToAdd.map((t: any) =>
          pool.query(
            `
        INSERT INTO tasks (id, household_id, title, date, end_date, time_label, end_time, priority, recurrence, description, assignees, series_id, days_of_week, duration_weeks, notification_time, color, created_by, recurrence_interval, recurrence_end_date, recurrence_count, is_private, created_by_member_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
      `,
            [
              t.id,
              householdId,
              t.title,
              t.date,
              t.endDate ?? null,
              t.timeLabel ?? null,
              t.endTime ?? null,
              t.priority,
              t.recurrence ?? null,
              t.description ?? null,
              JSON.stringify(t.assignees),
              t.seriesId ?? null,
              t.daysOfWeek ?? null,
              t.durationWeeks ?? null,
              t.notificationTime ?? null,
              t.color ?? null,
              t.createdBy || req.user?.name,
              t.recurrenceInterval ?? 1,
              t.recurrenceEndDate ?? null,
              t.recurrenceCount ?? null,
              isPrivate ?? false,
              createdByMemberId,
            ],
          ),
        );

        await Promise.all(insertPromises);

        // Attach isPrivate and createdByMemberId to the returned tasks
        const tasksWithPrivacy = tasksToAdd.map((t: any) => ({
          ...t,
          isPrivate: isPrivate ?? false,
          createdByMemberId: createdByMemberId ?? undefined,
        }));

        res.status(201).json(tasksWithPrivacy);
      } catch (err) {
        console.error("Error en POST /api/tasks", err);
        res.status(500).json({ message: "Error interno" });
      } finally {
        tasksDirty = true; // tras escribir, aunque falle a medias
      }
    });

    // PUT actualizar tarea
    app.put("/api/tasks/:id", authMiddleware, async (req, res) => {
      const { id } = req.params;
      const { updateAll } = req.query;
      const householdId = req.user?.householdId;
      if (!householdId) return res.status(401).json({ message: "No autorizado" });
      const {
        title,
        date,
        endDate,
        time,
        endTime,
        assigneeId,
        priority,
        recurrence,
        description,
        daysOfWeek,
        durationWeeks,
        notificationTime,
        color,
        isCompleted,
        createdBy,
        createdAt,
        isPrivate,
      } = req.body as {
        title?: string;
        date?: string;
        endDate?: string;
        time?: string;
        endTime?: string;
        assigneeId?: string;
        priority?: Priority;
        recurrence?: Recurrence;
        description?: string;
        daysOfWeek?: number[];
        durationWeeks?: number;
        notificationTime?: number;
        color?: string;
        isCompleted?: boolean;
        createdBy?: string;
        createdAt?: string;
        isPrivate?: boolean;
      };

      if (!title || !date || !assigneeId || !priority) {
        return res.status(400).json({ message: "Faltan campos obligatorios" });
      }

      // Validate Assignee against DB
      const memberRes = await pool.query(
        "SELECT id, name, color FROM family_members WHERE id = $1 AND household_id = $2",
        [assigneeId, householdId],
      );
      if (memberRes.rowCount === 0) {
        return res
          .status(400)
          .json({ message: "Miembro de familia no válido" });
      }
      const member = memberRes.rows[0];

      try {
        console.log("PUT /api/tasks/:id - Received isCompleted:", isCompleted);
        console.log("PUT /api/tasks/:id - Full body:", req.body);

        // SERIES UPDATE
        if (updateAll === "true") {
          const taskRes = await pool.query(
            "SELECT series_id, is_private, created_by_member_id FROM tasks WHERE id = $1 AND household_id = $2",
            [id, householdId],
          );
          if ((taskRes.rowCount ?? 0) === 0) {
            return res.status(404).json({ message: "Tarea no encontrada" });
          }
          if (taskRes.rows[0].series_id) {
            const seriesId = taskRes.rows[0].series_id;

            // Conservar la privacidad: las tareas se borran y se recrean
            const seriesIsPrivate: boolean =
              isPrivate ?? taskRes.rows[0].is_private ?? false;
            // Una tarea privada sin creador no la vería nadie
            const seriesCreatorId: string | null =
              taskRes.rows[0].created_by_member_id ??
              (seriesIsPrivate ? (req.user?.memberId ?? null) : null);

            // 1. Delete old series
            const deleted = await pool.query(
              `DELETE FROM tasks WHERE series_id = $1 AND household_id = $2
               RETURNING date, time_label, notification_time, notification_sent`,
              [seriesId, householdId],
            );
            // Avisos ya enviados, para no repetirlos si no cambia su horario
            const notificationKey = (d: string, t: unknown, n: unknown) =>
              `${d}|${t ?? ""}|${n ?? ""}`;
            const alreadySent = new Set(
              deleted.rows
                .filter((row) => row.notification_sent)
                .map((row) =>
                  notificationKey(row.date, row.time_label, row.notification_time),
                ),
            );

            // 2. Generate new tasks
            const base: Omit<Task, "id"> = {
              title: title.trim(),
              date,
              endDate,
              timeLabel: time || undefined,
              endTime: endTime || undefined,
              priority,
              assignees: [member],
              recurrence,
              description: description?.trim() || undefined,
              seriesId, // Keep same series ID
              daysOfWeek,
              durationWeeks,
              notificationTime,
              color,
              createdBy,
              createdAt,
              recurrenceInterval: (req.body as any).recurrenceInterval,
              recurrenceEndDate: (req.body as any).recurrenceEndDate,
              recurrenceCount: (req.body as any).recurrenceCount,
              isPrivate: seriesIsPrivate,
              createdByMemberId: seriesCreatorId ?? undefined,
            };

            const tasksToAdd: Task[] = [];

            let eventDurationDays = 0;
            if (endDate && endDate > date) {
              const d1 = new Date(date);
              const d2 = new Date(endDate);
              d1.setHours(0,0,0,0);
              d2.setHours(0,0,0,0);
              eventDurationDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
            }

      // 1. RANGO DE FECHAS (Prioridad especial: llena todos los días entre start/end independiente de recurrencia)
            if ((!recurrence || recurrence === "NONE") && endDate && endDate > date) {
              const start = new Date(date);
              const end = new Date(endDate);
              const diffTime = Math.abs(end.getTime() - start.getTime());
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
              const rangeSeriesId = base.seriesId || randomUUID();

              for (let i = 0; i <= diffDays; i++) {
                tasksToAdd.push({
                  ...base,
                  id: randomUUID(),
                  date: addDays(date, i),
                  endDate: undefined,
                  seriesId: rangeSeriesId,
                  recurrence: "NONE",
                });
              }
            }
            // 2. RECURRENCIA (DAILY, WEEKLY, MONTHLY, YEARLY, CUSTOM_WEEKLY)
            else {
              if (recurrence && recurrence !== "NONE") {
                const interval = (req.body as any).recurrenceInterval || 1;
                const limitDateStr = (req.body as any).recurrenceEndDate;
                const limitCount = (req.body as any).recurrenceCount;

                // SPECIAL CASE: WEEKLY/CUSTOM_WEEKLY with specific days
                if (
                  (recurrence === "CUSTOM_WEEKLY" || recurrence === "WEEKLY") &&
                  Array.isArray(daysOfWeek) &&
                  daysOfWeek.length > 0
                ) {
                  let weekIndex = 0;
                  let totalEvents = 0;
                  const MAX_WEEKS = limitCount || 52;
                  const [year, month, day] = date.split("-").map(Number);
                  const anchor = new Date(year, month - 1, day, 12, 0, 0, 0);
                  const jsDay = anchor.getDay();
                  const isoDay = jsDay === 0 ? 7 : jsDay;
                  const hasUpcomingDayThisWeek = daysOfWeek.some((d) => d >= isoDay);

                  let mondayOfStartWeek: Date;
                  if (hasUpcomingDayThisWeek) {
                    const daysToMonday = isoDay - 1;
                    mondayOfStartWeek = new Date(anchor);
                    mondayOfStartWeek.setDate(mondayOfStartWeek.getDate() - daysToMonday);
                  } else {
                    const daysUntilNextMonday = isoDay === 1 ? 7 : (8 - isoDay) % 7;
                    mondayOfStartWeek = new Date(anchor);
                    mondayOfStartWeek.setDate(mondayOfStartWeek.getDate() + daysUntilNextMonday);
                  }

                  while (weekIndex < MAX_WEEKS) {
                    const thisWeekMonday = new Date(mondayOfStartWeek);
                    thisWeekMonday.setDate(thisWeekMonday.getDate() + weekIndex * interval * 7);
                    thisWeekMonday.setHours(0, 0, 0, 0);

                    if (limitDateStr) {
                      const limitDate = new Date(limitDateStr);
                      limitDate.setHours(23, 59, 59, 999);
                      if (thisWeekMonday.getTime() > limitDate.getTime()) break;
                    }

                    const durationWeeks = (req.body as any).durationWeeks;
                    if (!limitDateStr && !limitCount && durationWeeks && weekIndex >= durationWeeks) break;

                    for (const weekday of daysOfWeek) {
                      const targetDayDate = new Date(thisWeekMonday);
                      targetDayDate.setDate(targetDayDate.getDate() + (weekday - 1));

                      if (limitDateStr) {
                        const [limitYear, limitMonth, limitDay] = limitDateStr.split("-").map(Number);
                        const limitDate = new Date(limitYear, limitMonth - 1, limitDay, 23, 59, 59, 999);
                        if (targetDayDate.getTime() > limitDate.getTime()) continue;
                      }

                      const taskYear = targetDayDate.getFullYear();
                      const taskMonth = String(targetDayDate.getMonth() + 1).padStart(2, "0");
                      const taskDay = String(targetDayDate.getDate()).padStart(2, "0");
                      const taskDateStr = `${taskYear}-${taskMonth}-${taskDay}`;

                      const newEndDate = eventDurationDays > 0 ? addDays(taskDateStr, eventDurationDays) : undefined;
                      tasksToAdd.push({ ...base, id: randomUUID(), date: taskDateStr, endDate: newEndDate || base.endDate });
                      totalEvents++;
                    }

                    weekIndex++;
                    if (weekIndex > 500) break;
                  }
                }
                // SIMPLE RECURRENCES: DAILY, MONTHLY, YEARLY, plain WEEKLY (no specific days)
                else {
                  let currentDate = new Date(date);
                  let count = 0;
                  const MAX_YEARS = 3;
                  const absoluteMaxDate = new Date(currentDate);
                  absoluteMaxDate.setFullYear(absoluteMaxDate.getFullYear() + MAX_YEARS);

                  const shouldContinue = (d: Date, c: number) => {
                    if (limitDateStr && d > new Date(limitDateStr)) return false;
                    if (limitCount && c >= limitCount) return false;
                    if (!limitDateStr && !limitCount) {
                      if (recurrence === "DAILY" && c >= 30) return false;
                      if (recurrence === "WEEKLY" && c >= 12) return false;
                      if (recurrence === "MONTHLY" && c >= 12) return false;
                      if (recurrence === "YEARLY" && c >= 3) return false;
                    }
                    if (d > absoluteMaxDate) return false;
                    return true;
                  };

                  while (shouldContinue(currentDate, count)) {
                    const currentStr = currentDate.toISOString().slice(0, 10);
                    const newEndDate = eventDurationDays > 0 ? addDays(currentStr, eventDurationDays) : undefined;
                    tasksToAdd.push({ ...base, id: randomUUID(), date: currentStr, endDate: newEndDate || base.endDate });
                    count++;
                    const nextDate = new Date(currentDate);
                    if (recurrence === "DAILY") {
                      nextDate.setDate(nextDate.getDate() + interval);
                    } else if (recurrence === "WEEKLY") {
                      nextDate.setDate(nextDate.getDate() + interval * 7);
                    } else if (recurrence === "MONTHLY") {
                      nextDate.setMonth(nextDate.getMonth() + interval);
                    } else if (recurrence === "YEARLY") {
                      nextDate.setFullYear(nextDate.getFullYear() + interval);
                    }
                    currentDate = nextDate;
                    if (!shouldContinue(currentDate, count)) break;
                  }
                }
              } else {
                tasksToAdd.push({ ...base, id: randomUUID() });
              }
            }

            // Insert all
            const insertPromises = tasksToAdd.map((t: any) =>
              pool.query(
                `INSERT INTO tasks (id, household_id, title, date, end_date, time_label, end_time, priority, recurrence, description, assignees, series_id, days_of_week, duration_weeks, notification_time, color, created_by, recurrence_interval, recurrence_end_date, recurrence_count, created_at, notification_sent, is_private, created_by_member_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
                [
                  t.id,
                  householdId,
                  t.title,
                  t.date,
                  t.endDate ?? null,
                  t.timeLabel ?? null,
                  t.endTime ?? null,
                  t.priority,
                  t.recurrence ?? null,
                  t.description ?? null,
                  JSON.stringify(t.assignees),
                  t.seriesId ?? null,
                  t.daysOfWeek ?? null,
                  t.durationWeeks ?? null,
                  t.notificationTime ?? null,
                  t.color ?? null,
                  t.createdBy ?? null,
                  t.recurrenceInterval ?? 1,
                  t.recurrenceEndDate ?? null,
                  t.recurrenceCount ?? null,
                  t.createdAt ?? new Date(),
                  alreadySent.has(
                    notificationKey(t.date, t.timeLabel, t.notificationTime),
                  ),
                  seriesIsPrivate,
                  seriesCreatorId,
                ],
              ),
            );
            await Promise.all(insertPromises);

            return res.json(tasksToAdd[0]);
          }
          // sin series_id -> cae al SINGLE UPDATE
        }

        // SINGLE UPDATE
        const result = await pool.query(
          `
      UPDATE tasks
      SET title = $1, date = $2, end_date = $3, time_label = $4, end_time = $5, priority = $6, recurrence = $7, description = $8, assignees = $9, days_of_week = $10, duration_weeks = $11, notification_time = $12, color = $13, is_completed = COALESCE($14, is_completed), created_by = COALESCE($15, created_by), created_at = COALESCE($16, created_at),
          recurrence_interval = CASE WHEN $23::boolean THEN $19 ELSE recurrence_interval END,
          recurrence_end_date = CASE WHEN $23::boolean THEN $20 ELSE recurrence_end_date END,
          recurrence_count = CASE WHEN $23::boolean THEN $21 ELSE recurrence_count END,
          is_private = COALESCE($22, is_private),
          notification_sent = CASE
            WHEN date IS DISTINCT FROM $2
              OR time_label IS DISTINCT FROM $4
              OR notification_time IS DISTINCT FROM $12
            THEN false
            ELSE notification_sent
          END
      WHERE id = $17 AND household_id = $18
      RETURNING *
    `,
          [
            title.trim(),
            date,
            endDate || null,
            time || null,
            endTime || null,
            priority,
            recurrence || null,
            description?.trim() || null,
            JSON.stringify([member]),
            daysOfWeek ?? null,
            durationWeeks || null,
            notificationTime ?? null,
            color || null,
            isCompleted ?? null,
            createdBy ?? null,
            createdAt ?? null,
            id,
            householdId,
            (req.body as any).recurrenceInterval ?? null,
            (req.body as any).recurrenceEndDate ?? null,
            (req.body as any).recurrenceCount ?? null,
            isPrivate ?? null,
            // El formulario siempre envía el intervalo; marcar como hecha, no.
            // Sin él se conserva la repetición guardada.
            (req.body as any).recurrenceInterval !== undefined,
          ],
        );

        if (result.rowCount === 0) {
          return res.status(404).json({ message: "Tarea no encontrada" });
        }

        const row = result.rows[0];
        const updatedTask: Task = {
          id: row.id,
          title: row.title,
          date: row.date, // YYYY-MM-DD
          endDate: row.end_date ?? undefined,
          timeLabel: row.time_label ?? undefined,
          endTime: row.end_time ?? undefined,
          priority: row.priority as Priority,
          recurrence: row.recurrence ?? undefined,
          description: row.description ?? undefined,
          assignees: row.assignees as Assignee[],
          seriesId: row.series_id ?? undefined,
          daysOfWeek: row.days_of_week ?? undefined,
          durationWeeks: row.duration_weeks ?? undefined,
          notificationTime: row.notification_time ?? undefined,
          color: row.color ?? undefined,
          isCompleted: row.is_completed ?? undefined,
          createdBy: row.created_by ?? undefined,
          createdAt: row.created_at ?? undefined,
          recurrenceInterval: row.recurrence_interval ?? undefined,
          recurrenceEndDate: row.recurrence_end_date ?? undefined,
          recurrenceCount: row.recurrence_count ?? undefined,
          isPrivate: row.is_private ?? false,
          createdByMemberId: row.created_by_member_id ?? undefined,
        };

        res.json(updatedTask);
      } catch (err) {
        console.error("Error en PUT /api/tasks/:id", err);
        res.status(500).json({ message: "Error interno" });
      } finally {
        tasksDirty = true; // tras escribir, aunque falle a medias
      }
    });

    // DELETE
    app.delete("/api/tasks/:id", authMiddleware, async (req, res) => {
      const { id } = req.params;
      const { deleteAll } = req.query;
      const householdId = req.user?.householdId;

      try {
        if (deleteAll === "true") {
          // Get series_id first
          const taskRes = await pool.query(
            "SELECT series_id FROM tasks WHERE id = $1 AND household_id = $2",
            [id, householdId],
          );
          if ((taskRes.rowCount ?? 0) > 0 && taskRes.rows[0].series_id) {
            const seriesId = taskRes.rows[0].series_id;
            await pool.query(
              "DELETE FROM tasks WHERE series_id = $1 AND household_id = $2",
              [seriesId, householdId],
            );
            return res.status(200).json({ ok: true });
          }
        }

        const result = await pool.query(
          "DELETE FROM tasks WHERE id = $1 AND household_id = $2",
          [id, householdId],
        );

        if (result.rowCount === 0) {
          return res.status(404).json({ message: "Tarea no encontrada" });
        }

        res.status(200).json({ ok: true });
      } catch (err) {
        console.error("Error en DELETE /api/tasks/:id", err);
        res.status(500).json({ message: "Error interno" });
      } finally {
        tasksDirty = true; // tras escribir, aunque falle a medias
      }
    });

    // MEMBERS CRUD

    // GET Members
    app.get("/api/members", authMiddleware, async (req, res) => {
      const householdId = req.user?.householdId;
      if (!householdId)
        return res.status(401).json({ message: "Unauthorized" });

      try {
        const result = await pool.query(
          "SELECT * FROM family_members WHERE household_id = $1 ORDER BY created_at ASC",
          [householdId],
        );
        res.json(result.rows);
      } catch (err) {
        console.error("Error fetching members:", err);
        res.status(500).json({ message: "Error fetching members" });
      }
    });

    // POST Create Member
    app.post("/api/members", authMiddleware, async (req, res) => {
      const { name, color } = req.body;
      const householdId = req.user?.householdId;
      if (!householdId)
        return res.status(401).json({ message: "Unauthorized" });

      try {
        const id = randomUUID();
        await pool.query(
          "INSERT INTO family_members (id, household_id, name, color) VALUES ($1, $2, $3, $4)",
          [id, householdId, name, color],
        );
        res.status(201).json({ id, household_id: householdId, name, color });
      } catch (err) {
        console.error("Error creating member:", err);
        res.status(500).json({ message: "Error creating member" });
      }
    });

    // PUT Update Member
    app.put("/api/members/:id", authMiddleware, async (req, res) => {
      const { id } = req.params;
      const { name, color } = req.body;
      const householdId = req.user?.householdId;
      if (!householdId)
        return res.status(401).json({ message: "Unauthorized" });

      try {
        const result = await pool.query(
          "UPDATE family_members SET name = $1, color = $2 WHERE id = $3 AND household_id = $4 RETURNING *",
          [name, color, id, householdId],
        );
        if (result.rowCount === 0) {
          return res.status(404).json({ message: "Member not found" });
        }
        res.json(result.rows[0]);
      } catch (err) {
        console.error("Error updating member:", err);
        res.status(500).json({ message: "Error updating member" });
      }
    });

    // DELETE Member
    app.delete("/api/members/:id", authMiddleware, async (req, res) => {
      const { id } = req.params;
      const householdId = req.user?.householdId;
      if (!householdId)
        return res.status(401).json({ message: "Unauthorized" });

      try {
        const result = await pool.query(
          "DELETE FROM family_members WHERE id = $1 AND household_id = $2",
          [id, householdId],
        );

        if (result.rowCount === 0) {
          return res.status(404).json({ message: "Member not found" });
        }
        res.json({ message: "Member deleted" });
      } catch (err: any) {
        console.error("Error deleting member:", err);
        if (err.code === "23503") {
          return res
            .status(400)
            .json({ message: "Cannot delete member with assigned tasks" });
        }
        res.status(500).json({ message: "Error deleting member" });
      }
    });

    // DONATION PROMPT CRUD
    // GET Donation Status
    app.get("/api/household/donation-status", authMiddleware, async (req, res) => {
      const householdId = req.user?.householdId;
      if (!householdId) return res.status(401).json({ message: "Unauthorized" });

      try {
        const result = await pool.query(
          "SELECT last_donation_prompt FROM households WHERE id = $1",
          [householdId]
        );

        if (result.rowCount === 0) {
          return res.status(404).json({ message: "Household not found" });
        }

        const lastPrompt = result.rows[0].last_donation_prompt;
        let shouldPrompt = false;

        if (!lastPrompt) {
          shouldPrompt = true;
        } else {
          const thirtyDaysAgo = new Date();
          thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
          if (new Date(lastPrompt) < thirtyDaysAgo) {
            shouldPrompt = true;
          }
        }

        res.json({ shouldPrompt });
      } catch (err) {
        console.error("Error checking donation status:", err);
        res.status(500).json({ message: "Error checking donation status" });
      }
    });

    // POST Donation Prompt (Reset Timer)
    app.post("/api/household/donation-prompt", authMiddleware, async (req, res) => {
      const householdId = req.user?.householdId;
      if (!householdId) return res.status(401).json({ message: "Unauthorized" });

      try {
        await pool.query(
          "UPDATE households SET last_donation_prompt = now() WHERE id = $1",
          [householdId]
        );
        res.status(200).json({ message: "Donation prompt timer reset" });
      } catch (err) {
        console.error("Error updating donation status:", err);
        res.status(500).json({ message: "Error updating donation status" });
      }
    });
  })
  .catch((err) => {
    console.error("Error inicializando la BBDD", err);
    process.exit(1);
  });

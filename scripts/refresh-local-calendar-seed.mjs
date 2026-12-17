import pg from "pg";
import {
  readLocalDatabaseEnv,
  requireLoopbackUrl,
} from "./lib/localDatabase.mjs";
import { withDatabaseLifecycleLock } from "./lib/databaseLocks.mjs";
import { assertComposeDatabaseMatches } from "./lib/localComposeDatabase.mjs";
import {
  getMovableDemoBookingOccurrenceIds,
  getMovableDemoClassSessionIds,
} from "./lib/demoCalendarRefresh.mjs";

const { Client } = pg;
const CLASS_SESSION_IDS = Array.from(
  { length: 8 },
  (_, index) =>
    `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);
const OCCURRENCE_IDS = Array.from(
  { length: 32 },
  (_, index) =>
    `71000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);
const TEMPORARY_SHIFT_DAYS = 100_000;

// Calendar fixture rows live in db/seed.sql; this script only moves their dates forward.
async function getLocalAdminUrl() {
  const env = await readLocalDatabaseEnv();
  const databaseUrl = requireLoopbackUrl(
    env.DATABASE_ADMIN_URL,
    "Local database URL",
  );
  if (
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    databaseUrl.pathname.replace(/^\//, "") !== "buqfit" ||
    decodeURIComponent(databaseUrl.username) !== "postgres"
  ) {
    throw new Error(
      "El refresco requiere la conexión administrativa de PostgreSQL local.",
    );
  }
  return databaseUrl.toString();
}

async function getRequiredShiftDays(
  client,
  movableClassSessionIds,
  movableBookingOccurrenceIds,
) {
  const result = await client.query(
    `WITH fixture_dates AS (
       SELECT c.service_date
       FROM buqfit.class_sessions c
       JOIN buqfit.professionals p ON p.id = c.professional_id
       JOIN buqfit.actors a ON a.id = p.actor_id
       WHERE c.id = ANY($1::uuid[]) AND a.is_demo
       UNION ALL
       SELECT b.service_date
       FROM buqfit.booking_occurrences b
       JOIN buqfit.orders o ON o.id = b.order_id
       JOIN buqfit.actors ca ON ca.id = o.client_actor_id
       JOIN buqfit.professionals p ON p.id = o.professional_id
       JOIN buqfit.actors pa ON pa.id = p.actor_id
       WHERE b.id = ANY($2::uuid[])
         AND b.class_session_id IS NULL
         AND b.status = 'confirmed'
         AND ca.is_demo AND pa.is_demo
     ), bounds AS (
       SELECT min(service_date) AS earliest_date,
              (now() AT TIME ZONE 'Europe/Madrid')::date AS local_today
       FROM fixture_dates
     )
     SELECT CASE
       WHEN earliest_date IS NULL OR earliest_date > local_today THEN 0
       ELSE (((local_today - earliest_date) / 7) + 1) * 7
     END::integer AS shift_days
     FROM bounds`,
    [movableClassSessionIds, movableBookingOccurrenceIds],
  );
  return Number(result.rows[0]?.shift_days ?? 0);
}

async function findConflictFreeShift(
  client,
  baseShiftDays,
  movableClassSessionIds,
  movableBookingOccurrenceIds,
) {
  const result = await client.query(
    `WITH fixture_events AS (
       SELECT c.service_id, c.service_date, c.starts_at, c.ends_at,
              c.professional_id, c.space_id, c.id AS class_session_id,
              NULL::uuid AS order_id, NULL::uuid AS occurrence_id
       FROM buqfit.class_sessions c
       JOIN buqfit.professionals p ON p.id = c.professional_id
       JOIN buqfit.actors a ON a.id = p.actor_id
       WHERE c.id = ANY($2::uuid[]) AND a.is_demo
       UNION ALL
       SELECT o.service_id, b.service_date, b.starts_at, b.ends_at,
              o.professional_id, o.space_id, b.class_session_id,
              o.id AS order_id, b.id AS occurrence_id
       FROM buqfit.booking_occurrences b
       JOIN buqfit.orders o ON o.id = b.order_id
       JOIN buqfit.actors ca ON ca.id = o.client_actor_id
       JOIN buqfit.professionals p ON p.id = o.professional_id
       JOIN buqfit.actors pa ON pa.id = p.actor_id
       WHERE b.id = ANY($3::uuid[])
         AND b.class_session_id IS NULL
         AND b.status = 'confirmed'
         AND ca.is_demo AND pa.is_demo
     ), candidate_shifts AS (
       SELECT ($1::integer + (week_offset * 7))::integer AS shift_days
       FROM generate_series(0, 51) AS week_offset
     ), shifted_events AS (
       SELECT f.*,
              shifts.shift_days,
              f.service_date + shifts.shift_days AS target_date,
              ((f.service_date + shifts.shift_days +
                (f.starts_at AT TIME ZONE 'Europe/Madrid')::time)
                AT TIME ZONE 'Europe/Madrid') AS target_starts_at,
              ((f.service_date + shifts.shift_days +
                (f.ends_at AT TIME ZONE 'Europe/Madrid')::time)
                AT TIME ZONE 'Europe/Madrid') AS target_ends_at
       FROM fixture_events f CROSS JOIN candidate_shifts shifts
     ), candidate_conflicts AS (
       SELECT shifts.shift_days
       FROM candidate_shifts shifts
       WHERE EXISTS (
         SELECT 1
         FROM shifted_events e
         CROSS JOIN LATERAL (VALUES
           ('professional'::text, e.professional_id),
           ('space'::text, e.space_id)
         ) AS resources(resource_kind, resource_id)
         JOIN buqfit.resource_allocations allocation
           ON allocation.resource_kind = resources.resource_kind
          AND allocation.resource_id = resources.resource_id
          AND allocation.status IN ('held', 'confirmed')
          AND NOT (
            EXISTS (
              SELECT 1
              FROM buqfit.booking_occurrences occurrence
              WHERE occurrence.id = ANY($3::uuid[])
                AND occurrence.class_session_id IS NULL
                AND occurrence.status = 'confirmed'
                AND occurrence.order_id = allocation.order_id
                AND occurrence.starts_at = allocation.starts_at
                AND occurrence.ends_at = allocation.ends_at
            ) OR
            COALESCE(allocation.class_session_id = ANY($2::uuid[]), false)
          )
          AND tstzrange(e.target_starts_at, e.target_ends_at, '[)') &&
              tstzrange(allocation.starts_at, allocation.ends_at, '[)')
         WHERE e.shift_days = shifts.shift_days
           AND resources.resource_id IS NOT NULL
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         JOIN buqfit.class_sessions existing
           ON e.class_session_id IS NOT NULL
          AND existing.service_id = e.service_id
          AND existing.id <> e.class_session_id
          AND existing.service_date = e.target_date
          AND existing.starts_at = e.target_starts_at
         WHERE e.shift_days = shifts.shift_days
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         JOIN buqfit.booking_occurrences existing
           ON e.order_id IS NOT NULL
          AND existing.order_id = e.order_id
          AND existing.id <> e.occurrence_id
          AND existing.service_date = e.target_date
          AND existing.starts_at = e.target_starts_at
         WHERE e.shift_days = shifts.shift_days
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         JOIN buqfit.professional_blocks block
           ON block.professional_id = e.professional_id
          AND tstzrange(e.target_starts_at, e.target_ends_at, '[)') &&
              tstzrange(block.starts_at, block.ends_at, '[)')
         WHERE e.shift_days = shifts.shift_days
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         JOIN buqfit.space_blocks block ON block.space_id = e.space_id
          AND tstzrange(e.target_starts_at, e.target_ends_at, '[)') &&
              tstzrange(block.starts_at, block.ends_at, '[)')
         WHERE e.shift_days = shifts.shift_days
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         WHERE e.shift_days = shifts.shift_days
           AND NOT EXISTS (
             SELECT 1
             FROM buqfit.professional_hours hours
             WHERE hours.professional_id = e.professional_id
               AND hours.weekday = EXTRACT(DOW FROM e.target_date)::integer
               AND (e.target_starts_at AT TIME ZONE 'Europe/Madrid')::time >= hours.opens_at
               AND (e.target_ends_at AT TIME ZONE 'Europe/Madrid')::time <= hours.closes_at
           )
       ) OR EXISTS (
         SELECT 1
         FROM shifted_events e
         WHERE e.shift_days = shifts.shift_days
           AND e.space_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1
             FROM buqfit.space_opening_hours hours
             WHERE hours.space_id = e.space_id
               AND hours.weekday = EXTRACT(DOW FROM e.target_date)::integer
               AND (e.target_starts_at AT TIME ZONE 'Europe/Madrid')::time >= hours.opens_at
               AND (e.target_ends_at AT TIME ZONE 'Europe/Madrid')::time <= hours.closes_at
           )
       )
     )
     SELECT shift_days
     FROM candidate_shifts
     WHERE shift_days NOT IN (SELECT shift_days FROM candidate_conflicts)
     ORDER BY shift_days
     LIMIT 1`,
    [baseShiftDays, movableClassSessionIds, movableBookingOccurrenceIds],
  );
  return result.rows[0] ? Number(result.rows[0].shift_days) : null;
}

async function shiftDemoCalendarDates(
  client,
  shiftDays,
  movableClassSessionIds,
  movableBookingOccurrenceIds,
) {
  await client.query(
    `DELETE FROM buqfit.resource_allocations allocation
     WHERE allocation.status = 'confirmed'
       AND (
         allocation.class_session_id = ANY($2::uuid[])
         OR EXISTS (
           SELECT 1
           FROM buqfit.booking_occurrences occurrence
           WHERE occurrence.id = ANY($1::uuid[])
             AND occurrence.class_session_id IS NULL
             AND occurrence.status = 'confirmed'
             AND occurrence.order_id = allocation.order_id
             AND occurrence.service_date = allocation.service_date
             AND occurrence.starts_at = allocation.starts_at
             AND occurrence.ends_at = allocation.ends_at
         )
       )`,
    [movableBookingOccurrenceIds, movableClassSessionIds],
  );

  for (const table of ["class_sessions", "booking_occurrences"]) {
    const ids =
      table === "class_sessions"
        ? movableClassSessionIds
        : movableBookingOccurrenceIds;
    const statusFilter =
      table === "booking_occurrences"
        ? " AND class_session_id IS NULL AND status = 'confirmed'"
        : "";
    await client.query(
      `UPDATE buqfit.${table}
       SET service_date = service_date + $2::integer,
           starts_at = ((service_date + $2::integer +
             (starts_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid'),
           ends_at = ((service_date + $2::integer +
             (ends_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid')
       WHERE id = ANY($1::uuid[])${statusFilter}`,
      [ids, TEMPORARY_SHIFT_DAYS],
    );
    await client.query(
      `UPDATE buqfit.${table}
       SET service_date = service_date + $2::integer,
           starts_at = ((service_date + $2::integer +
             (starts_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid'),
           ends_at = ((service_date + $2::integer +
             (ends_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid')
       WHERE id = ANY($1::uuid[])${statusFilter}`,
      [ids, shiftDays - TEMPORARY_SHIFT_DAYS],
    );
  }

  await client.query(
    `INSERT INTO buqfit.resource_allocations
       (resource_kind, resource_id, location_id, service_date, starts_at,
        ends_at, order_id, class_session_id, status)
     SELECT 'professional', c.professional_id, s.location_id, c.service_date,
            c.starts_at, c.ends_at, NULL, c.id, 'confirmed'
     FROM buqfit.class_sessions c
     JOIN buqfit.spaces s ON s.id = c.space_id
     WHERE c.id = ANY($1::uuid[])
     UNION ALL
     SELECT 'space', c.space_id, s.location_id, c.service_date,
            c.starts_at, c.ends_at, NULL, c.id, 'confirmed'
     FROM buqfit.class_sessions c
     JOIN buqfit.spaces s ON s.id = c.space_id
     WHERE c.id = ANY($1::uuid[])`,
    [movableClassSessionIds],
  );

  await client.query(
    `INSERT INTO buqfit.resource_allocations
       (resource_kind, resource_id, location_id, service_date, starts_at,
        ends_at, order_id, class_session_id, status)
     SELECT 'professional', o.professional_id, b.location_id, b.service_date,
            b.starts_at, b.ends_at, o.id, NULL, 'confirmed'
     FROM buqfit.booking_occurrences b
     JOIN buqfit.orders o ON o.id = b.order_id
     WHERE b.id = ANY($1::uuid[])
       AND b.class_session_id IS NULL
       AND b.status = 'confirmed'
     UNION ALL
     SELECT 'space', o.space_id, b.location_id, b.service_date,
            b.starts_at, b.ends_at, o.id, NULL, 'confirmed'
     FROM buqfit.booking_occurrences b
     JOIN buqfit.orders o ON o.id = b.order_id
     WHERE b.id = ANY($1::uuid[])
       AND b.class_session_id IS NULL
       AND b.status = 'confirmed'
       AND o.space_id IS NOT NULL`,
    [movableBookingOccurrenceIds],
  );
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo calendar refresh is local-development only");
  }

  const client = new Client({
    connectionString: await getLocalAdminUrl(),
    application_name: "buqfit-local-calendar-seed",
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  let shiftedByDays = 0;

  try {
    await assertComposeDatabaseMatches(client);
    await withDatabaseLifecycleLock(client, async () => {
      const importTable = await client.query(
        "SELECT to_regclass('public.buqfit_legacy_imports') AS name",
      );
      if (importTable.rows[0]?.name) {
        const pendingImport = await client.query(
          "SELECT EXISTS (SELECT 1 FROM public.buqfit_legacy_imports WHERE status='pending') AS pending",
        );
        if (pendingImport.rows[0]?.pending) {
          throw new Error(
            "Hay una importación histórica pendiente. Repite `pnpm db:import-legacy` con el mismo respaldo antes de actualizar el calendario.",
          );
        }
      }

      await client.query("BEGIN");
      try {
        const movableClassSessionIds = await getMovableDemoClassSessionIds(
          client,
          CLASS_SESSION_IDS,
        );
        const movableBookingOccurrenceIds =
          await getMovableDemoBookingOccurrenceIds(client, OCCURRENCE_IDS);
        const requiredShiftDays = await getRequiredShiftDays(
          client,
          movableClassSessionIds,
          movableBookingOccurrenceIds,
        );
        if (requiredShiftDays > 0) {
          const safeShiftDays = await findConflictFreeShift(
            client,
            requiredShiftDays,
            movableClassSessionIds,
            movableBookingOccurrenceIds,
          );
          if (safeShiftDays === null) {
            process.stderr.write(
              "No se refrescaron las fechas demo: no se encontró un periodo libre en los próximos 12 meses.\n",
            );
          } else {
            await shiftDemoCalendarDates(
              client,
              safeShiftDays,
              movableClassSessionIds,
              movableBookingOccurrenceIds,
            );
            shiftedByDays = safeShiftDays;
          }
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } finally {
    await client.end();
  }

  if (shiftedByDays) {
    const updates = [];
    if (shiftedByDays) updates.push(`fechas movidas +${shiftedByDays} días`);
    process.stdout.write(`Calendario demo local: ${updates.join("; ")}.\n`);
  } else {
    process.stdout.write(
      "Calendario demo local actualizado; sin cambios necesarios.\n",
    );
  }
}

try {
  await main();
} catch (error) {
  const code = error?.code;
  let detail =
    "Revisa PostgreSQL local y vuelve a ejecutar `pnpm local:calendar:refresh`.";
  if (["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "57P03"].includes(code)) {
    detail = "PostgreSQL local no acepta conexiones. Ejecuta `pnpm db:start`.";
  } else if (["3F000", "42P01", "42703", "42883"].includes(code)) {
    detail = "Faltan objetos del esquema local. Ejecuta `pnpm db:migrate`.";
  } else if (code === "28P01") {
    detail = "PostgreSQL rechazó la credencial administrativa local.";
  } else if (typeof code === "string" && /^[0-9A-Z]{5,20}$/.test(code)) {
    detail = `PostgreSQL o Node devolvió el código ${code}.`;
  } else if (error?.constructor === Error) {
    detail = error.message.replace(
      /postgres(?:ql)?:\/\/\S+/gi,
      "[URL de PostgreSQL]",
    );
  }
  process.stderr.write(
    `No se pudieron refrescar las reservas demo. ${detail}\n`,
  );
  process.exitCode = 1;
}

import pg from "pg";
import { addAlbaDemoAppointments } from "./lib/albaCalendarSeed.mjs";
import {
  readLocalSupabaseStatus,
  requireLoopbackUrl,
} from "./lib/localSupabaseStatus.mjs";

const { Client } = pg;
const CLASS_SESSION_IDS = Array.from(
  { length: 8 },
  (_, index) =>
    `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);
const OCCURRENCE_IDS = Array.from(
  { length: 8 },
  (_, index) =>
    `71000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);
const ORDER_IDS = Array.from(
  { length: 8 },
  (_, index) =>
    `70000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
);
const TEMPORARY_SHIFT_DAYS = 100_000;
const ONLINE_ORDER_ID = ORDER_IDS[5];
const ONLINE_OCCURRENCE_ID = OCCURRENCE_IDS[5];
const ONLINE_CLIENT_ID = "10000000-0000-4000-8000-000000000001";
const ONLINE_PROFESSIONAL_ID = "30000000-0000-4000-8000-000000000007";
const ONLINE_SERVICE_ID = "40000000-0000-4000-8000-000000000009";
const ONLINE_LOCATION_ID = "20000000-0000-4000-8000-000000000008";
function getLocalAdminUrl() {
  const status = readLocalSupabaseStatus();
  const rawUrl = status.DB_URL ?? status.DATABASE_URL;
  if (!rawUrl) throw new Error("local database URL is missing");

  const databaseUrl = requireLoopbackUrl(rawUrl, "Local database URL");
  if (
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    databaseUrl.pathname.replace(/^\//, "") !== "postgres" ||
    decodeURIComponent(databaseUrl.username) !== "postgres"
  ) {
    throw new Error("Expected the local Supabase admin connection");
  }
  return databaseUrl.toString();
}

async function getRequiredShiftDays(client) {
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
       WHERE b.id = ANY($2::uuid[]) AND ca.is_demo AND pa.is_demo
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
    [CLASS_SESSION_IDS, OCCURRENCE_IDS],
  );
  return Number(result.rows[0]?.shift_days ?? 0);
}

async function findConflictFreeShift(client, baseShiftDays) {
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
       WHERE b.id = ANY($3::uuid[]) AND ca.is_demo AND pa.is_demo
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
            COALESCE(allocation.order_id = ANY($4::uuid[]), false) OR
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
    [baseShiftDays, CLASS_SESSION_IDS, OCCURRENCE_IDS, ORDER_IDS],
  );
  return result.rows[0] ? Number(result.rows[0].shift_days) : null;
}

async function shiftDemoCalendarDates(client, shiftDays) {
  await client.query(
    `DELETE FROM buqfit.resource_allocations
     WHERE order_id = ANY($1::uuid[])
        OR class_session_id = ANY($2::uuid[])`,
    [ORDER_IDS, CLASS_SESSION_IDS],
  );

  for (const table of ["class_sessions", "booking_occurrences"]) {
    const ids = table === "class_sessions" ? CLASS_SESSION_IDS : OCCURRENCE_IDS;
    await client.query(
      `UPDATE buqfit.${table}
       SET service_date = service_date + $2::integer,
           starts_at = ((service_date + $2::integer +
             (starts_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid'),
           ends_at = ((service_date + $2::integer +
             (ends_at AT TIME ZONE 'Europe/Madrid')::time)
             AT TIME ZONE 'Europe/Madrid')
       WHERE id = ANY($1::uuid[])`,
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
       WHERE id = ANY($1::uuid[])`,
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
    [CLASS_SESSION_IDS],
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
    [OCCURRENCE_IDS],
  );
}

async function findOnlineAppointmentSlots(client) {
  const result = await client.query(
    `WITH candidates AS (
       SELECT (local_today.today + day_offset)::date AS service_date,
              slot.start_time,
              (local_today.today + day_offset + slot.start_time)
                AT TIME ZONE 'Europe/Madrid' AS starts_at,
              (local_today.today + day_offset + slot.start_time + interval '45 minutes')
                AT TIME ZONE 'Europe/Madrid' AS ends_at
       FROM (SELECT (now() AT TIME ZONE 'Europe/Madrid')::date AS today) local_today
       CROSS JOIN generate_series(1, 90) AS day_offset
       CROSS JOIN (VALUES
         (time '09:00'), (time '11:00'), (time '15:00'), (time '17:00')
       ) AS slot(start_time)
       WHERE EXTRACT(ISODOW FROM local_today.today + day_offset) BETWEEN 1 AND 6
     )
     SELECT c.service_date::text, c.starts_at, c.ends_at
     FROM candidates c
     JOIN buqfit.professional_hours hours
       ON hours.professional_id = $1::uuid
      AND hours.weekday = EXTRACT(DOW FROM c.service_date)::integer
      AND c.start_time >= hours.opens_at
      AND c.start_time + interval '45 minutes' <= hours.closes_at
     WHERE NOT EXISTS (
       SELECT 1 FROM buqfit.resource_allocations allocation
       WHERE allocation.resource_kind = 'professional'
         AND allocation.resource_id = $1::uuid
         AND allocation.status IN ('held', 'confirmed')
         AND tstzrange(c.starts_at, c.ends_at, '[)') &&
             tstzrange(allocation.starts_at, allocation.ends_at, '[)')
     )
       AND NOT EXISTS (
         SELECT 1 FROM buqfit.professional_blocks block
         WHERE block.professional_id = $1::uuid
           AND tstzrange(c.starts_at, c.ends_at, '[)') &&
               tstzrange(block.starts_at, block.ends_at, '[)')
       )
     ORDER BY c.service_date, c.start_time
     LIMIT 360`,
    [ONLINE_PROFESSIONAL_ID],
  );
  return result.rows;
}

async function addOnlineDemoAppointment(client) {
  const ready = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM buqfit.actors WHERE id = $1::uuid AND is_demo
     ) AND EXISTS (
       SELECT 1 FROM buqfit.professionals p
       JOIN buqfit.actors a ON a.id = p.actor_id
       JOIN buqfit.services s ON s.id = $2::uuid AND s.professional_id = p.id
       WHERE p.id = $3::uuid AND a.is_demo
         AND s.modalities @> ARRAY['online']::text[]
     ) AND EXISTS (
       SELECT 1 FROM buqfit.locations WHERE id = $4::uuid AND is_online
     ) AS ready`,
    [
      ONLINE_CLIENT_ID,
      ONLINE_SERVICE_ID,
      ONLINE_PROFESSIONAL_ID,
      ONLINE_LOCATION_ID,
    ],
  );
  if (!ready.rows[0]?.ready) return false;

  const existing = await client.query(
    `SELECT 1
     FROM buqfit.booking_occurrences
     WHERE id = $1::uuid`,
    [ONLINE_OCCURRENCE_ID],
  );
  if (existing.rowCount) return false;

  await client.query(
    "DELETE FROM buqfit.resource_allocations WHERE order_id = $1::uuid",
    [ONLINE_ORDER_ID],
  );
  const slots = await findOnlineAppointmentSlots(client);
  for (const slot of slots) {
    await client.query("SAVEPOINT online_demo_seed");
    try {
      await client.query(
        `INSERT INTO buqfit.orders
           (id, client_actor_id, professional_id, service_id, space_id, mode,
            seats, status, subtotal_service_cents, service_commission_cents,
            subtotal_space_cents, space_commission_cents, total_cents)
         SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid, NULL, 'online', 1,
                'paid', 4200, 420, 0, 0, 4620
         WHERE EXISTS (
           SELECT 1 FROM buqfit.actors
           WHERE id = $2::uuid AND is_demo
         )
           AND EXISTS (
             SELECT 1 FROM buqfit.professionals p
             JOIN buqfit.actors a ON a.id = p.actor_id
             WHERE p.id = $3::uuid AND a.is_demo
           )
         ON CONFLICT (id) DO NOTHING`,
        [
          ONLINE_ORDER_ID,
          ONLINE_CLIENT_ID,
          ONLINE_PROFESSIONAL_ID,
          ONLINE_SERVICE_ID,
        ],
      );
      await client.query(
        `INSERT INTO buqfit.booking_occurrences
           (id, order_id, service_date, starts_at, ends_at, status, location_id,
            x_service_cents, z_service_commission_cents, y_space_cents,
            w_space_commission_cents)
         VALUES ($1::uuid, $2::uuid, $3::date, $4::timestamptz, $5::timestamptz,
                 'confirmed', $6::uuid, 4200, 420, 0, 0)
         ON CONFLICT (id) DO NOTHING`,
        [
          ONLINE_OCCURRENCE_ID,
          ONLINE_ORDER_ID,
          slot.service_date,
          slot.starts_at,
          slot.ends_at,
          ONLINE_LOCATION_ID,
        ],
      );
      const allocation = await client.query(
        `INSERT INTO buqfit.resource_allocations
           (resource_kind, resource_id, location_id, service_date, starts_at,
            ends_at, order_id, status)
         SELECT 'professional', $1::uuid, $2::uuid, $3::date, $4::timestamptz,
                $5::timestamptz, $6::uuid, 'confirmed'
         WHERE NOT EXISTS (
           SELECT 1 FROM buqfit.resource_allocations
           WHERE order_id = $6::uuid
         )
         ON CONFLICT ON CONSTRAINT resource_allocations_no_overlap DO NOTHING
         RETURNING id`,
        [
          ONLINE_PROFESSIONAL_ID,
          ONLINE_LOCATION_ID,
          slot.service_date,
          slot.starts_at,
          slot.ends_at,
          ONLINE_ORDER_ID,
        ],
      );
      if (!allocation.rowCount) {
        await client.query("ROLLBACK TO SAVEPOINT online_demo_seed");
        await client.query("RELEASE SAVEPOINT online_demo_seed");
        continue;
      }

      await client.query(
        `INSERT INTO buqfit.order_lines (occurrence_id, line_type, description, amount_cents)
         VALUES
           ($1::uuid, 'service', 'Consulta de nutrición en línea', 4200),
           ($1::uuid, 'service_commission', 'Comisión del servicio · ejemplo 10%', 420),
           ($1::uuid, 'space', 'Uso del espacio', 0),
           ($1::uuid, 'space_commission', 'Comisión del espacio · ejemplo 12%', 0)
         ON CONFLICT (occurrence_id, line_type) DO NOTHING`,
        [ONLINE_OCCURRENCE_ID],
      );
      const payment = await client.query(
        `INSERT INTO buqfit.payment_attempts
           (order_id, provider, provider_reference, status, amount_cents)
         VALUES ($1::uuid, 'fake', $2, 'succeeded', 4620)
         ON CONFLICT (order_id) DO UPDATE
         SET status = 'succeeded', amount_cents = EXCLUDED.amount_cents
         RETURNING id`,
        [ONLINE_ORDER_ID, `seed:${ONLINE_ORDER_ID}`],
      );
      await client.query(
        `INSERT INTO buqfit.payment_events
           (provider, provider_event_id, payment_attempt_id, event_type)
         VALUES ('fake', $1, $2::uuid, 'seed.succeeded')
         ON CONFLICT (provider, provider_event_id) DO NOTHING`,
        [`seed:${ONLINE_ORDER_ID}`, payment.rows[0].id],
      );
      await client.query("RELEASE SAVEPOINT online_demo_seed");
      return true;
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT online_demo_seed");
      await client.query("RELEASE SAVEPOINT online_demo_seed");
      if (error?.code === "23P01") continue;
      throw error;
    }
  }
  return false;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo calendar refresh is local-development only");
  }

  const client = new Client({
    connectionString: getLocalAdminUrl(),
    application_name: "buqfit-local-calendar-seed",
    connectionTimeoutMillis: 5_000,
  });
  await client.connect();
  let shiftedByDays = 0;
  let onlineAdded;
  let albaAppointmentsAdded;

  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('buqfit:local-demo-calendar-seeds'))",
    );
    albaAppointmentsAdded = await addAlbaDemoAppointments(client);
    const requiredShiftDays = await getRequiredShiftDays(client);
    if (requiredShiftDays > 0) {
      const safeShiftDays = await findConflictFreeShift(
        client,
        requiredShiftDays,
      );
      if (safeShiftDays === null) {
        process.stderr.write(
          "No se refrescaron las fechas demo: no se encontró un periodo libre en los próximos 12 meses.\n",
        );
      } else {
        await shiftDemoCalendarDates(client, safeShiftDays);
        shiftedByDays = safeShiftDays;
      }
    }
    onlineAdded = await addOnlineDemoAppointment(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }

  if (shiftedByDays || onlineAdded || albaAppointmentsAdded) {
    const updates = [];
    if (shiftedByDays) updates.push(`fechas movidas +${shiftedByDays} días`);
    if (onlineAdded) updates.push("sesión online de nutrición añadida");
    if (albaAppointmentsAdded) {
      updates.push(`${albaAppointmentsAdded} reservas demo de Alba añadidas`);
    }
    process.stdout.write(`Calendario demo local: ${updates.join("; ")}.\n`);
  } else {
    process.stdout.write(
      "Calendario demo local actualizado; sin cambios necesarios.\n",
    );
  }
}

try {
  await main();
} catch {
  process.stderr.write(
    "No se pudieron refrescar las reservas demo. Comprueba que Supabase local está iniciado y las migraciones aplicadas.\n",
  );
  process.exitCode = 1;
}

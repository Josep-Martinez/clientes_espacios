const ALBA_PROFESSIONAL_ID = "30000000-0000-4000-8000-000000000004";
const ALBA_SERVICE_ID = "40000000-0000-4000-8000-000000000010";
const ALBA_ROOM_ID = "50000000-0000-4000-8000-000000000004";
const ALBA_ROOM_LOCATION_ID = "20000000-0000-4000-8000-000000000004";
const ALBA_ONLINE_LOCATION_ID = "20000000-0000-4000-8000-000000000008";
const ALBA_DEMO_APPOINTMENTS = [
  {
    orderId: "70000000-0000-4000-8000-000000000007",
    occurrenceId: "71000000-0000-4000-8000-000000000007",
    clientId: "10000000-0000-4000-8000-000000000001",
    mode: "room",
    weekday: 3,
    startTime: "12:00",
    durationMinutes: 60,
    locationId: ALBA_ROOM_LOCATION_ID,
    spaceId: ALBA_ROOM_ID,
    spaceCents: 2000,
    spaceCommissionCents: 240,
    totalCents: 6420,
    serviceDescription: "Sesión individual de yoga",
  },
  {
    orderId: "70000000-0000-4000-8000-000000000008",
    occurrenceId: "71000000-0000-4000-8000-000000000008",
    clientId: "10000000-0000-4000-8000-000000000002",
    mode: "online",
    weekday: 6,
    startTime: "17:00",
    durationMinutes: 60,
    locationId: ALBA_ONLINE_LOCATION_ID,
    spaceId: null,
    spaceCents: 0,
    spaceCommissionCents: 0,
    totalCents: 4180,
    serviceDescription: "Sesión individual de yoga en línea",
  },
];

async function ensureAlbaDemoService(client) {
  await client.query(
    `INSERT INTO buqfit.services
       (id, professional_id, slug, name, category, description, service_format,
        duration_minutes, price_cents, modalities, required_equipment,
        group_capacity, class_activity, qualification_scope_code,
        qualification_required, territory_code)
     SELECT $1::uuid, $2::uuid, 'yoga-individual', 'Sesión individual de yoga',
            'Yoga', 'Sesión personalizada de yoga en sala o en línea.',
            'individual', 60, 3800, ARRAY['room', 'online']::text[],
            ARRAY['esterillas']::text[], NULL, NULL, 'formative_activity',
            true, 'ES-VC'
     WHERE EXISTS (
       SELECT 1 FROM buqfit.professionals p
       JOIN buqfit.actors a ON a.id = p.actor_id
       WHERE p.id = $2::uuid AND a.is_demo
     )
     ON CONFLICT DO NOTHING`,
    [ALBA_SERVICE_ID, ALBA_PROFESSIONAL_ID],
  );
  const ready = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM buqfit.professionals p
       JOIN buqfit.actors a ON a.id = p.actor_id
       JOIN buqfit.services s ON s.id = $1::uuid
         AND s.professional_id = p.id
         AND s.modalities @> ARRAY['room', 'online']::text[]
       WHERE p.id = $2::uuid AND a.is_demo
     ) AS ready`,
    [ALBA_SERVICE_ID, ALBA_PROFESSIONAL_ID],
  );
  return ready.rows[0]?.ready === true;
}

async function findAlbaAppointmentSlots(client, appointment) {
  const result = await client.query(
    `WITH candidates AS (
       SELECT (local_today.today + day_offset)::date AS service_date,
              $3::time AS start_time,
              (local_today.today + day_offset + $3::time)
                AT TIME ZONE 'Europe/Madrid' AS starts_at,
              (local_today.today + day_offset + $3::time +
                ($4::integer * interval '1 minute'))
                AT TIME ZONE 'Europe/Madrid' AS ends_at
       FROM (SELECT (now() AT TIME ZONE 'Europe/Madrid')::date AS today) local_today
       CROSS JOIN generate_series(1, 90) AS day_offset
       WHERE EXTRACT(DOW FROM local_today.today + day_offset)::integer = $2::integer
     )
     SELECT c.service_date::text, c.starts_at, c.ends_at
     FROM candidates c
     JOIN buqfit.professional_hours hours
       ON hours.professional_id = $1::uuid
      AND hours.weekday = EXTRACT(DOW FROM c.service_date)::integer
      AND c.start_time >= hours.opens_at
      AND c.start_time + ($4::integer * interval '1 minute') <= hours.closes_at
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
       AND ($5::boolean IS FALSE OR (
         EXISTS (
           SELECT 1 FROM buqfit.space_opening_hours space_hours
           WHERE space_hours.space_id = $6::uuid
             AND space_hours.weekday = EXTRACT(DOW FROM c.service_date)::integer
             AND c.start_time >= space_hours.opens_at
             AND c.start_time + ($4::integer * interval '1 minute') <= space_hours.closes_at
         )
         AND NOT EXISTS (
           SELECT 1 FROM buqfit.resource_allocations allocation
           WHERE allocation.resource_kind = 'space'
             AND allocation.resource_id = $6::uuid
             AND allocation.status IN ('held', 'confirmed')
             AND tstzrange(c.starts_at, c.ends_at, '[)') &&
                 tstzrange(allocation.starts_at, allocation.ends_at, '[)')
         )
         AND NOT EXISTS (
           SELECT 1 FROM buqfit.space_blocks block
           WHERE block.space_id = $6::uuid
             AND tstzrange(c.starts_at, c.ends_at, '[)') &&
                 tstzrange(block.starts_at, block.ends_at, '[)')
         )
       ))
     ORDER BY c.service_date, c.start_time
     LIMIT 12`,
    [
      ALBA_PROFESSIONAL_ID,
      appointment.weekday,
      appointment.startTime,
      appointment.durationMinutes,
      appointment.mode === "room",
      appointment.spaceId,
    ],
  );
  return result.rows;
}

async function addAlbaDemoAppointment(client, appointment) {
  const existing = await client.query(
    `SELECT 1 FROM buqfit.booking_occurrences WHERE id = $1::uuid`,
    [appointment.occurrenceId],
  );
  if (existing.rowCount) return false;

  await client.query(
    `INSERT INTO buqfit.orders
       (id, client_actor_id, professional_id, service_id, space_id, mode,
        seats, status, subtotal_service_cents, service_commission_cents,
        subtotal_space_cents, space_commission_cents, total_cents)
     SELECT $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, 1,
            'paid', 3800, 380, $7::integer, $8::integer, $9::integer
     WHERE EXISTS (
       SELECT 1 FROM buqfit.actors WHERE id = $2::uuid AND is_demo
     ) AND EXISTS (
       SELECT 1 FROM buqfit.professionals p
       JOIN buqfit.actors a ON a.id = p.actor_id
       JOIN buqfit.services s ON s.id = $4::uuid AND s.professional_id = p.id
       WHERE p.id = $3::uuid AND a.is_demo
     )
     ON CONFLICT (id) DO NOTHING`,
    [
      appointment.orderId,
      appointment.clientId,
      ALBA_PROFESSIONAL_ID,
      ALBA_SERVICE_ID,
      appointment.spaceId,
      appointment.mode,
      appointment.spaceCents,
      appointment.spaceCommissionCents,
      appointment.totalCents,
    ],
  );
  const order = await client.query(
    `SELECT 1 FROM buqfit.orders WHERE id = $1::uuid`,
    [appointment.orderId],
  );
  if (!order.rowCount) return false;

  const slots = await findAlbaAppointmentSlots(client, appointment);
  for (const slot of slots) {
    await client.query("SAVEPOINT alba_calendar_seed");
    try {
      await client.query(
        `INSERT INTO buqfit.booking_occurrences
           (id, order_id, service_date, starts_at, ends_at, status, location_id,
            x_service_cents, z_service_commission_cents, y_space_cents,
            w_space_commission_cents)
         VALUES ($1::uuid, $2::uuid, $3::date, $4::timestamptz, $5::timestamptz,
                 'confirmed', $6::uuid, 3800, 380, $7::integer, $8::integer)
         ON CONFLICT (id) DO NOTHING`,
        [
          appointment.occurrenceId,
          appointment.orderId,
          slot.service_date,
          slot.starts_at,
          slot.ends_at,
          appointment.locationId,
          appointment.spaceCents,
          appointment.spaceCommissionCents,
        ],
      );
      const professionalAllocation = await client.query(
        `INSERT INTO buqfit.resource_allocations
           (resource_kind, resource_id, location_id, service_date, starts_at,
            ends_at, order_id, status)
         VALUES ('professional', $1::uuid, $2::uuid, $3::date, $4::timestamptz,
                 $5::timestamptz, $6::uuid, 'confirmed')
         ON CONFLICT ON CONSTRAINT resource_allocations_no_overlap DO NOTHING
         RETURNING id`,
        [
          ALBA_PROFESSIONAL_ID,
          appointment.locationId,
          slot.service_date,
          slot.starts_at,
          slot.ends_at,
          appointment.orderId,
        ],
      );
      if (!professionalAllocation.rowCount) {
        await client.query("ROLLBACK TO SAVEPOINT alba_calendar_seed");
        await client.query("RELEASE SAVEPOINT alba_calendar_seed");
        continue;
      }

      if (appointment.spaceId) {
        const spaceAllocation = await client.query(
          `INSERT INTO buqfit.resource_allocations
             (resource_kind, resource_id, location_id, service_date, starts_at,
              ends_at, order_id, status)
           VALUES ('space', $1::uuid, $2::uuid, $3::date, $4::timestamptz,
                   $5::timestamptz, $6::uuid, 'confirmed')
           ON CONFLICT ON CONSTRAINT resource_allocations_no_overlap DO NOTHING
           RETURNING id`,
          [
            appointment.spaceId,
            appointment.locationId,
            slot.service_date,
            slot.starts_at,
            slot.ends_at,
            appointment.orderId,
          ],
        );
        if (!spaceAllocation.rowCount) {
          await client.query("ROLLBACK TO SAVEPOINT alba_calendar_seed");
          await client.query("RELEASE SAVEPOINT alba_calendar_seed");
          continue;
        }
      }

      await client.query(
        `INSERT INTO buqfit.order_lines
           (occurrence_id, line_type, description, amount_cents)
         VALUES
           ($1::uuid, 'service', $2, 3800),
           ($1::uuid, 'service_commission', 'Comisión del servicio · ejemplo 10%', 380),
           ($1::uuid, 'space', $3, $4::integer),
           ($1::uuid, 'space_commission', 'Comisión del espacio · ejemplo 12%', $5::integer)
         ON CONFLICT (occurrence_id, line_type) DO NOTHING`,
        [
          appointment.occurrenceId,
          appointment.serviceDescription,
          appointment.spaceId ? "Uso de Patio Move" : "Uso del espacio",
          appointment.spaceCents,
          appointment.spaceCommissionCents,
        ],
      );
      const payment = await client.query(
        `INSERT INTO buqfit.payment_attempts
           (order_id, provider, provider_reference, status, amount_cents)
         VALUES ($1::uuid, 'fake', $2, 'succeeded', $3::integer)
         ON CONFLICT (order_id) DO UPDATE
         SET status = 'succeeded', amount_cents = EXCLUDED.amount_cents
         RETURNING id`,
        [
          appointment.orderId,
          `seed:${appointment.orderId}`,
          appointment.totalCents,
        ],
      );
      await client.query(
        `INSERT INTO buqfit.payment_events
           (provider, provider_event_id, payment_attempt_id, event_type)
         VALUES ('fake', $1, $2::uuid, 'seed.succeeded')
         ON CONFLICT (provider, provider_event_id) DO NOTHING`,
        [`seed:${appointment.orderId}`, payment.rows[0].id],
      );
      await client.query("RELEASE SAVEPOINT alba_calendar_seed");
      return true;
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT alba_calendar_seed");
      await client.query("RELEASE SAVEPOINT alba_calendar_seed");
      if (error?.code === "23P01") continue;
      throw error;
    }
  }
  return false;
}

export async function addAlbaDemoAppointments(client) {
  if (!(await ensureAlbaDemoService(client))) return 0;
  let added = 0;
  for (const appointment of ALBA_DEMO_APPOINTMENTS) {
    if (await addAlbaDemoAppointment(client, appointment)) added += 1;
  }
  return added;
}

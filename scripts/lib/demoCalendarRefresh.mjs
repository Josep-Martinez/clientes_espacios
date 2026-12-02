export async function getMovableDemoClassSessionIds(client, fixtureIds) {
  if (fixtureIds.length === 0) return [];

  const { rows } = await client.query(
    `SELECT c.id
     FROM buqfit.class_sessions c
     JOIN buqfit.professionals p ON p.id = c.professional_id
     JOIN buqfit.actors a ON a.id = p.actor_id
     WHERE c.id = ANY($1::uuid[])
       AND a.is_demo
       AND NOT EXISTS (
         SELECT 1
         FROM buqfit.booking_occurrences occurrence
         WHERE occurrence.class_session_id = c.id
       )
       AND NOT EXISTS (
         SELECT 1
         FROM buqfit.seat_allocations allocation
         WHERE allocation.class_session_id = c.id
       )
       AND NOT EXISTS (
         SELECT 1
         FROM buqfit.waitlist_entries entry
         WHERE entry.class_session_id = c.id
       )
     ORDER BY c.id`,
    [fixtureIds],
  );

  return rows.map(({ id }) => id);
}

export async function getMovableDemoBookingOccurrenceIds(client, fixtureIds) {
  if (fixtureIds.length === 0) return [];

  const { rows } = await client.query(
    `SELECT b.id
     FROM buqfit.booking_occurrences b
     JOIN buqfit.orders o ON o.id = b.order_id
     JOIN buqfit.actors ca ON ca.id = o.client_actor_id
     JOIN buqfit.professionals p ON p.id = o.professional_id
     JOIN buqfit.actors pa ON pa.id = p.actor_id
     WHERE b.id = ANY($1::uuid[])
       AND b.class_session_id IS NULL
       AND b.status = 'confirmed'
       AND ca.is_demo
       AND pa.is_demo
     ORDER BY b.id`,
    [fixtureIds],
  );

  return rows.map(({ id }) => id);
}

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMovableDemoBookingOccurrenceIds,
  getMovableDemoClassSessionIds,
} from "../scripts/lib/demoCalendarRefresh.mjs";

test("solo devuelve clases demo sin reservas, plazas ni lista de espera", async () => {
  const sessionId = "60000000-0000-4000-8000-000000000003";
  let query;
  const client = {
    async query(sql, values) {
      query = { sql, values };
      return { rows: [{ id: sessionId }] };
    },
  };

  const result = await getMovableDemoClassSessionIds(client, [sessionId]);

  assert.deepEqual(result, [sessionId]);
  assert.deepEqual(query.values, [[sessionId]]);
  assert.match(query.sql, /a\.is_demo/);
  assert.match(query.sql, /NOT EXISTS[\s\S]*booking_occurrences/);
  assert.match(query.sql, /NOT EXISTS[\s\S]*seat_allocations/);
  assert.match(query.sql, /NOT EXISTS[\s\S]*waitlist_entries/);
});

test("no consulta la base cuando no hay IDs de clases demo", async () => {
  const client = {
    async query() {
      assert.fail("No debe ejecutar SQL con una lista vacía");
    },
  };

  assert.deepEqual(await getMovableDemoClassSessionIds(client, []), []);
});

test("solo devuelve reservas demo confirmadas que no pertenecen a una clase", async () => {
  const occurrenceId = "71000000-0000-4000-8000-000000000003";
  let query;
  const client = {
    async query(sql, values) {
      query = { sql, values };
      return { rows: [{ id: occurrenceId }] };
    },
  };

  const result = await getMovableDemoBookingOccurrenceIds(client, [
    occurrenceId,
  ]);

  assert.deepEqual(result, [occurrenceId]);
  assert.deepEqual(query.values, [[occurrenceId]]);
  assert.match(query.sql, /b\.class_session_id IS NULL/);
  assert.match(query.sql, /b\.status = 'confirmed'/);
  assert.match(query.sql, /ca\.is_demo/);
  assert.match(query.sql, /pa\.is_demo/);
});

test("no consulta la base cuando no hay IDs de reservas demo", async () => {
  const client = {
    async query() {
      assert.fail("No debe ejecutar SQL con una lista vacía");
    },
  };

  assert.deepEqual(await getMovableDemoBookingOccurrenceIds(client, []), []);
});

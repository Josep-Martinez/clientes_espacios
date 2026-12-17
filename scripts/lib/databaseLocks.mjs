export const DATABASE_LIFECYCLE_LOCK_ID = 881_204_771;

export async function withDatabaseLifecycleLock(client, callback) {
  await client.query("SELECT pg_advisory_lock($1)", [
    DATABASE_LIFECYCLE_LOCK_ID,
  ]);

  try {
    return await callback();
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [
      DATABASE_LIFECYCLE_LOCK_ID,
    ]);
  }
}

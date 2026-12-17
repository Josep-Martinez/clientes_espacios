export async function finalizeLegacyImport(
  client,
  archiveSha256,
  enableRuntimeLogin,
) {
  await client.query("BEGIN");
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS public.buqfit_seed_runs (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    await client.query(
      "INSERT INTO public.buqfit_seed_runs(name) VALUES('development') ON CONFLICT DO NOTHING",
    );
    await enableRuntimeLogin();
    const receipt = await client.query(
      `UPDATE public.buqfit_legacy_imports
          SET status='completed',completed_at=now()
        WHERE archive_sha256=$1 AND status='pending'`,
      [archiveSha256],
    );
    if (receipt.rowCount !== 1) {
      throw new Error("No se pudo confirmar el recibo de importación.");
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

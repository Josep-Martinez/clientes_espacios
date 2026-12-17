export async function recoverEmptyFailedLegacyImport({
  client,
  archiveSha256,
  readRowCounts,
  enableRuntimeLogin,
}) {
  const rowCounts = await readRowCounts();
  const counts = Object.values(rowCounts);
  if (counts.length === 0 || counts.some((count) => count !== 0)) return false;

  await client.query("BEGIN");
  try {
    const result = await client.query(
      `DELETE FROM public.buqfit_legacy_imports
        WHERE archive_sha256=$1 AND status='pending'`,
      [archiveSha256],
    );
    if (result.rowCount !== 1) {
      throw new Error("No existe un recibo pendiente para limpiar.");
    }
    await enableRuntimeLogin();
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      throw new Error(
        "No se pudo completar la recuperación segura de la importación.",
      );
    }
    throw error;
  }

  return true;
}

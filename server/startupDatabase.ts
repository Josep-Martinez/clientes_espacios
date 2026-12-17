export async function readActorsForStartup(
  readActors: () => Promise<unknown>,
): Promise<void> {
  try {
    await readActors();
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : null;
    if (code === "42501") {
      const permissionError = new Error(
        "PostgreSQL denegó la lectura de buqfit.actors.",
        { cause: error },
      );
      Object.assign(permissionError, { code: "BUQFIT_ACTORS_PERMISSION" });
      throw permissionError;
    }
    throw error;
  }
}

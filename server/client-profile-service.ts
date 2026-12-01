import type { Pool } from "pg";
import { inTransaction } from "./db.ts";
import { ApiError, type ActorContext } from "./contracts.ts";

type ContactMethod = "email" | "phone";
type ClientProfileRow = {
  display_name: string;
  contact_method: ContactMethod | null;
  contact_value: string | null;
  preferred_location_id: string | null;
  service_interests: string[] | null;
};

function requireClient(actor: ActorContext): void {
  if (!actor.roles.includes("client"))
    throw new ApiError(
      403,
      "Necesitas un perfil cliente para gestionar estos datos.",
      "client_role_required",
    );
}

function toClientProfile(row: ClientProfileRow) {
  const serviceInterests = row.service_interests ?? [];
  return {
    name: row.display_name,
    contactMethod: row.contact_method,
    contactValue: row.contact_value ?? "",
    preferredLocationId: row.preferred_location_id,
    serviceInterests,
    isComplete: Boolean(
      row.display_name.trim() &&
      row.contact_method &&
      row.contact_value &&
      row.preferred_location_id &&
      serviceInterests.length > 0,
    ),
  };
}

export async function getClientProfile(
  pool: Pool,
  actor: ActorContext,
): Promise<ReturnType<typeof toClientProfile>> {
  requireClient(actor);
  const result = await pool.query<ClientProfileRow>(
    `SELECT a.display_name,cp.contact_method,cp.contact_value,
            cp.preferred_location_id,cp.service_interests
       FROM buqfit.actors a
       LEFT JOIN buqfit.client_profiles cp ON cp.actor_id=a.id
      WHERE a.id=$1`,
    [actor.actorId],
  );
  const row = result.rows[0];
  if (!row)
    throw new ApiError(
      404,
      "Perfil cliente no encontrado.",
      "client_not_found",
    );
  return toClientProfile(row);
}

function normalizeContact(method: ContactMethod, value: string): string {
  const normalized = value.trim();
  if (method === "email") {
    const email = normalized.toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new ApiError(
        422,
        "Introduce un correo electrónico válido.",
        "invalid_client_contact",
      );
    return email;
  }
  const phone = normalized.replace(/[\s()-]/g, "");
  if (!/^\+?[1-9]\d{7,14}$/.test(phone))
    throw new ApiError(
      422,
      "Introduce un teléfono válido con prefijo internacional si lo necesitas.",
      "invalid_client_contact",
    );
  return phone;
}

export async function updateClientProfile(
  pool: Pool,
  actor: ActorContext,
  input: {
    name: string;
    contactMethod: ContactMethod;
    contactValue: string;
    preferredLocationId: string;
    serviceInterests: string[];
  },
): Promise<ReturnType<typeof toClientProfile>> {
  requireClient(actor);
  const name = input.name.trim().replace(/\s+/g, " ");
  const contactValue = normalizeContact(
    input.contactMethod,
    input.contactValue,
  );
  const serviceInterests = input.serviceInterests;
  if (
    name.length < 2 ||
    name.length > 120 ||
    !input.preferredLocationId ||
    !Array.isArray(serviceInterests) ||
    serviceInterests.length < 1 ||
    serviceInterests.length > 12 ||
    new Set(serviceInterests).size !== serviceInterests.length ||
    serviceInterests.some(
      (interest) => typeof interest !== "string" || !interest.trim(),
    )
  )
    throw new ApiError(
      422,
      "Completa todos los campos obligatorios del perfil.",
      "invalid_client_profile",
    );

  const saved = await inTransaction(pool, async (client) => {
    const location = await client.query<{ is_online: boolean }>(
      "SELECT is_online FROM buqfit.locations WHERE id=$1",
      [input.preferredLocationId],
    );
    if (!location.rowCount || location.rows[0].is_online)
      throw new ApiError(
        422,
        "Elige una zona presencial disponible.",
        "invalid_client_location",
      );

    const availableCategories = await client.query<{ category: string }>(
      "SELECT DISTINCT category FROM buqfit.services ORDER BY category",
    );
    const allowed = new Set(
      availableCategories.rows.map((row) => row.category),
    );
    if (serviceInterests.some((interest) => !allowed.has(interest)))
      throw new ApiError(
        422,
        "Actualiza los servicios de interés con las opciones disponibles.",
        "invalid_service_interests",
      );

    await client.query("UPDATE buqfit.actors SET display_name=$2 WHERE id=$1", [
      actor.actorId,
      name,
    ]);
    await client.query(
      `INSERT INTO buqfit.client_profiles
         (actor_id,contact_method,contact_value,preferred_location_id,service_interests)
       VALUES($1,$2,$3,$4,$5::text[])
       ON CONFLICT(actor_id) DO UPDATE SET
         contact_method=EXCLUDED.contact_method,
         contact_value=EXCLUDED.contact_value,
         preferred_location_id=EXCLUDED.preferred_location_id,
         service_interests=EXCLUDED.service_interests,
         updated_at=now()`,
      [
        actor.actorId,
        input.contactMethod,
        contactValue,
        input.preferredLocationId,
        serviceInterests,
      ],
    );
    const result = await client.query<ClientProfileRow>(
      `SELECT a.display_name,cp.contact_method,cp.contact_value,
              cp.preferred_location_id,cp.service_interests
         FROM buqfit.actors a JOIN buqfit.client_profiles cp ON cp.actor_id=a.id
        WHERE a.id=$1`,
      [actor.actorId],
    );
    return result.rows[0];
  });
  return toClientProfile(saved);
}

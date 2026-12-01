import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { inTransaction } from "./db.ts";
import { ApiError, type ActorContext, type BookingMode } from "./contracts.ts";

const SPECIALTIES = [
  "strength",
  "hypertrophy",
  "conditioning",
  "mobility",
  "sports_performance",
  "running",
] as const;
const CLIENT_GROUPS = [
  "beginners",
  "returning_to_exercise",
  "older_adults",
  "recreational_athletes",
  "competitive_athletes",
] as const;
const BOOKING_MODES: readonly BookingMode[] = ["room", "gym", "home", "online"];

type MediaKind = "avatar" | "gallery";
type ServiceInput = {
  name: string;
  category: string;
  description: string;
  format: "individual" | "group";
  durationMinutes: number;
  priceCents: number;
  modalities: BookingMode[];
  requiredEquipment: string[];
  groupCapacity: number | null;
  classActivity: string | null;
  qualificationScopeCode: string;
  servesMinors: boolean;
  preparationNotes: string;
  cancellationNoticeHours: number;
  rescheduleNoticeHours: number;
};

function requireProfessional(actor: ActorContext): string {
  if (!actor.roles.includes("professional") || !actor.professionalId)
    throw new ApiError(
      403,
      "No tienes un perfil profesional.",
      "professional_role_required",
    );
  return actor.professionalId;
}

function cleanText(value: string): string {
  return value.trim();
}

function validateStringList(
  value: string[],
  allowed: readonly string[],
  maxItems: number,
): boolean {
  return (
    Array.isArray(value) &&
    value.length <= maxItems &&
    new Set(value).size === value.length &&
    value.every((item) => allowed.includes(item))
  );
}

function safeVideoUrl(value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ApiError(
      422,
      "El enlace de vídeo no es válido.",
      "invalid_video_url",
    );
  }
  if (
    url.protocol !== "https:" ||
    ![
      "youtube.com",
      "www.youtube.com",
      "youtu.be",
      "vimeo.com",
      "www.vimeo.com",
    ].includes(url.hostname.toLowerCase())
  )
    throw new ApiError(
      422,
      "Usa un enlace HTTPS de YouTube o Vimeo.",
      "invalid_video_url",
    );
  return url.toString();
}

export async function getProfessionalProfile(
  pool: Pool,
  actor: ActorContext,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const [profile, media, spaces] = await Promise.all([
    pool.query<{
      id: string;
      headline: string;
      bio: string;
      public_zone: string;
      specialties: string[];
      client_groups: string[];
      intro_video_url: string | null;
    }>(
      `SELECT id,headline,bio,public_zone,specialties,client_groups,intro_video_url
         FROM buqfit.professionals WHERE id=$1`,
      [professionalId],
    ),
    pool.query<{
      id: string;
      media_kind: MediaKind;
      file_name: string;
      position: number;
      created_at: Date;
    }>(
      `SELECT id,media_kind,file_name,position,created_at
         FROM buqfit.professional_media WHERE professional_id=$1
        ORDER BY CASE WHEN media_kind='avatar' THEN 0 ELSE 1 END,position,created_at`,
      [professionalId],
    ),
    pool.query<{
      id: string;
      name: string;
      location_name: string;
    }>(
      `SELECT s.id,s.name,l.name AS location_name
         FROM buqfit.professional_spaces ps
         JOIN buqfit.spaces s ON s.id=ps.space_id
         JOIN buqfit.locations l ON l.id=s.location_id
        WHERE ps.professional_id=$1 AND s.kind='gym' ORDER BY s.name`,
      [professionalId],
    ),
  ]);
  const row = profile.rows[0];
  if (!row)
    throw new ApiError(404, "Perfil no encontrado.", "profile_not_found");
  const mediaItems = media.rows.map((item) => ({
    id: item.id,
    kind: item.media_kind,
    fileName: item.file_name,
    position: item.position,
    url: `/api/public/professional-media/${item.id}`,
    createdAt: item.created_at.toISOString(),
  }));
  return {
    id: row.id,
    headline: row.headline,
    bio: row.bio,
    publicZone: row.public_zone,
    specialties: row.specialties,
    clientGroups: row.client_groups,
    introVideoUrl: row.intro_video_url,
    profileImageUrl:
      mediaItems.find((item) => item.kind === "avatar")?.url ?? null,
    media: mediaItems,
    spaces: spaces.rows.map((space) => ({
      id: space.id,
      name: space.name,
      locationName: space.location_name,
      associationStatus: "declared",
    })),
  };
}

export async function updateProfessionalProfile(
  pool: Pool,
  actor: ActorContext,
  input: {
    headline: string;
    bio: string;
    publicZone: string;
    specialties: string[];
    clientGroups: string[];
    introVideoUrl: string | null;
  },
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const headline = cleanText(input.headline);
  const bio = cleanText(input.bio);
  const publicZone = cleanText(input.publicZone);
  if (
    headline.length < 2 ||
    headline.length > 120 ||
    bio.length < 10 ||
    bio.length > 1200 ||
    publicZone.length < 2 ||
    publicZone.length > 120 ||
    !validateStringList(input.specialties, SPECIALTIES, 6) ||
    !validateStringList(input.clientGroups, CLIENT_GROUPS, 5)
  )
    throw new ApiError(422, "Revisa los datos del perfil.", "invalid_profile");
  const videoUrl = safeVideoUrl(input.introVideoUrl);
  const saved = await pool.query(
    `UPDATE buqfit.professionals
        SET headline=$2,bio=$3,public_zone=$4,specialties=$5::text[],client_groups=$6::text[],intro_video_url=$7
      WHERE id=$1`,
    [
      professionalId,
      headline,
      bio,
      publicZone,
      input.specialties,
      input.clientGroups,
      videoUrl,
    ],
  );
  if (!saved.rowCount)
    throw new ApiError(404, "Perfil no encontrado.", "profile_not_found");
  return getProfessionalProfile(pool, actor);
}

export async function getProfessionalSpaceOptions(
  pool: Pool,
  actor: ActorContext,
): Promise<Array<Record<string, unknown>>> {
  const professionalId = requireProfessional(actor);
  const result = await pool.query<{
    id: string;
    name: string;
    location_name: string;
    is_linked: boolean;
  }>(
    `SELECT s.id,s.name,l.name AS location_name,
            EXISTS(SELECT 1 FROM buqfit.professional_spaces ps
                    WHERE ps.professional_id=$1 AND ps.space_id=s.id) AS is_linked
       FROM buqfit.spaces s JOIN buqfit.locations l ON l.id=s.location_id
      WHERE s.kind='gym' ORDER BY s.name`,
    [professionalId],
  );
  return result.rows.map((space) => ({
    id: space.id,
    name: space.name,
    locationName: space.location_name,
    linked: space.is_linked,
  }));
}

export async function replaceProfessionalSpaces(
  pool: Pool,
  actor: ActorContext,
  spaceIds: string[],
): Promise<Array<Record<string, unknown>>> {
  const professionalId = requireProfessional(actor);
  if (
    !Array.isArray(spaceIds) ||
    spaceIds.length > 20 ||
    new Set(spaceIds).size !== spaceIds.length
  )
    throw new ApiError(422, "Selecciona hasta 20 gimnasios.", "invalid_spaces");
  await inTransaction(pool, async (client) => {
    if (spaceIds.length) {
      const available = await client.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM buqfit.spaces WHERE id=ANY($1::uuid[]) AND kind='gym'",
        [spaceIds],
      );
      if (available.rows[0].total !== spaceIds.length)
        throw new ApiError(
          422,
          "Solo puedes vincular gimnasios activos.",
          "invalid_spaces",
        );
    }
    await client.query(
      "DELETE FROM buqfit.professional_spaces WHERE professional_id=$1",
      [professionalId],
    );
    for (const spaceId of spaceIds)
      await client.query(
        "INSERT INTO buqfit.professional_spaces(professional_id,space_id) VALUES($1,$2)",
        [professionalId, spaceId],
      );
  });
  return getProfessionalSpaceOptions(pool, actor);
}

function normalizeService(input: ServiceInput): ServiceInput {
  const name = cleanText(input.name);
  const category = cleanText(input.category);
  const description = cleanText(input.description);
  const preparationNotes = cleanText(input.preparationNotes);
  const classActivity = input.classActivity?.trim() || null;
  if (
    name.length < 3 ||
    name.length > 120 ||
    category.length < 2 ||
    category.length > 80 ||
    description.length < 10 ||
    description.length > 1200 ||
    preparationNotes.length > 500 ||
    !["individual", "group"].includes(input.format) ||
    !Number.isInteger(input.durationMinutes) ||
    input.durationMinutes < 10 ||
    input.durationMinutes > 480 ||
    !Number.isInteger(input.priceCents) ||
    input.priceCents < 100 ||
    input.priceCents > 1_000_000 ||
    !Array.isArray(input.modalities) ||
    input.modalities.length < 1 ||
    input.modalities.length > 4 ||
    new Set(input.modalities).size !== input.modalities.length ||
    input.modalities.some((mode) => !BOOKING_MODES.includes(mode)) ||
    !Array.isArray(input.requiredEquipment) ||
    input.requiredEquipment.length > 20 ||
    input.requiredEquipment.some(
      (item) => typeof item !== "string" || item.trim().length > 60,
    ) ||
    (input.format === "individual" && input.groupCapacity !== null) ||
    (input.format === "group" &&
      (input.groupCapacity === null ||
        !Number.isInteger(input.groupCapacity) ||
        input.groupCapacity < 2 ||
        input.groupCapacity > 40)) ||
    (classActivity !== null && classActivity.length > 120) ||
    input.qualificationScopeCode.trim().length < 2 ||
    input.qualificationScopeCode.length > 100 ||
    typeof input.servesMinors !== "boolean" ||
    !Number.isInteger(input.cancellationNoticeHours) ||
    input.cancellationNoticeHours < 0 ||
    input.cancellationNoticeHours > 720 ||
    !Number.isInteger(input.rescheduleNoticeHours) ||
    input.rescheduleNoticeHours < 0 ||
    input.rescheduleNoticeHours > 720
  )
    throw new ApiError(
      422,
      "Revisa los datos y el precio del servicio.",
      "invalid_service",
    );
  return {
    ...input,
    name,
    category,
    description,
    preparationNotes,
    requiredEquipment: input.requiredEquipment
      .map((item) => item.trim())
      .filter(Boolean),
    classActivity,
  };
}

function serviceData(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description,
    format: row.service_format,
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
    modalities: row.modalities,
    requiredEquipment: row.required_equipment,
    groupCapacity: row.group_capacity,
    classActivity: row.class_activity,
    qualificationScopeCode: row.qualification_scope_code,
    qualificationProfessionName:
      row.qualification_profession_name ?? row.qualification_scope_code,
    territoryCode: row.territory_code ?? "ES-VC",
    servesMinors: row.serves_minors,
    preparationNotes: row.preparation_notes,
    cancellationNoticeHours: row.cancellation_notice_hours,
    rescheduleNoticeHours: row.reschedule_notice_hours,
  };
}

async function serviceDataWithProfession(
  pool: Pool,
  row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const profession = await pool.query<{ profession_name: string }>(
    `SELECT profession_name
       FROM buqfit.professional_qualification_rules
      WHERE territory_code=$1 AND qualification_scope_code=$2 AND is_active
      ORDER BY profession_code LIMIT 1`,
    [row.territory_code ?? "ES-VC", row.qualification_scope_code],
  );
  return serviceData({
    ...row,
    qualification_profession_name: profession.rows[0]?.profession_name,
  });
}

export async function getProfessionalServiceOptions(
  pool: Pool,
  actor: ActorContext,
): Promise<Array<Record<string, unknown>>> {
  requireProfessional(actor);
  const result = await pool.query<{
    qualification_scope_code: string;
    profession_name: string;
    territory_code: string;
  }>(
    `SELECT DISTINCT qualification_scope_code,profession_name,territory_code
       FROM buqfit.professional_qualification_rules
      WHERE territory_code='ES-VC' AND is_active
        AND profession_code IN ('physical_preparer','sports_monitor')
      ORDER BY profession_name`,
  );
  return result.rows.map((item) => ({
    qualificationScopeCode: item.qualification_scope_code,
    professionName: item.profession_name,
    territoryCode: item.territory_code,
  }));
}

export async function getProfessionalServices(
  pool: Pool,
  actor: ActorContext,
): Promise<Array<Record<string, unknown>>> {
  const professionalId = requireProfessional(actor);
  const result = await pool.query(
    `SELECT s.id,s.slug,s.name,s.category,s.description,s.service_format,s.duration_minutes,s.price_cents,
            s.modalities,s.required_equipment,s.group_capacity,s.class_activity,s.qualification_scope_code,
            s.territory_code,s.serves_minors,r.profession_name AS qualification_profession_name,
            s.preparation_notes,s.cancellation_notice_hours,s.reschedule_notice_hours
       FROM buqfit.services s
       LEFT JOIN LATERAL (
         SELECT profession_name
           FROM buqfit.professional_qualification_rules
          WHERE territory_code=s.territory_code
            AND qualification_scope_code=s.qualification_scope_code
            AND is_active
          ORDER BY profession_code
          LIMIT 1
       ) r ON true
      WHERE s.professional_id=$1 ORDER BY s.name`,
    [professionalId],
  );
  return result.rows.map(serviceData);
}

async function ensureQualificationScope(
  pool: Pool,
  scopeCode: string,
): Promise<void> {
  const result = await pool.query(
    `SELECT 1 FROM buqfit.professional_qualification_rules
      WHERE territory_code='ES-VC' AND qualification_scope_code=$1 AND is_active
        AND profession_code IN ('physical_preparer','sports_monitor') LIMIT 1`,
    [scopeCode],
  );
  if (!result.rowCount)
    throw new ApiError(
      422,
      "La profesión seleccionada no tiene reglas activas para este territorio.",
      "invalid_qualification_scope",
    );
}

function slugFromName(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${normalized || "entrenamiento"}-${randomUUID().slice(0, 8)}`;
}

export async function createProfessionalService(
  pool: Pool,
  actor: ActorContext,
  rawInput: ServiceInput,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const input = normalizeService(rawInput);
  await ensureQualificationScope(pool, input.qualificationScopeCode);
  const result = await pool.query(
    `INSERT INTO buqfit.services(
       professional_id,slug,name,category,description,service_format,duration_minutes,price_cents,
       modalities,required_equipment,group_capacity,class_activity,qualification_scope_code,
       qualification_required,territory_code,serves_minors,preparation_notes,
       cancellation_notice_hours,reschedule_notice_hours
     ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::text[],$10::text[],$11,$12,$13,true,'ES-VC',$14,$15,$16,$17)
     RETURNING id,slug,name,category,description,service_format,duration_minutes,price_cents,
       modalities,required_equipment,group_capacity,class_activity,qualification_scope_code,territory_code,serves_minors,
       preparation_notes,cancellation_notice_hours,reschedule_notice_hours`,
    [
      professionalId,
      slugFromName(input.name),
      input.name,
      input.category,
      input.description,
      input.format,
      input.durationMinutes,
      input.priceCents,
      input.modalities,
      input.requiredEquipment,
      input.groupCapacity,
      input.classActivity,
      input.qualificationScopeCode,
      input.servesMinors,
      input.preparationNotes,
      input.cancellationNoticeHours,
      input.rescheduleNoticeHours,
    ],
  );
  return serviceDataWithProfession(pool, result.rows[0]);
}

export async function updateProfessionalService(
  pool: Pool,
  actor: ActorContext,
  serviceId: string,
  rawInput: ServiceInput,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const input = normalizeService(rawInput);
  await ensureQualificationScope(pool, input.qualificationScopeCode);
  const result = await pool.query(
    `UPDATE buqfit.services SET name=$3,category=$4,description=$5,service_format=$6,
       duration_minutes=$7,price_cents=$8,modalities=$9::text[],required_equipment=$10::text[],
       group_capacity=$11,class_activity=$12,qualification_scope_code=$13,
       serves_minors=$14,preparation_notes=$15,cancellation_notice_hours=$16,reschedule_notice_hours=$17
     WHERE id=$1 AND professional_id=$2
     RETURNING id,slug,name,category,description,service_format,duration_minutes,price_cents,
       modalities,required_equipment,group_capacity,class_activity,qualification_scope_code,territory_code,serves_minors,
       preparation_notes,cancellation_notice_hours,reschedule_notice_hours`,
    [
      serviceId,
      professionalId,
      input.name,
      input.category,
      input.description,
      input.format,
      input.durationMinutes,
      input.priceCents,
      input.modalities,
      input.requiredEquipment,
      input.groupCapacity,
      input.classActivity,
      input.qualificationScopeCode,
      input.servesMinors,
      input.preparationNotes,
      input.cancellationNoticeHours,
      input.rescheduleNoticeHours,
    ],
  );
  if (!result.rowCount)
    throw new ApiError(404, "Servicio no encontrado.", "service_not_found");
  return serviceDataWithProfession(pool, result.rows[0]);
}

function detectImageType(bytes: Buffer): string | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return "image/jpeg";
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
    return "image/png";
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}

function safeFileName(value: string): string {
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    decoded = value;
  }
  const name = decoded
    .replace(/[\\/\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 160);
  return name || "imagen";
}

export async function uploadProfessionalImage(
  pool: Pool,
  actor: ActorContext,
  kind: MediaKind,
  bytes: Buffer,
  fileName: string,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const contentType = detectImageType(bytes);
  if (!contentType || bytes.length < 1 || bytes.length > 4 * 1024 * 1024)
    throw new ApiError(
      422,
      "Sube una imagen JPG, PNG o WebP de hasta 4 MB.",
      "invalid_profile_image",
    );
  const name = safeFileName(fileName);
  const result = await inTransaction(pool, async (client) => {
    if (kind === "avatar") {
      await client.query(
        "DELETE FROM buqfit.professional_media WHERE professional_id=$1 AND media_kind='avatar'",
        [professionalId],
      );
    } else {
      const count = await client.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM buqfit.professional_media WHERE professional_id=$1 AND media_kind='gallery'",
        [professionalId],
      );
      if (count.rows[0].total >= 6)
        throw new ApiError(
          422,
          "La galería admite hasta 6 imágenes.",
          "gallery_limit_reached",
        );
    }
    const position =
      kind === "avatar"
        ? 0
        : (
            await client.query<{ position: number }>(
              "SELECT COALESCE(max(position),0)+1 AS position FROM buqfit.professional_media WHERE professional_id=$1 AND media_kind='gallery'",
              [professionalId],
            )
          ).rows[0].position;
    return client.query<{ id: string; created_at: Date }>(
      `INSERT INTO buqfit.professional_media(professional_id,media_kind,file_name,content_type,content,position)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,
      [professionalId, kind, name, contentType, bytes, position],
    );
  });
  const row = result.rows[0];
  return {
    id: row.id,
    kind,
    fileName: name,
    url: `/api/public/professional-media/${row.id}`,
    createdAt: row.created_at.toISOString(),
  };
}

export async function deleteProfessionalMedia(
  pool: Pool,
  actor: ActorContext,
  mediaId: string,
): Promise<{ deleted: true }> {
  const professionalId = requireProfessional(actor);
  const result = await pool.query(
    "DELETE FROM buqfit.professional_media WHERE id=$1 AND professional_id=$2",
    [mediaId, professionalId],
  );
  if (!result.rowCount)
    throw new ApiError(404, "Imagen no encontrada.", "media_not_found");
  return { deleted: true };
}

export async function getPublicProfessionalMedia(
  pool: Pool,
  mediaId: string,
): Promise<{ content: Buffer; contentType: string; fileName: string }> {
  const result = await pool.query<{
    content: Buffer;
    content_type: string;
    file_name: string;
  }>(
    `SELECT m.content,m.content_type,m.file_name
       FROM buqfit.professional_media m
      WHERE m.id=$1`,
    [mediaId],
  );
  if (!result.rowCount)
    throw new ApiError(404, "Imagen no encontrada.", "media_not_found");
  return {
    content: result.rows[0].content,
    contentType: result.rows[0].content_type,
    fileName: result.rows[0].file_name,
  };
}

export async function createProfessionalReview(
  pool: Pool,
  actor: ActorContext,
  input: { bookingOccurrenceId: string; rating: number; body: string },
): Promise<Record<string, unknown>> {
  if (!actor.roles.includes("client"))
    throw new ApiError(
      403,
      "Solo un cliente puede publicar una reseña.",
      "client_role_required",
    );
  const body = cleanText(input.body);
  if (
    !Number.isInteger(input.rating) ||
    input.rating < 1 ||
    input.rating > 5 ||
    body.length < 10 ||
    body.length > 1200
  )
    throw new ApiError(
      422,
      "La valoración debe tener de 1 a 5 estrellas y un texto de 10 a 1200 caracteres.",
      "invalid_review",
    );
  return inTransaction(pool, async (client) => {
    const booking = await client.query<{
      professional_id: string;
      client_actor_id: string;
      status: string;
      order_status: string;
      ends_at: Date;
    }>(
      `SELECT o.professional_id,o.client_actor_id,b.status,o.status AS order_status,b.ends_at
         FROM buqfit.booking_occurrences b JOIN buqfit.orders o ON o.id=b.order_id
        WHERE b.id=$1 AND o.client_actor_id=$2 FOR UPDATE OF b,o`,
      [input.bookingOccurrenceId, actor.actorId],
    );
    const row = booking.rows[0];
    if (!row)
      throw new ApiError(404, "Reserva no encontrada.", "booking_not_found");
    if (
      row.order_status !== "paid" ||
      row.status !== "confirmed" ||
      row.ends_at.getTime() >= Date.now()
    )
      throw new ApiError(
        409,
        "Solo puedes valorar una sesión completada y no cancelada.",
        "review_not_eligible",
      );
    const existing = await client.query(
      "SELECT 1 FROM buqfit.professional_reviews WHERE booking_occurrence_id=$1",
      [input.bookingOccurrenceId],
    );
    if (existing.rowCount)
      throw new ApiError(
        409,
        "Ya has valorado esta sesión.",
        "review_already_exists",
      );
    const result = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO buqfit.professional_reviews(professional_id,booking_occurrence_id,client_actor_id,rating,body)
       VALUES($1,$2,$3,$4,$5) RETURNING id,created_at`,
      [
        row.professional_id,
        input.bookingOccurrenceId,
        actor.actorId,
        input.rating,
        body,
      ],
    );
    await client.query(
      `UPDATE buqfit.professionals
          SET rating=round(((rating*review_count+$2)::numeric/(review_count+1)),1),
              review_count=review_count+1
        WHERE id=$1`,
      [row.professional_id, input.rating],
    );
    return {
      id: result.rows[0].id,
      professionalId: row.professional_id,
      rating: input.rating,
      body,
      reviewerName: "Cliente verificado",
      createdAt: result.rows[0].created_at.toISOString(),
    };
  });
}

import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { inTransaction, type PoolClient } from "./db.ts";
import { ApiError, type ActorContext } from "./contracts.ts";
import { madridTodayKey } from "./availability.ts";

const maximumDocumentBytes = 5 * 1024 * 1024;
const maximumProfessionalDocumentBytes = 50 * 1024 * 1024;
const maximumProfessionalCredentials = 100;
const monitorTransitionEffectiveDate = "2023-01-26";
const supportedMimeTypes = ["application/pdf", "image/jpeg", "image/png"];

export function assertProfessionalCredentialLimit(existingCount: number): void {
  if (!Number.isSafeInteger(existingCount) || existingCount < 0)
    throw new ApiError(
      500,
      "No se pudo comprobar el número de credenciales del perfil.",
      "invalid_credential_count",
    );
  if (existingCount >= maximumProfessionalCredentials)
    throw new ApiError(
      409,
      "El perfil ha alcanzado el límite de 100 credenciales. Actualiza una existente antes de añadir otra.",
      "professional_credential_limit_exceeded",
    );
}

export function assertProfessionalDocumentQuota(
  currentBytes: number,
  incomingBytes: number,
): void {
  if (
    !Number.isSafeInteger(currentBytes) ||
    !Number.isSafeInteger(incomingBytes) ||
    currentBytes < 0 ||
    incomingBytes < 0
  )
    throw new ApiError(
      500,
      "No se pudo calcular el almacenamiento privado del perfil.",
      "invalid_document_storage_usage",
    );
  if (currentBytes + incomingBytes > maximumProfessionalDocumentBytes)
    throw new ApiError(
      413,
      "El límite de almacenamiento privado del perfil es 50 MB. Sustituye documentos anteriores antes de añadir más.",
      "professional_document_quota_exceeded",
    );
}

interface CredentialOptionRow {
  territory_code: string;
  profession_code: string;
  profession_name: string;
  qualification_scope_code: string;
  qualification_code: string;
  qualification_name: string;
  legal_reference: string;
  legal_source_url: string;
  acceptance_deadline: string | null;
}

interface CredentialRow {
  id: string;
  credential_kind: "enabling" | "complementary";
  territory_code: string;
  qualification_scope_code: string | null;
  qualification_code: string | null;
  title: string;
  issuer: string;
  issued_on: string | null;
  transition_activity_start_date: string | null;
  valid_until: string | null;
  status: "pending" | "verified" | "rejected" | "expired";
  is_public: boolean;
  review_note: string | null;
  reviewed_at: Date | null;
  profession_code: string | null;
  profession_name: string | null;
  document_id: string | null;
  original_filename: string | null;
}

interface ComplianceRow {
  id: string | null;
  territory_code: string;
  profession_code: string;
  profession_name: string;
  requires_responsible_declaration: boolean;
  requires_professional_insurance: boolean;
  declaration_status: string;
  declaration_date: string | null;
  census_reference: string | null;
  declaration_review_note: string | null;
  insurance_status: string;
  insurance_coverage_kind: string | null;
  insurance_valid_until: string | null;
  insurance_review_note: string | null;
  works_with_minors: boolean;
  minor_certificate_status: string;
  minor_certificate_checked_at: string | null;
  minor_review_note: string | null;
  declaration_document_uploaded: boolean;
  declaration_document_id: string | null;
  insurance_document_uploaded: boolean;
  insurance_document_id: string | null;
}

export interface CredentialInput {
  kind: "enabling" | "complementary";
  territoryCode?: string;
  scopeCode?: string;
  qualificationCode?: string;
  title?: string;
  issuer: string;
  issuedOn?: string | null;
  transitionActivityStartDate?: string | null;
  validUntil?: string | null;
  isPublic: boolean;
}

export interface ComplianceInput {
  territoryCode: string;
  professionCode: string;
  declarationDate: string | null;
  censusReference: string | null;
  insuranceCoverageKind:
    | "individual"
    | "employer"
    | "professional_association"
    | "public_administration"
    | "equivalent"
    | null;
  insuranceValidUntil: string | null;
  worksWithMinors: boolean;
  minorCertificateCheckedAt: string | null;
}

function requireProfessional(actor: ActorContext): string {
  if (!actor.roles.includes("professional") || !actor.professionalId)
    throw new ApiError(
      403,
      "No tienes un perfil profesional.",
      "professional_role_required",
    );
  return actor.professionalId;
}

function requireReviewer(actor: ActorContext): void {
  if (!actor.roles.includes("credential_reviewer"))
    throw new ApiError(
      403,
      "No tienes permiso para revisar credenciales.",
      "reviewer_role_required",
    );
}

function isDate(value: string | null | undefined): value is string {
  return Boolean(
    value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(new Date(`${value}T12:00:00.000Z`).getTime()) &&
    new Date(`${value}T12:00:00.000Z`).toISOString().slice(0, 10) === value,
  );
}

function mapCredential(row: CredentialRow, now = new Date()) {
  const expired =
    row.valid_until !== null &&
    row.valid_until < madridTodayKey(now) &&
    row.status === "verified";
  return {
    id: row.id,
    kind: row.credential_kind,
    territoryCode: row.territory_code,
    scopeCode: row.qualification_scope_code,
    qualificationCode: row.qualification_code,
    professionCode: row.profession_code,
    professionName: row.profession_name,
    title: row.title,
    issuer: row.issuer,
    issuedOn: row.issued_on,
    transitionActivityStartDate: row.transition_activity_start_date,
    validUntil: row.valid_until,
    status: expired ? "expired" : row.status,
    isSample:
      row.status === "verified" &&
      (row.review_note?.startsWith("Revisión de ejemplo") ?? false),
    isPublic: row.is_public,
    reviewNote: row.review_note,
    reviewedAt: row.reviewed_at?.toISOString() ?? null,
    documentUploaded: row.document_id !== null,
    documentId: row.document_id,
    documentName: row.original_filename,
  };
}

export async function getProfessionalCredentials(
  pool: Pool,
  actor: ActorContext,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const [options, credentials, compliance] = await Promise.all([
    pool.query<CredentialOptionRow>(
      `SELECT DISTINCT r.territory_code,r.profession_code,r.profession_name,
              r.qualification_scope_code,r.qualification_code,r.qualification_name,
              r.legal_reference,r.legal_source_url,r.acceptance_deadline::text
         FROM bookfit.services s
         JOIN bookfit.professional_qualification_rules r
           ON r.territory_code=s.territory_code
          AND r.qualification_scope_code=s.qualification_scope_code
          AND r.is_active
        WHERE s.professional_id=$1
          AND (
            r.acceptance_deadline IS NULL
            OR r.acceptance_deadline >= (now() AT TIME ZONE 'Europe/Madrid')::date
          )
        ORDER BY r.profession_name,r.qualification_name`,
      [professionalId],
    ),
    pool.query<CredentialRow>(
      `SELECT c.id,c.credential_kind,c.territory_code,c.qualification_scope_code,
              c.qualification_code,COALESCE(r.qualification_name,c.title) AS title,
              c.issuer,c.issued_on::text,c.transition_activity_start_date::text,
              c.valid_until::text,c.status,c.is_public,
              c.review_note,c.reviewed_at,r.profession_code,r.profession_name,
              d.id AS document_id,d.original_filename
         FROM bookfit.professional_credentials c
         LEFT JOIN bookfit.professional_qualification_rules r
           ON r.territory_code=c.territory_code
          AND r.qualification_scope_code=c.qualification_scope_code
          AND r.qualification_code=c.qualification_code
         LEFT JOIN LATERAL (
           SELECT id,original_filename
             FROM bookfit.professional_private_documents
            WHERE credential_id=c.id
            ORDER BY created_at DESC
            LIMIT 1
         ) d ON true
        WHERE c.professional_id=$1
        ORDER BY c.created_at DESC`,
      [professionalId],
    ),
    getProfessionalComplianceRows(pool, professionalId),
  ]);
  return {
    options: options.rows.map((row) => ({
      territoryCode: row.territory_code,
      professionCode: row.profession_code,
      professionName: row.profession_name,
      scopeCode: row.qualification_scope_code,
      qualificationCode: row.qualification_code,
      qualificationName: row.qualification_name,
      legalReference: row.legal_reference,
      legalSourceUrl: row.legal_source_url,
      acceptanceDeadline: row.acceptance_deadline,
    })),
    items: credentials.rows.map((row) => mapCredential(row)),
    compliance: compliance.map(mapCompliance),
  };
}

async function getProfessionalComplianceRows(
  pool: Pick<Pool, "query">,
  professionalId: string,
): Promise<ComplianceRow[]> {
  const result = await pool.query<ComplianceRow>(
    `WITH required_professions AS (
       SELECT DISTINCT r.territory_code,r.profession_code,r.profession_name,
              bool_or(r.requires_responsible_declaration) AS requires_responsible_declaration,
              bool_or(r.requires_professional_insurance) AS requires_professional_insurance
         FROM bookfit.services s
         JOIN bookfit.professional_qualification_rules r
           ON r.territory_code=s.territory_code
          AND r.qualification_scope_code=s.qualification_scope_code
          AND r.is_active
        WHERE s.professional_id=$1
        GROUP BY r.territory_code,r.profession_code,r.profession_name
     )
     SELECT lc.id,r.territory_code,r.profession_code,r.profession_name,
            r.requires_responsible_declaration,r.requires_professional_insurance,
            COALESCE(lc.declaration_status,'missing') AS declaration_status,
            lc.declaration_date::text,lc.census_reference,lc.declaration_review_note,
            COALESCE(lc.insurance_status,'missing') AS insurance_status,
            lc.insurance_coverage_kind,lc.insurance_valid_until::text,
            lc.insurance_review_note,COALESCE(lc.works_with_minors,false) AS works_with_minors,
            CASE WHEN COALESCE(lc.works_with_minors,false)
                 THEN COALESCE(lc.minor_certificate_status,'pending')
                 ELSE 'not_applicable' END AS minor_certificate_status,
            lc.minor_certificate_checked_at::text,lc.minor_review_note,
            EXISTS(SELECT 1 FROM bookfit.professional_private_documents d
                    WHERE d.compliance_id=lc.id AND d.document_kind='declaration') AS declaration_document_uploaded,
            (SELECT d.id FROM bookfit.professional_private_documents d
              WHERE d.compliance_id=lc.id AND d.document_kind='declaration'
              ORDER BY d.created_at DESC LIMIT 1) AS declaration_document_id,
            EXISTS(SELECT 1 FROM bookfit.professional_private_documents d
                    WHERE d.compliance_id=lc.id AND d.document_kind='insurance') AS insurance_document_uploaded
            ,(SELECT d.id FROM bookfit.professional_private_documents d
              WHERE d.compliance_id=lc.id AND d.document_kind='insurance'
              ORDER BY d.created_at DESC LIMIT 1) AS insurance_document_id
       FROM required_professions r
       LEFT JOIN bookfit.professional_legal_compliance lc
         ON lc.professional_id=$1
        AND lc.territory_code=r.territory_code
        AND lc.profession_code=r.profession_code
      ORDER BY r.profession_name`,
    [professionalId],
  );
  return result.rows;
}

function mapCompliance(row: ComplianceRow) {
  const today = madridTodayKey();
  const declarationIsSample =
    row.declaration_status === "verified" &&
    (row.declaration_review_note?.startsWith("Revisión de ejemplo") ?? false);
  const insuranceIsSample =
    row.insurance_status === "verified" &&
    (row.insurance_review_note?.startsWith("Revisión de ejemplo") ?? false);
  const insuranceStatus =
    row.insurance_status === "verified" &&
    row.insurance_valid_until !== null &&
    row.insurance_valid_until < today
      ? "expired"
      : insuranceIsSample
        ? "example"
        : row.insurance_status;
  return {
    id: row.id,
    territoryCode: row.territory_code,
    professionCode: row.profession_code,
    professionName: row.profession_name,
    requiresResponsibleDeclaration: row.requires_responsible_declaration,
    declarationStatus: declarationIsSample ? "example" : row.declaration_status,
    declarationDate: row.declaration_date,
    censusReference: row.census_reference,
    declarationReviewNote: row.declaration_review_note,
    declarationDocumentUploaded: row.declaration_document_uploaded,
    declarationDocumentId: row.declaration_document_id,
    requiresProfessionalInsurance: row.requires_professional_insurance,
    insuranceStatus,
    insuranceCoverageKind: row.insurance_coverage_kind,
    insuranceValidUntil: row.insurance_valid_until,
    insuranceReviewNote: row.insurance_review_note,
    insuranceDocumentUploaded: row.insurance_document_uploaded,
    insuranceDocumentId: row.insurance_document_id,
    worksWithMinors: row.works_with_minors,
    minorCertificateStatus: row.minor_certificate_status,
    minorCertificateCheckedAt: row.minor_certificate_checked_at,
    minorReviewNote: row.minor_review_note,
  };
}

export async function createProfessionalCredential(
  pool: Pool,
  actor: ActorContext,
  input: CredentialInput,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  if (input.kind !== "enabling" && input.kind !== "complementary")
    throw new ApiError(
      422,
      "El tipo de credencial no es válido.",
      "invalid_credential_kind",
    );
  const issuer = input.issuer.trim();
  if (issuer.length < 2 || issuer.length > 180)
    throw new ApiError(
      422,
      "Indica quién expidió la credencial.",
      "invalid_issuer",
    );
  if (input.issuedOn && !isDate(input.issuedOn))
    throw new ApiError(
      422,
      "La fecha de expedición no es válida.",
      "invalid_issued_on",
    );
  if (input.validUntil && !isDate(input.validUntil))
    throw new ApiError(
      422,
      "La fecha de caducidad no es válida.",
      "invalid_valid_until",
    );
  if (input.issuedOn && input.validUntil && input.validUntil < input.issuedOn) {
    throw new ApiError(
      422,
      "La caducidad no puede ser anterior a la expedición.",
      "invalid_credential_dates",
    );
  }

  let title = input.title?.trim() ?? "";
  let territoryCode = "ES-VC";
  let scopeCode: string | null = null;
  let qualificationCode: string | null = null;
  let acceptanceDeadline: string | null = null;
  let transitionActivityStartDate: string | null = null;
  if (input.kind === "enabling") {
    if (!input.territoryCode || !input.scopeCode || !input.qualificationCode)
      throw new ApiError(
        422,
        "Selecciona la profesión, el territorio y la titulación habilitante.",
        "qualification_required",
      );
    const option = await pool.query<CredentialOptionRow>(
      `SELECT DISTINCT r.territory_code,r.profession_code,r.profession_name,
              r.qualification_scope_code,r.qualification_code,r.qualification_name,
              r.legal_reference,r.legal_source_url,r.acceptance_deadline::text
         FROM bookfit.services s
         JOIN bookfit.professional_qualification_rules r
           ON r.territory_code=s.territory_code
          AND r.qualification_scope_code=s.qualification_scope_code
          AND r.is_active
        WHERE s.professional_id=$1 AND r.territory_code=$2
          AND r.qualification_scope_code=$3 AND r.qualification_code=$4
        LIMIT 1`,
      [
        professionalId,
        input.territoryCode,
        input.scopeCode,
        input.qualificationCode,
      ],
    );
    if (!option.rowCount)
      throw new ApiError(
        422,
        "Esa titulación no está habilitada para tus servicios.",
        "qualification_not_applicable",
      );
    acceptanceDeadline = option.rows[0].acceptance_deadline;
    if (acceptanceDeadline && acceptanceDeadline < madridTodayKey())
      throw new ApiError(
        410,
        "El plazo legal de este régimen transitorio ya terminó.",
        "qualification_deadline_passed",
      );
    if (option.rows[0].qualification_code === "monitor_transition") {
      if (
        !input.transitionActivityStartDate ||
        !isDate(input.transitionActivityStartDate) ||
        input.transitionActivityStartDate > monitorTransitionEffectiveDate
      )
        throw new ApiError(
          422,
          "Indica una fecha de inicio del ejercicio no posterior al 26/01/2023; la evidencia se revisará manualmente.",
          "transition_activity_date_required",
        );
      transitionActivityStartDate = input.transitionActivityStartDate;
    } else if (input.transitionActivityStartDate) {
      throw new ApiError(
        422,
        "La fecha de inicio solo aplica al régimen transitorio.",
        "transition_activity_date_not_applicable",
      );
    }
    if (
      acceptanceDeadline &&
      input.validUntil &&
      input.validUntil > acceptanceDeadline
    )
      throw new ApiError(
        422,
        "El régimen transitorio no puede superar su fecha límite legal.",
        "qualification_deadline_exceeded",
      );
    title = option.rows[0].qualification_name;
    territoryCode = option.rows[0].territory_code;
    scopeCode = option.rows[0].qualification_scope_code;
    qualificationCode = option.rows[0].qualification_code;
  } else if (title.length < 2 || title.length > 220) {
    throw new ApiError(
      422,
      "Indica el nombre del curso o certificado complementario.",
      "invalid_credential_title",
    );
  }

  const inserted = await inTransaction(pool, async (client) => {
    const professional = await client.query<{ id: string }>(
      "SELECT id FROM bookfit.professionals WHERE id=$1 FOR UPDATE",
      [professionalId],
    );
    if (!professional.rowCount)
      throw new ApiError(
        404,
        "Perfil profesional no encontrado.",
        "professional_not_found",
      );
    const count = await client.query<{ credential_count: string }>(
      `SELECT COUNT(*)::text AS credential_count
         FROM bookfit.professional_credentials WHERE professional_id=$1`,
      [professionalId],
    );
    assertProfessionalCredentialLimit(
      Number(count.rows[0].credential_count),
    );
    const result = await client.query<{ id: string }>(
      `INSERT INTO bookfit.professional_credentials (
         professional_id,credential_kind,territory_code,qualification_scope_code,
         qualification_code,title,issuer,issued_on,transition_activity_start_date,
         valid_until,status,is_public
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10::date,'pending',$11)
       RETURNING id`,
      [
        professionalId,
        input.kind,
        territoryCode,
        scopeCode,
        qualificationCode,
        title,
        issuer,
        input.issuedOn ?? null,
        transitionActivityStartDate,
        acceptanceDeadline &&
        (!input.validUntil || input.validUntil > acceptanceDeadline)
          ? acceptanceDeadline
          : (input.validUntil ?? null),
        input.kind === "enabling" || input.isPublic,
      ],
    );
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
       VALUES($1,'professional.credential_submitted','professional_credential',$2,$3::jsonb)`,
      [actor.actorId, result.rows[0].id, JSON.stringify({ kind: input.kind })],
    );
    return result;
  });
  const details = await pool.query<CredentialRow>(
    `SELECT c.id,c.credential_kind,c.territory_code,c.qualification_scope_code,
            c.qualification_code,COALESCE(r.qualification_name,c.title) AS title,
            c.issuer,c.issued_on::text,c.transition_activity_start_date::text,
            c.valid_until::text,c.status,c.is_public,
            c.review_note,c.reviewed_at,r.profession_code,r.profession_name,
            NULL::uuid AS document_id,NULL::text AS original_filename
       FROM bookfit.professional_credentials c
       LEFT JOIN bookfit.professional_qualification_rules r
         ON r.territory_code=c.territory_code
        AND r.qualification_scope_code=c.qualification_scope_code
        AND r.qualification_code=c.qualification_code
      WHERE c.id=$1`,
    [inserted.rows[0].id],
  );
  return mapCredential(details.rows[0]);
}

function sanitizeFilename(value: string): string {
  const finalSegment = value.split(/[\\/]/).at(-1) ?? "documento";
  const cleaned = finalSegment.replace(/[^\p{L}\p{N}._-]/gu, "_").slice(0, 180);
  return cleaned || "documento";
}

function identifyMime(bytes: Buffer): string | null {
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-")
    return "application/pdf";
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255
  )
    return "image/jpeg";
  return null;
}

function validateDocument(
  bytes: Buffer,
  fileName: string,
): {
  contentType: string;
  filename: string;
} {
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 8 ||
    bytes.length > maximumDocumentBytes
  )
    throw new ApiError(
      422,
      "El documento debe pesar entre 8 bytes y 5 MB.",
      "invalid_document_size",
    );
  const contentType = identifyMime(bytes);
  if (!contentType || !supportedMimeTypes.includes(contentType))
    throw new ApiError(
      422,
      "Adjunta un PDF, JPG o PNG válido.",
      "invalid_document_type",
    );
  let decodedFileName = fileName;
  try {
    decodedFileName = decodeURIComponent(fileName);
  } catch {
    decodedFileName = "documento";
  }
  return { contentType, filename: sanitizeFilename(decodedFileName) };
}

async function enforceProfessionalDocumentQuota(
  client: PoolClient,
  professionalId: string,
  incomingBytes: number,
  replacement:
    | { credentialId: string }
    | { complianceId: string; documentKind: "declaration" | "insurance" },
): Promise<void> {
  await client.query(
    "SELECT id FROM bookfit.professionals WHERE id=$1 FOR UPDATE",
    [professionalId],
  );
  const usage =
    "credentialId" in replacement
      ? await client.query<{ bytes_used: string }>(
          `SELECT COALESCE(SUM(octet_length(content)),0)::text AS bytes_used
             FROM bookfit.professional_private_documents
            WHERE professional_id=$1
              AND credential_id IS DISTINCT FROM $2::uuid`,
          [professionalId, replacement.credentialId],
        )
      : await client.query<{ bytes_used: string }>(
          `SELECT COALESCE(SUM(octet_length(content)),0)::text AS bytes_used
             FROM bookfit.professional_private_documents
            WHERE professional_id=$1
              AND (compliance_id IS DISTINCT FROM $2::uuid OR document_kind <> $3)`,
          [professionalId, replacement.complianceId, replacement.documentKind],
        );
  assertProfessionalDocumentQuota(
    Number(usage.rows[0].bytes_used),
    incomingBytes,
  );
}

export async function uploadCredentialDocument(
  pool: Pool,
  actor: ActorContext,
  credentialId: string,
  bytes: Buffer,
  fileName: string,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const file = validateDocument(bytes, fileName);
  return inTransaction(pool, async (client) => {
    const credential = await client.query<{
      id: string;
      credential_kind: string;
    }>(
      `SELECT id,credential_kind FROM bookfit.professional_credentials
        WHERE id=$1 AND professional_id=$2 FOR UPDATE`,
      [credentialId, professionalId],
    );
    if (!credential.rowCount)
      throw new ApiError(
        404,
        "Credencial no encontrada.",
        "credential_not_found",
      );
    await enforceProfessionalDocumentQuota(
      client,
      professionalId,
      bytes.length,
      {
        credentialId,
      },
    );
    const kind =
      credential.rows[0].credential_kind === "enabling"
        ? "qualification"
        : "supplementary";
    await client.query(
      "DELETE FROM bookfit.professional_private_documents WHERE credential_id=$1",
      [credentialId],
    );
    const stored = await client.query<{ id: string }>(
      `INSERT INTO bookfit.professional_private_documents (
         professional_id,credential_id,document_kind,original_filename,content_type,content,sha256
       ) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [
        professionalId,
        credentialId,
        kind,
        file.filename,
        file.contentType,
        bytes,
        createHash("sha256").update(bytes).digest("hex"),
      ],
    );
    await client.query(
      `UPDATE bookfit.professional_credentials
          SET status='pending',review_note=NULL,reviewed_at=NULL,reviewed_by=NULL,updated_at=now()
        WHERE id=$1`,
      [credentialId],
    );
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
       VALUES($1,'professional.credential_document_uploaded','professional_credential',$2,$3::jsonb)`,
      [
        actor.actorId,
        credentialId,
        JSON.stringify({ documentId: stored.rows[0].id }),
      ],
    );
    return {
      id: credentialId,
      documentId: stored.rows[0].id,
      documentUploaded: true,
    };
  });
}

export async function updateProfessionalCompliance(
  pool: Pool,
  actor: ActorContext,
  input: ComplianceInput,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  if (input.declarationDate && !isDate(input.declarationDate))
    throw new ApiError(
      422,
      "La fecha de declaración no es válida.",
      "invalid_declaration_date",
    );
  if (input.insuranceValidUntil && !isDate(input.insuranceValidUntil))
    throw new ApiError(
      422,
      "La fecha de cobertura no es válida.",
      "invalid_insurance_date",
    );
  if (input.insuranceCoverageKind && !input.insuranceValidUntil)
    throw new ApiError(
      422,
      "Indica la fecha de vigencia de la cobertura o excepción.",
      "insurance_validity_required",
    );
  if (!input.insuranceCoverageKind && input.insuranceValidUntil)
    throw new ApiError(
      422,
      "Selecciona el tipo de cobertura antes de indicar su vigencia.",
      "insurance_coverage_required",
    );
  if (
    input.minorCertificateCheckedAt &&
    !isDate(input.minorCertificateCheckedAt)
  )
    throw new ApiError(
      422,
      "La fecha de comprobación no es válida.",
      "invalid_minor_certificate_date",
    );
  if (input.censusReference && input.censusReference.length > 120)
    throw new ApiError(
      422,
      "La referencia del censo supera el límite permitido.",
      "invalid_census_reference",
    );
  if (input.worksWithMinors && !input.minorCertificateCheckedAt)
    throw new ApiError(
      422,
      "Indica la fecha del certificado vigente para trabajar con menores.",
      "minor_certificate_required",
    );
  if (!input.worksWithMinors && input.minorCertificateCheckedAt)
    throw new ApiError(
      422,
      "La fecha de certificado solo se guarda si trabajas habitualmente con menores.",
      "minor_certificate_not_applicable",
    );

  const requirement = await pool.query<{
    requires_responsible_declaration: boolean;
    requires_professional_insurance: boolean;
  }>(
    `SELECT r.requires_responsible_declaration,r.requires_professional_insurance
       FROM bookfit.services s
       JOIN bookfit.professional_qualification_rules r
         ON r.territory_code=s.territory_code
        AND r.qualification_scope_code=s.qualification_scope_code
        AND r.profession_code=$3
        AND r.is_active
      WHERE s.professional_id=$1 AND s.territory_code=$2 LIMIT 1`,
    [professionalId, input.territoryCode, input.professionCode],
  );
  if (!requirement.rowCount)
    throw new ApiError(
      422,
      "La profesión no está vinculada a un servicio de tu perfil.",
      "compliance_profession_not_applicable",
    );

  const requiresDeclaration =
    requirement.rows[0].requires_responsible_declaration;
  const requiresInsurance = requirement.rows[0].requires_professional_insurance;
  const censusReference = input.censusReference?.trim() || null;
  if (requiresDeclaration && (!input.declarationDate || !censusReference))
    throw new ApiError(
      422,
      "Indica la fecha de presentación y la referencia del Censo para esta profesión.",
      "declaration_census_required",
    );
  if (
    requiresInsurance &&
    (!input.insuranceCoverageKind || !input.insuranceValidUntil)
  )
    throw new ApiError(
      422,
      "Indica la cobertura aplicable y su fecha de vigencia.",
      "insurance_coverage_required",
    );
  if (input.worksWithMinors) {
    const checkedAt = input.minorCertificateCheckedAt ?? "";
    const declarationDate = input.declarationDate ?? "";
    const today = madridTodayKey();
    if (
      checkedAt > today ||
      (requiresDeclaration &&
        (!declarationDate ||
          checkedAt > declarationDate ||
          checkedAt.slice(0, 4) !== declarationDate.slice(0, 4)))
    )
      throw new ApiError(
        422,
        requiresDeclaration
          ? "La comprobación debe corresponder al año de la declaración y ser anterior a su presentación."
          : "La fecha de comprobación no puede estar en el futuro.",
        "minor_check_not_current",
      );
  }

  await inTransaction(pool, async (client) => {
    const previous = await client.query<{
      id: string;
      declaration_date: string | null;
      census_reference: string | null;
      insurance_coverage_kind: string | null;
      insurance_valid_until: string | null;
    }>(
      `SELECT id,declaration_date::text,census_reference,insurance_coverage_kind,
              insurance_valid_until::text
         FROM bookfit.professional_legal_compliance
        WHERE professional_id=$1 AND territory_code=$2 AND profession_code=$3
        FOR UPDATE`,
      [professionalId, input.territoryCode, input.professionCode],
    );
    if (previous.rowCount) {
      const old = previous.rows[0];
      const declarationChanged =
        old.declaration_date !== input.declarationDate ||
        old.census_reference !== censusReference;
      const insuranceChanged =
        old.insurance_coverage_kind !== input.insuranceCoverageKind ||
        old.insurance_valid_until !== input.insuranceValidUntil;
      if (declarationChanged)
        await client.query(
          `DELETE FROM bookfit.professional_private_documents
            WHERE compliance_id=$1 AND document_kind='declaration'`,
          [old.id],
        );
      if (insuranceChanged)
        await client.query(
          `DELETE FROM bookfit.professional_private_documents
            WHERE compliance_id=$1 AND document_kind='insurance'`,
          [old.id],
        );
    }
    await client.query(
      `INSERT INTO bookfit.professional_legal_compliance (
       professional_id,territory_code,profession_code,declaration_status,
       declaration_date,census_reference,insurance_status,insurance_coverage_kind,
       insurance_valid_until,works_with_minors,minor_certificate_status,
       minor_certificate_checked_at
     ) VALUES(
       $1,$2,$3,CASE WHEN $4::date IS NULL THEN 'missing' ELSE 'pending' END,
       $4::date,$5,CASE WHEN $6::text IS NULL THEN 'missing' ELSE 'pending' END,
       $6,$7::date,$8,CASE WHEN $8::boolean THEN 'pending' ELSE 'not_applicable' END,
       $9::date
     )
     ON CONFLICT (professional_id,territory_code,profession_code) DO UPDATE SET
       declaration_status=CASE
         WHEN bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.census_reference IS DISTINCT FROM EXCLUDED.census_reference
         THEN CASE WHEN EXCLUDED.declaration_date IS NULL THEN 'missing' ELSE 'pending' END
         ELSE bookfit.professional_legal_compliance.declaration_status END,
       declaration_date=EXCLUDED.declaration_date,
       census_reference=EXCLUDED.census_reference,
       declaration_review_note=CASE
         WHEN bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.census_reference IS DISTINCT FROM EXCLUDED.census_reference
         THEN NULL ELSE bookfit.professional_legal_compliance.declaration_review_note END,
       declaration_reviewed_at=CASE
         WHEN bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.census_reference IS DISTINCT FROM EXCLUDED.census_reference
         THEN NULL ELSE bookfit.professional_legal_compliance.declaration_reviewed_at END,
       declaration_reviewed_by=CASE
         WHEN bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.census_reference IS DISTINCT FROM EXCLUDED.census_reference
         THEN NULL ELSE bookfit.professional_legal_compliance.declaration_reviewed_by END,
       insurance_status=CASE
         WHEN bookfit.professional_legal_compliance.insurance_coverage_kind IS DISTINCT FROM EXCLUDED.insurance_coverage_kind
           OR bookfit.professional_legal_compliance.insurance_valid_until IS DISTINCT FROM EXCLUDED.insurance_valid_until
         THEN CASE WHEN EXCLUDED.insurance_coverage_kind IS NULL THEN 'missing' ELSE 'pending' END
         ELSE bookfit.professional_legal_compliance.insurance_status END,
       insurance_coverage_kind=EXCLUDED.insurance_coverage_kind,
       insurance_valid_until=EXCLUDED.insurance_valid_until,
       insurance_review_note=CASE
         WHEN bookfit.professional_legal_compliance.insurance_coverage_kind IS DISTINCT FROM EXCLUDED.insurance_coverage_kind
           OR bookfit.professional_legal_compliance.insurance_valid_until IS DISTINCT FROM EXCLUDED.insurance_valid_until
         THEN NULL ELSE bookfit.professional_legal_compliance.insurance_review_note END,
       insurance_reviewed_at=CASE
         WHEN bookfit.professional_legal_compliance.insurance_coverage_kind IS DISTINCT FROM EXCLUDED.insurance_coverage_kind
           OR bookfit.professional_legal_compliance.insurance_valid_until IS DISTINCT FROM EXCLUDED.insurance_valid_until
         THEN NULL ELSE bookfit.professional_legal_compliance.insurance_reviewed_at END,
       insurance_reviewed_by=CASE
         WHEN bookfit.professional_legal_compliance.insurance_coverage_kind IS DISTINCT FROM EXCLUDED.insurance_coverage_kind
           OR bookfit.professional_legal_compliance.insurance_valid_until IS DISTINCT FROM EXCLUDED.insurance_valid_until
         THEN NULL ELSE bookfit.professional_legal_compliance.insurance_reviewed_by END,
       works_with_minors=EXCLUDED.works_with_minors,
       minor_certificate_status=CASE
         WHEN NOT EXCLUDED.works_with_minors THEN 'not_applicable'
         WHEN bookfit.professional_legal_compliance.works_with_minors IS DISTINCT FROM EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.minor_certificate_checked_at IS DISTINCT FROM EXCLUDED.minor_certificate_checked_at
         THEN 'pending'
         ELSE bookfit.professional_legal_compliance.minor_certificate_status END,
       minor_certificate_checked_at=EXCLUDED.minor_certificate_checked_at,
       minor_review_note=CASE
         WHEN NOT EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.works_with_minors IS DISTINCT FROM EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.minor_certificate_checked_at IS DISTINCT FROM EXCLUDED.minor_certificate_checked_at
         THEN NULL ELSE bookfit.professional_legal_compliance.minor_review_note END,
       minor_reviewed_at=CASE
         WHEN NOT EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.works_with_minors IS DISTINCT FROM EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.minor_certificate_checked_at IS DISTINCT FROM EXCLUDED.minor_certificate_checked_at
         THEN NULL ELSE bookfit.professional_legal_compliance.minor_reviewed_at END,
       minor_reviewed_by=CASE
         WHEN NOT EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.works_with_minors IS DISTINCT FROM EXCLUDED.works_with_minors
           OR bookfit.professional_legal_compliance.declaration_date IS DISTINCT FROM EXCLUDED.declaration_date
           OR bookfit.professional_legal_compliance.minor_certificate_checked_at IS DISTINCT FROM EXCLUDED.minor_certificate_checked_at
         THEN NULL ELSE bookfit.professional_legal_compliance.minor_reviewed_by END,
       updated_at=now()`,
      [
        professionalId,
        input.territoryCode,
        input.professionCode,
        input.declarationDate,
        censusReference,
        input.insuranceCoverageKind,
        input.insuranceValidUntil,
        input.worksWithMinors,
        input.minorCertificateCheckedAt,
      ],
    );
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,metadata)
     VALUES($1,'professional.compliance_updated','professional_compliance',$2::jsonb)`,
      [
        actor.actorId,
        JSON.stringify({
          territoryCode: input.territoryCode,
          professionCode: input.professionCode,
        }),
      ],
    );
  });
  return (await getProfessionalCredentials(pool, actor)) as Record<
    string,
    unknown
  >;
}

export async function uploadComplianceDocument(
  pool: Pool,
  actor: ActorContext,
  complianceId: string,
  kind: "declaration" | "insurance",
  bytes: Buffer,
  fileName: string,
): Promise<Record<string, unknown>> {
  const professionalId = requireProfessional(actor);
  const file = validateDocument(bytes, fileName);
  return inTransaction(pool, async (client) => {
    const compliance = await client.query<{ id: string }>(
      `SELECT id FROM bookfit.professional_legal_compliance
        WHERE id=$1 AND professional_id=$2 FOR UPDATE`,
      [complianceId, professionalId],
    );
    if (!compliance.rowCount)
      throw new ApiError(
        404,
        "Datos de cumplimiento no encontrados.",
        "compliance_not_found",
      );
    await enforceProfessionalDocumentQuota(
      client,
      professionalId,
      bytes.length,
      {
        complianceId,
        documentKind: kind,
      },
    );
    await client.query(
      "DELETE FROM bookfit.professional_private_documents WHERE compliance_id=$1 AND document_kind=$2",
      [complianceId, kind],
    );
    const stored = await client.query<{ id: string }>(
      `INSERT INTO bookfit.professional_private_documents (
         professional_id,compliance_id,document_kind,original_filename,content_type,content,sha256
       ) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [
        professionalId,
        complianceId,
        kind,
        file.filename,
        file.contentType,
        bytes,
        createHash("sha256").update(bytes).digest("hex"),
      ],
    );
    if (kind === "declaration") {
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET declaration_status='pending',declaration_review_note=NULL,
                declaration_reviewed_at=NULL,declaration_reviewed_by=NULL,updated_at=now()
          WHERE id=$1`,
        [complianceId],
      );
    } else {
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET insurance_status='pending',insurance_review_note=NULL,
                insurance_reviewed_at=NULL,insurance_reviewed_by=NULL,updated_at=now()
          WHERE id=$1`,
        [complianceId],
      );
    }
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
       VALUES($1,'professional.compliance_document_uploaded','professional_compliance',$2,$3::jsonb)`,
      [
        actor.actorId,
        complianceId,
        JSON.stringify({ documentKind: kind, documentId: stored.rows[0].id }),
      ],
    );
    return {
      complianceId,
      documentId: stored.rows[0].id,
      documentUploaded: true,
    };
  });
}

export async function getPendingReviews(
  pool: Pool,
  actor: ActorContext,
): Promise<Record<string, unknown>> {
  requireReviewer(actor);
  const [credentials, compliance] = await Promise.all([
    pool.query(
      `SELECT c.id,c.credential_kind,c.territory_code,c.qualification_scope_code,
              c.qualification_code,COALESCE(r.qualification_name,c.title) AS title,
              c.issuer,c.issued_on::text,c.transition_activity_start_date::text,
              c.valid_until::text,c.status,
              p.id AS professional_id,a.display_name AS professional_name,
              r.profession_name,d.id AS document_id,d.original_filename
         FROM bookfit.professional_credentials c
         JOIN bookfit.professionals p ON p.id=c.professional_id
         JOIN bookfit.actors a ON a.id=p.actor_id
         LEFT JOIN bookfit.professional_qualification_rules r
           ON r.territory_code=c.territory_code
          AND r.qualification_scope_code=c.qualification_scope_code
          AND r.qualification_code=c.qualification_code
         LEFT JOIN LATERAL (
           SELECT id,original_filename FROM bookfit.professional_private_documents
            WHERE credential_id=c.id ORDER BY created_at DESC LIMIT 1
         ) d ON true
        WHERE c.status='pending'
        ORDER BY c.created_at`,
    ),
    pool.query(
      `SELECT lc.id,lc.professional_id,a.display_name AS professional_name,
              lc.territory_code,lc.profession_code,r.profession_name,
              lc.declaration_status,lc.declaration_date::text,lc.census_reference,
              lc.insurance_status,lc.insurance_coverage_kind,lc.insurance_valid_until::text,
              lc.works_with_minors,lc.minor_certificate_status,lc.minor_certificate_checked_at::text,
              EXISTS(SELECT 1 FROM bookfit.professional_private_documents d
                      WHERE d.compliance_id=lc.id AND d.document_kind='declaration') AS declaration_document_uploaded,
              (SELECT d.id FROM bookfit.professional_private_documents d
                WHERE d.compliance_id=lc.id AND d.document_kind='declaration'
                ORDER BY d.created_at DESC LIMIT 1) AS declaration_document_id,
              EXISTS(SELECT 1 FROM bookfit.professional_private_documents d
                      WHERE d.compliance_id=lc.id AND d.document_kind='insurance') AS insurance_document_uploaded,
              (SELECT d.id FROM bookfit.professional_private_documents d
                WHERE d.compliance_id=lc.id AND d.document_kind='insurance'
                ORDER BY d.created_at DESC LIMIT 1) AS insurance_document_id
         FROM bookfit.professional_legal_compliance lc
         JOIN bookfit.professionals p ON p.id=lc.professional_id
         JOIN bookfit.actors a ON a.id=p.actor_id
         LEFT JOIN LATERAL (
           SELECT profession_name FROM bookfit.professional_qualification_rules r
            WHERE r.territory_code=lc.territory_code AND r.profession_code=lc.profession_code
            LIMIT 1
         ) r ON true
        WHERE lc.declaration_status='pending'
           OR lc.insurance_status='pending'
           OR lc.minor_certificate_status='pending'
        ORDER BY lc.updated_at`,
    ),
  ]);
  return {
    credentials: credentials.rows.map((row) => ({
      id: row.id,
      kind: row.credential_kind,
      territoryCode: row.territory_code,
      scopeCode: row.qualification_scope_code,
      qualificationCode: row.qualification_code,
      professionCode: row.profession_code,
      professionName: row.profession_name,
      title: row.title,
      issuer: row.issuer,
      issuedOn: row.issued_on,
      validUntil: row.valid_until,
      status: row.status,
      isPublic: false,
      reviewNote: null,
      reviewedAt: null,
      documentUploaded: row.document_id !== null,
      documentId: row.document_id,
      documentName: row.original_filename,
      professionalId: row.professional_id,
      professionalName: row.professional_name,
    })),
    compliance: compliance.rows,
  };
}

export async function getPrivateDocument(
  pool: Pool,
  actor: ActorContext,
  documentId: string,
): Promise<{ content: Buffer; contentType: string; filename: string }> {
  requireReviewer(actor);
  const result = await pool.query<{
    content: Buffer;
    content_type: string;
    original_filename: string;
  }>(
    `SELECT content,content_type,original_filename
       FROM bookfit.professional_private_documents WHERE id=$1`,
    [documentId],
  );
  if (!result.rowCount)
    throw new ApiError(404, "Documento no encontrado.", "document_not_found");
  await pool.query(
    `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
     VALUES($1,'professional.private_document_accessed','professional_private_document',$2,'{}'::jsonb)`,
    [actor.actorId, documentId],
  );
  return {
    content: result.rows[0].content,
    contentType: result.rows[0].content_type,
    filename: result.rows[0].original_filename,
  };
}

export async function reviewCredential(
  pool: Pool,
  actor: ActorContext,
  credentialId: string,
  input: { status: "verified" | "rejected"; reviewNote: string | null },
): Promise<Record<string, unknown>> {
  requireReviewer(actor);
  const note = input.reviewNote?.trim() || null;
  if (input.status === "rejected" && !note)
    throw new ApiError(
      422,
      "Indica el motivo del rechazo.",
      "review_note_required",
    );
  if (note && note.length > 500)
    throw new ApiError(
      422,
      "La nota de revisión es demasiado larga.",
      "invalid_review_note",
    );
  return inTransaction(pool, async (client) => {
    const credential = await client.query<{
      id: string;
      valid_until: string | null;
      professional_id: string;
      qualification_code: string | null;
      transition_activity_start_date: string | null;
    }>(
      `SELECT id,valid_until::text,professional_id,qualification_code,
              transition_activity_start_date::text
         FROM bookfit.professional_credentials WHERE id=$1 FOR UPDATE`,
      [credentialId],
    );
    if (!credential.rowCount)
      throw new ApiError(
        404,
        "Credencial no encontrada.",
        "credential_not_found",
      );
    if (input.status === "verified") {
      if (
        credential.rows[0].qualification_code === "monitor_transition" &&
        (!credential.rows[0].transition_activity_start_date ||
          credential.rows[0].transition_activity_start_date >
            monitorTransitionEffectiveDate)
      )
        throw new ApiError(
          409,
          "La fecha de inicio del régimen transitorio debe acreditarse antes de aprobar.",
          "transition_activity_date_required",
        );
      if (
        credential.rows[0].valid_until &&
        credential.rows[0].valid_until < madridTodayKey()
      )
        throw new ApiError(
          409,
          "La credencial está caducada.",
          "credential_expired",
        );
      const docs = await client.query(
        "SELECT 1 FROM bookfit.professional_private_documents WHERE credential_id=$1 LIMIT 1",
        [credentialId],
      );
      if (!docs.rowCount)
        throw new ApiError(
          409,
          "Falta adjuntar el documento acreditativo.",
          "credential_document_required",
        );
    }
    await client.query(
      `UPDATE bookfit.professional_credentials
          SET status=$2,review_note=$3,reviewed_at=now(),reviewed_by=$4,updated_at=now()
        WHERE id=$1`,
      [credentialId, input.status, note, actor.actorId],
    );
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
       VALUES($1,'professional.credential_reviewed','professional_credential',$2,$3::jsonb)`,
      [actor.actorId, credentialId, JSON.stringify({ status: input.status })],
    );
    return {
      id: credentialId,
      status: input.status,
      reviewedAt: new Date().toISOString(),
    };
  });
}

export async function reviewCompliance(
  pool: Pool,
  actor: ActorContext,
  complianceId: string,
  input: {
    item: "declaration" | "insurance" | "minor_certificate";
    status: "verified" | "rejected";
    reviewNote: string | null;
  },
): Promise<Record<string, unknown>> {
  requireReviewer(actor);
  const note = input.reviewNote?.trim() || null;
  if (input.status === "rejected" && !note)
    throw new ApiError(
      422,
      "Indica el motivo del rechazo.",
      "review_note_required",
    );
  if (note && note.length > 500)
    throw new ApiError(
      422,
      "La nota de revisión es demasiado larga.",
      "invalid_review_note",
    );
  return inTransaction(pool, async (client) => {
    const row = await client.query<{
      id: string;
      declaration_date: string | null;
      census_reference: string | null;
      insurance_coverage_kind: string | null;
      insurance_valid_until: string | null;
      works_with_minors: boolean;
      minor_certificate_checked_at: string | null;
    }>(
      `SELECT id,declaration_date::text,census_reference,insurance_coverage_kind,
              insurance_valid_until::text,works_with_minors,minor_certificate_checked_at::text
         FROM bookfit.professional_legal_compliance WHERE id=$1 FOR UPDATE`,
      [complianceId],
    );
    if (!row.rowCount)
      throw new ApiError(
        404,
        "Datos de cumplimiento no encontrados.",
        "compliance_not_found",
      );
    const compliance = row.rows[0];
    if (input.status === "verified" && input.item === "declaration") {
      if (!compliance.declaration_date)
        throw new ApiError(
          409,
          "Falta la fecha de presentación de la declaración.",
          "declaration_date_required",
        );
      if (!compliance.census_reference?.trim())
        throw new ApiError(
          409,
          "Falta la referencia del Censo para esta profesión.",
          "declaration_census_required",
        );
      await requireComplianceDocument(client, complianceId, "declaration");
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET declaration_status='verified',declaration_review_note=$2,
                declaration_reviewed_at=now(),declaration_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else if (input.status === "verified" && input.item === "insurance") {
      if (!compliance.insurance_coverage_kind)
        throw new ApiError(
          409,
          "Indica la cobertura o excepción aplicable.",
          "insurance_coverage_required",
        );
      if (
        !compliance.insurance_valid_until ||
        compliance.insurance_valid_until < madridTodayKey()
      ) {
        throw new ApiError(
          409,
          "La cobertura indicada está caducada o falta su fecha de vigencia.",
          "insurance_expired",
        );
      }
      await requireComplianceDocument(client, complianceId, "insurance");
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET insurance_status='verified',insurance_review_note=$2,
                insurance_reviewed_at=now(),insurance_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else if (
      input.status === "verified" &&
      input.item === "minor_certificate"
    ) {
      const checkedYear = compliance.minor_certificate_checked_at
        ? new Date(
            `${compliance.minor_certificate_checked_at}T00:00:00.000Z`,
          ).getUTCFullYear()
        : null;
      const declarationYear = compliance.declaration_date
        ? new Date(
            `${compliance.declaration_date}T00:00:00.000Z`,
          ).getUTCFullYear()
        : null;
      if (
        !compliance.works_with_minors ||
        !compliance.minor_certificate_checked_at ||
        !compliance.declaration_date ||
        checkedYear !== declarationYear ||
        compliance.minor_certificate_checked_at > compliance.declaration_date
      )
        throw new ApiError(
          409,
          "La comprobación debe corresponder al año de la declaración responsable y ser anterior a su presentación.",
          "minor_check_not_current",
        );
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET minor_certificate_status='verified',minor_review_note=$2,
                minor_reviewed_at=now(),minor_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else if (input.status === "rejected" && input.item === "declaration") {
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET declaration_status='rejected',declaration_review_note=$2,
                declaration_reviewed_at=now(),declaration_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else if (input.status === "rejected" && input.item === "insurance") {
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET insurance_status='rejected',insurance_review_note=$2,
                insurance_reviewed_at=now(),insurance_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else if (
      input.item === "minor_certificate" &&
      compliance.works_with_minors
    ) {
      await client.query(
        `UPDATE bookfit.professional_legal_compliance
            SET minor_certificate_status='rejected',minor_review_note=$2,
                minor_reviewed_at=now(),minor_reviewed_by=$3,updated_at=now()
          WHERE id=$1`,
        [complianceId, note, actor.actorId],
      );
    } else {
      throw new ApiError(
        409,
        "La comprobación de menores no aplica a este profesional.",
        "minor_check_not_applicable",
      );
    }
    await client.query(
      `INSERT INTO bookfit.audit_events(actor_id,action,entity_kind,entity_id,metadata)
       VALUES($1,'professional.compliance_reviewed','professional_compliance',$2,$3::jsonb)`,
      [
        actor.actorId,
        complianceId,
        JSON.stringify({ item: input.item, status: input.status }),
      ],
    );
    return { id: complianceId, item: input.item, status: input.status };
  });
}

async function requireComplianceDocument(
  client: PoolClient,
  complianceId: string,
  kind: "declaration" | "insurance",
): Promise<void> {
  const result = await client.query(
    `SELECT 1 FROM bookfit.professional_private_documents
      WHERE compliance_id=$1 AND document_kind=$2 LIMIT 1`,
    [complianceId, kind],
  );
  if (!result.rowCount)
    throw new ApiError(
      409,
      "Falta adjuntar el documento justificativo.",
      "compliance_document_required",
    );
}

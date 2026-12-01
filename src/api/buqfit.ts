import { activeUiLanguage, errorMessage } from "../i18n/core.ts";

export type BuqFitRole =
  "client" | "professional" | "space_manager" | "credential_reviewer";
export type BookingMode = "room" | "gym" | "home" | "online";

export interface BuqFitActor {
  actorId: string;
  name: string;
  roles: BuqFitRole[];
  professionalId: string | null;
  spaceIds: string[];
}

export interface DemoProfile {
  id: string;
  name: string;
  roles: BuqFitRole[];
  professionalId: string | null;
  spaceIds: string[];
}

export interface Location {
  id: string;
  slug: string;
  name: string;
  isOnline?: boolean;
}

export interface ClientProfileData {
  name: string;
  contactMethod: "email" | "phone" | null;
  contactValue: string;
  preferredLocationId: string | null;
  serviceInterests: string[];
  isComplete: boolean;
}

export interface Professional {
  id: string;
  slug: string;
  name: string;
  headline: string;
  bio: string;
  publicZone: string;
  publicLocationId: string;
  rating: number;
  reviewCount: number;
  categories: string[];
  yearsExperience: number | null;
  languages: string[];
  trainingApproach: string;
  specialties: string[];
  clientGroups: string[];
  introVideoUrl: string | null;
  profileImageUrl: string | null;
  gallery: Array<{ id: string; url: string; position: number }>;
  spaces: ProfessionalSpace[];
  reviews: ProfessionalReview[];
  credentials: PublicCredential[];
}

export interface ProfessionalSpace {
  id: string;
  name: string;
  locationName: string;
  associationStatus: "declared";
}

export interface ProfessionalReview {
  rating: number;
  body: string;
  reviewerName: string;
  createdAt: string;
}

export interface ProfessionalProfileData {
  id: string;
  headline: string;
  bio: string;
  publicZone: string;
  specialties: string[];
  clientGroups: string[];
  introVideoUrl: string | null;
  profileImageUrl: string | null;
  media: Array<{
    id: string;
    kind: "avatar" | "gallery";
    fileName: string;
    position: number;
    url: string;
    createdAt: string;
  }>;
  spaces: ProfessionalSpace[];
}

export interface ProfessionalService {
  id: string;
  slug: string;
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
  qualificationProfessionName: string;
  territoryCode: string;
  servesMinors: boolean;
  preparationNotes: string;
  cancellationNoticeHours: number;
  rescheduleNoticeHours: number;
}

export interface PublicCredential {
  kind: "enabling" | "complementary";
  title: string;
  professionName: string | null;
  qualificationScopeCode: string | null;
  territoryCode: string;
  status: "declared" | "verified" | "example";
  declarationDate: string | null;
}

export interface Service {
  id: string;
  slug: string;
  professionalId: string;
  professionalName: string;
  professionalHeadline: string;
  professionalZone: string;
  professionalRating: number;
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
  qualificationProfessionName: string;
  territoryCode: string;
  servesMinors: boolean;
  preparationNotes: string;
  cancellationNoticeHours: number;
  rescheduleNoticeHours: number;
}

export interface Space {
  id: string;
  slug: string;
  name: string;
  kind: "room" | "gym";
  locationId: string;
  locationName: string;
  capacity: number;
  equipment: string[];
  amenities: string[];
  description: string;
  pricePerOccurrenceCents: number;
}

export interface Catalog {
  locations: Location[];
  professionals: Professional[];
  services: Service[];
  spaces: Space[];
}

export interface ClassSession {
  id: string;
  serviceId: string;
  serviceName: string;
  professionalName: string;
  spaceId: string;
  spaceName: string;
  date: string;
  startMinute: number;
  endMinute: number;
  capacity: number;
  confirmedSeats: number;
  availableSeats: number;
}

export interface AvailableSpace {
  id: string;
  name: string;
  kind: "room" | "gym";
  locationId: string;
  locationName: string;
  pricePerOccurrenceCents: number;
}

export interface AvailabilitySlot {
  date: string;
  startMinute: number;
  endMinute: number;
  spaces: AvailableSpace[];
}

export interface CheckoutLine {
  occurrenceId: string;
  kind: "service" | "service_commission" | "space" | "space_commission";
  description: string;
  amountCents: number;
}

export interface Checkout {
  checkoutId: string;
  status: "pending" | "paid" | "failed" | "expired";
  holdExpiresAt: string | null;
  totalCents: number;
  lines: CheckoutLine[];
  occurrences: Array<{ id: string; date: string; start: string; end: string }>;
}

export type CheckoutPaymentResult = Pick<
  Checkout,
  "checkoutId" | "totalCents"
> & {
  status: Exclude<Checkout["status"], "pending">;
};

export interface AgendaEvent {
  bookingId: string;
  occurrenceId: string;
  clientActorId: string;
  clientName: string;
  professionalId: string;
  professionalName: string;
  serviceId: string;
  serviceName: string;
  spaceId: string | null;
  spaceName: string | null;
  seats: number;
  mode: BookingMode;
  date: string;
  start: string;
  end: string;
  status: "pending" | "confirmed" | "cancelled";
  hasReview: boolean;
  canReview: boolean;
}

export interface ProfessionalPreferences {
  baseLocationId: string;
  maxRadiusKm: number;
  maxTravelMinutes: number;
  bufferMinutes: number;
  trainingApproach: string;
  yearsExperience: number | null;
  languages: string[];
  modalities: BookingMode[];
}

export interface ProfessionalCredentialOption {
  territoryCode: string;
  professionCode: string;
  professionName: string;
  scopeCode: string;
  qualificationCode: string;
  qualificationName: string;
  legalReference: string;
  legalSourceUrl: string;
  acceptanceDeadline: string | null;
}

export interface ProfessionalCredential {
  id: string;
  kind: "enabling" | "complementary";
  territoryCode: string;
  scopeCode: string | null;
  qualificationCode: string | null;
  professionCode: string | null;
  professionName: string | null;
  title: string;
  issuer: string;
  issuedOn: string | null;
  transitionActivityStartDate: string | null;
  validUntil: string | null;
  status: "pending" | "verified" | "rejected" | "expired";
  isSample?: boolean;
  isPublic: boolean;
  reviewNote: string | null;
  reviewedAt: string | null;
  documentUploaded: boolean;
  documentId: string | null;
  documentName: string | null;
}

export interface ProfessionalCompliance {
  id: string | null;
  territoryCode: string;
  professionCode: string;
  professionName: string;
  requiresResponsibleDeclaration: boolean;
  declarationStatus:
    "missing" | "pending" | "verified" | "rejected" | "example";
  declarationDate: string | null;
  censusReference: string | null;
  declarationReviewNote: string | null;
  declarationDocumentUploaded: boolean;
  declarationDocumentId: string | null;
  requiresProfessionalInsurance: boolean;
  insuranceStatus:
    "missing" | "pending" | "verified" | "rejected" | "expired" | "example";
  insuranceCoverageKind: string | null;
  insuranceValidUntil: string | null;
  insuranceReviewNote: string | null;
  insuranceDocumentUploaded: boolean;
  insuranceDocumentId: string | null;
  worksWithMinors: boolean;
  minorCertificateStatus:
    "not_applicable" | "pending" | "verified" | "rejected" | "expired";
  minorCertificateCheckedAt: string | null;
  minorReviewNote: string | null;
}

export interface ProfessionalCredentialDashboard {
  options: ProfessionalCredentialOption[];
  items: ProfessionalCredential[];
  compliance: ProfessionalCompliance[];
}

export interface ReviewDashboard {
  credentials: Array<
    ProfessionalCredential & {
      professionalId: string;
      professionalName: string;
      documentId: string | null;
      documentName: string | null;
    }
  >;
  compliance: Array<Record<string, unknown>>;
}

export interface SpaceMetrics {
  confirmedOccurrences: number;
  bookedMinutes: number;
  openMinutes: number;
  utilizationPercent: number;
  grossEarningsCents: number;
  estimatedOwnerEarningsCents: number;
}

export interface InformationRequest {
  id: string;
  bookingOccurrenceId: string;
  senderActorId: string;
  senderName: string;
  recipientActorId: string;
  recipientName: string;
  recipientKind: "client" | "space_manager";
  body: string;
  readAt: string | null;
  createdAt: string;
  serviceName: string;
  serviceDate: string;
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: { message?: string; code?: string } | string | null;
}

export class BuqfitApiError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(errorMessage({ code }, activeUiLanguage()));
    this.name = "BuqfitApiError";
    this.code = code;
  }
}

function apiError(
  envelope: ApiEnvelope<unknown>,
  status: number,
): BuqfitApiError {
  const code =
    envelope.error && typeof envelope.error === "object" && envelope.error.code
      ? envelope.error.code
      : status === 401
        ? "session_required"
        : status === 403
          ? "role_forbidden"
          : status === 404
            ? "not_found"
            : status === 409
              ? "booking_conflict"
              : "internal_error";
  return new BuqfitApiError(code);
}

let csrfToken: string | null = null;

async function ensureCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  try {
    const response = await fetch("/api/csrf", { credentials: "same-origin" });
    const envelope = (await response.json()) as ApiEnvelope<{ token: string }>;
    if (!response.ok || !envelope.success || !envelope.data?.token)
      throw new BuqfitApiError("csrf_token_unavailable");
    csrfToken = envelope.data.token;
    return csrfToken;
  } catch (error) {
    if (error instanceof BuqfitApiError) throw error;
    throw new BuqfitApiError("network_error");
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method))
    headers.set("X-CSRF-Token", await ensureCsrfToken());
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      method,
      headers,
      credentials: "same-origin",
    });
  } catch {
    throw new BuqfitApiError("network_error");
  }
  let envelope: ApiEnvelope<T>;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new BuqfitApiError("invalid_server_response");
  }
  if (!response.ok || !envelope.success) {
    throw apiError(envelope as ApiEnvelope<unknown>, response.status);
  }
  return envelope.data;
}

async function uploadFile(path: string, file: File): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: "POST",
      body: file,
      headers: {
        "Content-Type": "application/octet-stream",
        "X-CSRF-Token": await ensureCsrfToken(),
        "X-File-Name": encodeURIComponent(file.name),
      },
      credentials: "same-origin",
    });
  } catch {
    throw new BuqfitApiError("document_upload_failed");
  }
  let envelope: ApiEnvelope<unknown>;
  try {
    envelope = (await response.json()) as ApiEnvelope<unknown>;
  } catch {
    throw new BuqfitApiError("invalid_server_response");
  }
  if (!response.ok || !envelope.success) {
    throw apiError(envelope, response.status);
  }
  return envelope.data;
}

async function uploadImage<T>(path: string, file: File): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: "POST",
      body: file,
      headers: {
        "Content-Type": "application/octet-stream",
        "X-CSRF-Token": await ensureCsrfToken(),
        "X-File-Name": encodeURIComponent(file.name),
      },
      credentials: "same-origin",
    });
  } catch {
    throw new BuqfitApiError("image_upload_failed");
  }
  let envelope: ApiEnvelope<T>;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new BuqfitApiError("invalid_server_response");
  }
  if (!response.ok || !envelope.success) {
    throw apiError(envelope as ApiEnvelope<unknown>, response.status);
  }
  return envelope.data;
}

export const buqfitApi = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown, idempotencyKey?: string) =>
    request<T>(path, {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: idempotencyKey
        ? { "Idempotency-Key": idempotencyKey }
        : undefined,
    }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  uploadFile,
  uploadImage,
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  idempotencyKey: () => crypto.randomUUID(),
};

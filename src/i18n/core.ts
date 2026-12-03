import { en, es, type MessageKey } from "./messages.ts";
export type { MessageKey } from "./messages.ts";

export type UiLanguage = "es" | "en";
export type LanguagePreference = UiLanguage | "auto";
export const LANGUAGE_STORAGE_KEY = "buqfit.language";
export const LOCALES: Record<UiLanguage, string> = {
  es: "es-ES",
  en: "en-GB",
};

export function detectLanguage(locales: readonly string[]): UiLanguage {
  for (const locale of locales) {
    const language = locale.trim().toLowerCase().split(/[-_]/)[0];
    if (language === "es" || language === "en") return language;
  }
  return "en";
}

export function resolveLanguage(
  preference: LanguagePreference,
  browserLocales: readonly string[],
): UiLanguage {
  return preference === "auto" ? detectLanguage(browserLocales) : preference;
}

export function translate(
  language: UiLanguage,
  key: MessageKey,
  values: Record<string, string | number> = {},
): string {
  const translated = language === "en" ? en[key] : es[key];
  const template = typeof translated === "string" ? translated : key;
  return template.replace(/\{([a-zA-Z][\w]*)\}/g, (_match, name: string) =>
    String(values[name] ?? `{${name}}`),
  );
}

export const API_ERROR_MESSAGES: Record<string, MessageKey> = {
  csrf_invalid: "La sesión ha caducado. Inicia sesión de nuevo.",
  csrf_token_unavailable: "Se ha producido un error. Inténtalo de nuevo.",
  network_error:
    "Error de conexión. Comprueba tu conexión e inténtalo de nuevo.",
  invalid_server_response: "La respuesta del servidor no es válida.",
  document_upload_failed: "Se ha producido un error. Inténtalo de nuevo.",
  image_upload_failed: "Se ha producido un error. Inténtalo de nuevo.",
  session_required: "La sesión ha caducado. Inicia sesión de nuevo.",
  role_forbidden: "No tienes permiso para realizar esta acción.",
  client_role_required: "No tienes permiso para realizar esta acción.",
  professional_role_required: "No tienes permiso para realizar esta acción.",
  reviewer_role_required: "No tienes permiso para realizar esta acción.",
  space_manager_role_required: "No tienes permiso para realizar esta acción.",
  origin_denied: "No tienes permiso para realizar esta acción.",
  not_found: "No se ha encontrado el elemento solicitado.",
  booking_not_found: "No se ha encontrado el elemento solicitado.",
  checkout_not_found: "No se ha encontrado el elemento solicitado.",
  class_not_found: "No se ha encontrado el elemento solicitado.",
  client_not_found: "No se ha encontrado el elemento solicitado.",
  compliance_not_found: "No se ha encontrado el elemento solicitado.",
  credential_not_found: "No se ha encontrado el elemento solicitado.",
  document_not_found: "No se ha encontrado el elemento solicitado.",
  media_not_found: "No se ha encontrado el elemento solicitado.",
  preferences_not_found: "No se ha encontrado el elemento solicitado.",
  professional_not_found: "No se ha encontrado el elemento solicitado.",
  profile_not_found: "No se ha encontrado el elemento solicitado.",
  request_not_found: "No se ha encontrado el elemento solicitado.",
  service_not_found: "No se ha encontrado el elemento solicitado.",
  space_not_found: "No se ha encontrado el elemento solicitado.",
  invalid_request:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_request_body:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_date: "La fecha u hora seleccionada no es válida.",
  invalid_dates: "La fecha u hora seleccionada no es válida.",
  invalid_date_range: "La fecha u hora seleccionada no es válida.",
  invalid_local_time: "La fecha u hora seleccionada no es válida.",
  nonexistent_local_time: "La fecha u hora seleccionada no es válida.",
  ambiguous_local_time: "La fecha u hora seleccionada no es válida.",
  start_time_required: "La fecha u hora seleccionada no es válida.",
  date_out_of_range: "La fecha u hora seleccionada no es válida.",
  date_range_too_large: "La fecha u hora seleccionada no es válida.",
  invalid_interval: "La fecha u hora seleccionada no es válida.",
  invalid_insurance_date:
    "La información de credenciales no cumple los requisitos.",
  invalid_issuer: "La información de credenciales no cumple los requisitos.",
  invalid_issued_on: "La fecha u hora seleccionada no es válida.",
  invalid_declaration_date: "La fecha u hora seleccionada no es válida.",
  invalid_valid_until: "La fecha u hora seleccionada no es válida.",
  booking_conflict:
    "La operación entra en conflicto con otra reserva o cambio reciente.",
  idempotency_conflict:
    "La operación entra en conflicto con otra reserva o cambio reciente.",
  duplicate_slot:
    "La operación entra en conflicto con otra reserva o cambio reciente.",
  overlapping_selected_slots:
    "La operación entra en conflicto con otra reserva o cambio reciente.",
  selected_slots_travel_conflict:
    "La operación entra en conflicto con otra reserva o cambio reciente.",
  slot_conflict: "El horario seleccionado ya no está disponible.",
  professional_unavailable: "El horario seleccionado ya no está disponible.",
  outside_professional_hours: "El horario seleccionado ya no está disponible.",
  professional_mode_unavailable:
    "La ubicación, modalidad o espacio no es compatible.",
  space_manager_unavailable:
    "La ubicación, modalidad o espacio no es compatible.",
  space_not_related: "La ubicación, modalidad o espacio no es compatible.",
  mode_not_allowed: "La ubicación, modalidad o espacio no es compatible.",
  invalid_location: "La ubicación, modalidad o espacio no es compatible.",
  invalid_spaces: "La ubicación, modalidad o espacio no es compatible.",
  space_blocked: "La ubicación, modalidad o espacio no es compatible.",
  space_closed: "La ubicación, modalidad o espacio no es compatible.",
  space_incompatible: "La ubicación, modalidad o espacio no es compatible.",
  space_not_applicable: "La ubicación, modalidad o espacio no es compatible.",
  space_required: "La ubicación, modalidad o espacio no es compatible.",
  gym_space_required: "La ubicación, modalidad o espacio no es compatible.",
  mixed_spaces: "La ubicación, modalidad o espacio no es compatible.",
  unexpected_class_session:
    "La ubicación, modalidad o espacio no es compatible.",
  invalid_seats: "La selección supera el límite permitido.",
  class_capacity: "La selección supera el límite permitido.",
  class_full: "La selección supera el límite permitido.",
  class_not_full: "La selección supera el límite permitido.",
  invalid_credential_count: "La selección supera el límite permitido.",
  gallery_limit_reached: "La selección supera el límite permitido.",
  professional_credential_limit_exceeded:
    "La selección supera el límite permitido.",
  client_profile_incomplete:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_profile:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_client_profile:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_client_contact:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_client_location:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_service_interests:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_preferences:
    "Completa los datos de perfil necesarios antes de continuar.",
  invalid_credential_kind:
    "La información de credenciales no cumple los requisitos.",
  invalid_credential_title:
    "La información de credenciales no cumple los requisitos.",
  invalid_credential_dates:
    "La información de credenciales no cumple los requisitos.",
  credential_expired:
    "La información de credenciales no cumple los requisitos.",
  credential_document_required:
    "La información de credenciales no cumple los requisitos.",
  compliance_document_required:
    "La información de credenciales no cumple los requisitos.",
  compliance_profession_not_applicable:
    "La información de credenciales no cumple los requisitos.",
  declaration_date_required:
    "La información de credenciales no cumple los requisitos.",
  declaration_census_required:
    "La información de credenciales no cumple los requisitos.",
  invalid_census_reference:
    "La información de credenciales no cumple los requisitos.",
  invalid_qualification_scope:
    "La información de credenciales no cumple los requisitos.",
  qualification_deadline_exceeded:
    "La información de credenciales no cumple los requisitos.",
  qualification_deadline_passed:
    "La información de credenciales no cumple los requisitos.",
  qualification_not_applicable:
    "La información de credenciales no cumple los requisitos.",
  qualification_required:
    "La información de credenciales no cumple los requisitos.",
  insurance_coverage_required:
    "La información de credenciales no cumple los requisitos.",
  insurance_expired: "La información de credenciales no cumple los requisitos.",
  insurance_validity_required:
    "La información de credenciales no cumple los requisitos.",
  minor_certificate_not_applicable:
    "La información de credenciales no cumple los requisitos.",
  minor_certificate_required:
    "La información de credenciales no cumple los requisitos.",
  minor_check_not_applicable:
    "La información de credenciales no cumple los requisitos.",
  minor_check_not_current:
    "La información de credenciales no cumple los requisitos.",
  invalid_minor_certificate_date:
    "La información de credenciales no cumple los requisitos.",
  transition_activity_date_not_applicable:
    "La información de credenciales no cumple los requisitos.",
  transition_activity_date_required:
    "La información de credenciales no cumple los requisitos.",
  invalid_document_size:
    "El documento no cumple los requisitos de tipo, tamaño o cuota.",
  invalid_document_type:
    "El documento no cumple los requisitos de tipo, tamaño o cuota.",
  invalid_document_storage_usage:
    "El documento no cumple los requisitos de tipo, tamaño o cuota.",
  professional_document_quota_exceeded:
    "El documento no cumple los requisitos de tipo, tamaño o cuota.",
  payment_amount_mismatch:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  idempotency_key_required:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_booking_horizon:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  service_not_eligible:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  group_uses_classes:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  class_session_required:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  cancellation_closed:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_service:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_profile_image:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_video_url:
    "No se ha podido completar la solicitud. Revisa los datos e inténtalo de nuevo.",
  invalid_review: "La reseña no se puede publicar para esta reserva.",
  invalid_review_note: "La reseña no se puede publicar para esta reserva.",
  review_note_required: "La reseña no se puede publicar para esta reserva.",
  review_already_exists: "La reseña no se puede publicar para esta reserva.",
  review_not_eligible: "La reseña no se puede publicar para esta reserva.",
  rate_limited:
    "La solicitud supera el límite de frecuencia. Espera un momento e inténtalo de nuevo.",
  request_rate_limited:
    "La solicitud supera el límite de frecuencia. Espera un momento e inténtalo de nuevo.",
  internal_error: "Se ha producido un error. Inténtalo de nuevo.",
};

export function messageKeyForErrorCode(code: string | undefined): MessageKey {
  return (
    (code && API_ERROR_MESSAGES[code]) ||
    "Se ha producido un error. Inténtalo de nuevo."
  );
}

export function errorMessage(
  error: unknown,
  language: UiLanguage,
  fallback: MessageKey = "Se ha producido un error. Inténtalo de nuevo.",
): string {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return translate(language, code ? messageKeyForErrorCode(code) : fallback);
}

export function activeUiLanguage(): UiLanguage {
  return typeof document !== "undefined" &&
    document.documentElement.lang === "es"
    ? "es"
    : "en";
}

export function activeUiLocale(): string {
  return LOCALES[activeUiLanguage()];
}

export function formatNumber(
  language: UiLanguage,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(LOCALES[language], options).format(value);
}

export function formatPercent(
  language: UiLanguage,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return formatNumber(language, value, { style: "percent", ...options });
}

export function formatMoney(language: UiLanguage, cents: number): string {
  return formatNumber(language, cents / 100, {
    style: "currency",
    currency: "EUR",
  });
}

export function formatDate(
  language: UiLanguage,
  value: string | Date,
  options: Intl.DateTimeFormatOptions = {},
): string {
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00`)
      : new Date(value);
  return new Intl.DateTimeFormat(LOCALES[language], options).format(date);
}

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  buqfitApi,
  type AgendaEvent,
  type AvailabilitySlot,
  type BuqFitActor,
  type ClientProfileData,
  type Catalog,
  type Checkout,
  type CheckoutPaymentResult,
  type ClassSession,
  type DemoProfile,
  type InformationRequest,
  type ProfessionalPreferences,
  type Service,
  type Space,
  type SpaceMetrics,
} from "./api/buqfit.ts";
import type { CalendarDateRange } from "./domain/calendar.ts";
import { AgendaView } from "./views/AgendaView.tsx";
import { HowItWorksView } from "./views/HowItWorksView.tsx";
import { ProfessionalCredentialsPanel } from "./views/ProfessionalCredentialsPanel.tsx";
import { ProfessionalProfileEditor } from "./views/ProfessionalProfileEditor.tsx";
import { ProfessionalServicesPanel } from "./views/ProfessionalServicesPanel.tsx";
import { CredentialReviewView } from "./views/CredentialReviewView.tsx";
import { ClientProfileEditor } from "./views/ClientProfileEditor.tsx";
import { useI18n } from "./i18n/index.tsx";
import type { LanguagePreference } from "./i18n/core.ts";
import { ViewErrorBoundary } from "./components/ViewErrorBoundary.tsx";

type Page =
  | "explore"
  | "agenda"
  | "client-profile"
  | "professional"
  | "spaces"
  | "requests"
  | "review"
  | "how-it-works";
type Feedback = { kind: "success" | "error" | "info"; message: string } | null;

const LANGUAGE_LABELS: Record<string, string> = {
  es: "Español",
  ca: "Valencià / Català",
  en: "English",
  fr: "Français",
  it: "Italiano",
  de: "Deutsch",
  other: "Otro",
};

const BOOKING_MODES = ["room", "gym", "home", "online"] as const;

function hasRole(
  actor: BuqFitActor | null,
  role: BuqFitActor["roles"][number],
): boolean {
  return Boolean(actor?.roles.includes(role));
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateAfter(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function plusDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  const locale = document.documentElement.lang === "es" ? "es-ES" : "en-GB";
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatTime(value: string | number): string {
  const locale = document.documentElement.lang === "es" ? "es-ES" : "en-GB";
  if (typeof value === "number") {
    return new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(2000, 0, 1, Math.floor(value / 60), value % 60));
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 5);
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function money(cents: number): string {
  const locale = document.documentElement.lang === "es" ? "es-ES" : "en-GB";
  return (cents / 100).toLocaleString(locale, {
    style: "currency",
    currency: "EUR",
  });
}

function localizedNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  const locale = document.documentElement.lang === "es" ? "es-ES" : "en-GB";
  return new Intl.NumberFormat(locale, options).format(value);
}

function serviceModeLabel(value: string): string {
  const english = document.documentElement.lang.toLowerCase().startsWith("en");
  const labels: Record<string, [string, string]> = {
    room: ["Sala", "Studio"],
    gym: ["Gimnasio", "Gym"],
    home: ["A domicilio", "At home"],
    online: ["En línea", "Online"],
  };
  const pair = labels[value];
  return pair ? pair[english ? 1 : 0] : value;
}

function professionalTagLabel(value: string): string {
  const english = document.documentElement.lang.toLowerCase().startsWith("en");
  const labels: Record<string, [string, string]> = {
    strength: ["Fuerza", "Strength"],
    hypertrophy: ["Hipertrofia", "Hypertrophy"],
    conditioning: ["Acondicionamiento", "Conditioning"],
    mobility: ["Movilidad", "Mobility"],
    sports_performance: ["Rendimiento deportivo", "Sports performance"],
    running: ["Running", "Running"],
    beginners: ["Personas que empiezan", "Beginners"],
    returning_to_exercise: [
      "Personas que retoman el ejercicio",
      "Returning to exercise",
    ],
    older_adults: ["Personas mayores", "Older adults"],
    recreational_athletes: ["Deportistas recreativos", "Recreational athletes"],
    competitive_athletes: [
      "Deportistas de competición",
      "Competitive athletes",
    ],
  };
  const pair = labels[value];
  return pair ? pair[english ? 1 : 0] : value;
}

function qualificationScopeLabel(value: string): string {
  const english = document.documentElement.lang.toLowerCase().startsWith("en");
  const labels: Record<string, [string, string]> = {
    physical_preparation: [
      "Preparación física / entrenamiento personal",
      "Physical preparation / personal training",
    ],
    basic_conditioning: [
      "Acondicionamiento físico básico",
      "Basic physical conditioning",
    ],
    fitness_group_music: [
      "Fitness grupal con soporte musical",
      "Group fitness with music",
    ],
    fitness_aquatic: ["Fitness acuático", "Aquatic fitness"],
    fitness_gym_floor: [
      "Sala de entrenamiento polivalente",
      "Multi-purpose training floor",
    ],
    formative_activity: ["Actividad formativa", "Instructional activity"],
  };
  const pair = labels[value];
  return pair ? pair[english ? 1 : 0] : value;
}

function qualificationProfessionLabel(value: string): string {
  if (!document.documentElement.lang.toLowerCase().startsWith("en"))
    return value;
  const labels: Record<string, string> = {
    "Preparador/a físico/a": "Physical trainer",
    "Monitor/a deportivo/a": "Sports instructor",
  };
  return labels[value] ?? value;
}

function initials(name: string | null | undefined): string {
  const safeName = typeof name === "string" && name.trim() ? name : "BuqFit";
  return (
    safeName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "BF"
  );
}

function startOfToday(): string {
  return dateKey(new Date());
}

function getRoleLabel(
  roles: BuqFitActor["roles"],
  t: (key: import("./i18n/messages.ts").MessageKey) => string,
): string {
  const labels: Record<BuqFitActor["roles"][number], string> = {
    client: t("Cliente"),
    professional: t("Profesional"),
    space_manager: t("Gestor de espacio"),
    credential_reviewer: t("Revisión de credenciales"),
  };
  return roles.map((role) => labels[role]).join(" · ");
}

function selectedData<T>(
  value:
    | T[]
    | {
        items?: T[];
        sessions?: T[];
        requests?: T[];
        spaces?: T[];
        profiles?: T[];
        slots?: T[];
      },
): T[] {
  if (Array.isArray(value)) return value as T[];
  const wrapped = value as {
    items?: T[];
    sessions?: T[];
    requests?: T[];
    spaces?: T[];
    profiles?: T[];
    slots?: T[];
  };
  return (
    wrapped.items ??
    wrapped.sessions ??
    wrapped.requests ??
    wrapped.spaces ??
    wrapped.profiles ??
    wrapped.slots ??
    []
  );
}

function actorFromPayload(
  payload: unknown,
  fallbackName: string,
): BuqFitActor | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const candidate = (record.actor ??
    record.me ??
    payload) as Partial<BuqFitActor>;
  if (typeof candidate.actorId !== "string" || !Array.isArray(candidate.roles))
    return null;
  return {
    actorId: candidate.actorId,
    name: typeof candidate.name === "string" ? candidate.name : fallbackName,
    roles: candidate.roles as BuqFitActor["roles"],
    professionalId: candidate.professionalId ?? null,
    spaceIds: Array.isArray(candidate.spaceIds) ? candidate.spaceIds : [],
  };
}

export default function App() {
  const { t, language, preference, setPreference, errorMessage } = useI18n();
  const [actor, setActor] = useState<BuqFitActor | null>(null);
  const [clientProfile, setClientProfile] = useState<ClientProfileData | null>(
    null,
  );
  const [clientProfileLoading, setClientProfileLoading] = useState(false);
  const [profiles, setProfiles] = useState<DemoProfile[]>([]);
  const [catalog, setCatalog] = useState<Catalog>({
    locations: [],
    professionals: [],
    services: [],
    spaces: [],
  });
  const [page, setPage] = useState<Page>("explore");
  const [sessionOpen, setSessionOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [agenda, setAgenda] = useState<AgendaEvent[]>([]);
  const agendaRangeRequest = useRef(0);
  const [requests, setRequests] = useState<InformationRequest[]>([]);
  const [checkout, setCheckout] = useState<Checkout | null>(null);

  const loadAgendaRange = useCallback(async (from: string, to: string) => {
    const requestId = agendaRangeRequest.current + 1;
    agendaRangeRequest.current = requestId;
    const result = await buqfitApi.get<
      AgendaEvent[] | { items?: AgendaEvent[] }
    >(`/agenda?from=${from}&to=${to}`);
    if (agendaRangeRequest.current === requestId)
      setAgenda(selectedData(result));
  }, []);

  const refreshAccount = useCallback(
    async (currentActor: BuqFitActor | null, range?: CalendarDateRange) => {
      if (!currentActor) {
        agendaRangeRequest.current += 1;
        setAgenda([]);
        setRequests([]);
        return;
      }
      const from = range?.from ?? startOfToday();
      const to = range?.to ?? dateAfter(90);
      const [, requestResult] = await Promise.allSettled([
        loadAgendaRange(from, to),
        buqfitApi.get<
          InformationRequest[] | { requests?: InformationRequest[] }
        >(`/information-requests`),
      ]);
      if (requestResult.status === "fulfilled")
        setRequests(selectedData(requestResult.value));
    },
    [loadAgendaRange],
  );

  const refreshCatalog = useCallback(async (query = "") => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    const suffix = params.size ? `?${params.toString()}` : "";
    const result = await buqfitApi.get<Catalog>(`/catalog${suffix}`);
    setCatalog({
      locations: result.locations ?? [],
      professionals: result.professionals ?? [],
      services: result.services ?? [],
      spaces: result.spaces ?? [],
    });
  }, []);

  const refreshClientProfile = useCallback(
    async (currentActor: BuqFitActor | null) => {
      if (!currentActor?.roles.includes("client")) {
        setClientProfile(null);
        return null;
      }
      setClientProfile(null);
      setClientProfileLoading(true);
      try {
        const profile =
          await buqfitApi.get<ClientProfileData>("/client/profile");
        setClientProfile(profile);
        return profile;
      } finally {
        setClientProfileLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    async function initialize(): Promise<void> {
      setLoading(true);
      try {
        const [meResult, catalogResult, profilesResult] =
          await Promise.allSettled([
            buqfitApi.get<unknown>("/me"),
            buqfitApi.get<Catalog>("/catalog"),
            buqfitApi.get<DemoProfile[] | { profiles?: DemoProfile[] }>(
              "/dev/profiles",
            ),
          ]);
        if (!mounted) return;
        const currentActor =
          meResult.status === "fulfilled"
            ? actorFromPayload(meResult.value, t("Cuenta demo"))
            : null;
        setActor(currentActor);
        if (catalogResult.status === "fulfilled") {
          setCatalog({
            locations: catalogResult.value.locations ?? [],
            professionals: catalogResult.value.professionals ?? [],
            services: catalogResult.value.services ?? [],
            spaces: catalogResult.value.spaces ?? [],
          });
        } else {
          setFeedback({
            kind: "error",
            message: errorMessage(
              catalogResult.reason,
              "No se pudo cargar el catálogo.",
            ),
          });
        }
        if (profilesResult.status === "fulfilled")
          setProfiles(selectedData(profilesResult.value));
        await Promise.allSettled([
          refreshAccount(currentActor),
          refreshClientProfile(currentActor),
        ]);
      } catch (error) {
        if (mounted)
          setFeedback({
            kind: "error",
            message: errorMessage(error, "No se pudo iniciar BuqFit."),
          });
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void initialize();
    return () => {
      mounted = false;
    };
  }, [refreshAccount, refreshClientProfile]);

  async function signIn(profileId: string): Promise<void> {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await buqfitApi.post<unknown>("/dev/session", {
        profileId,
      });
      const nextActor = actorFromPayload(result, t("Cuenta demo"));
      if (!nextActor)
        throw new Error(t("El servidor no devolvió el perfil seleccionado."));
      setActor(nextActor);
      setSessionOpen(false);
      setPage("explore");
      await Promise.allSettled([
        refreshAccount(nextActor),
        refreshClientProfile(nextActor),
      ]);
      setFeedback({
        kind: "success",
        message: t("Sesión iniciada como {name}.", { name: nextActor.name }),
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: errorMessage(error, "No se pudo iniciar sesión."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function signOut(): Promise<void> {
    setBusy(true);
    try {
      await buqfitApi.delete("/dev/session");
      agendaRangeRequest.current += 1;
      setActor(null);
      setClientProfile(null);
      setAgenda([]);
      setRequests([]);
      setPage("explore");
      setSessionOpen(false);
      setFeedback({ kind: "info", message: t("Has cerrado la sesión local.") });
    } catch (error) {
      setFeedback({
        kind: "error",
        message: errorMessage(error, "No se pudo cerrar la sesión."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function reloadAccount(range?: CalendarDateRange): Promise<void> {
    await refreshAccount(actor, range);
    await refreshCatalog();
  }

  const unreadCount = requests.filter(
    (request) => request.recipientActorId === actor?.actorId && !request.readAt,
  ).length;
  const clientLocations = catalog.locations.filter(
    (location) => !location.isOnline,
  );
  const clientInterestOptions = Array.from(
    new Set(catalog.services.map((service) => service.category)),
  ).sort((left, right) => left.localeCompare(right, language));

  return (
    <div className="bf-app">
      <a className="bf-skip" href="#bf-main">
        {t("Saltar al contenido")}
      </a>
      <header className="bf-header">
        <button
          aria-label={`BuqFit, ${t("Explorar").toLowerCase()}`}
          className="bf-brand"
          onClick={() => setPage("explore")}
          type="button"
        >
          <img
            alt=""
            aria-hidden="true"
            className="bf-brand-mark"
            src="/logos/buqfit-logo.svg"
          />
        </button>
        <nav aria-label={t("Navegación principal")} className="bf-nav">
          <button
            aria-current={page === "explore" ? "page" : undefined}
            onClick={() => setPage("explore")}
            type="button"
          >
            {t("Explorar")}
          </button>
          {actor && (
            <button
              aria-current={page === "agenda" ? "page" : undefined}
              onClick={() => setPage("agenda")}
              type="button"
            >
              {t("Agenda")}
            </button>
          )}
          {hasRole(actor, "client") && (
            <button
              aria-current={page === "client-profile" ? "page" : undefined}
              onClick={() => setPage("client-profile")}
              type="button"
            >
              {hasRole(actor, "professional")
                ? t("Perfil de cliente")
                : t("Mi perfil")}
            </button>
          )}
          {hasRole(actor, "professional") && (
            <button
              aria-current={page === "professional" ? "page" : undefined}
              onClick={() => setPage("professional")}
              type="button"
            >
              {hasRole(actor, "client")
                ? t("Perfil profesional")
                : t("Mi perfil")}
            </button>
          )}
          {hasRole(actor, "space_manager") && (
            <button
              aria-current={page === "spaces" ? "page" : undefined}
              onClick={() => setPage("spaces")}
              type="button"
            >
              {t("Espacios")}
            </button>
          )}
          {hasRole(actor, "credential_reviewer") && (
            <button
              aria-current={page === "review" ? "page" : undefined}
              onClick={() => setPage("review")}
              type="button"
            >
              {t("Revisión interna")}
            </button>
          )}
          {actor && (
            <button
              aria-current={page === "requests" ? "page" : undefined}
              onClick={() => setPage("requests")}
              type="button"
            >
              {t("Solicitudes")}
              {unreadCount > 0 && (
                <span className="bf-count">{localizedNumber(unreadCount)}</span>
              )}
            </button>
          )}
          <button
            aria-current={page === "how-it-works" ? "page" : undefined}
            onClick={() => setPage("how-it-works")}
            type="button"
          >
            {t("Cómo funciona")}
          </button>
        </nav>
        <button
          aria-label={
            actor
              ? t("Perfil local de {name}", { name: actor.name })
              : t("Perfil local: modo público")
          }
          className="bf-profile"
          onClick={() => setSessionOpen(true)}
          type="button"
        >
          <span className="bf-avatar">
            {actor ? initials(actor.name) : "·"}
          </span>
          <span className="bf-profile-copy">
            <small>
              {actor ? getRoleLabel(actor.roles, t) : t("Modo público")}
            </small>
            <strong>{actor?.name ?? t("Elegir perfil")}</strong>
          </span>
          <span aria-hidden="true" className="bf-chevron">
            ⌄
          </span>
        </button>
      </header>

      <main className="bf-main" id="bf-main">
        <div className="bf-demo-banner">
          <span aria-hidden="true">●</span>
          <div>
            <strong>{t("Entorno local de prueba")}</strong>
            <span>
              {t("Perfiles y pagos simulados. No se procesa dinero real.")}
            </span>
          </div>
        </div>
        {feedback && (
          <div className={`bf-alert bf-alert-${feedback.kind}`} role="status">
            <span>{feedback.message}</span>
            <button
              aria-label={t("Cerrar aviso")}
              onClick={() => setFeedback(null)}
              type="button"
            >
              ×
            </button>
          </div>
        )}
        {loading ? (
          <section className="bf-loading" aria-live="polite">
            {t("Cargando BuqFit…")}
          </section>
        ) : (
          <>
            {page === "explore" && (
              <ExplorePage
                actor={actor}
                clientProfile={clientProfile}
                catalog={catalog}
                onLogin={() => setSessionOpen(true)}
                onClientProfile={() => setPage("client-profile")}
                onRefresh={refreshCatalog}
                onCheckout={(value) => setCheckout(value)}
                onError={(message) => setFeedback({ kind: "error", message })}
                onSuccess={(message) =>
                  setFeedback({ kind: "success", message })
                }
              />
            )}
            {page === "client-profile" &&
              actor &&
              hasRole(actor, "client") &&
              (clientProfileLoading ? (
                <section className="bf-loading" aria-live="polite">
                  {t("Cargando tu perfil…")}
                </section>
              ) : clientProfile ? (
                <ClientProfileEditor
                  key={actor.actorId}
                  profile={clientProfile}
                  locations={clientLocations}
                  interestOptions={clientInterestOptions}
                  onSaved={(saved) => {
                    setClientProfile(saved);
                    setActor((current) =>
                      current ? { ...current, name: saved.name } : current,
                    );
                    setProfiles((current) =>
                      current.map((item) =>
                        item.id === actor.actorId
                          ? { ...item, name: saved.name }
                          : item,
                      ),
                    );
                  }}
                  onFeedback={setFeedback}
                />
              ) : (
                <section className="bf-panel bf-client-profile-error">
                  <h2>{t("No se pudo cargar tu perfil")}</h2>
                  <p>
                    {t("Vuelve a intentarlo para poder completar los datos.")}
                  </p>
                  <button
                    className="bf-button bf-button-outline"
                    onClick={() =>
                      void refreshClientProfile(actor).catch((error) =>
                        setFeedback({
                          kind: "error",
                          message: errorMessage(error),
                        }),
                      )
                    }
                    type="button"
                  >
                    {t("Reintentar")}
                  </button>
                </section>
              ))}
            {page === "agenda" && actor && (
              <AgendaView
                actor={actor}
                agenda={agenda}
                onLoadRange={loadAgendaRange}
                onRefresh={reloadAccount}
                onFeedback={setFeedback}
              />
            )}
            {page === "professional" && actor && (
              <ProfessionalPage
                actor={actor}
                catalog={catalog}
                onFeedback={setFeedback}
                onCatalogRefresh={refreshCatalog}
              />
            )}
            {page === "spaces" && actor && (
              <SpacesPage
                actor={actor}
                spaces={catalog.spaces}
                onFeedback={setFeedback}
              />
            )}
            {page === "requests" && actor && (
              <RequestsPage
                actor={actor}
                requests={requests}
                onRefresh={reloadAccount}
                onFeedback={setFeedback}
              />
            )}
            {page === "review" &&
              actor &&
              hasRole(actor, "credential_reviewer") && (
                <CredentialReviewView onFeedback={setFeedback} />
              )}
            {page === "how-it-works" && (
              <ViewErrorBoundary
                key={language}
                fallback={
                  <section className="bf-panel bf-view-error" role="alert">
                    <p>{t("Se ha producido un error. Inténtalo de nuevo.")}</p>
                    <button
                      className="bf-button bf-button-outline"
                      onClick={() => setPage("explore")}
                      type="button"
                    >
                      {t("Explorar")}
                    </button>
                  </section>
                }
              >
                <HowItWorksView />
              </ViewErrorBoundary>
            )}
          </>
        )}
      </main>
      <footer className="bf-footer">
        <strong>BuqFit</strong>
        <span>{t("Un espacio para moverte mejor.")}</span>
        <span>{t("Primera versión local · datos sintéticos")}</span>
      </footer>

      {sessionOpen && (
        <ProfileDialog
          actor={actor}
          profiles={profiles}
          busy={busy}
          preference={preference}
          onPreferenceChange={setPreference}
          onClose={() => setSessionOpen(false)}
          onSelect={signIn}
          onSignOut={actor ? signOut : undefined}
        />
      )}
      {checkout && (
        <CheckoutDialog
          checkout={checkout}
          busy={busy}
          onClose={() => setCheckout(null)}
          onPay={async (outcome) => {
            setBusy(true);
            try {
              const result = await buqfitApi.post<CheckoutPaymentResult>(
                `/dev/checkouts/${checkout.checkoutId}/pay`,
                { outcome },
                buqfitApi.idempotencyKey(),
              );
              setCheckout((current) =>
                current
                  ? {
                      ...current,
                      status: result.status,
                      totalCents: result.totalCents,
                    }
                  : current,
              );
              if (result.status === "paid") {
                setFeedback({
                  kind: "success",
                  message: t(
                    "Pago simulado correcto. La reserva quedó guardada en PostgreSQL.",
                  ),
                });
                await refreshAccount(actor);
              } else if (result.status === "expired") {
                setFeedback({
                  kind: "error",
                  message: t(
                    "La retención caducó. El horario ya no está reservado.",
                  ),
                });
              } else {
                setFeedback({
                  kind: "error",
                  message: t(
                    "El pago simulado falló y la retención se liberó.",
                  ),
                });
              }
            } catch (error) {
              setFeedback({
                kind: "error",
                message: errorMessage(error),
              });
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

function ProfileDialog({
  actor,
  profiles,
  busy,
  preference,
  onPreferenceChange,
  onClose,
  onSelect,
  onSignOut,
}: {
  actor: BuqFitActor | null;
  profiles: DemoProfile[];
  busy: boolean;
  preference: LanguagePreference;
  onPreferenceChange: (preference: LanguagePreference) => void;
  onClose: () => void;
  onSelect: (profileId: string) => void;
  onSignOut?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className="bf-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="bf-profile-title"
        aria-modal="true"
        className="bf-dialog"
        role="dialog"
      >
        <div className="bf-dialog-head">
          <div>
            <span className="bf-kicker">{t("ACCESO LOCAL")}</span>
            <h2 id="bf-profile-title">
              {actor ? t("Cambiar de perfil") : t("Elige un perfil de prueba")}
            </h2>
          </div>
          <button
            aria-label={t("Cerrar")}
            className="bf-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <p>
          {t(
            "Elige un perfil local para probar BuqFit. Las reservas y los datos del perfil cliente se guardan en la base de datos local.",
          )}
        </p>
        <div className="bf-profile-language-setting">
          <label htmlFor="bf-language-preference">{t("Idioma")}</label>
          <select
            id="bf-language-preference"
            onChange={(event) => {
              const selected = event.currentTarget.value;
              if (selected === "auto" || selected === "es" || selected === "en")
                onPreferenceChange(selected);
            }}
            value={preference}
          >
            <option value="auto">{t("Automático")}</option>
            <option value="es">{t("Español")}</option>
            <option value="en">{t("Inglés")}</option>
          </select>
        </div>
        <div className="bf-profile-list">
          {profiles.map((profile) => (
            <button
              className="bf-profile-option"
              disabled={busy}
              key={profile.id}
              onClick={() => onSelect(profile.id)}
              type="button"
            >
              <span className="bf-avatar">{initials(profile.name)}</span>
              <span>
                <strong>{profile.name}</strong>
                <small>{getRoleLabel(profile.roles, t)}</small>
              </span>
              <b aria-hidden="true">→</b>
            </button>
          ))}
          {!profiles.length && (
            <p className="bf-empty">
              {t(
                "No se han cargado perfiles locales. Comprueba que PostgreSQL tiene las semillas aplicadas.",
              )}
            </p>
          )}
        </div>
        {onSignOut && (
          <button
            className="bf-link-button"
            disabled={busy}
            onClick={onSignOut}
            type="button"
          >
            {t("Cerrar sesión")}
          </button>
        )}
      </section>
    </div>
  );
}

function ExplorePage({
  actor,
  clientProfile,
  catalog,
  onLogin,
  onClientProfile,
  onRefresh,
  onCheckout,
  onError,
  onSuccess,
}: {
  actor: BuqFitActor | null;
  clientProfile: ClientProfileData | null;
  catalog: Catalog;
  onLogin: () => void;
  onClientProfile: () => void;
  onRefresh: (query?: string) => Promise<void>;
  onCheckout: (checkout: Checkout) => void;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
}) {
  const { t, language, errorMessage } = useI18n();
  const [query, setQuery] = useState("");
  const [serviceId, setServiceId] = useState(catalog.services[0]?.id ?? "");
  const [mode, setMode] = useState<Service["modalities"][number]>("room");
  const [date, setDate] = useState(dateAfter(1));
  const [areaLocationId, setAreaLocationId] = useState(
    clientProfile?.preferredLocationId ??
      catalog.locations.find(
        (location) => !location.isOnline && location.slug === "ruzafa",
      )?.id ??
      catalog.locations.find((location) => !location.isOnline)?.id ??
      "",
  );
  const [seats, setSeats] = useState(1);
  const [repeatCount, setRepeatCount] = useState(1);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [spaceChoiceByMinute, setSpaceChoiceByMinute] = useState<
    Record<number, string>
  >({});
  const [pickedClassIds, setPickedClassIds] = useState<string[]>([]);
  const [localBusy, setLocalBusy] = useState(false);

  const service =
    catalog.services.find((item) => item.id === serviceId) ?? null;
  const serviceProfessional = catalog.professionals.find(
    (item) => item.id === service?.professionalId,
  );
  const dateRange = useMemo(
    () => ({ from: dateAfter(0), to: dateAfter(60) }),
    [],
  );

  useEffect(() => {
    if (!serviceId && catalog.services[0]) setServiceId(catalog.services[0].id);
  }, [catalog.services, serviceId]);

  useEffect(() => {
    if (!service) return;
    if (!service.modalities.includes(mode))
      setMode(service.modalities[0] ?? "online");
    setSeats(
      service.format === "individual"
        ? 1
        : Math.min(2, service.groupCapacity ?? 2),
    );
  }, [serviceId, service, mode]);

  useEffect(() => {
    if (clientProfile?.preferredLocationId)
      setAreaLocationId(clientProfile.preferredLocationId);
    else if (catalog.locations.length && !areaLocationId)
      setAreaLocationId(
        catalog.locations.find((location) => !location.isOnline)?.id ?? "",
      );
  }, [catalog.locations, areaLocationId, clientProfile?.preferredLocationId]);

  function ensureClientProfile(): boolean {
    if (!actor) {
      onLogin();
      return false;
    }
    if (!actor.roles.includes("client")) {
      onError(t("Inicia sesión con un perfil cliente para reservar."));
      onLogin();
      return false;
    }
    if (!clientProfile?.isComplete) {
      onClientProfile();
      onError(t("Completa tu perfil antes de reservar."));
      return false;
    }
    return true;
  }

  async function searchCatalog(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    setSearching(true);
    try {
      await onRefresh(query);
    } catch (error) {
      onError(errorMessage(error, "No se pudo buscar."));
    } finally {
      setSearching(false);
    }
  }

  const loadClasses = useCallback(async () => {
    if (!service || service.format !== "group") {
      setClasses([]);
      return;
    }
    try {
      const params = new URLSearchParams({
        from: dateRange.from,
        to: dateRange.to,
      });
      const result = await buqfitApi.get<
        ClassSession[] | { sessions?: ClassSession[] }
      >(`/classes?${params}`);
      setClasses(
        selectedData(result).filter(
          (session) => session.serviceId === service.id,
        ),
      );
    } catch (error) {
      onError(errorMessage(error));
    }
  }, [dateRange.from, dateRange.to, onError, service]);

  async function loadAvailability(): Promise<void> {
    if (!service) return;
    setAvailabilityLoading(true);
    setSlots([]);
    setSpaceChoiceByMinute({});
    try {
      const params = new URLSearchParams({
        serviceId: service.id,
        mode,
        date,
        areaLocationId,
        seats: String(seats),
      });
      const result = await buqfitApi.get<
        AvailabilitySlot[] | { slots?: AvailabilitySlot[] }
      >(`/availability?${params}`);
      const options = selectedData(result);
      setSlots(options);
      const defaults = Object.fromEntries(
        options.map((option) => [
          option.startMinute,
          option.spaces[0]?.id ?? "",
        ]),
      );
      setSpaceChoiceByMinute(defaults);
      if (!options.length)
        onError(
          t(
            "No encontramos horarios que cumplan la agenda, el desplazamiento y el espacio elegido.",
          ),
        );
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setAvailabilityLoading(false);
    }
  }

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  async function createIndividualCheckout(
    slot: AvailabilitySlot,
  ): Promise<void> {
    if (!ensureClientProfile()) return;
    if (!service) return;
    setLocalBusy(true);
    try {
      const selections: Array<{
        date: string;
        startMinute: number;
        spaceId?: string;
      }> = [];
      for (let index = 0; index < repeatCount; index += 1) {
        const targetDate = plusDays(date, index * 7);
        const targetSlot =
          index === 0
            ? slot
            : await findMatchingSlot(targetDate, slot.startMinute);
        if (!targetSlot)
          throw new Error(
            t(
              "El {date} no tiene ese horario disponible. Reduce las repeticiones o elige otra hora.",
              { date: formatDate(targetDate) },
            ),
          );
        const selectedSpaceId =
          mode === "room" || mode === "gym"
            ? index === 0
              ? spaceChoiceByMinute[slot.startMinute]
              : targetSlot.spaces[0]?.id
            : undefined;
        if ((mode === "room" || mode === "gym") && !selectedSpaceId)
          throw new Error(t("Elige un espacio disponible."));
        selections.push({
          date: targetDate,
          startMinute: slot.startMinute,
          ...(selectedSpaceId ? { spaceId: selectedSpaceId } : {}),
        });
      }
      const result = await buqfitApi.post<Checkout>(
        "/checkouts",
        {
          serviceId: service.id,
          mode,
          seats,
          slots: selections,
        },
        buqfitApi.idempotencyKey(),
      );
      onCheckout(result);
      onSuccess(
        t(
          "Hemos retenido el horario durante 10 minutos. Revisa el desglose antes de simular el pago.",
        ),
      );
    } catch (error) {
      onError(errorMessage(error, "No se pudo crear la reserva."));
    } finally {
      setLocalBusy(false);
    }
  }

  async function findMatchingSlot(
    targetDate: string,
    startMinute: number,
  ): Promise<AvailabilitySlot | null> {
    if (!service) return null;
    const params = new URLSearchParams({
      serviceId: service.id,
      mode,
      date: targetDate,
      areaLocationId,
      seats: String(seats),
    });
    const result = await buqfitApi.get<
      AvailabilitySlot[] | { slots?: AvailabilitySlot[] }
    >(`/availability?${params}`);
    return (
      selectedData(result).find(
        (option) => option.startMinute === startMinute,
      ) ?? null
    );
  }

  async function bookClasses(): Promise<void> {
    if (!ensureClientProfile()) return;
    if (!service || !pickedClassIds.length) return;
    const selectedClasses = classes.filter((session) =>
      pickedClassIds.includes(session.id),
    );
    setLocalBusy(true);
    try {
      const result = await buqfitApi.post<Checkout>(
        "/checkouts",
        {
          serviceId: service.id,
          mode: "room",
          seats,
          slots: selectedClasses.map((session) => ({
            date: session.date,
            startMinute: session.startMinute,
            spaceId: session.spaceId,
            classSessionId: session.id,
          })),
        },
        buqfitApi.idempotencyKey(),
      );
      onCheckout(result);
      onSuccess(t("Plazas retenidas durante 10 minutos."));
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setLocalBusy(false);
    }
  }

  async function joinWaitlist(session: ClassSession): Promise<void> {
    if (!ensureClientProfile()) return;
    try {
      await buqfitApi.post(`/classes/${session.id}/waitlist`, { seats });
      onSuccess(
        t(
          "Te has apuntado a la lista de espera. No se ha reservado ni cobrado ninguna plaza.",
        ),
      );
      await loadClasses();
    } catch (error) {
      onError(errorMessage(error));
    }
  }

  return (
    <div className="bf-explore">
      <section className="bf-hero">
        <div className="bf-hero-copy">
          <span className="bf-kicker">{t("BIENESTAR, A TU RITMO")}</span>
          <h1>
            {t("Tu próxima sesión empieza ")}
            <em>{t("por encontrar el lugar.")}</em>
          </h1>
          <p>
            {t(
              "Descubre profesionales, horarios y espacios. El precio y la disponibilidad se confirman en el servidor antes de reservar.",
            )}
          </p>
          <div className="bf-hero-tags">
            <span>◷ {t("Horarios disponibles")}</span>
            <span>⌖ {t("Valencia y en línea")}</span>
            <span>◇ {t("Reserva en un solo paso")}</span>
          </div>
        </div>
        <div className="bf-hero-card">
          <span className="bf-card-kicker">{t("BUQFIT CONECTA")}</span>
          <div className="bf-orbit">
            <span>{t("Cliente")}</span>
            <i />
            <span>{t("Profesional")}</span>
            <i />
            <span>{t("Espacio")}</span>
          </div>
          <p>{t("Una reserva, coordinada de principio a fin.")}</p>
          <div className="bf-hero-stat">
            <strong>
              {localizedNumber(catalog.professionals.length, {
                minimumIntegerDigits: 2,
              })}
            </strong>
            <span>{t("profesionales para empezar a explorar")}</span>
          </div>
        </div>
      </section>

      <section
        aria-label={t("Buscar profesionales y sesiones")}
        className="bf-search-box"
      >
        <form
          className="bf-search-form"
          onSubmit={(event) => void searchCatalog(event)}
        >
          <label className="bf-search-label" htmlFor="bf-search">
            {t("¿Qué te gustaría hacer?")}
          </label>
          <div className="bf-search-row">
            <span aria-hidden="true">⌕</span>
            <input
              id="bf-search"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder={t("Pilates, fisioterapia, entrenamiento…")}
              value={query}
            />
            <button
              className="bf-button bf-button-dark"
              disabled={searching}
              type="submit"
            >
              {searching ? t("Buscando…") : t("Buscar")}
            </button>
          </div>
          <div className="bf-search-caption">
            <span>{t("Explora sin iniciar sesión")}</span>
            <span>{t("Reserva cuando encuentres tu opción")}</span>
          </div>
        </form>
        <div className="bf-search-side">
          <span className="bf-kicker">{t("A TU MANERA")}</span>
          <strong>{t("Sesiones presenciales o en línea.")}</strong>
          <span>{t("Elige profesional, fecha y modalidad.")}</span>
        </div>
      </section>

      <section
        className="bf-booking-section"
        aria-labelledby="bf-booking-heading"
      >
        <div className="bf-section-heading">
          <div>
            <span className="bf-kicker">{t("RESERVA")}</span>
            <h2 id="bf-booking-heading">{t("Encuentra una sesión")}</h2>
          </div>
          <span className="bf-step-pill">
            01 / 03 · {t("Elige servicio y horario")}
          </span>
        </div>
        {actor?.roles.includes("client") && !clientProfile?.isComplete && (
          <div className="bf-client-profile-required" role="status">
            <div>
              <strong>{t("Completa tu perfil para reservar")}</strong>
              <span>
                {t(
                  "Necesitamos tu nombre, un medio de contacto, tu zona y los servicios que te interesan.",
                )}
              </span>
            </div>
            <button
              className="bf-button bf-button-outline"
              onClick={onClientProfile}
              type="button"
            >
              {t("Completar perfil")}
            </button>
          </div>
        )}
        <div className="bf-booking-grid">
          <div className="bf-booking-form">
            <div className="bf-field">
              <label htmlFor="bf-service">{t("Servicio")}</label>
              <select
                id="bf-service"
                onChange={(event) => {
                  setServiceId(event.currentTarget.value);
                  setSlots([]);
                  setPickedClassIds([]);
                }}
                value={serviceId}
              >
                {catalog.services.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.professionalName}
                  </option>
                ))}
              </select>
            </div>
            {service && (
              <div className="bf-selected-service">
                <span className="bf-avatar bf-avatar-lime">
                  {initials(service.professionalName)}
                </span>
                <div>
                  <strong>{service.professionalName}</strong>
                  <span>
                    {service.professionalHeadline} · {service.professionalZone}
                  </span>
                </div>
                <span className="bf-rating">
                  ★{" "}
                  {localizedNumber(service.professionalRating, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}
                </span>
                {serviceProfessional &&
                  serviceProfessional.credentials.length > 0 && (
                    <div className="bf-public-credentials">
                      {serviceProfessional.credentials.map(
                        (credential, index) => (
                          <span key={`${credential.title}-${index}`}>
                            <strong>{credential.title}</strong>
                            {credential.professionName && (
                              <small>{credential.professionName}</small>
                            )}
                            <small>
                              {credential.kind === "complementary"
                                ? `${t("Formación complementaria")} · `
                                : `${t("Titulación habilitante")} · `}
                              {credential.status === "example"
                                ? t("Revisión de ejemplo")
                                : credential.status === "verified"
                                  ? t("Revisada por BuqFit")
                                  : t("Declarada por el profesional")}
                              {credential.kind === "enabling" &&
                              credential.declarationDate
                                ? ` · ${t("Declaración {date}", { date: credential.declarationDate })}`
                                : ""}
                            </small>
                          </span>
                        ),
                      )}
                    </div>
                  )}
              </div>
            )}
            <div className="bf-form-row">
              <div className="bf-field">
                <label htmlFor="bf-mode">{t("Modalidad")}</label>
                <select
                  id="bf-mode"
                  onChange={(event) => {
                    setMode(event.currentTarget.value as typeof mode);
                    setSlots([]);
                  }}
                  value={mode}
                >
                  {BOOKING_MODES.filter((option) =>
                    service?.modalities.includes(option),
                  ).map((option) => (
                    <option key={option} value={option}>
                      {serviceModeLabel(option)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="bf-field">
                <label htmlFor="bf-date">{t("Fecha de inicio")}</label>
                <input
                  id="bf-date"
                  min={dateAfter(1)}
                  onChange={(event) => {
                    setDate(event.currentTarget.value);
                    setPickedClassIds([]);
                  }}
                  type="date"
                  value={date}
                />
              </div>
            </div>
            <div className="bf-form-row">
              <div className="bf-field">
                <label htmlFor="bf-seats">
                  {service?.format === "group" ? t("Plazas") : t("Personas")}
                </label>
                <input
                  id="bf-seats"
                  min="1"
                  max={service?.groupCapacity ?? 1}
                  onChange={(event) => {
                    setSeats(Number(event.currentTarget.value));
                    setSlots([]);
                  }}
                  type="number"
                  value={seats}
                />
              </div>
              <div className="bf-field">
                <label htmlFor="bf-area">{t("Zona de referencia")}</label>
                <select
                  id="bf-area"
                  onChange={(event) => {
                    setAreaLocationId(event.currentTarget.value);
                    setSlots([]);
                  }}
                  value={areaLocationId}
                >
                  {catalog.locations
                    .filter((location) => !location.isOnline)
                    .map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            {service?.format === "individual" && (
              <div className="bf-field bf-repeat-field">
                <label htmlFor="bf-repeat">{t("Repetir semanalmente")}</label>
                <select
                  id="bf-repeat"
                  onChange={(event) =>
                    setRepeatCount(Number(event.currentTarget.value))
                  }
                  value={repeatCount}
                >
                  <option value="1">{t("Una sesión")}</option>
                  <option value="2">{t("2 semanas")}</option>
                  <option value="3">{t("3 semanas")}</option>
                  <option value="4">{t("4 semanas")}</option>
                </select>
                <small>
                  {t(
                    "El servidor vuelve a comprobar cada fecha antes de retenerlas.",
                  )}
                </small>
              </div>
            )}
            <button
              className="bf-button bf-button-primary bf-full"
              disabled={!service || availabilityLoading || localBusy}
              onClick={() => void loadAvailability()}
              type="button"
            >
              {availabilityLoading
                ? t("Comprobando agenda…")
                : t("Ver horarios disponibles")}
            </button>
            <p className="bf-private-note">
              <strong>{t("Privacidad:")}</strong>{" "}
              {t(
                "El calendario del profesional permanece privado; aquí solo aparecen las opciones viables.",
              )}
            </p>
          </div>
          <div className="bf-times-panel">
            {service?.format === "group" ? (
              <>
                <div className="bf-times-heading">
                  <span className="bf-kicker">{t("CLASES PRÓXIMAS")}</span>
                  <h3>{t("Plazas y fechas")}</h3>
                  <p>{t("El aforo se comprueba en cada reserva.")}</p>
                </div>
                {!classes.length ? (
                  <div className="bf-empty">
                    {t(
                      "No hay clases publicadas para este servicio en las próximas semanas.",
                    )}
                  </div>
                ) : (
                  <div className="bf-class-list">
                    {classes.map((session) => {
                      const full = session.availableSeats <= 0;
                      const selected = pickedClassIds.includes(session.id);
                      return (
                        <article
                          className={`bf-class-card${selected ? " is-selected" : ""}`}
                          key={session.id}
                        >
                          <div className="bf-class-date">
                            <strong>
                              {new Date(`${session.date}T12:00:00`).getDate()}
                            </strong>
                            <span>
                              {new Intl.DateTimeFormat(
                                language === "es" ? "es-ES" : "en-GB",
                                {
                                  month: "short",
                                },
                              ).format(new Date(`${session.date}T12:00:00`))}
                            </span>
                          </div>
                          <div className="bf-class-details">
                            <strong>
                              {formatDate(session.date)} ·{" "}
                              {formatTime(session.startMinute)}
                            </strong>
                            <span>
                              {session.professionalName} · {session.spaceName}
                            </span>
                            <small>
                              {full
                                ? t("Completa")
                                : t("{count} plazas disponibles", {
                                    count: localizedNumber(
                                      session.availableSeats,
                                    ),
                                  })}{" "}
                              ·{" "}
                              {t("aforo {capacity}", {
                                capacity: localizedNumber(session.capacity),
                              })}
                            </small>
                          </div>
                          {full ? (
                            <button
                              className="bf-button bf-button-outline bf-small"
                              onClick={() => void joinWaitlist(session)}
                              type="button"
                            >
                              {t("Lista de espera")}
                            </button>
                          ) : (
                            <label className="bf-check-class">
                              <input
                                checked={selected}
                                onChange={() =>
                                  setPickedClassIds((current) =>
                                    selected
                                      ? current.filter(
                                          (id) => id !== session.id,
                                        )
                                      : [...current, session.id],
                                  )
                                }
                                type="checkbox"
                              />
                              <span>
                                {selected ? t("Elegida") : t("Elegir")}
                              </span>
                            </label>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
                {pickedClassIds.length > 0 && (
                  <button
                    className="bf-button bf-button-primary bf-full"
                    disabled={localBusy}
                    onClick={() => void bookClasses()}
                    type="button"
                  >
                    {t("Continuar con {count} {unit}", {
                      count: localizedNumber(pickedClassIds.length),
                      unit:
                        pickedClassIds.length === 1 ? t("fecha") : t("fechas"),
                    })}
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="bf-times-heading">
                  <span className="bf-kicker">{t("HORARIOS DISPONIBLES")}</span>
                  <h3>{formatDate(date)}</h3>
                  <p>
                    {t("Bloques de {minutes} min · horario local", {
                      minutes: localizedNumber(service?.durationMinutes ?? 0),
                    })}
                  </p>
                </div>
                {!slots.length ? (
                  <div className="bf-empty">
                    <span className="bf-empty-icon">◷</span>
                    <strong>{t("Elige un día para ver opciones.")}</strong>
                    <span>
                      {t(
                        "Solo mostramos horarios que cumplen agenda, desplazamiento y disponibilidad del espacio.",
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="bf-slot-list">
                    {slots.map((slot) => (
                      <div
                        className="bf-slot-row"
                        key={`${slot.date}-${slot.startMinute}`}
                      >
                        <button
                          className="bf-slot-button"
                          onClick={() => void createIndividualCheckout(slot)}
                          disabled={localBusy}
                          type="button"
                        >
                          <strong>{formatTime(slot.startMinute)}</strong>
                          <span>{formatTime(slot.endMinute)}</span>
                          <b aria-hidden="true">→</b>
                        </button>
                        {(mode === "room" || mode === "gym") &&
                          slot.spaces.length > 0 && (
                            <div className="bf-slot-space">
                              <label htmlFor={`bf-space-${slot.startMinute}`}>
                                {t("en")}
                              </label>
                              <select
                                id={`bf-space-${slot.startMinute}`}
                                onChange={(event) =>
                                  setSpaceChoiceByMinute((current) => ({
                                    ...current,
                                    [slot.startMinute]:
                                      event.currentTarget.value,
                                  }))
                                }
                                value={
                                  spaceChoiceByMinute[slot.startMinute] ??
                                  slot.spaces[0].id
                                }
                              >
                                {slot.spaces.map((space) => (
                                  <option key={space.id} value={space.id}>
                                    {space.name} ·{" "}
                                    {money(space.pricePerOccurrenceCents)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="bf-pricing-note">
              <span>€</span>
              <p>
                {t(
                  "Precio final calculado por BuqFit al crear el checkout. Incluye el desglose antes de simular el pago.",
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="bf-discovery-title" className="bf-discovery">
        <div className="bf-section-heading">
          <div>
            <span className="bf-kicker">{t("PARA DESCUBRIR")}</span>
            <h2 id="bf-discovery-title">{t("Servicios destacados")}</h2>
          </div>
          <span className="bf-muted">
            {t("{count} servicios", {
              count: localizedNumber(catalog.services.length),
            })}
          </span>
        </div>
        <div className="bf-service-grid">
          {catalog.services.map((item, index) =>
            (() => {
              const professional = catalog.professionals.find(
                (candidate) => candidate.id === item.professionalId,
              );
              const enablingCredentials =
                professional?.credentials.filter(
                  (credential) =>
                    credential.kind === "enabling" &&
                    credential.qualificationScopeCode ===
                      item.qualificationScopeCode &&
                    credential.territoryCode === item.territoryCode,
                ) ?? [];
              const complementaryCredentials =
                professional?.credentials.filter(
                  (credential) => credential.kind === "complementary",
                ) ?? [];
              return (
                <article
                  className={`bf-service-card bf-service-card-${(index % 4) + 1}`}
                  key={item.id}
                >
                  <div className="bf-service-art">
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <i aria-hidden="true" />
                    {professional?.profileImageUrl && (
                      <img
                        alt=""
                        className="bf-service-professional-photo"
                        src={professional.profileImageUrl}
                      />
                    )}
                  </div>
                  <div className="bf-service-body">
                    <div className="bf-service-meta">
                      <span>{item.category}</span>
                      <span>
                        ★{" "}
                        {localizedNumber(item.professionalRating, {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })}
                      </span>
                    </div>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="bf-service-delivery">
                      <span>
                        {item.format === "individual"
                          ? t("Sesión individual")
                          : t("Sesión grupal · hasta {capacity}", {
                              capacity:
                                item.groupCapacity === null
                                  ? "—"
                                  : localizedNumber(item.groupCapacity),
                            })}
                      </span>
                      <span>
                        {item.modalities.map(serviceModeLabel).join(" · ")}
                      </span>
                    </div>
                    {item.requiredEquipment.length > 0 && (
                      <p className="bf-service-equipment-note">
                        <strong>{t("Material necesario: ")}</strong>
                        {item.requiredEquipment.join(" · ")}
                      </p>
                    )}
                    {professional && (
                      <div className="bf-public-profile-facts">
                        <span>
                          {professional.yearsExperience === null
                            ? null
                            : t("{years} años de experiencia", {
                                years: localizedNumber(
                                  professional.yearsExperience,
                                ),
                              })}
                        </span>
                        <span>
                          {professional.languages
                            .map(
                              (language) =>
                                LANGUAGE_LABELS[language] ?? language,
                            )
                            .join(" · ")}
                        </span>
                        <span>
                          {t("Zona: {zone}", { zone: professional.publicZone })}
                        </span>
                        {professional.trainingApproach && (
                          <p>{professional.trainingApproach}</p>
                        )}
                        {professional.specialties.length > 0 && (
                          <p>
                            <strong>{t("Especialidades: ")}</strong>
                            {professional.specialties
                              .map(professionalTagLabel)
                              .join(" · ")}
                          </p>
                        )}
                        {professional.clientGroups.length > 0 && (
                          <p>
                            <strong>{t("Acompaña a: ")}</strong>
                            {professional.clientGroups
                              .map(professionalTagLabel)
                              .join(" · ")}
                          </p>
                        )}
                        {professional.spaces.length > 0 && (
                          <p>
                            <strong>
                              {t("Gimnasios declarados por el profesional: ")}
                            </strong>
                            {professional.spaces
                              .map(
                                (space) =>
                                  `${space.name} · ${space.locationName}`,
                              )
                              .join("; ")}
                          </p>
                        )}
                        {professional.introVideoUrl && (
                          <a
                            className="bf-profile-video-link"
                            href={professional.introVideoUrl}
                            rel="noreferrer"
                            target="_blank"
                          >
                            {t("Ver presentación")}
                          </a>
                        )}
                        {professional.gallery.length > 0 && (
                          <div
                            className="bf-service-gallery"
                            aria-label={t("Galería del profesional")}
                          >
                            {professional.gallery.slice(0, 3).map((photo) => (
                              <img key={photo.id} src={photo.url} alt="" />
                            ))}
                          </div>
                        )}
                        <div className="bf-public-credential-group">
                          <strong>
                            {t(
                              "Profesión aplicable a este servicio: {profession} · {scope}",
                              {
                                profession: qualificationProfessionLabel(
                                  item.qualificationProfessionName,
                                ),
                                scope: qualificationScopeLabel(
                                  item.qualificationScopeCode,
                                ),
                              },
                            )}
                          </strong>
                          {enablingCredentials.map(
                            (credential, credentialIndex) => (
                              <span
                                className="bf-public-credential"
                                key={`${credential.title}-${credentialIndex}`}
                              >
                                <strong>{credential.title}</strong>
                                <small>
                                  {credential.status === "example"
                                    ? t("Revisión de ejemplo local")
                                    : credential.status === "verified"
                                      ? t("Revisada por BuqFit")
                                      : t("Declarada por el profesional")}
                                </small>
                              </span>
                            ),
                          )}
                        </div>
                        {complementaryCredentials.length > 0 && (
                          <div className="bf-public-credential-group">
                            <strong>{t("Formación complementaria")}</strong>
                            {complementaryCredentials.map(
                              (credential, credentialIndex) => (
                                <span
                                  className="bf-public-credential"
                                  key={`${credential.title}-${credentialIndex}`}
                                >
                                  <strong>{credential.title}</strong>
                                  <small>
                                    {credential.status === "example"
                                      ? t("Revisión de ejemplo local")
                                      : credential.status === "verified"
                                        ? t("Revisada por BuqFit")
                                        : t("Declarada por el profesional")}
                                  </small>
                                </span>
                              ),
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    {item.preparationNotes && (
                      <p className="bf-service-preparation">
                        <strong>{t("Antes de la sesión: ")}</strong>
                        {item.preparationNotes}
                      </p>
                    )}
                    <p className="bf-service-policy">
                      {t("Antelación para cancelar: {hours} h", {
                        hours: localizedNumber(item.cancellationNoticeHours),
                      })}
                    </p>
                    {professional?.reviews[0] && (
                      <blockquote className="bf-service-review">
                        <p>“{professional.reviews[0].body}”</p>
                        <cite>{professional.reviews[0].reviewerName}</cite>
                      </blockquote>
                    )}
                    <div className="bf-service-bottom">
                      <span>
                        {item.professionalName} ·{" "}
                        {localizedNumber(item.durationMinutes)} min
                      </span>
                      <strong>
                        {`${money(item.priceCents)} ${item.format === "group" ? t("por persona") : t("por sesión")}`}
                      </strong>
                    </div>
                    <button
                      className="bf-text-action"
                      onClick={() => {
                        setServiceId(item.id);
                        setSlots([]);
                        window.scrollTo({ top: 360, behavior: "smooth" });
                      }}
                      type="button"
                    >
                      {t("Elegir este servicio")}{" "}
                      <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </article>
              );
            })(),
          )}
        </div>
        {!catalog.services.length && (
          <div className="bf-empty">
            {t("No hay servicios para mostrar. Intenta otra búsqueda.")}
          </div>
        )}
        {catalog.spaces.length > 0 && (
          <div className="bf-space-strip">
            <div>
              <span className="bf-kicker">{t("ESPACIOS DISPONIBLES")}</span>
              <h3>{t("El sitio también forma parte de la sesión.")}</h3>
            </div>
            <div className="bf-space-chips">
              {catalog.spaces.slice(0, 5).map((space) => (
                <span key={space.id}>
                  <b aria-hidden="true">{space.kind === "gym" ? "⌂" : "◇"}</b>
                  {space.name}
                  <small>{space.locationName}</small>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
      {!actor && (
        <section className="bf-signin-cta">
          <div>
            <span className="bf-kicker">{t("¿LISTA PARA RESERVAR?")}</span>
            <h2>{t("Prueba el recorrido con un perfil local.")}</h2>
            <p>
              {t(
                "La sesión se guarda en el servidor y puedes cambiar entre cliente, profesional, gestor y revisor de credenciales.",
              )}
            </p>
          </div>
          <button
            className="bf-button bf-button-dark"
            onClick={onLogin}
            type="button"
          >
            {t("Elegir perfil de prueba")} <span aria-hidden="true">→</span>
          </button>
        </section>
      )}
    </div>
  );
}

function ProfessionalPage({
  actor,
  catalog,
  onFeedback,
  onCatalogRefresh,
}: {
  actor: BuqFitActor;
  catalog: Catalog;
  onFeedback: (feedback: Feedback) => void;
  onCatalogRefresh: () => Promise<void>;
}) {
  const { t, errorMessage } = useI18n();
  const [preferences, setPreferences] =
    useState<ProfessionalPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const professional = catalog.professionals.find(
    (item) => item.id === actor.professionalId,
  );
  useEffect(() => {
    let active = true;
    buqfitApi
      .get<ProfessionalPreferences>("/professional/preferences")
      .then((value) => {
        if (active) setPreferences(value);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message: errorMessage(error),
        }),
      );
    return () => {
      active = false;
    };
  }, [actor.professionalId, onFeedback]);

  function patch(patchValue: Partial<ProfessionalPreferences>): void {
    setPreferences((current) =>
      current ? { ...current, ...patchValue } : current,
    );
  }

  function toggleMode(
    mode: ProfessionalPreferences["modalities"][number],
  ): void {
    if (!preferences) return;
    patch({
      modalities: preferences.modalities.includes(mode)
        ? preferences.modalities.filter((item) => item !== mode)
        : [...preferences.modalities, mode],
    });
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!preferences) return;
    setBusy(true);
    try {
      const saved = await buqfitApi.patch<ProfessionalPreferences>(
        "/professional/preferences",
        preferences,
      );
      setPreferences(saved);
      onFeedback({
        kind: "success",
        message: t(
          "Preferencias actualizadas. La disponibilidad futura las tendrá en cuenta.",
        ),
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message: errorMessage(error),
      });
    } finally {
      setBusy(false);
    }
  }

  if (!hasRole(actor, "professional")) return <NoAccess />;
  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">{t("PERFIL PROFESIONAL")}</span>
          <h1>{t("Tu forma de trabajar.")}</h1>
          <p>
            {t(
              "Configura la zona, los desplazamientos y las modalidades que el servidor usará para calcular huecos viables.",
            )}
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>{t("RADIO MÁXIMO")}</span>
          <strong>{preferences?.maxRadiusKm ?? "—"} km</strong>
          <small>{t("desde tu ubicación base")}</small>
        </div>
      </div>
      <div className="bf-settings-grid">
        <form
          className="bf-panel bf-preferences-form"
          onSubmit={(event) => void save(event)}
        >
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">{t("PREFERENCIAS")}</span>
              <h2>{t("Agenda y desplazamientos")}</h2>
            </div>
            <span className="bf-local-tag">{t("Guardado en PostgreSQL")}</span>
          </div>
          {!preferences ? (
            <p>{t("Cargando preferencias…")}</p>
          ) : (
            <>
              <div className="bf-field">
                <label htmlFor="bf-training-approach">
                  {t("Enfoque de entrenamiento")}
                </label>
                <input
                  id="bf-training-approach"
                  maxLength={500}
                  value={preferences.trainingApproach}
                  onChange={(event) =>
                    patch({ trainingApproach: event.currentTarget.value })
                  }
                />
              </div>
              <div className="bf-form-row">
                <div className="bf-field">
                  <label htmlFor="bf-years-experience">
                    {t("Años de experiencia")}
                  </label>
                  <input
                    id="bf-years-experience"
                    max="80"
                    min="0"
                    onChange={(event) =>
                      patch({
                        yearsExperience: event.currentTarget.value
                          ? Number(event.currentTarget.value)
                          : null,
                      })
                    }
                    type="number"
                    value={preferences.yearsExperience ?? ""}
                  />
                </div>
                <div className="bf-field">
                  <label htmlFor="bf-languages">{t("Idiomas")}</label>
                  <select
                    id="bf-languages"
                    multiple
                    onChange={(event) =>
                      patch({
                        languages: Array.from(
                          event.currentTarget.selectedOptions,
                          (option) => option.value,
                        ),
                      })
                    }
                    value={preferences.languages}
                  >
                    <option value="es">Español</option>
                    <option value="ca">Valencià / Català</option>
                    <option value="en">English</option>
                    <option value="fr">Français</option>
                    <option value="it">Italiano</option>
                    <option value="de">Deutsch</option>
                    <option value="other">{t("Otro")}</option>
                  </select>
                </div>
              </div>
              <div className="bf-field">
                <label htmlFor="bf-base-location">{t("Ubicación base")}</label>
                <select
                  id="bf-base-location"
                  onChange={(event) =>
                    patch({ baseLocationId: event.currentTarget.value })
                  }
                  value={preferences.baseLocationId}
                >
                  {catalog.locations
                    .filter((location) => !location.isOnline)
                    .map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="bf-form-row">
                <NumberField
                  id="bf-radius"
                  label={t("Radio máximo (km)")}
                  value={preferences.maxRadiusKm}
                  max={200}
                  onChange={(value) => patch({ maxRadiusKm: value })}
                />
                <NumberField
                  id="bf-travel"
                  label={t("Desplazamiento máximo (min)")}
                  value={preferences.maxTravelMinutes}
                  max={360}
                  onChange={(value) => patch({ maxTravelMinutes: value })}
                />
              </div>
              <NumberField
                id="bf-buffer"
                label={t("Margen entre sesiones (min)")}
                value={preferences.bufferMinutes}
                max={180}
                onChange={(value) => patch({ bufferMinutes: value })}
              />
              <fieldset className="bf-modality-fieldset">
                <legend>{t("Modalidades que ofreces")}</legend>
                <div className="bf-modality-grid">
                  {BOOKING_MODES.map((item) => (
                    <label key={item}>
                      <input
                        checked={preferences.modalities.includes(item)}
                        onChange={() => toggleMode(item)}
                        type="checkbox"
                      />
                      <span>{serviceModeLabel(item)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button
                className="bf-button bf-button-primary"
                disabled={busy}
                type="submit"
              >
                {busy ? t("Guardando…") : t("Guardar preferencias")}
              </button>
            </>
          )}
        </form>
        <aside className="bf-panel bf-professional-card">
          {professional?.profileImageUrl ? (
            <img
              alt=""
              className="bf-professional-card-photo"
              src={professional.profileImageUrl}
            />
          ) : (
            <span className="bf-avatar bf-avatar-lime bf-avatar-large">
              {initials(professional?.name ?? actor.name)}
            </span>
          )}
          <span className="bf-kicker">
            {professional?.headline ?? t("Profesional")}
          </span>
          <h2>{professional?.name ?? actor.name}</h2>
          <p>{professional?.bio ?? t("Tu perfil profesional.")}</p>
          <span className="bf-location-pill">
            ⌖ {professional?.publicZone ?? "València"}
          </span>
          <div className="bf-tags">
            {(professional?.categories ?? []).map((category) => (
              <span key={category}>{category}</span>
            ))}
            {(professional?.specialties ?? []).map((specialty) => (
              <span key={specialty}>{professionalTagLabel(specialty)}</span>
            ))}
          </div>
          {(professional?.clientGroups ?? []).length > 0 && (
            <p className="bf-professional-card-audience">
              {professional?.clientGroups.map(professionalTagLabel).join(" · ")}
            </p>
          )}
          <div className="bf-divider" />
          {(professional?.spaces ?? []).length > 0 && (
            <div className="bf-profile-linked-gyms">
              <strong>{t("Entrena en")}</strong>
              {professional?.spaces.map((space) => (
                <span key={space.id}>
                  {space.name} · {space.locationName}
                </span>
              ))}
            </div>
          )}
          {(professional?.reviews ?? []).slice(0, 2).map((review, index) => (
            <blockquote
              className="bf-profile-review-quote"
              key={`${review.createdAt}:${index}`}
            >
              <p>“{review.body}”</p>
              <cite>
                {review.reviewerName} · {localizedNumber(review.rating)}/5
              </cite>
            </blockquote>
          ))}
          <p className="bf-privacy-note">
            {t(
              "La agenda privada no se enseña al público. BuqFit publica solo los huecos que cumplen tus horarios y el tiempo de viaje.",
            )}
          </p>
        </aside>
      </div>
      <ProfessionalProfileEditor
        onFeedback={onFeedback}
        onCatalogRefresh={onCatalogRefresh}
      />
      <ProfessionalServicesPanel
        onFeedback={onFeedback}
        onCatalogRefresh={onCatalogRefresh}
      />
      <ProfessionalCredentialsPanel onFeedback={onFeedback} />
    </section>
  );
}

function NumberField({
  id,
  label,
  value,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="bf-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        max={max}
        min="0"
        onChange={(event) => onChange(Number(event.currentTarget.value))}
        type="number"
        value={value}
      />
    </div>
  );
}

function SpacesPage({
  actor,
  spaces,
  onFeedback,
}: {
  actor: BuqFitActor;
  spaces: Space[];
  onFeedback: (feedback: Feedback) => void;
}) {
  const { t, language, errorMessage } = useI18n();
  const [ownedSpaces, setOwnedSpaces] = useState<Space[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState("");
  const [metrics, setMetrics] = useState<SpaceMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const ownedSpaceRows = ownedSpaces.length
    ? ownedSpaces
    : spaces.filter((space) => actor.spaceIds.includes(space.id));

  useEffect(() => {
    let active = true;
    buqfitApi
      .get<Space[] | { spaces?: Space[] }>("/my-spaces")
      .then((result) => {
        if (!active) return;
        const rows = selectedData(result);
        setOwnedSpaces(rows);
        if (rows[0]) setSelectedSpaceId(rows[0].id);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message: errorMessage(error),
        }),
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [actor.actorId, onFeedback]);

  useEffect(() => {
    if (!selectedSpaceId) {
      setMetrics(null);
      return;
    }
    let active = true;
    const from = startOfToday();
    const to = dateAfter(30);
    buqfitApi
      .get<SpaceMetrics>(
        `/my-spaces/${selectedSpaceId}/metrics?from=${from}&to=${to}`,
      )
      .then((value) => {
        if (active) setMetrics(value);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message: errorMessage(error),
        }),
      );
    return () => {
      active = false;
    };
  }, [onFeedback, selectedSpaceId]);

  if (!hasRole(actor, "space_manager")) return <NoAccess />;
  const selected = ownedSpaceRows.find((space) => space.id === selectedSpaceId);
  const utilization = Math.min(
    100,
    Math.max(0, metrics?.utilizationPercent ?? 0),
  );
  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">{t("GESTIÓN DE ESPACIOS")}</span>
          <h1>{t("Tu espacio en movimiento.")}</h1>
          <p>
            {t(
              "Consulta reservas confirmadas y una estimación de uso e ingresos desde los datos persistidos.",
            )}
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>{t("INVENTARIO VINCULADO")}</span>
          <strong>
            {localizedNumber(ownedSpaceRows.length, {
              minimumIntegerDigits: 2,
            })}
          </strong>
          <small>{t("espacios")}</small>
        </div>
      </div>
      {loading ? (
        <div className="bf-empty">{t("Cargando inventario…")}</div>
      ) : !ownedSpaceRows.length ? (
        <NoAccess message={t("Esta cuenta no tiene espacios vinculados.")} />
      ) : (
        <>
          <div className="bf-space-select-row">
            <label htmlFor="bf-owned-space">{t("Espacio")}</label>
            <select
              id="bf-owned-space"
              onChange={(event) =>
                setSelectedSpaceId(event.currentTarget.value)
              }
              value={selectedSpaceId}
            >
              {ownedSpaceRows.map((space) => (
                <option key={space.id} value={space.id}>
                  {space.name} · {space.locationName}
                </option>
              ))}
            </select>
            <span>{t("Próximos 30 días")}</span>
          </div>
          {selected && (
            <section className="bf-space-overview">
              <div className="bf-space-overview-art">
                <span className="bf-kicker">
                  {selected.kind === "gym" ? t("GIMNASIO") : t("SALA")} ·{" "}
                  {selected.locationName}
                </span>
                <h2>{selected.name}</h2>
                <p>{selected.description}</p>
                <div className="bf-tags">
                  {selected.amenities.map((amenity) => (
                    <span key={amenity}>{amenity}</span>
                  ))}
                </div>
              </div>
              <div className="bf-space-capacity">
                <span className="bf-kicker">{t("USO DEL ESPACIO")}</span>
                <strong>
                  {new Intl.NumberFormat(
                    language === "es" ? "es-ES" : "en-GB",
                    { style: "percent", maximumFractionDigits: 0 },
                  ).format(utilization / 100)}
                </strong>
                <div className="bf-progress">
                  <span style={{ width: `${utilization}%` }} />
                </div>
                <small>
                  {t("{booked} min reservados de {open} min abiertos", {
                    booked: localizedNumber(metrics?.bookedMinutes ?? 0),
                    open: localizedNumber(metrics?.openMinutes ?? 0),
                  })}
                </small>
              </div>
            </section>
          )}
          <div className="bf-metrics-grid">
            <MetricCard
              label={t("Reservas confirmadas")}
              value={localizedNumber(metrics?.confirmedOccurrences ?? 0)}
              foot={t("en el periodo seleccionado")}
            />
            <MetricCard
              label={t("Tiempo reservado")}
              value={`${((metrics?.bookedMinutes ?? 0) / 60).toLocaleString(language === "es" ? "es-ES" : "en-GB", { maximumFractionDigits: 1 })} h`}
              foot={t("según las fechas elegidas")}
            />
            <MetricCard
              label={t("Ingresos brutos")}
              value={money(metrics?.grossEarningsCents ?? 0)}
              foot={t("reservas pagadas del espacio")}
            />
            <MetricCard
              label={t("Estimación neta")}
              value={money(metrics?.estimatedOwnerEarningsCents ?? 0)}
              foot={t("tras la comisión de muestra")}
              highlight
            />
          </div>
          <p className="bf-note">
            {t(
              "Las métricas excluyen retenciones y pagos fallidos. Las tarifas y comisiones siguen siendo datos de prueba.",
            )}
          </p>
        </>
      )}
    </section>
  );
}

function MetricCard({
  label,
  value,
  foot,
  highlight = false,
}: {
  label: string;
  value: string;
  foot: string;
  highlight?: boolean;
}) {
  return (
    <article className={`bf-metric-card${highlight ? " is-highlight" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{foot}</small>
    </article>
  );
}

function RequestsPage({
  actor,
  requests,
  onRefresh,
  onFeedback,
}: {
  actor: BuqFitActor;
  requests: InformationRequest[];
  onRefresh: () => Promise<void>;
  onFeedback: (feedback: Feedback) => void;
}) {
  const { t, language, errorMessage } = useI18n();
  const [busyId, setBusyId] = useState<string | null>(null);
  const related = requests
    .filter(
      (request) =>
        request.senderActorId === actor.actorId ||
        request.recipientActorId === actor.actorId,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt, language));

  async function markRead(request: InformationRequest): Promise<void> {
    setBusyId(request.id);
    try {
      await buqfitApi.patch(`/information-requests/${request.id}/read`, {});
      await onRefresh();
    } catch (error) {
      onFeedback({
        kind: "error",
        message: errorMessage(error),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">{t("INFORMACIÓN DE RESERVA")}</span>
          <h1>{t("Solicitudes")}</h1>
          <p>
            {t(
              "El profesional puede pedir información al cliente o al gestor vinculado a una reserva. El destinatario puede leerla; aquí no hay chat ni respuestas.",
            )}
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>{t("NO LEÍDAS")}</span>
          <strong>
            {
              related.filter(
                (request) =>
                  request.recipientActorId === actor.actorId && !request.readAt,
              ).length
            }
          </strong>
          <small>{t("para este perfil")}</small>
        </div>
      </div>
      {!related.length ? (
        <div className="bf-empty bf-empty-large">
          <strong>{t("No hay solicitudes.")}</strong>
          <span>
            {t(
              "Las solicitudes relacionadas con tus reservas aparecerán aquí.",
            )}
          </span>
        </div>
      ) : (
        <div className="bf-request-list">
          {related.map((request) => {
            const received = request.recipientActorId === actor.actorId;
            return (
              <article
                className={`bf-request-card${received && !request.readAt ? " is-unread" : ""}`}
                key={request.id}
              >
                <div className="bf-request-top">
                  <span
                    className={`bf-request-direction ${received ? "is-incoming" : "is-outgoing"}`}
                  >
                    {received ? t("Recibida") : t("Enviada")}
                  </span>
                  <time dateTime={request.createdAt}>
                    {new Intl.DateTimeFormat(
                      language === "es" ? "es-ES" : "en-GB",
                      {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Europe/Madrid",
                      },
                    ).format(new Date(request.createdAt))}
                  </time>
                </div>
                <h2>
                  {request.serviceName} · {formatDate(request.serviceDate)}
                </h2>
                <p className="bf-request-participants">
                  {received
                    ? t("De {name}", { name: request.senderName })
                    : t("Para {name}", { name: request.recipientName })}{" "}
                  · {t("reserva vinculada")}
                </p>
                <div className="bf-request-body">{request.body}</div>
                {received && !request.readAt && (
                  <button
                    className="bf-button bf-button-outline bf-small"
                    disabled={busyId === request.id}
                    onClick={() => void markRead(request)}
                    type="button"
                  >
                    {t("Marcar como leída")}
                  </button>
                )}
                {received && request.readAt && (
                  <small className="bf-read-state">{t("Leída")}</small>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CheckoutDialog({
  checkout,
  busy,
  onClose,
  onPay,
}: {
  checkout: Checkout;
  busy: boolean;
  onClose: () => void;
  onPay: (outcome: "success" | "failure" | "expired") => Promise<void>;
}) {
  const { t, language } = useI18n();
  const canPay = checkout.status === "pending";
  return (
    <div
      className="bf-overlay bf-checkout-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        aria-labelledby="bf-checkout-title"
        aria-modal="true"
        className="bf-dialog bf-checkout-dialog"
        role="dialog"
      >
        <div className="bf-dialog-head">
          <div>
            <span className="bf-kicker">{t("CHECKOUT LOCAL")}</span>
            <h2 id="bf-checkout-title">{t("Revisa tu reserva")}</h2>
          </div>
          <button
            aria-label={t("Cerrar")}
            className="bf-close"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <p>
          {t(
            "El precio ha sido calculado por el servidor. Las fechas y plazas quedan retenidas durante 10 minutos.",
          )}
        </p>
        {checkout.holdExpiresAt && (
          <div className="bf-hold-timer">
            <span>{t("Retención hasta")}</span>
            <strong>
              {new Intl.DateTimeFormat(language === "es" ? "es-ES" : "en-GB", {
                dateStyle: "short",
                timeStyle: "short",
                timeZone: "Europe/Madrid",
              }).format(new Date(checkout.holdExpiresAt))}
            </strong>
          </div>
        )}
        <div className="bf-checkout-dates">
          {checkout.occurrences.map((occurrence) => (
            <span key={occurrence.id}>
              {formatDate(occurrence.date)} · {formatTime(occurrence.start)}–
              {formatTime(occurrence.end)}
            </span>
          ))}
        </div>
        <ul className="bf-price-lines">
          {checkout.lines.map((line, index) => (
            <li key={`${line.occurrenceId}-${line.kind}-${index}`}>
              <span>{checkoutLineLabel(line.kind, t)}</span>
              <strong>{money(line.amountCents)}</strong>
            </li>
          ))}
        </ul>
        <div className="bf-checkout-total">
          <span>{t("Total")}</span>
          <strong>{money(checkout.totalCents)}</strong>
        </div>
        {canPay ? (
          <div className="bf-payment-options">
            <span className="bf-kicker">
              {t("ELIGE EL RESULTADO DE PRUEBA")}
            </span>
            <div className="bf-payment-buttons">
              <button
                className="bf-button bf-button-primary"
                disabled={busy}
                onClick={() => void onPay("success")}
                type="button"
              >
                {busy ? t("Procesando…") : t("Pago correcto")}
              </button>
              <button
                className="bf-button bf-button-outline"
                disabled={busy}
                onClick={() => void onPay("failure")}
                type="button"
              >
                {t("Simular fallo")}
              </button>
              <button
                className="bf-button bf-button-danger"
                disabled={busy}
                onClick={() => void onPay("expired")}
                type="button"
              >
                {t("Simular caducidad")}
              </button>
            </div>
            <small>
              {t("La pasarela es ficticia y no solicita datos bancarios.")}
            </small>
          </div>
        ) : (
          <div className={`bf-checkout-result bf-result-${checkout.status}`}>
            <strong>
              {checkout.status === "paid"
                ? t("Reserva confirmada")
                : checkout.status === "expired"
                  ? t("Retención caducada")
                  : t("Pago fallido")}
            </strong>
            <span>
              {checkout.status === "paid"
                ? t("La reserva quedó guardada en la base local.")
                : t("No se ha confirmado ni cobrado una reserva.")}
            </span>
            <button
              className="bf-button bf-button-dark"
              onClick={onClose}
              type="button"
            >
              {t("Cerrar")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function NoAccess({ message }: { message?: string }) {
  const { t } = useI18n();
  return (
    <div className="bf-empty bf-empty-large">
      <strong>{t("Sección no disponible")}</strong>
      <span>{message ?? t("Este perfil no tiene acceso a esta sección.")}</span>
    </div>
  );
}

function checkoutLineLabel(
  kind: Checkout["lines"][number]["kind"],
  t: (key: import("./i18n/messages.ts").MessageKey) => string,
): string {
  const labels: Record<typeof kind, string> = {
    service: `X · ${t("Servicio profesional")}`,
    service_commission: `Z · ${t("Comisión de la plataforma por el servicio")}`,
    space: `Y · ${t("Alquiler del espacio")}`,
    space_commission: `W · ${t("Comisión de la plataforma por el espacio")}`,
  };
  return labels[kind];
}

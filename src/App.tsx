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

const BOOKING_MODES = [
  { value: "room", label: "Sala" },
  { value: "gym", label: "Gimnasio" },
  { value: "home", label: "A domicilio" },
  { value: "online", label: "En línea" },
] as const;
const LANGUAGE_LABELS: Record<string, string> = {
  es: "Español",
  ca: "Valencià / Català",
  en: "English",
  fr: "Français",
  it: "Italiano",
  de: "Deutsch",
  other: "Otro",
};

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
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatTime(value: string | number): string {
  if (typeof value === "number") {
    return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 5);
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function money(cents: number): string {
  const english = document.documentElement.lang.toLowerCase().startsWith("en");
  return (cents / 100).toLocaleString(english ? "en-GB" : "es-ES", {
    style: "currency",
    currency: "EUR",
  });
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

function getRoleLabel(roles: BuqFitActor["roles"]): string {
  const labels: Record<BuqFitActor["roles"][number], string> = {
    client: "Cliente",
    professional: "Profesional",
    space_manager: "Gestor de espacio",
    credential_reviewer: "Revisión de credenciales",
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

function actorFromPayload(payload: unknown): BuqFitActor | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const candidate = (record.actor ??
    record.me ??
    payload) as Partial<BuqFitActor>;
  if (typeof candidate.actorId !== "string" || !Array.isArray(candidate.roles))
    return null;
  return {
    actorId: candidate.actorId,
    name: typeof candidate.name === "string" ? candidate.name : "Cuenta demo",
    roles: candidate.roles as BuqFitActor["roles"],
    professionalId: candidate.professionalId ?? null,
    spaceIds: Array.isArray(candidate.spaceIds) ? candidate.spaceIds : [],
  };
}

export default function App() {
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
            ? actorFromPayload(meResult.value)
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
            message:
              catalogResult.reason instanceof Error
                ? catalogResult.reason.message
                : "No se pudo cargar el catálogo.",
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
            message:
              error instanceof Error
                ? error.message
                : "No se pudo iniciar BuqFit.",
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
      const nextActor = actorFromPayload(result);
      if (!nextActor)
        throw new Error("El servidor no devolvió el perfil seleccionado.");
      setActor(nextActor);
      setSessionOpen(false);
      setPage("explore");
      await Promise.allSettled([
        refreshAccount(nextActor),
        refreshClientProfile(nextActor),
      ]);
      setFeedback({
        kind: "success",
        message: `Sesión iniciada como ${nextActor.name}.`,
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "No se pudo iniciar sesión.",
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
      setFeedback({ kind: "info", message: "Has cerrado la sesión local." });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo cerrar la sesión.",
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
  ).sort((left, right) => left.localeCompare(right));

  return (
    <div className="bf-app">
      <a className="bf-skip" href="#bf-main">
        Saltar al contenido
      </a>
      <header className="bf-header">
        <button
          aria-label="BuqFit, explorar"
          className="bf-brand"
          onClick={() => setPage("explore")}
          type="button"
        >
          <img
            alt=""
            aria-hidden="true"
            className="bf-brand-mark"
            src="/buqfit-mark.png"
          />
          <span>BuqFit</span>
        </button>
        <nav aria-label="Navegación principal" className="bf-nav">
          <button
            aria-current={page === "explore" ? "page" : undefined}
            onClick={() => setPage("explore")}
            type="button"
          >
            Explorar
          </button>
          {actor && (
            <button
              aria-current={page === "agenda" ? "page" : undefined}
              onClick={() => setPage("agenda")}
              type="button"
            >
              Agenda
            </button>
          )}
          {hasRole(actor, "client") && (
            <button
              aria-current={page === "client-profile" ? "page" : undefined}
              onClick={() => setPage("client-profile")}
              type="button"
            >
              {hasRole(actor, "professional")
                ? "Perfil de cliente"
                : "Mi perfil"}
            </button>
          )}
          {hasRole(actor, "professional") && (
            <button
              aria-current={page === "professional" ? "page" : undefined}
              onClick={() => setPage("professional")}
              type="button"
            >
              {hasRole(actor, "client") ? "Perfil profesional" : "Mi perfil"}
            </button>
          )}
          {hasRole(actor, "space_manager") && (
            <button
              aria-current={page === "spaces" ? "page" : undefined}
              onClick={() => setPage("spaces")}
              type="button"
            >
              Espacios
            </button>
          )}
          {hasRole(actor, "credential_reviewer") && (
            <button
              aria-current={page === "review" ? "page" : undefined}
              onClick={() => setPage("review")}
              type="button"
            >
              Revisión interna
            </button>
          )}
          {actor && (
            <button
              aria-current={page === "requests" ? "page" : undefined}
              onClick={() => setPage("requests")}
              type="button"
            >
              Solicitudes
              {unreadCount > 0 && (
                <span className="bf-count">{unreadCount}</span>
              )}
            </button>
          )}
          <button
            aria-current={page === "how-it-works" ? "page" : undefined}
            onClick={() => setPage("how-it-works")}
            type="button"
          >
            Cómo funciona
          </button>
        </nav>
        <button
          aria-label={
            actor
              ? `Perfil local de ${actor.name}`
              : "Perfil local: modo público"
          }
          className="bf-profile"
          onClick={() => setSessionOpen(true)}
          type="button"
        >
          <span className="bf-avatar">
            {actor ? initials(actor.name) : "·"}
          </span>
          <span className="bf-profile-copy">
            <small>{actor ? getRoleLabel(actor.roles) : "Modo público"}</small>
            <strong>{actor?.name ?? "Elegir perfil"}</strong>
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
            <strong>Entorno local de prueba</strong>
            <span>Perfiles y pagos simulados. No se procesa dinero real.</span>
          </div>
        </div>
        {feedback && (
          <div className={`bf-alert bf-alert-${feedback.kind}`} role="status">
            <span>{feedback.message}</span>
            <button
              aria-label="Cerrar aviso"
              onClick={() => setFeedback(null)}
              type="button"
            >
              ×
            </button>
          </div>
        )}
        {loading ? (
          <section className="bf-loading" aria-live="polite">
            Cargando BuqFit…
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
                  Cargando tu perfil…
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
                  <h2>No se pudo cargar tu perfil</h2>
                  <p>Vuelve a intentarlo para poder completar los datos.</p>
                  <button
                    className="bf-button bf-button-outline"
                    onClick={() =>
                      void refreshClientProfile(actor).catch((error) =>
                        setFeedback({
                          kind: "error",
                          message:
                            error instanceof Error
                              ? error.message
                              : "No se pudo cargar el perfil.",
                        }),
                      )
                    }
                    type="button"
                  >
                    Reintentar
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
            {page === "how-it-works" && <HowItWorksView />}
          </>
        )}
      </main>
      <footer className="bf-footer">
        <strong>BuqFit</strong>
        <span>Un espacio para moverte mejor.</span>
        <span>Primera versión local · datos sintéticos</span>
      </footer>

      {sessionOpen && (
        <ProfileDialog
          actor={actor}
          profiles={profiles}
          busy={busy}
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
                  message:
                    "Pago simulado correcto. La reserva quedó guardada en PostgreSQL.",
                });
                await refreshAccount(actor);
              } else if (result.status === "expired") {
                setFeedback({
                  kind: "error",
                  message:
                    "La retención caducó. El horario ya no está reservado.",
                });
              } else {
                setFeedback({
                  kind: "error",
                  message: "El pago simulado falló y la retención se liberó.",
                });
              }
            } catch (error) {
              setFeedback({
                kind: "error",
                message:
                  error instanceof Error
                    ? error.message
                    : "No se pudo procesar el pago.",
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
  onClose,
  onSelect,
  onSignOut,
}: {
  actor: BuqFitActor | null;
  profiles: DemoProfile[];
  busy: boolean;
  onClose: () => void;
  onSelect: (profileId: string) => void;
  onSignOut?: () => void;
}) {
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
            <span className="bf-kicker">ACCESO LOCAL</span>
            <h2 id="bf-profile-title">
              {actor ? "Cambiar de perfil" : "Elige un perfil de prueba"}
            </h2>
          </div>
          <button
            aria-label="Cerrar"
            className="bf-close"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <p>
          Elige un perfil local para probar BuqFit. Las reservas y los datos del
          perfil cliente se guardan en la base de datos local.
        </p>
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
                <small>{getRoleLabel(profile.roles)}</small>
              </span>
              <b aria-hidden="true">→</b>
            </button>
          ))}
          {!profiles.length && (
            <p className="bf-empty">
              No se han cargado perfiles locales. Comprueba que PostgreSQL tiene
              las semillas aplicadas.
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
            Cerrar sesión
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
      onError("Inicia sesión con un perfil cliente para reservar.");
      onLogin();
      return false;
    }
    if (!clientProfile?.isComplete) {
      onClientProfile();
      onError("Completa tu perfil antes de reservar.");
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
      onError(error instanceof Error ? error.message : "No se pudo buscar.");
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
      onError(
        error instanceof Error
          ? error.message
          : "No se pudieron cargar las clases.",
      );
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
          "No encontramos horarios que cumplan la agenda, el desplazamiento y el espacio elegido.",
        );
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "No se pudo consultar la disponibilidad.",
      );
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
            `El ${formatDate(targetDate)} no tiene ese horario disponible. Reduce las repeticiones o elige otra hora.`,
          );
        const selectedSpaceId =
          mode === "room" || mode === "gym"
            ? index === 0
              ? spaceChoiceByMinute[slot.startMinute]
              : targetSlot.spaces[0]?.id
            : undefined;
        if ((mode === "room" || mode === "gym") && !selectedSpaceId)
          throw new Error("Elige un espacio disponible.");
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
        "Hemos retenido el horario durante 10 minutos. Revisa el desglose antes de simular el pago.",
      );
    } catch (error) {
      onError(
        error instanceof Error ? error.message : "No se pudo crear la reserva.",
      );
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
      onSuccess("Plazas retenidas durante 10 minutos.");
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "No se pudieron reservar esas plazas.",
      );
    } finally {
      setLocalBusy(false);
    }
  }

  async function joinWaitlist(session: ClassSession): Promise<void> {
    if (!ensureClientProfile()) return;
    try {
      await buqfitApi.post(`/classes/${session.id}/waitlist`, { seats });
      onSuccess(
        "Te has apuntado a la lista de espera. No se ha reservado ni cobrado ninguna plaza.",
      );
      await loadClasses();
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "No se pudo entrar en la lista de espera.",
      );
    }
  }

  return (
    <div className="bf-explore">
      <section className="bf-hero">
        <div className="bf-hero-copy">
          <span className="bf-kicker">BIENESTAR, A TU RITMO</span>
          <h1>
            Tu próxima sesión empieza <em>por encontrar el lugar.</em>
          </h1>
          <p>
            Descubre profesionales, horarios y espacios. El precio y la
            disponibilidad se confirman en el servidor antes de reservar.
          </p>
          <div className="bf-hero-tags">
            <span>◷ Horarios disponibles</span>
            <span>⌖ Valencia y en línea</span>
            <span>◇ Reserva en un solo paso</span>
          </div>
        </div>
        <div className="bf-hero-card">
          <span className="bf-card-kicker">BUQFIT CONECTA</span>
          <div className="bf-orbit">
            <span>Cliente</span>
            <i />
            <span>Profesional</span>
            <i />
            <span>Espacio</span>
          </div>
          <p>Una reserva, coordinada de principio a fin.</p>
          <div className="bf-hero-stat">
            <strong>
              {catalog.professionals.length.toString().padStart(2, "0")}
            </strong>
            <span>profesionales para empezar a explorar</span>
          </div>
        </div>
      </section>

      <section
        aria-label="Buscar profesionales y sesiones"
        className="bf-search-box"
      >
        <form
          className="bf-search-form"
          onSubmit={(event) => void searchCatalog(event)}
        >
          <label className="bf-search-label" htmlFor="bf-search">
            ¿Qué te gustaría hacer?
          </label>
          <div className="bf-search-row">
            <span aria-hidden="true">⌕</span>
            <input
              id="bf-search"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Pilates, fisioterapia, entrenamiento…"
              value={query}
            />
            <button
              className="bf-button bf-button-dark"
              disabled={searching}
              type="submit"
            >
              {searching ? "Buscando…" : "Buscar"}
            </button>
          </div>
          <div className="bf-search-caption">
            <span>Explora sin iniciar sesión</span>
            <span>Reserva cuando encuentres tu opción</span>
          </div>
        </form>
        <div className="bf-search-side">
          <span className="bf-kicker">A TU MANERA</span>
          <strong>Sesiones presenciales o en línea.</strong>
          <span>Elige profesional, fecha y modalidad.</span>
        </div>
      </section>

      <section
        className="bf-booking-section"
        aria-labelledby="bf-booking-heading"
      >
        <div className="bf-section-heading">
          <div>
            <span className="bf-kicker">RESERVA</span>
            <h2 id="bf-booking-heading">Encuentra una sesión</h2>
          </div>
          <span className="bf-step-pill">
            01 / 03 · Elige servicio y horario
          </span>
        </div>
        {actor?.roles.includes("client") && !clientProfile?.isComplete && (
          <div className="bf-client-profile-required" role="status">
            <div>
              <strong>Completa tu perfil para reservar</strong>
              <span>
                Necesitamos tu nombre, un medio de contacto, tu zona y los
                servicios que te interesan.
              </span>
            </div>
            <button
              className="bf-button bf-button-outline"
              onClick={onClientProfile}
              type="button"
            >
              Completar perfil
            </button>
          </div>
        )}
        <div className="bf-booking-grid">
          <div className="bf-booking-form">
            <div className="bf-field">
              <label htmlFor="bf-service">Servicio</label>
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
                  ★ {service.professionalRating.toFixed(1)}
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
                                ? "Formación complementaria · "
                                : "Titulación habilitante · "}
                              {credential.status === "example"
                                ? "Revisión de ejemplo"
                                : credential.status === "verified"
                                  ? "Revisada por BuqFit"
                                  : "Declarada por el profesional"}
                              {credential.kind === "enabling" &&
                              credential.declarationDate
                                ? ` · Declaración ${credential.declarationDate}`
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
                <label htmlFor="bf-mode">Modalidad</label>
                <select
                  id="bf-mode"
                  onChange={(event) => {
                    setMode(event.currentTarget.value as typeof mode);
                    setSlots([]);
                  }}
                  value={mode}
                >
                  {BOOKING_MODES.filter((option) =>
                    service?.modalities.includes(option.value),
                  ).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="bf-field">
                <label htmlFor="bf-date">Fecha de inicio</label>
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
                  {service?.format === "group" ? "Plazas" : "Personas"}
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
                <label htmlFor="bf-area">Zona de referencia</label>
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
                <label htmlFor="bf-repeat">Repetir semanalmente</label>
                <select
                  id="bf-repeat"
                  onChange={(event) =>
                    setRepeatCount(Number(event.currentTarget.value))
                  }
                  value={repeatCount}
                >
                  <option value="1">Una sesión</option>
                  <option value="2">2 semanas</option>
                  <option value="3">3 semanas</option>
                  <option value="4">4 semanas</option>
                </select>
                <small>
                  El servidor vuelve a comprobar cada fecha antes de retenerlas.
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
                ? "Comprobando agenda…"
                : "Ver horarios disponibles"}
            </button>
            <p className="bf-private-note">
              <strong>Privacidad:</strong> el calendario del profesional
              permanece privado; aquí solo aparecen las opciones viables.
            </p>
          </div>
          <div className="bf-times-panel">
            {service?.format === "group" ? (
              <>
                <div className="bf-times-heading">
                  <span className="bf-kicker">CLASES PRÓXIMAS</span>
                  <h3>Plazas y fechas</h3>
                  <p>El aforo se comprueba en cada reserva.</p>
                </div>
                {!classes.length ? (
                  <div className="bf-empty">
                    No hay clases publicadas para este servicio en las próximas
                    semanas.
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
                              {new Intl.DateTimeFormat("es-ES", {
                                month: "short",
                              }).format(new Date(`${session.date}T12:00:00`))}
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
                                ? "Completa"
                                : `${session.availableSeats} plazas disponibles`}{" "}
                              · aforo ${session.capacity}
                            </small>
                          </div>
                          {full ? (
                            <button
                              className="bf-button bf-button-outline bf-small"
                              onClick={() => void joinWaitlist(session)}
                              type="button"
                            >
                              Lista de espera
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
                              <span>{selected ? "Elegida" : "Elegir"}</span>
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
                    Continuar con {pickedClassIds.length} fecha
                    {pickedClassIds.length === 1 ? "" : "s"}
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="bf-times-heading">
                  <span className="bf-kicker">HORARIOS DISPONIBLES</span>
                  <h3>{formatDate(date)}</h3>
                  <p>
                    Bloques de {service?.durationMinutes ?? 0} min · horario
                    local
                  </p>
                </div>
                {!slots.length ? (
                  <div className="bf-empty">
                    <span className="bf-empty-icon">◷</span>
                    <strong>Elige un día para ver opciones.</strong>
                    <span>
                      Solo mostramos horarios que cumplen agenda, desplazamiento
                      y disponibilidad del espacio.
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
                                en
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
                Precio final calculado por BuqFit al crear el checkout. Incluye
                el desglose antes de simular el pago.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="bf-discovery-title" className="bf-discovery">
        <div className="bf-section-heading">
          <div>
            <span className="bf-kicker">PARA DESCUBRIR</span>
            <h2 id="bf-discovery-title">Servicios destacados</h2>
          </div>
          <span className="bf-muted">{catalog.services.length} servicios</span>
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
                      <span>★ {item.professionalRating.toFixed(1)}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="bf-service-delivery">
                      <span>
                        {item.format === "individual"
                          ? document.documentElement.lang.startsWith("en")
                            ? "One-to-one session"
                            : "Sesión individual"
                          : document.documentElement.lang.startsWith("en")
                            ? `Group session · up to ${item.groupCapacity ?? "—"}`
                            : `Sesión grupal · hasta ${item.groupCapacity ?? "—"}`}
                      </span>
                      <span>
                        {item.modalities.map(serviceModeLabel).join(" · ")}
                      </span>
                    </div>
                    {item.requiredEquipment.length > 0 && (
                      <p className="bf-service-equipment-note">
                        <strong>
                          {document.documentElement.lang.startsWith("en")
                            ? "Required equipment: "
                            : "Material necesario: "}
                        </strong>
                        {item.requiredEquipment.join(" · ")}
                      </p>
                    )}
                    {professional && (
                      <div className="bf-public-profile-facts">
                        <span>
                          {professional.yearsExperience === null
                            ? null
                            : document.documentElement.lang.startsWith("en")
                              ? `${professional.yearsExperience} years of experience`
                              : `${professional.yearsExperience} años de experiencia`}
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
                          {document.documentElement.lang.startsWith("en")
                            ? `Area: ${professional.publicZone}`
                            : `Zona: ${professional.publicZone}`}
                        </span>
                        {professional.trainingApproach && (
                          <p>{professional.trainingApproach}</p>
                        )}
                        {professional.specialties.length > 0 && (
                          <p>
                            <strong>
                              {document.documentElement.lang.startsWith("en")
                                ? "Specialties: "
                                : "Especialidades: "}
                            </strong>
                            {professional.specialties
                              .map(professionalTagLabel)
                              .join(" · ")}
                          </p>
                        )}
                        {professional.clientGroups.length > 0 && (
                          <p>
                            <strong>
                              {document.documentElement.lang.startsWith("en")
                                ? "Works with: "
                                : "Acompaña a: "}
                            </strong>
                            {professional.clientGroups
                              .map(professionalTagLabel)
                              .join(" · ")}
                          </p>
                        )}
                        {professional.spaces.length > 0 && (
                          <p>
                            <strong>
                              {document.documentElement.lang.startsWith("en")
                                ? "Gym links declared by the trainer: "
                                : "Gimnasios declarados por el profesional: "}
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
                            {document.documentElement.lang.startsWith("en")
                              ? "Watch introduction"
                              : "Ver presentación"}
                          </a>
                        )}
                        {professional.gallery.length > 0 && (
                          <div
                            className="bf-service-gallery"
                            aria-label={
                              document.documentElement.lang.startsWith("en")
                                ? "Trainer gallery"
                                : "Galería del profesional"
                            }
                          >
                            {professional.gallery.slice(0, 3).map((photo) => (
                              <img key={photo.id} src={photo.url} alt="" />
                            ))}
                          </div>
                        )}
                        <div className="bf-public-credential-group">
                          <strong>
                            {document.documentElement.lang.startsWith("en")
                              ? `Profession for this service: ${qualificationProfessionLabel(item.qualificationProfessionName)} · ${qualificationScopeLabel(item.qualificationScopeCode)}`
                              : `Profesión aplicable a este servicio: ${qualificationProfessionLabel(item.qualificationProfessionName)} · ${qualificationScopeLabel(item.qualificationScopeCode)}`}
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
                                    ? document.documentElement.lang.startsWith(
                                        "en",
                                      )
                                      ? "Local demo review"
                                      : "Revisión de ejemplo local"
                                    : credential.status === "verified"
                                      ? document.documentElement.lang.startsWith(
                                          "en",
                                        )
                                        ? "Reviewed by BuqFit"
                                        : "Revisada por BuqFit"
                                      : document.documentElement.lang.startsWith(
                                            "en",
                                          )
                                        ? "Declared by the professional"
                                        : "Declarada por el profesional"}
                                </small>
                              </span>
                            ),
                          )}
                        </div>
                        {complementaryCredentials.length > 0 && (
                          <div className="bf-public-credential-group">
                            <strong>
                              {document.documentElement.lang.startsWith("en")
                                ? "Complementary training"
                                : "Formación complementaria"}
                            </strong>
                            {complementaryCredentials.map(
                              (credential, credentialIndex) => (
                                <span
                                  className="bf-public-credential"
                                  key={`${credential.title}-${credentialIndex}`}
                                >
                                  <strong>{credential.title}</strong>
                                  <small>
                                    {credential.status === "example"
                                      ? document.documentElement.lang.startsWith(
                                          "en",
                                        )
                                        ? "Local demo review"
                                        : "Revisión de ejemplo local"
                                      : credential.status === "verified"
                                        ? document.documentElement.lang.startsWith(
                                            "en",
                                          )
                                          ? "Reviewed by BuqFit"
                                          : "Revisada por BuqFit"
                                        : document.documentElement.lang.startsWith(
                                              "en",
                                            )
                                          ? "Declared by the professional"
                                          : "Declarada por el profesional"}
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
                        <strong>
                          {document.documentElement.lang.startsWith("en")
                            ? "Before the session: "
                            : "Antes de la sesión: "}
                        </strong>
                        {item.preparationNotes}
                      </p>
                    )}
                    <p className="bf-service-policy">
                      {document.documentElement.lang.startsWith("en")
                        ? `Cancellation notice: ${item.cancellationNoticeHours} h`
                        : `Antelación para cancelar: ${item.cancellationNoticeHours} h`}
                    </p>
                    {professional?.reviews[0] && (
                      <blockquote className="bf-service-review">
                        <p>“{professional.reviews[0].body}”</p>
                        <cite>{professional.reviews[0].reviewerName}</cite>
                      </blockquote>
                    )}
                    <div className="bf-service-bottom">
                      <span>
                        {item.professionalName} · {item.durationMinutes} min
                      </span>
                      <strong>
                        {document.documentElement.lang.startsWith("en")
                          ? `${money(item.priceCents)} ${item.format === "group" ? "per person" : "per session"}`
                          : `${money(item.priceCents)} ${item.format === "group" ? "por persona" : "por sesión"}`}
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
                      {document.documentElement.lang.startsWith("en")
                        ? "Choose this service"
                        : "Elegir este servicio"}{" "}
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
            No hay servicios para mostrar. Intenta otra búsqueda.
          </div>
        )}
        {catalog.spaces.length > 0 && (
          <div className="bf-space-strip">
            <div>
              <span className="bf-kicker">ESPACIOS DISPONIBLES</span>
              <h3>El sitio también forma parte de la sesión.</h3>
            </div>
            <div className="bf-space-chips">
              {catalog.spaces.slice(0, 5).map((space) => (
                <span key={space.id}>
                  <b>{space.kind === "gym" ? "⌂" : "◇"}</b>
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
            <span className="bf-kicker">¿LISTA PARA RESERVAR?</span>
            <h2>Prueba el recorrido con un perfil local.</h2>
            <p>
              La sesión se guarda en el servidor y puedes cambiar entre cliente,
              profesional, gestor y revisor de credenciales.
            </p>
          </div>
          <button
            className="bf-button bf-button-dark"
            onClick={onLogin}
            type="button"
          >
            Elegir perfil de prueba <span>→</span>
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
          message:
            error instanceof Error
              ? error.message
              : "No se pudieron cargar las preferencias.",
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
        message:
          "Preferencias actualizadas. La disponibilidad futura las tendrá en cuenta.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message: error instanceof Error ? error.message : "No se pudo guardar.",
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
          <span className="bf-kicker">PERFIL PROFESIONAL</span>
          <h1>Tu forma de trabajar.</h1>
          <p>
            Configura la zona, los desplazamientos y las modalidades que el
            servidor usará para calcular huecos viables.
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>RADIO MÁXIMO</span>
          <strong>{preferences?.maxRadiusKm ?? "—"} km</strong>
          <small>desde tu ubicación base</small>
        </div>
      </div>
      <div className="bf-settings-grid">
        <form
          className="bf-panel bf-preferences-form"
          onSubmit={(event) => void save(event)}
        >
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">PREFERENCIAS</span>
              <h2>Agenda y desplazamientos</h2>
            </div>
            <span className="bf-local-tag">Guardado en PostgreSQL</span>
          </div>
          {!preferences ? (
            <p>Cargando preferencias…</p>
          ) : (
            <>
              <div className="bf-field">
                <label htmlFor="bf-training-approach">
                  Enfoque de entrenamiento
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
                    Años de experiencia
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
                  <label htmlFor="bf-languages">Idiomas</label>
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
                    <option value="other">Otro</option>
                  </select>
                </div>
              </div>
              <div className="bf-field">
                <label htmlFor="bf-base-location">Ubicación base</label>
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
                  label="Radio máximo (km)"
                  value={preferences.maxRadiusKm}
                  max={200}
                  onChange={(value) => patch({ maxRadiusKm: value })}
                />
                <NumberField
                  id="bf-travel"
                  label="Desplazamiento máximo (min)"
                  value={preferences.maxTravelMinutes}
                  max={360}
                  onChange={(value) => patch({ maxTravelMinutes: value })}
                />
              </div>
              <NumberField
                id="bf-buffer"
                label="Margen entre sesiones (min)"
                value={preferences.bufferMinutes}
                max={180}
                onChange={(value) => patch({ bufferMinutes: value })}
              />
              <fieldset className="bf-modality-fieldset">
                <legend>Modalidades que ofreces</legend>
                <div className="bf-modality-grid">
                  {BOOKING_MODES.map((item) => (
                    <label key={item.value}>
                      <input
                        checked={preferences.modalities.includes(item.value)}
                        onChange={() => toggleMode(item.value)}
                        type="checkbox"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <button
                className="bf-button bf-button-primary"
                disabled={busy}
                type="submit"
              >
                {busy ? "Guardando…" : "Guardar preferencias"}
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
            {professional?.headline ?? "Profesional"}
          </span>
          <h2>{professional?.name ?? actor.name}</h2>
          <p>{professional?.bio ?? "Tu perfil profesional."}</p>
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
              <strong>
                {document.documentElement.lang === "en"
                  ? "Works at"
                  : "Entrena en"}
              </strong>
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
                {review.reviewerName} · {review.rating}/5
              </cite>
            </blockquote>
          ))}
          <p className="bf-privacy-note">
            La agenda privada no se enseña al público. BuqFit publica solo los
            huecos que cumplen tus horarios y el tiempo de viaje.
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
          message:
            error instanceof Error
              ? error.message
              : "No se pudieron cargar los espacios.",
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
          message:
            error instanceof Error
              ? error.message
              : "No se pudieron cargar las métricas.",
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
          <span className="bf-kicker">GESTIÓN DE ESPACIOS</span>
          <h1>Tu espacio en movimiento.</h1>
          <p>
            Consulta reservas confirmadas y una estimación de uso e ingresos
            desde los datos persistidos.
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>INVENTARIO VINCULADO</span>
          <strong>{ownedSpaceRows.length.toString().padStart(2, "0")}</strong>
          <small>espacios</small>
        </div>
      </div>
      {loading ? (
        <div className="bf-empty">Cargando inventario…</div>
      ) : !ownedSpaceRows.length ? (
        <NoAccess message="Esta cuenta no tiene espacios vinculados." />
      ) : (
        <>
          <div className="bf-space-select-row">
            <label htmlFor="bf-owned-space">Espacio</label>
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
            <span>Próximos 30 días</span>
          </div>
          {selected && (
            <section className="bf-space-overview">
              <div className="bf-space-overview-art">
                <span className="bf-kicker">
                  {selected.kind === "gym" ? "GIMNASIO" : "SALA"} ·{" "}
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
                <span className="bf-kicker">USO DEL ESPACIO</span>
                <strong>{utilization}%</strong>
                <div className="bf-progress">
                  <span style={{ width: `${utilization}%` }} />
                </div>
                <small>
                  {metrics?.bookedMinutes ?? 0} min reservados de{" "}
                  {metrics?.openMinutes ?? 0} min abiertos
                </small>
              </div>
            </section>
          )}
          <div className="bf-metrics-grid">
            <MetricCard
              label="Reservas confirmadas"
              value={String(metrics?.confirmedOccurrences ?? 0)}
              foot="en el periodo seleccionado"
            />
            <MetricCard
              label="Tiempo reservado"
              value={`${((metrics?.bookedMinutes ?? 0) / 60).toLocaleString("es-ES", { maximumFractionDigits: 1 })} h`}
              foot="según las fechas elegidas"
            />
            <MetricCard
              label="Ingresos brutos"
              value={money(metrics?.grossEarningsCents ?? 0)}
              foot="reservas pagadas del espacio"
            />
            <MetricCard
              label="Estimación neta"
              value={money(metrics?.estimatedOwnerEarningsCents ?? 0)}
              foot="tras la comisión de muestra"
              highlight
            />
          </div>
          <p className="bf-note">
            Las métricas excluyen retenciones y pagos fallidos. Las tarifas y
            comisiones siguen siendo datos de prueba.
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const related = requests
    .filter(
      (request) =>
        request.senderActorId === actor.actorId ||
        request.recipientActorId === actor.actorId,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function markRead(request: InformationRequest): Promise<void> {
    setBusyId(request.id);
    try {
      await buqfitApi.patch(`/information-requests/${request.id}/read`, {});
      await onRefresh();
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo marcar como leída.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">INFORMACIÓN DE RESERVA</span>
          <h1>Solicitudes</h1>
          <p>
            El profesional puede pedir información al cliente o al gestor
            vinculado a una reserva. El destinatario puede leerla; aquí no hay
            chat ni respuestas.
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>NO LEÍDAS</span>
          <strong>
            {
              related.filter(
                (request) =>
                  request.recipientActorId === actor.actorId && !request.readAt,
              ).length
            }
          </strong>
          <small>para este perfil</small>
        </div>
      </div>
      {!related.length ? (
        <div className="bf-empty bf-empty-large">
          <strong>No hay solicitudes.</strong>
          <span>
            Las solicitudes relacionadas con tus reservas aparecerán aquí.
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
                    {received ? "Recibida" : "Enviada"}
                  </span>
                  <time dateTime={request.createdAt}>
                    {new Intl.DateTimeFormat("es-ES", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(request.createdAt))}
                  </time>
                </div>
                <h2>
                  {request.serviceName} · {formatDate(request.serviceDate)}
                </h2>
                <p className="bf-request-participants">
                  {received
                    ? `De ${request.senderName}`
                    : `Para ${request.recipientName}`}{" "}
                  · reserva vinculada
                </p>
                <div className="bf-request-body">{request.body}</div>
                {received && !request.readAt && (
                  <button
                    className="bf-button bf-button-outline bf-small"
                    disabled={busyId === request.id}
                    onClick={() => void markRead(request)}
                    type="button"
                  >
                    Marcar como leída
                  </button>
                )}
                {received && request.readAt && (
                  <small className="bf-read-state">Leída</small>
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
            <span className="bf-kicker">CHECKOUT LOCAL</span>
            <h2 id="bf-checkout-title">Revisa tu reserva</h2>
          </div>
          <button
            aria-label="Cerrar"
            className="bf-close"
            disabled={busy}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <p>
          El precio ha sido calculado por el servidor. Las fechas y plazas
          quedan retenidas durante 10 minutos.
        </p>
        {checkout.holdExpiresAt && (
          <div className="bf-hold-timer">
            <span>Retención hasta</span>
            <strong>
              {new Intl.DateTimeFormat("es-ES", {
                dateStyle: "short",
                timeStyle: "short",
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
              <span>{line.description}</span>
              <strong>{money(line.amountCents)}</strong>
            </li>
          ))}
        </ul>
        <div className="bf-checkout-total">
          <span>Total</span>
          <strong>{money(checkout.totalCents)}</strong>
        </div>
        {canPay ? (
          <div className="bf-payment-options">
            <span className="bf-kicker">ELIGE EL RESULTADO DE PRUEBA</span>
            <div className="bf-payment-buttons">
              <button
                className="bf-button bf-button-primary"
                disabled={busy}
                onClick={() => void onPay("success")}
                type="button"
              >
                {busy ? "Procesando…" : "Pago correcto"}
              </button>
              <button
                className="bf-button bf-button-outline"
                disabled={busy}
                onClick={() => void onPay("failure")}
                type="button"
              >
                Simular fallo
              </button>
              <button
                className="bf-button bf-button-danger"
                disabled={busy}
                onClick={() => void onPay("expired")}
                type="button"
              >
                Simular caducidad
              </button>
            </div>
            <small>
              La pasarela es ficticia y no solicita datos bancarios.
            </small>
          </div>
        ) : (
          <div className={`bf-checkout-result bf-result-${checkout.status}`}>
            <strong>
              {checkout.status === "paid"
                ? "Reserva confirmada"
                : checkout.status === "expired"
                  ? "Retención caducada"
                  : "Pago fallido"}
            </strong>
            <span>
              {checkout.status === "paid"
                ? "La reserva quedó guardada en la base local."
                : "No se ha confirmado ni cobrado una reserva."}
            </span>
            <button
              className="bf-button bf-button-dark"
              onClick={onClose}
              type="button"
            >
              Cerrar
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function NoAccess({
  message = "Este perfil no tiene acceso a esta sección.",
}: {
  message?: string;
}) {
  return (
    <div className="bf-empty bf-empty-large">
      <strong>Sección no disponible</strong>
      <span>{message}</span>
    </div>
  );
}

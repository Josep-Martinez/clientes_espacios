import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  buqfitApi,
  type BookingMode,
  type ProfessionalService,
} from "../api/buqfit.ts";

type Feedback = {
  kind: "success" | "error" | "info";
  message: string;
} | null;

type QualificationOption = {
  qualificationScopeCode: string;
  professionName: string;
  territoryCode: string;
};

type Draft = {
  id: string | null;
  name: string;
  category: string;
  description: string;
  format: "individual" | "group";
  durationMinutes: number;
  priceEuros: string;
  modalities: BookingMode[];
  requiredEquipment: string;
  groupCapacity: number | null;
  classActivity: string;
  qualificationScopeCode: string;
  servesMinors: boolean;
  preparationNotes: string;
  cancellationNoticeHours: number;
  rescheduleNoticeHours: number;
};

type Locale = "es" | "en";

const modes: Array<[BookingMode, string, string]> = [
  ["gym", "Gimnasio", "Gym"],
  ["room", "Sala", "Studio"],
  ["home", "A domicilio", "At home"],
  ["online", "En línea", "Online"],
];

const copy = {
  es: {
    heading: "Tus servicios",
    intro:
      "Define qué ofreces y cuánto cuesta. Cada reserva nueva usará el precio que fijes aquí; las reservas anteriores conservan su importe.",
    add: "Añadir servicio",
    edit: "Editar",
    save: "Guardar servicio",
    cancel: "Cancelar edición",
    saving: "Guardando…",
    name: "Nombre del servicio",
    category: "Categoría",
    description: "Descripción",
    duration: "Duración (minutos)",
    price: "Precio",
    priceHint: "En los servicios grupales el precio se cobra por persona.",
    pricePerSession: "por sesión",
    pricePerPerson: "por persona",
    format: "Formato",
    individual: "Individual",
    group: "Grupal",
    capacity: "Plazas máximas",
    classActivity: "Actividad de la clase",
    modalities: "Modalidades disponibles",
    equipment: "Material necesario",
    equipmentHint: "Separa los elementos con comas.",
    scope: "Profesión regulada aplicable",
    scopeHint:
      "BuqFit relaciona este servicio con los requisitos habilitantes de la Comunitat Valenciana.",
    territory: "Territorio de aplicación",
    territoryName: "Comunitat Valenciana",
    enabling: "Cualificación habilitante",
    servesMinors: "Este servicio implica contacto habitual con menores",
    servesMinorsHint:
      "Márcalo solo si corresponde. La reserva seguirá oculta hasta revisar de forma privada la comprobación legal aplicable.",
    preparation: "Qué traer o preparar",
    preparationHint: "Este texto se mostrará antes de reservar.",
    cancellation: "Antelación mínima para cancelar (horas)",
    reschedule: "Plazo orientativo para cambios (horas)",
    policyHint:
      "El plazo de cancelación se fija para nuevas reservas. BuqFit aún no permite tramitar reprogramaciones desde una reserva; el plazo de cambios queda guardado como referencia.",
    empty:
      "Todavía no tienes servicios. Añade el primero para que puedan reservarte.",
    saved: "Servicio actualizado.",
    created: "Servicio publicado.",
    loadError: "No se pudieron cargar los servicios.",
    saveError: "No se pudo guardar el servicio. Revisa los campos y el precio.",
    noOptions: "No hay reglas de cualificación activas para este territorio.",
  },
  en: {
    heading: "Your services",
    intro:
      "Describe what you offer and set the price. New bookings use the price you set here; existing bookings keep their original amount.",
    add: "Add a service",
    edit: "Edit",
    save: "Save service",
    cancel: "Cancel editing",
    saving: "Saving…",
    name: "Service name",
    category: "Category",
    description: "Description",
    duration: "Duration (minutes)",
    price: "Price",
    priceHint: "For group services, the price is charged per person.",
    pricePerSession: "per session",
    pricePerPerson: "per person",
    format: "Format",
    individual: "One-to-one",
    group: "Group",
    capacity: "Maximum places",
    classActivity: "Class activity",
    modalities: "Available formats",
    equipment: "Required equipment",
    equipmentHint: "Separate items with commas.",
    scope: "Applicable regulated profession",
    scopeHint:
      "BuqFit links this service to the enabling requirements in the Valencian Community.",
    territory: "Applicable territory",
    territoryName: "Valencian Community",
    enabling: "Enabling qualification",
    servesMinors: "This service involves regular contact with minors",
    servesMinorsHint:
      "Select this only when applicable. The service stays hidden until the required legal check is privately reviewed.",
    preparation: "What to bring or prepare",
    preparationHint: "Clients will see this before booking.",
    cancellation: "Minimum cancellation notice (hours)",
    reschedule: "Suggested notice for changes (hours)",
    policyHint:
      "The cancellation window is fixed for new bookings. BuqFit does not yet support rescheduling from a booking; the change notice is stored for reference.",
    empty: "You have no services yet. Add one so clients can book you.",
    saved: "Service updated.",
    created: "Service published.",
    loadError: "Could not load your services.",
    saveError: "Could not save this service. Check the fields and price.",
    noOptions: "There are no active qualification rules for this territory.",
  },
} as const;

function currentLocale(): Locale {
  if (typeof document === "undefined") return "en";
  return document.documentElement.lang.toLowerCase().startsWith("es")
    ? "es"
    : "en";
}

function toDraft(
  service: ProfessionalService,
  id: string | null = service.id,
): Draft {
  return {
    id,
    name: service.name,
    category: service.category,
    description: service.description,
    format: service.format,
    durationMinutes: service.durationMinutes,
    priceEuros: (service.priceCents / 100).toFixed(2),
    modalities: service.modalities,
    requiredEquipment: service.requiredEquipment.join(", "),
    groupCapacity: service.groupCapacity,
    classActivity: service.classActivity ?? "",
    qualificationScopeCode: service.qualificationScopeCode,
    servesMinors: service.servesMinors,
    preparationNotes: service.preparationNotes,
    cancellationNoticeHours: service.cancellationNoticeHours,
    rescheduleNoticeHours: service.rescheduleNoticeHours,
  };
}

function emptyDraft(scopeCode: string): Draft {
  return {
    id: null,
    name: "",
    category: "Entrenamiento personal",
    description: "",
    format: "individual",
    durationMinutes: 60,
    priceEuros: "",
    modalities: ["gym", "online"],
    requiredEquipment: "",
    groupCapacity: null,
    classActivity: "",
    qualificationScopeCode: scopeCode,
    servesMinors: false,
    preparationNotes: "",
    cancellationNoticeHours: 24,
    rescheduleNoticeHours: 24,
  };
}

function priceLabel(priceCents: number, language: Locale): string {
  return new Intl.NumberFormat(language === "es" ? "es-ES" : "en-GB", {
    style: "currency",
    currency: "EUR",
  }).format(priceCents / 100);
}

function qualificationScopeLabel(code: string, language: Locale): string {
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
  const pair = labels[code];
  return pair ? pair[language === "es" ? 0 : 1] : code;
}

function professionLabel(value: string, language: Locale): string {
  if (language === "es") return value;
  const labels: Record<string, string> = {
    "Preparador/a físico/a": "Physical trainer",
    "Monitor/a deportivo/a": "Sports instructor",
  };
  return labels[value] ?? value;
}

export function ProfessionalServicesPanel({
  onFeedback,
  onCatalogRefresh,
}: {
  onFeedback: (feedback: Feedback) => void;
  onCatalogRefresh: () => Promise<void>;
}) {
  const language = currentLocale();
  const labels = copy[language];
  const [services, setServices] = useState<ProfessionalService[]>([]);
  const [options, setOptions] = useState<QualificationOption[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const scopeOptions = useMemo(() => {
    const knownCodes = new Set(
      options.map((item) => item.qualificationScopeCode),
    );
    const currentScope = draft?.qualificationScopeCode;
    return currentScope && !knownCodes.has(currentScope)
      ? [
          ...options,
          {
            qualificationScopeCode: currentScope,
            professionName: currentScope,
            territoryCode: "ES-VC",
          },
        ]
      : options;
  }, [draft?.qualificationScopeCode, options]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      buqfitApi.get<ProfessionalService[]>("/professional/services"),
      buqfitApi.get<QualificationOption[]>("/professional/service-options"),
    ])
      .then(([serviceRows, qualificationOptions]) => {
        if (!active) return;
        setServices(serviceRows);
        setOptions(qualificationOptions);
        setLoaded(true);
      })
      .catch(() => {
        if (active) onFeedback({ kind: "error", message: labels.loadError });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [labels.loadError, onFeedback]);

  function patchDraft(values: Partial<Draft>): void {
    setDraft((current) => (current ? { ...current, ...values } : current));
  }

  function toggleMode(mode: BookingMode): void {
    if (!draft) return;
    patchDraft({
      modalities: draft.modalities.includes(mode)
        ? draft.modalities.filter((item) => item !== mode)
        : [...draft.modalities, mode],
    });
  }

  async function saveService(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!draft) return;
    const price = Number(draft.priceEuros.replace(",", "."));
    if (!Number.isFinite(price) || price < 1 || price > 10000) {
      onFeedback({ kind: "error", message: labels.saveError });
      return;
    }
    const input = {
      name: draft.name,
      category: draft.category,
      description: draft.description,
      format: draft.format,
      durationMinutes: draft.durationMinutes,
      priceCents: Math.round(price * 100),
      modalities: draft.modalities,
      requiredEquipment: draft.requiredEquipment
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      groupCapacity: draft.format === "group" ? draft.groupCapacity : null,
      classActivity:
        draft.format === "group" ? draft.classActivity.trim() || null : null,
      qualificationScopeCode: draft.qualificationScopeCode,
      servesMinors: draft.servesMinors,
      preparationNotes: draft.preparationNotes,
      cancellationNoticeHours: draft.cancellationNoticeHours,
      rescheduleNoticeHours: draft.rescheduleNoticeHours,
    };
    setSaving(true);
    try {
      const saved = draft.id
        ? await buqfitApi.patch<ProfessionalService>(
            `/professional/services/${draft.id}`,
            input,
          )
        : await buqfitApi.post<ProfessionalService>(
            "/professional/services",
            input,
          );
      setServices((current) =>
        draft.id
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved].sort((first, second) =>
              first.name.localeCompare(
                second.name,
                language === "es" ? "es-ES" : "en-GB",
              ),
            ),
      );
      setDraft(null);
      await onCatalogRefresh();
      onFeedback({
        kind: "success",
        message: draft.id ? labels.saved : labels.created,
      });
    } catch {
      onFeedback({ kind: "error", message: labels.saveError });
    } finally {
      setSaving(false);
    }
  }

  function startCreate(): void {
    const option = options[0];
    if (!option) {
      onFeedback({ kind: "error", message: labels.noOptions });
      return;
    }
    setDraft(emptyDraft(option.qualificationScopeCode));
  }

  if (loading)
    return (
      <section className="bf-panel bf-service-management" aria-busy="true">
        <p role="status">
          {language === "es" ? "Cargando servicios…" : "Loading services…"}
        </p>
      </section>
    );
  if (!loaded) return null;

  return (
    <section
      className="bf-panel bf-service-management"
      aria-labelledby="bf-service-management-title"
    >
      <header className="bf-panel-heading">
        <div>
          <h2 id="bf-service-management-title">{labels.heading}</h2>
          <p>{labels.intro}</p>
        </div>
        {!draft && (
          <button
            className="bf-button bf-button-primary"
            onClick={startCreate}
            type="button"
          >
            {labels.add}
          </button>
        )}
      </header>

      {services.length ? (
        <ul className="bf-managed-service-list">
          {services.map((service) => (
            <li className="bf-managed-service" key={service.id}>
              <div className="bf-managed-service-copy">
                <strong>{service.name}</strong>
                <span>
                  {service.category} · {service.durationMinutes} min
                </span>
                <small>
                  {professionLabel(
                    service.qualificationProfessionName,
                    language,
                  )}{" "}
                  ·{" "}
                  {qualificationScopeLabel(
                    service.qualificationScopeCode,
                    language,
                  )}
                </small>
                {service.description && <p>{service.description}</p>}
              </div>
              <div className="bf-managed-service-price">
                <strong>{priceLabel(service.priceCents, language)}</strong>
                <small>
                  {service.format === "group"
                    ? labels.pricePerPerson
                    : labels.pricePerSession}
                </small>
              </div>
              <button
                className="bf-button bf-button-outline bf-small"
                onClick={() => setDraft(toDraft(service))}
                type="button"
              >
                {labels.edit}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="bf-empty-note bf-service-empty">
          <strong>{labels.empty}</strong>
          <button
            className="bf-button bf-button-primary"
            onClick={startCreate}
            type="button"
          >
            {labels.add}
          </button>
        </div>
      )}

      {draft && (
        <form
          className="bf-service-editor"
          onSubmit={(event) => void saveService(event)}
        >
          <div className="bf-service-editor-heading">
            <h3>{draft.id ? draft.name : labels.add}</h3>
            <button
              className="bf-link-button"
              onClick={() => setDraft(null)}
              type="button"
            >
              {labels.cancel}
            </button>
          </div>
          <div className="bf-form-row">
            <div className="bf-field">
              <label htmlFor="bf-service-name">{labels.name}</label>
              <input
                id="bf-service-name"
                maxLength={120}
                minLength={3}
                onChange={(event) =>
                  patchDraft({ name: event.currentTarget.value })
                }
                required
                value={draft.name}
              />
            </div>
            <div className="bf-field">
              <label htmlFor="bf-service-category">{labels.category}</label>
              <input
                id="bf-service-category"
                maxLength={80}
                minLength={2}
                onChange={(event) =>
                  patchDraft({ category: event.currentTarget.value })
                }
                required
                value={draft.category}
              />
            </div>
          </div>
          <div className="bf-field">
            <label htmlFor="bf-service-description">{labels.description}</label>
            <textarea
              id="bf-service-description"
              maxLength={1200}
              minLength={10}
              onChange={(event) =>
                patchDraft({ description: event.currentTarget.value })
              }
              required
              rows={3}
              value={draft.description}
            />
          </div>
          <div className="bf-form-row bf-service-pricing-row">
            <div className="bf-field">
              <label htmlFor="bf-service-price">
                {draft.format === "group"
                  ? `${labels.price} · ${labels.pricePerPerson}`
                  : `${labels.price} · ${labels.pricePerSession}`}
              </label>
              <div className="bf-currency-input">
                <input
                  id="bf-service-price"
                  max="10000"
                  min="1"
                  onChange={(event) =>
                    patchDraft({ priceEuros: event.currentTarget.value })
                  }
                  required
                  step="0.01"
                  type="number"
                  value={draft.priceEuros}
                />
                <span aria-hidden="true">€</span>
              </div>
              <small>{labels.priceHint}</small>
            </div>
            <div className="bf-field">
              <label htmlFor="bf-service-duration">{labels.duration}</label>
              <input
                id="bf-service-duration"
                max="480"
                min="10"
                onChange={(event) =>
                  patchDraft({
                    durationMinutes: Number(event.currentTarget.value),
                  })
                }
                required
                type="number"
                value={draft.durationMinutes}
              />
            </div>
            <div className="bf-field">
              <label htmlFor="bf-service-format">{labels.format}</label>
              <select
                id="bf-service-format"
                onChange={(event) =>
                  patchDraft({
                    format: event.currentTarget.value as Draft["format"],
                    groupCapacity:
                      event.currentTarget.value === "group"
                        ? (draft.groupCapacity ?? 6)
                        : null,
                  })
                }
                value={draft.format}
              >
                <option value="individual">{labels.individual}</option>
                <option value="group">{labels.group}</option>
              </select>
            </div>
          </div>
          {draft.format === "group" && (
            <div className="bf-form-row">
              <div className="bf-field">
                <label htmlFor="bf-service-capacity">{labels.capacity}</label>
                <input
                  id="bf-service-capacity"
                  max="40"
                  min="2"
                  onChange={(event) =>
                    patchDraft({
                      groupCapacity: Number(event.currentTarget.value),
                    })
                  }
                  required
                  type="number"
                  value={draft.groupCapacity ?? 6}
                />
              </div>
              <div className="bf-field">
                <label htmlFor="bf-service-class-activity">
                  {labels.classActivity}
                </label>
                <input
                  id="bf-service-class-activity"
                  maxLength={120}
                  onChange={(event) =>
                    patchDraft({ classActivity: event.currentTarget.value })
                  }
                  value={draft.classActivity}
                />
              </div>
            </div>
          )}
          <fieldset className="bf-chip-fieldset">
            <legend>{labels.modalities}</legend>
            <div className="bf-chip-grid">
              {modes.map(([value, spanish, english]) => (
                <label className="bf-chip-option" key={value}>
                  <input
                    checked={draft.modalities.includes(value)}
                    onChange={() => toggleMode(value)}
                    type="checkbox"
                  />
                  <span>{language === "es" ? spanish : english}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="bf-check-row bf-service-minors-check">
            <input
              checked={draft.servesMinors}
              onChange={(event) =>
                patchDraft({ servesMinors: event.currentTarget.checked })
              }
              type="checkbox"
            />
            <span>
              <strong>{labels.servesMinors}</strong>
              <small>{labels.servesMinorsHint}</small>
            </span>
          </label>
          <div className="bf-form-row">
            <div className="bf-field">
              <label htmlFor="bf-service-equipment">{labels.equipment}</label>
              <input
                id="bf-service-equipment"
                maxLength={1200}
                onChange={(event) =>
                  patchDraft({ requiredEquipment: event.currentTarget.value })
                }
                value={draft.requiredEquipment}
              />
              <small>{labels.equipmentHint}</small>
            </div>
            <div className="bf-field">
              <label htmlFor="bf-service-scope">{labels.scope}</label>
              <select
                id="bf-service-scope"
                onChange={(event) =>
                  patchDraft({
                    qualificationScopeCode: event.currentTarget.value,
                  })
                }
                required
                value={draft.qualificationScopeCode}
              >
                {scopeOptions.map((option) => (
                  <option
                    key={`${option.territoryCode}:${option.qualificationScopeCode}`}
                    value={option.qualificationScopeCode}
                  >
                    {professionLabel(option.professionName, language)} ·{" "}
                    {qualificationScopeLabel(
                      option.qualificationScopeCode,
                      language,
                    )}
                  </option>
                ))}
              </select>
              <small>{labels.scopeHint}</small>
            </div>
            <div className="bf-field">
              <span className="bf-field-label">{labels.territory}</span>
              <div className="bf-readonly-value">{labels.territoryName}</div>
            </div>
          </div>
          <div className="bf-field">
            <label htmlFor="bf-service-preparation">{labels.preparation}</label>
            <textarea
              id="bf-service-preparation"
              maxLength={500}
              onChange={(event) =>
                patchDraft({ preparationNotes: event.currentTarget.value })
              }
              rows={2}
              value={draft.preparationNotes}
            />
            <small>{labels.preparationHint}</small>
          </div>
          <div className="bf-form-row">
            <div className="bf-field">
              <label htmlFor="bf-service-cancellation">
                {labels.cancellation}
              </label>
              <input
                id="bf-service-cancellation"
                max="720"
                min="0"
                onChange={(event) =>
                  patchDraft({
                    cancellationNoticeHours: Number(event.currentTarget.value),
                  })
                }
                required
                type="number"
                value={draft.cancellationNoticeHours}
              />
            </div>
            <div className="bf-field">
              <label htmlFor="bf-service-reschedule">{labels.reschedule}</label>
              <input
                id="bf-service-reschedule"
                max="720"
                min="0"
                onChange={(event) =>
                  patchDraft({
                    rescheduleNoticeHours: Number(event.currentTarget.value),
                  })
                }
                required
                type="number"
                value={draft.rescheduleNoticeHours}
              />
            </div>
          </div>
          <p className="bf-inline-notice">{labels.policyHint}</p>
          <button
            className="bf-button bf-button-primary"
            disabled={saving}
            type="submit"
          >
            {saving ? labels.saving : labels.save}
          </button>
        </form>
      )}
    </section>
  );
}

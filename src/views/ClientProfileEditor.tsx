import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  buqfitApi,
  type ClientProfileData,
  type Location,
} from "../api/buqfit.ts";

type Feedback = {
  kind: "success" | "error" | "info";
  message: string;
} | null;
type ContactMethod = "email" | "phone";
type Locale = "es" | "en";

const copy = {
  es: {
    heading: "Tu perfil de cliente",
    intro:
      "Completa estos datos para poder reservar. Tu contacto y tus preferencias no se muestran en tu perfil público.",
    progress: "campos obligatorios completos",
    basics: "Tus datos",
    name: "Nombre y apellidos",
    contactMethod: "Medio de contacto",
    email: "Correo electrónico",
    phone: "Teléfono",
    contact: "Dato de contacto",
    contactHint:
      "Elige un medio válido para poder localizarte por cambios en una reserva.",
    zone: "Zona habitual",
    zonePlaceholder: "Elige una zona",
    interests: "Servicios que te interesan",
    interestsHint: "Elige uno o varios tipos de servicio.",
    privacy:
      "La zona se usará como referencia inicial al buscar. La dirección exacta solo se pediría para una reserva a domicilio.",
    save: "Guardar perfil",
    saving: "Guardando…",
    saved: "Perfil de cliente guardado.",
    requiredError: "Completa el nombre, contacto, zona y al menos un servicio.",
    loadOptionsError:
      "Ahora no hay servicios disponibles para seleccionar. Inténtalo más tarde.",
    saveError: "No se pudo guardar el perfil.",
    required: "Obligatorio",
    categories: {
      "Entrenamiento personal": "Entrenamiento personal",
      Pilates: "Pilates",
      Movilidad: "Movilidad",
      Fisioterapia: "Fisioterapia",
      Yoga: "Yoga",
      Podología: "Podología",
      "Masaje deportivo": "Masaje deportivo",
      "Dietética y nutrición": "Dietética y nutrición",
    },
  },
  en: {
    heading: "Your client profile",
    intro:
      "Complete these details before booking. Your contact details and preferences are not shown on a public profile.",
    progress: "required fields complete",
    basics: "Your details",
    name: "Full name",
    contactMethod: "Contact method",
    email: "Email",
    phone: "Phone",
    contact: "Contact detail",
    contactHint: "Choose a valid way to reach you about booking changes.",
    zone: "Usual area",
    zonePlaceholder: "Choose an area",
    interests: "Services you are interested in",
    interestsHint: "Choose one or more service types.",
    privacy:
      "Your area will be the starting point for searches. An exact address is only requested for a home visit booking.",
    save: "Save profile",
    saving: "Saving…",
    saved: "Client profile saved.",
    requiredError:
      "Enter your name, contact detail, area, and at least one service type.",
    loadOptionsError:
      "There are no services available to select right now. Try again later.",
    saveError: "Could not save your profile.",
    required: "Required",
    categories: {
      "Entrenamiento personal": "Personal training",
      Pilates: "Pilates",
      Movilidad: "Mobility",
      Fisioterapia: "Physiotherapy",
      Yoga: "Yoga",
      Podología: "Podiatry",
      "Masaje deportivo": "Sports massage",
      "Dietética y nutrición": "Dietitian and nutritionist",
    },
  },
} as const;

function locale(): Locale {
  if (typeof document === "undefined") return "en";
  return document.documentElement.lang.toLowerCase().startsWith("es")
    ? "es"
    : "en";
}

function categoryLabel(category: string, language: Locale): string {
  return (
    copy[language].categories[
      category as keyof (typeof copy)["es"]["categories"]
    ] ?? category
  );
}

function initialMethod(profile: ClientProfileData): ContactMethod {
  return profile.contactMethod ?? "email";
}

function validContact(method: ContactMethod, value: string): boolean {
  if (method === "email")
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  return /^\+?[1-9]\d{7,14}$/.test(value.replace(/[\s()-]/g, ""));
}

export function ClientProfileEditor({
  profile,
  locations,
  interestOptions,
  onSaved,
  onFeedback,
}: {
  profile: ClientProfileData;
  locations: Location[];
  interestOptions: string[];
  onSaved: (profile: ClientProfileData) => void;
  onFeedback: (feedback: Feedback) => void;
}) {
  const language = locale();
  const labels = copy[language];
  const [name, setName] = useState(profile.name);
  const [contactMethod, setContactMethod] = useState<ContactMethod>(
    initialMethod(profile),
  );
  const [contactValue, setContactValue] = useState(profile.contactValue);
  const [preferredLocationId, setPreferredLocationId] = useState(
    profile.preferredLocationId ?? "",
  );
  const [serviceInterests, setServiceInterests] = useState<string[]>(
    profile.serviceInterests,
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    setName(profile.name);
    setContactMethod(initialMethod(profile));
    setContactValue(profile.contactValue);
    setPreferredLocationId(profile.preferredLocationId ?? "");
    setServiceInterests(profile.serviceInterests);
  }, [profile]);

  const visibleLocations = useMemo(
    () => locations.filter((location) => !location.isOnline),
    [locations],
  );
  const completeCount = [
    name.trim().length >= 2,
    validContact(contactMethod, contactValue),
    Boolean(preferredLocationId),
    serviceInterests.length > 0,
  ].filter(Boolean).length;

  function toggleInterest(value: string): void {
    setServiceInterests((current) =>
      current.includes(value)
        ? current.filter((interest) => interest !== value)
        : [...current, value],
    );
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (
      name.trim().length < 2 ||
      !contactValue.trim() ||
      !preferredLocationId ||
      serviceInterests.length === 0
    ) {
      setFormError(labels.requiredError);
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const saved = await buqfitApi.patch<ClientProfileData>(
        "/client/profile",
        {
          name,
          contactMethod,
          contactValue,
          preferredLocationId,
          serviceInterests,
        },
      );
      onSaved(saved);
      onFeedback({ kind: "success", message: labels.saved });
    } catch (error) {
      const message = error instanceof Error ? error.message : labels.saveError;
      setFormError(message);
      onFeedback({ kind: "error", message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="bf-client-profile-title"
      className="bf-panel bf-profile-editor bf-client-profile"
    >
      <header className="bf-panel-heading">
        <div>
          <h2 id="bf-client-profile-title">{labels.heading}</h2>
          <p>{labels.intro}</p>
        </div>
        <span className="bf-client-profile-progress" aria-live="polite">
          {completeCount}/4 {labels.progress}
        </span>
      </header>

      <form className="bf-profile-editor-form" onSubmit={saveProfile}>
        <section className="bf-profile-editor-section">
          <h3>{labels.basics}</h3>
          <div className="bf-form-row">
            <div className="bf-field">
              <label htmlFor="bf-client-name">{labels.name}</label>
              <input
                autoComplete="name"
                id="bf-client-name"
                maxLength={120}
                minLength={2}
                onChange={(event) => setName(event.currentTarget.value)}
                required
                value={name}
              />
            </div>
            <div className="bf-field">
              <label htmlFor="bf-client-contact-method">
                {labels.contactMethod}
              </label>
              <select
                id="bf-client-contact-method"
                onChange={(event) => {
                  setContactMethod(event.currentTarget.value as ContactMethod);
                  setContactValue("");
                }}
                value={contactMethod}
              >
                <option value="email">{labels.email}</option>
                <option value="phone">{labels.phone}</option>
              </select>
            </div>
          </div>
          <div className="bf-field">
            <label htmlFor="bf-client-contact-value">{labels.contact}</label>
            <input
              autoComplete={contactMethod === "email" ? "email" : "tel"}
              id="bf-client-contact-value"
              maxLength={254}
              minLength={contactMethod === "phone" ? 8 : undefined}
              onChange={(event) => setContactValue(event.currentTarget.value)}
              placeholder={
                contactMethod === "email"
                  ? "nombre@correo.com"
                  : "+34 600 000 000"
              }
              required
              pattern={
                contactMethod === "phone"
                  ? "[+]?[1-9][0-9 ()-]{7,20}"
                  : undefined
              }
              type={contactMethod === "email" ? "email" : "tel"}
              value={contactValue}
            />
            <small>{labels.contactHint}</small>
          </div>
        </section>

        <section className="bf-profile-editor-section">
          <h3>{labels.zone}</h3>
          <div className="bf-field">
            <label htmlFor="bf-client-zone">{labels.zone}</label>
            <select
              id="bf-client-zone"
              onChange={(event) =>
                setPreferredLocationId(event.currentTarget.value)
              }
              required
              value={preferredLocationId}
            >
              <option value="">{labels.zonePlaceholder}</option>
              {visibleLocations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
            <small>{labels.privacy}</small>
          </div>
        </section>

        <section className="bf-profile-editor-section">
          <fieldset className="bf-chip-fieldset bf-client-interest-fieldset">
            <legend>{labels.interests}</legend>
            <p>{labels.interestsHint}</p>
            {interestOptions.length > 0 ? (
              <div className="bf-chip-grid">
                {interestOptions.map((interest) => (
                  <label className="bf-chip-option" key={interest}>
                    <input
                      checked={serviceInterests.includes(interest)}
                      onChange={() => toggleInterest(interest)}
                      type="checkbox"
                    />
                    <span>{categoryLabel(interest, language)}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="bf-empty-note">{labels.loadOptionsError}</p>
            )}
          </fieldset>
        </section>

        {formError && (
          <p className="bf-inline-notice" role="alert">
            {formError}
          </p>
        )}
        <button
          className="bf-button bf-button-primary"
          disabled={saving || interestOptions.length === 0}
          type="submit"
        >
          {saving ? labels.saving : labels.save}
        </button>
      </form>
    </section>
  );
}

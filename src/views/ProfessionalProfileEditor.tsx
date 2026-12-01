import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  buqfitApi,
  type ProfessionalProfileData,
  type ProfessionalSpace,
} from "../api/buqfit.ts";

type Feedback = {
  kind: "success" | "error" | "info";
  message: string;
} | null;

type SpaceOption = Pick<ProfessionalSpace, "id" | "name" | "locationName"> & {
  linked: boolean;
};
type MediaItem = ProfessionalProfileData["media"][number];
type Locale = "es" | "en";

const specialtyChoices = [
  ["strength", "Fuerza", "Strength"],
  ["hypertrophy", "Hipertrofia", "Hypertrophy"],
  ["conditioning", "Acondicionamiento", "Conditioning"],
  ["mobility", "Movilidad", "Mobility"],
  ["sports_performance", "Rendimiento deportivo", "Sports performance"],
  ["running", "Running", "Running"],
] as const;

const clientChoices = [
  ["beginners", "Personas que empiezan", "Beginners"],
  [
    "returning_to_exercise",
    "Personas que retoman el ejercicio",
    "Returning to exercise",
  ],
  ["older_adults", "Personas mayores", "Older adults"],
  ["recreational_athletes", "Deportistas recreativos", "Recreational athletes"],
  [
    "competitive_athletes",
    "Deportistas de competición",
    "Competitive athletes",
  ],
] as const;

const copy = {
  es: {
    heading: "Tu perfil de entrenador",
    intro:
      "Cuenta cómo trabajas y qué tipo de entrenamiento ofreces. Tus datos de salud y documentos legales no se publican aquí.",
    identity: "Presentación",
    headline: "Titular profesional",
    publicZone: "Zona aproximada que muestras",
    publicZoneHint:
      "Indica una ciudad o zona; no compartas tu dirección particular.",
    bio: "Sobre tu forma de trabajar",
    specialties: "Especialidades",
    clients: "Personas a las que acompañas",
    video: "Vídeo de presentación",
    videoHint: "Añade un enlace público de YouTube o Vimeo.",
    media: "Fotos del perfil",
    avatar: "Foto principal",
    gallery: "Galería",
    imageFile: "Archivo de imagen",
    choose: "Elegir imagen",
    upload: "Subir imagen",
    remove: "Quitar imagen",
    fileHint: "JPG, PNG o WebP · máximo 4 MB",
    gyms: "Gimnasios donde ofreces sesiones",
    gymsHint:
      "La relación se mostrará como declarada por ti. La ficha y los servicios del gimnasio siguen separados.",
    noGyms: "Todavía no hay gimnasios disponibles para vincular.",
    saveProfile: "Guardar presentación",
    saveGyms: "Guardar gimnasios",
    loading: "Cargando perfil…",
    saving: "Guardando…",
    saved: "Perfil actualizado.",
    gymsSaved: "Gimnasios actualizados.",
    uploaded: "Imagen subida.",
    removed: "Imagen eliminada.",
    loadError: "No se pudo cargar el perfil.",
    saveError: "No se pudieron guardar los cambios.",
    imageError: "No se pudo procesar la imagen.",
    imageValidation: "Elige una imagen JPG, PNG o WebP de hasta 4 MB.",
    imageAlt: "Vista previa de la imagen del perfil",
    noImages: "Añade fotos para que los clientes vean tu espacio de trabajo.",
  },
  en: {
    heading: "Your trainer profile",
    intro:
      "Describe how you work and the training you offer. Health data and legal documents are not published here.",
    identity: "Introduction",
    headline: "Professional headline",
    publicZone: "Approximate public area",
    publicZoneHint: "Enter a city or area; do not share your home address.",
    bio: "How you work",
    specialties: "Specialties",
    clients: "People you work with",
    video: "Introduction video",
    videoHint: "Add a public YouTube or Vimeo link.",
    media: "Profile photos",
    avatar: "Main photo",
    gallery: "Gallery",
    imageFile: "Image file",
    choose: "Choose image",
    upload: "Upload image",
    remove: "Remove image",
    fileHint: "JPG, PNG, or WebP · 4 MB maximum",
    gyms: "Gyms where you offer sessions",
    gymsHint:
      "Your link will be shown as declared by you. The gym profile and its services stay separate.",
    noGyms: "There are no gyms available to link yet.",
    saveProfile: "Save introduction",
    saveGyms: "Save gyms",
    loading: "Loading profile…",
    saving: "Saving…",
    saved: "Profile updated.",
    gymsSaved: "Gyms updated.",
    uploaded: "Image uploaded.",
    removed: "Image removed.",
    loadError: "Could not load the profile.",
    saveError: "Could not save your changes.",
    imageError: "Could not process the image.",
    imageValidation: "Choose a JPG, PNG, or WebP image up to 4 MB.",
    imageAlt: "Profile image preview",
    noImages: "Add photos so clients can see your training environment.",
  },
} as const;

function locale(): Locale {
  if (typeof document === "undefined") return "en";
  return document.documentElement.lang.toLowerCase().startsWith("es")
    ? "es"
    : "en";
}

function validImage(file: File): boolean {
  return (
    ["image/jpeg", "image/png", "image/webp"].includes(file.type) &&
    file.size > 0 &&
    file.size <= 4 * 1024 * 1024
  );
}

export function ProfessionalProfileEditor({
  onFeedback,
  onCatalogRefresh,
}: {
  onFeedback: (feedback: Feedback) => void;
  onCatalogRefresh: () => Promise<void>;
}) {
  const language = locale();
  const labels = copy[language];
  const [profile, setProfile] = useState<ProfessionalProfileData | null>(null);
  const [spaceOptions, setSpaceOptions] = useState<SpaceOption[]>([]);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [mediaKind, setMediaKind] = useState<"avatar" | "gallery">("avatar");
  const [saving, setSaving] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [spacesBusy, setSpacesBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const selectedSpaceIds = useMemo(
    () =>
      new Set(
        spaceOptions.filter((space) => space.linked).map((space) => space.id),
      ),
    [spaceOptions],
  );

  async function loadProfile(): Promise<void> {
    const [profileData, spaces] = await Promise.all([
      buqfitApi.get<ProfessionalProfileData>("/professional/profile"),
      buqfitApi.get<SpaceOption[]>("/professional/spaces"),
    ]);
    setProfile(profileData);
    setSpaceOptions(spaces);
  }

  useEffect(() => {
    let active = true;
    void Promise.all([
      buqfitApi.get<ProfessionalProfileData>("/professional/profile"),
      buqfitApi.get<SpaceOption[]>("/professional/spaces"),
    ])
      .then(([profileData, spaces]) => {
        if (!active) return;
        setProfile(profileData);
        setSpaceOptions(spaces);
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

  function patch(values: Partial<ProfessionalProfileData>): void {
    setProfile((current) => (current ? { ...current, ...values } : current));
  }

  function toggleList(
    field: "specialties" | "clientGroups",
    value: string,
  ): void {
    if (!profile) return;
    const current = profile[field];
    patch({
      [field]: current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    });
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const saved = await buqfitApi.patch<ProfessionalProfileData>(
        "/professional/profile",
        {
          headline: profile.headline,
          bio: profile.bio,
          publicZone: profile.publicZone,
          specialties: profile.specialties,
          clientGroups: profile.clientGroups,
          introVideoUrl: profile.introVideoUrl,
        },
      );
      setProfile(saved);
      await onCatalogRefresh();
      onFeedback({ kind: "success", message: labels.saved });
    } catch {
      onFeedback({ kind: "error", message: labels.saveError });
    } finally {
      setSaving(false);
    }
  }

  async function saveSpaces(): Promise<void> {
    setSpacesBusy(true);
    try {
      const saved = await buqfitApi.put<SpaceOption[]>("/professional/spaces", {
        spaceIds: [...selectedSpaceIds],
      });
      setSpaceOptions(saved);
      await onCatalogRefresh();
      onFeedback({ kind: "success", message: labels.gymsSaved });
    } catch {
      onFeedback({ kind: "error", message: labels.saveError });
    } finally {
      setSpacesBusy(false);
    }
  }

  async function uploadMedia(): Promise<void> {
    if (!selectedImage || !validImage(selectedImage)) {
      onFeedback({ kind: "error", message: labels.imageValidation });
      return;
    }
    setMediaBusy(true);
    try {
      await buqfitApi.uploadImage<MediaItem>(
        `/professional/media/${mediaKind}`,
        selectedImage,
      );
      setSelectedImage(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
      await loadProfile();
      await onCatalogRefresh();
      onFeedback({ kind: "success", message: labels.uploaded });
    } catch {
      onFeedback({ kind: "error", message: labels.imageError });
    } finally {
      setMediaBusy(false);
    }
  }

  async function removeMedia(mediaId: string): Promise<void> {
    setMediaBusy(true);
    try {
      await buqfitApi.delete(`/professional/media/${mediaId}`);
      await loadProfile();
      await onCatalogRefresh();
      onFeedback({ kind: "success", message: labels.removed });
    } catch {
      onFeedback({ kind: "error", message: labels.imageError });
    } finally {
      setMediaBusy(false);
    }
  }

  if (loading)
    return (
      <section className="bf-panel bf-profile-editor" aria-busy="true">
        <p role="status">{labels.loading}</p>
      </section>
    );
  if (!profile) return null;

  const avatar = profile.media.find((item) => item.kind === "avatar") ?? null;
  const gallery = profile.media.filter((item) => item.kind === "gallery");

  return (
    <section
      className="bf-panel bf-profile-editor"
      aria-labelledby="bf-profile-editor-title"
    >
      <header className="bf-panel-heading">
        <div>
          <h2 id="bf-profile-editor-title">{labels.heading}</h2>
          <p>{labels.intro}</p>
        </div>
      </header>

      <form
        className="bf-profile-editor-form"
        onSubmit={(event) => void saveProfile(event)}
      >
        <section className="bf-profile-editor-section">
          <h3>{labels.identity}</h3>
          <div className="bf-field">
            <label htmlFor="bf-profile-headline">{labels.headline}</label>
            <input
              id="bf-profile-headline"
              maxLength={120}
              minLength={2}
              onChange={(event) =>
                patch({ headline: event.currentTarget.value })
              }
              required
              value={profile.headline}
            />
          </div>
          <div className="bf-field">
            <label htmlFor="bf-profile-bio">{labels.bio}</label>
            <textarea
              id="bf-profile-bio"
              maxLength={1200}
              minLength={10}
              onChange={(event) => patch({ bio: event.currentTarget.value })}
              required
              rows={4}
              value={profile.bio}
            />
          </div>
          <div className="bf-field">
            <label htmlFor="bf-profile-zone">{labels.publicZone}</label>
            <input
              id="bf-profile-zone"
              maxLength={120}
              minLength={2}
              onChange={(event) =>
                patch({ publicZone: event.currentTarget.value })
              }
              required
              value={profile.publicZone}
            />
            <small>{labels.publicZoneHint}</small>
          </div>
          <div className="bf-form-row">
            <fieldset className="bf-chip-fieldset">
              <legend>{labels.specialties}</legend>
              <div className="bf-chip-grid">
                {specialtyChoices.map(([value, spanish, english]) => (
                  <label className="bf-chip-option" key={value}>
                    <input
                      checked={profile.specialties.includes(value)}
                      onChange={() => toggleList("specialties", value)}
                      type="checkbox"
                    />
                    <span>{language === "es" ? spanish : english}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="bf-chip-fieldset">
              <legend>{labels.clients}</legend>
              <div className="bf-chip-grid">
                {clientChoices.map(([value, spanish, english]) => (
                  <label className="bf-chip-option" key={value}>
                    <input
                      checked={profile.clientGroups.includes(value)}
                      onChange={() => toggleList("clientGroups", value)}
                      type="checkbox"
                    />
                    <span>{language === "es" ? spanish : english}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="bf-field">
            <label htmlFor="bf-profile-video">{labels.video}</label>
            <input
              id="bf-profile-video"
              maxLength={500}
              onChange={(event) =>
                patch({ introVideoUrl: event.currentTarget.value || null })
              }
              placeholder="https://youtu.be/…"
              type="url"
              value={profile.introVideoUrl ?? ""}
            />
            <small>{labels.videoHint}</small>
          </div>
        </section>

        <section className="bf-profile-editor-section">
          <h3>{labels.media}</h3>
          <div className="bf-media-editor-grid">
            <article className="bf-media-slot bf-avatar-slot">
              <div className="bf-media-preview bf-media-avatar-preview">
                {avatar ? (
                  <img src={avatar.url} alt={labels.imageAlt} />
                ) : (
                  <span aria-hidden="true">BF</span>
                )}
              </div>
              <div className="bf-media-copy">
                <strong>{labels.avatar}</strong>
                <small>{labels.fileHint}</small>
                {avatar && (
                  <button
                    className="bf-link-button"
                    disabled={mediaBusy}
                    onClick={() => void removeMedia(avatar.id)}
                    type="button"
                  >
                    {labels.remove}
                  </button>
                )}
              </div>
            </article>
            <article className="bf-media-slot bf-gallery-slot">
              <div className="bf-media-copy">
                <strong>{labels.gallery}</strong>
                {gallery.length === 0 && <small>{labels.noImages}</small>}
              </div>
              <div className="bf-media-gallery-grid">
                {gallery.map((item) => (
                  <figure className="bf-gallery-image" key={item.id}>
                    <img src={item.url} alt={item.fileName} />
                    <button
                      aria-label={`${labels.remove}: ${item.fileName}`}
                      className="bf-gallery-remove"
                      disabled={mediaBusy}
                      onClick={() => void removeMedia(item.id)}
                      type="button"
                    >
                      {labels.remove}
                    </button>
                  </figure>
                ))}
              </div>
            </article>
          </div>
          <div className="bf-media-upload-row">
            <div className="bf-field">
              <label htmlFor="bf-profile-media-kind">{labels.media}</label>
              <select
                id="bf-profile-media-kind"
                onChange={(event) =>
                  setMediaKind(
                    event.currentTarget.value as "avatar" | "gallery",
                  )
                }
                value={mediaKind}
              >
                <option value="avatar">{labels.avatar}</option>
                <option value="gallery">{labels.gallery}</option>
              </select>
            </div>
            <label className="bf-image-picker">
              <span className="bf-image-picker-label">{labels.imageFile}</span>
              <input
                ref={imageInputRef}
                accept="image/jpeg,image/png,image/webp"
                aria-label={labels.choose}
                onChange={(event) =>
                  setSelectedImage(event.currentTarget.files?.[0] ?? null)
                }
                type="file"
              />
              <span className="bf-image-picker-button">{labels.choose}</span>
              <small>{selectedImage?.name ?? labels.fileHint}</small>
            </label>
            <button
              className="bf-button bf-button-outline"
              disabled={mediaBusy || !selectedImage}
              onClick={() => void uploadMedia()}
              type="button"
            >
              {mediaBusy ? labels.saving : labels.upload}
            </button>
          </div>
        </section>

        <button
          className="bf-button bf-button-primary"
          disabled={saving}
          type="submit"
        >
          {saving ? labels.saving : labels.saveProfile}
        </button>
      </form>

      <section
        className="bf-profile-editor-section bf-profile-spaces"
        aria-labelledby="bf-profile-spaces-title"
      >
        <div className="bf-profile-section-heading">
          <div>
            <h3 id="bf-profile-spaces-title">{labels.gyms}</h3>
            <p>{labels.gymsHint}</p>
          </div>
        </div>
        {spaceOptions.length ? (
          <fieldset className="bf-gym-options">
            <legend className="sr-only">{labels.gyms}</legend>
            {spaceOptions.map((space) => (
              <label className="bf-gym-option" key={space.id}>
                <input
                  checked={selectedSpaceIds.has(space.id)}
                  onChange={() =>
                    setSpaceOptions((current) =>
                      current.map((item) =>
                        item.id === space.id
                          ? { ...item, linked: !item.linked }
                          : item,
                      ),
                    )
                  }
                  type="checkbox"
                />
                <span>
                  <strong>{space.name}</strong>
                  <small>{space.locationName}</small>
                </span>
                <small>
                  {language === "es" ? "Asociación declarada" : "Declared link"}
                </small>
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="bf-empty-note">{labels.noGyms}</p>
        )}
        <button
          className="bf-button bf-button-outline"
          disabled={spacesBusy}
          onClick={() => void saveSpaces()}
          type="button"
        >
          {spacesBusy ? labels.saving : labels.saveGyms}
        </button>
      </section>
    </section>
  );
}

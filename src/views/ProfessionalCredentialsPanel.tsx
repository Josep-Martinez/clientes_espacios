import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  bookfitApi,
  type ProfessionalCompliance,
  type ProfessionalCredential,
  type ProfessionalCredentialDashboard,
} from "../api/bookfit.ts";

type Feedback = { kind: "success" | "error" | "info"; message: string };

const insuranceKinds = [
  { value: "individual", label: "Póliza propia" },
  { value: "employer", label: "Cobertura de la entidad empleadora" },
  {
    value: "professional_association",
    label: "Seguro colectivo del colegio profesional",
  },
  {
    value: "public_administration",
    label: "Cobertura de administración pública",
  },
  { value: "equivalent", label: "Cobertura equivalente" },
] as const;

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    missing: "Pendiente de aportar",
    pending: "Pendiente de revisión",
    verified: "Revisada por BookFit",
    declared: "Declarada por el profesional",
    rejected: "Rechazada",
    expired: "Caducada",
    example: "Revisión de ejemplo",
    not_applicable: "No aplica",
  };
  return labels[status] ?? status;
}

function fileIsValid(file: File): boolean {
  return (
    ["application/pdf", "image/jpeg", "image/png"].includes(file.type) &&
    file.size <= 5 * 1024 * 1024
  );
}

function statusClass(status: string): string {
  return `bf-review-status bf-review-status-${status.replaceAll("_", "-")}`;
}

export function ProfessionalCredentialsPanel({
  onFeedback,
}: {
  onFeedback: (feedback: Feedback) => void;
}) {
  const [dashboard, setDashboard] =
    useState<ProfessionalCredentialDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<"enabling" | "complementary">("enabling");
  const [optionIndex, setOptionIndex] = useState(0);
  const [title, setTitle] = useState("");
  const [issuer, setIssuer] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [transitionActivityStartDate, setTransitionActivityStartDate] =
    useState("");
  const [validUntil, setValidUntil] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [file, setFile] = useState<File | null>(null);

  const reload = useCallback(async () => {
    const value = await bookfitApi.get<ProfessionalCredentialDashboard>(
      "/professional/credentials",
    );
    setDashboard(value);
  }, []);

  useEffect(() => {
    let active = true;
    bookfitApi
      .get<ProfessionalCredentialDashboard>("/professional/credentials")
      .then((value) => {
        if (active) setDashboard(value);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message:
            error instanceof Error
              ? error.message
              : "No se pudieron cargar las credenciales.",
        }),
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onFeedback]);

  async function addCredential(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!dashboard) return;
    if (!file || !fileIsValid(file)) {
      onFeedback({
        kind: "error",
        message:
          "Adjunta un PDF, JPG o PNG de hasta 5 MB para revisión interna.",
      });
      return;
    }
    setBusy(true);
    try {
      const selectedOption = dashboard.options[optionIndex];
      const created = await bookfitApi.post<ProfessionalCredential>(
        "/professional/credentials",
        kind === "enabling"
          ? {
              kind,
              territoryCode: selectedOption?.territoryCode,
              scopeCode: selectedOption?.scopeCode,
              qualificationCode: selectedOption?.qualificationCode,
              issuer,
              issuedOn: issuedOn || null,
              transitionActivityStartDate:
                selectedOption?.qualificationCode === "monitor_transition"
                  ? transitionActivityStartDate || null
                  : null,
              validUntil: validUntil || null,
              isPublic: true,
            }
          : {
              kind,
              title,
              issuer,
              issuedOn: issuedOn || null,
              validUntil: validUntil || null,
              isPublic,
            },
      );
      await bookfitApi.uploadFile(
        `/professional/credentials/${created.id}/document`,
        file,
      );
      await reload();
      setTitle("");
      setIssuer("");
      setIssuedOn("");
      setTransitionActivityStartDate("");
      setValidUntil("");
      setFile(null);
      onFeedback({
        kind: "success",
        message: "Credencial enviada. Queda pendiente de revisión interna.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo enviar la credencial.",
      });
      await reload().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function uploadEvidence(
    credential: ProfessionalCredential,
    nextFile: File | null,
  ) {
    if (!nextFile || !fileIsValid(nextFile)) {
      onFeedback({
        kind: "error",
        message: "Adjunta un PDF, JPG o PNG de hasta 5 MB.",
      });
      return;
    }
    setBusy(true);
    try {
      await bookfitApi.uploadFile(
        `/professional/credentials/${credential.id}/document`,
        nextFile,
      );
      await reload();
      onFeedback({
        kind: "success",
        message: "Documento actualizado y enviado a revisión.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo adjuntar el documento.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function updateCompliance(
    current: ProfessionalCompliance,
    values: Omit<
      ProfessionalCompliance,
      | "id"
      | "professionName"
      | "requiresResponsibleDeclaration"
      | "declarationStatus"
      | "declarationReviewNote"
      | "declarationDocumentUploaded"
      | "declarationDocumentId"
      | "requiresProfessionalInsurance"
      | "insuranceStatus"
      | "insuranceReviewNote"
      | "insuranceDocumentUploaded"
      | "insuranceDocumentId"
      | "minorCertificateStatus"
      | "minorReviewNote"
    >,
  ) {
    setBusy(true);
    try {
      await bookfitApi.patch("/professional/compliance", {
        territoryCode: current.territoryCode,
        professionCode: current.professionCode,
        declarationDate: values.declarationDate,
        censusReference: values.censusReference,
        insuranceCoverageKind: values.insuranceCoverageKind,
        insuranceValidUntil: values.insuranceValidUntil,
        worksWithMinors: values.worksWithMinors,
        minorCertificateCheckedAt: values.minorCertificateCheckedAt,
      });
      await reload();
      onFeedback({
        kind: "success",
        message: "Datos guardados y enviados a revisión si han cambiado.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudieron guardar los datos.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function uploadComplianceEvidence(
    compliance: ProfessionalCompliance,
    documentKind: "declaration" | "insurance",
    nextFile: File | null,
  ) {
    if (!compliance.id) {
      onFeedback({
        kind: "info",
        message: "Guarda primero los datos de cumplimiento.",
      });
      return;
    }
    if (!nextFile || !fileIsValid(nextFile)) {
      onFeedback({
        kind: "error",
        message: "Adjunta un PDF, JPG o PNG de hasta 5 MB.",
      });
      return;
    }
    setBusy(true);
    try {
      await bookfitApi.uploadFile(
        `/professional/compliance/${compliance.id}/documents/${documentKind}`,
        nextFile,
      );
      await reload();
      onFeedback({
        kind: "success",
        message: "Documento adjuntado para revisión privada.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo adjuntar el documento.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return <section className="bf-panel">Cargando credenciales…</section>;
  if (!dashboard) return null;
  const selectedOption = dashboard.options[optionIndex];
  const isMonitorTransition =
    kind === "enabling" &&
    selectedOption?.qualificationCode === "monitor_transition";

  return (
    <section className="bf-panel bf-credentials-panel">
      <div className="bf-panel-heading">
        <div>
          <span className="bf-kicker">CUALIFICACIÓN Y CUMPLIMIENTO</span>
          <h2>Títulos y certificados</h2>
        </div>
        <span className="bf-local-tag">Privado salvo resumen público</span>
      </div>
      <p className="bf-privacy-note">
        Separamos las titulaciones que habilitan para tus servicios de los
        cursos complementarios. La titulación habilitante y la fecha de
        declaración aparecen en el perfil público; los documentos solo los
        consulta el equipo revisor. Cada archivo admite hasta 5 MB y el perfil
        hasta 50 MB de documentación privada.
      </p>

      <form
        className="bf-credential-form"
        onSubmit={(event) => void addCredential(event)}
      >
        <div className="bf-form-row">
          <div className="bf-field">
            <label htmlFor="bf-credential-kind">Tipo de credencial</label>
            <select
              id="bf-credential-kind"
              onChange={(event) =>
                setKind(event.currentTarget.value as typeof kind)
              }
              value={kind}
            >
              <option value="enabling">Titulación habilitante</option>
              <option value="complementary">Curso complementario</option>
            </select>
          </div>
          {kind === "enabling" && (
            <div className="bf-field">
              <label htmlFor="bf-qualification-option">
                Titulación y ámbito
              </label>
              <select
                id="bf-qualification-option"
                onChange={(event) =>
                  setOptionIndex(Number(event.currentTarget.value))
                }
                value={optionIndex}
              >
                {dashboard.options.map((option, index) => (
                  <option
                    key={`${option.scopeCode}-${option.qualificationCode}`}
                    value={index}
                  >
                    {option.professionName} · {option.qualificationName}
                    {option.acceptanceDeadline
                      ? ` · hasta ${option.acceptanceDeadline}`
                      : ""}
                  </option>
                ))}
              </select>
              {dashboard.options[optionIndex] && (
                <small>
                  {dashboard.options[optionIndex].legalReference} ·{" "}
                  <a
                    href={dashboard.options[optionIndex].legalSourceUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Ver norma oficial
                  </a>
                </small>
              )}
            </div>
          )}
        </div>
        {isMonitorTransition && (
          <div className="bf-field">
            <label htmlFor="bf-transition-start-date">
              Inicio del ejercicio profesional (máx. 26/01/2023)
            </label>
            <input
              id="bf-transition-start-date"
              max="2023-01-26"
              onChange={(event) =>
                setTransitionActivityStartDate(event.currentTarget.value)
              }
              required
              type="date"
              value={transitionActivityStartDate}
            />
            <small>
              Adjunta evidencia de que ya ejercías en esa fecha. La aprobación
              requiere revisión manual.
            </small>
          </div>
        )}
        {kind === "complementary" && (
          <div className="bf-field">
            <label htmlFor="bf-complementary-title">Nombre del curso</label>
            <input
              id="bf-complementary-title"
              maxLength={220}
              onChange={(event) => setTitle(event.currentTarget.value)}
              required
              value={title}
            />
          </div>
        )}
        <div className="bf-form-row">
          <div className="bf-field">
            <label htmlFor="bf-credential-issuer">
              Centro o entidad que lo expidió
            </label>
            <input
              id="bf-credential-issuer"
              maxLength={180}
              onChange={(event) => setIssuer(event.currentTarget.value)}
              required
              value={issuer}
            />
          </div>
          <div className="bf-field">
            <label htmlFor="bf-credential-issued">Fecha de expedición</label>
            <input
              id="bf-credential-issued"
              onChange={(event) => setIssuedOn(event.currentTarget.value)}
              type="date"
              value={issuedOn}
            />
          </div>
        </div>
        <div className="bf-form-row">
          <div className="bf-field">
            <label htmlFor="bf-credential-valid-until">
              Caduca el (si procede)
            </label>
            <input
              id="bf-credential-valid-until"
              onChange={(event) => setValidUntil(event.currentTarget.value)}
              type="date"
              value={validUntil}
            />
          </div>
          <div className="bf-field">
            <label htmlFor="bf-credential-document">
              Documento acreditativo (PDF, JPG o PNG, máx. 5 MB)
            </label>
            <input
              accept="application/pdf,image/jpeg,image/png"
              id="bf-credential-document"
              onChange={(event) =>
                setFile(event.currentTarget.files?.[0] ?? null)
              }
              required
              type="file"
            />
          </div>
        </div>
        {kind === "complementary" && (
          <label className="bf-check-row">
            <input
              checked={isPublic}
              onChange={(event) => setIsPublic(event.currentTarget.checked)}
              type="checkbox"
            />
            Mostrar el nombre del curso en mi perfil público
          </label>
        )}
        {kind === "enabling" && dashboard.options.length === 0 && (
          <p className="bf-inline-notice">
            Tus servicios aún no tienen una regla de habilitación configurada.
            BookFit no aceptará una titulación genérica para desbloquearlos.
          </p>
        )}
        <button
          className="bf-button bf-button-primary"
          disabled={
            busy || (kind === "enabling" && dashboard.options.length === 0)
          }
          type="submit"
        >
          {busy ? "Enviando…" : "Enviar credencial a revisión"}
        </button>
      </form>

      <div className="bf-credential-list">
        {!dashboard.items.length && <p>Aún no has añadido credenciales.</p>}
        {dashboard.items.map((credential) => (
          <CredentialCard
            busy={busy}
            credential={credential}
            key={credential.id}
            onUpload={uploadEvidence}
          />
        ))}
      </div>

      <div className="bf-compliance-list">
        <div>
          <span className="bf-kicker">
            REQUISITOS POR PROFESIÓN Y TERRITORIO
          </span>
          <h3>Declaración, seguro y trabajo con menores</h3>
        </div>
        {!dashboard.compliance.length && (
          <p>
            No hay requisitos territoriales configurados para los servicios
            actuales.
          </p>
        )}
        {dashboard.compliance.map((item) => (
          <ComplianceCard
            busy={busy}
            compliance={item}
            key={`${item.territoryCode}-${item.professionCode}`}
            onSave={updateCompliance}
            onUpload={uploadComplianceEvidence}
          />
        ))}
      </div>
      <p className="bf-privacy-note">
        Si trabajas habitualmente con menores, BookFit solo registra la fecha y
        el estado de comprobación. No guarda ni solicita una copia del
        certificado de antecedentes.
      </p>
    </section>
  );
}

function CredentialCard({
  credential,
  busy,
  onUpload,
}: {
  credential: ProfessionalCredential;
  busy: boolean;
  onUpload: (
    credential: ProfessionalCredential,
    file: File | null,
  ) => Promise<void>;
}) {
  const displayStatus = credential.isSample ? "example" : credential.status;
  return (
    <article className="bf-credential-item">
      <div>
        <strong>{credential.title}</strong>
        <span>
          {credential.kind === "enabling"
            ? credential.professionName
            : "Formación complementaria"}{" "}
          · {credential.issuer}
        </span>
        {credential.validUntil && (
          <small>Válida hasta {credential.validUntil}</small>
        )}
        {credential.transitionActivityStartDate && (
          <small>
            Inicio de ejercicio declarado:{" "}
            {credential.transitionActivityStartDate}
          </small>
        )}
      </div>
      <span className={statusClass(displayStatus)}>
        {statusLabel(displayStatus)}
      </span>
      {credential.status !== "verified" && credential.status !== "expired" && (
        <label className="bf-file-replace">
          {credential.documentUploaded
            ? "Sustituir documento"
            : "Adjuntar documento"}
          <input
            accept="application/pdf,image/jpeg,image/png"
            disabled={busy}
            onChange={(event) =>
              void onUpload(credential, event.currentTarget.files?.[0] ?? null)
            }
            type="file"
          />
        </label>
      )}
      {credential.status === "expired" && (
        <small>
          Para renovar esta cualificación, añade una nueva credencial con su
          vigencia actual.
        </small>
      )}
      {credential.documentUploaded && (
        <small>Documento privado adjuntado</small>
      )}
      {credential.reviewNote && <small>{credential.reviewNote}</small>}
    </article>
  );
}

function ComplianceCard({
  compliance,
  busy,
  onSave,
  onUpload,
}: {
  compliance: ProfessionalCompliance;
  busy: boolean;
  onSave: (
    compliance: ProfessionalCompliance,
    values: Omit<
      ProfessionalCompliance,
      | "id"
      | "professionName"
      | "requiresResponsibleDeclaration"
      | "declarationStatus"
      | "declarationReviewNote"
      | "declarationDocumentUploaded"
      | "declarationDocumentId"
      | "requiresProfessionalInsurance"
      | "insuranceStatus"
      | "insuranceReviewNote"
      | "insuranceDocumentUploaded"
      | "insuranceDocumentId"
      | "minorCertificateStatus"
      | "minorReviewNote"
    >,
  ) => Promise<void>;
  onUpload: (
    compliance: ProfessionalCompliance,
    kind: "declaration" | "insurance",
    file: File | null,
  ) => Promise<void>;
}) {
  const [declarationDate, setDeclarationDate] = useState(
    compliance.declarationDate ?? "",
  );
  const [censusReference, setCensusReference] = useState(
    compliance.censusReference ?? "",
  );
  const [insuranceCoverageKind, setInsuranceCoverageKind] = useState(
    compliance.insuranceCoverageKind ?? "",
  );
  const [insuranceValidUntil, setInsuranceValidUntil] = useState(
    compliance.insuranceValidUntil ?? "",
  );
  const [worksWithMinors, setWorksWithMinors] = useState(
    compliance.worksWithMinors,
  );
  const [minorCertificateCheckedAt, setMinorCertificateCheckedAt] = useState(
    compliance.minorCertificateCheckedAt ?? "",
  );

  return (
    <form
      className="bf-compliance-item"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(compliance, {
          territoryCode: compliance.territoryCode,
          professionCode: compliance.professionCode,
          declarationDate: declarationDate || null,
          censusReference: censusReference || null,
          insuranceCoverageKind: insuranceCoverageKind || null,
          insuranceValidUntil: insuranceValidUntil || null,
          worksWithMinors,
          minorCertificateCheckedAt: worksWithMinors
            ? minorCertificateCheckedAt || null
            : null,
        });
      }}
    >
      <header>
        <div>
          <strong>{compliance.professionName}</strong>
          <small>{compliance.territoryCode}</small>
        </div>
        {compliance.requiresResponsibleDeclaration && (
          <span className={statusClass(compliance.declarationStatus)}>
            {statusLabel(compliance.declarationStatus)} · declaración
          </span>
        )}
        {compliance.requiresProfessionalInsurance && (
          <span className={statusClass(compliance.insuranceStatus)}>
            {statusLabel(compliance.insuranceStatus)} · seguro
          </span>
        )}
      </header>
      {compliance.requiresResponsibleDeclaration && (
        <>
          <div className="bf-form-row">
            <div className="bf-field">
              <label>
                Fecha de presentación de la declaración responsable
                {compliance.requiresResponsibleDeclaration ? " *" : ""}
              </label>
              <input
                onChange={(event) =>
                  setDeclarationDate(event.currentTarget.value)
                }
                required={compliance.requiresResponsibleDeclaration}
                type="date"
                value={declarationDate}
              />
            </div>
            <div className="bf-field">
              <label>Referencia del Censo *</label>
              <input
                maxLength={120}
                onChange={(event) =>
                  setCensusReference(event.currentTarget.value)
                }
                required
                value={censusReference}
              />
            </div>
          </div>
          <div className="bf-field">
            <label>Justificante de declaración responsable (privado)</label>
            <input
              accept="application/pdf,image/jpeg,image/png"
              disabled={busy}
              onChange={(event) =>
                void onUpload(
                  compliance,
                  "declaration",
                  event.currentTarget.files?.[0] ?? null,
                )
              }
              type="file"
            />
            <small>
              {compliance.declarationDocumentUploaded
                ? "Documento adjuntado"
                : "Aún no has adjuntado justificante"}
            </small>
          </div>
        </>
      )}
      {compliance.requiresProfessionalInsurance && (
        <>
          <div className="bf-form-row">
            <div className="bf-field">
              <label>Tipo de cobertura *</label>
              <select
                onChange={(event) =>
                  setInsuranceCoverageKind(event.currentTarget.value)
                }
                required
                value={insuranceCoverageKind}
              >
                <option value="">Selecciona una cobertura</option>
                {insuranceKinds.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="bf-field">
              <label>Vigencia hasta *</label>
              <input
                onChange={(event) =>
                  setInsuranceValidUntil(event.currentTarget.value)
                }
                required
                type="date"
                value={insuranceValidUntil}
              />
            </div>
          </div>
          <div className="bf-field">
            <label>Justificante de cobertura (privado)</label>
            <input
              accept="application/pdf,image/jpeg,image/png"
              disabled={busy}
              onChange={(event) =>
                void onUpload(
                  compliance,
                  "insurance",
                  event.currentTarget.files?.[0] ?? null,
                )
              }
              type="file"
            />
            <small>
              {compliance.insuranceDocumentUploaded
                ? "Documento adjuntado"
                : "Aún no has adjuntado justificante"}
            </small>
          </div>
        </>
      )}
      <label className="bf-check-row">
        <input
          checked={worksWithMinors}
          onChange={(event) => setWorksWithMinors(event.currentTarget.checked)}
          type="checkbox"
        />
        Trabajo habitualmente con menores
      </label>
      {worksWithMinors && (
        <div className="bf-field">
          <label>Fecha del certificado negativo</label>
          <input
            onChange={(event) =>
              setMinorCertificateCheckedAt(event.currentTarget.value)
            }
            type="date"
            value={minorCertificateCheckedAt}
          />
          <small>
            Debe corresponder al año de la declaración responsable. BookFit no
            guarda la copia.
          </small>
          <span className={statusClass(compliance.minorCertificateStatus)}>
            {statusLabel(compliance.minorCertificateStatus)}
          </span>
        </div>
      )}
      <button
        className="bf-button bf-button-secondary"
        disabled={busy}
        type="submit"
      >
        Guardar datos regulatorios
      </button>
      {compliance.declarationReviewNote && (
        <small>{compliance.declarationReviewNote}</small>
      )}
      {compliance.insuranceReviewNote && (
        <small>{compliance.insuranceReviewNote}</small>
      )}
      {compliance.minorReviewNote && (
        <small>{compliance.minorReviewNote}</small>
      )}
    </form>
  );
}

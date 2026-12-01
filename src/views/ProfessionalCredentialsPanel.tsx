import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  buqfitApi,
  type ProfessionalCompliance,
  type ProfessionalCredential,
  type ProfessionalCredentialDashboard,
} from "../api/buqfit.ts";
import { useI18n, type UiLanguage } from "../i18n/index.tsx";

type Feedback = { kind: "success" | "error" | "info"; message: string };

const insuranceKinds = [
  { value: "individual", labels: ["Póliza propia", "Personal policy"] },
  {
    value: "employer",
    labels: ["Cobertura de la entidad empleadora", "Employer coverage"],
  },
  {
    value: "professional_association",
    labels: [
      "Seguro colectivo del colegio profesional",
      "Professional association group insurance",
    ],
  },
  {
    value: "public_administration",
    labels: [
      "Cobertura de administración pública",
      "Public administration coverage",
    ],
  },
  {
    value: "equivalent",
    labels: ["Cobertura equivalente", "Equivalent coverage"],
  },
] as const;

const documentCopy = {
  es: {
    chooseFile: "Elegir archivo",
    changeFile: "Cambiar archivo",
    noFile: "Ningún archivo seleccionado",
    currentFile: "Documento actual adjuntado",
    fileTypes: "PDF, JPG o PNG · Máximo 5 MB",
    replaceHint:
      "PDF, JPG o PNG · Máximo 5 MB. Selecciona otro archivo para sustituir el actual.",
    credentialLabel: "Documento acreditativo",
    credentialHint: "Se enviará de forma privada para su revisión.",
    declarationLabel: "Justificante de la declaración responsable",
    insuranceLabel: "Justificante de cobertura",
    invalidFile: "Adjunta un PDF, JPG o PNG de hasta 5 MB.",
    credentialSent: "Credencial enviada. Queda pendiente de revisión interna.",
    credentialFailure: "No se pudo enviar la credencial.",
    uploadComplianceSuccess: "Documento adjuntado para revisión privada.",
    uploadSuccess: "Documento actualizado y enviado a revisión.",
    saveComplianceFirst: "Guarda primero los datos de cumplimiento.",
    uploadFailure: "No se pudo adjuntar el documento.",
  },
  en: {
    chooseFile: "Choose file",
    changeFile: "Change file",
    noFile: "No file selected",
    currentFile: "Current document attached",
    fileTypes: "PDF, JPG, or PNG · 5 MB maximum",
    replaceHint:
      "PDF, JPG, or PNG · 5 MB maximum. Choose another file to replace the current one.",
    credentialLabel: "Supporting document",
    credentialHint: "It will be sent privately for review.",
    declarationLabel: "Responsible declaration evidence",
    insuranceLabel: "Insurance coverage evidence",
    invalidFile: "Attach a PDF, JPG, or PNG file up to 5 MB.",
    credentialSent: "Credential submitted. It is now pending internal review.",
    credentialFailure: "The credential could not be submitted.",
    uploadComplianceSuccess: "Document submitted for private review.",
    uploadSuccess: "Document updated and submitted for review.",
    saveComplianceFirst: "Save the compliance details first.",
    uploadFailure: "The document could not be attached.",
  },
} as const;

const panelCopy = {
  es: {
    loading: "Cargando credenciales…",
    kicker: "CUALIFICACIÓN Y CUMPLIMIENTO",
    heading: "Títulos y certificados",
    privateBadge: "Privado salvo resumen público",
    intro:
      "Separamos las titulaciones que habilitan para tus servicios de los cursos complementarios. La titulación habilitante y la fecha de declaración aparecen en el perfil público; los documentos solo los consulta el equipo revisor. Cada archivo admite hasta 5 MB y el perfil hasta 50 MB de documentación privada.",
    kind: "Tipo de credencial",
    enabling: "Titulación habilitante",
    complementary: "Curso complementario",
    qualification: "Titulación y ámbito",
    until: " · hasta {date}",
    officialRule: "Ver norma oficial",
    transitionStart: "Inicio del ejercicio profesional (máx. 26/01/2023)",
    transitionHint:
      "Adjunta evidencia de que ya ejercías en esa fecha. La aprobación requiere revisión manual.",
    courseName: "Nombre del curso",
    issuer: "Centro o entidad que lo expidió",
    issued: "Fecha de expedición",
    expires: "Caduca el (si procede)",
    showCourse: "Mostrar el nombre del curso en mi perfil público",
    noQualificationRule:
      "Tus servicios aún no tienen una regla de habilitación configurada. BuqFit no aceptará una titulación genérica para desbloquearlos.",
    sending: "Enviando…",
    submit: "Enviar credencial a revisión",
    empty: "Aún no has añadido credenciales.",
    requirements: "REQUISITOS POR PROFESIÓN Y TERRITORIO",
    compliance: "Declaración, seguro y trabajo con menores",
    noRequirements:
      "No hay requisitos territoriales configurados para los servicios actuales.",
    minorPrivacy:
      "Si trabajas habitualmente con menores, BuqFit solo registra la fecha y el estado de comprobación. No guarda ni solicita una copia del certificado de antecedentes.",
    validUntil: "Válida hasta {date}",
    declaredStart: "Inicio de ejercicio declarado: {date}",
    renew:
      "Para renovar esta cualificación, añade una nueva credencial con su vigencia actual.",
    declaration: "declaración",
    insurance: "seguro",
    declarationDate: "Fecha de presentación de la declaración responsable",
    census: "Referencia del Censo *",
    coverageKind: "Tipo de cobertura *",
    chooseCoverage: "Selecciona una cobertura",
    insuranceUntil: "Vigencia hasta *",
    worksWithMinors: "Trabajo habitualmente con menores",
    minorDate: "Fecha del certificado negativo",
    minorHint:
      "Debe corresponder al año de la declaración responsable. BuqFit no guarda la copia.",
    saveRegulatory: "Guardar datos regulatorios",
    savedCompliance: "Datos guardados y enviados a revisión si han cambiado.",
    saveComplianceError: "No se pudieron guardar los datos.",
    credentialLoadError: "No se pudieron cargar las credenciales.",
  },
  en: {
    loading: "Loading credentials…",
    kicker: "QUALIFICATIONS AND COMPLIANCE",
    heading: "Qualifications and certificates",
    privateBadge: "Private except for public summary",
    intro:
      "We separate qualifications that enable your services from supplementary courses. Your enabling qualification and declaration date appear on your public profile; only the review team can access the documents. Each file can be up to 5 MB and the profile can store up to 50 MB of private documents.",
    kind: "Credential type",
    enabling: "Enabling qualification",
    complementary: "Supplementary course",
    qualification: "Qualification and scope",
    until: " · until {date}",
    officialRule: "View official rule",
    transitionStart: "Start of professional practice (by 26 Jan 2023)",
    transitionHint:
      "Attach evidence that you were already practising on this date. Approval requires manual review.",
    courseName: "Course name",
    issuer: "Issuing institution or organisation",
    issued: "Issue date",
    expires: "Expires on (if applicable)",
    showCourse: "Show the course name on my public profile",
    noQualificationRule:
      "Your services do not yet have an enabling rule configured. BuqFit will not accept a generic qualification to unlock them.",
    sending: "Submitting…",
    submit: "Submit credential for review",
    empty: "You have not added any credentials yet.",
    requirements: "REQUIREMENTS BY PROFESSION AND TERRITORY",
    compliance: "Declaration, insurance and work with minors",
    noRequirements:
      "No territorial requirements are configured for the current services.",
    minorPrivacy:
      "If you regularly work with minors, BuqFit only records the check date and status. It does not store or request a copy of the background certificate.",
    validUntil: "Valid until {date}",
    declaredStart: "Declared practice start: {date}",
    renew:
      "To renew this qualification, add a new credential with its current validity.",
    declaration: "declaration",
    insurance: "insurance",
    declarationDate: "Responsible declaration submission date",
    census: "Census reference *",
    coverageKind: "Coverage type *",
    chooseCoverage: "Choose coverage",
    insuranceUntil: "Valid until *",
    worksWithMinors: "I regularly work with minors",
    minorDate: "Negative certificate date",
    minorHint:
      "It must be from the year of the responsible declaration. BuqFit does not store a copy.",
    saveRegulatory: "Save regulatory details",
    savedCompliance: "Details saved and sent for review if they changed.",
    saveComplianceError: "Could not save the details.",
    credentialLoadError: "Could not load credentials.",
  },
} as const;

function currentDocumentCopy(language: UiLanguage) {
  return { ...documentCopy[language], ...panelCopy[language] };
}

function statusLabel(status: string, language: UiLanguage): string {
  const labels: Record<string, [string, string]> = {
    missing: ["Pendiente de aportar", "Not submitted"],
    pending: ["Pendiente de revisión", "Pending review"],
    verified: ["Revisada por BuqFit", "Reviewed by BuqFit"],
    declared: ["Declarada por el profesional", "Declared by the professional"],
    rejected: ["Rechazada", "Rejected"],
    expired: ["Caducada", "Expired"],
    example: ["Revisión de ejemplo", "Sample review"],
    not_applicable: ["No aplica", "Not applicable"],
  };
  const pair = labels[status];
  return pair ? pair[language === "es" ? 0 : 1] : status;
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
  const { language, errorMessage } = useI18n();
  const copy = currentDocumentCopy(language);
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
    const value = await buqfitApi.get<ProfessionalCredentialDashboard>(
      "/professional/credentials",
    );
    setDashboard(value);
  }, []);

  useEffect(() => {
    let active = true;
    buqfitApi
      .get<ProfessionalCredentialDashboard>("/professional/credentials")
      .then((value) => {
        if (active) setDashboard(value);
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
  }, [errorMessage, onFeedback]);

  async function addCredential(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!dashboard) return;
    if (!file || !fileIsValid(file)) {
      onFeedback({
        kind: "error",
        message: copy.invalidFile,
      });
      return;
    }
    setBusy(true);
    try {
      const selectedOption = dashboard.options[optionIndex];
      const created = await buqfitApi.post<ProfessionalCredential>(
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
      await buqfitApi.uploadFile(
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
        message: copy.credentialSent,
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message: errorMessage(error),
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
        message: copy.invalidFile,
      });
      return;
    }
    setBusy(true);
    try {
      await buqfitApi.uploadFile(
        `/professional/credentials/${credential.id}/document`,
        nextFile,
      );
      await reload();
      onFeedback({
        kind: "success",
        message: copy.uploadSuccess,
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
      await buqfitApi.patch("/professional/compliance", {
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
        message: copy.savedCompliance,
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

  async function uploadComplianceEvidence(
    compliance: ProfessionalCompliance,
    documentKind: "declaration" | "insurance",
    nextFile: File | null,
  ) {
    if (!compliance.id) {
      onFeedback({
        kind: "info",
        message: copy.saveComplianceFirst,
      });
      return;
    }
    if (!nextFile || !fileIsValid(nextFile)) {
      onFeedback({
        kind: "error",
        message: copy.invalidFile,
      });
      return;
    }
    setBusy(true);
    try {
      await buqfitApi.uploadFile(
        `/professional/compliance/${compliance.id}/documents/${documentKind}`,
        nextFile,
      );
      await reload();
      onFeedback({
        kind: "success",
        message: copy.uploadComplianceSuccess,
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

  if (loading) return <section className="bf-panel">{copy.loading}</section>;
  if (!dashboard) return null;
  const selectedOption = dashboard.options[optionIndex];
  const isMonitorTransition =
    kind === "enabling" &&
    selectedOption?.qualificationCode === "monitor_transition";

  return (
    <section className="bf-panel bf-credentials-panel">
      <div className="bf-panel-heading">
        <div>
          <span className="bf-kicker">{copy.kicker}</span>
          <h2>{copy.heading}</h2>
        </div>
        <span className="bf-local-tag">{copy.privateBadge}</span>
      </div>
      <p className="bf-privacy-note">{copy.intro}</p>

      <form
        className="bf-credential-form"
        onSubmit={(event) => void addCredential(event)}
      >
        <div className="bf-form-row">
          <div className="bf-field">
            <label htmlFor="bf-credential-kind">{copy.kind}</label>
            <select
              id="bf-credential-kind"
              onChange={(event) =>
                setKind(event.currentTarget.value as typeof kind)
              }
              value={kind}
            >
              <option value="enabling">{copy.enabling}</option>
              <option value="complementary">{copy.complementary}</option>
            </select>
          </div>
          {kind === "enabling" && (
            <div className="bf-field">
              <label htmlFor="bf-qualification-option">
                {copy.qualification}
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
                      ? copy.until.replace("{date}", option.acceptanceDeadline)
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
                    {copy.officialRule}
                  </a>
                </small>
              )}
            </div>
          )}
        </div>
        {isMonitorTransition && (
          <div className="bf-field">
            <label htmlFor="bf-transition-start-date">
              {copy.transitionStart}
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
            <small>{copy.transitionHint}</small>
          </div>
        )}
        {kind === "complementary" && (
          <div className="bf-field">
            <label htmlFor="bf-complementary-title">{copy.courseName}</label>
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
            <label htmlFor="bf-credential-issuer">{copy.issuer}</label>
            <input
              id="bf-credential-issuer"
              maxLength={180}
              onChange={(event) => setIssuer(event.currentTarget.value)}
              required
              value={issuer}
            />
          </div>
          <div className="bf-field">
            <label htmlFor="bf-credential-issued">{copy.issued}</label>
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
            <label htmlFor="bf-credential-valid-until">{copy.expires}</label>
            <input
              id="bf-credential-valid-until"
              onChange={(event) => setValidUntil(event.currentTarget.value)}
              type="date"
              value={validUntil}
            />
          </div>
          <FileField
            accept="application/pdf,image/jpeg,image/png"
            file={file}
            hint={`${copy.fileTypes}. ${copy.credentialHint}`}
            id="bf-credential-document"
            label={copy.credentialLabel}
            onChange={setFile}
            required
          />
        </div>
        {kind === "complementary" && (
          <label className="bf-check-row">
            <input
              checked={isPublic}
              onChange={(event) => setIsPublic(event.currentTarget.checked)}
              type="checkbox"
            />
            {copy.showCourse}
          </label>
        )}
        {kind === "enabling" && dashboard.options.length === 0 && (
          <p className="bf-inline-notice">{copy.noQualificationRule}</p>
        )}
        <button
          className="bf-button bf-button-primary"
          disabled={
            busy || (kind === "enabling" && dashboard.options.length === 0)
          }
          type="submit"
        >
          {busy ? copy.sending : copy.submit}
        </button>
      </form>

      <div className="bf-credential-list">
        {!dashboard.items.length && <p>{copy.empty}</p>}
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
          <span className="bf-kicker">{copy.requirements}</span>
          <h3>{copy.compliance}</h3>
        </div>
        {!dashboard.compliance.length && <p>{copy.noRequirements}</p>}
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
      <p className="bf-privacy-note">{copy.minorPrivacy}</p>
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
  const { language, formatDate } = useI18n();
  const copy = currentDocumentCopy(language);
  return (
    <article className="bf-credential-item">
      <div>
        <strong>{credential.title}</strong>
        <span>
          {credential.kind === "enabling"
            ? credential.professionName
            : copy.complementary}{" "}
          · {credential.issuer}
        </span>
        {credential.validUntil && (
          <small>
            {copy.validUntil.replace(
              "{date}",
              formatDate(credential.validUntil, {
                day: "numeric",
                month: "short",
                year: "numeric",
              }),
            )}
          </small>
        )}
        {credential.transitionActivityStartDate && (
          <small>
            {copy.declaredStart.replace(
              "{date}",
              formatDate(credential.transitionActivityStartDate, {
                day: "numeric",
                month: "short",
                year: "numeric",
              }),
            )}
          </small>
        )}
      </div>
      <span className={statusClass(displayStatus)}>
        {statusLabel(displayStatus, language)}
      </span>
      {credential.status !== "verified" && credential.status !== "expired" && (
        <FileField
          accept="application/pdf,image/jpeg,image/png"
          currentFileLabel={
            credential.documentUploaded ? copy.currentFile : undefined
          }
          disabled={busy}
          hint={credential.documentUploaded ? copy.replaceHint : copy.fileTypes}
          id={`bf-credential-replace-${credential.id}`}
          label={copy.credentialLabel}
          onChange={(nextFile) => {
            if (nextFile) void onUpload(credential, nextFile);
          }}
        />
      )}
      {credential.status === "expired" && <small>{copy.renew}</small>}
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
  const { language } = useI18n();
  const copy = currentDocumentCopy(language);
  const fileIdSuffix =
    compliance.id ?? `${compliance.territoryCode}-${compliance.professionCode}`;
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
            {statusLabel(compliance.declarationStatus, language)} ·{" "}
            {copy.declaration}
          </span>
        )}
        {compliance.requiresProfessionalInsurance && (
          <span className={statusClass(compliance.insuranceStatus)}>
            {statusLabel(compliance.insuranceStatus, language)} ·{" "}
            {copy.insurance}
          </span>
        )}
      </header>
      {compliance.requiresResponsibleDeclaration && (
        <>
          <div className="bf-form-row">
            <div className="bf-field">
              <label>
                {copy.declarationDate}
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
              <label>{copy.census}</label>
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
          <FileField
            accept="application/pdf,image/jpeg,image/png"
            currentFileLabel={
              compliance.declarationDocumentUploaded
                ? copy.currentFile
                : undefined
            }
            disabled={busy}
            hint={
              compliance.declarationDocumentUploaded
                ? copy.replaceHint
                : copy.fileTypes
            }
            id={`bf-compliance-declaration-${fileIdSuffix}`}
            label={copy.declarationLabel}
            onChange={(nextFile) => {
              if (nextFile) void onUpload(compliance, "declaration", nextFile);
            }}
          />
        </>
      )}
      {compliance.requiresProfessionalInsurance && (
        <>
          <div className="bf-form-row">
            <div className="bf-field">
              <label>{copy.coverageKind}</label>
              <select
                onChange={(event) =>
                  setInsuranceCoverageKind(event.currentTarget.value)
                }
                required
                value={insuranceCoverageKind}
              >
                <option value="">{copy.chooseCoverage}</option>
                {insuranceKinds.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.labels[language === "es" ? 0 : 1]}
                  </option>
                ))}
              </select>
            </div>
            <div className="bf-field">
              <label>{copy.insuranceUntil}</label>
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
          <FileField
            accept="application/pdf,image/jpeg,image/png"
            currentFileLabel={
              compliance.insuranceDocumentUploaded
                ? copy.currentFile
                : undefined
            }
            disabled={busy}
            hint={
              compliance.insuranceDocumentUploaded
                ? copy.replaceHint
                : copy.fileTypes
            }
            id={`bf-compliance-insurance-${fileIdSuffix}`}
            label={copy.insuranceLabel}
            onChange={(nextFile) => {
              if (nextFile) void onUpload(compliance, "insurance", nextFile);
            }}
          />
        </>
      )}
      <label className="bf-check-row">
        <input
          checked={worksWithMinors}
          onChange={(event) => setWorksWithMinors(event.currentTarget.checked)}
          type="checkbox"
        />
        {copy.worksWithMinors}
      </label>
      {worksWithMinors && (
        <div className="bf-field">
          <label>{copy.minorDate}</label>
          <input
            onChange={(event) =>
              setMinorCertificateCheckedAt(event.currentTarget.value)
            }
            type="date"
            value={minorCertificateCheckedAt}
          />
          <small>{copy.minorHint}</small>
          <span className={statusClass(compliance.minorCertificateStatus)}>
            {statusLabel(compliance.minorCertificateStatus, language)}
          </span>
        </div>
      )}
      <button
        className="bf-button bf-button-secondary"
        disabled={busy}
        type="submit"
      >
        {copy.saveRegulatory}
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

function FileField({
  accept,
  currentFileLabel,
  disabled = false,
  file,
  hint,
  id,
  label,
  onChange,
  required = false,
}: {
  accept: string;
  currentFileLabel?: string;
  disabled?: boolean;
  file?: File | null;
  hint: string;
  id: string;
  label: string;
  onChange: (file: File | null) => void;
  required?: boolean;
}) {
  const [localFile, setLocalFile] = useState<File | null>(null);
  const selectedFile = file === undefined ? localFile : file;
  const { language } = useI18n();
  const copy = currentDocumentCopy(language);
  const labelId = `${id}-label`;
  const actionId = `${id}-action`;
  const filenameId = `${id}-filename`;
  const hintId = `${id}-hint`;

  return (
    <div className="bf-field bf-file-field">
      <span className="bf-field-label" id={labelId}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </span>
      <label
        className={`bf-file-picker${disabled ? " is-disabled" : ""}`}
        htmlFor={id}
      >
        <span className="bf-file-picker-action" id={actionId}>
          <svg
            aria-hidden="true"
            fill="none"
            height="16"
            viewBox="0 0 16 16"
            width="16"
          >
            <path
              d="M8 10.75V2.5m0 0L4.75 5.75M8 2.5l3.25 3.25M2.5 9.5v3a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
          {selectedFile || currentFileLabel ? copy.changeFile : copy.chooseFile}
        </span>
        <span
          aria-atomic="true"
          aria-live="polite"
          className="bf-file-picker-name"
          id={filenameId}
          title={selectedFile?.name ?? currentFileLabel ?? copy.noFile}
        >
          {selectedFile?.name ?? currentFileLabel ?? copy.noFile}
        </span>
        <input
          accept={accept}
          aria-describedby={`${hintId} ${filenameId}`}
          aria-labelledby={`${labelId} ${actionId}`}
          aria-required={required || undefined}
          className="bf-file-picker-input"
          disabled={disabled}
          id={id}
          onChange={(event) => {
            const input = event.currentTarget;
            const nextFile = input.files?.[0] ?? null;
            if (file === undefined) setLocalFile(nextFile);
            onChange(nextFile);
            input.value = "";
          }}
          type="file"
        />
      </label>
      <small className="bf-file-picker-hint" id={hintId}>
        {hint}
      </small>
    </div>
  );
}

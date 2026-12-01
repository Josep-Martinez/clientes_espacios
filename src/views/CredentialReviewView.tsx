import { useCallback, useEffect, useState } from "react";
import {
  buqfitApi,
  type ProfessionalCredential,
  type ReviewDashboard,
} from "../api/buqfit.ts";
import { useI18n } from "../i18n/index.tsx";
import type { MessageKey } from "../i18n/messages.ts";

type Feedback = { kind: "success" | "error" | "info"; message: string };

function label(status: unknown, copy: (key: string) => string): string {
  const values: Record<string, string> = {
    pending: copy("Pendiente"),
    verified: copy("Revisada"),
    rejected: copy("Rechazada"),
    expired: copy("Caducada"),
    example: copy("Revisión de ejemplo"),
    missing: copy("Falta documentación"),
  };
  return values[String(status)] ?? String(status ?? "");
}

export function CredentialReviewView({
  onFeedback,
}: {
  onFeedback: (feedback: Feedback) => void;
}) {
  const { t, formatDate, formatNumber, errorMessage } = useI18n();
  const copy = (key: string) => t(key as MessageKey);
  const [queue, setQueue] = useState<ReviewDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setQueue(await buqfitApi.get<ReviewDashboard>("/admin/reviews"));
  }, []);

  useEffect(() => {
    let active = true;
    buqfitApi
      .get<ReviewDashboard>("/admin/reviews")
      .then((value) => {
        if (active) setQueue(value);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message: errorMessage(
            error,
            "No se pudo cargar la revisión." as MessageKey,
          ),
        }),
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onFeedback]);

  async function reviewCredential(
    credential: ProfessionalCredential & {
      professionalId: string;
      professionalName: string;
    },
    status: "verified" | "rejected",
  ) {
    setBusyId(credential.id);
    try {
      await buqfitApi.patch(`/admin/reviews/credentials/${credential.id}`, {
        status,
        reviewNote: notes[credential.id] || null,
      });
      await reload();
      onFeedback({
        kind: "success",
        message:
          status === "verified"
            ? copy("Credencial revisada.")
            : copy("Credencial rechazada."),
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message: errorMessage(
          error,
          "No se pudo guardar la revisión." as MessageKey,
        ),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function reviewCompliance(
    row: Record<string, unknown>,
    item: "declaration" | "insurance" | "minor_certificate",
    status: "verified" | "rejected",
  ) {
    const id = String(row.id);
    setBusyId(id);
    try {
      await buqfitApi.patch(`/admin/reviews/compliance/${id}`, {
        item,
        status,
        reviewNote: notes[`${id}:${item}`] || null,
      });
      await reload();
      onFeedback({
        kind: "success",
        message: copy("Estado regulatorio actualizado."),
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message: errorMessage(
          error,
          "No se pudo guardar la revisión." as MessageKey,
        ),
      });
    } finally {
      setBusyId(null);
    }
  }

  if (loading)
    return (
      <section className="bf-loading">{copy("Cargando revisiones…")}</section>
    );
  if (!queue) return null;

  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">{t("Revisión interna")}</span>
          <h1>{copy("Credenciales profesionales.")}</h1>
          <p>
            {copy(
              "Los documentos de esta cola son privados. Al aprobar un título habilitante se desbloquean solo los servicios que coinciden con su regla territorial.",
            )}
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>{copy("PENDIENTES")}</span>
          <strong>
            {formatNumber(queue.credentials.length + queue.compliance.length)}
          </strong>
          <small>{copy("expedientes")}</small>
        </div>
      </div>

      <div className="bf-review-list">
        <section className="bf-panel">
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">
                {copy("TITULACIONES Y CERTIFICADOS")}
              </span>
              <h2>{copy("Credenciales")}</h2>
            </div>
          </div>
          {!queue.credentials.length && (
            <p>{copy("No hay credenciales pendientes.")}</p>
          )}
          {queue.credentials.map((credential) => (
            <article className="bf-review-item" key={credential.id}>
              <div className="bf-review-item-head">
                <div>
                  <strong>{credential.title}</strong>
                  <span>
                    {credential.professionalName} ·{" "}
                    {credential.professionName ?? copy("Complementaria")}
                  </span>
                  <small>
                    {credential.issuer}
                    {credential.validUntil
                      ? ` · ${copy("Válida hasta {date}").replace("{date}", formatDate(credential.validUntil))}`
                      : ""}
                  </small>
                  {credential.transitionActivityStartDate && (
                    <small>
                      {copy(
                        "Inicio de ejercicio declarado: {date}. Comprueba que el justificante acredita esta fecha.",
                      ).replace(
                        "{date}",
                        formatDate(credential.transitionActivityStartDate),
                      )}
                    </small>
                  )}
                </div>
                <span className="bf-review-status bf-review-status-pending">
                  {label(credential.status, copy)}
                </span>
              </div>
              {credential.documentId ? (
                <a
                  className="bf-text-action"
                  href={`/api/admin/documents/${credential.documentId}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  {copy("Abrir evidencia privada ↗")}
                </a>
              ) : (
                <p className="bf-inline-notice">
                  {copy("Falta el documento acreditativo.")}
                </p>
              )}
              <label className="bf-field">
                {copy("Nota de revisión")}
                <textarea
                  maxLength={500}
                  onChange={(event) =>
                    setNotes((current) => ({
                      ...current,
                      [credential.id]: event.currentTarget.value,
                    }))
                  }
                  value={notes[credential.id] ?? ""}
                />
              </label>
              <div className="bf-review-actions">
                <button
                  className="bf-button bf-button-primary"
                  disabled={busyId === credential.id || !credential.documentId}
                  onClick={() => void reviewCredential(credential, "verified")}
                  type="button"
                >
                  {copy("Marcar revisada")}
                </button>
                <button
                  className="bf-button bf-button-secondary"
                  disabled={
                    busyId === credential.id ||
                    !(notes[credential.id] ?? "").trim()
                  }
                  onClick={() => void reviewCredential(credential, "rejected")}
                  type="button"
                >
                  {copy("Rechazar")}
                </button>
              </div>
            </article>
          ))}
        </section>

        <section className="bf-panel">
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">
                {copy("DECLARACIONES Y COBERTURAS")}
              </span>
              <h2>{copy("Requisitos regulatorios")}</h2>
            </div>
          </div>
          {!queue.compliance.length && (
            <p>{copy("No hay requisitos pendientes.")}</p>
          )}
          {queue.compliance.map((row) => {
            const id = String(row.id);
            const pendingItems = [
              [
                "declaration",
                copy("Declaración responsable"),
                row.declaration_status,
                Boolean(row.declaration_document_uploaded),
              ],
              [
                "insurance",
                copy("Seguro o cobertura equivalente"),
                row.insurance_status,
                Boolean(row.insurance_document_uploaded),
              ],
              [
                "minor_certificate",
                copy(
                  "Comprobación de certificado para trabajo habitual con menores",
                ),
                row.minor_certificate_status,
                false,
              ],
            ] as const;
            const active = pendingItems.filter(
              ([, , status]) => status === "pending",
            );
            return (
              <article className="bf-review-item" key={id}>
                <div className="bf-review-item-head">
                  <div>
                    <strong>
                      {String(row.profession_name ?? row.profession_code)}
                    </strong>
                    <span>
                      {String(row.professional_name)} ·{" "}
                      {String(row.territory_code)}
                    </span>
                  </div>
                </div>
                {active.map(([item, itemName, status, hasDocument]) => (
                  <div className="bf-compliance-review" key={item}>
                    <div>
                      <strong>{itemName}</strong>
                      <span className="bf-review-status bf-review-status-pending">
                        {label(status, copy)}
                      </span>
                      {item === "declaration" && (
                        <small>
                          {copy("Presentada:")}{" "}
                          {row.declaration_date
                            ? formatDate(String(row.declaration_date))
                            : copy("sin fecha")}{" "}
                          ·{" "}
                          {copy("Censo: {reference}").replace(
                            "{reference}",
                            String(
                              row.census_reference ?? copy("sin referencia"),
                            ),
                          )}
                        </small>
                      )}
                      {item === "insurance" && (
                        <small>
                          {copy("Cobertura:")}{" "}
                          {String(
                            row.insurance_coverage_kind ??
                              copy("sin especificar"),
                          )}{" "}
                          · {copy("Vigencia:")}{" "}
                          {row.insurance_valid_until
                            ? formatDate(String(row.insurance_valid_until))
                            : copy("sin fecha")}
                        </small>
                      )}
                      {item === "minor_certificate" && (
                        <small>
                          {copy("Comprobado:")}{" "}
                          {row.minor_certificate_checked_at
                            ? formatDate(
                                String(row.minor_certificate_checked_at),
                              )
                            : copy("sin fecha")}{" "}
                          · {copy("No se conserva copia del certificado.")}
                        </small>
                      )}
                    </div>
                    {item !== "minor_certificate" && hasDocument && (
                      <a
                        className="bf-text-action"
                        href={`/api/admin/documents/${String(row[`${item}_document_id`] ?? "")}`}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {copy("Abrir justificante privado ↗")}
                      </a>
                    )}
                    {item !== "minor_certificate" && !hasDocument && (
                      <p className="bf-inline-notice">
                        {copy("Falta el justificante.")}
                      </p>
                    )}
                    <label className="bf-field">
                      {copy("Nota de revisión")}
                      <textarea
                        maxLength={500}
                        onChange={(event) =>
                          setNotes((current) => ({
                            ...current,
                            [`${id}:${item}`]: event.currentTarget.value,
                          }))
                        }
                        value={notes[`${id}:${item}`] ?? ""}
                      />
                    </label>
                    <div className="bf-review-actions">
                      <button
                        className="bf-button bf-button-primary"
                        disabled={
                          busyId === id ||
                          (item !== "minor_certificate" && !hasDocument)
                        }
                        onClick={() =>
                          void reviewCompliance(row, item, "verified")
                        }
                        type="button"
                      >
                        {copy("Marcar revisado")}
                      </button>
                      <button
                        className="bf-button bf-button-secondary"
                        disabled={
                          busyId === id ||
                          !(notes[`${id}:${item}`] ?? "").trim()
                        }
                        onClick={() =>
                          void reviewCompliance(row, item, "rejected")
                        }
                        type="button"
                      >
                        {copy("Rechazar")}
                      </button>
                    </div>
                  </div>
                ))}
              </article>
            );
          })}
        </section>
      </div>
    </section>
  );
}

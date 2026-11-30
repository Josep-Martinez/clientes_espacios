import { useCallback, useEffect, useState } from "react";
import {
  bookfitApi,
  type ProfessionalCredential,
  type ReviewDashboard,
} from "../api/bookfit.ts";

type Feedback = { kind: "success" | "error" | "info"; message: string };

function label(status: unknown): string {
  const values: Record<string, string> = {
    pending: "Pendiente",
    verified: "Revisada",
    rejected: "Rechazada",
    expired: "Caducada",
    example: "Revisión de ejemplo",
    missing: "Falta documentación",
  };
  return values[String(status)] ?? String(status ?? "");
}

export function CredentialReviewView({
  onFeedback,
}: {
  onFeedback: (feedback: Feedback) => void;
}) {
  const [queue, setQueue] = useState<ReviewDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    setQueue(await bookfitApi.get<ReviewDashboard>("/admin/reviews"));
  }, []);

  useEffect(() => {
    let active = true;
    bookfitApi
      .get<ReviewDashboard>("/admin/reviews")
      .then((value) => {
        if (active) setQueue(value);
      })
      .catch((error: unknown) =>
        onFeedback({
          kind: "error",
          message:
            error instanceof Error
              ? error.message
              : "No se pudo cargar la revisión.",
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
      await bookfitApi.patch(`/admin/reviews/credentials/${credential.id}`, {
        status,
        reviewNote: notes[credential.id] || null,
      });
      await reload();
      onFeedback({
        kind: "success",
        message:
          status === "verified"
            ? "Credencial revisada."
            : "Credencial rechazada.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo guardar la revisión.",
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
      await bookfitApi.patch(`/admin/reviews/compliance/${id}`, {
        item,
        status,
        reviewNote: notes[`${id}:${item}`] || null,
      });
      await reload();
      onFeedback({
        kind: "success",
        message: "Estado regulatorio actualizado.",
      });
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo guardar la revisión.",
      });
    } finally {
      setBusyId(null);
    }
  }

  if (loading)
    return <section className="bf-loading">Cargando revisiones…</section>;
  if (!queue) return null;

  return (
    <section className="bf-page">
      <div className="bf-page-hero">
        <div>
          <span className="bf-kicker">REVISIÓN INTERNA</span>
          <h1>Credenciales profesionales.</h1>
          <p>
            Los documentos de esta cola son privados. Al aprobar un título
            habilitante se desbloquean solo los servicios que coinciden con su
            regla territorial.
          </p>
        </div>
        <div className="bf-preference-stat">
          <span>PENDIENTES</span>
          <strong>{queue.credentials.length + queue.compliance.length}</strong>
          <small>expedientes</small>
        </div>
      </div>

      <div className="bf-review-list">
        <section className="bf-panel">
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">TITULACIONES Y CERTIFICADOS</span>
              <h2>Credenciales</h2>
            </div>
          </div>
          {!queue.credentials.length && <p>No hay credenciales pendientes.</p>}
          {queue.credentials.map((credential) => (
            <article className="bf-review-item" key={credential.id}>
              <div className="bf-review-item-head">
                <div>
                  <strong>{credential.title}</strong>
                  <span>
                    {credential.professionalName} ·{" "}
                    {credential.professionName ?? "Complementaria"}
                  </span>
                  <small>
                    {credential.issuer}
                    {credential.validUntil
                      ? ` · Válida hasta ${credential.validUntil}`
                      : ""}
                  </small>
                  {credential.transitionActivityStartDate && (
                    <small>
                      Inicio de ejercicio declarado:{" "}
                      {credential.transitionActivityStartDate}. Comprueba que el
                      justificante acredita esta fecha.
                    </small>
                  )}
                </div>
                <span className="bf-review-status bf-review-status-pending">
                  {label(credential.status)}
                </span>
              </div>
              {credential.documentId ? (
                <a
                  className="bf-text-action"
                  href={`/api/admin/documents/${credential.documentId}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  Abrir evidencia privada ↗
                </a>
              ) : (
                <p className="bf-inline-notice">
                  Falta el documento acreditativo.
                </p>
              )}
              <label className="bf-field">
                Nota de revisión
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
                  Marcar revisada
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
                  Rechazar
                </button>
              </div>
            </article>
          ))}
        </section>

        <section className="bf-panel">
          <div className="bf-panel-heading">
            <div>
              <span className="bf-kicker">DECLARACIONES Y COBERTURAS</span>
              <h2>Requisitos regulatorios</h2>
            </div>
          </div>
          {!queue.compliance.length && <p>No hay requisitos pendientes.</p>}
          {queue.compliance.map((row) => {
            const id = String(row.id);
            const pendingItems = [
              [
                "declaration",
                "Declaración responsable",
                row.declaration_status,
                Boolean(row.declaration_document_uploaded),
              ],
              [
                "insurance",
                "Seguro o cobertura equivalente",
                row.insurance_status,
                Boolean(row.insurance_document_uploaded),
              ],
              [
                "minor_certificate",
                "Comprobación de certificado para trabajo habitual con menores",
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
                        {label(status)}
                      </span>
                      {item === "declaration" && (
                        <small>
                          Presentada:{" "}
                          {String(row.declaration_date ?? "sin fecha")} · Censo:{" "}
                          {String(row.census_reference ?? "sin referencia")}
                        </small>
                      )}
                      {item === "insurance" && (
                        <small>
                          Cobertura:{" "}
                          {String(
                            row.insurance_coverage_kind ?? "sin especificar",
                          )}{" "}
                          · Vigencia:{" "}
                          {String(row.insurance_valid_until ?? "sin fecha")}
                        </small>
                      )}
                      {item === "minor_certificate" && (
                        <small>
                          Comprobado:{" "}
                          {String(
                            row.minor_certificate_checked_at ?? "sin fecha",
                          )}{" "}
                          · No se conserva copia del certificado.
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
                        Abrir justificante privado ↗
                      </a>
                    )}
                    {item !== "minor_certificate" && !hasDocument && (
                      <p className="bf-inline-notice">Falta el justificante.</p>
                    )}
                    <label className="bf-field">
                      Nota de revisión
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
                        Marcar revisado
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
                        Rechazar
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

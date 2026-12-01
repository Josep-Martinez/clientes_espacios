import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  buqfitApi,
  type AgendaEvent,
  type BuqFitActor,
} from "../api/buqfit.ts";
import {
  getCalendarMonthGrid,
  getCalendarPeriodRange,
  getCalendarWeekDays,
  shiftCalendarDate,
  toLocalDateKey,
  type CalendarDateRange,
  type CalendarViewMode,
} from "../domain/calendar.ts";
import { AgendaTimeGrid } from "./AgendaTimeGrid.tsx";

type AgendaFeedback = {
  kind: "success" | "error" | "info";
  message: string;
} | null;

type AgendaViewProps = {
  actor: BuqFitActor;
  agenda: AgendaEvent[];
  onLoadRange: (from: string, to: string) => Promise<void>;
  onRefresh: (range?: CalendarDateRange) => Promise<void>;
  onFeedback: (feedback: AgendaFeedback) => void;
};

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

function localDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function formatCalendarDate(
  value: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("es-ES", options).format(localDate(value));
}

function statusLabel(status: AgendaEvent["status"]): string {
  return status === "confirmed"
    ? "Confirmada"
    : status === "cancelled"
      ? "Cancelada"
      : "Pendiente";
}

function eventKey(event: AgendaEvent): string {
  return event.occurrenceId;
}

export function AgendaView({
  actor,
  agenda,
  onLoadRange,
  onRefresh,
  onFeedback,
}: AgendaViewProps) {
  const english =
    typeof document !== "undefined" &&
    document.documentElement.lang.toLowerCase().startsWith("en");
  const today = toLocalDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [selectedEventKey, setSelectedEventKey] = useState<string | null>(null);
  const [sendingFor, setSendingFor] = useState<{
    occurrenceId: string;
    kind: "client" | "space_manager";
  } | null>(null);
  const [body, setBody] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewingOccurrenceId, setReviewingOccurrenceId] = useState<
    string | null
  >(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);

  const calendarRange = useMemo(
    () =>
      getCalendarPeriodRange(
        viewMode === "day" ? "week" : viewMode,
        selectedDate,
      ),
    [selectedDate, viewMode],
  );
  const sortedEvents = useMemo(
    () =>
      [...agenda].sort(
        (first, second) =>
          first.date.localeCompare(second.date) ||
          first.start.localeCompare(second.start),
      ),
    [agenda],
  );
  const eventsByDate = useMemo(() => {
    const groups = new Map<string, AgendaEvent[]>();
    for (const event of sortedEvents) {
      const dayEvents = groups.get(event.date) ?? [];
      groups.set(event.date, [...dayEvents, event]);
    }
    return groups;
  }, [sortedEvents]);
  const monthDate = localDate(selectedDate);
  const monthDays = getCalendarMonthGrid(
    monthDate.getFullYear(),
    monthDate.getMonth(),
    today,
  );
  const weekDays = getCalendarWeekDays(selectedDate, today);
  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];
  const selectedEvent =
    selectedDayEvents.find((event) => eventKey(event) === selectedEventKey) ??
    selectedDayEvents[0] ??
    null;
  const confirmedCount = sortedEvents.filter(
    (event) => event.status === "confirmed",
  ).length;
  const periodTitle =
    viewMode === "month"
      ? formatCalendarDate(selectedDate, { month: "long", year: "numeric" })
      : viewMode === "day"
        ? formatCalendarDate(selectedDate, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : `${formatCalendarDate(weekDays[0].date, { day: "numeric", month: "short" })} – ${formatCalendarDate(weekDays[6].date, { day: "numeric", month: "short", year: "numeric" })}`;
  const periodName =
    viewMode === "month" ? "Mes" : viewMode === "week" ? "Semana" : "Día";
  const calendarLabel =
    viewMode === "month"
      ? "Calendario mensual"
      : viewMode === "week"
        ? "Calendario semanal"
        : "Calendario del día";
  const canSendRequest = actor.roles.includes("professional");

  useEffect(() => {
    let active = true;
    setRangeLoading(true);
    void onLoadRange(calendarRange.from, calendarRange.to)
      .catch((error: unknown) => {
        if (active) {
          onFeedback({
            kind: "error",
            message:
              error instanceof Error
                ? error.message
                : "No se pudo cargar esta parte de la agenda.",
          });
        }
      })
      .finally(() => {
        if (active) setRangeLoading(false);
      });
    return () => {
      active = false;
    };
  }, [calendarRange.from, calendarRange.to, onFeedback, onLoadRange]);

  function selectDate(date: string): void {
    setSelectedDate(date);
    setSelectedEventKey(null);
    setSendingFor(null);
    setViewMode("day");
  }

  function movePeriod(amount: number): void {
    setSelectedDate((current) => shiftCalendarDate(current, viewMode, amount));
    setSelectedEventKey(null);
    setSendingFor(null);
  }

  function goToToday(): void {
    setSelectedDate(today);
    setSelectedEventKey(null);
    setSendingFor(null);
  }

  function selectEvent(event: AgendaEvent): void {
    setSelectedDate(event.date);
    setSelectedEventKey(eventKey(event));
    setSendingFor(null);
    setViewMode("day");
  }

  async function cancel(event: AgendaEvent): Promise<void> {
    if (
      !window.confirm(
        `¿Cancelar solo la sesión del ${formatCalendarDate(event.date, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}?`,
      )
    ) {
      return;
    }

    setBusyId(event.occurrenceId);
    try {
      await buqfitApi.post(`/occurrences/${event.occurrenceId}/cancel`, {});
      onFeedback({
        kind: "success",
        message:
          "Se canceló esa fecha. Las demás sesiones de la serie permanecen.",
      });
      await onRefresh(calendarRange);
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error ? error.message : "No se pudo cancelar.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function sendRequest(event: AgendaEvent): Promise<void> {
    if (!sendingFor) return;
    setBusyId(event.occurrenceId);
    try {
      await buqfitApi.post("/information-requests", {
        bookingOccurrenceId: sendingFor.occurrenceId,
        recipientKind: sendingFor.kind,
        body: body.trim(),
      });
      onFeedback({
        kind: "success",
        message:
          "Solicitud enviada. El destinatario podrá leerla desde Solicitudes.",
      });
      setSendingFor(null);
      setBody("");
      await onRefresh(calendarRange);
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo enviar la solicitud.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function sendReview(event: AgendaEvent): Promise<void> {
    setBusyId(event.occurrenceId);
    try {
      await buqfitApi.post("/reviews", {
        bookingOccurrenceId: event.occurrenceId,
        rating: reviewRating,
        body: reviewBody.trim(),
      });
      onFeedback({
        kind: "success",
        message: english
          ? "Thanks. Your review was published for the verified booking."
          : "Gracias. Tu reseña se ha publicado con la reserva verificada.",
      });
      setReviewingOccurrenceId(null);
      setReviewBody("");
      await onRefresh(calendarRange);
    } catch (error) {
      onFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : english
              ? "Could not publish the review."
              : "No se pudo publicar la reseña.",
      });
    } finally {
      setBusyId(null);
    }
  }

  function renderEventButton(event: AgendaEvent) {
    const counterpart =
      event.clientActorId === actor.actorId
        ? event.professionalName
        : event.clientName;
    const selectedClass =
      eventKey(event) === selectedEventKey ? " is-event-selected" : "";
    const label = `${formatTime(event.start)}, ${counterpart}, ${event.serviceName}, ${statusLabel(event.status)}`;

    return (
      <button
        aria-label={label}
        className={`agenda-calendar-event is-${event.status}${selectedClass}`}
        key={eventKey(event)}
        onClick={() => selectEvent(event)}
        title={`${formatTime(event.start)} · ${counterpart}`}
        type="button"
      >
        <span>{formatTime(event.start)}</span>
        <span>{counterpart}</span>
      </button>
    );
  }

  function selectWeekDate(date: string): void {
    setSelectedDate(date);
    setSelectedEventKey(null);
    setSendingFor(null);
  }

  function renderMobileWeekStrip() {
    const locale = english ? "en-GB" : "es-ES";

    return (
      <nav
        aria-label={english ? "Days of the week" : "Días de la semana"}
        className="agenda-mobile-week-strip"
      >
        {weekDays.map((day) => {
          const eventCount = eventsByDate.get(day.date)?.length ?? 0;
          const selected = day.date === selectedDate;
          const date = localDate(day.date);
          const weekdayLabel = new Intl.DateTimeFormat(locale, {
            weekday: "short",
          }).format(date);
          const dateLabel = new Intl.DateTimeFormat(locale, {
            weekday: "long",
            day: "numeric",
            month: "long",
          }).format(date);
          const reservationLabel =
            eventCount === 0
              ? english
                ? ", no bookings"
                : ", sin reservas"
              : eventCount === 1
                ? english
                  ? ", 1 booking"
                  : ", 1 reserva"
                : english
                  ? `, ${eventCount} bookings`
                  : `, ${eventCount} reservas`;
          const classes = [
            "agenda-mobile-week-day",
            day.isToday ? "is-today" : "",
            selected ? "is-selected" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <button
              aria-label={`${dateLabel}${reservationLabel}`}
              aria-pressed={selected}
              className={classes}
              key={day.date}
              onClick={() => selectWeekDate(day.date)}
              type="button"
            >
              <span>{weekdayLabel}</span>
              <strong>{day.day}</strong>
              {eventCount > 0 && (
                <small aria-hidden="true">
                  {eventCount > 9 ? "9+" : eventCount}
                </small>
              )}
            </button>
          );
        })}
      </nav>
    );
  }

  const isClientOwner =
    selectedEvent?.clientActorId === actor.actorId &&
    actor.roles.includes("client");
  const isAssignedProfessional =
    selectedEvent?.professionalId === actor.professionalId &&
    actor.roles.includes("professional");

  return (
    <section className="bf-page bf-agenda-page">
      <div className="bf-page-hero agenda-hero">
        <div>
          <h1>Mi agenda</h1>
          <p>
            Consulta tus reservas en las vistas de mes, semana y día. Selecciona
            una sesión para ver sus detalles.
          </p>
        </div>
        <div className="agenda-summary-chip">
          <strong>{confirmedCount}</strong>
          <span>reservas confirmadas</span>
        </div>
      </div>

      <div className="agenda-layout">
        <section className="agenda-calendar-card" aria-label={calendarLabel}>
          <div className="agenda-calendar-toolbar">
            <div>
              <h2>{periodTitle}</h2>
            </div>
            <div className="agenda-calendar-controls">
              <div
                className="agenda-view-switch"
                role="group"
                aria-label="Vista del calendario"
              >
                {(
                  [
                    ["month", "Mes"],
                    ["week", "Semana"],
                    ["day", "Día"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    aria-pressed={viewMode === mode}
                    className={`agenda-view-option${viewMode === mode ? " is-active" : ""}`}
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                aria-label={`${periodName} anterior`}
                className="calendar-arrow-button is-previous"
                onClick={() => movePeriod(-1)}
                type="button"
              >
                <span
                  className="calendar-chevron is-previous"
                  aria-hidden="true"
                />
              </button>
              <button
                className="agenda-today-button"
                onClick={goToToday}
                type="button"
              >
                Hoy
              </button>
              <button
                aria-label={`${periodName} siguiente`}
                className="calendar-arrow-button"
                onClick={() => movePeriod(1)}
                type="button"
              >
                <span className="calendar-chevron" aria-hidden="true" />
              </button>
            </div>
          </div>

          {viewMode === "month" && (
            <>
              <div className="agenda-weekdays" aria-hidden="true">
                {WEEKDAYS.map((weekday, index) => (
                  <span key={`${weekday}-${index}`}>{weekday}</span>
                ))}
              </div>
              <div className="agenda-calendar-grid">
                {monthDays.map((day) => {
                  const dayEvents = eventsByDate.get(day.date) ?? [];
                  const isSelected = day.date === selectedDate;
                  const dayClasses = [
                    "agenda-calendar-day",
                    day.isCurrentMonth ? "" : "is-outside-month",
                    isSelected ? "is-selected" : "",
                    day.isToday ? "is-today" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <div className={dayClasses} key={day.date}>
                      <button
                        aria-label={`${formatCalendarDate(day.date, {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                        })}${dayEvents.length ? `, ${dayEvents.length} reservas` : ""}`}
                        aria-pressed={isSelected}
                        className="agenda-day-select"
                        onClick={() => selectDate(day.date)}
                        type="button"
                      >
                        <span>{day.day}</span>
                        {dayEvents.length > 0 && (
                          <small>{dayEvents.length}</small>
                        )}
                      </button>
                      <div className="agenda-day-events">
                        {dayEvents
                          .slice(0, 2)
                          .map((event) => renderEventButton(event))}
                        {dayEvents.length > 2 && (
                          <span className="agenda-more-events">
                            +{dayEvents.length - 2} más
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="agenda-calendar-caption">
                Selecciona una sesión para consultar sus detalles.
              </p>
            </>
          )}

          {viewMode !== "month" && renderMobileWeekStrip()}

          {viewMode === "week" && (
            <>
              <div className="agenda-week-desktop">
                <AgendaTimeGrid
                  actorId={actor.actorId}
                  days={weekDays}
                  events={sortedEvents}
                  mode="week"
                  onSelectDate={selectDate}
                  onSelectEvent={selectEvent}
                  selectedDate={selectedDate}
                  selectedEventId={selectedEventKey}
                />
              </div>
              <div className="agenda-week-mobile">
                <AgendaTimeGrid
                  actorId={actor.actorId}
                  days={weekDays}
                  events={sortedEvents}
                  mode="day"
                  onSelectDate={selectWeekDate}
                  onSelectEvent={selectEvent}
                  selectedDate={selectedDate}
                  selectedEventId={selectedEventKey}
                />
              </div>
            </>
          )}

          {viewMode === "day" && (
            <AgendaTimeGrid
              actorId={actor.actorId}
              days={weekDays}
              events={sortedEvents}
              mode="day"
              onSelectDate={selectDate}
              onSelectEvent={selectEvent}
              selectedDate={selectedDate}
              selectedEventId={selectedEventKey}
            />
          )}
        </section>

        <aside className="agenda-side-panel" aria-label="Detalle de agenda">
          <div className="agenda-day-heading">
            <div>
              <h2>
                {selectedDate === today ? "Hoy · " : ""}
                {formatCalendarDate(selectedDate, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </h2>
            </div>
            <span className="agenda-day-count">{selectedDayEvents.length}</span>
          </div>

          {viewMode !== "day" && selectedDayEvents.length > 0 && (
            <div className="agenda-day-list" aria-label="Reservas del día">
              {selectedDayEvents.map((event) => {
                const isSelected =
                  eventKey(event) === selectedEventKey ||
                  (!selectedEventKey && selectedEvent === event);
                return (
                  <button
                    aria-pressed={Boolean(isSelected)}
                    className={`agenda-day-event${isSelected ? " is-selected" : ""}`}
                    key={eventKey(event)}
                    onClick={() => setSelectedEventKey(eventKey(event))}
                    type="button"
                  >
                    <span className="agenda-event-time">
                      {formatTime(event.start)}
                    </span>
                    <span className="agenda-event-copy">
                      <strong>
                        {event.clientActorId === actor.actorId
                          ? event.professionalName
                          : event.clientName}
                      </strong>
                      <small>{event.serviceName}</small>
                    </span>
                    <span
                      className={`agenda-status-dot is-${event.status}`}
                      aria-label={statusLabel(event.status)}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {!selectedDayEvents.length && (
            <div className="agenda-empty-day">
              <strong>Día sin reservas</strong>
              <p>Las sesiones confirmadas aparecerán aquí.</p>
            </div>
          )}

          {selectedEvent && (
            <article
              className="agenda-event-detail"
              aria-labelledby="agenda-event-title"
            >
              <div className="agenda-detail-topline">
                <span
                  className={`agenda-status-pill is-${selectedEvent.status}`}
                >
                  {statusLabel(selectedEvent.status)}
                </span>
                <span>
                  {selectedEvent.status === "confirmed"
                    ? "Reserva guardada"
                    : selectedEvent.status === "cancelled"
                      ? "Cancelada en esta fecha"
                      : "Pendiente"}
                </span>
              </div>
              <h3 id="agenda-event-title">{selectedEvent.serviceName}</h3>
              <dl className="agenda-detail-list">
                <div>
                  <dt>Cliente</dt>
                  <dd>{selectedEvent.clientName}</dd>
                </div>
                <div>
                  <dt>Profesional</dt>
                  <dd>{selectedEvent.professionalName}</dd>
                </div>
                <div>
                  <dt>Horario</dt>
                  <dd>
                    {formatTime(selectedEvent.start)}–
                    {formatTime(selectedEvent.end)}
                  </dd>
                </div>
                <div>
                  <dt>Lugar</dt>
                  <dd>
                    {selectedEvent.spaceName ??
                      (selectedEvent.mode === "online"
                        ? "En línea"
                        : selectedEvent.mode === "home"
                          ? "A domicilio"
                          : "Por confirmar")}
                  </dd>
                </div>
                <div>
                  <dt>Plazas</dt>
                  <dd>{selectedEvent.seats}</dd>
                </div>
                <div>
                  <dt>Modalidad</dt>
                  <dd>
                    {selectedEvent.mode === "room"
                      ? "Sala"
                      : selectedEvent.mode === "gym"
                        ? "Gimnasio"
                        : selectedEvent.mode === "home"
                          ? "A domicilio"
                          : "En línea"}
                  </dd>
                </div>
              </dl>

              <div className="agenda-event-actions">
                {isClientOwner && selectedEvent.status === "confirmed" && (
                  <button
                    className="bf-button bf-button-outline bf-small"
                    disabled={busyId === selectedEvent.occurrenceId}
                    onClick={() => void cancel(selectedEvent)}
                    type="button"
                  >
                    Cancelar esta fecha
                  </button>
                )}
                {isClientOwner && selectedEvent.hasReview && (
                  <p className="bf-inline-notice" role="status">
                    {english
                      ? "You have reviewed this session."
                      : "Ya has valorado esta sesión."}
                  </p>
                )}
                {isClientOwner && selectedEvent.canReview && (
                  <button
                    className="bf-button bf-button-outline bf-small"
                    onClick={() => {
                      setReviewingOccurrenceId(selectedEvent.occurrenceId);
                      setReviewRating(5);
                      setReviewBody("");
                    }}
                    type="button"
                  >
                    {english ? "Write a review" : "Escribir reseña"}
                  </button>
                )}
                {canSendRequest &&
                  isAssignedProfessional &&
                  selectedEvent.status === "confirmed" && (
                    <>
                      <button
                        className="bf-text-action"
                        onClick={() => {
                          setSendingFor({
                            occurrenceId: selectedEvent.occurrenceId,
                            kind: "client",
                          });
                          setBody("");
                        }}
                        type="button"
                      >
                        Solicitar información al cliente
                      </button>
                      {selectedEvent.spaceId && (
                        <button
                          className="bf-text-action"
                          onClick={() => {
                            setSendingFor({
                              occurrenceId: selectedEvent.occurrenceId,
                              kind: "space_manager",
                            });
                            setBody("");
                          }}
                          type="button"
                        >
                          Solicitar al gestor del espacio
                        </button>
                      )}
                    </>
                  )}
                {rangeLoading && (
                  <p role="status">Actualizando las reservas visibles…</p>
                )}
              </div>

              {reviewingOccurrenceId === selectedEvent.occurrenceId && (
                <form
                  className="bf-request-composer bf-review-composer"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    void sendReview(selectedEvent);
                  }}
                >
                  <label
                    htmlFor={`bf-review-rating-${selectedEvent.occurrenceId}`}
                  >
                    {english ? "Rating" : "Puntuación"}
                  </label>
                  <select
                    id={`bf-review-rating-${selectedEvent.occurrenceId}`}
                    onChange={(event) =>
                      setReviewRating(Number(event.currentTarget.value))
                    }
                    value={reviewRating}
                  >
                    {[5, 4, 3, 2, 1].map((rating) => (
                      <option key={rating} value={rating}>
                        {rating}{" "}
                        {english
                          ? "stars"
                          : rating === 1
                            ? "estrella"
                            : "estrellas"}
                      </option>
                    ))}
                  </select>
                  <label
                    htmlFor={`bf-review-body-${selectedEvent.occurrenceId}`}
                  >
                    {english
                      ? "Tell others what the session was like"
                      : "Cuéntale a otras personas cómo fue la sesión"}
                  </label>
                  <textarea
                    id={`bf-review-body-${selectedEvent.occurrenceId}`}
                    maxLength={1200}
                    minLength={10}
                    onChange={(event) =>
                      setReviewBody(event.currentTarget.value)
                    }
                    placeholder={
                      english
                        ? "Share a helpful and respectful review…"
                        : "Comparte una opinión útil y respetuosa…"
                    }
                    required
                    value={reviewBody}
                  />
                  <div className="bf-request-actions">
                    <small>
                      {english
                        ? "It will appear as “Verified client”; your name will stay private."
                        : "Se mostrará como “Cliente verificado”, sin publicar tu nombre."}
                    </small>
                    <button
                      className="bf-button bf-button-primary bf-small"
                      disabled={
                        busyId === selectedEvent.occurrenceId ||
                        reviewBody.trim().length < 10
                      }
                      type="submit"
                    >
                      {busyId === selectedEvent.occurrenceId
                        ? english
                          ? "Publishing…"
                          : "Publicando…"
                        : english
                          ? "Publish review"
                          : "Publicar reseña"}
                    </button>
                    <button
                      className="bf-link-button"
                      onClick={() => setReviewingOccurrenceId(null)}
                      type="button"
                    >
                      {english ? "Cancel" : "Cancelar"}
                    </button>
                  </div>
                </form>
              )}

              {sendingFor?.occurrenceId === selectedEvent.occurrenceId && (
                <form
                  className="bf-request-composer"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    void sendRequest(selectedEvent);
                  }}
                >
                  <label htmlFor={`bf-request-${selectedEvent.occurrenceId}`}>
                    Solicitud para{" "}
                    {sendingFor.kind === "client"
                      ? selectedEvent.clientName
                      : "el gestor del espacio"}
                  </label>
                  <textarea
                    id={`bf-request-${selectedEvent.occurrenceId}`}
                    maxLength={1200}
                    minLength={1}
                    onChange={(event) => setBody(event.currentTarget.value)}
                    placeholder="Escribe la información concreta que necesitas…"
                    required
                    value={body}
                  />
                  <div className="bf-request-actions">
                    <small>
                      {body.length}/1200 · solicitud unidireccional, sin chat
                    </small>
                    <button
                      className="bf-button bf-button-primary bf-small"
                      disabled={
                        busyId === selectedEvent.occurrenceId || !body.trim()
                      }
                      type="submit"
                    >
                      Enviar solicitud
                    </button>
                    <button
                      className="bf-link-button"
                      onClick={() => setSendingFor(null)}
                      type="button"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </article>
          )}

          {rangeLoading && !selectedEvent && (
            <p role="status">Cargando reservas de este periodo…</p>
          )}
        </aside>
      </div>
    </section>
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 5);
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

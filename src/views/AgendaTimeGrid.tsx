import type { AgendaEvent } from "../api/buqfit.ts";
import type { CalendarDay, CalendarViewMode } from "../domain/calendar.ts";
import { useI18n } from "../i18n/index.tsx";

const PIXELS_PER_HOUR = 72;
const EMPTY_DAY_START_HOUR = 8;
const EMPTY_DAY_END_HOUR = 20;

type TimedViewMode = Extract<CalendarViewMode, "week" | "day">;

type AgendaTimeGridProps = {
  mode: TimedViewMode;
  days: CalendarDay[];
  events: AgendaEvent[];
  actorId: string;
  selectedDate: string;
  selectedEventId: string | null;
  onSelectDate: (date: string) => void;
  onSelectEvent: (event: AgendaEvent) => void;
};

type EventPlacement = {
  event: AgendaEvent;
  top: number;
  height: number;
  lane: number;
  laneCount: number;
};

function minutesOfDay(value: string): number {
  const [hours = 0, minutes = 0] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

function eventEndMinutes(event: AgendaEvent): number {
  const start = minutesOfDay(event.start);
  const end = minutesOfDay(event.end);
  return Math.min(24 * 60, end <= start ? 24 * 60 : end);
}

function calendarHourLabel(hour: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(2000, 0, 1, hour));
}

function formatDay(
  value: string,
  options: Intl.DateTimeFormatOptions,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, options).format(
    new Date(`${value}T12:00:00`),
  );
}

function formatWallTime(value: string, locale: string): string {
  const [hours = 0, minutes = 0] = value.slice(0, 5).split(":").map(Number);
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(2000, 0, 1, hours, minutes));
}

function getVisibleHours(events: AgendaEvent[]): number[] {
  if (!events.length) {
    return Array.from(
      { length: EMPTY_DAY_END_HOUR - EMPTY_DAY_START_HOUR },
      (_, index) => EMPTY_DAY_START_HOUR + index,
    );
  }

  const firstHour = Math.max(
    0,
    Math.floor(
      Math.min(...events.map((event) => minutesOfDay(event.start))) / 60,
    ) - 1,
  );
  const lastHour = Math.min(
    24,
    Math.ceil(Math.max(...events.map(eventEndMinutes)) / 60) + 1,
  );
  return Array.from(
    { length: Math.max(1, lastHour - firstHour) },
    (_, index) => firstHour + index,
  );
}

function placeDayEvents(
  events: AgendaEvent[],
  firstHour: number,
): EventPlacement[] {
  const sortedEvents = [...events].sort(
    (first, second) =>
      minutesOfDay(first.start) - minutesOfDay(second.start) ||
      minutesOfDay(first.end) - minutesOfDay(second.end),
  );
  const clusters: AgendaEvent[][] = [];
  let currentCluster: AgendaEvent[] = [];
  let currentClusterEnd = -1;

  for (const event of sortedEvents) {
    const start = minutesOfDay(event.start);
    const end = eventEndMinutes(event);
    if (currentCluster.length && start >= currentClusterEnd) {
      clusters.push(currentCluster);
      currentCluster = [];
      currentClusterEnd = -1;
    }
    currentCluster = [...currentCluster, event];
    currentClusterEnd = Math.max(currentClusterEnd, end);
  }
  if (currentCluster.length) clusters.push(currentCluster);

  return clusters.flatMap((cluster) => {
    const laneEnds: number[] = [];
    const assigned = cluster.map((event) => {
      const start = minutesOfDay(event.start);
      const end = eventEndMinutes(event);
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(end);
      } else {
        laneEnds[lane] = end;
      }
      return { event, start, end, lane };
    });
    const laneCount = laneEnds.length;

    return assigned.map(({ event, start, end, lane }) => ({
      event,
      top: ((start - firstHour * 60) / 60) * PIXELS_PER_HOUR,
      height: Math.max(
        PIXELS_PER_HOUR / 3,
        ((end - start) / 60) * PIXELS_PER_HOUR,
      ),
      lane,
      laneCount,
    }));
  });
}

export function AgendaTimeGrid({
  mode,
  days,
  events,
  actorId,
  selectedDate,
  selectedEventId,
  onSelectDate,
  onSelectEvent,
}: AgendaTimeGridProps) {
  const { language, t } = useI18n();
  const locale = language === "en" ? "en-GB" : "es-ES";
  const visibleDays =
    mode === "day" ? days.filter((day) => day.date === selectedDate) : days;
  const visibleDates = new Set(visibleDays.map((day) => day.date));
  const visibleEvents = events.filter((event) => visibleDates.has(event.date));
  const hours = getVisibleHours(visibleEvents);
  const firstHour = hours[0] ?? EMPTY_DAY_START_HOUR;
  const gridHeight = hours.length * PIXELS_PER_HOUR;

  return (
    <div className={`agenda-time-grid-viewport is-${mode}`}>
      <div className={`agenda-time-grid is-${mode}`}>
        <div className="agenda-time-grid-head">
          <span className="agenda-time-grid-corner" aria-hidden="true" />
          {visibleDays.map((day) => (
            <button
              aria-label={t("Ver {date}", {
                date: formatDay(
                  day.date,
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  },
                  locale,
                ),
              })}
              aria-pressed={day.date === selectedDate}
              className={`agenda-time-day-heading${day.isToday ? " is-today" : ""}${day.date === selectedDate ? " is-selected" : ""}`}
              key={day.date}
              onClick={() => onSelectDate(day.date)}
              type="button"
            >
              <span>{formatDay(day.date, { weekday: "short" }, locale)}</span>
              <strong>{day.day}</strong>
            </button>
          ))}
        </div>

        <div className="agenda-time-grid-body" style={{ height: gridHeight }}>
          <div className="agenda-time-axis" aria-hidden="true">
            {hours.map((hour, index) => (
              <span
                className="agenda-time-label"
                key={hour}
                style={{ top: index * PIXELS_PER_HOUR }}
              >
                {calendarHourLabel(hour, locale)}
              </span>
            ))}
          </div>

          <div
            className="agenda-time-grid-columns"
            style={{
              gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`,
            }}
          >
            {visibleDays.map((day) => {
              const dayEvents = visibleEvents.filter(
                (event) => event.date === day.date,
              );
              const placements = placeDayEvents(dayEvents, firstHour);

              return (
                <div
                  aria-label={formatDay(
                    day.date,
                    {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    },
                    locale,
                  )}
                  className={`agenda-time-day-column${day.isToday ? " is-today" : ""}`}
                  key={day.date}
                  role="group"
                  style={{ height: gridHeight }}
                >
                  {hours.map((hour, index) => (
                    <span
                      aria-hidden="true"
                      className="agenda-time-hour-line"
                      key={hour}
                      style={{ top: index * PIXELS_PER_HOUR }}
                    />
                  ))}
                  {placements.map(({ event, top, height, lane, laneCount }) => {
                    const counterpart =
                      event.clientActorId === actorId
                        ? event.professionalName
                        : event.clientName;
                    const laneWidth = 100 / laneCount;
                    const isSelected = event.occurrenceId === selectedEventId;
                    const status =
                      event.status === "confirmed"
                        ? t("Confirmada")
                        : event.status === "cancelled"
                          ? t("Cancelada")
                          : t("Pendiente");

                    return (
                      <button
                        aria-label={`${formatWallTime(event.start, locale)}–${formatWallTime(event.end, locale)}, ${counterpart}, ${event.serviceName}, ${status}`}
                        aria-pressed={isSelected}
                        className={`agenda-grid-event is-${event.status}${isSelected ? " is-selected" : ""}`}
                        key={event.occurrenceId}
                        onClick={() => onSelectEvent(event)}
                        style={{
                          top,
                          height,
                          left: `calc(${lane * laneWidth}% + 3px)`,
                          width: `calc(${laneWidth}% - 6px)`,
                        }}
                        type="button"
                      >
                        <time>
                          {formatWallTime(event.start, locale)}–
                          {formatWallTime(event.end, locale)}
                        </time>
                        <strong>{counterpart}</strong>
                        <small>{event.serviceName}</small>
                      </button>
                    );
                  })}
                  {!dayEvents.length && (
                    <span className="agenda-time-empty-label">
                      {t("Sin reservas")}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

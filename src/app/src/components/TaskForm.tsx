import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTaskStore, type Priority, type Recurrence } from "../store/useTaskStore";
import { advancedSummary, notificationOptions, type TaskFormValues } from "./taskFormValues";
import { nextEndTime } from "../utils/time";
import { addDays, toLocalDateStr } from "../utils/date";
import { colorStyle } from "../utils/contrast";
import { Button } from "./Button";
import { Icon } from "./Icon";

const weekdays = [
  { value: 1, label: "L", name: "Lunes" },
  { value: 2, label: "M", name: "Martes" },
  { value: 3, label: "X", name: "Miércoles" },
  { value: 4, label: "J", name: "Jueves" },
  { value: 5, label: "V", name: "Viernes" },
  { value: 6, label: "S", name: "Sábado" },
  { value: 7, label: "D", name: "Domingo" },
];

const colorOptions = [
  { value: undefined, label: "Por defecto" },
  { value: "#ef4444", label: "Rojo" },
  { value: "#f97316", label: "Naranja" },
  { value: "#f59e0b", label: "Ámbar" },
  { value: "#22c55e", label: "Verde" },
  { value: "#14b8a6", label: "Turquesa" },
  { value: "#3b82f6", label: "Azul" },
  { value: "#6366f1", label: "Índigo" },
  { value: "#a855f7", label: "Violeta" },
  { value: "#ec4899", label: "Rosa" },
  { value: "#64748b", label: "Gris" },
];

const TITLE_REQUIRED = "Falta el título";

const quickTimes = ["09:00", "14:00", "17:00"];

/** Hoy, Mañana and the next Saturday that isn't today or tomorrow. */
function quickDates(): { label: string; value: string }[] {
  const today = new Date();
  const daysUntilSaturday = (6 - today.getDay() + 7) % 7;
  const saturday = addDays(today, daysUntilSaturday < 2 ? daysUntilSaturday + 7 : daysUntilSaturday);
  return [
    { label: "Hoy", value: toLocalDateStr(today) },
    { label: "Mañana", value: toLocalDateStr(addDays(today, 1)) },
    { label: `Sábado ${saturday.getDate()}`, value: toLocalDateStr(saturday) },
  ];
}

// text-base: with a smaller size iOS zooms in when the field gets the focus
const fieldClass =
  "min-h-11 rounded-xl border border-line-field bg-surface px-3 py-2 text-base text-content disabled:bg-surface-muted disabled:text-content-muted disabled:border-line";
const inputClass = `w-full min-w-0 ${fieldClass}`;
const labelClass = "block text-sm font-semibold text-content";
const chipClass = (active: boolean) =>
  `min-h-11 px-3.5 rounded-full border text-sm font-semibold transition-colors ${
    active ? "bg-slate-800 border-slate-800 text-white" : "bg-surface border-line text-content hover:bg-surface-muted"
  }`;

function Chevron({ open = false }: { open?: boolean }) {
  return (
    <svg
      className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function MemberPicker({
  label,
  members,
  selectedId,
  onSelect,
  className,
}: {
  label: string;
  members: { id: string; name: string; color?: string }[];
  selectedId: string;
  onSelect: (id: string) => void;
  className: string;
}) {
  return (
    <div role="group" aria-label={label} className={`space-y-2 ${className}`}>
      <span className={labelClass}>{label}</span>
      <div className="flex flex-wrap gap-2">
        {members.map((m) => {
          const isSelected = selectedId === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelect(m.id)}
              className={`inline-flex items-center gap-2 pl-2 ${chipClass(isSelected)}`}
            >
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
                style={colorStyle(m.color || "#94a3b8")}
              >
                {m.name.charAt(0).toUpperCase()}
              </span>
              {m.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface TaskFormProps {
  /** Only read on mount; remount the form (key) to load other values. */
  initialValues: TaskFormValues;
  submitLabel: string;
  isSubmitting: boolean;
  error: string | null;
  onSubmit: (values: TaskFormValues) => void;
  onCancel: () => void;
  /** Ask who creates the task (only when there is no active profile). */
  showCreatedBy: boolean;
  showPrivateToggle: boolean;
  initiallyExpanded?: boolean;
  /** Extra actions under the main buttons (e.g. delete, series options). */
  renderExtraActions?: (values: TaskFormValues) => ReactNode;
}

export function TaskForm({
  initialValues,
  submitLabel,
  isSubmitting,
  error,
  onSubmit,
  onCancel,
  showCreatedBy,
  showPrivateToggle,
  initiallyExpanded = false,
  renderExtraActions,
}: TaskFormProps) {
  const { familyMembers, createdBy: createdByOptions, currentMemberName } = useTaskStore();
  const [values, setValues] = useState<TaskFormValues>(initialValues);
  const [showAdvanced, setShowAdvanced] = useState(initiallyExpanded);
  const [validationError, setValidationError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) => {
    setValidationError(null);
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const changeStartTime = (time: string) =>
    setValues((prev) => ({ ...prev, time, endTime: nextEndTime(prev.time, prev.endTime, time) }));

  // An end date before the new start date is no longer valid
  const changeDate = (date: string) => {
    setValidationError(null);
    setValues((prev) => ({ ...prev, date, endDate: prev.endDate && prev.endDate < date ? "" : prev.endDate }));
  };

  const toggleCustomDay = (day: number) =>
    setValues((prev) => ({
      ...prev,
      customDays: prev.customDays.includes(day)
        ? prev.customDays.filter((d) => d !== day)
        : [...prev.customDays, day],
    }));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!values.title.trim()) {
      titleRef.current?.focus();
      return setValidationError(TITLE_REQUIRED);
    }
    if (!values.date) return setValidationError("Falta la fecha");
    if (!values.assigneeId) return setValidationError("Elige a quién asignar la tarea");
    if (showCreatedBy && !values.createdBy) return setValidationError("Elige quién crea la tarea");
    setValidationError(null);
    onSubmit(values);
  };

  const v = values;
  const shownError = validationError ?? error;
  const missingTitle = validationError === TITLE_REQUIRED;
  const summary = advancedSummary(v);
  const isWeekly = v.recurrence === "WEEKLY" || v.recurrence === "CUSTOM_WEEKLY";

  return (
    <form
      onSubmit={handleSubmit}
      // scroll margin: a focused field must not end up behind the save bar
      className="flex-1 flex flex-col gap-5 [&_:is(input,select,textarea,button)]:scroll-mb-32"
    >
      <div className="grid grid-cols-2 gap-x-4 gap-y-5">
      {/* Title */}
      <div className="col-span-2 space-y-1.5">
        <label className={labelClass} htmlFor="title">
          Título
        </label>
        <input
          id="title"
          type="text"
          ref={titleRef}
          className={inputClass}
          placeholder="Ej.: Pediatra Leo"
          aria-invalid={missingTitle}
          aria-describedby={missingTitle ? "form-error" : undefined}
          value={v.title}
          onChange={(e) => set("title", e.target.value)}
        />
      </div>

      {/* Date */}
      <div className="col-span-2 sm:col-span-1 space-y-1.5">
        <label className={labelClass} htmlFor="date">
          Fecha
        </label>
        <input id="date" type="date" className={inputClass} value={v.date} onChange={(e) => changeDate(e.target.value)} />
        <div className="flex flex-wrap gap-2 mt-2">
          {quickDates().map((d) => (
            <button key={d.label} type="button" aria-pressed={v.date === d.value} onClick={() => changeDate(d.value)} className={chipClass(v.date === d.value)}>
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Time */}
      <div className="col-span-2 sm:col-span-1 space-y-1.5">
        <label className={labelClass} htmlFor="time">
          Hora <span className="text-content-muted font-normal">(opcional)</span>
        </label>
        <div className="flex gap-2 items-center">
          <input
            id="time"
            type="time"
            className={inputClass}
            value={v.time}
            onChange={(e) => changeStartTime(e.target.value)}
          />
          <span aria-hidden="true" className="text-content-muted">–</span>
          <input
            id="endTime"
            type="time"
            aria-label="Hora de fin"
            className={inputClass}
            value={v.endTime}
            onChange={(e) => set("endTime", e.target.value)}
            disabled={!v.time}
          />
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          {quickTimes.map((t) => (
            <button key={t} type="button" aria-pressed={v.time === t} onClick={() => changeStartTime(t)} className={chipClass(v.time === t)}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Assignee & Created By */}
      <MemberPicker
        label="Asignado a"
        members={familyMembers}
        selectedId={v.assigneeId}
        onSelect={(id) => set("assigneeId", id)}
        className={showCreatedBy ? "col-span-2 sm:col-span-1" : "col-span-2"}
      />
      {showCreatedBy && (
        <MemberPicker
          label="Creado por"
          members={createdByOptions}
          selectedId={v.createdBy}
          onSelect={(id) => set("createdBy", id)}
          className="col-span-2 sm:col-span-1"
        />
      )}

      {/* More options toggle */}
      <div className="col-span-2">
        <button
          type="button"
          onClick={() => setShowAdvanced((s) => !s)}
          aria-expanded={showAdvanced}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-line bg-surface hover:bg-surface-muted transition-colors text-left"
        >
          <div className="min-w-0">
            <p className="text-base font-semibold text-content">Más opciones</p>
            <p className="text-sm text-content-muted truncate">
              {summary.length > 0 ? summary.join(" · ") : "Notas, recordatorio, repetición, color…"}
            </p>
          </div>
          <span className="text-slate-500 shrink-0">
            <Chevron open={showAdvanced} />
          </span>
        </button>
      </div>

      {showAdvanced && (
        <>
          {/* Notes */}
          <div className="col-span-2 space-y-1.5">
            <label className={labelClass} htmlFor="description">
              Notas
            </label>
            <textarea
              id="description"
              rows={2}
              // Browsers only bring the caret line into view, which leaves the rest behind the save bar
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
              className={`${inputClass} resize-y`}
              placeholder="Detalles adicionales"
              value={v.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>

          {/* Notification */}
          <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label className={labelClass} htmlFor="notification">
              Recordatorio
            </label>
            <div className="relative">
              <select
                id="notification"
                className={`${inputClass} appearance-none pr-10`}
                value={v.notificationTime}
                onChange={(e) => set("notificationTime", Number(e.target.value))}
                disabled={!v.time}
              >
                {notificationOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                <Chevron />
              </div>
            </div>
            {!v.time && <p className="text-sm text-content-muted">Pon una hora para poder activar el recordatorio.</p>}
          </div>

          {/* End Date */}
          <div className="col-span-2 sm:col-span-1 space-y-1.5">
            <label className={labelClass} htmlFor="endDate">
              Fecha fin <span className="text-content-muted font-normal">(varios días)</span>
            </label>
            <input
              id="endDate"
              type="date"
              className={inputClass}
              value={v.endDate}
              onChange={(e) => set("endDate", e.target.value)}
              min={v.date}
            />
          </div>

          {/* Priority */}
          <div role="group" aria-label="Prioridad" className="col-span-2 space-y-2">
            <span className={labelClass}>Prioridad</span>
            <div className="flex gap-2">
              {(
                [
                  ["LOW", "Baja", "bg-green-100 text-green-800 border-green-700"],
                  ["MEDIUM", "Media", "bg-amber-100 text-amber-800 border-amber-700"],
                  ["HIGH", "Alta", "bg-red-100 text-red-800 border-red-700"],
                ] as [Priority, string, string][]
              ).map(([p, label, activeColors]) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={v.priority === p}
                  onClick={() => set("priority", p)}
                  className={`flex-1 min-h-11 px-3 rounded-xl border text-base font-semibold transition-colors ${
                    v.priority === p ? activeColors : "bg-surface text-content border-line hover:bg-surface-muted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Recurrence */}
          <div className="col-span-2 space-y-4 bg-surface p-4 rounded-2xl border border-line">
            <div className="space-y-1.5">
              <label className={labelClass} htmlFor="recurrence">
                Repetición
              </label>
              <div className="relative">
                <select
                  id="recurrence"
                  className={`${inputClass} appearance-none pr-10`}
                  value={v.recurrence}
                  onChange={(e) => {
                    const recurrence = e.target.value as Recurrence;
                    const weekly = recurrence === "WEEKLY" || recurrence === "CUSTOM_WEEKLY";
                    setValues((prev) => ({ ...prev, recurrence, customDays: weekly ? prev.customDays : [] }));
                  }}
                >
                  <option value="NONE">No repetir</option>
                  <option value="DAILY">Diaria</option>
                  <option value="WEEKLY">Semanal</option>
                  <option value="MONTHLY">Mensual</option>
                  <option value="YEARLY">Anual</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                  <Chevron />
                </div>
              </div>
            </div>

            {v.recurrence !== "NONE" && (
              <div className="space-y-4 animate-fadeIn">
                {/* Interval */}
                <div className="flex items-center gap-3">
                  <label htmlFor="interval" className="text-base text-content">Cada</label>
                  <input
                    id="interval"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className={`w-20 text-center ${fieldClass}`}
                    value={v.recurrenceInterval}
                    onChange={(e) => set("recurrenceInterval", Math.max(1, parseInt(e.target.value) || 1))}
                  />
                  <span className="text-base text-content">
                    {v.recurrence === "DAILY" && (v.recurrenceInterval === 1 ? "día" : "días")}
                    {isWeekly && (v.recurrenceInterval === 1 ? "semana" : "semanas")}
                    {v.recurrence === "MONTHLY" && (v.recurrenceInterval === 1 ? "mes" : "meses")}
                    {v.recurrence === "YEARLY" && (v.recurrenceInterval === 1 ? "año" : "años")}
                  </span>
                </div>

                {/* Weekdays */}
                {isWeekly && (
                  <div role="group" aria-label="Días de la semana" className="space-y-2">
                    <span className={labelClass}>Días de la semana</span>
                    <div className="grid grid-cols-7 gap-1 max-w-sm">
                      {weekdays.map((d) => {
                        const isActive = v.customDays.includes(d.value);
                        return (
                          <button
                            key={d.value}
                            type="button"
                            aria-label={d.name}
                            aria-pressed={isActive}
                            onClick={() => toggleCustomDay(d.value)}
                            className={
                              "h-11 w-full rounded-xl border text-base font-semibold transition-colors " +
                              (isActive
                                ? "bg-slate-800 border-slate-800 text-white"
                                : "bg-surface border-line text-content hover:bg-surface-muted")
                            }
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                    {v.customDays.length === 0 && (
                      <p className="text-sm text-content-muted">Si no seleccionas ninguno, se usará el día de la fecha de inicio.</p>
                    )}
                  </div>
                )}

                <div className="h-px bg-line" />

                {/* End condition */}
                <div role="group" aria-label="Finaliza" className="space-y-1">
                  <span className={labelClass}>Finaliza</span>
                  <div className="flex flex-col gap-1">
                    <label className="flex items-center gap-2 min-h-11 cursor-pointer">
                      <input
                        type="radio"
                        name="endCondition"
                        className="w-5 h-5 accent-accent"
                        checked={v.recurrenceEndCondition === "NEVER"}
                        onChange={() => set("recurrenceEndCondition", "NEVER")}
                      />
                      <span className="text-base text-content">Nunca</span>
                      <span className="text-sm text-content-muted">
                        {v.recurrence === "DAILY" && "(máx. 30 eventos)"}
                        {v.recurrence === "WEEKLY" && v.customDays.length === 0 && "(máx. 12 eventos)"}
                        {isWeekly && v.customDays.length > 0 && "(máx. 52 semanas)"}
                        {v.recurrence === "MONTHLY" && "(máx. 12 eventos)"}
                        {v.recurrence === "YEARLY" && "(máx. 3 eventos)"}
                      </span>
                    </label>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 min-h-11 cursor-pointer shrink-0">
                        <input
                          type="radio"
                          name="endCondition"
                          className="w-5 h-5 accent-accent"
                          checked={v.recurrenceEndCondition === "DATE"}
                          onChange={() => set("recurrenceEndCondition", "DATE")}
                        />
                        <span className="text-base text-content">El día</span>
                      </label>
                      <input
                        type="date"
                        aria-label="Último día de la serie"
                        className={inputClass}
                        disabled={v.recurrenceEndCondition !== "DATE"}
                        value={v.recurrenceEndDate}
                        onChange={(e) => set("recurrenceEndDate", e.target.value)}
                        min={v.date}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-2 min-h-11 cursor-pointer shrink-0">
                        <input
                          type="radio"
                          name="endCondition"
                          className="w-5 h-5 accent-accent"
                          checked={v.recurrenceEndCondition === "COUNT"}
                          onChange={() => set("recurrenceEndCondition", "COUNT")}
                        />
                        <span className="text-base text-content">Después de</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        inputMode="numeric"
                        aria-label="Número de repeticiones"
                        className={`w-20 text-center ${fieldClass}`}
                        disabled={v.recurrenceEndCondition !== "COUNT"}
                        value={v.recurrenceCount || ""}
                        onChange={(e) => set("recurrenceCount", parseInt(e.target.value) || undefined)}
                      />
                      <span className="text-base text-content">
                        {v.recurrence === "WEEKLY" && v.customDays.length > 0
                          ? v.recurrenceCount === 1 ? "semana" : "semanas"
                          : v.recurrenceCount === 1 ? "vez" : "veces"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Color */}
          <div role="group" aria-label="Color" className="col-span-2 space-y-2">
            <span className={labelClass}>Color</span>
            <div className="flex flex-wrap gap-2">
              {colorOptions.map((c) => (
                <button
                  key={c.value || "default"}
                  type="button"
                  aria-pressed={v.color === c.value}
                  onClick={() => set("color", c.value)}
                  className={`w-11 h-11 rounded-full border-4 border-white flex items-center justify-center ${
                    v.color === c.value ? "ring-2 ring-slate-800" : "ring-1 ring-line"
                  }`}
                  style={colorStyle(c.value || "#e2e8f0")}
                  title={c.label}
                  aria-label={c.label}
                >
                  {v.color === c.value && <Icon name="check" className="w-5 h-5" />}
                </button>
              ))}
            </div>
          </div>

          {/* Private toggle */}
          {showPrivateToggle && (
            <div className="col-span-2">
              <button
                type="button"
                role="switch"
                aria-checked={v.isPrivate}
                aria-label="Tarea privada"
                aria-describedby="private-hint"
                onClick={() => set("isPrivate", !v.isPrivate)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-line bg-surface hover:bg-surface-muted transition-colors text-left text-content"
              >
                <Icon name="lock" className="w-5 h-5" />
                <span className="flex-1 min-w-0">
                  <span className="block text-base font-semibold">Tarea privada</span>
                  <span id="private-hint" className="block text-sm text-content-muted">
                    {v.isPrivate ? `Solo la verás tú (${currentMemberName})` : "Ahora la ve toda la familia"}
                  </span>
                </span>
                <span className={`w-11 h-6 shrink-0 rounded-full relative transition-colors ${v.isPrivate ? "bg-accent" : "bg-slate-500"}`}>
                  <span
                    className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform ${v.isPrivate ? "translate-x-5" : ""}`}
                  />
                </span>
              </button>
            </div>
          )}
        </>
      )}

      </div>

      {renderExtraActions?.(values)}

      {/* Always on screen, with the error next to the button that caused it */}
      <div className="sticky bottom-0 z-30 mt-auto -mx-4 px-4 pt-3 pb-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-white/95 backdrop-blur-xl border-t border-line md:mx-0 md:border md:rounded-t-2xl space-y-3">
        {shownError && (
          <p id="form-error" role="alert" className="flex items-center gap-2 text-base font-semibold text-danger-hover">
            <Icon name="info" className="w-5 h-5" />
            {shownError}
          </p>
        )}
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onCancel} className="flex-1">
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting} className="flex-[2]">
            {isSubmitting ? "Guardando…" : submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}

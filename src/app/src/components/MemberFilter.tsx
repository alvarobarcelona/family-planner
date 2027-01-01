interface MemberFilterProps {
  members: { id: string; name: string; color: string }[];
  /** Member id, or "all" */
  value: string;
  onChange: (value: string) => void;
}

export function MemberFilter({ members, value, onChange }: MemberFilterProps) {
  const chip = (selected: boolean) =>
    `min-h-11 shrink-0 px-4 rounded-full text-sm font-medium flex items-center gap-2 transition-colors ${
      selected ? "bg-slate-800 text-white shadow-card" : "bg-surface text-content-muted shadow-card hover:bg-surface-muted"
    }`;

  return (
    <div role="group" aria-label="Filtrar por miembro" className="flex gap-2 overflow-x-auto p-1 -mx-1 pb-2 scrollbar-hide">
      {/* "Ver todo" and not "Todos": that is also the name of a family member */}
      <button type="button" aria-pressed={value === "all"} onClick={() => onChange("all")} className={chip(value === "all")}>
        Ver todo
      </button>
      {members.map((m) => (
        <button
          key={m.id}
          type="button"
          aria-pressed={value === m.id}
          onClick={() => onChange(m.id)}
          className={chip(value === m.id)}
        >
          <span className="w-2.5 h-2.5 rounded-full ring-2 ring-white" style={{ backgroundColor: m.color }} />
          {m.name}
        </button>
      ))}
    </div>
  );
}

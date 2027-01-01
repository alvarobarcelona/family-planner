import { ScreenHeader } from "../components/ScreenHeader";
import { useGoBack } from "../hooks/useGoBack";

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "Hoy",
    items: [
      "Las tareas de hoy, con las pendientes primero, y debajo las de mañana.",
      "El tablón familiar sirve para dejar notas y fotos al resto de la casa.",
    ],
  },
  {
    title: "Agenda",
    items: ["Todas las tareas de hoy en adelante, por días.", "El buscador mira en los títulos y en las notas."],
  },
  {
    title: "Calendario",
    items: [
      "Cambia entre semana, mes y año, o desliza a los lados para avanzar.",
      "En el mes, toca un día para ver sus tareas debajo.",
    ],
  },
  {
    title: "Compras",
    items: [
      "Marca cada producto al comprarlo: pasa a «Comprado» y puedes recuperarlo.",
      "Toca un producto para cambiar la cantidad o borrarlo.",
      "«Por pasillos» agrupa la lista por categorías.",
    ],
  },
  {
    title: "Crear y editar tareas",
    items: [
      "El botón + crea una tarea. Para editarla o borrarla, tócala.",
      "En «Más opciones» puedes poner un recordatorio, repetirla o hacerla privada.",
      "Si no eliges color, la tarea toma el de su miembro.",
    ],
  },
  {
    title: "Familia",
    items: [
      "Ábrela con el engranaje de la pantalla Hoy para añadir miembros, activar los avisos o cerrar sesión.",
      "Tu inicial, arriba a la derecha, cambia de perfil.",
    ],
  },
];

export function InfoScreen() {
  const goBack = useGoBack();

  return (
    <div className="max-w-2xl mx-auto">
      <ScreenHeader title="Cómo funciona" onBack={goBack} showProfile={false} />
      <div className="bg-surface rounded-2xl shadow-card divide-y divide-line">
        {SECTIONS.map((s) => (
          <section key={s.title} className="p-4">
            <h2 className="text-lg font-bold text-content">{s.title}</h2>
            <ul className="mt-1 pl-5 list-disc space-y-1 text-base text-content-muted">
              {s.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export interface ShoppingCategory {
  id: string;
  label: string;
  icon: string;
}

/** In the order in which they are grouped */
export const SHOPPING_CATEGORIES: ShoppingCategory[] = [
  { id: "fruitsVegetables", label: "Frutas y verduras", icon: "🍎" },
  { id: "meat", label: "Carnes", icon: "🥩" },
  { id: "fish", label: "Pescado", icon: "🐟" },
  { id: "milk", label: "Lácteos y huevos", icon: "🥚" },
  { id: "bread", label: "Pan y repostería", icon: "🥐" },
  { id: "pasta/rice", label: "Pasta y arroz", icon: "🍝" },
  { id: "snacks", label: "Snacks", icon: "🍪" },
  { id: "drinks", label: "Bebidas", icon: "🥤" },
  { id: "sweets", label: "Dulces", icon: "🍬" },
  { id: "frozen", label: "Congelados", icon: "🧊" },
  { id: "cleaning", label: "Limpieza", icon: "🧹" },
  { id: "hygiene", label: "Higiene personal", icon: "🧴" },
  { id: "pets", label: "Mascotas", icon: "🐕" },
  { id: "pharmacy", label: "Parafarmacia", icon: "💊" },
  { id: "other", label: "Otros", icon: "📦" },
];

const OTHER = SHOPPING_CATEGORIES[SHOPPING_CATEGORIES.length - 1];

/** Unknown categories count as "Otros", so no item is left out. */
export function shoppingCategory(id: string | null | undefined): ShoppingCategory {
  return SHOPPING_CATEGORIES.find((c) => c.id === id) ?? OTHER;
}

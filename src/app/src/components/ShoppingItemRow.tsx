import type { ShoppingItem } from "../api/shoppingApi";
import { shoppingCategory } from "../utils/shoppingCategories";
import { Button } from "./Button";
import { CheckBox } from "./CheckBox";
import { QuantityStepper } from "./QuantityStepper";

interface ShoppingItemRowProps {
  item: ShoppingItem;
  /** Hidden when the list is already grouped by category */
  showCategory: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onToggle: () => void;
  /** Just marked as bought: plays the animation before moving */
  isCompleting: boolean;
  onQuantity: (quantity: number) => void;
  onDelete: () => void;
}

/** One line per product; tapping it shows the quantity and the delete button. */
export function ShoppingItemRow({ item, showCategory, isOpen, onOpenChange, onToggle, isCompleting, onQuantity, onDelete }: ShoppingItemRowProps) {
  const done = item.completed || isCompleting;
  const category = shoppingCategory(item.category);

  return (
    <li>
      <div className="flex">
        <CheckBox checked={done} label={`«${item.name}» comprado`} onToggle={onToggle} isCompleting={isCompleting} />
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => onOpenChange(!isOpen)}
          className="flex-1 min-w-0 min-h-12 py-2 pr-3 flex items-center gap-2 text-left rounded-xl"
        >
          <span className="flex-1 min-w-0">
            <span
              className={`block text-base font-semibold leading-snug break-words ${
                done ? "line-through text-content-muted" : "text-content"
              }`}
            >
              {item.name}
            </span>
            {item.notes && <span className="block text-sm text-content-muted break-words">{item.notes}</span>}
          </span>
          {item.quantity > 1 && (
            <span className="shrink-0 text-base font-semibold text-content tabular-nums">
              <span aria-hidden="true">×</span>
              <span className="sr-only">Cantidad: </span>
              {item.quantity}
            </span>
          )}
          {showCategory && (
            <span className="shrink-0 w-6 text-center" title={category.label}>
              <span aria-hidden="true">{category.icon}</span>
              <span className="sr-only">{category.label}</span>
            </span>
          )}
        </button>
      </div>

      {isOpen && (
        <div className="pl-12 pr-3 pb-3 flex items-center justify-between gap-2">
          <QuantityStepper value={item.quantity} onChange={onQuantity} />
          <Button variant="text" onClick={onDelete} className="text-danger">
            Borrar
          </Button>
        </div>
      )}
    </li>
  );
}

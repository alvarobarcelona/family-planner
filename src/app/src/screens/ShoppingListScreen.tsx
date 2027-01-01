import { useRef, useState, type FormEvent } from "react";
import type { FavoriteItem, ShoppingItem } from "../api/shoppingApi";
import { useShoppingStore } from "../store/useShoppingStore";
import { useCompleting } from "../hooks/useCompleting";
import { useModal } from "../context/ModalContext";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { fieldClass } from "../components/fieldClass";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { PullToRefresh } from "../components/PullToRefresh";
import { QuantityStepper } from "../components/QuantityStepper";
import { ScreenHeader } from "../components/ScreenHeader";
import { ShoppingItemRow } from "../components/ShoppingItemRow";
import { SHOPPING_CATEGORIES, shoppingCategory } from "../utils/shoppingCategories";

const LIST_CARD = "bg-surface rounded-2xl shadow-card divide-y divide-line";
const chipClass = (active: boolean) =>
  `shrink-0 min-h-11 px-3.5 inline-flex items-center gap-1.5 rounded-full border text-sm font-semibold whitespace-nowrap transition-colors ${
    active ? "bg-slate-800 border-slate-800 text-white" : "bg-surface border-line text-content hover:bg-surface-muted"
  }`;

export function ShoppingListScreen() {
  const { items, favorites, addItem, updateItem, deleteItem, deleteFavorite, deleteCompletedItems, isLoading, error, refresh } =
    useShoppingStore();
  const { confirm, toast } = useModal();
  const { completingIds, complete } = useCompleting<number>();

  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [category, setCategory] = useState("other");
  const [isAdding, setIsAdding] = useState(false);
  const [selectedFilter, setFilter] = useState("all");
  const [showFavorites, setShowFavorites] = useState(false);
  const [isGrouped, setIsGrouped] = useState(false);
  const [openItemId, setOpenItemId] = useState<number | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  /** Resolves to false, with a message, when the server can't be reached. */
  const attempt = async (action: Promise<void>) => {
    try {
      await action;
      return true;
    } catch {
      toast("No se ha podido guardar. Inténtalo de nuevo.");
      return false;
    }
  };

  // Only the categories in the list; the filter goes away with its last product
  const usedCategories = SHOPPING_CATEGORIES.filter((c) => items.some((i) => shoppingCategory(i.category) === c));
  const filter = usedCategories.some((c) => c.id === selectedFilter) ? selectedFilter : "all";
  const visible = filter === "all" ? items : items.filter((i) => shoppingCategory(i.category).id === filter);
  // Just marked: it stays among the pending ones until its animation ends
  const isBought = (i: ShoppingItem) => i.completed && !completingIds.has(i.id);
  const pending = visible.filter((i) => !isBought(i));
  const bought = visible.filter(isBought);
  const pendingCount = pending.filter((i) => !completingIds.has(i.id)).length;
  const allPending = items.filter((i) => !isBought(i));
  const boughtCount = items.filter((i) => i.completed).length;

  const pendingNames = new Set(allPending.map((i) => i.name.toLowerCase()));
  const availableFavorites = favorites.filter((f) => !pendingNames.has(f.name.toLowerCase()));
  const typed = name.trim().toLowerCase();
  const suggestions =
    typed.length > 1
      ? availableFavorites.filter((f) => f.name.toLowerCase().includes(typed) && f.name.toLowerCase() !== typed).slice(0, 4)
      : [];

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!typed || isAdding) return;
    setIsAdding(true);
    const ok = await attempt(addItem(name.trim(), category, quantity, notes.trim() || undefined));
    setIsAdding(false);
    if (!ok) return;
    setName("");
    setNotes("");
    setQuantity(1);
    // The new product must be seen
    if (filter !== category) setFilter("all");
    nameRef.current?.focus();
  };

  const fillFrom = (favorite: FavoriteItem) => {
    setName(favorite.name);
    setCategory(shoppingCategory(favorite.category).id);
    setQuantity(favorite.last_quantity || 1);
    nameRef.current?.focus();
  };

  const handleDelete = async (item: ShoppingItem) => {
    if (await confirm(`Se borrará «${item.name}».`, { title: "¿Borrar producto?", confirmText: "Borrar", confirmVariant: "danger" })) {
      await attempt(deleteItem(item.id));
    }
  };

  const handleDeleteBought = async () => {
    // Also those hidden by the filter, so the message has the real number
    const what = boughtCount === 1 ? "Se borrará 1 producto comprado" : `Se borrarán ${boughtCount} productos comprados`;
    const message = filter === "all" ? `${what}.` : `${what}, de todas las categorías.`;
    if (await confirm(message, { title: "¿Borrar lo comprado?", confirmText: "Borrar", confirmVariant: "danger" })) {
      await attempt(deleteCompletedItems());
    }
  };

  const handleDeleteFavorite = async (favorite: FavoriteItem) => {
    const ok = await confirm(`«${favorite.name}» dejará de aparecer en frecuentes.`, {
      title: "¿Quitar de frecuentes?",
      confirmText: "Quitar",
      confirmVariant: "danger",
    });
    if (ok) await attempt(deleteFavorite(favorite.id));
  };

  const handleShare = async () => {
    const text =
      "🛒 Lista de la compra:\n\n" +
      allPending.map((i) => `- ${i.name}${i.quantity > 1 ? ` (x${i.quantity})` : ""}`).join("\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Lista de la compra", text });
      } else {
        await navigator.clipboard.writeText(text);
        toast("Lista copiada");
      }
    } catch (err) {
      // Closing the share menu also ends up here
      console.error("Error compartiendo:", err);
    }
  };

  const handleToggle = (item: ShoppingItem) => {
    // Still playing its animation: a second tap must not undo it by accident
    if (completingIds.has(item.id)) return;
    const save = () => updateItem(item.id, { completed: !item.completed });
    attempt(item.completed ? save() : complete(item.id, save));
  };

  const renderRow = (item: ShoppingItem, showCategory: boolean) => (
    <ShoppingItemRow
      key={item.id}
      item={item}
      showCategory={showCategory}
      isOpen={openItemId === item.id}
      onOpenChange={(open) => setOpenItemId(open ? item.id : null)}
      onToggle={() => handleToggle(item)}
      isCompleting={completingIds.has(item.id)}
      onQuantity={(q) => attempt(updateItem(item.id, { quantity: q }))}
      onDelete={() => handleDelete(item)}
    />
  );

  return (
    <PullToRefresh onRefresh={refresh} className="space-y-4 min-h-[80vh]">
      <ScreenHeader
        title="Lista de la compra"
        actions={allPending.length > 0 && <IconButton icon="share" label="Compartir lista pendiente" onClick={handleShare} />}
      />

      <form onSubmit={handleAdd} className="space-y-3">
        <div className="flex gap-2">
          <input
            ref={nameRef}
            type="text"
            aria-label="Producto"
            placeholder="Añadir producto"
            autoComplete="off"
            enterKeyHint="done"
            className={`flex-1 min-w-0 ${fieldClass}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" disabled={!typed || isAdding}>
            Añadir
          </Button>
        </div>

        {/* The rest of the fields, only when there is something to add */}
        {typed && (
          <div className="space-y-3 animate-fadeIn">
            {suggestions.length > 0 && (
              <ul aria-label="Sugerencias" className={LIST_CARD}>
                {suggestions.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => fillFrom(f)}
                      className="w-full min-h-11 px-3 flex items-center gap-2 text-left text-base text-content rounded-xl hover:bg-surface-muted"
                    >
                      <span aria-hidden="true">{shoppingCategory(f.category).icon}</span>
                      {f.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <select
                aria-label="Categoría"
                className={`flex-1 min-w-0 ${fieldClass}`}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {SHOPPING_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.icon} {c.label}
                  </option>
                ))}
              </select>
              <QuantityStepper value={quantity} onChange={setQuantity} />
            </div>
            <input
              type="text"
              aria-label="Nota (opcional)"
              placeholder="Nota (opcional), ej.: desnatada"
              className={`w-full ${fieldClass}`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        )}
      </form>

      {availableFavorites.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={showFavorites}
            onClick={() => setShowFavorites(!showFavorites)}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl text-base font-semibold text-accent"
          >
            <Icon name="forward" className={`w-4 h-4 transition-transform ${showFavorites ? "rotate-90" : ""}`} />
            Frecuentes ({availableFavorites.length})
          </button>
          {showFavorites && (
            <ul className="mt-1 flex flex-wrap gap-2 animate-fadeIn">
              {[...availableFavorites]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((f) => (
                  <li key={f.id} className="inline-flex items-center rounded-full border border-line bg-surface">
                    <button
                      type="button"
                      aria-label={`Añadir ${f.name} a la lista`}
                      onClick={() => attempt(addItem(f.name, f.category, f.last_quantity || 1))}
                      className="min-h-11 pl-3 inline-flex items-center gap-1.5 rounded-full text-sm font-semibold text-content"
                    >
                      <Icon name="plus" className="w-4 h-4 text-accent" />
                      {f.name}
                      {(f.last_quantity || 1) > 1 && <span className="text-content-muted">×{f.last_quantity}</span>}
                    </button>
                    <IconButton icon="close" label={`Quitar ${f.name} de frecuentes`} onClick={() => handleDeleteFavorite(f)} className="[&_svg]:w-4 [&_svg]:h-4" />
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {usedCategories.length > 1 && (
        <div role="group" aria-label="Filtrar por categoría" className="-mx-4 px-4 flex gap-2 overflow-x-auto scrollbar-hide py-1">
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")} className={chipClass(filter === "all")}>
            Todo
          </button>
          {usedCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={chipClass(filter === c.id)}
            >
              <span aria-hidden="true">{c.icon}</span>
              {c.label}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 &&
        (isLoading ? (
          <p className="py-10 text-center text-content-muted">Cargando lista…</p>
        ) : error ? (
          <EmptyState message="No se ha podido cargar la lista." action={<Button onClick={refresh}>Reintentar</Button>} />
        ) : (
          <EmptyState message="La lista está vacía." />
        ))}

      {items.length > 0 && (
        <section aria-labelledby="pending-heading" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id="pending-heading" className="text-lg font-bold text-content">
              {pendingCount === 0 ? "Todo comprado" : `${pendingCount} por comprar`}
            </h2>
            {pending.length > 1 && filter === "all" && (
              <button type="button" aria-pressed={isGrouped} onClick={() => setIsGrouped(!isGrouped)} className={chipClass(isGrouped)}>
                Por pasillos
              </button>
            )}
          </div>

          {isGrouped && filter === "all"
            ? usedCategories.map((c) => {
                const group = pending.filter((i) => shoppingCategory(i.category) === c);
                if (group.length === 0) return null;
                return (
                  <div key={c.id} className="pt-2">
                    <h3 className="mb-1.5 text-base font-semibold text-content">
                      <span aria-hidden="true">{c.icon}</span> {c.label}
                    </h3>
                    <ul className={LIST_CARD}>{group.map((i) => renderRow(i, false))}</ul>
                  </div>
                );
              })
            : pending.length > 0 && <ul className={LIST_CARD}>{pending.map((i) => renderRow(i, filter === "all"))}</ul>}
        </section>
      )}

      {bought.length > 0 && (
        <section aria-labelledby="bought-heading" className="space-y-2 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id="bought-heading" className="text-lg font-bold text-content">
              Comprado ({bought.length})
            </h2>
            <Button variant="text" onClick={handleDeleteBought} className="text-danger -mr-4">
              Borrar lo comprado
            </Button>
          </div>
          <ul className={LIST_CARD}>{bought.map((i) => renderRow(i, filter === "all"))}</ul>
        </section>
      )}
    </PullToRefresh>
  );
}

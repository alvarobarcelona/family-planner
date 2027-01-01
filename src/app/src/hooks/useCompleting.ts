import { useState } from "react";

/** How long a row stays in place after being marked, so that its animation is seen */
const HOLD_MS = 900;

/**
 * Rows just marked as done. They are saved at once, but stay in `completingIds`
 * until the animation ends, also when the server answers sooner. Each row has its own time.
 */
export function useCompleting<Id>() {
  const [completingIds, setCompletingIds] = useState<ReadonlySet<Id>>(new Set());

  const complete = async (id: Id, save: () => Promise<void>) => {
    if (completingIds.has(id)) return;
    setCompletingIds((prev) => new Set(prev).add(id));
    const hold = new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    try {
      await save();
      await hold;
    } finally {
      setCompletingIds((prev) => new Set([...prev].filter((other) => other !== id)));
    }
  };

  return { completingIds, complete };
}

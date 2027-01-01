import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/** Floating button that appears when the top of the page is out of view. */
export function BackToTop({ label }: { label: string }) {
  const topRef = useRef<HTMLDivElement>(null);
  const [isTopVisible, setIsTopVisible] = useState(true);

  useEffect(() => {
    if (!topRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setIsTopVisible(entry.isIntersecting));
    observer.observe(topRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={topRef} aria-hidden="true" className="absolute top-0 h-24 w-px pointer-events-none" />
      {!isTopVisible && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-24 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-4 md:right-8 z-30 min-h-11 pl-3 pr-4 inline-flex items-center gap-1.5 rounded-full bg-slate-800 text-white text-base font-semibold shadow-float hover:bg-slate-700 transition-colors"
        >
          <Icon name="up" className="w-5 h-5" />
          {label}
        </button>
      )}
    </>
  );
}

import { useState, useRef, useEffect, ReactNode } from "react";

interface PullToRefreshProps {
    /** Resolves to false if the data could not be refreshed */
    onRefresh: () => Promise<boolean>;
    children: ReactNode;
    className?: string;
}

export function PullToRefresh({ onRefresh, children, className = "" }: PullToRefreshProps) {
    const [pullDistance, setPullDistance] = useState(0);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [hasError, setHasError] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const startX = useRef(0);
    const startY = useRef(0);
    const isVertical = useRef(false); // direction already confirmed for this gesture
    const isPulling = useRef(false);

    const THRESHOLD = 80;
    const ERROR_DURATION_MS = 4000;
    const MAX_PULL = 120;
    const DIRECTION_SLOP = 10; // px before deciding if the gesture is vertical

    // True if the touch starts inside an inner list that is already scrolled down
    const isInsideScrolledList = (target: EventTarget) => {
        let el = target instanceof Element ? target : null;
        while (el && el !== containerRef.current) {
            if (el.scrollTop > 0) return true;
            el = el.parentElement;
        }
        return false;
    };

    useEffect(() => {
        if (!hasError) return;
        const timer = setTimeout(() => setHasError(false), ERROR_DURATION_MS);
        return () => clearTimeout(timer);
    }, [hasError]);

    const handleTouchStart = (e: React.TouchEvent) => {
        // Fallback to window scroll if container has no scroll logic
        const scrollTop = containerRef.current?.scrollTop || window.scrollY || 0;
        if (scrollTop <= 0 && !isRefreshing && e.touches.length === 1 && !isInsideScrolledList(e.target)) {
            startX.current = e.touches[0].clientX;
            isVertical.current = false;
            startY.current = e.touches[0].clientY;
            isPulling.current = true;
        } else {
            isPulling.current = false;
        }
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (!isPulling.current || isRefreshing) return;

        const currentY = e.touches[0].clientY;
        const diff = currentY - startY.current;

        if (!isVertical.current) {
            const diffX = Math.abs(e.touches[0].clientX - startX.current);
            if (Math.max(diffX, Math.abs(diff)) < DIRECTION_SLOP) return;
            if (diffX > Math.abs(diff)) {
                // Horizontal swipe (filters, calendar): not ours
                isPulling.current = false;
                return;
            }
            isVertical.current = true;
        }

        if (diff > 0) {
            // Prevent default scroll behavior if pulling down at top
            if (e.cancelable && diff < THRESHOLD) {
                // Optional: e.preventDefault() if standard scroll needs to be blocked, 
                // but often better to let it be natural unless strictly necessary.
            }

            // Add resistance
            const newDistance = Math.min(diff * 0.5, MAX_PULL);
            setPullDistance(newDistance);
        } else {
            setPullDistance(0);
        }
    };

    const handleTouchEnd = async () => {
        if (!isPulling.current || isRefreshing) return;
        isPulling.current = false;

        if (pullDistance > THRESHOLD) {
            setIsRefreshing(true);
            setPullDistance(THRESHOLD); // Snap to threshold
            setHasError(false);
            try {
                const ok = await onRefresh();
                setHasError(!ok);
            } catch (err) {
                console.error("Error refreshing", err);
                setHasError(true);
            } finally {
                setIsRefreshing(false);
                setPullDistance(0);
            }
        } else {
            setPullDistance(0); // Snap back
        }
    };

    const handleTouchCancel = () => {
        if (!isPulling.current) return;
        isPulling.current = false;
        setPullDistance(0);
    };

    return (
        <div
            ref={containerRef}
            className={`relative ${className}`}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
        >
            {/* Refresh Indicator */}
            <div
                className="absolute left-0 right-0 flex justify-center items-center pointer-events-none transition-transform duration-200 ease-out z-10"
                style={{
                    top: -40, // Start hidden above
                    transform: `translateY(${pullDistance}px)`,
                    opacity: pullDistance > 0 ? 1 : 0
                }}
            >
                <div className="bg-white rounded-full p-2 shadow-md border border-slate-100">
                    {isRefreshing ? (
                        <svg className="animate-spin h-5 w-5 text-indigo-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                    ) : (
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={2.5}
                            stroke="currentColor"
                            className="w-5 h-5 text-indigo-600 transition-transform duration-200"
                            style={{ transform: `rotate(${pullDistance > THRESHOLD ? 180 : 0}deg)` }}
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
                        </svg>
                    )}
                </div>
            </div>

            {hasError && (
                <div
                    role="alert"
                    className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] bg-red-50 text-red-700 border border-red-200 shadow-lg rounded-full px-4 py-2 text-sm font-medium text-center pointer-events-none"
                >
                    No se ha podido actualizar. Revisa tu conexión.
                </div>
            )}

            {children}
        </div>
    );
}

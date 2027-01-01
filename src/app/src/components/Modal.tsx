import { ReactNode, useId, useLayoutEffect, useRef } from "react";

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title?: string;
    children: ReactNode;
    footer?: ReactNode;
}

/**
 * Native <dialog>: the browser keeps the focus inside, blocks the page behind
 * and gives the focus back on close. Mark an element with data-autofocus to
 * focus it first; otherwise it is the first button.
 */
export function Modal({ isOpen, onClose, title, children, footer }: ModalProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();

    // Layout effect: close() must run before React removes the node, or the focus is lost
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (!isOpen || !dialog) return;

        const previousOverflow = document.body.style.overflow;
        dialog.showModal();
        dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
        document.body.style.overflow = "hidden"; // Prevent background scrolling

        return () => {
            dialog.close();
            document.body.style.overflow = previousOverflow;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={title ? titleId : undefined}
            onCancel={(e) => {
                e.preventDefault(); // Escape: React decides when to close
                onClose();
            }}
            onClick={(e) => {
                // The dialog has no padding, so a click on itself is a click on the backdrop
                if (e.target === e.currentTarget) onClose();
            }}
            className="m-auto w-[calc(100%-2rem)] max-w-sm max-h-[calc(100dvh-2rem)] bg-surface rounded-2xl shadow-float backdrop:bg-slate-900/40 backdrop:backdrop-blur-sm animate-slideUp"
        >
            <div className="p-6">
                {title && (
                    <h2 id={titleId} className="text-xl font-bold text-content mb-2">{title}</h2>
                )}

                <div className="text-content-muted mb-6">
                    {children}
                </div>

                {footer}
            </div>
        </dialog>
    );
}

import { createContext, useContext, useState, useCallback, ReactNode, useRef } from "react";
import { Button, type ButtonVariant } from "../components/Button";
import { Modal } from "../components/Modal";

interface ModalOptions {
    title?: string;
    confirmText?: string;
    cancelText?: string;
    confirmVariant?: 'primary' | 'danger';
}

interface ChoiceOption<T extends string> {
    value: T;
    label: string;
    variant?: ButtonVariant;
}

interface ModalContextValue {
    alert: (message: string, options?: ModalOptions) => Promise<void>;
    confirm: (message: string, options?: ModalOptions) => Promise<boolean | null>;
    /** Several options plus "Cancelar". Resolves to null if cancelled. */
    choose: <T extends string>(message: string, options: { title: string; options: ChoiceOption<T>[] }) => Promise<T | null>;
    /** Non-blocking message that disappears on its own. */
    toast: (message: string) => void;
}

const TOAST_DURATION_MS = 2500;

const ModalContext = createContext<ModalContextValue | undefined>(undefined);

export function ModalProvider({ children }: { children: ReactNode }) {
    const [isOpen, setIsOpen] = useState(false);
    const [content, setContent] = useState<{
        message: string;
        title?: string;
        type: "alert" | "confirm" | "choose";
        confirmText?: string;
        cancelText?: string;
        confirmVariant?: 'primary' | 'danger';
        options?: ChoiceOption<string>[];
    } | null>(null);

    // We store the resolve function of the current promise
    const resolveRef = useRef<((value: unknown) => void) | null>(null);

    const settle = useCallback((value: unknown) => {
        const resolve = resolveRef.current;
        resolveRef.current = null;
        setIsOpen(false);
        resolve?.(value);
    }, []);

    const open = useCallback((next: NonNullable<typeof content>, resolve: (value: unknown) => void) => {
        resolveRef.current?.(null); // Another modal was still open: dismiss it
        resolveRef.current = resolve;
        setContent(next);
        setIsOpen(true);
    }, []);

    const handleConfirm = () => settle(true);
    const handleCancel = () => settle(false);
    const handleDismiss = () => settle(null);

    const alert = useCallback((message: string, options?: ModalOptions) => {
        return new Promise<void>((resolve) => {
            open({
                message,
                title: options?.title || "Aviso",
                type: "alert",
                confirmText: options?.confirmText || "Entendido",
                confirmVariant: options?.confirmVariant
            }, () => resolve());
        });
    }, [open]);

    const confirm = useCallback((message: string, options?: ModalOptions) => {
        return new Promise<boolean | null>((resolve) => {
            open({
                message,
                title: options?.title || "Confirmar",
                type: "confirm",
                confirmText: options?.confirmText || "Aceptar",
                cancelText: options?.cancelText || "Cancelar",
                confirmVariant: options?.confirmVariant
            }, (value) => resolve(value as boolean | null));
        });
    }, [open]);

    const choose = useCallback(<T extends string>(message: string, { title, options }: { title: string; options: ChoiceOption<T>[] }) => {
        return new Promise<T | null>((resolve) => {
            open({ message, title, type: "choose", options }, (value) => resolve(value as T | null));
        });
    }, [open]);

    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [toastVisible, setToastVisible] = useState(false);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const toast = useCallback((message: string) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToastMessage(message);
        setToastVisible(true);
        toastTimerRef.current = setTimeout(() => setToastVisible(false), TOAST_DURATION_MS);
    }, []);

    return (
        <ModalContext.Provider value={{ alert, confirm, choose, toast }}>
            {children}

            {toastMessage && (
                <div
                    role="status"
                    aria-live="polite"
                    onClick={() => setToastVisible(false)}
                    className={`fixed left-1/2 -translate-x-1/2 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-[60] w-max max-w-[90%] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-base font-semibold shadow-lg transition-all duration-300 ${toastVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2 pointer-events-none"}`}
                >
                    {toastMessage}
                </div>
            )}

            {content && (
                <Modal
                    isOpen={isOpen}
                    onClose={() => {
                        // Background click behavior
                        if (content.type === 'alert') handleConfirm(); // Same as OK
                        else handleDismiss(); // Dismiss (null)
                    }}
                    title={content.title}
                    footer={content.type === "choose" ? (
                        <div className="flex flex-col gap-2">
                            {content.options?.map((option) => (
                                <Button key={option.value} variant={option.variant} onClick={() => settle(option.value)}>
                                    {option.label}
                                </Button>
                            ))}
                            <Button variant="text" data-autofocus onClick={handleDismiss}>Cancelar</Button>
                        </div>
                    ) : (
                        <div className="flex justify-end gap-3">
                            {content.type === "confirm" && (
                                <Button variant="text" onClick={handleCancel}>{content.cancelText}</Button>
                            )}
                            <Button variant={content.confirmVariant ?? "primary"} onClick={handleConfirm}>
                                {content.confirmText}
                            </Button>
                        </div>
                    )}
                >
                    <p className="text-base leading-relaxed whitespace-pre-line">{content.message}</p>
                </Modal>
            )}
        </ModalContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useModal() {
    const ctx = useContext(ModalContext);
    if (!ctx) throw new Error("useModal must be used within ModalProvider");
    return ctx;
}

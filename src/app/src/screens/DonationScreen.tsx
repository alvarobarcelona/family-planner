import { useState } from "react";
import { buildUrl } from "../api/tasksApi";
import { Button } from "../components/Button";
import { Modal } from "../components/Modal";

interface DonationScreenProps {
  onDismiss: () => void;
}

export function DonationScreen({ onDismiss }: DonationScreenProps) {
  const [isLoading, setIsLoading] = useState(false);

  const handleDismiss = async () => {
    if (isLoading) return;
    setIsLoading(true);
    try {
      const token = localStorage.getItem("auth_token");
      await fetch(buildUrl("/api/household/donation-prompt"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
    } catch (err) {
      console.error("Error setting donation prompt status:", err);
    } finally {
      setIsLoading(false);
      onDismiss();
    }
  };

  return (
    <Modal
      isOpen
      onClose={handleDismiss}
      title="¡Hola, familia! 👋"
      footer={
        <Button onClick={handleDismiss} disabled={isLoading} className="w-full">
          Siguiente mes / Ya lo hice
        </Button>
      }
    >
      <p className="text-base">
        Family Planner se mantiene gracias a vuestro apoyo. Una pequeña contribución nos ayuda a mantener viva la aplicación,
        pagar los servidores y seguir mejorando.
      </p>
      <div className="mt-4 p-4 rounded-xl bg-surface-muted text-center">
        <p className="text-sm font-semibold">Apoya con un Bizum</p>
        <p className="text-2xl font-bold text-content tracking-wide select-all">630 437 634</p>
        <p className="text-sm">
          Solo <strong>5 €</strong> por familia al mes ❤️
        </p>
      </div>
    </Modal>
  );
}

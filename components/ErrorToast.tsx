"use client";
import { X } from "lucide-react";

// Message d'erreur toujours visible : placé en bas d'une longue page, il passait inaperçu.
export default function ErrorToast({ message, onClose, onRetry }: { message: string; onClose: () => void; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="error-toast">
      <p>{message}</p>
      {onRetry && <button type="button" className="underline" onClick={onRetry}>Réessayer</button>}
      <button type="button" aria-label="Fermer le message" onClick={onClose}><X size={18} /></button>
    </div>
  );
}

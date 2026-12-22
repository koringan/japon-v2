"use client";
import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

// Fiche détaillée d'une envie. <dialog> natif : focus retenu dans la fiche, touche Échap, focus rendu à la fermeture.
export default function WishDialog({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // « Layout » : la fermeture doit avoir lieu avant le retrait de la page, sinon le focus n'est pas rendu à la carte.
  useLayoutEffect(() => {
    const d = ref.current;
    const page = document.documentElement;
    d?.showModal();
    page.classList.add("dialog-open");
    return () => { d?.close(); page.classList.remove("dialog-open"); };
  }, []);
  return (
    <dialog ref={ref} className="wish-dialog" aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="wish-sheet">
        <button type="button" className="wish-close" aria-label="Fermer" onClick={onClose}><X size={20} /></button>
        {children}
      </div>
    </dialog>
  );
}

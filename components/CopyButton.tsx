"use client";
import { useState } from "react";

// Copie avec confirmation. Si le navigateur refuse l'accès au presse-papiers, on le dit au lieu de ne rien faire.
export default function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"" | "ok" | "ko">("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("ok");
    } catch {
      setState("ko");
    }
    setTimeout(() => setState(""), 2500);
  }
  return (
    <>
      <button type="button" className="underline" onClick={copy}>Copier</button>
      <span role="status">{state === "ok" ? "Copié !" : state === "ko" ? "Copie refusée : sélectionne le lien" : ""}</span>
    </>
  );
}

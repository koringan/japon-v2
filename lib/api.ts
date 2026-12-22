import { supabase } from "@/lib/supabase";

// Appel d'une route /api/trips/[id]/… avec la session de l'utilisateur. Une réponse qui n'est pas du JSON (page d'erreur ou
// délai dépassé côté Vercel) donne un message lisible au lieu de « Unexpected token < ».
export async function apiPost<T>(tripId: string, path: string, body: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const res = await fetch(`/api/trips/${tripId}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok || out === null) {
    throw new Error(out?.error ?? (res.status === 504 ? "Le serveur a mis trop de temps à répondre. Réessaie dans un instant." : "Le serveur n'a pas pu répondre. Réessaie dans un instant."));
  }
  return out as T;
}

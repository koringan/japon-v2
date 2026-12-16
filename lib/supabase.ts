import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

const clean = (v?: string) => (v ?? "").trim().replace(/^["']|["']$/g, "");

// Tolère les erreurs de saisie courantes : espaces, guillemets, « / » final, ou identifiant de projet seul.
export function supabaseUrl() {
  let u = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (/^[a-z0-9]{20}$/.test(u)) u = `https://${u}.supabase.co`;
  return u.replace(/\/+$/, "");
}
export const supabaseKey = () => clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export function supabase() {
  if (!client) {
    const url = supabaseUrl();
    const key = supabaseKey();
    if (!/^https?:\/\//.test(url) || !key) {
      throw new Error("Configuration Supabase manquante ou invalide : vérifie les variables dans Vercel, redéploie, puis ouvre la page /diagnostic.");
    }
    client = createClient(url, key);
  }
  return client;
}

// Identité persistante sans mot de passe : session anonyme Supabase conservée par le navigateur.
export async function ensureSession() {
  const sb = supabase();
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  const { data: d, error } = await sb.auth.signInAnonymously();
  if (error || !d.session) throw error ?? new Error("Connexion impossible");
  return d.session;
}

const MESSAGES: Record<string, string> = {
  invitation_invalide: "Lien invalide, expiré ou révoqué.",
  voyage_complet: "Ce voyage a déjà atteint son nombre maximal de participants.",
  reserve_au_createur: "Action réservée au créateur du voyage.",
  trop_de_voyages: "Limite de 5 voyages atteinte.",
  recuperation_invalide: "Lien de reconnexion invalide, expiré ou déjà utilisé.",
  deja_membre: "Cet appareil est déjà un autre participant de ce voyage.",
};

export function friendlyError(message: string) {
  const key = Object.keys(MESSAGES).find((k) => message.includes(k));
  return key ? MESSAGES[key] : message;
}

export const input = "w-full rounded-xl border border-[#ead8d3] bg-white px-4 py-2.5 text-stone-900 placeholder:text-stone-500/70 focus:border-[#f4a9bd] focus:outline-none focus:ring-2 focus:ring-[#f4a9bd]/40";
export const button = "inline-flex items-center justify-center rounded-full bg-[#ffd0db] px-6 py-2.5 font-bold text-[#7b2742] transition hover:bg-[#ffc0cf] disabled:opacity-50";

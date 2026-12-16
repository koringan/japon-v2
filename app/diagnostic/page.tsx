"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, supabaseUrl, supabaseKey, ensureSession } from "@/lib/supabase";

type Row = { name: string; ok: boolean; detail?: string };

const TABLES = ["trips", "participants", "invitations", "activities", "votes", "comments", "itinerary_versions",
  "itinerary_days", "itinerary_items", "ai_history", "locations", "travel_legs"];
const ZERO = "00000000-0000-0000-0000-000000000000";

function keyRole(key: string) {
  try {
    return JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role as string;
  } catch {
    return null;
  }
}

export default function Diagnostic() {
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      const out: Row[] = [];
      const add = (name: string, ok: boolean, detail?: string) => {
        out.push({ name, ok, detail });
        setRows([...out]);
      };
      const url = supabaseUrl();
      const key = supabaseKey();
      const secret = key.startsWith("sb_secret_") || keyRole(key) === "service_role";
      add("URL Supabase", /^https?:\/\//.test(url), url || "NEXT_PUBLIC_SUPABASE_URL est vide : ajoute la variable dans Vercel, puis redéploie.");
      add("Clé publique Supabase", key.length > 20 && !secret,
        secret ? "ATTENTION : c'est une clé secrète. Mets la clé publique (anon ou publishable)." : key ? `${key.slice(0, 12)}… (${key.length} caractères)` : "NEXT_PUBLIC_SUPABASE_ANON_KEY est vide.");
      if (!/^https?:\/\//.test(url) || key.length <= 20 || secret) return setDone(true);

      try {
        const s = await ensureSession();
        add("Connexion anonyme", true, `identité ${s.user.id.slice(0, 8)}…`);
      } catch (e) {
        add("Connexion anonyme", false, (e as Error).message + " (active « Allow anonymous sign-ins » dans Supabase, ou vérifie la clé)");
        return setDone(true);
      }
      for (const t of TABLES) {
        const { error } = await supabase().from(t).select("*", { count: "exact", head: true });
        add(`Table ${t}`, !error, error?.message);
      }
      const fns: [string, Record<string, unknown>][] = [["ping", {}], ["is_member", { t: ZERO }], ["my_participant", { t: ZERO }]];
      for (const [fn, args] of fns) {
        const { error } = await supabase().rpc(fn, args);
        add(`Fonction ${fn}`, !error, error?.message);
      }
      try {
        const h = await (await fetch("/api/health")).json();
        add("IA : clé Gemini (serveur)", !!h.gemini_key, h.gemini_key ? undefined : "GEMINI_API_KEY absente dans Vercel (nécessaire pour l'IA uniquement).");
        add("IA : modèle Gemini (serveur)", !!h.gemini_model, h.gemini_model ?? "GEMINI_MODEL absent dans Vercel.");
      } catch {
        add("IA : configuration serveur", false, "/api/health injoignable");
      }
      setDone(true);
    })().catch((e) => {
      setRows((r) => [...r, { name: "Erreur inattendue", ok: false, detail: (e as Error).message }]);
      setDone(true);
    });
  }, []);

  const msgs = rows.filter((r) => !r.ok).map((r) => r.detail ?? "").join(" ");
  const hints = [
    /permission denied/i.test(msgs) && "Droits manquants : exécute le fichier 0006_grants.sql dans le SQL Editor de Supabase.",
    /could not find|does not exist/i.test(msgs) && "Une table ou une fonction manque : exécute les fichiers SQL 0001 à 0007, dans l'ordre.",
    /invalid api key/i.test(msgs) && "Clé refusée : recopie la clé publique du bon projet, sans espace ni guillemets, puis redéploie.",
  ].filter(Boolean) as string[];

  return (
    <div className="trip-layout">
    <main className="mk-center"><div className="mk-center-card mk-wide space-y-4">
      <h1>Diagnostic</h1>
      <ul className="space-y-1 text-sm">
        {rows.map((r, n) => (
          <li key={n} className={r.ok ? "" : "text-red-700"}>
            <strong>{r.ok ? "OK" : "ERREUR"}</strong> · {r.name}{r.detail && <span className="opacity-70"> : {r.detail}</span>}
          </li>
        ))}
      </ul>
      {!done && <p className="text-sm">Vérification en cours…</p>}
      {done && hints.length > 0 && (
        <section className="space-y-1 rounded-2xl border-2 border-red-700 bg-white p-4 text-sm">
          <h2 className="font-medium">À corriger</h2>
          {hints.map((h) => <p key={h}>{h}</p>)}
        </section>
      )}
      {done && rows.every((r) => r.ok) && <p className="text-sm">Tout est en ordre.</p>}
      <Link href="/" className="mk-back">← Retour à l&apos;accueil</Link>
    </div></main>
    </div>
  );
}

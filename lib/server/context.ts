import { createHash } from "crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AiError } from "@/lib/ai";
import { supabaseUrl, supabaseKey } from "@/lib/supabase";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
export const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v < 1440 ? v : null);

// Le client agit avec le jeton de l'utilisateur : les policies RLS s'appliquent, aucune clé service n'est utilisée.
export async function tripContext(req: Request, tripId: string) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!token) throw new HttpError(401, "Non authentifié.");
  const sb = createClient(supabaseUrl(), supabaseKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error } = await sb.auth.getUser(token);
  if (error || !u.user) throw new HttpError(401, "Session invalide.");
  const { data } = await sb.from("participants").select("id").eq("trip_id", tripId).eq("user_id", u.user.id).maybeSingle();
  if (!data) throw new HttpError(403, "Tu ne fais pas partie de ce voyage.");
  return { sb, me: data.id as string };
}

export async function quota(sb: SupabaseClient, tripId: string, kind: string, max: number) {
  const { error } = await sb.rpc("reserve_ai_quota", {
    p_trip_id: tripId,
    p_kind: kind,
    p_max: max,
  });
  if (error) {
    if (error.message.includes("quota_atteint")) {
      throw new HttpError(429, `Limite atteinte pour ce voyage : ${max} par 24 h.`);
    }
    console.error("reserve_ai_quota:", error.message);
    throw new HttpError(503, "Impossible de vérifier le quota IA. Réessaie dans un instant.");
  }
}

// Rend la réservation de quota quand l'appel échoue avant d'avoir produit un résultat (503 Gemini, timeout…).
// Si la migration 0010 n'est pas appliquée, l'échec est seulement journalisé : le comportement reste celui d'avant.
export async function withRefund<T>(sb: SupabaseClient, tripId: string, kind: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const { error } = await sb.rpc("refund_ai_quota", { p_trip_id: tripId, p_kind: kind });
    if (error) console.warn("refund_ai_quota:", error.message);
    throw e;
  }
}

export async function logAi(sb: SupabaseClient, row: { trip_id: string; participant_id: string; kind: string; input_hash: string; request?: unknown; response?: unknown }) {
  const { error } = await sb.from("ai_history").insert(row);
  if (error) console.error("ai_history:", error.message);
}

export async function respond(fn: () => Promise<unknown>) {
  try {
    return Response.json(await fn());
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof AiError) {
      const status = e.code === "quota" ? 429 : e.code === "timeout" ? 504 : e.code === "config" || e.code === "unavailable" ? 503 : 502;
      return Response.json({ error: e.message }, { status });
    }
    console.error(e);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

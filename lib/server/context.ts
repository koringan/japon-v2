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
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await sb.from("ai_history").select("id", { count: "exact", head: true })
    .eq("trip_id", tripId).eq("kind", kind).gte("created_at", since);
  if ((count ?? 0) >= max) throw new HttpError(429, `Limite atteinte pour ce voyage : ${max} par 24 h.`);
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
    if (e instanceof AiError) return Response.json({ error: e.message }, { status: e.code === "quota" ? 429 : 502 });
    console.error(e);
    return Response.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

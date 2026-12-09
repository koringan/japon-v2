// Test multi-utilisateurs des règles de sécurité et du temps réel : npm run test:smoke (lit .env.local).
// Crée un voyage « TEST automatique » à supprimer ensuite dans Supabase (Table Editor > trips).
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error("Renseigne .env.local d'abord.");
  process.exit(1);
}
const user = async () => {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInAnonymously();
  if (error) throw new Error("Connexion anonyme impossible : " + error.message + " (activer « Allow anonymous sign-ins »)");
  return c;
};
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "OK   " : "ÉCHEC"} ${name}${ok || !detail ? "" : " : " + detail}`);
  if (!ok) failed++;
};
const count = async (c, table, col, val) => ((await c.from(table).select("id").eq(col, val)).data ?? []).length;

const a = await user(), b = await user(), c = await user();
const t = await a.rpc("create_trip", { p_name: "TEST automatique", p_destination: "Japon", p_start: "2030-01-01", p_end: "2030-01-03", p_display_name: "Alice" });
check("Alice crée un voyage", !t.error, t.error?.message);
const trip = t.data;
check("Bob (non membre) ne voit pas le voyage", (await count(b, "trips", "id", trip)) === 0);
const inv = await a.rpc("create_invitation", { p_trip_id: trip, p_hours: 1 });
check("Alice crée une invitation", !inv.error, inv.error?.message);
check("Bob ne peut pas créer d'invitation", !!(await b.rpc("create_invitation", { p_trip_id: trip, p_hours: 1 })).error);
check("Un faux lien est refusé", !!(await c.rpc("join_trip", { p_token: "faux", p_display_name: "Eve" })).error);
const j = await b.rpc("join_trip", { p_token: inv.data, p_display_name: "Bob" });
check("Bob rejoint avec le lien", !j.error, j.error?.message);
check("Bob voit maintenant le voyage", (await count(b, "trips", "id", trip)) === 1);
check("Bob ne peut pas se donner le rôle créateur", !!(await b.from("participants").update({ role: "owner" }).eq("trip_id", trip)).error);

let got = false;
const ch = b.channel("smoke").on("postgres_changes", { event: "INSERT", schema: "public", table: "activities", filter: `trip_id=eq.${trip}` }, () => (got = true));
await Promise.race([new Promise((r) => ch.subscribe((s) => s === "SUBSCRIBED" && r())), new Promise((r) => setTimeout(r, 8000))]);
const act = await a.rpc("add_activity", { p_trip_id: trip, p_name: "Test temple", p_description: null, p_city: "Kyoto", p_place: null, p_category: "culture", p_duration_min: 60, p_budget_eur: 5, p_url: null, p_priority: "essential" });
check("Alice ajoute une envie", !act.error, act.error?.message);
for (let n = 0; n < 50 && !got; n++) await new Promise((r) => setTimeout(r, 100));
check("Bob reçoit l'envie en temps réel", got);
check("Bob ne peut pas modifier l'envie d'Alice", ((await b.from("activities").update({ name: "piraté" }).eq("id", act.data).select()).data ?? []).length === 0);
const bobId = (await b.from("participants").select("id").eq("trip_id", trip).eq("display_name", "Bob")).data?.[0]?.id;
const vote = await b.from("votes").upsert({ trip_id: trip, activity_id: act.data, participant_id: bobId, priority: "high" }, { onConflict: "activity_id,participant_id" });
check("Bob vote", !vote.error, vote.error?.message);
check("Eve (non membre) ne voit aucune envie", (await count(c, "activities", "trip_id", trip)) === 0);

const rec = await b.rpc("create_recovery_link", { p_trip_id: trip });
const d = await user();
const back = await d.rpc("recover_participant", { p_token: rec.data });
check("Reconnexion depuis un autre appareil", !back.error && back.data === trip, back.error?.message);
check("Le nouvel appareil voit le voyage", (await count(d, "trips", "id", trip)) === 1);
check("L'ancien appareil perd l'accès", (await count(b, "trips", "id", trip)) === 0);
check("Le lien de reconnexion est à usage unique", !!(await c.rpc("recover_participant", { p_token: rec.data })).error);
const rv = await a.from("invitations").update({ revoked_at: new Date().toISOString() }).eq("trip_id", trip);
check("Alice révoque l'invitation", !rv.error, rv.error?.message);
check("Un lien révoqué est refusé", !!(await c.rpc("join_trip", { p_token: inv.data, p_display_name: "Eve" })).error);

console.log(failed ? `\n${failed} test(s) en échec.` : "\nTout est OK. Supprime le voyage « TEST automatique » dans Supabase.");
process.exit(failed ? 1 : 0);

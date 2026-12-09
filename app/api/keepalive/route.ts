import { connection } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl, supabaseKey } from "@/lib/supabase";

// Appelée chaque jour par Vercel (vercel.json) : une requête à la base évite la mise en pause du projet Supabase gratuit.
export async function GET() {
  await connection(); // exécution à chaque appel, jamais figée au build
  const sb = createClient(supabaseUrl(), supabaseKey(), {
    auth: { persistSession: false },
  });
  const { error } = await sb.rpc("ping");
  return Response.json({ ok: !error }, { status: error ? 500 : 200 });
}

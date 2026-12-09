import { connection } from "next/server";

// Indique seulement si la configuration IA est présente côté serveur (aucun secret n'est renvoyé).
export async function GET() {
  await connection();
  return Response.json({ gemini_key: !!process.env.GEMINI_API_KEY, gemini_model: process.env.GEMINI_MODEL ?? null });
}

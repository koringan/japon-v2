// Couche IA interchangeable : seul ce fichier connaît Gemini. Utilisation côté serveur uniquement.
export type AiProvider = { generateJson<T>(system: string, prompt: string): Promise<T> };

export class AiError extends Error {
  constructor(public code: "quota" | "config" | "invalid", message: string) {
    super(message);
  }
}

export function getAi(): AiProvider {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new AiError("config", "GEMINI_API_KEY et GEMINI_MODEL doivent être définis côté serveur.");
  return {
    async generateJson<T>(system: string, prompt: string): Promise<T> {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(100_000),
      });
      if (res.status === 429) throw new AiError("quota", "Quota gratuit Gemini atteint, réessaie plus tard.");
      if (!res.ok) throw new AiError("invalid", `Erreur Gemini (${res.status}). Vérifie GEMINI_MODEL et la clé.`);
      const data = await res.json();
      const text: string = (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new AiError("invalid", "Réponse IA illisible, réessaie.");
      }
    },
  };
}

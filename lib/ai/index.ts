// Couche IA interchangeable : seul ce fichier connaît Gemini. Utilisation côté serveur uniquement.
export type AiProvider = { generateJson<T>(system: string, prompt: string): Promise<T> };

export class AiError extends Error {
  constructor(public code: "quota" | "config" | "invalid" | "timeout", message: string) {
    super(message);
    this.name = "AiError";
  }
}

export function getAi(): AiProvider {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new AiError("config", "Configuration Gemini absente : vérifie GEMINI_API_KEY et GEMINI_MODEL dans Vercel.");

  return {
    async generateJson<T>(system: string, prompt: string): Promise<T> {
      // Gemini 2.5 active le raisonnement approfondi par défaut (jusqu'à 8 192 tokens).
      // Un budget modéré suffit pour organiser un itinéraire et réduit sensiblement la latence.
      const generationConfig: Record<string, unknown> = {
        responseMimeType: "application/json",
        temperature: 0.4,
      };
      if (/^gemini-2\.5-/i.test(model)) {
        generationConfig.thinkingConfig = { thinkingBudget: 1024 };
      }

      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig,
          }),
          // Le timeout reste inférieur à maxDuration de la route de génération.
          signal: AbortSignal.timeout(90_000),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw new AiError("timeout", "Gemini met trop de temps à générer le programme. Réessaie dans un instant ; tes envies sont conservées.");
        }
        throw error;
      }

      if (res.status === 429) throw new AiError("quota", "Quota gratuit Gemini atteint, réessaie plus tard.");
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error("Gemini API error:", res.status, detail.slice(0, 1000));
        throw new AiError("invalid", `Erreur Gemini (${res.status}). Vérifie le modèle configuré et le quota de l'API.`);
      }

      const data = await res.json();
      const candidate = data.candidates?.[0];
      const text: string = (candidate?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
      if (!text) {
        console.error("Gemini returned no text:", candidate?.finishReason ?? "unknown");
        throw new AiError("invalid", "Gemini n'a pas renvoyé de programme exploitable. Réessaie.");
      }
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new AiError("invalid", "Réponse IA illisible, réessaie.");
      }
    },
  };
}

// Couche IA interchangeable : seul ce fichier connaît Gemini. Utilisation côté serveur uniquement.
export type AiProvider = { generateJson<T>(system: string, prompt: string): Promise<T> };

export class AiError extends Error {
  constructor(public code: "quota" | "config" | "invalid" | "timeout" | "unavailable", message: string) {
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
      // Paramètres volontairement compatibles entre générations Gemini.
      // Certains anciens noms de modèles sont désormais routés automatiquement vers de nouveaux modèles.
      const generationConfig = {
        responseMimeType: "application/json",
        temperature: 0.4,
      };

      // 500/502/503/504 = problème côté Google (modèle surchargé, indisponible un instant) : on réessaie.
      // Un modèle de secours (GEMINI_FALLBACK_MODEL, optionnel) prend le relais à la dernière tentative.
      const fallback = process.env.GEMINI_FALLBACK_MODEL;
      const attempts = [model, model, fallback && fallback !== model ? fallback : model];
      let res!: Response;
      for (let i = 0; i < attempts.length; i++) {
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${attempts[i]}:generateContent`, {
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
        if (![500, 502, 503, 504].includes(res.status) || i === attempts.length - 1) break;
        console.warn(`Gemini ${res.status} sur ${attempts[i]}, nouvelle tentative (${i + 1}/${attempts.length - 1})`);
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }

      if (res.status === 429) throw new AiError("quota", "Quota gratuit Gemini atteint, réessaie plus tard.");
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error("Gemini API error:", res.status, detail.slice(0, 1000));
        if ([500, 502, 503, 504].includes(res.status)) {
          throw new AiError("unavailable", "Gemini est surchargé ou indisponible en ce moment (côté Google). Réessaie dans une minute ; tes envies sont conservées.");
        }
        if (res.status === 404) {
          throw new AiError("config", "Modèle Gemini introuvable : vérifie le nom exact dans GEMINI_MODEL (Vercel).");
        }
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new AiError("config", `Gemini a refusé la requête (${res.status}) : vérifie GEMINI_API_KEY et GEMINI_MODEL dans Vercel.`);
        }
        throw new AiError("invalid", `Erreur Gemini (${res.status}). Réessaie ; si ça persiste, vérifie le modèle et le quota de l'API.`);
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

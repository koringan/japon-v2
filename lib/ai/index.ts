// Couche IA interchangeable : seul ce fichier connaît Gemini. Utilisation côté serveur uniquement.
// budgetMs : durée totale max (tous essais compris) ; par défaut 105 s, sous le maxDuration de 120 s des routes de génération.
export type AiProvider = { generateJson<T>(system: string, prompt: string, opts?: { budgetMs?: number }): Promise<T> };

export class AiError extends Error {
  constructor(public code: "quota" | "config" | "invalid" | "timeout" | "unavailable", message: string) {
    super(message);
    this.name = "AiError";
  }
}

const geminiMajor = (model: string) => Number(/gemini-(\d+)/.exec(model)?.[1] ?? 0);

function thinkingConfigFor(model: string): Record<string, unknown> | undefined {
  const m = /gemini-(\d+)(?:\.(\d+))?/.exec(model);
  if (!m) return undefined;
  const major = Number(m[1]), minor = Number(m[2] ?? 0);
  if (major >= 3) return { thinkingLevel: "low" };
  if (major === 2 && minor >= 5) return /pro/.test(model) ? { thinkingBudget: 128 } : { thinkingBudget: 0 };
  return undefined;
}

export function getAi(): AiProvider {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!key || !model) throw new AiError("config", "Configuration Gemini absente : vérifie GEMINI_API_KEY et GEMINI_MODEL dans Vercel.");

  return {
    async generateJson<T>(system: string, prompt: string, opts?: { budgetMs?: number }): Promise<T> {
      // Les modèles Gemini « réfléchissent » avant de répondre : sur un programme complet, cette réflexion peut à elle seule
      // dépasser le délai. On la limite (peu de réflexion suffit pour placer des activités). Le réglage dépend de la génération
      // du modèle ; si l'API le refuse (400), on réessaie sans. GEMINI_THINKING=default désactive ce réglage.
      const thinking = process.env.GEMINI_THINKING === "default" ? undefined : thinkingConfigFor(model);
      // Gemini 3+ : Google déconseille de modifier la température (1.0 par défaut ; plus bas, risque de boucles et de lenteur).
      const baseConfig: Record<string, unknown> = { responseMimeType: "application/json" };
      if (geminiMajor(model) < 3) baseConfig.temperature = 0.4;
      const started = Date.now();
      const deadline = started + (opts?.budgetMs ?? 105_000);
      let usedModel = model;

      // 500/502/503/504 = problème côté Google (modèle surchargé, indisponible un instant) : on réessaie.
      // Un modèle de secours (GEMINI_FALLBACK_MODEL, optionnel) prend le relais à la dernière tentative.
      const fallback = process.env.GEMINI_FALLBACK_MODEL;
      const attempts = [model, model, fallback && fallback !== model ? fallback : model];
      let res!: Response;
      let useThinking = !!thinking;
      for (let i = 0; i < attempts.length; i++) {
        usedModel = attempts[i];
        const generationConfig = useThinking ? { ...baseConfig, thinkingConfig: thinking } : baseConfig;
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${attempts[i]}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: system }] },
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig,
            }),
            signal: AbortSignal.timeout(Math.max(5_000, deadline - Date.now())),
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === "TimeoutError") {
            throw new AiError("timeout", "Gemini met trop de temps à générer le programme. Réessaie dans un instant ; tes envies sont conservées.");
          }
          throw error;
        }
        if (res.status === 400 && useThinking) {
          // Réglage de réflexion non supporté par ce modèle : même modèle, sans réglage.
          console.warn("Gemini 400 avec thinkingConfig, nouvelle tentative sans :", (await res.clone().text().catch(() => "")).slice(0, 300));
          useThinking = false;
          i--;
          continue;
        }
        if (![500, 502, 503, 504].includes(res.status) || i === attempts.length - 1 || Date.now() > deadline - 20_000) break;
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
      // Trace pour diagnostiquer la lenteur : durée, et jetons de réflexion (si élevés, la réflexion est la cause).
      const u = data.usageMetadata ?? {};
      console.info(`Gemini ${usedModel} ok en ${Date.now() - started} ms (réflexion: ${thinking && useThinking ? "limitée" : "par défaut"}, jetons réflexion: ${u.thoughtsTokenCount ?? "?"}, sortie: ${u.candidatesTokenCount ?? "?"})`);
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

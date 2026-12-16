# Japan Trip Planner

Application privée de préparation collaborative d'un voyage au Japon.

## Fonctionnalités

- Création d'un voyage et invitations de participants.
- Ajout d'envies, votes et commentaires.
- Carte des lieux et géolocalisation.
- Génération d'un programme versionné avec Gemini.
- Assistant IA en mode validation : aucune modification n'est appliquée sans action explicite.
- Synchronisation collaborative avec Supabase Realtime.

## Stack

- Next.js, React, TypeScript et Tailwind CSS.
- Supabase Auth, Postgres, RLS et Realtime.
- Gemini pour l'assistant et la génération de programme.
- MapLibre et OpenStreetMap pour la carte ; Google Maps, Places (photos, « À proximité ») en option si des clés Google sont configurées (voir `TUTO.md`, section 9).

## Configuration locale

1. Installer Node.js 22 et les dépendances : `npm ci`.
2. Créer `.env.local` avec `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` et `GEMINI_MODEL`. Facultatif : `GOOGLE_MAPS_API_KEY` (serveur, Places API New), `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (navigateur, Maps JavaScript API), `NEXT_PUBLIC_GOOGLE_MAP_ID`, `GOOGLE_PLACES_DAILY_UNITS`.
3. Appliquer les migrations de `supabase/migrations` dans l'ordre.
4. Lancer `npm run dev`.

## Vérifications

- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`
- `npm run test:smoke` (nécessite un projet Supabase configuré et les connexions anonymes activées).

GitHub Actions exécute TypeScript, ESLint et le build sur les PR et les pushes sur `main`.

## Déploiement

Déploiement prévu sur Vercel. Configurer les variables d'environnement dans Vercel et appliquer les migrations SQL dans Supabase avant d'utiliser les fonctionnalités correspondantes.

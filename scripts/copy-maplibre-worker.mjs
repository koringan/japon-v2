// MapLibre charge son « worker » à part. Turbopack ne sait pas en retrouver l'adresse : sans cette copie, le worker ne démarre
// pas et le tracé du trajet du jour ne s'affiche jamais. Lancé avant « dev » et « build » (voir package.json).
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/maplibre", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/maplibre/${f}`);

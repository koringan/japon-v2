// Test des calculs de la carte : npm run test:map
import assert from "node:assert/strict";
import { arc, betterOrder, distanceLabel, forgottenNear, meters, midpoint, pathMeters } from "../lib/mapPlan.ts";

const p = (km) => ({ lat: 35, lon: 135 + km / 91.1 }); // points alignés d'ouest en est, en km
const s = (km, fixed = false) => ({ at: p(km), fixed });
assert.ok(Math.abs(meters(p(0), p(10)) - 10000) < 60, "distance");
assert.equal(pathMeters([p(1)]), 0);
assert.equal(distanceLabel(4), "10 m");
assert.equal(distanceLabel(643), "640 m");
assert.equal(distanceLabel(4230), "4,2 km");

const zigzag = betterOrder([s(0), s(10), s(1), s(11)]);
assert.ok(zigzag && zigzag.after < 11100 && zigzag.before > 27000, "allers-retours détectés");
assert.equal(betterOrder([s(0), s(5), s(10)]), null, "déjà dans le bon ordre");
assert.equal(betterOrder([s(0), s(1), s(0.5)]), null, "gain trop faible pour déranger");
const lunch = betterOrder([s(0), s(10), s(9, true), s(1), s(11)]);
assert.ok(lunch && lunch.order[2] === 2, "le repas garde sa place");
assert.deepEqual([...lunch.order].sort(), [0, 1, 2, 3, 4], "aucune étape perdue ni doublée");
const unknown = betterOrder([s(0), { fixed: false }, s(10), s(1), s(11)]);
assert.equal(unknown?.order[1], 1, "une étape sans position ne bouge pas");
assert.equal(betterOrder([s(0), s(10, true), s(1, true), s(11, true)]), null, "rien à déplacer");

const pos = { a: p(1), b: p(9.4), c: p(50) };
const near = forgottenNear([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "sans" }], [{ ref: "x", at: p(0) }, { ref: "y", at: p(9) }], (id) => pos[id]);
assert.deepEqual(near.map((n) => [n.wish.id, n.near]), [["b", "y"], ["a", "x"]], "triées par distance, trop loin écartées");
assert.deepEqual(forgottenNear([{ id: "a" }], [], (id) => pos[id]), []);
const c = arc(p(0), p(10));
assert.ok(meters(c[0], p(0)) < 1 && meters(c.at(-1), p(10)) < 1, "l'arc relie bien les deux lieux");
assert.ok(pathMeters(c) > 10000 && pathMeters(c) < 11500, "arc légèrement bombé");
assert.ok(c[14].lat * 1 !== arc(p(10), p(0))[14].lat, "aller et retour séparés");
assert.ok(meters(midpoint([p(0), p(2), p(10)]), p(5)) < 5, "milieu en distance, pas en nombre de points");
assert.ok(meters(midpoint([p(3), p(3)]), p(3)) < 1, "lieux confondus");
console.log("OK : calculs de la carte (20 cas)");

// Test de la fusion « actualiser le programme » : npm run test:merge
import assert from "node:assert/strict";
import { fillDates, mergePlacements, mergeSameDates } from "../lib/server/merge.ts";

const item = (activity_id, title, slot) => ({ slot, activity_id, title, duration_min: 60, duration_source: "user", budget_eur: null, notes: null });
const base = [{ date: "2027-04-01", city: "Tokyo", notes: "arrivée", items: [item("a1", "Senso-ji", "matin"), item(null, "Déjeuner", "midi")] }];
const snapshot = JSON.stringify(base);
const dates = ["2027-04-01", "2027-04-02", "2027-04-03"];
const todo = [{ id: "b1", name: "Skytree", city: "Tokyo", duration_min: 120 }, { id: "b2", name: "Mont Fuji", city: "Kawaguchiko" }];

// 1. placements valides : ajout dans un jour existant et création d'un nouveau jour
let r = mergePlacements(base, [{ activity_id: "b1", date: "2027-04-01", slot: "apres_midi" }, { activity_id: "b2", date: "2027-04-03", slot: "matin", notes: "tôt" }], todo, dates);
assert.equal(r.added, 2);
assert.equal(r.days.length, 2);
assert.deepEqual(r.days[0].items.slice(0, 2), base[0].items, "les éléments existants restent identiques et dans le même ordre");
assert.equal(r.days[0].items[2].title, "Skytree");
assert.equal(r.days[1].date, "2027-04-03");
assert.equal(r.days[1].items[0].duration_source, "estimated");
assert.equal(r.remaining.length, 0);
assert.equal(JSON.stringify(base), snapshot, "le programme d'origine n'est pas modifié");

// 2. refus des placements invalides
r = mergePlacements(base, [
  { activity_id: "a1", date: "2027-04-02", slot: "matin" },     // déjà programmée : pas dans la liste à placer
  { activity_id: "b1", date: "2030-01-01", slot: "matin" },     // date hors voyage
  { activity_id: "b1", date: "2027-04-02", slot: "minuit" },    // créneau inconnu
  { activity_id: "zzz", date: "2027-04-02", slot: "soir" },     // envie inconnue
], todo, dates);
assert.equal(r.added, 0);
assert.equal(r.remaining.length, 2);

// 3. une envie n'est placée qu'une fois ; limite par jour
r = mergePlacements(base, [{ activity_id: "b1", date: "2027-04-02", slot: "matin" }, { activity_id: "b1", date: "2027-04-03", slot: "matin" }], todo, dates);
assert.equal(r.added, 1);
r = mergePlacements(base, [{ activity_id: "b1", date: "2027-04-01", slot: "soir" }], todo, dates, 2);
assert.equal(r.added, 0, "journée pleine : pas d'ajout");

// 4. une date renvoyée deux fois est regroupée, sans modifier l'entrée
const twice = [{ date: "2027-04-02", items: [1] }, { date: "2027-04-01", items: [2] }, { date: "2027-04-02", items: [3] }];
assert.deepEqual(mergeSameDates(twice), [{ date: "2027-04-01", items: [2] }, { date: "2027-04-02", items: [1, 3] }]);
assert.deepEqual(twice[0].items, [1]);

// 5. une date oubliée devient une journée libre
assert.deepEqual(fillDates([{ date: "2027-04-02", items: [1] }], dates, (date) => ({ date, items: [] })).map((d) => [d.date, d.items.length]),
  [["2027-04-01", 0], ["2027-04-02", 1], ["2027-04-03", 0]]);
console.log("OK : fusion du programme (5 scénarios)");

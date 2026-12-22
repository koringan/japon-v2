// Test du mode « Aujourd'hui » : npm run test:today
import assert from "node:assert/strict";
import { isoToday, nextStep, slotAt, stepKey } from "../lib/today.ts";

const at = (h, m = 0) => new Date(2027, 3, 3, h, m);
assert.equal(isoToday(at(0, 1)), "2027-04-03");
assert.equal(isoToday(at(23, 59)), "2027-04-03");
assert.deepEqual([at(8), at(11, 30), at(14), at(18)].map(slotAt), ["matin", "midi", "apres_midi", "soir"]);

const d = "2027-04-03";
const steps = [{ slot: "soir", activity_id: null, title: "Dîner" }, { slot: "matin", activity_id: "a", title: "Temple" }, { slot: "matin", activity_id: "b", title: "Jardin" }];
assert.equal(nextStep(steps, d, "matin", [])?.title, "Temple", "ordre des créneaux, pas de la liste");
assert.equal(nextStep(steps, d, "matin", [stepKey(d, steps[1])])?.title, "Jardin", "une étape cochée fait avancer");
assert.equal(nextStep(steps, d, "apres_midi", [])?.title, "Dîner", "le matin est passé");
assert.equal(nextStep(steps, d, "soir", [stepKey(d, steps[0])]), null, "journée finie");
assert.equal(nextStep(steps, d, "matin", [stepKey("2027-04-02", steps[1])])?.title, "Temple", "coché un autre jour");
console.log("OK : mode Aujourd'hui (7 cas)");

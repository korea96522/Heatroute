const assert = require("assert");
const C = require("./core.js");
const city = C.makeCity();
assert.strictEqual(city.cells.length, C.W * C.H);
assert.ok(city.cells.some(c => c.building > 0) && city.cells.some(c => c.tree) && city.cells.some(c => c.park));

// sun: hotter and higher at 14:00 than 08:00
assert.ok(C.sunAt(14).airTemp > C.sunAt(8).airTemp);
assert.ok(C.sunAt(13).elevation > C.sunAt(8).elevation);

// shade moves: morning vs evening shade maps differ substantially
const m = C.shadeMap(city, 9).shade, e = C.shadeMap(city, 17).shade;
let diff = 0; for (let i = 0; i < m.length; i++) if (Math.abs(m[i] - e[i]) > 0.3) diff++;
assert.ok(diff > 200, "shade should move, diff=" + diff);

// routing: coolest route cuts exposure vs shortest at 14:00 for a senior
const start = { x: 2, y: 35 }, goal = { x: 53, y: 0 };
assert.ok(!city.at(start.x, start.y).building && !city.at(goal.x, goal.y).building);
const p = C.plan(city, 14, start, goal, "senior");
assert.ok(p.shortest.path && p.coolest.path, "both routes found");
for (const r of [p.shortest, p.coolest])
  for (const pt of r.path) assert.ok(!city.at(pt.x, pt.y).building, "route avoids buildings");
console.log("shortest", p.shortest.stats);
console.log("coolest ", p.coolest.stats);
assert.ok(p.coolest.stats.exposure < p.shortest.stats.exposure, "coolest reduces exposure");
assert.ok(p.coolest.stats.sunMinutes < p.shortest.stats.sunMinutes, "coolest reduces sun time");
assert.ok(p.coolest.stats.shadePct > p.shortest.stats.shadePct);

// profile sensitivity: asthma weight >= adult detour willingness (exposure no worse)
const a = C.plan(city, 14, start, goal, "adult"), s = C.plan(city, 14, start, goal, "asthma");
assert.ok(s.coolest.stats.shadePct >= a.coolest.stats.shadePct - 2);

// unreachable goal inside a building returns null, no crash
const b = city.cells.find(c => c.building > 0);
assert.strictEqual(C.route(city, p.heat, start, { x: b.x, y: b.y }, 2), null);

console.log("ALL TESTS PASS");

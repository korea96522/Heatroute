// HeatRoute core: deterministic city, moving shade, heat-aware A* routing.
// Works in browser (window.HeatCore) and Node (module.exports) for tests.
(function (root) {
  "use strict";
  const W = 56, H = 36, CELL_M = 12; // grid cells, metres per cell

  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  // City: building blocks separated by streets, a park, tree-lined avenues.
  function makeCity(seed = 20261211) {
    const rand = rng(seed);
    const cells = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      cells.push({ x, y, building: 0, tree: false, park: false, water: false });
    const at = (x, y) => cells[y * W + x];
    // park (west-centre) and a small plaza pond (east)
    for (let y = 12; y < 25; y++) for (let x = 6; x < 17; x++) { at(x, y).park = true; if (rand() < 0.42) at(x, y).tree = true; }
    for (let y = 24; y < 29; y++) for (let x = 44; x < 50; x++) at(x, y).water = true;
    // building blocks: 5x4 blocks with 2-cell streets
    for (let by = 1; by < H - 4; by += 6) for (let bx = 1; bx < W - 5; bx += 7) {
      if (rand() < 0.14) continue; // empty lot / plaza
      const hgt = 1 + Math.floor(rand() * 5); // storeys-ish height units
      for (let y = by; y < by + 4; y++) for (let x = bx; x < bx + 5; x++) {
        const c = at(x, y);
        if (!c.park && !c.water) c.building = hgt;
      }
    }
    // street trees along some avenues
    for (const c of cells) {
      if (!c.building && !c.water && !c.tree) {
        const avenue = c.x % 7 === 6 || c.y % 6 === 5;
        if (avenue && rand() < 0.20) c.tree = true;
        else if (rand() < 0.02) c.tree = true;
      }
    }
    return { W, H, cells, at };
  }

  // Sun position for an hour (7..19): azimuth sweeps east->west, elevation peaks 13:00.
  function sunAt(hour) {
    const t = (hour - 7) / 12; // 0..1
    const azimuth = Math.PI * (0.08 + 0.84 * t); // direction TO the sun, screen coords
    const elevation = Math.max(0.12, Math.sin(Math.PI * Math.min(1, Math.max(0, (hour - 6) / 13))));
    const airTemp = 27 + 9 * Math.sin(Math.PI * Math.min(1, Math.max(0, (hour - 8) / 11))); // 27..36C
    return { azimuth, elevation, airTemp };
  }

  // Shade map: buildings cast shadows away from the sun; trees shade a small disc.
  function shadeMap(city, hour) {
    const sun = sunAt(hour);
    const shade = new Float32Array(W * H); // 0 = full sun, 1 = deep shade
    const dx = -Math.cos(sun.azimuth), dy = Math.sin(sun.azimuth) * 0.85; // shadow direction
    for (const c of city.cells) {
      if (!c.building) continue;
      const len = Math.min(11, (c.building * 1.15) / Math.max(0.22, sun.elevation));
      for (let d = 1; d <= len; d++) {
        const x = Math.round(c.x + dx * d), y = Math.round(c.y + dy * d);
        if (x < 0 || y < 0 || x >= W || y >= H) break;
        const s = 0.92 * (1 - d / (len + 2));
        const i = y * W + x;
        if (s > shade[i]) shade[i] = s;
      }
    }
    for (const c of city.cells) {
      if (!c.tree) continue;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const x = c.x + ox, y = c.y + oy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x;
        shade[i] = Math.max(shade[i], ox === 0 && oy === 0 ? 0.95 : 0.62);
      }
    }
    return { shade, sun };
  }

  // Feels-like temperature per walkable cell.
  function heatMap(city, hour) {
    const { shade, sun } = shadeMap(city, hour);
    const heat = new Float32Array(W * H);
    for (const c of city.cells) {
      const i = c.y * W + c.x;
      let t = sun.airTemp + 7.5 * sun.elevation * (1 - shade[i]); // radiant load
      if (c.park) t -= 1.6;
      if (c.water) t -= 2.4;
      if (c.tree) t -= 0.8;
      heat[i] = t;
    }
    return { heat, shade, sun };
  }

  const PROFILES = {
    adult:  { label: "Adult", heatWeight: 2.2, speed: 80 },
    senior: { label: "Senior (65+)", heatWeight: 5.0, speed: 58 },
    child:  { label: "Child", heatWeight: 4.2, speed: 66 },
    asthma: { label: "Asthma / heat-sensitive", heatWeight: 6.5, speed: 70 },
  };

  // A* where step cost = distance * (1 + heatWeight * normalised excess heat).
  function route(city, heat, start, goal, heatWeight) {
    const open = new Map(), came = new Map(), g = new Map();
    const key = (x, y) => y * W + x;
    const h = (x, y) => Math.hypot(x - goal.x, y - goal.y);
    const sk = key(start.x, start.y);
    g.set(sk, 0); open.set(sk, h(start.x, start.y));
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    let guard = 0;
    while (open.size && guard++ < 60000) {
      let cur = null, best = Infinity;
      for (const [k, f] of open) if (f < best) { best = f; cur = k; }
      open.delete(cur);
      const cx = cur % W, cy = Math.floor(cur / W);
      if (cx === goal.x && cy === goal.y) {
        const path = []; let k = cur;
        while (k !== undefined) { path.push({ x: k % W, y: Math.floor(k / W) }); k = came.get(k); }
        return path.reverse();
      }
      for (const [ox, oy] of dirs) {
        const x = cx + ox, y = cy + oy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const cell = city.at(x, y);
        if (cell.building || cell.water) continue;
        if (ox && oy && (city.at(cx + ox, cy).building || city.at(cx, cy + oy).building)) continue;
        const dist = Math.hypot(ox, oy);
        const excess = Math.max(0, heat[y * W + x] - 30) / 12; // 0..~1
        const cost = dist * (1 + heatWeight * excess * excess);
        const k = key(x, y), ng = g.get(cur) + cost;
        if (ng < (g.get(k) ?? Infinity)) {
          g.set(k, ng); came.set(k, cur);
          open.set(k, ng + h(x, y));
        }
      }
    }
    return null;
  }

  function stats(path, heat, shade, profile) {
    if (!path || path.length < 2) return null;
    let metres = 0, sunMin = 0, exposure = 0, maxHeat = -Infinity, shadeCells = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const d = Math.hypot(b.x - a.x, b.y - a.y) * CELL_M;
      metres += d;
      const idx = b.y * W + b.x;
      const mins = d / profile.speed;
      if (shade[idx] < 0.4) sunMin += mins; else shadeCells++;
      exposure += Math.max(0, heat[idx] - 30) * mins; // degree-minutes above 30C
      maxHeat = Math.max(maxHeat, heat[idx]);
    }
    return {
      metres: Math.round(metres),
      minutes: +(metres / profile.speed).toFixed(1),
      sunMinutes: +sunMin.toFixed(1),
      exposure: Math.round(exposure),
      maxFeels: +maxHeat.toFixed(1),
      shadePct: Math.round(100 * shadeCells / (path.length - 1)),
    };
  }

  function plan(city, hour, start, goal, profileKey) {
    const profile = PROFILES[profileKey] || PROFILES.adult;
    const { heat, shade, sun } = heatMap(city, hour);
    const shortest = route(city, heat, start, goal, 0);
    const coolest = route(city, heat, start, goal, profile.heatWeight);
    return {
      sun, heat, shade,
      shortest: { path: shortest, stats: stats(shortest, heat, shade, profile) },
      coolest: { path: coolest, stats: stats(coolest, heat, shade, profile) },
    };
  }

  const api = { W, H, CELL_M, makeCity, sunAt, shadeMap, heatMap, route, stats, plan, PROFILES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HeatCore = api;
})(typeof window !== "undefined" ? window : globalThis);

// Movement regression: run → jump → land with CS2 stamina, bhop chain, tagging, counter-strafe stop time.
import { Agent, moveAgent, PHYS } from '../src/game/agent';
import { UNITS } from '../src/data/weapons';
const floor = { x0: -1e4, y0: -1, z0: -1e4, x1: 1e4, y1: 0, z1: 1e4 };
const world: any = { query: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: any[] = []) => { out.length = 0; if (y0 < 0 && y1 > -1) out.push(floor); return out; }, floorH: () => 0, cell: () => null, cellAt: () => [0, 0] };
const look: any = { id: 'V01' };
const mk = () => { const a = new Agent('t', 'CT', 0, true, look); a.alive = true; a.pos.set(0, 0, 0); a.onGround = true; a.wasOnGround = true; return a; };
const dt = 1 / 64, max = 250 * UNITS, u = (v: number) => (v / UNITS).toFixed(0);
const out: string[] = [];
{ // reach full speed, single jump, landing
  const a = mk(); for (let i = 0; i < 128; i++) moveAgent(world, a, 1, 0, max, false, dt);
  out.push(`run speed ${u(a.speed2D())} u/s`);
  moveAgent(world, a, 1, 0, max, true, dt); let t = 0, landT = -1, minAfter = 1e9, apex = 0;
  for (let i = 0; i < 160; i++) { const r = moveAgent(world, a, 1, 0, max, false, dt); t += dt; apex = Math.max(apex, a.pos.y); if (r.landed && landT < 0) { landT = t; out.push(`landed after ${t.toFixed(2)}s, speed ${u(a.speed2D())}, stamina ${a.stamina.toFixed(1)}, apex ${(apex / UNITS).toFixed(1)} u`); } if (landT > 0 && t - landT < 0.5) minAfter = Math.min(minAfter, a.speed2D()); }
  out.push(`min speed within 0.5s after landing ${u(minAfter)} u/s, back to ${u(a.speed2D())}`);
}
{ // bhop chain: jump on the landing tick, 5 times
  const a = mk(); for (let i = 0; i < 128; i++) moveAgent(world, a, 1, 0, max, false, dt);
  const sp: string[] = []; let jumpNext = true;
  for (let i = 0; i < 64 * 5; i++) { const r = moveAgent(world, a, 1, 0, max, jumpNext && a.onGround, dt); jumpNext = true; if (r.landed) sp.push(`${u(a.speed2D())}/${(a.stamina).toFixed(0)}`); }
  out.push(`bhop landings speed/stamina: ${sp.join(' ')}`);
}
{ // counter-strafe: full speed right, then press left until stopped
  const a = mk(); for (let i = 0; i < 128; i++) moveAgent(world, a, 0, 1, max, false, dt);
  let t = 0; while (a.speed2D() > 0.34 * max && t < 1) { moveAgent(world, a, 0, -1, max, false, dt); t += dt; }
  let t2 = 0; const b = mk(); for (let i = 0; i < 128; i++) moveAgent(world, b, 0, 1, max, false, dt); while (b.speed2D() > 0.34 * max && t2 < 1) { moveAgent(world, b, 0, 0, max, false, dt); t2 += dt; }
  out.push(`accurate (<34%) after counter-strafe ${(t * 1000).toFixed(0)} ms, after just releasing ${(t2 * 1000).toFixed(0)} ms`);
}
{ // tagging
  const a = mk(); for (let i = 0; i < 128; i++) moveAgent(world, a, 1, 0, max, false, dt);
  a.velMod = PHYS.tagMin; for (let i = 0; i < 16; i++) moveAgent(world, a, 1, 0, max, false, dt);
  out.push(`speed 0.25s after being tagged ${u(a.speed2D())} u/s (velMod ${a.velMod.toFixed(2)})`);
}
console.log(out.join('\n'));

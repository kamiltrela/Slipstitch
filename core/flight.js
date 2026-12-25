// Needle flight model: pure numbers, shared by the game and the headless autopilot.
export const FLIGHT = { cruise: 14, boost: 25, brake: 7.5, yawRate: 1.9, pitchRate: 1.7, maxPitch: 1.4, respond: 7, aimRespond: 20, accel: 3.2, arena: 75, floor: -41,
  threadStep: 0.5, closeRadius: 3.4, armDistance: 9 };

/** pos [x,y,z]; dir [x,y,z] need not be unit. */
export function createFlight(pos, dir) {
  const l = Math.hypot(...dir) || 1;
  return { p: [...pos], yaw: Math.atan2(dir[0], dir[2]), pitch: Math.asin(dir[1] / l), ry: 0, rp: 0, speed: FLIGHT.cruise };
}
export function forward(s) {
  const c = Math.cos(s.pitch);
  return [Math.sin(s.yaw) * c, Math.sin(s.pitch), Math.cos(s.yaw) * c];
}
/** input: x (+ = steer right on screen), y (+ = climb), both -1..1; boost, brake booleans. Mutates s.
 *  With input.aim = [yaw, pitch] (the mouse) the needle turns straight to that heading instead. */
export function stepFlight(s, input, dt) {
  const F = FLIGHT, k = 1 - Math.exp(-F.respond * dt);
  const clamp = v => Math.max(-1, Math.min(1, v || 0));
  if (input.aim) {
    const a = 1 - Math.exp(-F.aimRespond * dt), dy = input.aim[0] - s.yaw;
    const least = -F.maxPitch * Math.min(1, Math.max(0, (s.p[1] - F.floor) / 5)); // no diving into the quilt
    const turn = Math.atan2(Math.sin(dy), Math.cos(dy)) * a, climb = (Math.max(least, Math.min(F.maxPitch, input.aim[1])) - s.pitch) * a;
    s.yaw += turn; s.pitch += climb;
    // the rates only bank the needle here, and hand over smoothly if the keys take the wheel
    s.ry += (Math.max(-F.yawRate, Math.min(F.yawRate, turn / dt)) - s.ry) * k;
    s.rp += (Math.max(-F.pitchRate, Math.min(F.pitchRate, climb / dt)) - s.rp) * k;
  } else {
    s.ry += (-clamp(input.x) * F.yawRate - s.ry) * k;
    s.rp += (clamp(input.y) * F.pitchRate - s.rp) * k;
    s.yaw += s.ry * dt;
    s.pitch = Math.max(-F.maxPitch, Math.min(F.maxPitch, s.pitch + s.rp * dt));
  }
  const want = input.brake ? F.brake : input.boost ? F.boost : F.cruise;
  s.speed += (want - s.speed) * (1 - Math.exp(-F.accel * dt));
  const f = forward(s);
  for (let i = 0; i < 3; i++) s.p[i] += f[i] * s.speed * dt;
  const low = F.floor + 5 - s.p[1]; // the quilt is springy: level out, never dive through
  if (low > 0 && s.pitch < .05) s.pitch += (.05 - s.pitch) * Math.min(1, low * 1.6 * dt);
  if (s.p[1] < F.floor) s.p[1] = F.floor;
  const r = Math.hypot(...s.p); // soft arena wall
  if (r > F.arena) for (let i = 0; i < 3; i++) s.p[i] *= F.arena / r;
  return s;
}

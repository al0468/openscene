import type { Scene } from "./scene.js";

/**
 * Runs events in time order, whatever order you wrote them in. Each event is `[seconds, action]`; the script clock is moved
 * to `seconds` before the action runs, so a caption or sound created inside it starts at that time.
 * Events with the same time keep the order you wrote them. Returns the scene, ready to continue.
 *
 * ```ts
 * schedule(scene, [
 *   [10, () => scene.caption("d = 5")],
 *   [5, () => scene.add(triangle)],
 * ]);
 * ```
 */
export function schedule(scene: Scene, events: readonly [number, () => void][]): Scene {
  events.forEach(([time], i) => {
    if (!Number.isFinite(time) || time < 0) throw new RangeError(`schedule(): event ${i} has an invalid time (${time}); use a non-negative number of seconds.`);
  });
  [...events]
    .map((event, i) => ({ event, i }))
    .sort((a, b) => a.event[0] - b.event[0] || a.i - b.i)
    .forEach(({ event: [time, action] }) => {
      scene.at(time);
      action();
    });
  return scene;
}

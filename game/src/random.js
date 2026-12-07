// Seeded random numbers (mulberry32), written from the algorithm's definition so a
// fixed seed replays the same match, rain and crowd every time.

export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random value in [min, max) from a seeded source. */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** Pick one entry of an array from a seeded source. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

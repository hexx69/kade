// Render size steps. Under a locked 60 Hz a fast frame cannot be told from a barely fast one, so going up is a
// try: if it turns out slow it is taken back and not tried again for a while.
import data from "./data/quality.json" with { type: "json" };

export function createQuality(start = data.maxRatio) {
  let ratio = start, time = 0, sum = 0, frames = 0, since = 0, good = 0, blocked = 0, warm = data.warmupSeconds;
  const move = (by: number) => { ratio = Math.round(Math.max(data.minRatio, Math.min(data.maxRatio, ratio + by)) * 10) / 10; since = good = 0; };
  return {
    get ratio() { return ratio; },
    /** Takes one frame time in seconds; returns true when the ratio changed. */
    frame(dt: number) {
      // A hidden tab or a single long stall says nothing about the card.
      if (dt > .25) return false;
      if (warm > 0) { warm -= dt; return false; }
      time += dt; sum += dt; frames++; since += dt; blocked -= dt;
      if (time < .5) return false;
      const average = sum / frames * 1000, window = time, before = ratio;
      time = sum = frames = 0;
      good = average <= data.goodMs ? good + window : 0;
      if (since < data.holdSeconds) return false;
      if (average > data.slowMs && ratio > data.minRatio) { move(-data.ratioStep); blocked = data.retrySeconds; }
      else if (good >= data.goodSeconds && blocked <= 0 && ratio < data.maxRatio) move(data.ratioStep);
      return ratio !== before;
    },
  };
}

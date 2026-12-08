// -----------------------------------------------------------------------------
// Scene triggers (manifest `scene_triggers`, Gladys 5.1+). The scene filters
// only compare for equality, so the user picks a level in a fixed list and the
// integration fires one event per level, once.
//
// keg_almost_empty: the beer left of a keg fell to a level (percent) or below.
// Fired once per level, armed again when the keg is refilled 10 points above
// it; never on the first reading after a start (nothing was "crossed").
//
// fermentation_finished: the airlock bubbled at twice the level or more (an
// active fermentation), then stayed below the level for two hours. Fired
// once, armed again by a new active fermentation. The device states alone
// cannot say this: a scene on "bubbles per minute < 2" fires before the
// fermentation started, and at every reading.
// -----------------------------------------------------------------------------

export const KEG_TRIGGER = 'keg_almost_empty';
export const FERMENTATION_TRIGGER = 'fermentation_finished';

// Percent left. The keys of the select: stable, a scene stores them.
export const KEG_LEVELS = [5, 10, 15, 20, 25, 30];
// Bubbles per minute.
export const BPM_LEVELS = [1, 2, 3, 5, 10];

const REFILL_MARGIN = 10;
export const QUIET_MS = 2 * 3600_000;

/** Follows the percentage of one keg and tells which levels it just fell to. */
export class KegWatcher {
  constructor(levels = KEG_LEVELS) {
    this.levels = levels;
    /** Levels reached and not re-armed yet; null before the first reading. */
    this.reached = null;
  }

  /** @returns {number[]} the levels reached by this reading */
  update(percent) {
    if (typeof percent !== 'number' || !Number.isFinite(percent)) {
      return [];
    }
    if (this.reached === null) {
      this.reached = new Set(this.levels.filter((level) => percent <= level));
      return [];
    }
    const crossed = [];
    for (const level of this.levels) {
      if (this.reached.has(level)) {
        if (percent >= level + REFILL_MARGIN) {
          this.reached.delete(level);
        }
      } else if (percent <= level) {
        this.reached.add(level);
        crossed.push(level);
      }
    }
    return crossed;
  }
}

/** Follows the bubbles per minute of one airlock. */
export class FermentationWatcher {
  constructor(levels = BPM_LEVELS, quietMs = QUIET_MS) {
    this.quietMs = quietMs;
    /** Per level: { armed, quietSince } */
    this.state = new Map(levels.map((level) => [level, { armed: false, quietSince: null }]));
  }

  /**
   * @param {number | null} bpm
   * @param {number} now
   * @returns {number[]} the levels whose fermentation just finished
   */
  update(bpm, now) {
    if (typeof bpm !== 'number' || !Number.isFinite(bpm)) {
      return [];
    }
    const finished = [];
    for (const [level, state] of this.state) {
      if (bpm >= level * 2) {
        state.armed = true;
        state.quietSince = null;
      } else if (bpm >= level) {
        state.quietSince = null;
      } else if (state.armed) {
        state.quietSince ??= now;
        if (now - state.quietSince >= this.quietMs) {
          state.armed = false;
          state.quietSince = null;
          finished.push(level);
        }
      }
    }
    return finished;
  }
}

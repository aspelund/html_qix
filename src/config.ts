// ── Field & grid ────────────────────────────────────────────────────────────
export const GRID_W = 176
export const GRID_H = 110
export const FIELD_W = 16 // world units
export const FIELD_D = 10 // world units
export const CLAIM_H = 0.22 // raised slab height
export const INTERIOR = (GRID_W - 2) * (GRID_H - 2)

// ── Rules ───────────────────────────────────────────────────────────────────
export const TARGET_PCT = 75
export const START_LIVES = 3
export const MAX_LIVES = 5
export const SPLIT_BONUS = 15000

// combo chain: claims within the window stack a multiplier
export const COMBO_WINDOW = 6
export const COMBO_CAP = 5

// close call: claim completed with the qix breathing down your neck pays double
export const CLOSE_CALL_DIST = 8 // cells
export const CLOSE_CALL_MULT = 2

// focus (bullet time, hold X)
export const FOCUS_DRAIN = 0.3 // per second while held
export const FOCUS_REGEN = 0.02 // trickle per second
export const FOCUS_CLAIM = 0.35 // refill per claim
export const FOCUS_ENEMY_SCALE = 0.35
export const FOCUS_PLAYER_SCALE = 0.8

// capture orbs
export const ORBS_PER_LEVEL = 3
export const ORB_RADIUS = 3 // run-through pickup radius, cells
export const GEM_POINTS = 1500
export const QIX_FREEZE_TIME = 4

// past this claimed %, the qix starts hunting the player
export const RAGE_START_PCT = 50

// drive-through boosters
export const BOOSTER_RADIUS = 4.5 // pickup radius, cells
export const BOOSTER_LIFE = 16 // seconds before despawn
export const BOOSTER_MAX = 2
export const SURGE_TIME = 7
export const SURGE_MULT = 1.55
export const PHASE_TIME = 6

// seeker mines (sector 2+)
export const MINE_ARM_RADIUS = 13
export const MINE_SPEED = 14
export const MINE_CHASE_TIME = 3
export const MINE_FUSE_TIME = 0.55
export const MINE_BLAST_RADIUS = 6.5
export const MINE_RESPAWN = 10
export const CRUSH_POINTS = 750

// hunter ships
export const INTERCEPTOR_PATROL_SPEED = 10
export const INTERCEPTOR_DASH_SPEED = 55
export const INTERCEPTOR_AIM_TIME = 0.7
export const INTERCEPTOR_COOLDOWN = 4.5
export const CORSAIR_SPEED = 6
export const CORSAIR_FIRE_COOLDOWN = 4.2
export const BOLT_SPEED = 21
export const BOLT_HOMING = 1.1 // rad/s steering toward the player
export const BOLT_LIFE = 4.5
export const BOLT_MAX = 4

export function interceptorCount(level: number): number {
  return level >= 2 ? (level >= 7 ? 3 : level >= 4 ? 2 : 1) : 0
}
export function corsairCount(level: number): number {
  return level >= 5 ? (level >= 7 ? 2 : 1) : 0
}

// pulsars (sector 3+)
export const PULSAR_RING_TIME = 1.25
export const PULSAR_RING_MAX = 14 // cells
export const PULSAR_RING_WIDTH = 1.7

// quicksand (sector 2+)
export const SAND_SLOW = 0.55 // player speed multiplier inside
export const SAND_SLOW_ENEMY = 0.6

export function mineCount(level: number): number {
  return level >= 2 ? Math.min(3, 1 + ((level - 2) >> 1)) : 0
}
export function pulsarCount(level: number): number {
  return level >= 3 ? (level >= 5 ? 2 : 1) : 0
}
export function sandCount(level: number): number {
  return level >= 2 ? (level >= 4 ? 3 : 2) : 0
}

// speeds in grid cells / second
export const SPEED_BORDER = 55
export const SPEED_FAST = 40
export const SPEED_SLOW = 22
export const FUSE_SPEED = 26
export const FUSE_DELAY = 0.55

// per-cell score, fast / slow draw
export const PTS_FAST = 0.75
export const PTS_SLOW = 1.5

export function qixSpeed(level: number): number {
  return Math.min(18, 9.5 + (level - 1) * 1.5)
}
export function sparxSpeed(level: number, elapsed: number): number {
  return 24 + (level - 1) * 3 + Math.min(16, elapsed * 0.15)
}
export function sparxCount(level: number): number {
  return Math.min(4, 2 + ((level - 1) >> 1))
}
export function twoQix(level: number): boolean {
  return level >= 3
}

// ── Palette ─────────────────────────────────────────────────────────────────
export const COL = {
  cyan: 0x35f0e2,
  magenta: 0xff3d8a,
  amber: 0xffb648,
  line: 0x9fd8ff,
  bg1: 0x070a18,
  bg2: 0x0c1026,
  ink: 0x04050c,
}

// ── Mapping helpers ─────────────────────────────────────────────────────────
// cell (0,0) is the top-left corner → world (-FIELD_W/2, -FIELD_D/2)
export function cellToWorldX(cx: number): number {
  return (cx / (GRID_W - 1) - 0.5) * FIELD_W
}
export function cellToWorldZ(cy: number): number {
  return (cy / (GRID_H - 1) - 0.5) * FIELD_D
}

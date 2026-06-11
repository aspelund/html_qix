import {
  GRID_W, GRID_H, TARGET_PCT, START_LIVES, MAX_LIVES, SPLIT_BONUS,
  SPEED_BORDER, SPEED_FAST, SPEED_SLOW, FUSE_SPEED, FUSE_DELAY,
  PTS_FAST, PTS_SLOW, qixSpeed, sparxSpeed, sparxCount, twoQix,
  COMBO_WINDOW, COMBO_CAP, CLOSE_CALL_DIST, CLOSE_CALL_MULT,
  FOCUS_DRAIN, FOCUS_REGEN, FOCUS_CLAIM, FOCUS_ENEMY_SCALE, FOCUS_PLAYER_SCALE,
  ORBS_PER_LEVEL, ORB_RADIUS, GEM_POINTS, QIX_FREEZE_TIME, RAGE_START_PCT,
  BOOSTER_RADIUS, BOOSTER_LIFE, BOOSTER_MAX, SURGE_TIME, SURGE_MULT, PHASE_TIME,
  MINE_ARM_RADIUS, MINE_SPEED, MINE_CHASE_TIME, MINE_FUSE_TIME, MINE_BLAST_RADIUS,
  MINE_RESPAWN, CRUSH_POINTS, PULSAR_RING_TIME, PULSAR_RING_MAX, PULSAR_RING_WIDTH,
  SAND_SLOW, SAND_SLOW_ENEMY, mineCount, pulsarCount, sandCount,
  INTERCEPTOR_PATROL_SPEED, INTERCEPTOR_DASH_SPEED, INTERCEPTOR_AIM_TIME, INTERCEPTOR_COOLDOWN,
  CORSAIR_SPEED, CORSAIR_FIRE_COOLDOWN, BOLT_SPEED, BOLT_HOMING, BOLT_LIFE, BOLT_MAX,
  interceptorCount, corsairCount,
} from '../config'
import { DIR_X, DIR_Y, type Input } from '../input'
import { Grid, UNCLAIMED, BORDER, CLAIMED, TRAIL } from './grid'

export type GameState = 'title' | 'playing' | 'dying' | 'levelclear' | 'gameover' | 'paused'
export type DeathCause = 'qix' | 'sparx' | 'fuse' | 'mine' | 'pulsar' | 'ship' | 'bolt'

export type ShipKind = 'interceptor' | 'corsair'
export interface ShipEnt {
  kind: ShipKind
  x: number
  y: number
  heading: number // facing/travel direction, cell space
  seed: number
  state: 'patrol' | 'aim' | 'dash'
  t: number // time in state
  cooldown: number // next attack
  dashX: number
  dashY: number
}
export interface Bolt {
  x: number
  y: number
  heading: number
  life: number
}

export type BoosterKind = 'surge' | 'shield' | 'phase'
export interface Booster {
  x: number
  y: number
  kind: BoosterKind
  life: number
}
export interface Mine {
  x: number
  y: number
  state: 'idle' | 'chase' | 'fusing'
  t: number
}
export interface Pulsar {
  x: number
  y: number
  phase: number
  period: number
}
/** axis-aligned slow-field rectangle; rx/ry are half-extents in cells */
export interface SandZone {
  x: number
  y: number
  rx: number
  ry: number
}

export type OrbKind = 'gem' | 'life' | 'freeze'
export interface Orb {
  x: number
  y: number
  kind: OrbKind
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'claim'; cells: number[]; slow: boolean; origin: number; gained: number; combo: number; closeCall: boolean }
  | { type: 'death'; cause: DeathCause }
  | { type: 'respawn' }
  | { type: 'levelclear'; pct: number; bonus: number; split: boolean }
  | { type: 'levelreset' }
  | { type: 'gameover' }
  | { type: 'drawstart' }
  | { type: 'orb'; kind: OrbKind; x: number; y: number }
  | { type: 'pickup'; kind: BoosterKind }
  | { type: 'shieldbreak' }
  | { type: 'minearm' }
  | { type: 'detonate'; x: number; y: number }
  | { type: 'crush'; what: 'mine' | 'pulsar' | 'ship'; x: number; y: number }
  | { type: 'dash' }
  | { type: 'fire' }

export interface QixEnt {
  x: number; y: number // cell coords, float
  heading: number
  seed: number
  segAng: number
  e1x: number; e1y: number
  e2x: number; e2y: number
}

export interface SparxEnt {
  x: number; y: number // current cell
  px: number; py: number // previous cell (no immediate backtracking)
  dir: number // -1 when it needs to pick
  prog: number
}

interface Player {
  x: number; y: number
  dir: number // -1 idle, else stepping toward DIR[dir]
  lastDir: number
  prog: number
  drawing: boolean
  slowDraw: boolean
  trail: number[]
  startX: number; startY: number // where the trail began (respawn point)
  invuln: number
  moved: boolean // did we advance at all this frame (fuse logic)
}

export class Game {
  grid = new Grid()
  state: GameState = 'title'
  score = 0
  lives = START_LIVES
  level = 1
  pct = 0
  time = 0 // seconds in current level

  player: Player = {
    x: 0, y: 0, dir: -1, lastDir: -1, prog: 0,
    drawing: false, slowDraw: false, trail: [],
    startX: 0, startY: 0, invuln: 0, moved: false,
  }
  qix: QixEnt[] = []
  sparx: SparxEnt[] = []
  fuse = { active: false, idx: 0, litT: 0 }

  // mechanics: combo chain, close calls, focus, orbs, qix freeze
  combo = 0
  comboT = 0
  focus = 1
  focusing = false
  orbs: Orb[] = []
  qixFrozen = 0
  private closeCall = false

  // boosters, buffs, new enemies & terrain
  boosters: Booster[] = []
  private boosterTimer = 0
  buffs = { surge: 0, shield: false, phase: 0 }
  mines: Mine[] = []
  private mineRespawns: number[] = []
  pulsars: Pulsar[] = []
  sand: SandZone[] = []
  ships: ShipEnt[] = []
  bolts: Bolt[] = []

  private events: GameEvent[] = []
  private dyingT = 0
  deathCause: DeathCause = 'qix'

  /** 0 → calm, 1 → fully enraged hunting qix (kicks in past RAGE_START_PCT claimed) */
  get rage(): number {
    return Math.max(0, Math.min(1, (this.pct - RAGE_START_PCT) / (TARGET_PCT - RAGE_START_PCT)))
  }

  constructor() {
    this.setupLevel()
  }

  drainEvents(): GameEvent[] {
    const ev = this.events
    this.events = []
    return ev
  }
  private emit(e: GameEvent) {
    this.events.push(e)
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  private setupLevel() {
    this.grid.reset()
    this.pct = 0
    this.time = 0
    const p = this.player
    p.x = GRID_W >> 1
    p.y = GRID_H - 1
    p.dir = -1
    p.lastDir = -1
    p.prog = 0
    p.drawing = false
    p.trail = []
    p.startX = p.x
    p.startY = p.y
    p.invuln = 0
    this.fuse = { active: false, idx: 0, litT: 0 }

    this.qix = []
    const nQix = twoQix(this.level) ? 2 : 1
    for (let i = 0; i < nQix; i++) {
      this.qix.push({
        x: GRID_W * (nQix === 1 ? 0.5 : 0.3 + i * 0.4),
        y: GRID_H * 0.35,
        heading: Math.random() * Math.PI * 2,
        seed: Math.random() * 100,
        segAng: Math.random() * Math.PI,
        e1x: 0, e1y: 0, e2x: 0, e2y: 0,
      })
    }

    this.sparx = []
    const nSparx = sparxCount(this.level)
    for (let i = 0; i < nSparx; i++) {
      const cx = GRID_W >> 1
      this.sparx.push({ x: cx, y: 0, px: cx + (i % 2 === 0 ? -1 : 1), py: 0, dir: -1, prog: 0 })
    }

    this.combo = 0
    this.comboT = 0
    this.focus = 1
    this.focusing = false
    this.qixFrozen = 0
    this.closeCall = false
    this.orbs = []
    for (let i = 0; i < ORBS_PER_LEVEL; i++) {
      const r = Math.random()
      const kind: OrbKind = r < 0.55 ? 'gem' : r < 0.85 ? 'freeze' : 'life'
      this.orbs.push({
        x: 16 + Math.floor(Math.random() * (GRID_W - 32)),
        y: 14 + Math.floor(Math.random() * (GRID_H - 28)),
        kind,
      })
    }

    this.boosters = []
    this.boosterTimer = 7
    this.buffs = { surge: 0, shield: false, phase: 0 }

    this.sand = []
    for (let i = 0; i < sandCount(this.level); i++) {
      this.sand.push({
        x: 30 + Math.random() * (GRID_W - 60),
        y: 25 + Math.random() * (GRID_H - 50),
        rx: 12 + Math.random() * 8,
        ry: 8 + Math.random() * 6,
      })
    }

    this.mines = []
    this.mineRespawns = []
    for (let i = 0; i < mineCount(this.level); i++) {
      const c = this.randomOpenCell(18, 40)
      if (c) this.mines.push({ x: c.x, y: c.y, state: 'idle', t: 0 })
    }

    this.pulsars = []
    for (let i = 0; i < pulsarCount(this.level); i++) {
      const c = this.randomOpenCell(22, 45)
      if (c) {
        const period = 3.4 + Math.random() * 0.8
        this.pulsars.push({ x: c.x, y: c.y, phase: Math.random() * period, period })
      }
    }

    this.ships = []
    this.bolts = []
    for (let i = 0; i < interceptorCount(this.level); i++) {
      const c = this.randomOpenCell(18, 45)
      if (c) {
        this.ships.push({
          kind: 'interceptor', x: c.x, y: c.y, heading: Math.random() * Math.PI * 2,
          seed: Math.random() * 100, state: 'patrol', t: 0,
          cooldown: INTERCEPTOR_COOLDOWN + Math.random() * 2, dashX: 0, dashY: 0,
        })
      }
    }
    for (let i = 0; i < corsairCount(this.level); i++) {
      const c = this.randomOpenCell(20, 50)
      if (c) {
        this.ships.push({
          kind: 'corsair', x: c.x, y: c.y, heading: Math.random() * Math.PI * 2,
          seed: Math.random() * 100, state: 'patrol', t: 0,
          cooldown: CORSAIR_FIRE_COOLDOWN, dashX: 0, dashY: 0,
        })
      }
    }
  }

  /** random unclaimed cell with field margin, at least minPlayerDist from the player */
  private randomOpenCell(margin: number, minPlayerDist: number): { x: number; y: number } | null {
    const p = this.player
    for (let i = 0; i < 60; i++) {
      const x = margin + Math.floor(Math.random() * (GRID_W - margin * 2))
      const y = margin + Math.floor(Math.random() * (GRID_H - margin * 2))
      if (this.grid.get(x, y) !== UNCLAIMED) continue
      if (Math.hypot(x - p.x, y - p.y) < minPlayerDist) continue
      return { x, y }
    }
    return null
  }

  inSand(x: number, y: number): boolean {
    for (const z of this.sand) {
      if (Math.abs(x - z.x) <= z.rx && Math.abs(y - z.y) <= z.ry) return true
    }
    return false
  }

  /** current expanding ring of a pulsar, or null between pulses */
  pulsarRing(pu: Pulsar): { r: number; a: number } | null {
    if (pu.phase >= PULSAR_RING_TIME) return null
    const k = pu.phase / PULSAR_RING_TIME
    return { r: k * PULSAR_RING_MAX, a: 1 - k }
  }

  startGame() {
    this.score = 0
    this.lives = START_LIVES
    this.level = 1
    this.setupLevel()
    this.state = 'playing'
    this.emit({ type: 'start' })
  }

  nextLevel() {
    this.level++
    this.setupLevel()
    this.state = 'playing'
    this.emit({ type: 'levelreset' })
  }

  togglePause() {
    if (this.state === 'playing') this.state = 'paused'
    else if (this.state === 'paused') this.state = 'playing'
  }

  // ── frame update ──────────────────────────────────────────────────────────

  update(dt: number, input: Input) {
    if (this.state === 'title') {
      this.time += dt
      this.updateQix(dt)
      this.updateSparx(dt)
      return
    }
    if (this.state === 'dying') {
      this.dyingT += dt
      if (this.dyingT > 1.1) this.resolveDeath()
      return
    }
    if (this.state !== 'playing') return

    this.time += dt
    const p = this.player
    p.invuln = Math.max(0, p.invuln - dt)
    p.moved = false

    // focus: bullet time while X is held and the meter lasts
    this.focusing = input.focusHeld && this.focus > 0
    if (this.focusing) this.focus = Math.max(0, this.focus - FOCUS_DRAIN * dt)
    else this.focus = Math.min(1, this.focus + FOCUS_REGEN * dt)
    const enemyDt = this.focusing ? dt * FOCUS_ENEMY_SCALE : dt
    const playerDt = this.focusing ? dt * FOCUS_PLAYER_SCALE : dt

    this.comboT = Math.max(0, this.comboT - dt)
    if (this.comboT === 0) this.combo = 0
    this.qixFrozen = Math.max(0, this.qixFrozen - dt)

    this.buffs.surge = Math.max(0, this.buffs.surge - dt)
    this.buffs.phase = Math.max(0, this.buffs.phase - dt)

    this.updatePlayer(playerDt, input)
    if (this.qixFrozen <= 0) this.updateQix(enemyDt)
    this.updateSparx(enemyDt)
    this.updateFuse(enemyDt)
    this.updateBoosters(dt)
    this.updateOrbTouch()
    if (this.state === 'playing') this.updateMines(enemyDt)
    if (this.state === 'playing') this.updatePulsars(enemyDt)
    if (this.state === 'playing') this.updateShips(enemyDt)
    if (this.state === 'playing') this.updateBolts(enemyDt)
    if (this.state === 'playing') this.checkCollisions()
  }

  // ── hunter ships ──────────────────────────────────────────────────────────

  private updateShips(dt: number) {
    const prp = this.playerRenderPos()
    for (const s of this.ships) {
      s.t += dt
      s.cooldown -= dt
      if (s.kind === 'interceptor') this.updateInterceptor(s, dt, prp)
      else this.updateCorsair(s, dt, prp)
      if (this.state !== 'playing') return

      // ship hulls are lethal to a drawing marker
      if (
        this.player.drawing && this.player.invuln <= 0 &&
        Math.hypot(s.x - prp.x, s.y - prp.y) < 2.2
      ) {
        this.die('ship')
        return
      }
    }
  }

  private updateInterceptor(s: ShipEnt, dt: number, prp: { x: number; y: number }) {
    if (s.state === 'patrol') {
      s.heading += dt * (Math.sin(this.time * 0.7 + s.seed) * 1.0 + Math.sin(this.time * 1.31 + s.seed * 2) * 0.6)
      const sp = INTERCEPTOR_PATROL_SPEED * (this.inSand(s.x, s.y) ? SAND_SLOW_ENEMY : 1)
      this.moveShip(s, Math.cos(s.heading) * sp * dt, Math.sin(s.heading) * sp * dt)
      if (s.cooldown <= 0 && this.player.drawing) {
        s.state = 'aim'
        s.t = 0
      }
    } else if (s.state === 'aim') {
      // swivel onto the marker, then commit
      const want = Math.atan2(prp.y - s.y, prp.x - s.x)
      let diff = want - s.heading
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      s.heading += diff * Math.min(1, 10 * dt)
      if (s.t > INTERCEPTOR_AIM_TIME) {
        s.state = 'dash'
        s.t = 0
        s.dashX = Math.cos(s.heading)
        s.dashY = Math.sin(s.heading)
        this.emit({ type: 'dash' })
      }
    } else {
      // dash: full burn in a straight line; cuts any stix in the lane
      const step = INTERCEPTOR_DASH_SPEED * dt
      const nx = s.x + s.dashX * step
      const ny = s.y + s.dashY * step
      const cx = Math.round(nx)
      const cy = Math.round(ny)
      if (!this.grid.inBounds(cx, cy) || this.grid.get(cx, cy) === BORDER || this.grid.get(cx, cy) === CLAIMED) {
        s.state = 'patrol'
        s.cooldown = INTERCEPTOR_COOLDOWN + Math.random() * 2
        s.heading += Math.PI + (Math.random() - 0.5)
        return
      }
      if (this.grid.get(cx, cy) === TRAIL && this.buffs.phase <= 0) {
        this.die('ship')
        return
      }
      s.x = nx
      s.y = ny
      if (s.t > 3) {
        s.state = 'patrol'
        s.cooldown = INTERCEPTOR_COOLDOWN + Math.random() * 2
      }
    }
  }

  private updateCorsair(s: ShipEnt, dt: number, prp: { x: number; y: number }) {
    s.heading += dt * Math.sin(this.time * 0.5 + s.seed) * 0.7
    const sp = CORSAIR_SPEED * (this.inSand(s.x, s.y) ? SAND_SLOW_ENEMY : 1)
    this.moveShip(s, Math.cos(s.heading) * sp * dt, Math.sin(s.heading) * sp * dt)
    if (s.cooldown <= 0 && this.player.drawing && this.bolts.length < BOLT_MAX) {
      this.bolts.push({
        x: s.x, y: s.y,
        heading: Math.atan2(prp.y - s.y, prp.x - s.x),
        life: BOLT_LIFE,
      })
      s.cooldown = CORSAIR_FIRE_COOLDOWN + Math.random()
      this.emit({ type: 'fire' })
    }
  }

  /** axis-wise slide move, bouncing off anything that isn't open field */
  private moveShip(s: ShipEnt, dx: number, dy: number) {
    if (this.openCell(s.x + dx, s.y)) s.x += dx
    else s.heading = Math.PI - s.heading + (Math.random() - 0.5) * 0.3
    if (this.openCell(s.x, s.y + dy)) s.y += dy
    else s.heading = -s.heading + (Math.random() - 0.5) * 0.3
    s.x = Math.max(2, Math.min(GRID_W - 3, s.x))
    s.y = Math.max(2, Math.min(GRID_H - 3, s.y))
  }

  private updateBolts(dt: number) {
    const prp = this.playerRenderPos()
    for (const b of [...this.bolts]) {
      b.life -= dt
      // gentle homing while the player is exposed
      if (this.player.drawing) {
        const want = Math.atan2(prp.y - b.y, prp.x - b.x)
        let diff = want - b.heading
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        b.heading += Math.max(-BOLT_HOMING * dt, Math.min(BOLT_HOMING * dt, diff))
      }
      b.x += Math.cos(b.heading) * BOLT_SPEED * dt
      b.y += Math.sin(b.heading) * BOLT_SPEED * dt
      const cx = Math.round(b.x)
      const cy = Math.round(b.y)
      // fizzles on walls, claims — and on your trail, which makes the stix a bolt-screen
      if (b.life <= 0 || !this.grid.inBounds(cx, cy) || this.grid.get(cx, cy) !== UNCLAIMED) {
        this.bolts = this.bolts.filter((o) => o !== b)
        continue
      }
      if (this.player.drawing && this.player.invuln <= 0 && Math.hypot(b.x - prp.x, b.y - prp.y) < 1.6) {
        this.bolts = this.bolts.filter((o) => o !== b)
        this.die('bolt')
        return
      }
    }
  }

  // ── boosters ──────────────────────────────────────────────────────────────

  private updateBoosters(dt: number) {
    this.boosterTimer -= dt
    if (this.boosterTimer <= 0 && this.boosters.length < BOOSTER_MAX) {
      const c = this.randomOpenCell(14, 16)
      if (c) {
        const r = Math.random()
        const kind: BoosterKind = r < 0.4 ? 'surge' : r < 0.72 ? 'shield' : 'phase'
        this.boosters.push({ x: c.x, y: c.y, kind, life: BOOSTER_LIFE })
      }
      this.boosterTimer = 13 + Math.random() * 5
    }
    const prp = this.playerRenderPos()
    for (const b of [...this.boosters]) {
      b.life -= dt
      if (b.life <= 0) {
        this.boosters = this.boosters.filter((o) => o !== b)
      } else if (Math.hypot(b.x - prp.x, b.y - prp.y) < BOOSTER_RADIUS) {
        this.applyBooster(b)
      }
    }
  }

  private applyBooster(b: Booster) {
    this.boosters = this.boosters.filter((o) => o !== b)
    if (b.kind === 'surge') this.buffs.surge = SURGE_TIME
    else if (b.kind === 'shield') this.buffs.shield = true
    else this.buffs.phase = PHASE_TIME
    this.emit({ type: 'pickup', kind: b.kind })
  }

  // ── seeker mines ──────────────────────────────────────────────────────────

  private updateMines(dt: number) {
    for (let i = this.mineRespawns.length - 1; i >= 0; i--) {
      this.mineRespawns[i] -= dt
      if (this.mineRespawns[i] <= 0) {
        this.mineRespawns.splice(i, 1)
        const c = this.randomOpenCell(12, 35)
        if (c) this.mines.push({ x: c.x, y: c.y, state: 'idle', t: 0 })
      }
    }
    const prp = this.playerRenderPos()
    for (const m of [...this.mines]) {
      m.t += dt
      const dist = Math.hypot(m.x - prp.x, m.y - prp.y)
      if (m.state === 'idle') {
        if (this.player.drawing && dist < MINE_ARM_RADIUS) {
          m.state = 'chase'
          m.t = 0
          this.emit({ type: 'minearm' })
        }
      } else if (m.state === 'chase') {
        const ang = Math.atan2(prp.y - m.y, prp.x - m.x)
        const sp = MINE_SPEED * (this.inSand(m.x, m.y) ? SAND_SLOW_ENEMY : 1)
        const nx = m.x + Math.cos(ang) * sp * dt
        const ny = m.y + Math.sin(ang) * sp * dt
        if (this.openCell(nx, m.y)) m.x = nx
        if (this.openCell(m.x, ny)) m.y = ny
        if (m.t > MINE_CHASE_TIME || dist < 2.2) {
          m.state = 'fusing'
          m.t = 0
        }
      } else if (m.t > MINE_FUSE_TIME) {
        this.detonateMine(m)
        if (this.state !== 'playing') return
      }
    }
  }

  private detonateMine(m: Mine) {
    this.mines = this.mines.filter((o) => o !== m)
    this.mineRespawns.push(MINE_RESPAWN)
    this.emit({ type: 'detonate', x: Math.round(m.x), y: Math.round(m.y) })
    const prp = this.playerRenderPos()
    if (Math.hypot(m.x - prp.x, m.y - prp.y) < MINE_BLAST_RADIUS) {
      this.die('mine')
      return
    }
    // the blast severs an exposed stix (phase keeps the line intact)
    if (this.buffs.phase > 0) return
    for (const i of this.player.trail) {
      const tx = i % GRID_W
      const ty = (i / GRID_W) | 0
      if (Math.hypot(m.x - tx, m.y - ty) < MINE_BLAST_RADIUS) {
        this.die('mine')
        return
      }
    }
  }

  // ── pulsars ───────────────────────────────────────────────────────────────

  private updatePulsars(dt: number) {
    const prp = this.playerRenderPos()
    for (const pu of this.pulsars) {
      pu.phase = (pu.phase + dt) % pu.period
      const ring = this.pulsarRing(pu)
      if (!ring || !this.player.drawing || ring.r < 2.5) continue
      const d = Math.hypot(pu.x - prp.x, pu.y - prp.y)
      if (Math.abs(d - ring.r) < PULSAR_RING_WIDTH) {
        this.die('pulsar')
        return
      }
    }
  }

  // ── player ────────────────────────────────────────────────────────────────

  private updatePlayer(dt: number, input: Input) {
    const p = this.player
    let speed = p.drawing ? (p.slowDraw ? SPEED_SLOW : SPEED_FAST) : SPEED_BORDER
    if (this.buffs.surge > 0) speed *= SURGE_MULT
    if (this.inSand(p.x, p.y)) speed *= SAND_SLOW
    let budget = speed * dt

    while (budget > 0 && this.state === 'playing') {
      if (p.dir === -1) {
        const d = this.pickMove(input)
        if (d === -1) break
        p.dir = d
      }
      const step = Math.min(budget, 1 - p.prog)
      p.prog += step
      budget -= step
      if (step > 0) p.moved = true
      if (p.prog >= 1 - 1e-6) {
        this.commitStep(input)
        p.prog = 0
        p.dir = -1
      }
    }
  }

  /** try held directions, newest first; returns a legal dir or -1 */
  private pickMove(input: Input): number {
    for (const d of input.dirs) {
      if (this.canStep(d, input)) return d
    }
    return -1
  }

  private canStep(d: number, input: Input): boolean {
    const p = this.player
    const tx = p.x + DIR_X[d]
    const ty = p.y + DIR_Y[d]
    if (!this.grid.inBounds(tx, ty)) return false
    const cell = this.grid.get(tx, ty)

    if (!p.drawing) {
      if (cell === BORDER) return true
      // push off the border into open field → start drawing
      return input.drawHeld && cell === UNCLAIMED && this.trailRuleOk(tx, ty)
    }

    // drawing: no reversing into your own line
    if (p.lastDir !== -1 && d === (p.lastDir + 2) % 4) return false
    if (cell === BORDER) return true // closes the trail
    return cell === UNCLAIMED && this.trailRuleOk(tx, ty)
  }

  /** target may touch the trail only at the cell we are standing on */
  private trailRuleOk(tx: number, ty: number): boolean {
    const p = this.player
    for (let d = 0; d < 4; d++) {
      const nx = tx + DIR_X[d]
      const ny = ty + DIR_Y[d]
      if (!this.grid.inBounds(nx, ny)) continue
      if (this.grid.get(nx, ny) === TRAIL && !(nx === p.x && ny === p.y)) return false
    }
    return true
  }

  private commitStep(input: Input) {
    const p = this.player
    const d = p.dir
    const tx = p.x + DIR_X[d]
    const ty = p.y + DIR_Y[d]
    const cell = this.grid.get(tx, ty)

    if (!p.drawing && cell === UNCLAIMED) {
      // first cell of a new trail
      p.drawing = true
      p.slowDraw = input.slow && !input.fast
      p.startX = p.x
      p.startY = p.y
      p.trail = []
      this.closeCall = false
      this.fuse = { active: false, idx: 0, litT: 0 }
      this.emit({ type: 'drawstart' })
    }

    p.x = tx
    p.y = ty
    p.lastDir = d

    if (p.drawing) {
      if (cell === UNCLAIMED) {
        const i = this.grid.idx(tx, ty)
        this.grid.cells[i] = TRAIL
        p.trail.push(i)
      } else if (cell === BORDER) {
        this.finishClaim()
      }
    }
  }

  /** driving close to an orb captures it, same as boosters but tighter */
  private updateOrbTouch() {
    const prp = this.playerRenderPos()
    for (const orb of [...this.orbs]) {
      if (Math.hypot(orb.x - prp.x, orb.y - prp.y) < ORB_RADIUS) this.collectOrb(orb)
    }
  }

  private collectOrb(orb: Orb) {
    this.orbs = this.orbs.filter((o) => o !== orb)
    if (orb.kind === 'gem') this.score += GEM_POINTS
    else if (orb.kind === 'life') this.lives = Math.min(MAX_LIVES, this.lives + 1)
    else this.qixFrozen = QIX_FREEZE_TIME
    this.emit({ type: 'orb', kind: orb.kind, x: orb.x, y: orb.y })
  }

  private finishClaim() {
    const p = this.player
    const slowMode = p.slowDraw
    const qixCells = this.qix.map((q) => ({ x: q.x, y: q.y }))
    const res = this.grid.claim(p.trail, qixCells, slowMode)

    // close call doubles, then the combo chain multiplies
    let gained = Math.round(res.newCells.length * (slowMode ? PTS_SLOW : PTS_FAST))
    const closeCall = this.closeCall
    if (closeCall) gained *= CLOSE_CALL_MULT
    this.combo = this.comboT > 0 ? Math.min(COMBO_CAP, this.combo + 1) : 1
    this.comboT = COMBO_WINDOW
    gained *= this.combo
    this.score += gained
    this.focus = Math.min(1, this.focus + FOCUS_CLAIM)
    this.closeCall = false

    this.pct = res.pct
    p.drawing = false
    p.trail = []
    p.lastDir = -1
    this.fuse = { active: false, idx: 0, litT: 0 }

    // orbs enclosed by the claim are captured
    const cellSet = new Set(res.newCells)
    for (const orb of [...this.orbs]) {
      if (cellSet.has(this.grid.idx(orb.x, orb.y))) this.collectOrb(orb)
    }
    // boosters caught inside the claim are collected too
    for (const b of [...this.boosters]) {
      if (cellSet.has(this.grid.idx(Math.round(b.x), Math.round(b.y)))) this.applyBooster(b)
    }
    // mines and pulsars are crushed under the rising slab
    for (const m of [...this.mines]) {
      if (cellSet.has(this.grid.idx(Math.round(m.x), Math.round(m.y)))) {
        this.mines = this.mines.filter((o) => o !== m)
        this.mineRespawns.push(MINE_RESPAWN)
        this.score += CRUSH_POINTS
        this.emit({ type: 'crush', what: 'mine', x: Math.round(m.x), y: Math.round(m.y) })
      }
    }
    for (const pu of [...this.pulsars]) {
      if (cellSet.has(this.grid.idx(pu.x, pu.y))) {
        this.pulsars = this.pulsars.filter((o) => o !== pu)
        this.score += CRUSH_POINTS
        this.emit({ type: 'crush', what: 'pulsar', x: pu.x, y: pu.y })
      }
    }
    for (const sh of [...this.ships]) {
      if (cellSet.has(this.grid.idx(Math.round(sh.x), Math.round(sh.y)))) {
        this.ships = this.ships.filter((o) => o !== sh)
        this.score += CRUSH_POINTS
        this.emit({ type: 'crush', what: 'ship', x: Math.round(sh.x), y: Math.round(sh.y) })
      }
    }

    this.emit({
      type: 'claim', cells: res.newCells, slow: slowMode,
      origin: this.grid.idx(p.x, p.y), gained, combo: this.combo, closeCall,
    })

    // rescue anyone standing on a line that just got swallowed
    if (this.grid.get(p.x, p.y) !== BORDER) {
      const nb = this.grid.nearestBorder(p.x, p.y)
      p.x = nb.x
      p.y = nb.y
    }
    for (const s of this.sparx) {
      if (this.grid.get(s.x, s.y) !== BORDER) {
        const nb = this.relocateSparxCell(s)
        s.x = nb.x
        s.y = nb.y
        s.px = nb.x
        s.py = nb.y
        s.dir = -1
        s.prog = 0
      }
    }

    if (res.separated) {
      this.score += SPLIT_BONUS
      this.levelClear(true)
    } else if (this.pct >= TARGET_PCT) {
      this.levelClear(false)
    }
  }

  /**
   * New border cell for a sparx whose line was swallowed by a claim:
   * closest to its old spot, but never dropped next to the player.
   */
  private relocateSparxCell(s: SparxEnt): { x: number; y: number } {
    const p = this.player
    const MIN_PLAYER_DIST = 28
    const { cells, w, h } = this.grid
    let best: { x: number; y: number } | null = null
    let bestD = Infinity
    let far: { x: number; y: number } | null = null
    let farD = -1
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (cells[y * w + x] !== BORDER) continue
        const dPlayer = Math.max(Math.abs(x - p.x), Math.abs(y - p.y))
        if (dPlayer > farD) {
          farD = dPlayer
          far = { x, y }
        }
        if (dPlayer < MIN_PLAYER_DIST) continue
        const dSparx = Math.abs(x - s.x) + Math.abs(y - s.y)
        if (dSparx < bestD) {
          bestD = dSparx
          best = { x, y }
        }
      }
    }
    // tiny endgame fields may have no cell far enough — take the farthest there is
    return best ?? far ?? { x: s.x, y: s.y }
  }

  private levelClear(split: boolean) {
    const bonus = Math.max(0, Math.round((this.pct - TARGET_PCT) * 1000))
    this.score += bonus
    this.state = 'levelclear'
    this.emit({ type: 'levelclear', pct: this.pct, bonus, split })
  }

  // ── qix ───────────────────────────────────────────────────────────────────

  private updateQix(dt: number) {
    const t = this.time
    const rage = this.state === 'playing' ? this.rage : 0
    const prp = this.playerRenderPos()
    for (const q of this.qix) {
      q.heading += dt * (Math.sin(t * 0.6 + q.seed) * 1.1 + Math.sin(t * 1.43 + q.seed * 2.1) * 0.7)
      // endgame rage: steer toward the player, harder the closer you are to 75%
      if (rage > 0) {
        const want = Math.atan2(prp.y - q.y, prp.x - q.x)
        let diff = want - q.heading
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        q.heading += diff * rage * 1.4 * dt
      }
      const sp = qixSpeed(this.level) * (0.7 + 0.3 * Math.sin(t * 0.9 + q.seed)) * (1 + 0.5 * rage) *
        (this.inSand(q.x, q.y) ? SAND_SLOW_ENEMY : 1)

      let nx = q.x + Math.cos(q.heading) * sp * dt
      let ny = q.y + Math.sin(q.heading) * sp * dt
      const blockedX = !this.openCell(nx, q.y)
      const blockedY = !this.openCell(q.x, ny)
      if (blockedX) {
        q.heading = Math.PI - q.heading + (Math.random() - 0.5) * 0.4
        nx = q.x
      }
      if (blockedY) {
        q.heading = -q.heading + (Math.random() - 0.5) * 0.4
        ny = q.y
      }
      if (!blockedX && !blockedY && !this.openCell(nx, ny)) {
        q.heading += Math.PI
        nx = q.x
        ny = q.y
      }
      q.x = Math.max(2, Math.min(GRID_W - 3, nx))
      q.y = Math.max(2, Math.min(GRID_H - 3, ny))

      // the visible / lethal segment
      q.segAng += dt * (0.9 + 0.5 * Math.sin(t * 0.53 + q.seed))
      const len = 11 + 6 * Math.sin(t * 1.21 + q.seed)
      const a2 = q.segAng + 0.45 * Math.sin(t * 0.8 + q.seed * 3.1)
      q.e1x = q.x + Math.cos(q.segAng) * len
      q.e1y = q.y + Math.sin(q.segAng) * len * 0.9
      q.e2x = q.x - Math.cos(a2) * len * 0.85
      q.e2y = q.y - Math.sin(a2) * len * 0.8
    }
  }

  private openCell(x: number, y: number): boolean {
    const cx = Math.round(x)
    const cy = Math.round(y)
    if (cx < 1 || cx > GRID_W - 2 || cy < 1 || cy > GRID_H - 2) return false
    return this.grid.get(cx, cy) === UNCLAIMED
  }

  // ── sparx ─────────────────────────────────────────────────────────────────

  private updateSparx(dt: number) {
    const speed = sparxSpeed(this.level, this.time)
    for (const s of this.sparx) {
      let budget = speed * dt
      while (budget > 0) {
        if (s.dir === -1) {
          const d = this.pickSparxDir(s)
          if (d === -1) break
          s.dir = d
        }
        const step = Math.min(budget, 1 - s.prog)
        s.prog += step
        budget -= step
        if (s.prog >= 1 - 1e-6) {
          const nx = s.x + DIR_X[s.dir]
          const ny = s.y + DIR_Y[s.dir]
          s.px = s.x
          s.py = s.y
          s.x = nx
          s.y = ny
          s.prog = 0
          s.dir = -1
        }
        // checked inside the loop so a fast sparx can't tunnel through the marker
        if (this.sparxTouchesPlayer(s)) {
          this.die('sparx')
          return
        }
      }
    }
  }

  private sparxTouchesPlayer(s: SparxEnt): boolean {
    const p = this.player
    if (p.drawing || p.invuln > 0 || this.state !== 'playing') return false
    const sp = this.sparxRenderPos(s)
    const prp = this.playerRenderPos()
    return Math.max(Math.abs(sp.x - prp.x), Math.abs(sp.y - prp.y)) < 1.2
  }

  private pickSparxDir(s: SparxEnt): number {
    const p = this.player
    const options: number[] = []
    const weights: number[] = []
    let backDir = -1
    for (let d = 0; d < 4; d++) {
      const nx = s.x + DIR_X[d]
      const ny = s.y + DIR_Y[d]
      if (!this.grid.inBounds(nx, ny)) continue
      if (this.grid.get(nx, ny) !== BORDER) continue
      if (nx === s.px && ny === s.py) {
        backDir = d
        continue
      }
      // weight: momentum + hunger for the player
      const tdx = p.x - s.x
      const tdy = p.y - s.y
      const tlen = Math.hypot(tdx, tdy) || 1
      const dot = (DIR_X[d] * tdx + DIR_Y[d] * tdy) / tlen
      let w = 1 + Math.max(0, dot) * 2.2
      const lastDx = s.x - s.px
      const lastDy = s.y - s.py
      if (DIR_X[d] === lastDx && DIR_Y[d] === lastDy) w *= 2.4
      options.push(d)
      weights.push(w)
    }
    if (options.length === 0) return backDir // dead end: turn around
    let total = 0
    for (const w of weights) total += w
    let r = Math.random() * total
    for (let i = 0; i < options.length; i++) {
      r -= weights[i]
      if (r <= 0) return options[i]
    }
    return options[options.length - 1]
  }

  // ── fuse ──────────────────────────────────────────────────────────────────

  private updateFuse(dt: number) {
    const p = this.player
    const f = this.fuse
    if (!p.drawing || p.trail.length === 0) {
      f.active = false
      f.idx = 0
      f.litT = 0
      return
    }
    if (p.moved) {
      f.litT = 0 // fuse pauses (but stays lit) while you keep moving
    } else {
      f.litT += dt
      if (f.litT > FUSE_DELAY) f.active = true
      if (f.active) f.idx += FUSE_SPEED * dt
    }
    if (f.active && f.idx >= p.trail.length - 0.2) {
      this.die('fuse')
    }
  }

  /** world-ish position of the fuse spark, in cell coords */
  fuseCell(): { x: number; y: number } | null {
    const f = this.fuse
    const trail = this.player.trail
    if (!f.active || trail.length === 0) return null
    const i = trail[Math.min(trail.length - 1, Math.floor(f.idx))]
    return { x: i % GRID_W, y: (i / GRID_W) | 0 }
  }

  // ── collisions & death ────────────────────────────────────────────────────

  private checkCollisions() {
    const p = this.player
    if (p.invuln > 0) return
    const prp = this.playerRenderPos()

    for (const q of this.qix) {
      // segment sampled against the trail (phase makes the stix uncuttable)
      if (this.buffs.phase <= 0) {
        for (let i = 0; i <= 14; i++) {
          const t = i / 14
          const sx = Math.round(q.e1x + (q.e2x - q.e1x) * t)
          const sy = Math.round(q.e1y + (q.e2y - q.e1y) * t)
          if (!this.grid.inBounds(sx, sy)) continue
          if (this.grid.get(sx, sy) === TRAIL) {
            this.die('qix')
            return
          }
        }
      }
      // segment against the marker itself
      const r = p.drawing ? 2.4 : 1.4
      const d = distPointSeg(prp.x, prp.y, q.e1x, q.e1y, q.e2x, q.e2y)
      if (d < r) {
        this.die('qix')
        return
      }
      // survived a brush with the qix mid-draw → the claim will pay double
      if (p.drawing && d < CLOSE_CALL_DIST) this.closeCall = true
    }

    // stationary or slow-moving sparx overlapping the marker
    for (const s of this.sparx) {
      if (this.sparxTouchesPlayer(s)) {
        this.die('sparx')
        return
      }
    }
  }

  private die(cause: DeathCause) {
    if (this.state !== 'playing') return
    if (this.buffs.shield) {
      // the shield takes the hit — you keep your trail and keep playing
      this.buffs.shield = false
      this.player.invuln = 1.8
      this.fuse = { active: false, idx: 0, litT: 0 }
      this.emit({ type: 'shieldbreak' })
      return
    }
    this.state = 'dying'
    this.dyingT = 0
    this.deathCause = cause
    this.emit({ type: 'death', cause })
  }

  private resolveDeath() {
    const p = this.player
    for (const i of p.trail) this.grid.cells[i] = UNCLAIMED
    p.trail = []
    p.drawing = false
    p.dir = -1
    p.lastDir = -1
    p.prog = 0
    p.x = p.startX
    p.y = p.startY
    this.fuse = { active: false, idx: 0, litT: 0 }
    this.combo = 0
    this.comboT = 0
    this.closeCall = false
    this.buffs.surge = 0
    this.buffs.phase = 0
    this.bolts = []
    this.lives--
    if (this.lives <= 0) {
      this.state = 'gameover'
      this.emit({ type: 'gameover' })
    } else {
      this.state = 'playing'
      p.invuln = 2.2
      this.emit({ type: 'respawn' })
    }
  }

  // ── render helpers ────────────────────────────────────────────────────────

  playerRenderPos(): { x: number; y: number } {
    const p = this.player
    if (p.dir === -1) return { x: p.x, y: p.y }
    return { x: p.x + DIR_X[p.dir] * p.prog, y: p.y + DIR_Y[p.dir] * p.prog }
  }

  sparxRenderPos(s: SparxEnt): { x: number; y: number } {
    if (s.dir === -1) return { x: s.x, y: s.y }
    return { x: s.x + DIR_X[s.dir] * s.prog, y: s.y + DIR_Y[s.dir] * s.prog }
  }
}

function distPointSeg(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t))
}

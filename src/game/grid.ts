import { GRID_W, GRID_H, INTERIOR } from '../config'

export const UNCLAIMED = 0
export const BORDER = 1 // walkable frontier line
export const CLAIMED = 2
export const TRAIL = 3 // the player's unfinished stix

export interface ClaimResult {
  /** grid indices of every cell that became CLAIMED in this claim */
  newCells: number[]
  pct: number
  /** true when the claim separated the two qix into different regions */
  separated: boolean
}

const NB4_X = [0, 1, 0, -1]
const NB4_Y = [-1, 0, 1, 0]

export class Grid {
  readonly w = GRID_W
  readonly h = GRID_H
  cells = new Uint8Array(GRID_W * GRID_H)
  /** 1 where a claimed cell was taken with slow draw (2× points, magenta) */
  slow = new Uint8Array(GRID_W * GRID_H)

  private seen = new Uint8Array(GRID_W * GRID_H)
  private stack = new Int32Array(GRID_W * GRID_H)

  constructor() {
    this.reset()
  }

  idx(x: number, y: number): number {
    return y * this.w + x
  }
  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.w && y >= 0 && y < this.h
  }
  get(x: number, y: number): number {
    return this.cells[y * this.w + x]
  }

  reset() {
    this.cells.fill(UNCLAIMED)
    this.slow.fill(0)
    for (let x = 0; x < this.w; x++) {
      this.cells[x] = BORDER
      this.cells[(this.h - 1) * this.w + x] = BORDER
    }
    for (let y = 0; y < this.h; y++) {
      this.cells[y * this.w] = BORDER
      this.cells[y * this.w + this.w - 1] = BORDER
    }
  }

  pct(): number {
    let n = 0
    for (let y = 1; y < this.h - 1; y++) {
      const row = y * this.w
      for (let x = 1; x < this.w - 1; x++) {
        if (this.cells[row + x] === CLAIMED) n++
      }
    }
    return (n / INTERIOR) * 100
  }

  /** nearest UNCLAIMED cell to (x,y), searching a small spiral; null if none close */
  private nearestUnclaimed(x: number, y: number): number {
    for (let r = 0; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (this.inBounds(nx, ny) && this.cells[this.idx(nx, ny)] === UNCLAIMED) {
            return this.idx(nx, ny)
          }
        }
      }
    }
    return -1
  }

  /** flood from `start` over UNCLAIMED cells, marking this.seen */
  private flood(start: number) {
    const { cells, seen, stack, w, h } = this
    let sp = 0
    seen[start] = 1
    stack[sp++] = start
    while (sp > 0) {
      const i = stack[--sp]
      const x = i % w
      const y = (i / w) | 0
      for (let d = 0; d < 4; d++) {
        const nx = x + NB4_X[d]
        const ny = y + NB4_Y[d]
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue
        const ni = ny * w + nx
        if (cells[ni] === UNCLAIMED && !seen[ni]) {
          seen[ni] = 1
          stack[sp++] = ni
        }
      }
    }
  }

  /**
   * Close a trail: cells unreachable from any qix become claimed.
   * `trail` is the list of TRAIL cell indices (in draw order).
   */
  claim(trail: number[], qixCells: Array<{ x: number; y: number }>, slowMode: boolean): ClaimResult {
    const { cells, seen, w, h } = this
    for (const i of trail) cells[i] = BORDER

    seen.fill(0)
    const qixIdx: number[] = []
    for (const q of qixCells) {
      let qi = this.idx(
        Math.max(1, Math.min(w - 2, Math.round(q.x))),
        Math.max(1, Math.min(h - 2, Math.round(q.y)))
      )
      if (cells[qi] !== UNCLAIMED) qi = this.nearestUnclaimed(qi % w, (qi / w) | 0)
      qixIdx.push(qi)
      if (qi >= 0 && !seen[qi]) this.flood(qi)
    }

    const newCells: number[] = []
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === UNCLAIMED && !seen[i]) {
        cells[i] = CLAIMED
        this.slow[i] = slowMode ? 1 : 0
        newCells.push(i)
      }
    }

    // border lines fully swallowed by claims are no longer walkable
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (cells[i] !== BORDER) continue
        let open = false
        for (let dy = -1; dy <= 1 && !open; dy++) {
          for (let dx = -1; dx <= 1 && !open; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && nx < w && ny >= 0 && ny < h && cells[ny * w + nx] === UNCLAIMED) {
              open = true
            }
          }
        }
        if (!open) {
          cells[i] = CLAIMED
          this.slow[i] = slowMode ? 1 : 0
          newCells.push(i)
        }
      }
    }

    let separated = false
    if (qixIdx.length === 2 && qixIdx[0] >= 0 && qixIdx[1] >= 0) {
      seen.fill(0)
      this.flood(qixIdx[0])
      separated = !seen[qixIdx[1]]
    }

    return { newCells, pct: this.pct(), separated }
  }

  /** BFS to the nearest walkable BORDER cell (used to rescue player/sparx after a claim) */
  nearestBorder(x: number, y: number): { x: number; y: number } {
    const { cells, seen, stack, w, h } = this
    seen.fill(0)
    let head = 0
    let tail = 0
    const start = this.idx(x, y)
    seen[start] = 1
    stack[tail++] = start
    while (head < tail) {
      const i = stack[head++]
      const ix = i % w
      const iy = (i / w) | 0
      if (cells[i] === BORDER) return { x: ix, y: iy }
      for (let d = 0; d < 4; d++) {
        const nx = ix + NB4_X[d]
        const ny = iy + NB4_Y[d]
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue
        const ni = ny * w + nx
        if (!seen[ni]) {
          seen[ni] = 1
          stack[tail++] = ni
        }
      }
    }
    return { x, y }
  }
}

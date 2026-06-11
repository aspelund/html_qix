// Direction indices: 0 up (cy-1), 1 right, 2 down, 3 left
export const DIR_X = [0, 1, 0, -1]
export const DIR_Y = [-1, 0, 1, 0]

const DIR_KEYS: Record<string, number> = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
}

export class Input {
  /** held direction keys, oldest → newest (last pressed wins) */
  private dirStack: number[] = []
  fast = false // Space held
  slow = false // Shift held
  focusHeld = false // X held — bullet time

  private edges = new Set<string>()
  private gestureHooks: Array<() => void> = []

  constructor() {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault()
      }
      this.fireGesture()
      if (e.repeat) return
      const d = DIR_KEYS[e.code]
      if (d !== undefined) {
        this.dirStack = this.dirStack.filter((v) => v !== d)
        this.dirStack.push(d)
      }
      if (e.code === 'Space') this.fast = true
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.slow = true
      if (e.code === 'KeyX') this.focusHeld = true
      if (e.code === 'Enter') this.edges.add('enter')
      if (e.code === 'KeyP' || e.code === 'Escape') this.edges.add('pause')
      if (e.code === 'KeyF') this.edges.add('fullscreen')
      if (e.code === 'KeyM') this.edges.add('mute')
    })
    addEventListener('keyup', (e) => {
      const d = DIR_KEYS[e.code]
      if (d !== undefined) this.dirStack = this.dirStack.filter((v) => v !== d)
      if (e.code === 'Space') this.fast = false
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.slow = false
      if (e.code === 'KeyX') this.focusHeld = false
    })
    addEventListener('pointerdown', () => this.fireGesture())
    // dropped keys when the window loses focus would otherwise stick forever
    addEventListener('blur', () => {
      this.dirStack = []
      this.fast = this.slow = this.focusHeld = false
    })
  }

  /** held dirs, newest first — try each until one is a legal move */
  get dirs(): number[] {
    return [...this.dirStack].reverse()
  }

  get drawHeld(): boolean {
    return this.fast || this.slow
  }

  /** one-shot key press; consuming clears it */
  consume(name: 'enter' | 'pause' | 'fullscreen' | 'mute'): boolean {
    if (this.edges.has(name)) {
      this.edges.delete(name)
      return true
    }
    return false
  }

  /** run fn on the first user gesture (for AudioContext unlock) */
  onFirstGesture(fn: () => void) {
    this.gestureHooks.push(fn)
  }
  private fireGesture() {
    if (this.gestureHooks.length) {
      const hooks = this.gestureHooks
      this.gestureHooks = []
      for (const fn of hooks) fn()
    }
  }
}

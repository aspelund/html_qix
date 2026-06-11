import type { Game } from '../game/game'

const $ = (id: string) => document.getElementById(id)!

export class Hud {
  hiScore = Number(localStorage.getItem('qix2026.hi') ?? 0)

  private score = $('score')
  private hi = $('hiscore')
  private pct = $('pct-num')
  private barFill = $('barfill')
  private lives = $('lives')
  private level = $('level')
  private hud = $('hud')
  private title = $('title')
  private panel = $('panel')
  private panelTitle = $('panel-title')
  private panelLines = $('panel-lines')
  private panelHint = $('panel-hint')
  private toastEl = $('toast')
  private flashEl = $('flash')
  private modeFast = $('mode-fast')
  private modeSlow = $('mode-slow')
  private modeFocus = $('mode-focus')
  private focusFill = $('focusfill')
  private comboEl = $('combo')
  private buffsEl = $('buffs')
  private toastTimer = 0
  private lastCombo = 0

  update(game: Game, fastHeld: boolean, slowHeld: boolean) {
    this.score.textContent = String(game.score).padStart(7, '0')
    if (game.score > this.hiScore) {
      this.hiScore = game.score
      localStorage.setItem('qix2026.hi', String(this.hiScore))
    }
    this.hi.textContent = String(this.hiScore).padStart(7, '0')
    this.pct.textContent = game.pct.toFixed(1)
    this.barFill.style.width = `${Math.min(100, game.pct)}%`
    this.lives.textContent = '◆'.repeat(Math.max(0, game.lives))
    this.level.textContent = String(game.level)

    this.modeFast.classList.toggle('on', fastHeld)
    this.modeSlow.classList.toggle('on', slowHeld)
    this.modeFocus.classList.toggle('on', game.focusing)
    this.focusFill.style.width = `${Math.round(game.focus * 100)}%`
    this.focusFill.classList.toggle('low', game.focus < 0.25)

    // combo badge with a pop when it climbs
    const showCombo = game.combo > 1 && game.comboT > 0
    this.comboEl.classList.toggle('hidden', !showCombo)
    if (showCombo) {
      this.comboEl.textContent = `COMBO ×${game.combo}`
      if (game.combo !== this.lastCombo) {
        this.comboEl.classList.remove('pop')
        void (this.comboEl as HTMLElement).offsetWidth
        this.comboEl.classList.add('pop')
      }
    }
    this.lastCombo = game.combo

    // active buff chips
    const chips: Array<[string, string]> = []
    if (game.buffs.surge > 0) chips.push(['surge', `⚡ SURGE ${Math.ceil(game.buffs.surge)}`])
    if (game.buffs.shield) chips.push(['shield', '⬡ SHIELD'])
    if (game.buffs.phase > 0) chips.push(['phase', `◈ PHASE ${Math.ceil(game.buffs.phase)}`])
    if (game.qixFrozen > 0) chips.push(['frozen', `❄ FROZEN ${Math.ceil(game.qixFrozen)}`])
    this.buffsEl.replaceChildren(
      ...chips.map(([cls, text]) => {
        const span = document.createElement('span')
        span.className = `chip ${cls}`
        span.textContent = text
        return span
      })
    )

    const inGame = game.state !== 'title'
    this.hud.classList.toggle('hidden', !inGame)
    document.body.classList.toggle('playing', game.state === 'playing')
  }

  showTitle() {
    this.title.classList.remove('hidden')
    this.title.classList.remove('ignite')
    void (this.title as HTMLElement).offsetWidth // restart the ignite animation
    this.title.classList.add('ignite')
  }
  hideTitle() {
    this.title.classList.add('hidden')
  }

  showPanel(title: string, lines: string[], hint: string, accent = '') {
    this.panelTitle.textContent = title
    this.panelTitle.className = accent ? `p-title ${accent}` : 'p-title'
    this.panelLines.replaceChildren(
      ...lines.map((l) => {
        const div = document.createElement('div')
        div.textContent = l
        return div
      })
    )
    this.panelHint.textContent = hint
    this.panel.classList.remove('hidden')
  }
  hidePanel() {
    this.panel.classList.add('hidden')
  }

  toast(msg: string) {
    this.toastEl.textContent = msg
    this.toastEl.classList.remove('show')
    void (this.toastEl as HTMLElement).offsetWidth
    this.toastEl.classList.add('show')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 1600)
  }

  flash() {
    this.flashEl.classList.remove('on')
    void (this.flashEl as HTMLElement).offsetWidth
    this.flashEl.classList.add('on')
  }
}

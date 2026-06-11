import './style.css'
import { Game } from './game/game'
import { Renderer3D } from './render/renderer3d'
import { Hud } from './ui/hud'
import { Input } from './input'
import { Sfx } from './audio'

const canvas = document.getElementById('game') as HTMLCanvasElement
const game = new Game()
const renderer = new Renderer3D(canvas, game)
const hud = new Hud()
const input = new Input()
const sfx = new Sfx()

input.onFirstGesture(() => sfx.unlock())
hud.showTitle()

// debug/test handle
;(window as unknown as { __game: Game }).__game = game

const DEATH_MSG = {
  qix: 'DISSOLVED BY THE QIX',
  sparx: 'ZAPPED BY A SPARX',
  fuse: 'BURNED BY YOUR OWN FUSE',
  mine: 'SHREDDED BY A SEEKER MINE',
  pulsar: 'CLIPPED BY A PULSAR WAVE',
  ship: 'RAMMED BY A HUNTER SHIP',
  bolt: 'TAGGED BY A PLASMA BOLT',
} as const

const PICKUP_MSG = {
  surge: '⚡ SURGE — SPEED BOOST',
  shield: '⬡ SHIELD UP',
  phase: '◈ PHASE — STIX UNCUTTABLE',
} as const

function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen()
  } else {
    void document.documentElement.requestFullscreen().catch(() => {})
  }
}

function startOrAdvance() {
  switch (game.state) {
    case 'title':
      game.startGame()
      hud.hideTitle()
      // the user asked for fullscreen — Enter is our user gesture
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => {})
      }
      break
    case 'levelclear':
      hud.hidePanel()
      game.nextLevel()
      break
    case 'gameover':
      hud.hidePanel()
      game.startGame()
      break
    case 'paused':
      hud.hidePanel()
      game.togglePause()
      break
    default:
      break
  }
}

let wasDrawing = false
let wasFocusing = false
let last = performance.now()

function frame(now: number) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now

  // one-shot keys
  if (input.consume('enter')) startOrAdvance()
  if (input.consume('fullscreen')) toggleFullscreen()
  if (input.consume('mute')) {
    sfx.muted = !sfx.muted
    hud.toast(sfx.muted ? 'SOUND OFF' : 'SOUND ON')
  }
  if (input.consume('pause') && (game.state === 'playing' || game.state === 'paused')) {
    game.togglePause()
    if (game.state === 'paused') {
      hud.showPanel('PAUSED', ['the field is holding its breath'], 'P — RESUME')
    } else {
      hud.hidePanel()
    }
  }

  game.update(dt, input)

  for (const ev of game.drainEvents()) {
    renderer.onEvent(ev)
    switch (ev.type) {
      case 'start':
        sfx.start()
        break
      case 'claim': {
        sfx.claim(ev.cells.length > 1800)
        if (ev.combo > 1) sfx.combo(ev.combo)
        const parts: string[] = []
        if (ev.closeCall) parts.push('CLOSE CALL ×2')
        if (ev.combo > 1) parts.push(`COMBO ×${ev.combo}`)
        if (parts.length) hud.toast(`${parts.join('  ·  ')}  +${ev.gained}`)
        break
      }
      case 'orb':
        sfx.orb(ev.kind)
        hud.toast(ev.kind === 'gem' ? `+${1500} RELIC` : ev.kind === 'life' ? 'EXTRA LIFE' : 'QIX FROZEN')
        break
      case 'pickup':
        sfx.pickup(ev.kind)
        hud.toast(PICKUP_MSG[ev.kind])
        break
      case 'shieldbreak':
        sfx.shieldBreak()
        hud.toast('⬡ SHIELD DOWN')
        break
      case 'minearm':
        sfx.mineArm()
        break
      case 'detonate':
        sfx.detonate()
        break
      case 'crush':
        sfx.crush()
        hud.toast(
          ev.what === 'mine' ? 'MINE CRUSHED +750' : ev.what === 'pulsar' ? 'PULSAR CRUSHED +750' : 'SHIP CRUSHED +750'
        )
        break
      case 'dash':
        sfx.dash()
        break
      case 'fire':
        sfx.fire()
        break
      case 'death':
        sfx.death()
        hud.flash()
        hud.toast(DEATH_MSG[ev.cause])
        break
      case 'levelclear':
        sfx.levelClear()
        if (ev.split) sfx.split()
        hud.showPanel(
          ev.split ? 'QIX SPLIT' : 'SECTOR CLEARED',
          [
            `FIELD CLAIMED — ${ev.pct.toFixed(1)}%`,
            `THRESHOLD BONUS  +${ev.bonus}`,
            ...(ev.split ? ['TWIN QIX DIVIDED  +15000'] : []),
          ],
          'ENTER — NEXT SECTOR',
          ev.split ? 'split' : ''
        )
        break
      case 'gameover':
        sfx.gameOver()
        hud.showPanel(
          'SIGNAL LOST',
          [
            `FINAL SCORE  ${String(game.score).padStart(7, '0')}`,
            `BEST  ${String(Math.max(hud.hiScore, game.score)).padStart(7, '0')}`,
            `SECTOR ${game.level} — ${game.pct.toFixed(1)}% CLAIMED`,
          ],
          'ENTER — REBOOT'
        )
        break
      case 'drawstart':
        sfx.drawStart()
        break
      default:
        break
    }
  }

  if (game.fuse.active && game.state === 'playing') sfx.fuseTick(now / 1000)
  if (game.player.drawing !== wasDrawing) wasDrawing = game.player.drawing
  if (game.focusing !== wasFocusing) {
    if (game.focusing) sfx.focusOn()
    else sfx.focusOff()
    wasFocusing = game.focusing
  }

  renderer.update(dt)
  hud.update(game, input.fast, input.slow)
}

requestAnimationFrame(frame)

// auto-pause when the tab loses visibility
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') {
    game.togglePause()
    hud.showPanel('PAUSED', ['the field is holding its breath'], 'P — RESUME')
  }
})

// clicking the start button also works (and is a gesture for fullscreen/audio)
document.getElementById('start-btn')?.addEventListener('click', startOrAdvance)

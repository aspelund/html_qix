import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

await page.goto('http://localhost:5173')
await page.waitForFunction(() => !!window.__game)
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  if ((await page.evaluate(() => window.__game.state)) === 'playing') break
}
// tap the event stream
await page.evaluate(() => {
  const g = window.__game
  const orig = g.drainEvents.bind(g)
  window.__events = []
  g.drainEvents = () => {
    const e = orig()
    window.__events.push(...e.map((x) => x.type + (x.kind ? ':' + x.kind : '') + (x.what ? ':' + x.what : '')))
    return e
  }
})
const events = () => page.evaluate(() => window.__events.splice(0))

// ── 1. drive-through booster (radius pickup): put a surge 3 cells beside the draw path
await page.evaluate(() => {
  window.__game.boosters = [{ x: 91, y: 95, kind: 'surge', life: 99 }]
})
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.buffs.surge > 0 || window.__game.player.y < 80, null, { timeout: 15000 })
const surge = await page.evaluate(() => ({ surge: +window.__game.buffs.surge.toFixed(1), boosters: window.__game.boosters.length }))
console.log('1 surge drive-through:', surge, await events())

// ── 2. phase: stix uncuttable — park the qix segment directly on the trail
await page.evaluate(() => {
  const g = window.__game
  g.buffs.phase = 30
  g.qixFrozen = 30
  const q = g.qix[0]
  const i = g.player.trail[2]
  q.e1x = i % 176; q.e1y = (i / 176) | 0
  q.e2x = q.e1x + 1; q.e2y = q.e1y
})
await page.waitForTimeout(600)
const phaseOk = await page.evaluate(() => ({ state: window.__game.state, lives: window.__game.lives, phase: +window.__game.buffs.phase.toFixed(0) }))
console.log('2 phase blocks qix-cut:', phaseOk)
// drop phase with the qix still on the trail → should die now
await page.evaluate(() => { window.__game.buffs.phase = 0 })
await page.waitForFunction(() => window.__game.state === 'dying', null, { timeout: 5000 })
console.log('2b phase off → cut works:', await page.evaluate(() => window.__game.state))
await page.keyboard.up('ArrowUp')
await page.keyboard.up('Space')
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 })
await page.evaluate(() => { window.__game.qixFrozen = 0 })

// ── 3. shield absorbs a sparx hit, trail survives
await page.evaluate(() => {
  const g = window.__game
  g.buffs.shield = true
  g.sparx[0].x = g.player.x; g.sparx[0].y = g.player.y; g.sparx[0].dir = -1
})
await page.waitForTimeout(800)
const shield = await page.evaluate(() => ({
  state: window.__game.state, lives: window.__game.lives,
  shield: window.__game.buffs.shield, invuln: window.__game.player.invuln > 0,
}))
console.log('3 shield absorb:', shield, await events())

// ── 4. level 2: mines + quicksand present; mine arms, chases, detonates
await page.evaluate(() => { window.__game['levelClear'](false) })
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
const l2 = await page.evaluate(() => ({
  level: window.__game.level, mines: window.__game.mines.length, sand: window.__game.sand.length,
  pulsars: window.__game.pulsars.length,
}))
console.log('4 level 2 spawns:', l2)
// pull a mine right next to the player and start drawing → it must arm
await page.evaluate(() => {
  const g = window.__game
  g.mines[0].x = g.player.x + 8; g.mines[0].y = g.player.y - 8; g.mines[0].state = 'idle'; g.mines[0].t = 0
  g.buffs.shield = false
})
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.mines[0] && window.__game.mines[0].state !== 'idle', null, { timeout: 10000 })
console.log('4b mine armed:', await page.evaluate(() => window.__game.mines[0].state))
await page.waitForFunction(() => window.__game.state === 'dying' || window.__game.mines.length === 0, null, { timeout: 15000 })
const afterMine = await page.evaluate(() => ({ state: window.__game.state, lives: window.__game.lives }))
console.log('4c mine detonated:', afterMine, await events())
await page.keyboard.up('ArrowUp')
await page.keyboard.up('Space')
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 })

// ── 5. quicksand slows: measure cells moved per wall-second inside vs outside
const measure = async () => {
  await page.keyboard.down('ArrowLeft')
  const x0 = await page.evaluate(() => window.__game.player.x + 0)
  await page.waitForTimeout(1000)
  const x1 = await page.evaluate(() => window.__game.player.x + 0)
  await page.keyboard.up('ArrowLeft')
  return Math.abs(x1 - x0)
}
await page.evaluate(() => { window.__game.sand = [] })
const clear = await measure()
await page.evaluate(() => {
  const g = window.__game
  g.sand = [{ x: g.player.x - 30, y: g.player.y, rx: 60, ry: 30 }]
})
const sandy = await measure()
console.log('5 quicksand: cells/s clear', clear, 'vs in sand', sandy, '→ ratio', (sandy / clear).toFixed(2))

// ── 6. level 3: pulsar ring kills mid-draw
await page.evaluate(() => { window.__game['levelClear'](false) })
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
const l3 = await page.evaluate(() => ({ level: window.__game.level, pulsars: window.__game.pulsars.length }))
await page.evaluate(() => {
  const g = window.__game
  g.qixFrozen = 60
  g.sparx = []
  g.mines = []
  g.sand = []
})
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.trail.length > 5, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp') // stand mid-field (fuse takes a while)
await page.evaluate(() => {
  const g = window.__game
  const pu = g.pulsars[0]
  const p = g.playerRenderPos()
  pu.x = Math.round(p.x) + 8; pu.y = Math.round(p.y)
  pu.phase = 0.05 // ring about to sweep over the player at r≈8
})
await page.waitForFunction(() => window.__game.state === 'dying', null, { timeout: 6000 })
const pulsarDeath = await page.evaluate(() => window.__game.deathCause)
console.log('6 pulsar:', l3, 'death cause:', pulsarDeath)
await page.keyboard.up('Space')

console.log('errors:', errors.length ? errors : 'none')
await browser.close()

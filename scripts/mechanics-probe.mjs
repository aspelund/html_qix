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

const drawRect = async (upTo, rightTo) => {
  await page.keyboard.down('Space')
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction((y) => window.__game.player.y <= y || !window.__game.player.drawing, upTo, { timeout: 20000 })
  await page.keyboard.up('ArrowUp')
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction((x) => window.__game.player.x >= x || !window.__game.player.drawing, rightTo, { timeout: 20000 })
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForFunction(() => !window.__game.player.drawing, null, { timeout: 20000 })
  await page.keyboard.up('ArrowDown')
  await page.keyboard.up('Space')
}

// ── orbs: plant a gem inside the upcoming claim, and one directly on the draw path
await page.evaluate(() => {
  const g = window.__game
  g.orbs = [
    { x: 100, y: 95, kind: 'gem' },    // inside rect 1 → captured by enclosure
    { x: 88, y: 100, kind: 'freeze' }, // on the up-stroke → captured by touch
    { x: 30, y: 30, kind: 'life' },    // far away → stays
  ]
})
const score0 = await page.evaluate(() => window.__game.score)
await drawRect(80, 120)
let s = await page.evaluate(() => {
  const g = window.__game
  return { score: g.score, orbs: g.orbs.map(o => o.kind), frozen: +g.qixFrozen.toFixed(1), combo: g.combo, pct: +g.pct.toFixed(1) }
})
console.log('claim1 + orbs:', s, 'gained:', s.score - score0)

// ── combo: second claim inside the window → combo ×2
await page.keyboard.down('ArrowLeft')
await page.waitForFunction(() => window.__game.player.x <= 60, null, { timeout: 20000 })
await page.keyboard.up('ArrowLeft')
await drawRect(85, 80)
s = await page.evaluate(() => {
  const g = window.__game
  return { combo: g.combo, comboT: +g.comboT.toFixed(1), score: g.score, pct: +g.pct.toFixed(1) }
})
console.log('claim2 combo:', s)

// ── close call: freeze qix, park its segment 5 cells from the player mid-draw
await page.keyboard.down('ArrowLeft')
await page.waitForFunction(() => window.__game.player.x <= 40, null, { timeout: 20000 })
await page.keyboard.up('ArrowLeft')
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.trail.length > 6, null, { timeout: 20000 })
await page.evaluate(() => {
  const g = window.__game
  g.qixFrozen = 30
  const q = g.qix[0]
  const p = g.player
  q.e1x = p.x + 5; q.e1y = p.y; q.e2x = p.x + 6; q.e2y = p.y
})
await page.waitForTimeout(400) // a few frames to register the brush
const cc = await page.evaluate(() => window.__game['closeCall'])
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowDown')
await page.waitForFunction(() => !window.__game.player.drawing, null, { timeout: 20000 })
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
s = await page.evaluate(() => ({ state: window.__game.state, lives: window.__game.lives }))
console.log('close call flag mid-draw:', cc, s)
await page.evaluate(() => { window.__game.qixFrozen = 0 })

// ── rage: set pct high, qix should close distance on the player
const distAt = () => page.evaluate(() => {
  const g = window.__game
  const q = g.qix[0]
  return Math.hypot(q.x - g.player.x, q.y - g.player.y)
})
await page.evaluate(() => { window.__game.pct = 72 })
const rage = await page.evaluate(() => +window.__game.rage.toFixed(2))
const d0 = await distAt()
await page.waitForTimeout(4000)
const d1 = await distAt()
console.log('rage:', rage, 'qix distance', d0.toFixed(0), '→', d1.toFixed(0))
await page.evaluate(() => { window.__game.pct = 10 })

// ── focus: hold X, meter drains, world slows
const before = await page.evaluate(() => ({ f: window.__game.focus, t: window.__game.time }))
await page.keyboard.down('KeyX')
await page.waitForTimeout(1500)
const during = await page.evaluate(() => ({ f: +window.__game.focus.toFixed(2), focusing: window.__game.focusing }))
await page.screenshot({ path: 'scripts/shots/17-focus.png' })
await page.keyboard.up('KeyX')
await page.waitForTimeout(800)
const after = await page.evaluate(() => ({ f: +window.__game.focus.toFixed(2), focusing: window.__game.focusing }))
console.log('focus:', before.f, '→', during, '→', after)

await page.screenshot({ path: 'scripts/shots/18-mechanics.png' })
console.log('errors:', errors.length ? errors : 'none')
await browser.close()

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

const teleport = (x, y) => page.evaluate(([tx, ty]) => {
  const p = window.__game.player
  p.x = tx; p.y = ty; p.dir = -1; p.prog = 0; p.lastDir = -1
}, [x, y])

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

// claim 1 (start of combo chain)
await drawRect(90, 100)
let s = await page.evaluate(() => ({ combo: window.__game.combo, score: window.__game.score, pct: +window.__game.pct.toFixed(1) }))
console.log('claim1:', s)

// claim 2 within the window → combo ×2
await teleport(50, 109)
const scoreBefore = await page.evaluate(() => window.__game.score)
await drawRect(92, 65)
s = await page.evaluate(() => ({ combo: window.__game.combo, comboT: +window.__game.comboT.toFixed(1), gained: window.__game.score }))
console.log('claim2 combo:', s, 'delta:', s.gained - scoreBefore)

// close call: freeze qix, park its segment 5 cells from the drawing player
await teleport(25, 109)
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
await page.waitForTimeout(400)
const cc = await page.evaluate(() => window.__game['closeCall'])
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowDown')
await page.waitForFunction(() => !window.__game.player.drawing, null, { timeout: 20000 })
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
const cc2 = await page.evaluate(() => ({ lives: window.__game.lives, state: window.__game.state }))
console.log('close call flag:', cc, cc2)
await page.evaluate(() => { window.__game.qixFrozen = 0 })

// rage: qix should close in on the player
await page.evaluate(() => { window.__game.pct = 72 })
const rage = await page.evaluate(() => +window.__game.rage.toFixed(2))
const distAt = () => page.evaluate(() => {
  const g = window.__game
  return Math.hypot(g.qix[0].x - g.player.x, g.qix[0].y - g.player.y)
})
const d0 = await distAt()
await page.waitForTimeout(4000)
const d1 = await distAt()
console.log('rage:', rage, 'qix distance', d0.toFixed(0), '→', d1.toFixed(0))
await page.evaluate(() => { window.__game.pct = 10 })

// focus: hold X → meter drains, world slows; release → regen
await page.keyboard.down('KeyX')
await page.waitForTimeout(1500)
const during = await page.evaluate(() => ({ f: +window.__game.focus.toFixed(2), focusing: window.__game.focusing }))
await page.screenshot({ path: 'scripts/shots/17-focus.png' })
await page.keyboard.up('KeyX')
await page.waitForTimeout(1000)
const after = await page.evaluate(() => ({ f: +window.__game.focus.toFixed(2), focusing: window.__game.focusing }))
console.log('focus: 1 →', during, '→', after)

await page.screenshot({ path: 'scripts/shots/18-mechanics.png' })
console.log('errors:', errors.length ? errors : 'none')
await browser.close()

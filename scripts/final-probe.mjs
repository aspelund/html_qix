import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console.error] ' + m.text()) })

await page.goto('http://localhost:5173')
await page.waitForFunction(() => !!window.__game)
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  if ((await page.evaluate(() => window.__game.state)) === 'playing') break
}
const state = () => page.evaluate(() => window.__game.state)
const snap = () => page.evaluate(() => {
  const g = window.__game
  return { state: g.state, lives: g.lives, pct: +g.pct.toFixed(1), score: g.score, level: g.level }
})

// 1) sparx kill: teleport a sparx onto the player
await page.evaluate(() => {
  const g = window.__game
  g.sparx[0].x = g.player.x; g.sparx[0].y = g.player.y; g.sparx[0].dir = -1
})
await page.waitForFunction(() => window.__game.state === 'dying', null, { timeout: 5000 })
console.log('sparx kill ✓', await snap())
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 })
console.log('respawned ✓', await snap())

// screenshot mid-game with sparx + larger qix visible
await page.waitForTimeout(1500)
await page.screenshot({ path: 'scripts/shots/10-final-look.png' })

// 2) qix kill: start drawing, then drop the qix segment onto the player
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.trail.length > 8, null, { timeout: 15000 })
await page.evaluate(() => {
  const g = window.__game
  const q = g.qix[0]
  q.x = g.player.x; q.y = g.player.y - 2
})
await page.waitForFunction(() => window.__game.state === 'dying', null, { timeout: 5000 })
await page.keyboard.up('ArrowUp'); await page.keyboard.up('Space')
console.log('qix kill ✓', await snap())
await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 })

// 3) level clear FSM (direct call — UI/FSM wiring check)
await page.evaluate(() => { window.__game.pct = 76.2; window.__game['levelClear'](false) })
await page.waitForTimeout(400)
const panelTitle = await page.locator('#panel-title').textContent()
console.log('levelclear panel:', panelTitle, await snap())
await page.screenshot({ path: 'scripts/shots/11-sector-cleared.png' })
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
console.log('next sector ✓', await snap())

// 4) game over: 1 life left, die twice
await page.evaluate(() => { window.__game.lives = 1 })
await page.evaluate(() => {
  const g = window.__game
  g.sparx[0].x = g.player.x; g.sparx[0].y = g.player.y; g.sparx[0].dir = -1
})
await page.waitForFunction(() => window.__game.state === 'gameover', null, { timeout: 15000 })
const goTitle = await page.locator('#panel-title').textContent()
console.log('gameover ✓', goTitle, await snap())
await page.screenshot({ path: 'scripts/shots/12-gameover.png' })
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
console.log('reboot ✓', await snap())

console.log('errors:', errors.length ? errors : 'none')
await browser.close()

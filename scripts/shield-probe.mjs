import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto('http://localhost:5173')
await page.waitForFunction(() => !!window.__game)
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  if ((await page.evaluate(() => window.__game.state)) === 'playing') break
}
await page.evaluate(() => {
  const g = window.__game
  const orig = g.drainEvents.bind(g)
  window.__events = []
  g.drainEvents = () => { const e = orig(); window.__events.push(...e.map((x) => x.type)); return e }
})
// fresh start: invuln is 0. Give shield, start drawing (trail must survive), sparx can't reach a drawer —
// so test with the qix segment instead (kills drawers).
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.trail.length > 10, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
const trailBefore = await page.evaluate(() => window.__game.player.trail.length)
await page.evaluate(() => {
  const g = window.__game
  g.buffs.shield = true
  g.qixFrozen = 60
  const q = g.qix[0]
  const p = g.playerRenderPos()
  q.e1x = p.x; q.e1y = p.y; q.e2x = p.x + 1; q.e2y = p.y // segment ON the marker → lethal hit
})
await page.waitForFunction(() => window.__events.includes('shieldbreak'), null, { timeout: 6000 })
const after = await page.evaluate(() => ({
  state: window.__game.state,
  lives: window.__game.lives,
  shield: window.__game.buffs.shield,
  drawing: window.__game.player.drawing,
  trail: window.__game.player.trail.length,
  invuln: +window.__game.player.invuln.toFixed(1),
}))
console.log('shield absorb:', after, 'trail before:', trailBefore)
await page.keyboard.up('Space')
await browser.close()

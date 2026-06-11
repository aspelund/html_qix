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
// pin both sparx inside the bottom-border segment that the claim will swallow
await page.evaluate(() => {
  const g = window.__game
  g.sparx.forEach((s, i) => {
    s.x = 98 + i * 6; s.y = 109; s.px = s.x; s.py = s.y; s.dir = -1; s.prog = 0
  })
})
// rectangle: up from (88,109), right to 120, down to the border
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.y <= 79, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowRight')
await page.waitForFunction(() => window.__game.player.x >= 120 || !window.__game.player.drawing, null, { timeout: 15000 })
await page.keyboard.up('ArrowRight')
await page.keyboard.down('ArrowDown')
await page.waitForFunction(() => !window.__game.player.drawing, null, { timeout: 15000 })
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
await page.waitForTimeout(300)
console.log(await page.evaluate(() => {
  const g = window.__game
  const p = g.player
  return {
    state: g.state,
    lives: g.lives,
    pct: +g.pct.toFixed(1),
    player: `(${p.x},${p.y})`,
    sparx: g.sparx.map((s) => {
      const d = Math.max(Math.abs(s.x - p.x), Math.abs(s.y - p.y))
      return `(${s.x},${s.y}) dist=${d}`
    }),
  }
}))
await browser.close()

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
// orb 2.5 cells beside the draw path, and one 5 cells off (must NOT collect)
await page.evaluate(() => {
  const g = window.__game
  g.orbs = [
    { x: 90.5, y: 95, kind: 'gem' },  // 2.5 right of the x=88 up-stroke
    { x: 93, y: 70, kind: 'life' },   // 5 off — out of reach
  ]
})
const s0 = await page.evaluate(() => window.__game.score)
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.y < 60, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
await page.keyboard.up('Space')
console.log(await page.evaluate((s0) => {
  const g = window.__game
  return { collected: g.score - s0 === 1500, remaining: g.orbs.map(o => o.kind), score: g.score - s0 }
}, s0))
await browser.close()

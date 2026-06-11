import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5173')
await page.waitForFunction(() => !!window.__game)
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  if ((await page.evaluate(() => window.__game.state)) === 'playing') break
}
await page.waitForTimeout(6000)
console.log(await page.evaluate(() => {
  const g = window.__game
  return {
    sparx: g.sparx.map(s => `(${s.x},${s.y})`),
    player: `(${g.player.x},${g.player.y})`,
    qix: g.qix.map(q => `c(${q.x.toFixed(0)},${q.y.toFixed(0)}) e1(${q.e1x.toFixed(0)},${q.e1y.toFixed(0)}) e2(${q.e2x.toFixed(0)},${q.e2y.toFixed(0)})`),
  }
}))
await page.screenshot({ path: 'scripts/shots/16-where.png' })
await browser.close()

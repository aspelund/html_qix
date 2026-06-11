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
for (let i = 0; i < 4; i++) {
  await page.evaluate(() => { window.__game['levelClear'](false) })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}
// stage: corsair left, interceptor right aiming at the player, bolt in flight
await page.evaluate(() => {
  const g = window.__game
  g.qixFrozen = 120
  g.sand = [{ x: 130, y: 80, rx: 14, ry: 9 }]
  g.mines[0] && (g.mines[0].x = 40, g.mines[0].y = 30)
  const inter = g.ships.find((s) => s.kind === 'interceptor')
  const cors = g.ships.find((s) => s.kind === 'corsair')
  if (inter) { inter.x = 120; inter.y = 45; inter.state = 'aim'; inter.t = -9; inter.heading = 2.4 }
  if (cors) { cors.x = 50; cors.y = 60; cors.heading = 0.5 }
  g.bolts.push({ x: 70, y: 75, heading: 1.2, life: 9 })
})
await page.waitForTimeout(250)
await page.screenshot({ path: 'scripts/shots/22-ships.png' })
await browser.close()
console.log('done')

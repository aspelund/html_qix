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
// jump to level 2, stage a scene: sand, mines, boosters, shield on
await page.evaluate(() => { window.__game['levelClear'](false) })
await page.keyboard.press('Enter')
await page.waitForTimeout(600)
await page.evaluate(() => {
  const g = window.__game
  g.sand = [
    { x: 60, y: 45, rx: 20, ry: 14 },
    { x: 125, y: 70, rx: 16, ry: 12 },
  ]
  g.boosters = [
    { x: 45, y: 85, kind: 'surge', life: 99 },
    { x: 130, y: 30, kind: 'phase', life: 99 },
  ]
  g.mines[0].x = 90; g.mines[0].y = 35
  g.buffs.shield = true
})
await page.waitForTimeout(900)
await page.screenshot({ path: 'scripts/shots/20-level2.png' })

// level 3 with a pulsar mid-ring
await page.evaluate(() => { window.__game['levelClear'](false) })
await page.keyboard.press('Enter')
await page.waitForTimeout(600)
await page.evaluate(() => {
  const g = window.__game
  g.pulsars[0].x = 88; g.pulsars[0].y = 55; g.pulsars[0].phase = 0.55
  g.sand = [{ x: 50, y: 75, rx: 18, ry: 12 }]
})
await page.waitForTimeout(120)
await page.screenshot({ path: 'scripts/shots/21-pulsar.png' })
await browser.close()
console.log('done')

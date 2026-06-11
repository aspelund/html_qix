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
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(1000)
  console.log(await page.evaluate(() => {
    const g = window.__game
    return { t: g.time.toFixed(1), sparx: g.sparx.map(s => `(${s.x},${s.y} dir${s.dir})`).join(' ') }
  }))
}
await browser.close()

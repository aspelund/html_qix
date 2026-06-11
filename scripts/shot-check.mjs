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
// claim once so a slab is visible, then show the cleared panel
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.y <= 79, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowRight')
await page.waitForFunction(() => window.__game.player.x >= 120, null, { timeout: 15000 })
await page.keyboard.up('ArrowRight')
await page.keyboard.down('ArrowDown')
await page.waitForFunction(() => !window.__game.player.drawing, null, { timeout: 15000 })
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
await page.waitForTimeout(700)
await page.screenshot({ path: 'scripts/shots/13-claimed-final.png' })
await page.evaluate(() => { window.__game.pct = 78.4; window.__game['levelClear'](false) })
await page.waitForTimeout(400)
await page.screenshot({ path: 'scripts/shots/14-cleared-final.png' })
await browser.close()
console.log('done')

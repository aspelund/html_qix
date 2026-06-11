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

// jump to sector 2 → one interceptor
await page.evaluate(() => { window.__game['levelClear'](false) })
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
const l2 = await page.evaluate(() => ({
  level: window.__game.level,
  ships: window.__game.ships.map((s) => s.kind),
}))
console.log('sector 2 ships:', l2)

// clear distractions, park the interceptor near the draw path with cooldown ready
await page.evaluate(() => {
  const g = window.__game
  g.mines = []; g.sand = []; g.qixFrozen = 60; g.sparx = []
  const s = g.ships[0]
  s.x = 70; s.y = 80; s.cooldown = 0.1; s.state = 'patrol'
})
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.ships[0] && window.__game.ships[0].state === 'aim', null, { timeout: 10000 })
console.log('interceptor aiming ✓')
await page.waitForFunction(() => window.__game.ships[0] && window.__game.ships[0].state === 'dash', null, { timeout: 10000 })
console.log('interceptor dashing ✓')
await page.waitForFunction(() => window.__game.state === 'dying' || window.__game.ships[0].state === 'patrol', null, { timeout: 10000 })
const afterDash = await page.evaluate(() => ({ state: window.__game.state, cause: window.__game.deathCause, lives: window.__game.lives }))
console.log('dash outcome:', afterDash)
await page.keyboard.up('ArrowUp')
await page.keyboard.up('Space')
if (afterDash.state === 'dying') {
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 })
}

// sector 5 → corsair fires a bolt; draw toward it and get tagged
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => { window.__game['levelClear'](false) })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}
const l5 = await page.evaluate(() => ({
  level: window.__game.level,
  ships: window.__game.ships.map((s) => s.kind),
  sparx: window.__game.sparx.length,
}))
console.log('sector 5 ships:', l5)
await page.evaluate(() => {
  const g = window.__game
  g.mines = []; g.sand = []; g.qixFrozen = 120; g.sparx = []; g.pulsars = []
  g.ships = g.ships.filter((s) => s.kind === 'corsair')
  const c = g.ships[0]
  c.x = 88; c.y = 60; c.cooldown = 0.1
})
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.bolts.length > 0, null, { timeout: 10000 })
console.log('corsair fired ✓ bolts:', await page.evaluate(() => window.__game.bolts.length))
await page.waitForFunction(() => window.__game.state === 'dying' || window.__game.bolts.length === 0, null, { timeout: 12000 })
console.log('bolt outcome:', await page.evaluate(() => ({ state: window.__game.state, cause: window.__game.deathCause })))
await page.keyboard.up('ArrowUp')
await page.keyboard.up('Space')

console.log('errors:', errors.length ? errors : 'none')
await browser.close()

// State-driven probe: drive a full claim by watching game state, not wall-clock.
import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (err) => console.log('[pageerror]', err.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log('[console.error]', msg.text())
})

await page.goto('http://localhost:5173')
await page.waitForFunction(() => !!window.__game)

const snap = () =>
  page.evaluate(() => {
    const g = window.__game
    return {
      state: g.state,
      x: g.player.x,
      y: g.player.y,
      drawing: g.player.drawing,
      trailLen: g.player.trail.length,
      pct: Number(g.pct.toFixed(2)),
      score: g.score,
      lives: g.lives,
    }
  })

// start (retry in case of slow first frames)
for (let i = 0; i < 5; i++) {
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  if ((await snap()).state === 'playing') break
}
console.log('started:', await snap())

// draw a rectangle: up 30 cells, right 24, back down to the border
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.y <= 79, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowRight')
await page.waitForFunction(() => window.__game.player.x >= 112, null, { timeout: 15000 })
await page.keyboard.up('ArrowRight')
console.log('mid-draw:', await snap())
await page.keyboard.down('ArrowDown')
await page.waitForFunction(
  () => !window.__game.player.drawing || window.__game.state !== 'playing',
  null,
  { timeout: 15000 }
)
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
const after = await snap()
console.log('after close:', after)
await page.waitForTimeout(1100) // sweep + slab rise
await page.screenshot({ path: 'scripts/shots/6-claim.png' })

// probe: slow draw (shift) — second claim in magenta
await page.keyboard.down('Shift')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.y <= 85 || !window.__game.player.drawing, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp')
await page.keyboard.down('ArrowLeft')
await page.waitForFunction(() => window.__game.player.x <= 60 || !window.__game.player.drawing, null, { timeout: 15000 })
await page.keyboard.up('ArrowLeft')
await page.keyboard.down('ArrowDown')
await page.waitForFunction(
  () => !window.__game.player.drawing || window.__game.state !== 'playing',
  null,
  { timeout: 15000 }
)
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Shift')
const after2 = await snap()
console.log('after slow claim:', after2)
await page.waitForTimeout(1100)
await page.screenshot({ path: 'scripts/shots/7-slow-claim.png' })

// probe: stand still mid-draw → fuse should chase and kill
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForFunction(() => window.__game.player.trail.length > 12, null, { timeout: 15000 })
await page.keyboard.up('ArrowUp') // freeze mid-field, keep Space held
await page.waitForFunction(() => window.__game.fuse.active, null, { timeout: 15000 })
console.log('fuse lit:', await snap())
await page.screenshot({ path: 'scripts/shots/8-fuse.png' })
await page.waitForFunction(() => window.__game.state === 'dying' || window.__game.lives < 3, null, {
  timeout: 15000,
})
await page.keyboard.up('Space')
console.log('fuse death:', await snap())
await page.waitForTimeout(1600)
console.log('after respawn:', await snap())
await page.screenshot({ path: 'scripts/shots/9-respawn.png' })

await browser.close()
console.log('OK')

// Smoke test: drive the game in headless Chromium, capture screenshots + console errors.
import { chromium } from 'playwright'

const BASE = 'http://localhost:5173'
const shots = 'scripts/shots'
const errors = []

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    errors.push(`[console.${msg.type()}] ${msg.text()}`)
  }
})
page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`))

await page.goto(BASE)
await page.waitForTimeout(2600) // let the title ignite animation finish
await page.screenshot({ path: `${shots}/1-title.png` })

const titleVisible = await page.locator('#title').isVisible()
const logoText = await page.locator('.t-logo').textContent()

// start the game
await page.keyboard.press('Enter')
await page.waitForTimeout(1200)
const hudVisible = await page.locator('#hud').isVisible()
const titleGone = !(await page.locator('#title').isVisible())
await page.screenshot({ path: `${shots}/2-gameplay.png` })

// draw a rectangle: up, right, down → back to the border, closing a claim
await page.keyboard.down('Space')
await page.keyboard.down('ArrowUp')
await page.waitForTimeout(800)
const modeFastOn = await page.locator('#mode-fast').evaluate((el) => el.classList.contains('on'))
await page.keyboard.up('ArrowUp')
await page.screenshot({ path: `${shots}/3-drawing.png` })
await page.keyboard.down('ArrowRight')
await page.waitForTimeout(500)
await page.keyboard.up('ArrowRight')
await page.keyboard.down('ArrowDown')
await page.waitForTimeout(1100)
await page.keyboard.up('ArrowDown')
await page.keyboard.up('Space')
await page.waitForTimeout(1200) // sweep animation
const pct = await page.locator('#pct-num').textContent()
const score = await page.locator('#score').textContent()
const lives = await page.locator('#lives').textContent()
await page.screenshot({ path: `${shots}/4-claimed.png` })

// probes: pause toggle, mute toast
await page.keyboard.press('KeyP')
await page.waitForTimeout(300)
const pausedShown = await page.locator('#panel').isVisible()
const panelTitle = await page.locator('#panel-title').textContent()
await page.keyboard.press('KeyP')
await page.waitForTimeout(300)
const pausedHidden = !(await page.locator('#panel').isVisible())
await page.keyboard.press('KeyM')
await page.waitForTimeout(200)
const toast = await page.locator('#toast').textContent()

// let it run a few seconds to catch late runtime errors (qix collisions, sparx, fuse)
await page.waitForTimeout(5000)
await page.screenshot({ path: `${shots}/5-later.png` })

console.log(JSON.stringify({
  titleVisible, logoText, hudVisible, titleGone, modeFastOn,
  pct, score, lives, pausedShown, panelTitle, pausedHidden, toast,
  errors,
}, null, 2))

await browser.close()

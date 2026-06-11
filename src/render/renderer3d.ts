import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import {
  GRID_W, GRID_H, FIELD_W, FIELD_D, CLAIM_H, COL,
  cellToWorldX, cellToWorldZ,
} from '../config'
import { CLAIMED, TRAIL, BORDER } from '../game/grid'
import type { Game, GameEvent, QixEnt } from '../game/game'
import {
  fieldVert, fieldFrag, claimVert, claimFrag,
  nebulaFrag, starsVert, starsFrag, finalVert, finalFrag,
} from './shaders'

const CELL_X = FIELD_W / (GRID_W - 1)
const CELL_Z = FIELD_D / (GRID_H - 1)
const QIX_TRAIL_SEGS = 22

const ORB_COLORS: Record<string, number> = {
  gem: 0x4df5a8,
  life: 0xff3d8a,
  freeze: 0x9fe8ff,
}

const BOOSTER_COLORS: Record<string, number> = {
  surge: 0xffe04a,
  shield: 0x35f0e2,
  phase: 0xb786ff,
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

/** dashed targeting reticle — the floor marker for everything hostile */
function makeReticleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')!
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = 7
  ctx.setLineDash([26, 18])
  ctx.beginPath()
  ctx.arc(128, 128, 94, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.lineWidth = 6
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    ctx.beginPath()
    ctx.moveTo(128 + Math.cos(a) * 64, 128 + Math.sin(a) * 64)
    ctx.lineTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86)
    ctx.stroke()
  }
  return new THREE.CanvasTexture(c)
}

/** hex pad — the floor marker for everything friendly */
function makeHexPadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')!
  const hex = (r: number) => {
    ctx.beginPath()
    for (let i = 0; i <= 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6
      const x = 128 + Math.cos(a) * r
      const y = 128 + Math.sin(a) * r
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = 7
  hex(92)
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 3
  hex(62)
  return new THREE.CanvasTexture(c)
}

/** sleek dart hull for interceptors, nose pointing +X */
function makeDartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(0.34, 0)
  s.lineTo(-0.2, 0.17)
  s.lineTo(-0.09, 0)
  s.lineTo(-0.2, -0.17)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  return g
}

/** heavy chevron hull for corsairs, nose pointing +X */
function makeChevronGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(0.28, 0)
  s.lineTo(-0.06, 0.3)
  s.lineTo(-0.28, 0.22)
  s.lineTo(-0.04, 0)
  s.lineTo(-0.28, -0.22)
  s.lineTo(-0.06, -0.3)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  return g
}

const easeOutBack = (t: number) => {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

class Burst {
  points: THREE.Points
  private vel: Float32Array
  private life = 0
  private readonly maxLife = 0.9
  private mat: THREE.PointsMaterial

  constructor(x: number, z: number, color: number, glow: THREE.Texture) {
    const n = 70
    const pos = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x
      pos[i * 3 + 1] = 0.15
      pos[i * 3 + 2] = z
      const a = Math.random() * Math.PI * 2
      const sp = 1.5 + Math.random() * 4.5
      this.vel[i * 3] = Math.cos(a) * sp
      this.vel[i * 3 + 1] = 0.6 + Math.random() * 2.6
      this.vel[i * 3 + 2] = Math.sin(a) * sp
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.mat = new THREE.PointsMaterial({
      size: 0.17,
      map: glow,
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.points = new THREE.Points(geo, this.mat)
  }

  /** returns false when finished */
  update(dt: number): boolean {
    this.life += dt
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += this.vel[i] * dt
      arr[i + 1] += this.vel[i + 1] * dt
      arr[i + 2] += this.vel[i + 2] * dt
      this.vel[i] *= 1 - 1.6 * dt
      this.vel[i + 1] -= 5.5 * dt
      this.vel[i + 2] *= 1 - 1.6 * dt
    }
    pos.needsUpdate = true
    this.mat.opacity = Math.max(0, 1 - this.life / this.maxLife)
    return this.life < this.maxLife
  }

  dispose() {
    this.points.geometry.dispose()
    this.mat.dispose()
  }
}

class QixVisual {
  line: LineSegments2
  mat: LineMaterial
  private history: number[][] = [] // [x1,z1,x2,z2] world coords

  constructor() {
    this.mat = new LineMaterial({
      vertexColors: true,
      linewidth: 4.5,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.line = new LineSegments2(new LineSegmentsGeometry(), this.mat)
    this.line.frustumCulled = false
  }

  update(q: QixEnt, time: number, rage: number, frozen: boolean) {
    this.history.push([
      cellToWorldX(q.e1x), cellToWorldZ(q.e1y),
      cellToWorldX(q.e2x), cellToWorldZ(q.e2y),
    ])
    if (this.history.length > QIX_TRAIL_SEGS) this.history.shift()

    const n = this.history.length
    const positions: number[] = []
    const colors: number[] = []
    const c = new THREE.Color()
    for (let j = 0; j < n; j++) {
      const s = this.history[j]
      const age = n - 1 - j
      const lift = 0.30 + j * 0.004
      positions.push(s[0], lift, s[1], s[2], lift, s[3])
      if (frozen) {
        // iced over: pale static blue
        const light = j === n - 1 ? 0.75 : Math.max(0.08, 0.45 - age * 0.02)
        c.setHSL(0.55, 0.45, light)
      } else {
        // rage spins the spectrum faster and burns hotter
        const hue = (time * (0.12 + 0.22 * rage) + j * 0.045) % 1
        const light = (j === n - 1 ? 0.82 : Math.max(0.06, 0.55 - age * 0.024)) * (1 + 0.18 * rage)
        c.setHSL(hue, 1.0, Math.min(0.92, light))
      }
      colors.push(c.r, c.g, c.b, c.r, c.g, c.b)
    }
    const geo = new LineSegmentsGeometry()
    geo.setPositions(positions)
    geo.setColors(colors)
    this.line.geometry.dispose()
    this.line.geometry = geo
  }

  reset() {
    this.history = []
  }

  dispose() {
    this.line.geometry.dispose()
    this.mat.dispose()
  }
}

export class Renderer3D {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private composer: EffectComposer
  private finalPass: ShaderPass

  // shared shader uniforms
  private uTime = { value: 0 }
  private uClaimTime = { value: -100 }
  private uFuse = { value: new THREE.Vector2(0.5, 0.5) }
  private uFuseOn = { value: 0 }

  private maskData = new Uint8Array(GRID_W * GRID_H * 4)
  private maskTex: THREE.DataTexture
  private sweepData = new Uint8Array(GRID_W * GRID_H * 4)
  private sweepTex: THREE.DataTexture

  private claimMat: THREE.ShaderMaterial
  private claimsGroup = new THREE.Group()
  private claimAnims: Array<{ mesh: THREE.Mesh; t: number }> = []

  private playerGroup = new THREE.Group()
  private playerCore!: THREE.Mesh
  private playerShell!: THREE.Mesh
  private sparxGroups: THREE.Group[] = []
  private orbGroups: Array<{ group: THREE.Group; core: THREE.Mesh; glow: THREE.Sprite; decal: THREE.Mesh }> = []
  private boosterGroups: Array<{ group: THREE.Group; ring: THREE.Mesh; glow: THREE.Sprite; decal: THREE.Mesh }> = []
  private mineGroups: Array<{ group: THREE.Group; core: THREE.Mesh; shell: THREE.Mesh; glow: THREE.Sprite; decal: THREE.Mesh }> = []
  private pulsarGroups: Array<{ group: THREE.Group; ring: THREE.Mesh; glow: THREE.Sprite; decal: THREE.Mesh }> = []
  private shipGroups: Array<{
    group: THREE.Group
    kind: string
    engine: THREE.Sprite
    aimLine: THREE.Mesh
    decal: THREE.Mesh
  }> = []
  private boltSprites: THREE.Sprite[] = []
  private reticleTex = makeReticleTexture()
  private hexPadTex = makeHexPadTexture()
  private shieldRing!: THREE.Mesh
  private shockwaves: Array<{ mesh: THREE.Mesh; t: number }> = []
  private fuseSprite!: THREE.Sprite
  private uFocusFx = { value: 0 }
  private uPhaseFx = { value: 0 }
  private uSand = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }
  private uSandCount = { value: 0 }
  private qixVis: QixVisual[] = []
  private bursts: Burst[] = []
  private glowTex = makeGlowTexture()

  private shake = 0
  private camDrift = new THREE.Vector3()
  private camBase = new THREE.Vector3(0, 16, 3.4)

  constructor(canvas: HTMLCanvasElement, private game: Game) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.95
    this.scene.background = new THREE.Color(COL.ink)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)

    // ── data textures ──
    this.maskTex = new THREE.DataTexture(this.maskData, GRID_W, GRID_H, THREE.RGBAFormat)
    this.maskTex.minFilter = THREE.LinearFilter
    this.maskTex.magFilter = THREE.LinearFilter
    this.maskTex.needsUpdate = true
    this.sweepTex = new THREE.DataTexture(this.sweepData, GRID_W, GRID_H, THREE.RGBAFormat)
    this.sweepTex.minFilter = THREE.NearestFilter
    this.sweepTex.magFilter = THREE.NearestFilter
    this.sweepTex.needsUpdate = true

    const colorUniforms = {
      uCyan: { value: new THREE.Color(COL.cyan) },
      uMagenta: { value: new THREE.Color(COL.magenta) },
      uAmber: { value: new THREE.Color(COL.amber) },
      uLine: { value: new THREE.Color(COL.line) },
      uBg1: { value: new THREE.Color(COL.bg1) },
      uBg2: { value: new THREE.Color(COL.bg2) },
    }

    // ── the playfield plane ──
    const fieldGeo = new THREE.PlaneGeometry(FIELD_W, FIELD_D)
    fieldGeo.rotateX(-Math.PI / 2)
    const fieldMat = new THREE.ShaderMaterial({
      vertexShader: fieldVert,
      fragmentShader: fieldFrag,
      uniforms: {
        uMask: { value: this.maskTex },
        uTime: this.uTime,
        uFuse: this.uFuse,
        uFuseOn: this.uFuseOn,
        uPhaseFx: this.uPhaseFx,
        uSand: this.uSand,
        uSandCount: this.uSandCount,
        ...colorUniforms,
      },
    })
    this.scene.add(new THREE.Mesh(fieldGeo, fieldMat))

    // ── claimed-territory slabs ──
    this.claimMat = new THREE.ShaderMaterial({
      vertexShader: claimVert,
      fragmentShader: claimFrag,
      uniforms: {
        uMask: { value: this.maskTex },
        uSweep: { value: this.sweepTex },
        uTime: this.uTime,
        uClaimTime: this.uClaimTime,
        uCyan: colorUniforms.uCyan,
        uMagenta: colorUniforms.uMagenta,
      },
    })
    this.scene.add(this.claimsGroup)

    // ── bezel: the obsidian slab the field floats on ──
    const bezelGeo = new THREE.BoxGeometry(FIELD_W + 0.7, 0.34, FIELD_D + 0.7)
    const bezel = new THREE.Mesh(bezelGeo, new THREE.MeshBasicMaterial({ color: 0x0b0e1c }))
    bezel.position.y = -0.182
    this.scene.add(bezel)
    const bezelEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(bezelGeo),
      new THREE.LineBasicMaterial({ color: COL.cyan, transparent: true, opacity: 0.22 })
    )
    bezelEdges.position.copy(bezel.position)
    this.scene.add(bezelEdges)

    // ── background nebula + drifting stars ──
    const nebGeo = new THREE.PlaneGeometry(70, 46)
    nebGeo.rotateX(-Math.PI / 2)
    const neb = new THREE.Mesh(
      nebGeo,
      new THREE.ShaderMaterial({
        vertexShader: fieldVert,
        fragmentShader: nebulaFrag,
        uniforms: { uTime: this.uTime },
        depthWrite: false,
      })
    )
    neb.position.y = -4
    this.scene.add(neb)

    const starCount = 500
    const sPos = new Float32Array(starCount * 3)
    const sSize = new Float32Array(starCount)
    const sPhase = new Float32Array(starCount)
    const sTint = new Float32Array(starCount)
    for (let i = 0; i < starCount; i++) {
      const r = 9 + 15 * Math.sqrt(Math.random())
      const a = Math.random() * Math.PI * 2
      sPos[i * 3] = Math.cos(a) * r
      sPos[i * 3 + 1] = -1.5 - Math.random() * 5
      sPos[i * 3 + 2] = Math.sin(a) * r
      sSize[i] = 2 + Math.random() * 4
      sPhase[i] = Math.random()
      sTint[i] = Math.random()
    }
    const starsGeo = new THREE.BufferGeometry()
    starsGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3))
    starsGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1))
    starsGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1))
    starsGeo.setAttribute('aTint', new THREE.BufferAttribute(sTint, 1))
    const stars = new THREE.Points(
      starsGeo,
      new THREE.ShaderMaterial({
        vertexShader: starsVert,
        fragmentShader: starsFrag,
        uniforms: {
          uTime: this.uTime,
          uCyan: colorUniforms.uCyan,
          uMagenta: colorUniforms.uMagenta,
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
    this.scene.add(stars)

    // ── player marker ──
    this.playerCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13),
      new THREE.MeshBasicMaterial({ color: 0xc4e2e8 })
    )
    this.playerShell = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.21),
      new THREE.MeshBasicMaterial({ color: COL.cyan, wireframe: true, transparent: true, opacity: 0.6 })
    )
    const playerGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: COL.cyan,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
    playerGlow.scale.setScalar(0.85)
    this.playerGroup.add(this.playerCore, this.playerShell, playerGlow)
    this.playerGroup.position.y = 0.14
    this.scene.add(this.playerGroup)

    // ── sparx pool ──
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group()
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: COL.amber,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      glow.scale.setScalar(0.95)
      const core = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xfff3d0,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      core.scale.setScalar(0.34)
      group.add(glow, core)
      group.position.y = 0.13
      group.visible = false
      this.sparxGroups.push(group)
      this.scene.add(group)
    }

    // ── capture orbs ──
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group()
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      )
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      glow.scale.setScalar(0.8)
      const decal = this.makeDecal(this.hexPadTex, 0xffffff, 0.85)
      group.add(core, glow, decal)
      group.visible = false
      this.orbGroups.push({ group, core, glow, decal })
      this.scene.add(group)
    }

    // ── drive-through boosters ──
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group()
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.02, 8, 28),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      glow.scale.setScalar(0.9)
      const decal = this.makeDecal(this.hexPadTex, 0xffffff, 0.95)
      decal.position.y = -0.19
      group.add(ring, glow, decal)
      group.visible = false
      this.boosterGroups.push({ group, ring, glow, decal })
      this.scene.add(group)
    }

    // ── seeker mines: black angular core, red wire shell, targeting reticle ──
    for (let i = 0; i < 3; i++) {
      const group = new THREE.Group()
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({ color: 0x180409 })
      )
      const shell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.17, 0),
        new THREE.MeshBasicMaterial({ color: 0xff2433, wireframe: true, transparent: true, opacity: 0.85 })
      )
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xff3030,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      glow.scale.setScalar(0.45)
      const decal = this.makeDecal(this.reticleTex, 0xff2433, 1.25)
      decal.position.y = -0.14
      group.add(core, shell, glow, decal)
      group.visible = false
      this.mineGroups.push({ group, core, shell, glow, decal })
      this.scene.add(group)
    }

    // ── pulsars ──
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group()
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.15),
        new THREE.MeshBasicMaterial({ color: 0xff6a4a })
      )
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xff6a4a,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      glow.scale.setScalar(0.7)
      const ringGeo = new THREE.RingGeometry(0.93, 1.0, 48)
      ringGeo.rotateX(-Math.PI / 2)
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff5a4a,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      )
      ring.position.y = 0.06
      const decal = this.makeDecal(this.reticleTex, 0xff7040, 1.05)
      decal.position.y = -0.11
      group.add(core, glow, ring, decal)
      group.visible = false
      this.pulsarGroups.push({ group, ring, glow, decal })
      this.scene.add(group)
    }

    // ── hunter ships: 3 interceptors + 2 corsairs ──
    const dartGeo = makeDartGeometry()
    const chevronGeo = makeChevronGeometry()
    const makeShip = (kind: string) => {
      const group = new THREE.Group()
      const geo = kind === 'interceptor' ? dartGeo : chevronGeo
      const hullColor = kind === 'interceptor' ? 0x1c060d : 0x140716
      const edgeColor = kind === 'interceptor' ? 0xff3340 : 0xd02050
      const hull = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: hullColor }))
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.95 })
      )
      const engine = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: edgeColor,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      engine.position.set(-0.26, 0.04, 0)
      engine.scale.setScalar(0.35)
      // aim telegraph: a thin lance flashing along the dash lane
      const aimGeo = new THREE.PlaneGeometry(4.2, 0.045)
      aimGeo.rotateX(-Math.PI / 2)
      aimGeo.translate(2.3, 0.02, 0)
      const aimLine = new THREE.Mesh(
        aimGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff4040,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      const decal = this.makeDecal(this.reticleTex, edgeColor, 1.25)
      decal.position.y = -0.13
      group.add(hull, edges, engine, aimLine, decal)
      group.position.y = 0.15
      group.visible = false
      this.shipGroups.push({ group, kind, engine, aimLine, decal })
      this.scene.add(group)
    }
    for (let i = 0; i < 3; i++) makeShip('interceptor')
    for (let i = 0; i < 2; i++) makeShip('corsair')

    // ── plasma bolts ──
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: 0xff6050,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
      b.scale.setScalar(0.42)
      b.position.y = 0.16
      b.visible = false
      this.boltSprites.push(b)
      this.scene.add(b)
    }

    // ── shield ring around the marker ──
    this.shieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.014, 8, 36),
      new THREE.MeshBasicMaterial({
        color: COL.cyan,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
    this.shieldRing.visible = false
    this.playerGroup.add(this.shieldRing)

    // ── fuse spark ──
    this.fuseSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffd9a0,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    )
    this.fuseSprite.visible = false
    this.fuseSprite.position.y = 0.16
    this.scene.add(this.fuseSprite)

    // ── post chain ──
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.48, 0.5, 0.65))
    this.finalPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: this.uTime,
        uRes: { value: new THREE.Vector2(1, 1) },
        uFocus: this.uFocusFx,
      },
      vertexShader: finalVert,
      fragmentShader: finalFrag,
    })
    this.composer.addPass(this.finalPass)
    this.composer.addPass(new OutputPass())

    this.syncQixVisuals()
    this.resize()
    addEventListener('resize', () => this.resize())
  }

  resize() {
    const w = innerWidth
    const h = innerHeight
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.finalPass.uniforms.uRes.value.set(w, h)
    for (const qv of this.qixVis) qv.mat.resolution.set(w, h)

    // fit the field with margin at a 12° tilt
    const vFov = (this.camera.fov * Math.PI) / 180
    const distH = (FIELD_D / 2 + 1.6) / Math.tan(vFov / 2)
    const distW = (FIELD_W / 2 + 1.0) / (Math.tan(vFov / 2) * this.camera.aspect)
    const dist = Math.max(distH, distW)
    const tilt = (12 * Math.PI) / 180
    this.camBase.set(0, dist * Math.cos(tilt), dist * Math.sin(tilt))
  }

  // ── events from the game ──────────────────────────────────────────────────

  onEvent(ev: GameEvent) {
    switch (ev.type) {
      case 'claim': {
        this.buildSweep(ev.cells, ev.origin)
        this.uClaimTime.value = this.uTime.value
        this.addClaimMesh(ev.cells)
        this.shake = Math.max(this.shake, Math.min(0.3, 0.05 + ev.cells.length / 6000))
        break
      }
      case 'death': {
        const p = this.game.playerRenderPos()
        const burst = new Burst(cellToWorldX(p.x), cellToWorldZ(p.y), 0xbffaff, this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        this.shake = Math.max(this.shake, 0.55)
        break
      }
      case 'levelclear':
        if (ev.split) this.shake = Math.max(this.shake, 0.8)
        break
      case 'orb': {
        const burst = new Burst(cellToWorldX(ev.x), cellToWorldZ(ev.y), ORB_COLORS[ev.kind], this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        break
      }
      case 'pickup': {
        const p = this.game.playerRenderPos()
        const burst = new Burst(cellToWorldX(p.x), cellToWorldZ(p.y), BOOSTER_COLORS[ev.kind], this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        break
      }
      case 'shieldbreak': {
        const p = this.game.playerRenderPos()
        const burst = new Burst(cellToWorldX(p.x), cellToWorldZ(p.y), COL.cyan, this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        this.shake = Math.max(this.shake, 0.3)
        break
      }
      case 'detonate': {
        const wx = cellToWorldX(ev.x)
        const wz = cellToWorldZ(ev.y)
        const burst = new Burst(wx, wz, 0xff5030, this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        this.spawnShockwave(wx, wz, 0xff5030)
        this.shake = Math.max(this.shake, 0.45)
        break
      }
      case 'crush': {
        const burst = new Burst(cellToWorldX(ev.x), cellToWorldZ(ev.y), 0xffb648, this.glowTex)
        this.bursts.push(burst)
        this.scene.add(burst.points)
        break
      }
      case 'start':
      case 'levelreset':
        this.clearClaims()
        break
      default:
        break
    }
  }

  /** flat additive floor marker (reticle for hostiles, hex pad for pickups) */
  private makeDecal(tex: THREE.Texture, color: number, size: number): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(size, size)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = -0.17
    return mesh
  }

  private spawnShockwave(x: number, z: number, color: number) {
    const geo = new THREE.RingGeometry(0.88, 1.0, 48)
    geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    )
    mesh.position.set(x, 0.08, z)
    mesh.scale.setScalar(0.05)
    this.scene.add(mesh)
    this.shockwaves.push({ mesh, t: 0 })
  }

  private clearClaims() {
    for (const child of [...this.claimsGroup.children]) {
      this.claimsGroup.remove(child)
      ;(child as THREE.Mesh).geometry.dispose()
    }
    this.claimAnims = []
    this.sweepData.fill(0)
    this.sweepTex.needsUpdate = true
    this.uClaimTime.value = -100
    for (const qv of this.qixVis) qv.reset()
  }

  /** BFS fill-order over the freshly claimed cells, for the sweep reveal */
  private buildSweep(cells: number[], origin: number) {
    this.sweepData.fill(0) // older claims read 0 → always visible
    const set = new Set(cells)
    const dist = new Map<number, number>()
    let frontier: number[] = []
    // seed: claimed cells adjacent to the closing point
    const ox = origin % GRID_W
    const oy = (origin / GRID_W) | 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const i = (oy + dy) * GRID_W + (ox + dx)
        if (set.has(i) && !dist.has(i)) {
          dist.set(i, 0)
          frontier.push(i)
        }
      }
    }
    if (frontier.length === 0 && cells.length > 0) {
      dist.set(cells[0], 0)
      frontier.push(cells[0])
    }
    let d = 0
    let dmax = 0
    while (frontier.length > 0) {
      d++
      const next: number[] = []
      for (const i of frontier) {
        const x = i % GRID_W
        const y = (i / GRID_W) | 0
        for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
          if (nx < 0 || nx >= GRID_W || ny < 0 || ny >= GRID_H) continue
          const ni = ny * GRID_W + nx
          if (set.has(ni) && !dist.has(ni)) {
            dist.set(ni, d)
            next.push(ni)
          }
        }
      }
      frontier = next
      dmax = d
    }
    dmax = Math.max(1, dmax)
    for (const i of cells) {
      const di = dist.has(i) ? dist.get(i)! : dmax
      const x = i % GRID_W
      const y = (i / GRID_W) | 0
      const j = ((GRID_H - 1 - y) * GRID_W + x) * 4
      this.sweepData[j] = 5 + Math.round((di / dmax) * 248)
    }
    this.sweepTex.needsUpdate = true
  }

  /** greedy-mesh the claimed cells into boxes and raise them */
  private addClaimMesh(cells: number[]) {
    if (cells.length === 0) return
    const set = new Set(cells)
    const used = new Set<number>()
    const geos: THREE.BufferGeometry[] = []

    for (const start of cells) {
      if (used.has(start)) continue
      const x0 = start % GRID_W
      const y0 = (start / GRID_W) | 0
      // extend right
      let x1 = x0
      while (x1 + 1 < GRID_W) {
        const i = y0 * GRID_W + x1 + 1
        if (set.has(i) && !used.has(i)) x1++
        else break
      }
      // extend down while the whole row segment is available
      let y1 = y0
      outer: while (y1 + 1 < GRID_H) {
        for (let x = x0; x <= x1; x++) {
          const i = (y1 + 1) * GRID_W + x
          if (!set.has(i) || used.has(i)) break outer
        }
        y1++
      }
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) used.add(y * GRID_W + x)
      }
      const wx = (x1 - x0 + 1) * CELL_X
      const wz = (y1 - y0 + 1) * CELL_Z
      const cx = (cellToWorldX(x0) + cellToWorldX(x1)) / 2
      const cz = (cellToWorldZ(y0) + cellToWorldZ(y1)) / 2
      const g = new THREE.BoxGeometry(wx, CLAIM_H, wz)
      g.translate(cx, CLAIM_H / 2, cz)
      geos.push(g)
    }

    const merged = mergeGeometries(geos)
    for (const g of geos) g.dispose()
    if (!merged) return
    const mesh = new THREE.Mesh(merged, this.claimMat)
    mesh.scale.y = 0.01
    this.claimsGroup.add(mesh)
    this.claimAnims.push({ mesh, t: 0 })
  }

  // ── per-frame ─────────────────────────────────────────────────────────────

  private syncQixVisuals() {
    while (this.qixVis.length < this.game.qix.length) {
      const qv = new QixVisual()
      qv.mat.resolution.set(innerWidth, innerHeight)
      this.qixVis.push(qv)
      this.scene.add(qv.line)
    }
    while (this.qixVis.length > this.game.qix.length) {
      const qv = this.qixVis.pop()!
      this.scene.remove(qv.line)
      qv.dispose()
    }
  }

  private rebuildMask() {
    const { cells, slow } = this.game.grid
    const data = this.maskData
    for (let y = 0; y < GRID_H; y++) {
      const row = y * GRID_W
      const trow = (GRID_H - 1 - y) * GRID_W
      for (let x = 0; x < GRID_W; x++) {
        const s = cells[row + x]
        const j = (trow + x) * 4
        data[j] = s === CLAIMED ? 255 : 0
        data[j + 1] = s === CLAIMED && slow[row + x] ? 255 : 0
        data[j + 2] = s === TRAIL ? 255 : 0
        data[j + 3] = s === BORDER ? 255 : 0
      }
    }
    this.maskTex.needsUpdate = true
  }

  update(dt: number) {
    const game = this.game
    const t = (this.uTime.value += dt)

    this.rebuildMask()
    this.syncQixVisuals()

    // player
    const inPlay = game.state === 'playing' || game.state === 'paused' ||
      game.state === 'dying' || game.state === 'levelclear'
    const prp = game.playerRenderPos()
    const px = cellToWorldX(prp.x)
    const pz = cellToWorldZ(prp.y)
    this.playerGroup.position.set(px, 0.14, pz)
    this.playerGroup.visible = inPlay &&
      (game.player.invuln <= 0 || Math.floor(t * 12) % 2 === 0) &&
      game.state !== 'dying'
    this.playerCore.rotation.y = t * 2.2
    this.playerShell.rotation.y = -t * 1.4
    this.playerShell.rotation.x = Math.sin(t * 0.9) * 0.3
    const pulse = game.player.drawing ? 1 + 0.18 * Math.sin(t * 14) : 1
    this.playerGroup.scale.setScalar(pulse)

    // sparx
    for (let i = 0; i < this.sparxGroups.length; i++) {
      const grp = this.sparxGroups[i]
      const s = game.sparx[i]
      if (!s) {
        grp.visible = false
        continue
      }
      grp.visible = true
      const sp = game.sparxRenderPos(s)
      grp.position.set(cellToWorldX(sp.x), 0.13, cellToWorldZ(sp.y))
      grp.scale.setScalar(1 + 0.22 * Math.sin(t * 17 + i * 2.4))
    }

    // capture orbs: bob, spin, pulse
    for (let i = 0; i < this.orbGroups.length; i++) {
      const og = this.orbGroups[i]
      const orb = game.orbs[i]
      if (!orb || !inPlay) {
        og.group.visible = false
        continue
      }
      og.group.visible = true
      const color = ORB_COLORS[orb.kind]
      ;(og.core.material as THREE.MeshBasicMaterial).color.setHex(color)
      ;(og.glow.material as THREE.SpriteMaterial).color.setHex(color)
      ;(og.decal.material as THREE.MeshBasicMaterial).color.setHex(color)
      og.group.position.set(
        cellToWorldX(orb.x),
        0.20 + 0.06 * Math.sin(t * 2.1 + i * 2.0),
        cellToWorldZ(orb.y)
      )
      og.core.rotation.y = t * 1.6 + i
      og.glow.scale.setScalar(0.7 + 0.12 * Math.sin(t * 3.3 + i * 1.7))
      og.decal.rotation.y = t * 0.4 + i
      og.decal.position.y = -og.group.position.y + 0.02 // pinned to the floor
    }

    // boosters: spinning rings, blink before despawn
    for (let i = 0; i < this.boosterGroups.length; i++) {
      const bg = this.boosterGroups[i]
      const b = game.boosters[i]
      if (!b || !inPlay) {
        bg.group.visible = false
        continue
      }
      bg.group.visible = b.life > 4 || Math.sin(t * 11) > -0.2
      const color = BOOSTER_COLORS[b.kind]
      ;(bg.ring.material as THREE.MeshBasicMaterial).color.setHex(color)
      ;(bg.glow.material as THREE.SpriteMaterial).color.setHex(color)
      ;(bg.decal.material as THREE.MeshBasicMaterial).color.setHex(color)
      bg.group.position.set(cellToWorldX(b.x), 0.22 + 0.05 * Math.sin(t * 2.4 + i * 3), cellToWorldZ(b.y))
      bg.ring.rotation.x = t * 1.8 + i
      bg.ring.rotation.y = t * 2.3
      bg.decal.rotation.y = -t * 0.5 + i
      bg.decal.position.y = -bg.group.position.y + 0.02
    }

    // seeker mines: pulse rate tells you their mood
    for (let i = 0; i < this.mineGroups.length; i++) {
      const mg = this.mineGroups[i]
      const m = game.mines[i]
      if (!m || !inPlay) {
        mg.group.visible = false
        continue
      }
      mg.group.visible = true
      mg.group.position.set(cellToWorldX(m.x), 0.17, cellToWorldZ(m.y))
      mg.core.rotation.y = t * 1.2
      mg.core.rotation.x = t * 0.7
      mg.shell.rotation.y = -t * 2.1
      mg.shell.rotation.z = t * 0.9
      const rate = m.state === 'idle' ? 2.2 : m.state === 'chase' ? 9 : 28
      const pulse = 0.5 + 0.5 * Math.sin(t * rate)
      mg.glow.scale.setScalar(0.4 + 0.35 * pulse)
      ;(mg.glow.material as THREE.SpriteMaterial).color.setHex(
        m.state === 'fusing' ? (pulse > 0.5 ? 0xffffff : 0xff3030) : m.state === 'chase' ? 0xff5030 : 0xc02838
      )
      // the reticle spins up and burns brighter as the mine gets angrier
      const spin = m.state === 'idle' ? 0.5 : m.state === 'chase' ? 2.4 : 7
      mg.decal.rotation.y = t * spin
      ;(mg.decal.material as THREE.MeshBasicMaterial).opacity =
        m.state === 'idle' ? 0.3 + 0.08 * pulse : m.state === 'chase' ? 0.55 + 0.2 * pulse : pulse
    }

    // pulsars: core throb + expanding lethal ring
    for (let i = 0; i < this.pulsarGroups.length; i++) {
      const pg = this.pulsarGroups[i]
      const pu = game.pulsars[i]
      if (!pu || !inPlay) {
        pg.group.visible = false
        continue
      }
      pg.group.visible = true
      pg.group.position.set(cellToWorldX(pu.x), 0.14, cellToWorldZ(pu.y))
      const ring = game.pulsarRing(pu)
      if (ring && ring.r > 0.3) {
        pg.ring.visible = true
        pg.ring.scale.setScalar(ring.r * CELL_X)
        ;(pg.ring.material as THREE.MeshBasicMaterial).opacity = ring.a * 0.9
      } else {
        pg.ring.visible = false
      }
      // throb harder as the next pulse approaches
      const toNext = 1 - pu.phase / pu.period
      pg.glow.scale.setScalar(0.55 + 0.3 * Math.sin(t * (3 + 6 * toNext)))
      pg.decal.rotation.y = t * 0.8 + i * 2
    }

    // hunter ships
    const interceptors = game.ships.filter((s) => s.kind === 'interceptor')
    const corsairs = game.ships.filter((s) => s.kind === 'corsair')
    let ii = 0
    let ci = 0
    for (const sg of this.shipGroups) {
      const ent = sg.kind === 'interceptor' ? interceptors[ii++] : corsairs[ci++]
      if (!ent || !inPlay) {
        sg.group.visible = false
        continue
      }
      sg.group.visible = true
      sg.group.position.set(cellToWorldX(ent.x), 0.15, cellToWorldZ(ent.y))
      sg.group.rotation.y = -ent.heading
      const dashing = ent.state === 'dash'
      sg.engine.scale.setScalar(
        dashing ? 0.6 + 0.2 * Math.sin(t * 40) : 0.3 + 0.08 * Math.sin(t * 8 + ent.seed)
      )
      ;(sg.aimLine.material as THREE.MeshBasicMaterial).opacity =
        ent.state === 'aim' ? 0.25 + 0.45 * Math.abs(Math.sin(t * 18)) : 0
      sg.decal.rotation.y = t * (dashing ? 5 : ent.state === 'aim' ? 3 : 0.7)
      ;(sg.decal.material as THREE.MeshBasicMaterial).opacity = ent.state === 'patrol' ? 0.35 : 0.8
    }

    // plasma bolts
    for (let i = 0; i < this.boltSprites.length; i++) {
      const spr = this.boltSprites[i]
      const b = game.bolts[i]
      if (!b || !inPlay) {
        spr.visible = false
        continue
      }
      spr.visible = true
      spr.position.set(cellToWorldX(b.x), 0.16, cellToWorldZ(b.y))
      spr.scale.setScalar(0.36 + 0.1 * Math.sin(t * 30 + i))
    }

    // shield ring
    this.shieldRing.visible = game.buffs.shield
    this.shieldRing.rotation.x = t * 2.6
    this.shieldRing.rotation.y = t * 1.9

    // surge: the marker shell runs hot yellow
    ;(this.playerShell.material as THREE.MeshBasicMaterial).color.setHex(
      game.buffs.surge > 0 ? 0xffe04a : COL.cyan
    )

    // phase: violet stix flicker
    const phaseTarget = game.buffs.phase > 0 ? 1 : 0
    this.uPhaseFx.value += (phaseTarget - this.uPhaseFx.value) * (1 - Math.exp(-10 * dt))

    // quicksand zones
    this.uSandCount.value = game.sand.length
    for (let i = 0; i < 3; i++) {
      const z = game.sand[i]
      if (z) {
        this.uSand.value[i].set(
          z.x / (GRID_W - 1),
          1 - z.y / (GRID_H - 1),
          z.rx / (GRID_W - 1),
          z.ry / (GRID_H - 1)
        )
      }
    }

    // shockwaves from detonations
    this.shockwaves = this.shockwaves.filter((sw) => {
      sw.t += dt
      const k = Math.min(1, sw.t / 0.5)
      sw.mesh.scale.setScalar(0.05 + k * 6.5 * CELL_X)
      ;(sw.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k
      if (k >= 1) {
        this.scene.remove(sw.mesh)
        sw.mesh.geometry.dispose()
        ;(sw.mesh.material as THREE.Material).dispose()
        return false
      }
      return true
    })

    // fuse
    const fc = game.fuseCell()
    if (fc) {
      this.fuseSprite.visible = true
      this.fuseSprite.position.set(cellToWorldX(fc.x), 0.16, cellToWorldZ(fc.y))
      this.fuseSprite.scale.setScalar(0.5 + 0.22 * Math.sin(t * 31))
      this.uFuse.value.set(fc.x / (GRID_W - 1), 1 - fc.y / (GRID_H - 1))
      this.uFuseOn.value = 1
    } else {
      this.fuseSprite.visible = false
      this.uFuseOn.value = 0
    }

    // qix ribbons
    const frozen = game.qixFrozen > 0
    for (let i = 0; i < this.qixVis.length; i++) {
      if (game.qix[i]) this.qixVis[i].update(game.qix[i], t, game.rage, frozen)
    }

    // focus: ease the bullet-time grade in and out
    const focusTarget = game.focusing ? 1 : 0
    this.uFocusFx.value += (focusTarget - this.uFocusFx.value) * (1 - Math.exp(-8 * dt))

    // claim slabs rising
    this.claimAnims = this.claimAnims.filter((a) => {
      a.t += dt
      const k = Math.min(1, a.t / 0.35)
      a.mesh.scale.y = Math.max(0.01, easeOutBack(k))
      return k < 1
    })

    // bursts
    this.bursts = this.bursts.filter((b) => {
      if (b.update(dt)) return true
      this.scene.remove(b.points)
      b.dispose()
      return false
    })

    // camera: slow drift toward the marker, plus shake
    const ease = 1 - Math.exp(-3 * dt)
    this.camDrift.x += (px * 0.05 - this.camDrift.x) * ease
    this.camDrift.z += (pz * 0.05 - this.camDrift.z) * ease
    this.shake = Math.max(0, this.shake - dt * 1.8)
    const sx = (Math.random() - 0.5) * this.shake * 0.5
    const sz = (Math.random() - 0.5) * this.shake * 0.5
    this.camera.position.set(
      this.camBase.x + this.camDrift.x + sx,
      this.camBase.y,
      this.camBase.z + this.camDrift.z + sz
    )
    this.camera.lookAt(this.camDrift.x * 0.5, 0, this.camDrift.z * 0.5)

    this.composer.render()
  }
}

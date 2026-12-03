// A small line drawing of one post socket: the boss on a piece of the plate's frame with its square socket, the vent and the
// recess underneath, and a post lifted out above it. One ink color, outlines only, like an engraving:
// visible edges solid, edges hidden inside the boss dashed. Sizes come from rack.ts; the socket follows
// the slider. Z up in rack.ts is Y up here.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { BAR_FRAME, BOSS, BOSS_H, POST, RECESS, RECESS_D, SOCK_DEPTH, T, VENT_R } from './rack'

const LIFT = 9 // gap between the boss top and the post's lower end
const STUB = 20 // how much of the post to draw
const FLOOR = BOSS_H - SOCK_DEPTH // socket floor height
const BAR = 24 // how much of the plate's frame to draw on each side of the boss

type Seg = [number, number, number, number, number, number]

// the twelve edges of a box from (x0,y0,z0) to (x1,y1,z1), y up
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Seg[] {
  const s: Seg[] = []
  for (const y of [y0, y1]) s.push(...rect(x0, z0, x1, z1, y))
  for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) s.push([x, y0, z, x, y1, z])
  return s
}
// a horizontal square outline at height y
function rect(x0: number, z0: number, x1: number, z1: number, y: number): Seg[] {
  return [
    [x0, y, z0, x1, y, z0],
    [x1, y, z0, x1, y, z1],
    [x1, y, z1, x0, y, z1],
    [x0, y, z1, x0, y, z0],
  ]
}
function circle(r: number, y: number, n = 32): Seg[] {
  const s: Seg[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const b = ((i + 1) / n) * Math.PI * 2
    s.push([r * Math.cos(a), y, r * Math.sin(a), r * Math.cos(b), y, r * Math.sin(b)])
  }
  return s
}

function ink(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#3c402f'
}

export class SocketView {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 500)
  private controls: OrbitControls
  private root = new THREE.Group()
  private solid: THREE.LineBasicMaterial
  private hidden: THREE.LineDashedMaterial
  private mask = new THREE.MeshBasicMaterial({
    colorWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    host.appendChild(this.renderer.domElement)

    this.solid = new THREE.LineBasicMaterial({ color: ink() })
    this.hidden = new THREE.LineDashedMaterial({
      color: ink(),
      dashSize: 1.2,
      gapSize: 1.0,
      transparent: true,
      opacity: 0.55,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
    })
    this.scene.add(this.root)

    // a fixed three-quarter view from above, so you can see down into the socket; drag to turn it
    const mid = (BOSS_H + LIFT + STUB) / 2 - 4
    this.camera.position.set(52, mid + 58, 64)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, mid, 0)
    this.controls.enableZoom = false
    this.controls.enablePan = false
    this.controls.minPolarAngle = Math.PI * 0.12
    this.controls.maxPolarAngle = Math.PI * 0.62
    this.controls.addEventListener('change', () => this.render())
    this.controls.update()

    new ResizeObserver(() => this.resize()).observe(host)
    // the ink follows the theme
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      this.solid.color.set(ink())
      this.hidden.color.set(ink())
      this.render()
    })
  }

  private sock = 0

  set(sock: number): void {
    if (sock === this.sock) return
    this.sock = sock
    for (const o of [...this.root.children]) {
      this.root.remove(o)
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose()
    }
    const b = BOSS / 2
    const s = sock / 2
    const r = RECESS / 2
    const p = POST / 2
    const top = BOSS_H
    const y0 = top + LIFT

    // the frame bar the boss sits on: flush with its outer face, cut off a little way out on each side
    const f0 = b - BAR_FRAME
    // the edges: frame, boss, socket, recess, vent, post
    const segs: Seg[] = [
      ...box(b, 0, f0, b + BAR, T, b),
      ...box(-b - BAR, 0, f0, -b, T, b),
      ...box(-b, 0, -b, b, top, b),
      ...rect(-s, -s, s, s, top),
      ...rect(-s, -s, s, s, FLOOR),
      ...[[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, z]): Seg => [x, FLOOR, z, x, top, z]),
      ...rect(-r, -r, r, r, 0),
      ...rect(-r, -r, r, r, RECESS_D),
      ...[[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, z]): Seg => [x, 0, z, x, RECESS_D, z]),
      ...circle(VENT_R, FLOOR),
      ...circle(VENT_R, RECESS_D),
      ...box(-p, y0, -p, p, y0 + STUB, p),
    ]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(segs.flat(), 3))
    const visible = new THREE.LineSegments(g, this.solid)
    const behind = new THREE.LineSegments(g, this.hidden)
    behind.computeLineDistances()
    visible.renderOrder = 1
    behind.renderOrder = 2

    // the solids, drawn into depth only, so they hide what's behind them: the boss as walls around the socket,
    // a block under it, and thin walls around the recess; the post as one box
    const wall = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), this.mask)
      m.position.set(x, y + sy / 2, z)
      return m
    }
    const t = b - s // socket wall
    const u = b - r // recess wall
    const masks = [
      wall(BOSS, SOCK_DEPTH, t, 0, FLOOR, -(s + t / 2)),
      wall(BOSS, SOCK_DEPTH, t, 0, FLOOR, s + t / 2),
      wall(t, SOCK_DEPTH, BOSS, -(s + t / 2), FLOOR, 0),
      wall(t, SOCK_DEPTH, BOSS, s + t / 2, FLOOR, 0),
      wall(BOSS, FLOOR - RECESS_D, BOSS, 0, RECESS_D, 0),
      wall(BOSS, RECESS_D, u, 0, 0, -(r + u / 2)),
      wall(BOSS, RECESS_D, u, 0, 0, r + u / 2),
      wall(u, RECESS_D, BOSS, -(r + u / 2), 0, 0),
      wall(u, RECESS_D, BOSS, r + u / 2, 0, 0),
      wall(POST, STUB, POST, 0, y0, 0),
      wall(BAR, T, BAR_FRAME, b + BAR / 2, 0, (f0 + b) / 2),
      wall(BAR, T, BAR_FRAME, -b - BAR / 2, 0, (f0 + b) / 2),
    ]
    for (const m of masks) m.renderOrder = 0
    this.root.add(...masks, visible, behind)
    this.render()
  }

  private resize(): void {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    // fit the drawing, about 64 mm tall in view, whatever the box's shape
    const half = 37
    const a = w / h
    Object.assign(this.camera, a >= 1 ? { left: -half * a, right: half * a, top: half, bottom: -half } : { left: -half, right: half, top: half / a, bottom: -half / a })
    this.camera.updateProjectionMatrix()
    this.render()
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera)
  }
}

// The 3D view: the printed plates from the manifold port (the same meshes the STL export writes), posts, glass
// mugs, and the cooler around them. Everything is sized from rack.ts and placed by layout.ts.
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Mesh } from './geometry'
import type { Layout, Placement } from './layout'
import { IN, POST, POST_Z0, T, plate, type Cooler, type Plate, type Rack } from './rack'

export type ViewMode = 'cooler' | 'module' | 'stack' | 'exploded'
export type Kind = 'full' | 'half'

const EXPLODE = 80 // how far the exploded view lifts the upper plate
export const GLASS_WALL = 2.5 // mm, the mug's wall
export const GLASS_FLOOR = 9 // mm, its heavy base
export const HANDLE_R = 5 // mm, the handle's thickness / 2

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

// a print-frame mesh (Z up) as a flat-shaded three.js geometry (Y up). The turn sends the plate's second axis
// to -z; plates are symmetric across it, so mugs and posts placed from layout.ts still line up.
function toThree(mesh: Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
  const flat = g.toNonIndexed()
  g.dispose()
  flat.rotateX(-Math.PI / 2)
  flat.computeVertexNormals()
  return flat
}

export class RackView {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 20000)
  private controls: OrbitControls
  private root = new THREE.Group()
  private plates: Record<Kind, THREE.BufferGeometry> | null = null
  private matRack: THREE.MeshLambertMaterial
  private matOther: THREE.MeshLambertMaterial
  private matGlass: THREE.MeshPhongMaterial
  private matHandle: THREE.MeshPhongMaterial
  private matShell: THREE.MeshBasicMaterial
  private matHump: THREE.MeshLambertMaterial
  private lineGlass: THREE.LineBasicMaterial
  private lineShell: THREE.LineBasicMaterial
  private queued = false

  mode: ViewMode = 'cooler'
  kind: Kind = 'full' // the rack being printed: drawn in the module views, highlighted in the cooler
  mugs = true

  constructor(private host: HTMLElement, public rack: Rack, public cooler: Cooler, public layout: Layout) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    host.appendChild(this.renderer.domElement)

    // the rack is solid filament, shaded by the lights rather than outlined
    this.matRack = new THREE.MeshLambertMaterial({ color: token('--rack') })
    this.matOther = new THREE.MeshLambertMaterial({ color: token('--rack-other') })
    const glass = { color: token('--glass'), specular: 0xffffff, shininess: 90, transparent: true, depthWrite: false, side: THREE.DoubleSide }
    this.matGlass = new THREE.MeshPhongMaterial({ ...glass, opacity: 0.16 })
    this.matHandle = new THREE.MeshPhongMaterial({ ...glass, opacity: 0.4 })
    // the cooler is drawn from the inside only: the walls facing the camera drop away as you orbit
    this.matShell = new THREE.MeshBasicMaterial({ color: token('--shell'), transparent: true, opacity: 0.06, side: THREE.BackSide, depthWrite: false })
    this.matHump = new THREE.MeshLambertMaterial({ color: token('--hump') })
    this.lineGlass = new THREE.LineBasicMaterial({ color: token('--glass-edge'), transparent: true, opacity: 0.45 })
    this.lineShell = new THREE.LineBasicMaterial({ color: token('--shell'), transparent: true, opacity: 0.7 })

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445055, 1.3))
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(300, 800, 500)
    this.scene.add(key)
    const fill = new THREE.DirectionalLight(0xffffff, 0.5)
    fill.position.set(-500, 300, -400)
    this.scene.add(fill)
    this.scene.add(this.root)

    // a 1 in grid on the floor of the stage
    const grid = new THREE.GridHelper(48 * IN, 48, token('--stage-grid'), token('--stage-grid'))
    this.scene.add(grid)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = false
    this.controls.minDistance = 150
    this.controls.maxDistance = 6000
    this.controls.maxPolarAngle = Math.PI * 0.55
    this.controls.addEventListener('change', () => this.render())

    new ResizeObserver(() => this.resize()).observe(host)
    this.build()
    this.reset()
  }

  // new plate meshes from the geometry port; every tower shares these two
  setPlates(full: Mesh, half: Mesh): void {
    this.plates?.full.dispose()
    this.plates?.half.dispose()
    this.plates = { full: toThree(full), half: toThree(half) }
  }

  build(): void {
    for (const child of this.root.children.splice(0)) {
      child.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Line) && !o.userData.shared) o.geometry.dispose()
      })
    }
    if (this.mode === 'cooler') {
      this.root.add(this.shell())
      for (const pl of this.layout.placements) this.root.add(this.tower(pl))
    } else {
      const p = plate(this.rack, this.kind === 'full' ? 2 : 1, 2)
      const tiers = this.mode === 'module' ? 1 : 2
      for (let k = 0; k < tiers; k++) {
        const lift = this.mode === 'exploded' && k > 0 ? EXPLODE : 0
        this.root.add(this.module(p, this.kind, k * this.rack.tier + lift, k < tiers - 1, this.matRack))
      }
    }
    this.render()
  }

  reset(): void {
    let top: number
    let r: number
    if (this.mode === 'cooler') {
      const { width, depth, height } = this.cooler
      top = height
      r = Math.max(width, depth, height) * 2.5
    } else {
      top = this.mode === 'module' ? this.rack.tier : 2 * this.rack.tier + (this.mode === 'exploded' ? EXPLODE : 0)
      r = Math.max(700, top * 2.6)
    }
    this.controls.target.set(0, top / 2, 0)
    this.camera.position.set(r * 0.62, top / 2 + r * 0.5, r * 0.62)
    this.controls.update()
    this.render()
  }

  // the cooler's inside as an open box, and the hump at the +x end
  private shell(): THREE.Group {
    const { width, depth, height, hump, humpHeight, humpDepth } = this.cooler
    const g = new THREE.Group()
    const box = new THREE.BoxGeometry(width, height, depth)
    const walls = new THREE.Mesh(box, this.matShell)
    walls.position.y = height / 2
    walls.renderOrder = -1
    walls.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), this.lineShell))
    g.add(walls)
    if (hump && humpHeight > 0 && humpDepth > 0) {
      const d = Math.min(humpDepth, width)
      const geo = new THREE.BoxGeometry(d, humpHeight, depth)
      const m = new THREE.Mesh(geo, this.matHump)
      m.position.set(width / 2 - d / 2, humpHeight / 2, 0)
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), this.lineShell))
      g.add(m)
    }
    return g
  }

  private tower(pl: Placement): THREE.Group {
    const kind: Kind = pl.half ? 'half' : 'full'
    const mat = kind === this.kind ? this.matRack : this.matOther
    const g = new THREE.Group()
    g.position.set(pl.x, pl.y, pl.z)
    if (pl.half) g.rotation.y = Math.PI / 2 // long side along x
    const p = plate(this.rack, pl.half ? 1 : 2, 2)
    for (let k = 0; k < pl.tiers; k++) g.add(this.module(p, kind, k * this.rack.tier, k < pl.tiers - 1, mat))
    return g
  }

  // one printed plate, its mugs, and the posts standing in its sockets up to the next plate
  private module(p: Plate, kind: Kind, y: number, withPosts: boolean, mat: THREE.Material): THREE.Group {
    const g = new THREE.Group()
    g.position.y = y
    if (this.plates) {
      const m = new THREE.Mesh(this.plates[kind], mat)
      m.userData.shared = true
      g.add(m)
    }
    if (withPosts) {
      for (const [x, z] of p.posts) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(POST, this.rack.postLen, POST), mat)
        post.position.set(x, POST_Z0 + this.rack.postLen / 2, z)
        g.add(post)
      }
    }
    if (this.mugs) {
      for (const x of p.xs) {
        for (const z of p.zs) {
          // full plate: handles point diagonally into the empty corners. half plate: along its long side, apart.
          const dir: [number, number] = p.nx === 2 ? [Math.sign(x) || 1, Math.sign(z) || 1] : [0, Math.sign(z) || 1]
          g.add(this.mug(x, z, dir))
        }
      }
    }
    return g
  }

  // a glass mug: a turned body with real wall and base thickness, a tube handle, and its rim and base edges
  private mug(x: number, z: number, dir: [number, number]): THREE.Group {
    const { rim, base, height, handle } = this.rack.mug
    const g = new THREE.Group()
    g.position.set(x, T, z)
    const wallAt = (y: number) => base / 2 + ((rim - base) / 2) * (y / height)
    const profile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(base / 2, 0),
      new THREE.Vector2(rim / 2, height),
      new THREE.Vector2(rim / 2 - GLASS_WALL, height),
      new THREE.Vector2(wallAt(GLASS_FLOOR) - GLASS_WALL, GLASS_FLOOR),
      new THREE.Vector2(0, GLASS_FLOOR),
    ]
    const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), this.matGlass)
    g.add(body)
    g.add(this.circle(base / 2, 0))
    g.add(this.circle(rim / 2, height))

    // the handle: a cubic from near the rim out to its reach and back to the wall lower down
    const yTop = height * 0.82
    const yBot = height * 0.25
    // a cubic with both controls at the same x peaks 3/4 of the way to them; the tube's own radius makes up the
    // rest, so the handle's outside edge lands on the measured reach
    const out = Math.max(handle - HANDLE_R, 1) / 0.75
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(wallAt(yTop) - 1, yTop, 0),
      new THREE.Vector3(wallAt(yTop) + out, yTop, 0),
      new THREE.Vector3(wallAt(yBot) + out, yBot, 0),
      new THREE.Vector3(wallAt(yBot) - 1, yBot, 0),
    )
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, HANDLE_R, 8, false), this.matHandle)
    tube.rotation.y = Math.atan2(-dir[1], dir[0])
    g.add(tube)
    return g
  }

  private circle(r: number, y: number): THREE.LineLoop {
    const pts = new THREE.EllipseCurve(0, 0, r, r, 0, Math.PI * 2, false, 0).getPoints(48).map((p) => new THREE.Vector3(p.x, y, p.y))
    return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), this.lineGlass)
  }

  private resize(): void {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.render()
  }

  // render on demand, at most once a frame
  private render(): void {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => {
      this.queued = false
      this.renderer.render(this.scene, this.camera)
    })
  }
}

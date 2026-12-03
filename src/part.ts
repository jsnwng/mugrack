// Line drawings in ink, one style for the whole page: the plate in the header, the plate and posts over their
// exports, and the cooler and mug in the panel. Lines are a shape's creases (where two faces meet at an angle),
// its open edges, and its silhouette (where a round surface turns away from you, like a mug's sides). The shape
// itself, drawn into depth only, hides the lines behind it. A fixed view from above, fitted to the box.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Mesh } from './geometry'

const CREASE = Math.cos((20 * Math.PI) / 180) // faces bent further than 20° get a line; round facets stay smooth
const MARGIN = 1.04 // a little air around the drawing
const EYE = new THREE.Vector3(1, 1.15, 1.35).normalize() // where the camera looks from

function ink(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#3c402f'
}

// one indexed, position-only geometry from any number of three.js geometries, with shared corners welded
export function weld(...parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const plain = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p.clone()
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
    g.clearGroups()
    return g
  })
  const merged = plain.length > 1 ? mergeGeometries(plain)! : plain[0]
  const out = mergeVertices(merged, 1e-3)
  for (const g of plain) g.dispose()
  if (merged !== plain[0]) merged.dispose()
  return out
}

// the lines worth drawing: open edges, creases, and edges between a face toward the eye and one away from it
function outline(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position')
  const idx = g.getIndex()!.array
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const normals: (THREE.Vector3 | null)[] = []
  const edges = new Map<number, number[]>()
  const n = pos.count
  for (let t = 0; t < idx.length / 3; t++) {
    const i = idx[t * 3], j = idx[t * 3 + 1], k = idx[t * 3 + 2]
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, j)
    c.fromBufferAttribute(pos, k)
    const nrm = new THREE.Vector3().crossVectors(b.sub(a), c.sub(a))
    const len = nrm.length()
    normals.push(len > 1e-9 ? nrm.divideScalar(len) : null) // slivers at a lathe's axis have no direction
    if (!normals[t]) continue
    for (const [p, q] of [[i, j], [j, k], [k, i]]) {
      if (p === q) continue
      const key = Math.min(p, q) * n + Math.max(p, q)
      const list = edges.get(key)
      if (list) list.push(t)
      else edges.set(key, [t])
    }
  }
  const out: number[] = []
  for (const [key, tris] of edges) {
    let draw = tris.length !== 2
    if (!draw) {
      const n1 = normals[tris[0]]!, n2 = normals[tris[1]]!
      draw = n1.dot(n2) < CREASE || n1.dot(EYE) > 0 !== n2.dot(EYE) > 0
    }
    if (!draw) continue
    const p = Math.floor(key / n), q = key % n
    out.push(pos.getX(p), pos.getY(p), pos.getZ(p), pos.getX(q), pos.getY(q), pos.getZ(q))
  }
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  return lines
}

export class PartView {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 4000)
  private line: THREE.LineBasicMaterial
  private mask = new THREE.MeshBasicMaterial({
    colorWrite: false,
    side: THREE.DoubleSide, // open shapes (the cooler) are seen from inside too
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
  private root = new THREE.Group()
  private mesh: Mesh | null = null
  // the drawing's extent as the camera sees it, so it fills its box whatever its shape
  private box = { cx: 0, cy: 0, w: 1, h: 1 }

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    host.appendChild(this.renderer.domElement)
    this.line = new THREE.LineBasicMaterial({ color: ink() })
    this.scene.add(this.root)
    this.camera.position.copy(EYE).multiplyScalar(1000)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateMatrixWorld()
    new ResizeObserver(() => this.resize()).observe(host)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      this.line.color.set(ink())
      this.render()
    })
  }

  // a printed part, in the print frame (Z up)
  set(mesh: Mesh): void {
    if (mesh === this.mesh) return
    this.mesh = mesh
    // on a copy: the mesh's own arrays also feed the 3D view and the STL export
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3))
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    g.rotateX(-Math.PI / 2)
    this.draw(weld(g))
    g.dispose()
  }

  // any shape, already Y up and welded; the view takes it over
  draw(g: THREE.BufferGeometry): void {
    for (const o of [...this.root.children]) {
      this.root.remove(o)
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose()
    }

    // measure it in the camera's view
    const p = g.getAttribute('position')
    const v = new THREE.Vector3()
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(this.camera.matrixWorldInverse)
      x0 = Math.min(x0, v.x)
      x1 = Math.max(x1, v.x)
      y0 = Math.min(y0, v.y)
      y1 = Math.max(y1, v.y)
    }
    this.box = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }

    const lines = new THREE.LineSegments(outline(g), this.line)
    lines.renderOrder = 1
    this.root.add(new THREE.Mesh(g, this.mask), lines)
    this.resize()
  }

  private resize(): void {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    const { cx, cy } = this.box
    const half = (Math.max(this.box.w, this.box.h * (w / h)) / 2) * MARGIN
    const halfY = half * (h / w)
    Object.assign(this.camera, { left: cx - half, right: cx + half, top: cy + halfY, bottom: cy - halfY })
    this.camera.updateProjectionMatrix()
    this.render()
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera)
  }
}

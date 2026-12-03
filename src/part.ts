// A printed part as a line drawing, in the same ink-only style as the socket drawing: the header's plate, and the
// plate and posts over their exports. It's drawn from the real mesh (the one the STL export writes): its creases
// become the lines, and the mesh itself, drawn into depth only, hides the lines behind it. A fixed view from above.
import * as THREE from 'three'
import type { Mesh } from './geometry'

const CREASE = 20 // degrees between faces before their shared edge is drawn; the round collars' facets stay smooth
const MARGIN = 1.04 // a little air around the drawing

function ink(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#3c402f'
}

export class PartView {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000)
  private line: THREE.LineBasicMaterial
  private mask = new THREE.MeshBasicMaterial({
    colorWrite: false,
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
    this.camera.position.set(1, 1.15, 1.35).multiplyScalar(500)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateMatrixWorld()
    new ResizeObserver(() => this.resize()).observe(host)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      this.line.color.set(ink())
      this.render()
    })
  }

  set(mesh: Mesh): void {
    if (mesh === this.mesh) return
    this.mesh = mesh
    for (const o of [...this.root.children]) {
      this.root.remove(o)
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose()
    }
    // print frame (Z up) to three's (Y up), on a copy: the mesh's own arrays also feed the 3D view and the STL export
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions.slice(), 3))
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    g.rotateX(-Math.PI / 2)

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

    const solid = new THREE.Mesh(g, this.mask)
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, CREASE), this.line)
    edges.renderOrder = 1
    this.root.add(solid, edges)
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

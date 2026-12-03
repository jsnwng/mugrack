// The header's picture: the plate you're printing as a line drawing, in the same ink-only style as the socket
// drawing. It's drawn from the real plate mesh (the one the STL export writes): its creases become the lines,
// and the mesh itself, drawn into depth only, hides the lines behind it. A fixed view from above.
import * as THREE from 'three'
import type { Mesh } from './geometry'

const CREASE = 20 // degrees between faces before their shared edge is drawn; the round collars' facets stay smooth

function ink(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#3c402f'
}

export class PlateView {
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
  private radius = 1

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x000000, 0)
    host.appendChild(this.renderer.domElement)
    this.line = new THREE.LineBasicMaterial({ color: ink() })
    this.scene.add(this.root)
    this.camera.position.set(1, 1.15, 1.35).multiplyScalar(500)
    this.camera.lookAt(0, 0, 0)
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
    // print frame (Z up) to three's (Y up), centered
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
    g.setIndex(new THREE.BufferAttribute(mesh.indices, 1))
    g.rotateX(-Math.PI / 2)
    g.computeBoundingBox()
    const c = g.boundingBox!.getCenter(new THREE.Vector3())
    g.translate(-c.x, -c.y, -c.z)
    g.computeBoundingSphere()
    this.radius = g.boundingSphere!.radius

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
    // fit the plate's width; seen from above at this angle it's wider than it is tall
    const half = this.radius * 1.02
    const a = w / h
    Object.assign(this.camera, { left: -half, right: half, top: half / a, bottom: -half / a })
    this.camera.updateProjectionMatrix()
    this.render()
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera)
  }
}

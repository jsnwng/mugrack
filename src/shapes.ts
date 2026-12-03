// The panel's two drawings, built from the sliders: the inside of the cooler as an open box (with the hump when
// it's on), and the mug, turned like the one in the 3D view, with its handle. Y up, sizes in mm.
import * as THREE from 'three'
import { weld } from './part'
import type { Cooler, Mug } from './rack'
import { GLASS_FLOOR, GLASS_WALL, HANDLE_R } from './view'

// a box from its eight corners, its faces as quads; `top: false` leaves it open, like a chest freezer
function box(w: number, h: number, d: number, x: number, top = true): THREE.BufferGeometry {
  const X = [x - w / 2, x + w / 2], Z = [-d / 2, d / 2]
  const c = (i: number, y: number, k: number) => [X[i], y, Z[k]]
  const pts = [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), c(0, h, 0), c(1, h, 0), c(1, h, 1), c(0, h, 1)]
  const quads = [[0, 1, 2, 3], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], ...(top ? [[4, 5, 6, 7]] : [])]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3))
  g.setIndex(quads.flatMap(([a, b, cc, d]) => [a, b, cc, a, cc, d]))
  return g
}

export function coolerShape(cooler: Cooler): THREE.BufferGeometry {
  const { width, depth, height, hump, humpHeight, humpDepth } = cooler
  const parts = [box(width, height, depth, 0, false)]
  if (hump && humpHeight > 0 && humpDepth > 0) {
    const d = Math.min(humpDepth, width)
    parts.push(box(d, Math.min(humpHeight, height), depth, width / 2 - d / 2))
  }
  const g = weld(...parts)
  for (const p of parts) p.dispose()
  return g
}

export function mugShape(mug: Mug): THREE.BufferGeometry {
  const { rim, base, height, handle } = mug
  const wallAt = (y: number) => base / 2 + ((rim - base) / 2) * (y / height)
  const body = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(base / 2, 0),
      new THREE.Vector2(rim / 2, height),
      new THREE.Vector2(rim / 2 - GLASS_WALL, height),
      new THREE.Vector2(wallAt(GLASS_FLOOR) - GLASS_WALL, GLASS_FLOOR),
      new THREE.Vector2(0, GLASS_FLOOR),
    ],
    64,
  )
  // the handle, as in the 3D view: from near the rim out to its reach and back to the wall lower down
  const yTop = height * 0.82
  const yBot = height * 0.25
  const out = Math.max(handle - HANDLE_R, 1) / 0.75
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(wallAt(yTop) - 1, yTop, 0),
    new THREE.Vector3(wallAt(yTop) + out, yTop, 0),
    new THREE.Vector3(wallAt(yBot) + out, yBot, 0),
    new THREE.Vector3(wallAt(yBot) - 1, yBot, 0),
  )
  const tube = new THREE.TubeGeometry(curve, 32, HANDLE_R, 24, false) // 24 around, so its facets stay under the crease angle
  const g = weld(body, tube)
  body.dispose()
  tube.dispose()
  return g
}

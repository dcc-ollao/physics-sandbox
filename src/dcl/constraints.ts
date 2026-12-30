import { add, dot, mul, normal, ropeLength, sub, syncFixtures } from './model.ts'
import type { Rope, Scene } from './model.ts'
import { ropeJacobian, routeGeometry } from './ropeGeometry.ts'

export function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length
  if (!n) return []
  const a = matrix.map((row, i) => [...row, rhs[i]]), scale = Math.max(1, ...matrix.flat().map(Math.abs))
  for (let k = 0; k < n; k++) {
    let pivot = k
    for (let i = k + 1; i < n; i++) if (Math.abs(a[i][k]) > Math.abs(a[pivot][k])) pivot = i
    if (Math.abs(a[pivot][k]) < 1e-10 * scale) return null
    ;[a[k], a[pivot]] = [a[pivot], a[k]]
    const divisor = a[k][k]
    for (let j = k; j <= n; j++) a[k][j] /= divisor
    for (let i = 0; i < n; i++) if (i !== k) {
      const factor = a[i][k]
      for (let j = k; j <= n; j++) a[i][j] -= factor * a[k][j]
    }
  }
  return a.map(row => row[n])
}
export const velocities = (scene: Scene) => scene.bodies.flatMap(b => [b.velocity.x, b.velocity.y])
export const inverseMasses = (scene: Scene) => scene.bodies.flatMap(b => [1 / b.mass, 1 / b.mass])
export const rowDot = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + v * b[i], 0)
export function handleRate(scene: Scene, rope: Rope): number {
  const g = routeGeometry(scene, rope)
  if (!g.segments.length) return 0
  return rope.ends.reduce((rate, e, i) => {
    const f = e.kind === 'handle' && scene.fixtures.find(f => f.id === e.id)
    return rate + (f && f.velocity ? dot(g.segments[i === 0 ? 0 : g.segments.length - 1].direction, f.velocity) * (i === 0 ? -1 : 1) : 0)
  }, 0)
}
function shifted(scene: Scene, h: number): Scene {
  return { ...scene, bodies: scene.bodies.map(b => ({ ...b, position: add(b.position, mul(b.velocity, h)) })), fixtures: scene.fixtures.map(f => f.kind === 'handle' && f.velocity ? { ...f, position: add(f.position, mul(f.velocity, h)) } : f) }
}
export function ropeCurvature(scene: Scene, rope: Rope): number {
  const v = velocities(scene)
  if (v.every(x => Math.abs(x) < 1e-10) && scene.fixtures.every(f => f.kind !== 'handle' || !f.velocity || Math.hypot(f.velocity.x, f.velocity.y) < 1e-10)) return 0
  const h = 1e-4, plus = shifted(scene, h), minus = shifted(scene, -h)
  return (rowDot(ropeJacobian(plus, rope), v) + handleRate(plus, rope) - rowDot(ropeJacobian(minus, rope), v) - handleRate(minus, rope)) / (2 * h)
}
export function contactRow(scene: Scene, index: number, tangentAxis = false): number[] {
  const b = scene.bodies[index], s = scene.surfaces.find(s => s.id === b.surfaceId)!, n = normal(s), row = new Array(scene.bodies.length * 2).fill(0)
  row[index * 2] = tangentAxis ? n.y : n.x; row[index * 2 + 1] = tangentAxis ? -n.x : n.y
  return row
}
/** Mass-weighted projection: no pixel constraints; movable guides follow their attached body. */
export function projectConstraints(input: Scene, positions = true): { scene: Scene; diagnostic?: string } {
  const scene = structuredClone(input)
  const inv = inverseMasses(scene)
  for (let iteration = 0; iteration < (positions ? 20 : 1); iteration++) {
    const rows = scene.ropes.map(r => ropeJacobian(scene, r)), residual = scene.ropes.map(r => ropeLength(scene, r) - r.length)
    for (let i = 0; i < scene.bodies.length; i++) if (scene.bodies[i].surfaceId) {
      const b = scene.bodies[i], s = scene.surfaces.find(s => s.id === b.surfaceId)!
      rows.push(contactRow(scene, i)); residual.push(dot(sub(b.position, s.origin), normal(s)) - b.height / 2)
    }
    if (residual.some(x => !Number.isFinite(x))) return { scene: input, diagnostic: 'El recorrido no tiene tangentes válidas.' }
    const matrix = rows.map(a => rows.map(b => a.reduce((sum, v, i) => sum + v * inv[i] * b[i], 0)))
    if (positions && residual.some(x => Math.abs(x) > 1e-9)) {
      const lambda = solveLinear(matrix, residual)
      if (!lambda) return { scene: input, diagnostic: 'Las restricciones son redundantes o incompatibles.' }
      scene.bodies = scene.bodies.map((b, i) => ({ ...b, position: { x: b.position.x - inv[i * 2] * rows.reduce((sum, row, j) => sum + row[i * 2] * lambda[j], 0), y: b.position.y - inv[i * 2 + 1] * rows.reduce((sum, row, j) => sum + row[i * 2 + 1] * lambda[j], 0) } }))
      if (iteration === 19) return { scene: input, diagnostic: 'No se pudo conservar la longitud. Reduce el movimiento del extremo.' }
      continue
    }
    const v = velocities(scene), rate = rows.map((row, i) => rowDot(row, v) + (i < scene.ropes.length ? handleRate(scene, scene.ropes[i]) : 0))
    if (rate.some(x => Math.abs(x) > 1e-10)) {
      const lambda = solveLinear(matrix, rate)
      if (!lambda) return { scene: input, diagnostic: 'Las velocidades no tienen una solución compatible.' }
      scene.bodies = scene.bodies.map((b, i) => ({ ...b, velocity: { x: b.velocity.x - inv[i * 2] * rows.reduce((sum, row, j) => sum + row[i * 2] * lambda[j], 0), y: b.velocity.y - inv[i * 2 + 1] * rows.reduce((sum, row, j) => sum + row[i * 2 + 1] * lambda[j], 0) } }))
    }
    return { scene: syncFixtures(scene) }
  }
  return { scene: syncFixtures(scene) }
}

import { angleOf, dot, norm, normal, tangent } from './model.ts'
import type { Body, Scene, Vec } from './model.ts'
import type { Rope } from './model.ts'
import { ropeJacobian, routeGeometry } from './ropeGeometry.ts'

export type ForceKind = 'weight' | 'normal' | 'friction' | 'tension' | 'applied'
export type Force = { id: string; kind: ForceKind; label: string; vector: Vec; point?: Vec }
export type BodySolution = {
  id: string; forces: Force[]; net: Vec; acceleration: Vec; axis: Vec; normalAxis: Vec
  normal: number; friction: number; tension: number; regime: 'static' | 'kinetic' | 'free' | 'detached'
}
export type Solution = { valid: boolean; diagnostics: string[]; bodies: Record<string, BodySolution>; ropes: Record<string, { state: 'taut' | 'zero' | 'invalid'; tension?: number; length?: number }>; pulleys: Record<string, { forces: Force[]; net: Vec }> }
export { solveDynamics as solveScene } from './dynamics.ts'

/** A vertical pull ratio is reported only when the current geometry actually has it. */
export function ropePullRelation(scene: Scene, rope: Rope) {
  const geometry = routeGeometry(scene, rope), row = ropeJacobian(scene, rope)
  if (geometry.diagnostic) return null
  const bodies = scene.bodies.map((b, i) => ({ body: b, x: row[i * 2], y: row[i * 2 + 1] })).filter(b => Math.hypot(b.x, b.y) > 1e-7)
  const handleIndex = rope.ends.findIndex(e => e.kind === 'handle'), handle = rope.ends[handleIndex]
  if (bodies.length !== 1 || handleIndex < 0 || Math.abs(bodies[0].x) > 1e-7 || Math.abs(bodies[0].y) < 1e-7) return null
  const segment = geometry.segments[handleIndex === 0 ? 0 : geometry.segments.length - 1], coefficient = segment.direction.y * (handleIndex === 0 ? -1 : 1)
  if (Math.abs(segment.direction.x) > 1e-7 || Math.abs(coefficient) < 1e-7) return null
  const factor = -bodies[0].y / coefficient
  return { bodyId: bodies[0].body.id, handleId: handle.id, factor: Math.abs(factor), sameDirection: factor > 0 }
}
export function axesFor(scene: Scene, body: Body): [Vec, Vec] {
  const s = scene.view.axes === 'local' ? scene.surfaces.find(s => s.id === body.surfaceId) : undefined
  return s ? [tangent(s), normal(s)] : [{ x: 1, y: 0 }, { x: 0, y: 1 }]
}
export function forceRows(scene: Scene, body: Body, solution: BodySolution) {
  const [x, y] = axesFor(scene, body)
  return solution.forces.map(f => ({ ...f, label: scene.view.labels[f.id] ?? f.label, magnitude: norm(f.vector), angle: angleOf(f.vector), fx: dot(f.vector, x), fy: dot(f.vector, y) }))
}
export function equationsFor(scene: Scene, body: Body, solution: BodySolution): string[] {
  const rows = forceRows(scene, body, solution), [x, y] = axesFor(scene, body), digits = scene.view.precision
  const fmt = (n: number) => (Math.abs(n) < 1e-8 ? 0 : n).toLocaleString('es-CL', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return [x, y].flatMap((axis, i) => {
    const suffix = i === 0 ? 'x' : 'y', values = rows.map(r => i === 0 ? r.fx : r.fy), acceleration = dot(solution.acceleration, axis)
    const expression = rows.map((r, j) => `${r.label}${suffix} (${fmt(values[j])})`).join(' + ')
    return [`ΣF${suffix} = m · a${suffix}`, `${expression} = ${fmt(body.mass)} · (${fmt(acceleration)})`, `${fmt(dot(solution.net, axis))} N = ${fmt(body.mass)} kg · ${fmt(acceleration)} m/s²`]
  })
}

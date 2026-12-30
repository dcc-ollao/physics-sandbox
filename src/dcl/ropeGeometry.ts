import { dot, endpointPosition, fixturePosition, mul, norm, PULLEY_RADIUS, pulleyPasses, sub } from './model.ts'
import type { Rope, Scene, Vec } from './model.ts'

export type RouteNode = { id: string; center: Vec; radius: number; wrap: 1 | -1; bodyId?: string }
export type RopeSegment = { start: Vec; end: Vec; direction: Vec; from: RouteNode; to: RouteNode }
export type RopeArc = { center: Vec; radius: number; start: Vec; end: Vec; sweep: number; wrap: 1 | -1; node: RouteNode }
export type RopeContribution = { bodyId?: string; fixtureId?: string; vector: Vec; point: Vec; key: string }
export type RopeGeometry = { segments: RopeSegment[]; arcs: RopeArc[]; length: number; contributions: RopeContribution[]; diagnostic?: string }

/** Oriented common tangents and contact arcs in SI; the same route drives forces and drawing. */
export function routeGeometry(scene: Scene, rope: Rope): RopeGeometry {
  const result: RopeGeometry = { segments: [], arcs: [], length: 0, contributions: [] }
  const fail = (diagnostic: string): RopeGeometry => ({ ...result, length: NaN, diagnostic: `${rope.name}: ${diagnostic}` })
  const nodes: RouteNode[] = []
  const endpoint = (index: number): RouteNode | undefined => {
    const e = rope.ends[index], center = endpointPosition(scene, e)
    return center && { id: e.id, center, radius: 0, wrap: 1, bodyId: e.kind === 'body' ? e.id : undefined }
  }
  const first = endpoint(0), last = endpoint(1)
  if (!first || !last) return fail('un extremo no existe.')
  nodes.push(first)
  const passes = pulleyPasses(rope)
  if (new Set(passes.map(p => p.id)).size !== passes.length) return fail('usa gargantas distintas; una cuerda no puede repetir la misma polea.')
  for (const pass of passes) {
    const f = scene.fixtures.find(f => f.id === pass.id)
    if (!f || !['pulley', 'mobile-pulley'].includes(f.kind)) return fail('una polea del recorrido no existe.')
    nodes.push({ id: f.id, center: fixturePosition(scene, f), radius: f.radius ?? PULLEY_RADIUS, wrap: pass.wrap, bodyId: f.kind === 'mobile-pulley' ? f.attachment?.bodyId : undefined })
  }
  nodes.push(last)
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1], d = sub(b.center, a.center), distance = norm(d), k = b.wrap * b.radius - a.wrap * a.radius
    if (distance <= a.radius + b.radius + 1e-6) return fail('separa los elementos: no existe un tramo tangente sin intersección.')
    const angle = Math.atan2(d.y, d.x) - Math.asin(k / distance), u = { x: Math.cos(angle), y: Math.sin(angle) }, n = { x: -u.y, y: u.x }
    const start = sub(a.center, mul(n, a.wrap * a.radius)), end = sub(b.center, mul(n, b.wrap * b.radius))
    result.segments.push({ start, end, direction: u, from: a, to: b })
    result.length += norm(sub(end, start))
    result.contributions.push({ bodyId: a.bodyId, fixtureId: a.radius ? a.id : undefined, vector: u, point: start, key: `${i}:start` }, { bodyId: b.bodyId, fixtureId: b.radius ? b.id : undefined, vector: mul(u, -1), point: end, key: `${i}:end` })
  }
  for (let i = 1; i < nodes.length - 1; i++) {
    const node = nodes[i], start = result.segments[i - 1].end, end = result.segments[i].start
    const a = sub(start, node.center), b = sub(end, node.center)
    const directed = Math.atan2(a.x * b.y - a.y * b.x, dot(a, b)), sweep = ((directed * node.wrap) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
    if (sweep < 1e-7) return fail('la cuerda no rodea esa polea; retírala del recorrido o cambia el lado de paso.')
    result.arcs.push({ center: node.center, radius: node.radius, start, end, sweep, wrap: node.wrap, node })
    result.length += node.radius * sweep
  }
  return result
}

export function ropeJacobian(scene: Scene, rope: Rope): number[] {
  const geometry = routeGeometry(scene, rope), index = new Map(scene.bodies.map((b, i) => [b.id, i * 2])), row = new Array(scene.bodies.length * 2).fill(0)
  for (const c of geometry.contributions) {
    const i = c.bodyId ? index.get(c.bodyId) : undefined
    if (i !== undefined) { row[i] -= c.vector.x; row[i + 1] -= c.vector.y }
  }
  return row
}

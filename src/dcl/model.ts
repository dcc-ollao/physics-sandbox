export type Vec = { x: number; y: number }
export type AppliedForce = { id: string; label: string; magnitude: number; angle: number }
export type Body = {
  id: string; name: string; kind: 'block' | 'point'; mass: number; position: Vec; velocity: Vec
  width: number; height: number; angle: number; surfaceId?: string; forces: AppliedForce[]
}
export type Surface = { id: string; name: string; origin: Vec; length: number; angle: number; muS: number; muK: number }
export type Fixture = {
  id: string; name: string; kind: 'anchor' | 'pulley' | 'mobile-pulley' | 'handle'; position: Vec
  radius?: number; attachment?: { bodyId: string; offset: Vec }; velocity?: Vec
}
export type Endpoint = { kind: 'body' | 'anchor' | 'handle'; id: string }
export type PulleyPass = { id: string; wrap: 1 | -1 }
export type Rope = { id: string; name: string; ends: [Endpoint, Endpoint]; pulleyId?: string; pulleys?: PulleyPass[]; length: number }
export type Annotation = {
  id: string; name: string; kind: 'vector' | 'text' | 'angle'; points: Vec[]
  lineIds?: [string, string]
}
export type Layers = {
  forces: boolean; components: boolean; resultant: boolean; velocity: boolean; acceleration: boolean
  axes: boolean; angles: boolean; labels: boolean; values: boolean; annotations: boolean; trails: boolean
}
export type ViewPreferences = {
  layers: Layers; axes: 'world' | 'local'; grid: boolean; snap: boolean; angleSnap: number
  precision: number; forceScale: number; labels: Record<string, string>
}
export type Scene = {
  version: 1 | 2; name: string; gravity: number; bodies: Body[]; surfaces: Surface[]
  fixtures: Fixture[]; ropes: Rope[]; annotations: Annotation[]; view: ViewPreferences
}
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y
export const norm = (a: Vec) => Math.hypot(a.x, a.y)
export const unit = (a: Vec) => mul(a, 1 / (norm(a) || 1))
export const direction = (degrees: number): Vec => ({ x: Math.cos(degrees * Math.PI / 180), y: Math.sin(degrees * Math.PI / 180) })
export const angleOf = (v: Vec) => Math.atan2(v.y, v.x) * 180 / Math.PI
export const normal = (s: Surface): Vec => direction(s.angle + 90)
export const tangent = (s: Surface): Vec => direction(s.angle)
export const surfaceCoordinate = (b: Body, s: Surface) => dot(sub(b.position, s.origin), tangent(s))
export const onSurface = (b: Body, s: Surface, coordinate = surfaceCoordinate(b, s)): Body => ({
  ...b, surfaceId: s.id, angle: s.angle,
  position: add(add(s.origin, mul(tangent(s), coordinate)), mul(normal(s), b.height / 2)),
  velocity: mul(tangent(s), dot(b.velocity, tangent(s))),
})
export function endpointPosition(scene: Scene, end: Endpoint): Vec | undefined {
  return end.kind === 'body' ? scene.bodies.find(b => b.id === end.id)?.position : scene.fixtures.find(f => f.id === end.id && f.kind === end.kind)?.position
}
export const PULLEY_RADIUS = 0.25
export const pulleyPasses = (rope: Rope): PulleyPass[] => rope.pulleys ?? (rope.pulleyId ? [{ id: rope.pulleyId, wrap: -1 }] : [])
export function fixturePosition(scene: Scene, f: Fixture): Vec {
  const body = f.attachment && scene.bodies.find(b => b.id === f.attachment!.bodyId)
  return body ? add(body.position, f.attachment!.offset) : f.position
}
export function syncFixtures(scene: Scene): Scene {
  return { ...scene, fixtures: scene.fixtures.map(f => ({ ...f, position: fixturePosition(scene, f) })) }
}
export function ropeGuide(scene: Scene, rope: Rope, index: number): Vec | undefined {
  const route = routeGeometry(scene, rope)
  return index === 0 ? route.segments[0]?.end : route.segments.at(-1)?.start
}
export function ropeLength(scene: Scene, rope: Rope): number {
  return routeGeometry(scene, rope).length
}
/** Rebuild edited constraints in SI; rendering never feeds force calculations. */
export function rebuildScene(scene: Scene): Scene {
  let next = structuredClone(scene)
  next.bodies = next.bodies.map(b => {
    const s = next.surfaces.find(s => s.id === b.surfaceId)
    return s ? onSurface(b, s, Math.max(b.width / 2, Math.min(s.length - b.width / 2, surfaceCoordinate(b, s)))) : b
  })
  next = syncFixtures(next)
  next.ropes = next.ropes.map(r => { const length = ropeLength(next, r); return { ...r, length: Number.isFinite(length) ? length : r.length } })
  const lineIds = new Set([...next.surfaces.map(s => s.id), ...next.bodies.flatMap(b => b.forces.map(f => f.id)), ...next.annotations.filter(a => a.kind === 'vector').map(a => a.id)])
  next.annotations = next.annotations.filter(a => !a.lineIds || a.lineIds.every(id => lineIds.has(id)))
  return next
}
export const defaultView = (): ViewPreferences => ({
  layers: { forces: true, components: false, resultant: false, velocity: false, acceleration: true, axes: true, angles: true, labels: true, values: true, annotations: true, trails: false },
  axes: 'local', grid: true, snap: true, angleSnap: 5, precision: 2, forceScale: 0, labels: {},
})
export const emptyScene = (): Scene => ({ version: 2, name: 'Nuevo ejercicio', gravity: 9.81, bodies: [], surfaces: [], fixtures: [], ropes: [], annotations: [], view: defaultView() })
export function makeBody(id: string, position: Vec, kind: Body['kind'] = 'block'): Body {
  return { id, name: kind === 'point' ? 'Masa puntual' : 'Bloque', kind, mass: 5, position, velocity: { x: 0, y: 0 }, width: kind === 'point' ? 0.3 : 0.8, height: kind === 'point' ? 0.3 : 0.55, angle: 0, forces: [] }
}
export function removeObjects(scene: Scene, ids: string[]): Scene {
  const next = structuredClone(scene), removed = new Set(ids)
  next.bodies = next.bodies.filter(b => !removed.has(b.id)).map(b => ({ ...b, surfaceId: b.surfaceId && removed.has(b.surfaceId) ? undefined : b.surfaceId }))
  next.surfaces = next.surfaces.filter(s => !removed.has(s.id))
  next.fixtures = next.fixtures.filter(f => !removed.has(f.id)).map(f => f.attachment && removed.has(f.attachment.bodyId) ? { ...f, attachment: undefined } : f)
  next.ropes = next.ropes.filter(r => !removed.has(r.id) && !r.ends.some(e => removed.has(e.id))).map(r => ({ ...r, pulleyId: undefined, pulleys: pulleyPasses(r).filter(p => !removed.has(p.id)) }))
  next.annotations = next.annotations.filter(a => !removed.has(a.id) && !a.lineIds?.some(id => removed.has(id)))
  return rebuildScene(next)
}
import { routeGeometry } from './ropeGeometry.ts'

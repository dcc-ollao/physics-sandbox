import { add, angleOf, direction, dot, mul, norm, normal, onSurface, pulleyPasses, sub, surfaceCoordinate, tangent } from './model.ts'
import type { Body, Scene, Surface, Vec } from './model.ts'
export type Camera = { x: number; y: number; zoom: number }
export const WIDTH = 1000, HEIGHT = 560, PIXELS_PER_METRE = 90
export function toScreen(v: Vec, c: Camera): Vec { return { x: WIDTH / 2 + (v.x - c.x) * PIXELS_PER_METRE * c.zoom, y: HEIGHT / 2 - (v.y - c.y) * PIXELS_PER_METRE * c.zoom } }
export function toWorld(v: Vec, c: Camera): Vec { return { x: c.x + (v.x - WIDTH / 2) / (PIXELS_PER_METRE * c.zoom), y: c.y - (v.y - HEIGHT / 2) / (PIXELS_PER_METRE * c.zoom) } }
export const snap = (n: number, step: number) => Math.round(n / step) * step
export function fitCamera(scene: Scene): Camera {
  const pts = [...scene.bodies.map(b => b.position), ...scene.fixtures.map(f => f.position), ...scene.surfaces.flatMap(s => [s.origin, add(s.origin, mul(tangent(s), s.length))]), ...scene.annotations.flatMap(a => a.points)]
  if (!pts.length) return { x: 0, y: 1, zoom: 1 }
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom: Math.max(0.15, Math.min(1.3, 750 / ((maxX - minX + 2) * PIXELS_PER_METRE), 350 / ((maxY - minY + 2) * PIXELS_PER_METRE))) }
}
export function attachNear(body: Body, scene: Scene): Body {
  const s = scene.surfaces.find(s => {
    const coordinate = surfaceCoordinate(body, s), clearance = dot(sub(body.position, s.origin), normal(s))
    return coordinate >= body.width / 2 && coordinate <= s.length - body.width / 2 && Math.abs(clearance - body.height / 2) < 0.75
  })
  return s ? onSurface(body, s) : { ...body, surfaceId: undefined }
}
/** Preserve the contact coordinate and route a connected fixed guide with a rotated track. */
export function changeSurface(scene: Scene, id: string, patch: Partial<Surface>): Scene {
  const next = structuredClone(scene), old = scene.surfaces.find(s => s.id === id)!, changed = { ...old, ...patch }
  next.surfaces = next.surfaces.map(s => s.id === id ? changed : s)
  next.bodies = next.bodies.map(b => b.surfaceId === id ? onSurface({ ...b, velocity: { x: 0, y: 0 } }, changed, Math.max(b.width / 2, Math.min(changed.length - b.width / 2, surfaceCoordinate(b, old)))) : b)
  for (const r of next.ropes) {
    const end = r.ends.find(e => e.kind === 'body' && scene.bodies.find(b => b.id === e.id)?.surfaceId === id)
    if (!end) continue
    const guideId = pulleyPasses(r)[0]?.id ?? r.ends.find(e => e.kind === 'anchor')?.id
    const originalGuide = scene.fixtures.find(f => f.id === guideId)
    if (!originalGuide) continue
    const delta = sub(originalGuide.position, old.origin)
    const p = add(changed.origin, add(mul(tangent(changed), dot(delta, tangent(old))), mul(normal(changed), dot(delta, normal(old)))))
    next.fixtures = next.fixtures.map(f => f.id === guideId ? { ...f, position: p } : f)
    const shift = sub(p, originalGuide.position)
    next.bodies = next.bodies.map(b => !b.surfaceId && r.ends.some(e => e.id === b.id) ? { ...b, position: add(b.position, shift), velocity: { x: 0, y: 0 } } : b)
  }
  return next
}
export function undirectedAngle(a: Vec, b: Vec) { return Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (norm(a) * norm(b) || 1)))) * 180 / Math.PI }
export function lineVector(scene: Scene, id: string): Vec | undefined {
  const s = scene.surfaces.find(s => s.id === id)
  if (s) return direction(s.angle)
  const a = scene.annotations.find(a => a.id === id && a.kind === 'vector')
  if (a) return sub(a.points[1], a.points[0])
  for (const b of scene.bodies) { const f = b.forces.find(f => f.id === id); if (f) return direction(f.angle) }
}
export function annotationAngle(scene: Scene, points: Vec[], lineIds?: [string, string]) {
  if (lineIds) { const a = lineVector(scene, lineIds[0]), b = lineVector(scene, lineIds[1]); return a && b ? undirectedAngle(a, b) : NaN }
  return points.length >= 3 ? undirectedAngle(sub(points[1], points[0]), sub(points[2], points[0])) : 0
}
export const rotationFromHandle = (origin: Vec, point: Vec, angularSnap: number) => angularSnap > 0 ? snap(angleOf(sub(point, origin)), angularSnap) : angleOf(sub(point, origin))

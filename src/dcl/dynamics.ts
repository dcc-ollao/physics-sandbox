import { add, direction, dot, mul, norm, normal, pulleyPasses, sub, surfaceCoordinate, tangent } from './model.ts'
import type { Scene, Vec } from './model.ts'
import type { BodySolution, Force, Solution } from './physics.ts'
import { contactRow, handleRate, inverseMasses, ropeCurvature, rowDot, solveLinear, velocities } from './constraints.ts'
import { ropeJacobian, routeGeometry } from './ropeGeometry.ts'

const EPS = 1e-7
type Reaction = { row: number[]; force: number[]; target: number; kind: 'rope' | 'normal' | 'friction'; index: number }
/** Newton + geometric constraints. Multipliers are actual rope tension/contact reactions. */
export function solveDynamics(scene: Scene): Solution {
  const diagnostics: string[] = [], size = scene.bodies.length * 2, inv = inverseMasses(scene), v = velocities(scene)
  const forceLists: Force[][] = scene.bodies.map(b => [{ id: `${b.id}:P`, kind: 'weight', label: 'P', vector: { x: 0, y: -b.mass * scene.gravity } }, ...b.forces.map(f => ({ id: f.id, kind: 'applied' as const, label: f.label, vector: mul(direction(f.angle), f.magnitude) }))])
  const base = forceLists.flatMap(fs => { const sum = fs.reduce((sum, f) => add(sum, f.vector), { x: 0, y: 0 }); return [sum.x, sum.y] })
  const geometries = scene.ropes.map(r => routeGeometry(scene, r))
  const contact = scene.bodies.map(b => !!b.surfaceId), staticContact = scene.bodies.map(b => {
    const s = scene.surfaces.find(s => s.id === b.surfaceId)
    return !!s && s.muS > 0 && Math.abs(dot(b.velocity, tangent(s))) < EPS
  })
  const slideSign = scene.bodies.map((b, i) => { const s = scene.surfaces.find(s => s.id === b.surfaceId); return s ? Math.sign(dot(b.velocity, tangent(s))) || Math.sign(dot({ x: base[i * 2], y: base[i * 2 + 1] }, tangent(s))) || 1 : 1 })
  if (!Number.isFinite(scene.gravity) || scene.gravity < 0) diagnostics.push('La gravedad debe ser finita y no negativa.')
  for (const s of scene.surfaces) if (s.length <= 0 || s.muK < 0 || s.muS < s.muK || Math.abs(s.angle) > 80) diagnostics.push(`${s.name}: revisa longitud, ángulo y fricción (0 ≤ μk ≤ μs).`)
  scene.bodies.forEach((b, i) => {
    if (!(b.mass > 0) || !Number.isFinite(b.mass)) diagnostics.push(`${b.name}: la masa debe ser positiva.`)
    if (b.forces.some(f => !Number.isFinite(f.magnitude) || f.magnitude < 0 || !Number.isFinite(f.angle))) diagnostics.push(`${b.name}: revisa la magnitud y dirección de sus fuerzas.`)
    const s = scene.surfaces.find(s => s.id === b.surfaceId)
    if (b.surfaceId && !s) diagnostics.push(`${b.name}: la superficie no existe.`)
    if (s && (surfaceCoordinate(b, s) < b.width / 2 - EPS || surfaceCoordinate(b, s) > s.length - b.width / 2 + EPS || Math.abs(dot(sub(b.position, s.origin), normal(s)) - b.height / 2) > 1e-6)) diagnostics.push(`${b.name}: está fuera del contacto finito.`)
    if (s && Math.abs(rowDot(contactRow(scene, i), v)) > 1e-6) diagnostics.push(`${b.name}: la velocidad debe ser tangente al apoyo.`)
  })
  for (const f of scene.fixtures) if (f.kind === 'mobile-pulley' && (!f.attachment || !scene.bodies.some(b => b.id === f.attachment!.bodyId))) diagnostics.push(`${f.name}: engancha una carga al eje. La polea ideal no tiene masa propia.`)
  const used = new Set<string>()
  scene.ropes.forEach((r, i) => {
    const g = geometries[i]
    if (g.diagnostic) diagnostics.push(g.diagnostic)
    if (Math.abs(g.length - r.length) > 1e-6) diagnostics.push(`${r.name}: longitud incompatible. Reconstruye las condiciones iniciales.`)
    if (Math.abs(rowDot(ropeJacobian(scene, r), v) + handleRate(scene, r)) > 1e-6) diagnostics.push(`${r.name}: velocidades incompatibles con la cuerda inextensible.`)
    for (const p of pulleyPasses(r)) {
      if (used.has(p.id)) diagnostics.push(`${r.name}: la garganta ya está ocupada por otra cuerda. Usa otra polea.`)
      used.add(p.id)
    }
  })
  const invalid = (): Solution => ({ valid: false, diagnostics: [...new Set(diagnostics)], bodies: {}, ropes: Object.fromEntries(scene.ropes.map(r => [r.id, { state: 'invalid' as const }])), pulleys: {} })
  if (diagnostics.length) return invalid()
  let reactions: Reaction[] = [], values: number[] = [], acceleration: number[] = [], converged = false
  const build = (withStatic: boolean) => {
    const rows: Reaction[] = scene.ropes.map((r, i) => { const row = ropeJacobian(scene, r); return { row, force: row.map(x => -x), target: -ropeCurvature(scene, r), kind: 'rope', index: i } })
    scene.bodies.forEach((b, i) => {
      if (!contact[i]) return
      const s = scene.surfaces.find(s => s.id === b.surfaceId)!, row = contactRow(scene, i), t = contactRow(scene, i, true)
      const force = row.map((x, j) => x - ((!staticContact[i] || !withStatic) ? s.muK * slideSign[i] * t[j] : 0))
      rows.push({ row, force, target: 0, kind: 'normal', index: i })
      if (withStatic && staticContact[i]) rows.push({ row: t, force: t, target: 0, kind: 'friction', index: i })
    })
    const matrix = rows.map(a => rows.map(b => a.row.reduce((sum, x, i) => sum + x * inv[i] * b.force[i], 0)))
    const rhs = rows.map(r => r.target - r.row.reduce((sum, x, i) => sum + x * inv[i] * base[i], 0))
    return { rows, multipliers: solveLinear(matrix, rhs) }
  }
  for (let iteration = 0; iteration < scene.bodies.length * 3 + 4; iteration++) {
    const candidate = build(true)
    if (!candidate.multipliers) {
      diagnostics.push('Equilibrio indeterminado o restricciones redundantes: no hay una tensión única. Retira una conexión redundante o reduce la fricción estática.')
      return invalid()
    }
    reactions = candidate.rows; values = candidate.multipliers
    let retry = false
    for (let j = 0; j < reactions.length; j++) {
      const r = reactions[j], i = r.index
      if (r.kind === 'normal' && values[j] < -EPS) { contact[i] = false; staticContact[i] = false; retry = true }
      if (r.kind === 'friction') {
        const s = scene.surfaces.find(s => s.id === scene.bodies[i].surfaceId)!, N = values[reactions.findIndex(r => r.kind === 'normal' && r.index === i)]
        if (Math.abs(values[j]) > s.muS * Math.max(0, N) + EPS) { staticContact[i] = false; slideSign[i] = -Math.sign(values[j]); retry = true }
      }
    }
    if (retry) continue
    acceleration = base.map((f, i) => inv[i] * (f + reactions.reduce((sum, r, j) => sum + r.force[i] * values[j], 0)))
    // At rest, kinetic friction must oppose the incipient coupled motion, not each body's isolated weight.
    scene.bodies.forEach((b, i) => {
      const s = scene.surfaces.find(s => s.id === b.surfaceId)
      if (s && contact[i] && !staticContact[i] && Math.abs(dot(b.velocity, tangent(s))) < EPS) {
        const a = dot({ x: acceleration[i * 2], y: acceleration[i * 2 + 1] }, tangent(s))
        if (Math.abs(a) > EPS && Math.sign(a) !== slideSign[i]) { slideSign[i] = Math.sign(a); retry = true }
      }
    })
    if (retry) continue
    converged = true
    break
  }
  if (!converged || acceleration.length !== size || acceleration.some(x => !Number.isFinite(x))) { diagnostics.push('No converge el régimen de contacto. Cambia la fuerza o las condiciones iniciales.'); return invalid() }
  const tensions = scene.ropes.map((_, i) => values[reactions.findIndex(r => r.kind === 'rope' && r.index === i)])
  if (tensions.some(T => T < -EPS)) { diagnostics.push('La cuerda quedaría floja: la solución exige compresión. La transición a cuerda floja no está implementada.'); return invalid() }
  const pulleyForces: Record<string, Force[]> = Object.create(null)
  scene.ropes.forEach((r, i) => {
    const T = Math.max(0, tensions[i])
    for (const c of geometries[i].contributions) {
      const force: Force = { id: `${r.id}:T:${c.key}`, kind: 'tension', label: 'T', vector: mul(c.vector, T), point: c.point }
      if (c.bodyId) { const b = scene.bodies.findIndex(b => b.id === c.bodyId); if (b >= 0) forceLists[b].push(force) }
      if (c.fixtureId) (pulleyForces[c.fixtureId] ??= []).push(force)
    }
  })
  const bodies: Record<string, BodySolution> = Object.create(null)
  scene.bodies.forEach((b, i) => {
    const s = scene.surfaces.find(s => s.id === b.surfaceId), t = s ? tangent(s) : { x: 1, y: 0 }, n = s ? normal(s) : { x: 0, y: 1 }
    const normalIndex = reactions.findIndex(r => r.kind === 'normal' && r.index === i), N = normalIndex >= 0 ? Math.max(0, values[normalIndex]) : 0
    const frictionIndex = reactions.findIndex(r => r.kind === 'friction' && r.index === i), f = frictionIndex >= 0 ? values[frictionIndex] : s && contact[i] ? -s.muK * N * slideSign[i] : 0
    if (s && contact[i]) forceLists[i].push({ id: `${b.id}:N`, kind: 'normal', label: 'N', vector: mul(n, N) })
    if (Math.abs(f) > EPS) forceLists[i].push({ id: `${b.id}:f`, kind: 'friction', label: 'f', vector: mul(t, f) })
    const count = forceLists[i].filter(f => f.kind === 'tension').length
    let number = 0
    forceLists[i] = forceLists[i].map(f => f.kind === 'tension' ? { ...f, id: count === 1 ? `${b.id}:T` : `${b.id}:${f.id}`, label: count === 1 ? 'T' : `T${++number}` } : f)
    const net: Vec = forceLists[i].reduce((sum, f) => add(sum, f.vector), { x: 0, y: 0 })
    const T = Math.max(0, ...scene.ropes.flatMap((_, j) => geometries[j].contributions.some(c => c.bodyId === b.id) ? [tensions[j]] : []))
    bodies[b.id] = { id: b.id, forces: forceLists[i], net, acceleration: mul(net, 1 / b.mass), axis: t, normalAxis: n, normal: N, friction: Math.abs(f), tension: T, regime: s ? !contact[i] ? 'detached' : staticContact[i] || (norm(b.velocity) < EPS && norm(net) < EPS) ? 'static' : 'kinetic' : 'free' }
  })
  return { valid: true, diagnostics: [], bodies, ropes: Object.fromEntries(scene.ropes.map((r, i) => [r.id, { state: tensions[i] > EPS ? 'taut' as const : 'zero' as const, tension: Math.max(0, tensions[i]), length: geometries[i].length }])), pulleys: Object.fromEntries(Object.entries(pulleyForces).map(([id, forces]) => [id, { forces, net: forces.reduce((sum, f) => add(sum, f.vector), { x: 0, y: 0 }) }])) }
}

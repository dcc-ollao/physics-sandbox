import { add, dot, mul, norm, normal, onSurface, ropeLength, sub, surfaceCoordinate } from './model.ts'
import type { Scene, Vec } from './model.ts'
import { solveScene, type Solution } from './physics.ts'
import { projectConstraints } from './constraints.ts'

export const FIXED_STEP = 1 / 240
export type SimulationState = { scene: Scene; time: number; halted: string | null; solution: Solution; trails: Record<string, Vec[]> }
export function initialState(scene: Scene): SimulationState {
  const copy = structuredClone(scene), solution = solveScene(copy)
  return { scene: copy, time: 0, halted: solution.valid ? null : solution.diagnostics.join(' '), solution, trails: {} }
}
/** Constrained velocity Verlet, with exact friction stop events and a fixed SI timestep. */
export function stepSimulation(state: SimulationState, dt = FIXED_STEP): SimulationState {
  if (state.halted || !state.solution.valid) return state
  if (!Number.isFinite(dt) || dt <= 0 || dt > FIXED_STEP + 1e-12) return { ...state, halted: 'El paso físico debe ser positivo y no superar 1/240 s.' }
  let scene = structuredClone(state.scene)
  let remaining = dt
  for (let event = 0; remaining > 1e-12 && event < 8; event++) {
    const solution = solveScene(scene)
    if (!solution.valid) return { ...state, halted: solution.diagnostics.join(' '), solution }
    let h = remaining
    for (const b of scene.bodies) {
      const result = solution.bodies[b.id], v = dot(b.velocity, result.axis), a = dot(result.acceleration, result.axis)
      if (b.surfaceId && v * a < 0) { const stop = -v / a; if (stop > 1e-12) h = Math.min(h, stop) }
    }
    const previousPositions = new Map(scene.bodies.map(b => [b.id, b.position]))
    scene.bodies = scene.bodies.map(b => {
      const result = solution.bodies[b.id]
      const velocity = add(b.velocity, mul(result.acceleration, h / 2))
      let next = { ...b, position: add(b.position, add(mul(b.velocity, h), mul(result.acceleration, h * h / 2))), velocity: norm(velocity) < 1e-9 ? { x: 0, y: 0 } : velocity }
      if (result.regime === 'detached') next = { ...next, surfaceId: undefined }
      const s = scene.surfaces.find(s => s.id === next.surfaceId)
      if (s) next = onSurface(next, s)
      return next
    })
    scene.fixtures = scene.fixtures.map(f => f.kind === 'handle' && f.velocity ? { ...f, position: add(f.position, mul(f.velocity, h)) } : f)
    const projected = projectConstraints(scene)
    if (projected.diagnostic) return { ...state, halted: projected.diagnostic }
    scene = projected.scene
    const endSolution = solveScene(scene)
    if (!endSolution.valid) return { ...state, halted: endSolution.diagnostics.join(' ') }
    // The position correction belongs to the half-step velocity. The final projection
    // supplies the constraint impulse, preventing energy drift on curved rope paths.
    scene.bodies = scene.bodies.map(b => {
      const velocity = add(mul(sub(b.position, previousPositions.get(b.id)!), 1 / h), mul(endSolution.bodies[b.id].acceleration, h / 2))
      return { ...b, velocity: norm(velocity) < 1e-9 ? { x: 0, y: 0 } : velocity }
    })
    const corrected = projectConstraints(scene, false)
    if (corrected.diagnostic) return { ...state, halted: corrected.diagnostic }
    scene = corrected.scene
    remaining -= h
  }
  // Finite tracks and collisions are termination events, never an invisible wraparound.
  for (const b of scene.bodies) {
    const s = scene.surfaces.find(s => s.id === b.surfaceId)
    if (s && (surfaceCoordinate(b, s) < b.width / 2 || surfaceCoordinate(b, s) > s.length - b.width / 2)) return { ...state, halted: `${b.name} alcanzó el extremo de ${s.name}. Reinicia o amplía la superficie.` }
    if (!b.surfaceId) for (const track of scene.surfaces) {
      const previous = state.scene.bodies.find(old => old.id === b.id)!, n = normal(track)
      const oldHeight = dot(sub(previous.position, track.origin), n) - b.height / 2, newHeight = dot(sub(b.position, track.origin), n) - b.height / 2, coordinate = surfaceCoordinate(b, track)
      if (oldHeight >= -1e-9 && newHeight < -1e-9 && coordinate >= 0 && coordinate <= track.length) return { ...state, halted: `${b.name} alcanzó ${track.name} en vuelo. Los impactos y los contactos nuevos durante la reproducción no están implementados.` }
    }
  }
  for (let i = 0; i < scene.bodies.length; i++) for (let j = i + 1; j < scene.bodies.length; j++) {
    const a = scene.bodies[i], b = scene.bodies[j]
    if (a.surfaceId && a.surfaceId === b.surfaceId && Math.abs(surfaceCoordinate(a, scene.surfaces.find(s => s.id === a.surfaceId)!) - surfaceCoordinate(b, scene.surfaces.find(s => s.id === b.surfaceId)!)) < (a.width + b.width) / 2) return { ...state, halted: 'Los cuerpos entraron en contacto. Las colisiones entre cuerpos no están implementadas.' }
    if (!a.surfaceId && !b.surfaceId && norm(sub(a.position, b.position)) < (Math.min(a.width, a.height) + Math.min(b.width, b.height)) / 2) return { ...state, halted: 'Los cuerpos entraron en contacto. Las colisiones no están implementadas.' }
  }
  for (const r of scene.ropes) if (Math.abs(ropeLength(scene, r) - r.length) > 1e-6) return { ...state, halted: `${r.name}: se alcanzó el límite geométrico de la cuerda.` }
  const solution = solveScene(scene)
  if (!solution.valid) return { ...state, halted: solution.diagnostics.join(' ') }
  const trails = { ...state.trails }
  if (scene.view.layers.trails) for (const b of scene.bodies) trails[b.id] = [...(trails[b.id] ?? []).slice(-239), b.position]
  return { scene, solution, time: state.time + dt, halted: null, trails }
}
export function advanceSimulation(state: SimulationState, steps: number): SimulationState {
  let next = state
  for (let i = 0; i < steps && !next.halted; i++) next = stepSimulation(next)
  return next
}

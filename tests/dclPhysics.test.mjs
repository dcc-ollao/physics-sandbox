import test from 'node:test'
import assert from 'node:assert/strict'
import { add, dot, emptyScene, makeBody, mul, norm, onSurface, rebuildScene, removeObjects, ropeLength, surfaceCoordinate, tangent } from '../src/dcl/model.ts'
import { axesFor, equationsFor, forceRows, solveScene } from '../src/dcl/physics.ts'
import { advanceSimulation, FIXED_STEP, initialState, stepSimulation } from '../src/dcl/simulation.ts'
import { createPreset, PRESETS } from '../src/dcl/presets.ts'
import { annotationAngle, attachNear, changeSurface, fitCamera, rotationFromHandle, toScreen, toWorld } from '../src/dcl/geometry.ts'
import { commitHistory, createHistory, redoHistory, undoHistory } from '../src/dcl/history.ts'
import { loadLibrary, parseScene, saveLibrary, serializeScene } from '../src/dcl/persistence.ts'

const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, `${a} ≈ ${b}`)
const valid = scene => { const result = solveScene(scene); assert.equal(result.valid, true, result.diagnostics.join(' ')); return result }
const bodyResult = scene => valid(scene).bodies[scene.bodies[0].id]

test('horizontal 5 kg: P = N = 49.05 N, no artificial acceleration', () => {
  const s = createPreset('rest'), r = bodyResult(s)
  near(norm(r.forces.find(f => f.kind === 'weight').vector), 49.05)
  near(r.normal, 49.05); near(norm(r.acceleration), 0)
  const state = advanceSimulation(initialState(s), 2400)
  assert.equal(state.halted, null); near(norm(state.scene.bodies[0].velocity), 0)
  near(state.scene.bodies[0].position.x, s.bodies[0].position.x)
})
test('ideal incline: weight 39.24, normal 33.98, tangent weight -19.62 and downslope a 4.905', () => {
  const s = createPreset('incline'), r = bodyResult(s), rows = forceRows(s, s.bodies[0], r)
  near(rows.find(f => f.kind === 'weight').magnitude, 39.24)
  near(r.normal, 33.9828368445, 1e-6); near(rows.find(f => f.kind === 'weight').fx, -19.62)
  near(dot(r.acceleration, tangent(s.surfaces[0])), -4.905)
})
test('Atwood: common T = 23.544 N and compatible opposite accelerations 1.962', () => {
  const s = createPreset('atwood'), r = valid(s)
  near(r.bodies.b1.tension, 23.544); near(r.bodies.b2.tension, 23.544)
  near(r.bodies.b1.acceleration.y, 1.962); near(r.bodies.b2.acceleration.y, -1.962)
})
test('static friction supplies 5 N, then 12 N causes kinetic friction and acceleration', () => {
  const s = createPreset('friction'), r = bodyResult(s)
  assert.equal(r.regime, 'static'); near(r.friction, 5); near(norm(r.acceleration), 0)
  s.bodies[0].forces[0].magnitude = 12
  const sliding = bodyResult(s)
  assert.equal(sliding.regime, 'kinetic'); near(sliding.friction, 5.886); near(sliding.acceleration.x, 3.057)
  assert.ok(stepSimulation(initialState(s)).scene.bodies[0].velocity.x > 0)
})
test('normal includes upward and downward applied forces and releases contact', () => {
  const s = createPreset('force'); s.bodies[0].forces[0] = { id: 'F1', label: 'F', magnitude: 20, angle: 90 }
  near(bodyResult(s).normal, 29.05); near(norm(bodyResult(s).acceleration), 0)
  s.bodies[0].forces[0].angle = -90; near(bodyResult(s).normal, 69.05)
  s.bodies[0].forces[0].magnitude = 60; s.bodies[0].forces[0].angle = 90
  assert.equal(bodyResult(s).regime, 'detached'); near(bodyResult(s).normal, 0)
  const state = stepSimulation(initialState(s)); assert.equal(state.scene.bodies[0].surfaceId, undefined); assert.ok(state.scene.bodies[0].velocity.y > 0)
})
test('kinetic friction opposes velocity, stopping exactly before static equilibrium', () => {
  const s = createPreset('friction'); s.bodies[0].forces = []; s.bodies[0].velocity.x = 1
  assert.ok(bodyResult(s).forces.find(f => f.kind === 'friction').vector.x < 0)
  const state = advanceSimulation(initialState(s), 480)
  assert.equal(state.halted, null); near(norm(state.scene.bodies[0].velocity), 0)
  near(state.scene.bodies[0].position.x, s.bodies[0].position.x + 1 / (2 * 0.3 * 9.81))
  s.bodies[0].velocity.x = -1; assert.ok(bodyResult(s).forces.find(f => f.kind === 'friction').vector.x > 0)
})
test('incline + hanging mass is solved together, including static friction and common T', () => {
  const s = createPreset('coupled'), r = valid(s)
  const acceleration = (3 * 9.81 - 4 * 9.81 * 0.5) / 7
  near(dot(r.bodies.b1.acceleration, tangent(s.surfaces[0])), acceleration)
  near(r.bodies.b2.acceleration.y, -acceleration)
  near(r.bodies.b1.tension, 3 * (9.81 - acceleration))
  s.surfaces[0].muS = 0.5; s.surfaces[0].muK = 0.3
  const equilibrium = valid(s)
  near(equilibrium.bodies.b1.friction, 9.81); near(norm(equilibrium.bodies.b1.acceleration), 0); near(equilibrium.bodies.b1.tension, 29.43)
})
test('all presets preserve vector sums, F=ma, coordinate components and JSON connections', () => {
  for (const p of PRESETS) {
    const s = createPreset(p.id), solution = valid(s)
    assert.deepEqual(parseScene(serializeScene(s)), s)
    for (const b of s.bodies) {
      const r = solution.bodies[b.id], sum = r.forces.reduce((v, f) => add(v, f.vector), { x: 0, y: 0 })
      near(sum.x, r.net.x); near(sum.y, r.net.y); near(sum.x / b.mass, r.acceleration.x); near(sum.y / b.mass, r.acceleration.y)
      const [x, y] = axesFor(s, b)
      for (const row of forceRows(s, b, r)) { const recovered = add(mul(x, row.fx), mul(y, row.fy)); near(recovered.x, row.vector.x); near(recovered.y, row.vector.y) }
      assert.equal(equationsFor(s, b, r).length, 6)
    }
  }
})
test('rope length and velocity constraint are conserved over hundreds of steps', () => {
  for (const id of ['atwood', 'coupled']) {
    const scene = createPreset(id), state = advanceSimulation(initialState(scene), 120)
    assert.equal(state.halted, null); near(state.time, 0.5)
    near(ropeLength(state.scene, state.scene.ropes[0]), scene.ropes[0].length)
    if (id === 'atwood') near(state.scene.bodies[0].velocity.y + state.scene.bodies[1].velocity.y, 0)
    else near(dot(state.scene.bodies[0].velocity, tangent(scene.surfaces[0])) + state.scene.bodies[1].velocity.y, 0)
  }
})
test('fixed stepping is deterministic regardless of rendering batches', () => {
  const initial = initialState(createPreset('coupled')), a = advanceSimulation(initial, 120)
  let b = initial
  for (let i = 0; i < 12; i++) b = advanceSimulation(b, 10)
  assert.deepEqual(a, b); near(a.time, FIXED_STEP * 120)
})
test('rotation updates body contact, axes, geometry, forces and coupled guides', () => {
  for (const id of ['incline', 'coupled']) {
    const s = createPreset(id), coordinate = surfaceCoordinate(s.bodies[0], s.surfaces[0])
    const changed = rebuildScene(changeSurface(s, 'surface', { angle: 45 }))
    near(changed.bodies[0].angle, 45); near(surfaceCoordinate(changed.bodies[0], changed.surfaces[0]), coordinate)
    const r = valid(changed); near(r.bodies.b1.normal, 4 * 9.81 * Math.cos(Math.PI / 4))
    assert.notEqual(norm(r.bodies.b1.acceleration), norm(bodyResult(s).acceleration))
  }
  near(rotationFromHandle({ x: 0, y: 0 }, { x: Math.cos(34 * Math.PI / 180), y: Math.sin(34 * Math.PI / 180) }, 5), 35)
})
test('drag contact snapping and SI/screen transform round trips', () => {
  const scene = createPreset('incline'), s = scene.surfaces[0], b = makeBody('new', add(scene.bodies[0].position, { x: 0.1, y: 0.1 }))
  const attached = attachNear(b, scene); assert.equal(attached.surfaceId, s.id); near(attached.angle, s.angle)
  const camera = fitCamera(scene), p = { x: 2.7, y: -1.5 }, restored = toWorld(toScreen(p, camera), camera)
  near(restored.x, p.x); near(restored.y, p.y)
  near(annotationAngle(scene, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }]), 90)
})
test('unsupported, slack and incompatible systems return no partial force numbers', () => {
  const s = createPreset('atwood'); s.bodies[0].velocity.y = 1
  const incompatible = solveScene(s); assert.equal(incompatible.valid, false); assert.deepEqual(incompatible.bodies, {})
  s.bodies[0].velocity.y = 0; s.bodies[0].position = { ...s.fixtures[0].position }
  assert.equal(solveScene(rebuildScene(s)).valid, false)
  const coupled = createPreset('coupled'); coupled.ropes.push({ ...coupled.ropes[0], id: 'second' }); assert.equal(solveScene(coupled).valid, false)
  const anchor = createPreset('rest'); anchor.fixtures.push({ id: 'anchor', kind: 'anchor', name: 'Anclaje', position: add(anchor.bodies[0].position, { x: -2, y: 0 }) }); anchor.ropes.push({ id: 'r', name: 'Cuerda', ends: [{ kind: 'body', id: 'b1' }, { kind: 'anchor', id: 'anchor' }], length: 2 }); anchor.bodies[0].forces = [{ id: 'F', label: 'F', magnitude: 10, angle: 180 }]
  assert.equal(solveScene(anchor).valid, false)
})
test('anchored body has correct tension, and friction makes its equilibrium indeterminate', () => {
  const s = createPreset('rest'); s.fixtures.push({ id: 'anchor', kind: 'anchor', name: 'Anclaje', position: add(s.bodies[0].position, { x: 2, y: 0 }) }); s.ropes.push({ id: 'r', name: 'Cuerda', ends: [{ kind: 'body', id: 'b1' }, { kind: 'anchor', id: 'anchor' }], length: 2 }); s.bodies[0].forces = [{ id: 'F', label: 'F', magnitude: 10, angle: 180 }]
  near(bodyResult(s).tension, 10); near(norm(bodyResult(s).acceleration), 0)
  s.surfaces[0].muS = 0.5; assert.equal(solveScene(s).valid, false)
})
test('local storage, malformed files, duplicate IDs and broken contacts are validated', () => {
  const map = new Map(), storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }, scene = createPreset('coupled')
  const entries = [{ id: 'saved', savedAt: '2026-10-11T00:00:00Z', scene }]; saveLibrary(storage, entries); assert.deepEqual(loadLibrary(storage), entries)
  for (const edit of [s => { s.version = 3 }, s => { s.bodies[0].mass = -1 }, s => { s.bodies[1].id = s.bodies[0].id }, s => { s.ropes[0].ends[0].id = 'missing' }, s => { s.bodies[0].surfaceId = 'missing' }, s => { s.view.precision = 100 }, s => { s.view.layers.forces = 'yes' }]) { const s = structuredClone(scene); edit(s); assert.throws(() => parseScene(serializeScene(s))) }
  assert.throws(() => parseScene('bad json'))
})
test('portable arbitrary object IDs are solved safely and angular bindings survive or are removed with their source', () => {
  const s = createPreset('rest'); s.bodies[0].id = '__proto__'
  const imported = parseScene(serializeScene(s)), result = valid(imported)
  near(result.bodies.__proto__.normal, 49.05)
  imported.annotations = [
    { id: 'vector', name: 'Vector', kind: 'vector', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
    { id: 'measurement', name: 'Ángulo', kind: 'angle', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], lineIds: ['surface', 'vector'] },
  ]
  assert.deepEqual(parseScene(serializeScene(imported)).annotations, imported.annotations)
  const removed = removeObjects(imported, ['vector']); assert.equal(removed.annotations.length, 0)
  imported.annotations[1].lineIds[1] = 'missing'; assert.throws(() => parseScene(serializeScene(imported)))
})
test('undo/redo restores geometry and semantic connections; new edit clears redo', () => {
  const scene = createPreset('coupled'), changed = rebuildScene(changeSurface(scene, 'surface', { angle: 35 })), edited = removeObjects(changed, ['b2'])
  let h = commitHistory(commitHistory(createHistory(scene), changed), edited)
  assert.equal(h.present.ropes.length, 0)
  h = undoHistory(h); assert.deepEqual(h.present, changed); near(h.present.surfaces[0].angle, 35)
  h = undoHistory(h); assert.deepEqual(h.present, scene)
  h = redoHistory(h); assert.deepEqual(h.present, changed)
  h = commitHistory(h, { ...changed, gravity: 5 }); assert.equal(h.future.length, 0)
})
test('pause leaves state untouched, edit reinitializes time, reset reproduces initial conditions', () => {
  const scene = createPreset('incline'), start = initialState(scene), advanced = advanceSimulation(start, 20)
  assert.ok(advanced.time > 0); near(start.time, 0); assert.deepEqual(start.scene, scene)
  const edit = initialState(rebuildScene(changeSurface(advanced.scene, 'surface', { angle: 35 })))
  near(edit.time, 0); assert.equal(edit.halted, null)
  assert.deepEqual(initialState(scene), start)
})
test('after stepping a coupled system, editing angle or friction resets both velocities coherently', () => {
  const advanced = advanceSimulation(initialState(createPreset('coupled')), 24)
  for (const patch of [{ angle: 45 }, { muS: 0.2, muK: 0.1 }]) {
    const changed = rebuildScene(changeSurface(advanced.scene, 'surface', patch)), state = advanceSimulation(initialState(changed), 24)
    assert.equal(state.halted, null); assert.equal(state.solution.valid, true); near(state.time, 0.1)
    changed.bodies.forEach(b => near(norm(b.velocity), 0))
  }
})
test('a returning airborne body stops at a surface instead of passing through it', () => {
  const scene = createPreset('rest'); scene.bodies[0].surfaceId = undefined; scene.bodies[0].position.y += 1
  const state = advanceSimulation(initialState(scene), 240)
  assert.match(state.halted, /impactos/); assert.ok(state.solution.valid)
})
test('finite surface and pulley bounds halt without publishing an invalid step', () => {
  for (const id of ['incline', 'atwood']) {
    const state = advanceSimulation(initialState(createPreset(id)), 2400)
    assert.ok(state.halted); assert.ok(state.solution.valid); assert.ok(state.time < 10)
  }
})
test('a free point mass follows analytic ballistic motion and annotations never add forces', () => {
  const scene = emptyScene(); const b = makeBody('b', { x: 0, y: 2 }, 'point'); b.velocity = { x: 3, y: 4 }; scene.bodies.push(b)
  scene.annotations.push({ id: 'note', name: 'Vector docente', kind: 'vector', points: [{ x: 0, y: 0 }, { x: 100, y: 100 }] })
  const state = advanceSimulation(initialState(scene), 240)
  assert.equal(state.halted, null); near(state.scene.bodies[0].position.x, 3); near(state.scene.bodies[0].position.y, 2 + 4 - 9.81 / 2); near(state.scene.bodies[0].velocity.y, 4 - 9.81)
  assert.equal(state.solution.bodies.b.forces.length, 1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { AU, C, DAY, G, G_SI, KM_S, SOLAR_MASS, SOLAR_RADIUS, GravitySimulation, centerBodies, invariants, physicalRadius } from '../src/gravityPhysics.ts'

const body = (id, patch = {}) => ({ id, name: id, kind: 'star', mass: 1, radius: 1, x: 0, y: 0, vx: 0, vy: 0, spin: 14, color: '#ffc777', ...patch })
const options = (tolerance = 1e-9) => ({ tolerance, maxStep: 10, collision: 'merge' })
function evolve(simulation, days) {
  const target = simulation.time + days
  let batches = 0
  while (simulation.time < target - 1e-10 && !simulation.halted) {
    simulation.advance(target - simulation.time, 20_000)
    assert.ok(++batches < 100, 'integration completes within the bounded work budget')
  }
  return simulation.snapshot()
}

test('SI conversions and Schwarzschild radius agree with the defining equations', () => {
  assert.equal(G, G_SI * SOLAR_MASS * DAY ** 2 / AU ** 3)
  assert.ok(Math.abs(KM_S * AU / DAY - 1000) < 1e-10)
  assert.equal(physicalRadius(body('sun')), SOLAR_RADIUS / AU)
  const bh = physicalRadius(body('bh', { kind: 'black-hole', mass: 8 })) * AU
  assert.ok(Math.abs(bh - 2 * G_SI * 8 * SOLAR_MASS / C ** 2) < 1e-8)
  assert.ok(bh > 23_600 && bh < 23_700)
})

test('an isolated body moves in a straight line at constant velocity', () => {
  const sim = new GravitySimulation([body('one', { x: 1, y: -2, vx: 0.012, vy: -0.03 })])
  const result = evolve(sim, 100)
  assert.ok(Math.abs(result.bodies[0].x - 2.2) < 1e-12)
  assert.ok(Math.abs(result.bodies[0].y + 5) < 1e-12)
  assert.equal(result.bodies[0].vx, 0.012)
  assert.equal(result.events.length, 0)
})

test('equal-mass circular binary returns after its analytic period and conserves invariants', () => {
  const v = Math.sqrt(G / 2), period = 2 * Math.PI * 0.5 / v
  const initial = [body('a', { x: -0.5, vy: -v }), body('b', { x: 0.5, vy: v })]
  const sim = new GravitySimulation(initial, options(1e-11))
  const angular = invariants(initial).angularMomentum
  const result = evolve(sim, period * 10)
  assert.equal(result.halted, null)
  assert.ok(Math.hypot(result.bodies[0].x + 0.5, result.bodies[0].y) < 1e-7)
  assert.ok(result.diagnostics.energyDrift < 1e-9)
  assert.ok(result.diagnostics.momentumDrift < 1e-14)
  assert.ok(Math.abs(result.diagnostics.angularMomentum - angular) < 1e-11)
  console.log('Binary: energy drift', result.diagnostics.energyDrift, 'after 10 periods;', result.steps, 'steps')
})

test('tightening the tolerance improves the orbital position error', () => {
  const v = Math.sqrt(G / 2), period = Math.PI / v
  const initial = [body('a', { x: -0.5, vy: -v }), body('b', { x: 0.5, vy: v })]
  const run = tolerance => evolve(new GravitySimulation(initial, options(tolerance)), period * 4)
  const loose = run(1e-5), tight = run(1e-11)
  const error = result => Math.hypot(result.bodies[0].x + 0.5, result.bodies[0].y)
  assert.ok(error(tight) < error(loose) / 100)
  console.log('Position errors in AU: loose', error(loose), 'tight', error(tight))
})

test('the three-body figure-eight closes within the precision of its published initial data', () => {
  const v = Math.sqrt(G)
  const initial = [body('a', { x: -0.97000436, y: 0.24308753, vx: 0.466203685 * v, vy: 0.43236573 * v }),
    body('b', { x: 0.97000436, y: -0.24308753, vx: 0.466203685 * v, vy: 0.43236573 * v }),
    body('c', { vx: -0.93240737 * v, vy: -0.86473146 * v })]
  const sim = new GravitySimulation(initial, options(1e-11)), result = evolve(sim, 6.32591398 / v)
  const error = Math.max(...result.bodies.map((b, i) => Math.hypot(b.x - initial[i].x, b.y - initial[i].y)))
  assert.equal(result.events.length, 0)
  assert.ok(error < 1e-6)
  assert.ok(result.diagnostics.energyDrift < 1e-9)
  console.log('Figure-eight closure error:', error, 'AU; energy drift:', result.diagnostics.energyDrift)
})

test('a head-on collision merges without tunneling and preserves mass and linear momentum', () => {
  const initial = [body('a', { x: -0.12, vx: 8 * KM_S, radius: 2 }), body('b', { x: 0.12, vx: -8 * KM_S, radius: 2 })]
  const result = evolve(new GravitySimulation(initial), 40)
  assert.equal(result.bodies.length, 1)
  assert.equal(result.bodies[0].mass, 2)
  assert.ok(Math.abs(result.bodies[0].vx) < 1e-12)
  assert.equal(result.events.length, 1)
  assert.ok(result.events[0].time > 0 && result.events[0].time < 40)
  assert.equal(result.events[0].kind, 'merge')
  assert.ok(Number.isFinite(result.events[0].energyChange))
  assert.ok(result.diagnostics.energyDrift < 1e-6)
})

test('halt mode stops at physical contact instead of merging', () => {
  const initial = [body('a', { x: -0.03, vx: 10 * KM_S }), body('b', { x: 0.03, vx: -10 * KM_S })]
  const result = evolve(new GravitySimulation(initial, { ...options(), collision: 'halt' }), 20)
  assert.equal(result.bodies.length, 2)
  assert.ok(result.halted.includes('Contacto'))
  assert.equal(result.events[0].kind, 'halt')
  const distance = Math.hypot(result.bodies[0].x - result.bodies[1].x, result.bodies[0].y - result.bodies[1].y)
  assert.ok(Math.abs(distance - 2 * SOLAR_RADIUS / AU) < 1e-7)
})

test('a fast crossing cannot tunnel through a small physical collision sphere', () => {
  const initial = [body('a', { mass: 1e-12, radius: 0.01, x: -0.01, vx: 1 }), body('b', { mass: 1e-12, radius: 0.01, x: 0.01, vx: -1 })]
  const result = evolve(new GravitySimulation(initial), 0.05)
  assert.equal(result.bodies.length, 1)
  assert.ok(Math.abs(result.events[0].time - (0.01 - 0.01 * SOLAR_RADIUS / AU)) < 1e-7)
})

test('a nearby flyby outside the physical radii does not collide', () => {
  const initial = [body('a', { mass: 1e-12, radius: 0.01, x: -0.01, y: 0.001, vx: 0.2 }), body('b', { mass: 1e-12, radius: 0.01 })]
  const result = evolve(new GravitySimulation(initial), 0.1)
  assert.equal(result.bodies.length, 2)
  assert.equal(result.events.length, 0)
})

test('a stellar black hole captures a colliding star and its Schwarzschild radius grows', () => {
  const initial = [body('hole', { kind: 'black-hole', mass: 8, x: -0.06, vx: 1 * KM_S }), body('star', { x: 0.06, vx: -8 * KM_S })]
  const result = evolve(new GravitySimulation(initial), 20)
  assert.equal(result.bodies.length, 1)
  assert.equal(result.bodies[0].kind, 'black-hole')
  assert.equal(result.bodies[0].mass, 9)
  assert.ok(Math.abs(result.bodies[0].vx) < 1e-12)
  assert.equal(result.events[0].kind, 'capture')
  assert.ok(physicalRadius(result.bodies[0]) > physicalRadius(initial[0]))
})

test('black-hole/black-hole contact uses microscopic horizons, not visual marker sizes', () => {
  const initial = [body('a', { kind: 'black-hole', x: -1e-5 }), body('b', { kind: 'black-hole', x: 1e-5 })]
  const result = evolve(new GravitySimulation(initial, options(1e-9)), 0.1)
  assert.equal(result.halted, null)
  assert.equal(result.bodies.length, 1)
  assert.equal(result.events[0].kind, 'capture')
})

test('the force outside collision radii depends on mass, independent of object type', () => {
  const stars = [body('a', { x: -1 }), body('b', { x: 1 }), body('c', { y: 1, vx: 4 * KM_S })]
  const holes = stars.map(b => ({ ...b, kind: 'black-hole' }))
  const a = evolve(new GravitySimulation(stars), 10), b = evolve(new GravitySimulation(holes), 10)
  assert.deepEqual(a.bodies.map(b => [b.x, b.y, b.vx, b.vy]), b.bodies.map(b => [b.x, b.y, b.vx, b.vy]))
})

test('12 bodies integrate with finite states and center-of-mass momentum conservation', () => {
  const initial = centerBodies(Array.from({ length: 12 }, (_, i) => {
    const angle = i * 2.39996, r = 1 + i * 0.2
    return body(String(i), { x: Math.cos(angle) * r, y: Math.sin(angle) * r, vx: -Math.sin(angle) * 0.01, vy: Math.cos(angle) * 0.01, mass: 0.1 })
  }))
  const result = evolve(new GravitySimulation(initial), 100)
  assert.equal(result.bodies.length, 12)
  assert.ok(result.bodies.every(b => [b.x, b.y, b.vx, b.vy].every(Number.isFinite)))
  assert.ok(result.diagnostics.momentumDrift < 1e-13)
  assert.ok(result.diagnostics.energyDrift < 1e-7)
})

test('bounded work returns the actual simulated time without pretending to reach its target', () => {
  const sim = new GravitySimulation([body('a', { x: -0.5 }), body('b', { x: 0.5 })])
  const result = sim.advance(1000, 1)
  assert.ok(result.time > 0 && result.time < 1000)
  assert.equal(result.steps, 1)
})

test('invalid initial data and solver settings are rejected', () => {
  assert.throws(() => new GravitySimulation([body('a', { mass: 0 })]))
  assert.throws(() => new GravitySimulation([body('a', { x: NaN })]))
  assert.throws(() => new GravitySimulation([body('a'), body('a')]))
  assert.throws(() => new GravitySimulation(Array.from({ length: 13 }, (_, i) => body(String(i)))))
  assert.throws(() => new GravitySimulation([body('a')], { ...options(), maxStep: 0 }))
  assert.throws(() => new GravitySimulation([body('a')], { ...options(), tolerance: NaN }))
})

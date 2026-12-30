// Internal units: AU, day, solar mass. No gravitational softening is applied.
export const AU = 149_597_870_700
export const DAY = 86_400
export const SOLAR_MASS = 1.98847e30
export const SOLAR_RADIUS = 695_700_000
export const G_SI = 6.67430e-11
export const C = 299_792_458
export const G = G_SI * SOLAR_MASS * DAY ** 2 / AU ** 3
export const KM_S = 1000 * DAY / AU
export const MAX_BODIES = 12
export const BODY_COLORS = ['#ffc777', '#92d9f2', '#c4a7ff', '#a6e3a1', '#f38ba8', '#f5e0b5', '#89dceb', '#fab387', '#b4befe', '#94e2d5', '#eba0ac', '#cdd6f4']

export type Body = {
  id: string
  name: string
  kind: 'star' | 'black-hole'
  mass: number
  radius: number // Stellar radius in solar radii; ignored for a black hole.
  x: number
  y: number
  vx: number
  vy: number
  spin: number // Degrees per day; visual spin, not a relativistic Kerr parameter.
  color: string
}
export type PhysicsOptions = { tolerance: number; maxStep: number; collision: 'merge' | 'halt' }
export const DEFAULT_OPTIONS: PhysicsOptions = { tolerance: 1e-9, maxStep: 2, collision: 'merge' }
export type CollisionEvent = { time: number; x: number; y: number; names: string; kind: 'merge' | 'capture' | 'halt'; energyChange: number }
export type Diagnostics = {
  energy: number; kinetic: number; potential: number; energyDrift: number
  angularMomentum: number; momentumDrift: number; com: { x: number; y: number }
  minDistance: number; maxSpeed: number; strongField: boolean
}
export type Snapshot = {
  bodies: Body[]; time: number; steps: number; lastStep: number
  events: CollisionEvent[]; halted: string | null; diagnostics: Diagnostics
}

export function physicalRadius(body: Body) {
  return body.kind === 'black-hole'
    ? 2 * G_SI * body.mass * SOLAR_MASS / C ** 2 / AU
    : body.radius * SOLAR_RADIUS / AU
}

export function validateBodies(bodies: Body[]) {
  if (bodies.length < 1 || bodies.length > MAX_BODIES) throw new Error('Configura entre 1 y 12 cuerpos.')
  if (new Set(bodies.map(b => b.id)).size !== bodies.length) throw new Error('Los identificadores de los cuerpos deben ser únicos.')
  for (const b of bodies) {
    if (![b.mass, b.radius, b.x, b.y, b.vx, b.vy, b.spin].every(Number.isFinite)) throw new Error(`Revisa los valores de ${b.name}: deben ser números finitos.`)
    if (b.mass < 1e-12 || b.mass > 1e9) throw new Error('La masa debe estar entre 10⁻¹² y 10⁹ masas solares.')
    if (b.radius <= 0 || b.radius > 1e6) throw new Error('El radio debe ser mayor que cero y hasta 10⁶ radios solares.')
    if (Math.max(Math.abs(b.x), Math.abs(b.y)) > 1e6) throw new Error('Las posiciones deben estar dentro de ±10⁶ UA.')
    if (Math.hypot(b.vx, b.vy) >= C / 1000 * KM_S) throw new Error('La velocidad debe ser menor que la velocidad de la luz.')
  }
}

export function invariants(bodies: Body[]) {
  let kinetic = 0, potential = 0, px = 0, py = 0, angularMomentum = 0, mass = 0, x = 0, y = 0
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]
    kinetic += 0.5 * b.mass * (b.vx ** 2 + b.vy ** 2)
    px += b.mass * b.vx; py += b.mass * b.vy
    angularMomentum += b.mass * (b.x * b.vy - b.y * b.vx)
    mass += b.mass; x += b.mass * b.x; y += b.mass * b.y
    for (let j = i + 1; j < bodies.length; j++) {
      const other = bodies[j]
      potential -= G * b.mass * other.mass / Math.max(Math.hypot(b.x - other.x, b.y - other.y), physicalRadius(b) + physicalRadius(other), 1e-15)
    }
  }
  return { energy: kinetic + potential, kinetic, potential, px, py, angularMomentum, com: { x: x / mass, y: y / mass } }
}

// Dormand–Prince 5(4) tableau, published by Dormand & Prince (1980).
const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9],
  [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
  [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
  [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]]
const B = [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0]
const E = [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40]

function derivative(state: number[], bodies: Body[]) {
  const result = new Array<number>(state.length).fill(0)
  for (let i = 0; i < bodies.length; i++) {
    result[i * 4] = state[i * 4 + 2]; result[i * 4 + 1] = state[i * 4 + 3]
    for (let j = i + 1; j < bodies.length; j++) {
      const dx = state[j * 4] - state[i * 4], dy = state[j * 4 + 1] - state[i * 4 + 1]
      const r2 = Math.max(dx * dx + dy * dy, 1e-30)
      const force = G / (r2 * Math.sqrt(r2))
      result[i * 4 + 2] += force * bodies[j].mass * dx
      result[i * 4 + 3] += force * bodies[j].mass * dy
      result[j * 4 + 2] -= force * bodies[i].mass * dx
      result[j * 4 + 3] -= force * bodies[i].mass * dy
    }
  }
  return result
}

function trial(bodies: Body[], h: number, tolerance: number) {
  const y = bodies.flatMap(b => [b.x, b.y, b.vx, b.vy])
  const k: number[][] = []
  for (let stage = 0; stage < 7; stage++) {
    const next = y.map((value, index) => value + h * A[stage].reduce((sum, a, j) => sum + a * k[j][index], 0))
    k.push(derivative(next, bodies))
  }
  let error = 0
  const next = y.map((value, index) => {
    const output = value + h * B.reduce((sum, b, j) => sum + b * k[j][index], 0)
    // An absolute floor in canonical units plus relative scaling per component.
    const scale = tolerance * (1e-3 + Math.max(Math.abs(value), Math.abs(output)))
    const ratio = h * E.reduce((sum, e, j) => sum + e * k[j][index], 0) / scale
    error = Math.max(error, Math.abs(ratio))
    return output
  })
  return { next, error }
}

// Earliest swept-sphere contact on an accepted step. The encounter step cap
// bounds curvature; the integrator retries at contact before resolving it.
function firstContact(before: Body[], next: number[]) {
  let earliest = 2, pair: [number, number] | null = null
  for (let i = 0; i < before.length; i++) for (let j = i + 1; j < before.length; j++) {
    const a = before[i], b = before[j], radius = physicalRadius(a) + physicalRadius(b)
    const x = a.x - b.x, y = a.y - b.y
    const dx = next[i * 4] - next[j * 4] - x, dy = next[i * 4 + 1] - next[j * 4 + 1] - y
    const c = x * x + y * y - radius ** 2
    let t = 2
    if (c <= radius ** 2 * 1e-8) t = 0
    else {
      const aa = dx * dx + dy * dy, bb = 2 * (x * dx + y * dy), disc = bb ** 2 - 4 * aa * c
      if (aa > 0 && disc >= 0) {
        const root = (-bb - Math.sqrt(disc)) / (2 * aa)
        if (root >= 0 && root <= 1) t = root
      }
    }
    if (t < earliest) { earliest = t; pair = [i, j] }
  }
  return pair ? { fraction: earliest, pair } : null
}

export class GravitySimulation {
  bodies: Body[]
  options: PhysicsOptions
  time = 0
  steps = 0
  lastStep = 0
  halted: string | null = null
  events: CollisionEvent[] = []
  private stepSize = 0.01
  private baseline: ReturnType<typeof invariants>
  private energyScale: number
  private collisionEnergy = 0

  constructor(bodies: Body[], options: PhysicsOptions = DEFAULT_OPTIONS) {
    validateBodies(bodies)
    if (!Number.isFinite(options.tolerance) || options.tolerance < 1e-12 || options.tolerance > 1e-4 || !Number.isFinite(options.maxStep) || options.maxStep <= 0 || options.maxStep > 100) throw new Error('Revisa la tolerancia y el paso máximo.')
    this.bodies = bodies.map(b => ({ ...b }))
    this.options = { ...options }
    this.baseline = invariants(this.bodies)
    this.energyScale = Math.max(Math.abs(this.baseline.energy), this.baseline.kinetic + Math.abs(this.baseline.potential), 1e-30)
  }

  private encounterStep() {
    let cap = this.options.maxStep
    for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i], b = this.bodies[j]
      const r = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1e-15)
      const v = Math.hypot(a.vx - b.vx, a.vy - b.vy)
      cap = Math.min(cap, 0.15 * Math.sqrt(r ** 3 / (G * (a.mass + b.mass))), v > 0 ? 0.15 * r / v : Infinity)
    }
    return cap
  }

  private collide(i: number, j: number) {
    const a = this.bodies[i], b = this.bodies[j], mass = a.mass + b.mass
    const x = (a.x * a.mass + b.x * b.mass) / mass, y = (a.y * a.mass + b.y * b.mass) / mass
    const names = `${a.name} + ${b.name}`
    if (this.options.collision === 'halt') {
      this.halted = `Contacto: ${names}. Modifica las condiciones iniciales o cambia a fusión.`
      this.events.push({ time: this.time, x, y, names, kind: 'halt', energyChange: 0 })
      return
    }
    const energyBefore = invariants(this.bodies).energy
    const blackHole = a.kind === 'black-hole' || b.kind === 'black-hole'
    // Perfectly inelastic merger; mass and linear momentum are conserved.
    // Radius follows volume addition for stars, Schwarzschild mass for BHs.
    const merged: Body = { ...a, name: `(${names})`, mass, x, y,
      vx: (a.mass * a.vx + b.mass * b.vx) / mass,
      vy: (a.mass * a.vy + b.mass * b.vy) / mass,
      radius: Math.cbrt(a.radius ** 3 + b.radius ** 3), kind: blackHole ? 'black-hole' : 'star',
      spin: (a.mass * a.spin + b.mass * b.spin) / mass }
    this.bodies = this.bodies.filter((_, index) => index !== j).map((body, index) => index === i ? merged : body)
    const energyChange = invariants(this.bodies).energy - energyBefore
    this.collisionEnergy += energyChange
    this.events.push({ time: this.time, x, y, names, kind: blackHole ? 'capture' : 'merge', energyChange })
    // A horizon-scale contact can require a tiny final step. Reinitialize the
    // next step for the new system rather than treating that step as a failure.
    this.stepSize = Math.min(this.options.maxStep, 0.01)
  }

  advance(duration: number, maxAttempts = 400) {
    if (!Number.isFinite(duration) || duration < 0) throw new Error('El intervalo de simulación debe ser finito y positivo.')
    const target = this.time + duration
    let attempts = 0
    while (this.time < target && !this.halted && attempts++ < maxAttempts) {
      const overlap = firstContact(this.bodies, this.bodies.flatMap(b => [b.x, b.y, b.vx, b.vy]))
      if (overlap?.fraction === 0) { this.collide(...overlap.pair); continue }
      let h = Math.min(this.stepSize, this.encounterStep(), target - this.time)
      if (h < 1e-13 || this.time + h === this.time) {
        this.halted = 'Se alcanzó el límite de resolución temporal. Se detuvo la integración para conservar la precisión; aumenta las separaciones o reduce las masas.'
        break
      }
      let result = trial(this.bodies, h, this.options.tolerance)
      if (!Number.isFinite(result.error) || result.next.some(v => !Number.isFinite(v))) {
        this.stepSize = h * 0.2
        continue
      }
      if (result.error > 1) { this.stepSize = h * Math.max(0.1, 0.9 * result.error ** -0.2); continue }
      const contact = firstContact(this.bodies, result.next)
      if (contact && contact.fraction < 0.999999) {
        h *= Math.max(contact.fraction, 1e-9)
        result = trial(this.bodies, h, this.options.tolerance)
        if (result.error > 1 || !Number.isFinite(result.error)) { this.stepSize = h * 0.2; continue }
      }
      this.bodies = this.bodies.map((b, i) => ({ ...b, x: result.next[i * 4], y: result.next[i * 4 + 1], vx: result.next[i * 4 + 2], vy: result.next[i * 4 + 3] }))
      this.time += h; this.steps++; this.lastStep = h
      this.stepSize = Math.min(this.options.maxStep, h * Math.min(5, Math.max(0.2, result.error === 0 ? 5 : 0.9 * result.error ** -0.2)))
      // Resolve only an actual contact after the shortened, curved RK step.
      const actual = firstContact(this.bodies, this.bodies.flatMap(b => [b.x, b.y, b.vx, b.vy]))
      if (actual) this.collide(...actual.pair)
    }
    return this.snapshot()
  }

  snapshot(): Snapshot {
    const inv = invariants(this.bodies)
    let minDistance = Infinity, strongField = false, maxSpeed = 0
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i]
      maxSpeed = Math.max(maxSpeed, Math.hypot(a.vx, a.vy) / KM_S)
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b = this.bodies[j], d = Math.hypot(a.x - b.x, a.y - b.y)
        minDistance = Math.min(minDistance, d)
        if ((a.kind === 'black-hole' && d < physicalRadius(a) * 100) || (b.kind === 'black-hole' && d < physicalRadius(b) * 100)) strongField = true
      }
    }
    strongField ||= maxSpeed > C / 1000 * 0.1
    return { bodies: this.bodies.map(b => ({ ...b })), time: this.time, steps: this.steps, lastStep: this.lastStep,
      events: this.events.map(e => ({ ...e })), halted: this.halted,
      diagnostics: { ...inv, energyDrift: Math.abs(inv.energy - this.baseline.energy - this.collisionEnergy) / this.energyScale,
        momentumDrift: Math.hypot(inv.px - this.baseline.px, inv.py - this.baseline.py), minDistance, maxSpeed, strongField } }
  }
}

export function centerBodies(bodies: Body[]) {
  const inv = invariants(bodies), mass = bodies.reduce((sum, b) => sum + b.mass, 0)
  return bodies.map(b => ({ ...b, x: b.x - inv.com.x, y: b.y - inv.com.y, vx: b.vx - inv.px / mass, vy: b.vy - inv.py / mass }))
}

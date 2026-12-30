import { add, emptyScene, makeBody, mul, normal, onSurface, PULLEY_RADIUS, rebuildScene, tangent } from './model.ts'
import type { Scene, Surface } from './model.ts'
export const PRESETS = [
  { id: 'rest', name: 'Equilibrio horizontal', description: 'Peso y normal en equilibrio.' },
  { id: 'force', name: 'Fuerza aplicada', description: 'Dirección, normal y aceleración.' },
  { id: 'friction', name: 'Umbral de fricción', description: 'Del reposo al deslizamiento.' },
  { id: 'incline', name: 'Plano inclinado', description: 'Ejes locales y componentes del peso.' },
  { id: 'atwood', name: 'Máquina de Atwood', description: 'Dos masas, una misma tensión.' },
  { id: 'coupled', name: 'Plano y masa colgante', description: 'Movimiento y fuerzas acoplados.' },
  { id: 'mobile', name: 'Polea móvil 2:1', description: 'Carga de 10 kg · dos tramos sostienen.' },
  { id: 'combined', name: 'Fija y móvil', description: 'Tira del extremo · relación 2:1.' },
  { id: 'tackle', name: 'Polipasto 4:1', description: 'Cuatro tramos sostienen la carga.' },
] as const
export type PresetId = typeof PRESETS[number]['id']
export function createPreset(id: PresetId): Scene {
  const scene = emptyScene()
  scene.name = PRESETS.find(p => p.id === id)!.name
  if (id === 'mobile' || id === 'combined' || id === 'tackle') {
    const load = makeBody('load', { x: id === 'tackle' ? -0.1 : 0, y: 0 }); load.mass = 10; load.name = 'Carga'
    scene.bodies = [load]
    const center = { x: 0, y: 1 }
    scene.fixtures = [
      { id: 'mobile', name: 'Polea móvil', kind: 'mobile-pulley', position: center, attachment: { bodyId: load.id, offset: { x: 0, y: 1 } } },
      { id: 'anchor', name: 'Soporte fijo', kind: 'anchor', position: { x: -0.25, y: 4 } },
      { id: 'handle', name: 'Extremo para tirar', kind: 'handle', position: { x: 0.25, y: 4 }, velocity: { x: 0, y: 0 } },
    ]
    scene.ropes = [{ id: 'rope', name: 'Cuerda ideal', ends: [{ kind: 'anchor', id: 'anchor' }, { kind: 'handle', id: 'handle' }], pulleys: [{ id: 'mobile', wrap: 1 }], length: 0 }]
    if (id === 'combined') {
      scene.fixtures.push({ id: 'fixed', name: 'Polea fija', kind: 'pulley', position: { x: 0.5, y: 4 } })
      scene.fixtures[2].position = { x: 0.75, y: 1 }
      scene.ropes[0].pulleys!.push({ id: 'fixed', wrap: -1 })
    }
    if (id === 'tackle') {
      scene.fixtures[0].attachment!.offset.x = -0.5
      scene.fixtures[1].position.x = -0.85
      scene.fixtures[2].position = { x: 1.15, y: 1 }
      scene.fixtures.push(
        { id: 'fixed1', name: 'Guía fija 1', kind: 'pulley', position: { x: -0.1, y: 4 } },
        { id: 'mobile2', name: 'Polea móvil 2', kind: 'mobile-pulley', position: { x: 0.4, y: 1 }, attachment: { bodyId: load.id, offset: { x: 0.5, y: 1 } } },
        { id: 'fixed2', name: 'Guía fija 2', kind: 'pulley', position: { x: 0.9, y: 4 } },
      )
      scene.ropes[0].pulleys!.push({ id: 'fixed1', wrap: -1 }, { id: 'mobile2', wrap: 1 }, { id: 'fixed2', wrap: -1 })
    }
  } else if (id === 'atwood') {
    scene.fixtures = [{ id: 'pulley', name: 'Polea fija', kind: 'pulley', position: { x: 0, y: 3.6 } }]
    scene.bodies = [makeBody('b1', { x: 0, y: 2.1 }), makeBody('b2', { x: 0, y: 0.6 })]
    scene.bodies[0].name = 'm₁'; scene.bodies[0].mass = 2
    scene.bodies[1].name = 'm₂'; scene.bodies[1].mass = 3
    scene.ropes = [{ id: 'rope', name: 'Cuerda ideal', ends: [{ kind: 'body', id: 'b1' }, { kind: 'body', id: 'b2' }], pulleys: [{ id: 'pulley', wrap: -1 }], length: 0 }]
    scene.bodies[0].position.x = -PULLEY_RADIUS; scene.bodies[1].position.x = PULLEY_RADIUS
    scene.bodies.forEach(b => { b.width = 0.4; b.height = 0.4 })
  } else {
    const inclined = id === 'incline' || id === 'coupled'
    const surface: Surface = { id: 'surface', name: inclined ? 'Plano inclinado' : 'Suelo horizontal', origin: { x: -3.8, y: -0.7 }, length: inclined ? 6 : 7.6, angle: inclined ? 30 : 0, muS: id === 'friction' ? 0.5 : 0, muK: id === 'friction' ? 0.3 : 0 }
    scene.surfaces = [surface]
    const b = onSurface(makeBody('b1', { x: 0, y: 0 }), surface, inclined ? 2.8 : 3.8)
    b.name = 'A'; b.mass = id === 'friction' ? 2 : id === 'incline' ? 4 : 5
    if (id === 'force' || id === 'friction') b.forces = [{ id: 'F1', label: 'F', magnitude: id === 'force' ? 15 : 5, angle: 0 }]
    scene.bodies = [b]
    if (id === 'coupled') {
      b.mass = 4
      const p = add(add(surface.origin, mul(tangent(surface), 5.8)), mul(normal(surface), b.height / 2 - PULLEY_RADIUS))
      scene.fixtures = [{ id: 'pulley', name: 'Polea fija', kind: 'pulley', position: p }]
      const hanging = makeBody('b2', { x: p.x + PULLEY_RADIUS, y: p.y - 2.4 }); hanging.name = 'B'; hanging.mass = 3
      scene.bodies.push(hanging)
      scene.ropes = [{ id: 'rope', name: 'Cuerda ideal', ends: [{ kind: 'body', id: b.id }, { kind: 'body', id: hanging.id }], pulleys: [{ id: 'pulley', wrap: -1 }], length: 0 }]
    }
  }
  return rebuildScene(scene)
}

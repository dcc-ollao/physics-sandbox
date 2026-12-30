import { BODY_COLORS, G, KM_S, centerBodies, type Body } from './gravityPhysics'

export type PresetId = 'eight' | 'triangle' | 'chaos' | 'binary' | 'mixed' | 'holes' | 'collision' | 'cluster'
export const PRESETS: { id: PresetId; name: string; description: string }[] = [
  { id: 'eight', name: 'La órbita en ocho', description: 'Tres masas iguales recorren una misma curva. Una coreografía periódica especial: cambia una masa para romper la simetría.' },
  { id: 'triangle', name: 'Triángulo de Lagrange', description: 'Tres estrellas iguales giran en un triángulo equilátero. La solución exacta es periódica, pero las perturbaciones pueden desestabilizarla.' },
  { id: 'chaos', name: 'Encuentro caótico', description: 'Un encuentro de tres estrellas con masas desiguales. Explora intercambios, órbitas temporales y posibles expulsiones.' },
  { id: 'binary', name: 'Binaria y compañera', description: 'Dos estrellas cercanas y una tercera lejana. Compara sus diferentes escalas orbitales.' },
  { id: 'mixed', name: 'Estrellas y agujero negro', description: 'Dos estrellas alrededor de un agujero negro de 8 masas solares. A gran distancia manda la masa, independientemente del tipo de objeto.' },
  { id: 'holes', name: 'Tres agujeros negros', description: 'La coreografía en ocho con tres agujeros negros. Sus horizontes son mucho menores que los símbolos de la imagen.' },
  { id: 'collision', name: 'Colisión frontal', description: 'Dos estrellas se acercan en dirección opuesta, con una tercera distante. Observa una fusión inelástica o detén el sistema en el contacto.' },
  { id: 'cluster', name: 'Más allá de tres: 8 cuerpos', description: 'Una estrella central masiva y siete compañeras interactuando. Puedes añadir, eliminar o transformar cada objeto.' },
]

export function makeBody(index: number, values: Partial<Body> = {}): Body {
  return { id: `body-${index + 1}`, name: `Cuerpo ${index + 1}`, kind: 'star', mass: 1, radius: 1,
    x: 0, y: 0, vx: 0, vy: 0, spin: 14, color: BODY_COLORS[index % BODY_COLORS.length], ...values }
}

export function createPreset(id: PresetId): Body[] {
  const v = Math.sqrt(G)
  if (id === 'eight' || id === 'holes') {
    // Chenciner–Montgomery figure-eight initial data (G=m=1), scaled to AU/day.
    return [makeBody(0, { x: -0.97000436, y: 0.24308753, vx: 0.466203685 * v, vy: 0.43236573 * v }),
      makeBody(1, { x: 0.97000436, y: -0.24308753, vx: 0.466203685 * v, vy: 0.43236573 * v }),
      makeBody(2, { vx: -0.93240737 * v, vy: -0.86473146 * v })].map(b => ({ ...b, kind: id === 'holes' ? 'black-hole' : 'star' }))
  }
  if (id === 'triangle') return Array.from({ length: 3 }, (_, i) => {
    const angle = i * Math.PI * 2 / 3, speed = Math.sqrt(G / Math.sqrt(3))
    return makeBody(i, { x: Math.cos(angle), y: Math.sin(angle), vx: -speed * Math.sin(angle), vy: speed * Math.cos(angle) })
  })
  if (id === 'collision') return centerBodies([
    makeBody(0, { x: -0.12, vx: 8 * KM_S, radius: 2 }),
    makeBody(1, { x: 0.12, vx: -8 * KM_S, radius: 2 }),
    makeBody(2, { x: 0, y: 3, mass: 0.2, vx: 2 * KM_S }),
  ])
  if (id === 'mixed') return centerBodies([
    makeBody(0, { kind: 'black-hole', mass: 8 }),
    makeBody(1, { x: 0.65, vy: Math.sqrt(G * 8 / 0.65), mass: 1 }),
    makeBody(2, { x: -1.6, vy: -Math.sqrt(G * 8 / 1.6), mass: 0.7 }),
  ])
  if (id === 'binary') return centerBodies([
    makeBody(0, { x: -0.2, vy: -Math.sqrt(G / 0.8) }),
    makeBody(1, { x: 0.2, vy: Math.sqrt(G / 0.8) }),
    makeBody(2, { x: 2.8, mass: 0.4, vy: Math.sqrt(G * 2 / 2.8) }),
  ])
  if (id === 'cluster') return centerBodies([makeBody(0, { mass: 12, radius: 3 }), ...Array.from({ length: 7 }, (_, i) => {
    const angle = i * 2.39996, r = 0.6 + i * 0.27, speed = Math.sqrt(G * 12 / r)
    return makeBody(i + 1, { x: r * Math.cos(angle), y: r * Math.sin(angle), vx: -speed * Math.sin(angle), vy: speed * Math.cos(angle), mass: 0.1 + i * 0.06 })
  })])
  return centerBodies([
    makeBody(0, { x: -1, y: 0.15, mass: 1.3, vx: 8 * KM_S, vy: 10 * KM_S }),
    makeBody(1, { x: 0.8, y: 0.2, mass: 0.8, vx: -12 * KM_S, vy: -6 * KM_S }),
    makeBody(2, { x: 0.1, y: -0.8, mass: 1.1, vx: 2 * KM_S, vy: 8 * KM_S }),
  ])
}

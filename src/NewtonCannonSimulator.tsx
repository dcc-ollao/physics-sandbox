import { useMemo, useState } from 'react'
import './NewtonCannonSimulator.css'

const EARTH_RADIUS = 6_371_000
const EARTH_MU = 3.986004418e14
const SVG_CENTER = { x: 220, y: 190 }
const EARTH_SVG_RADIUS = 72
const MAX_TRAJECTORY_RADIUS = 150

type Outcome = 'impacto' | 'orbita' | 'escape'

type Simulation = {
  altitude: number
  radius: number
  speed: number
  orbitalSpeed: number
  escapeSpeed: number
  specificEnergy: number
  eccentricity: number
  periapsis: number
  outcome: Outcome
  outcomeLabel: string
  explanation: string
  trajectory: string
  impactPoint: { x: number; y: number } | null
}

function formatNumber(value: number, digits = 2) {
  return new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

function getOutcome(specificEnergy: number, periapsis: number): Outcome {
  if (periapsis <= EARTH_RADIUS * 1.0005) return 'impacto'
  if (specificEnergy >= 0) return 'escape'
  return 'orbita'
}

function makeTrajectory(speedMps: number, radius: number, outcome: Outcome, eccentricity: number) {
  const scale = EARTH_SVG_RADIUS / EARTH_RADIUS
  const points: Array<{ x: number; y: number }> = []
  const p = (radius * speedMps) ** 2 / EARTH_MU
  const isBelowCircular = speedMps ** 2 < EARTH_MU / radius
  const maxSamples = outcome === 'orbita' ? 180 : 150
  const angleLimit = outcome === 'orbita'
    ? Math.PI * 2
    : outcome === 'escape'
      ? Math.min(Math.acos(-1 / Math.max(eccentricity, 1.00001)) - 0.025, Math.PI * 0.92)
      : Math.PI * 0.98

  if (speedMps < 0.05) {
    const startY = SVG_CENTER.y - radius * scale
    return {
      path: `M ${SVG_CENTER.x.toFixed(1)} ${startY.toFixed(1)} L ${SVG_CENTER.x.toFixed(1)} ${(SVG_CENTER.y - EARTH_SVG_RADIUS).toFixed(1)}`,
      impactPoint: { x: SVG_CENTER.x, y: SVG_CENTER.y - EARTH_SVG_RADIUS },
    }
  }

  for (let index = 0; index <= maxSamples; index += 1) {
    const theta = angleLimit * index / maxSamples
    const denominator = isBelowCircular ? 1 - eccentricity * Math.cos(theta) : 1 + eccentricity * Math.cos(theta)
    if (denominator <= 0) continue
    const orbitalRadius = p / denominator
    const rawVisualRadius = orbitalRadius * scale
    // Near escape, the mathematical apogee can be many Earth radii away.
    // Keep the launch point exact and compress only the distant part so the
    // complete path remains visible in the fixed diagram viewport.
    const visualRadius = rawVisualRadius <= MAX_TRAJECTORY_RADIUS
      ? rawVisualRadius
      : Math.min(MAX_TRAJECTORY_RADIUS + 20, MAX_TRAJECTORY_RADIUS + Math.sqrt(rawVisualRadius - MAX_TRAJECTORY_RADIUS) * 1.5)
    if (!Number.isFinite(visualRadius)) continue

    if (outcome === 'impacto' && orbitalRadius <= EARTH_RADIUS) {
      const impactRadius = EARTH_SVG_RADIUS
      points.push({
        x: SVG_CENTER.x + impactRadius * Math.sin(theta),
        y: SVG_CENTER.y - impactRadius * Math.cos(theta),
      })
      break
    }

    points.push({
      x: SVG_CENTER.x + visualRadius * Math.sin(theta),
      y: SVG_CENTER.y - visualRadius * Math.cos(theta),
    })

    if (outcome === 'escape' && visualRadius >= MAX_TRAJECTORY_RADIUS) break
  }

  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  return {
    path,
    impactPoint: outcome === 'impacto' && points.length > 0 ? points[points.length - 1] : null,
  }
}

function calculateSimulation(altitude: number, speed: number): Simulation {
  const radius = EARTH_RADIUS + altitude * 1000
  const orbitalSpeed = Math.sqrt(EARTH_MU / radius) / 1000
  const escapeSpeed = Math.sqrt(2 * EARTH_MU / radius) / 1000
  const speedMps = speed * 1000
  const specificEnergy = speedMps ** 2 / 2 - EARTH_MU / radius
  const angularMomentum = radius * speedMps
  const eccentricity = speedMps < 0.05
    ? 1
    : Math.sqrt(Math.max(0, 1 + (2 * specificEnergy * angularMomentum ** 2) / EARTH_MU ** 2))
  // p / (1 + e) is the periapsis radius for elliptic, parabolic and
  // hyperbolic conics alike. It is zero for a radial launch (h = 0).
  const periapsis = (angularMomentum ** 2 / EARTH_MU) / (1 + eccentricity)
  const outcome = getOutcome(specificEnergy, periapsis)
  const trajectory = makeTrajectory(speedMps, radius, outcome, eccentricity)
  const outcomeLabel = outcome === 'impacto'
    ? 'Impacto en la Tierra'
    : outcome === 'orbita'
      ? (Math.abs(speed - orbitalSpeed) < 0.025 ? 'Órbita circular' : 'Órbita elíptica')
      : 'Escape gravitacional'
  const explanation = outcome === 'impacto'
    ? 'La trayectoria vuelve a cruzar la superficie terrestre antes de completar una vuelta.'
    : outcome === 'orbita'
      ? 'La gravedad curva el movimiento y la nave queda ligada a la Tierra en una trayectoria cerrada.'
      : 'La energía cinética supera la unión gravitatoria: la nave se aleja sin regresar.'

  return {
    altitude,
    radius,
    speed,
    orbitalSpeed,
    escapeSpeed,
    specificEnergy,
    eccentricity,
    periapsis,
    outcome,
    outcomeLabel,
    explanation,
    trajectory: trajectory.path,
    impactPoint: trajectory.impactPoint,
  }
}

function EarthDiagram({ simulation }: { simulation: Simulation }) {
  const launchRadius = simulation.radius * EARTH_SVG_RADIUS / EARTH_RADIUS
  const launchX = SVG_CENTER.x
  const launchY = SVG_CENTER.y - launchRadius
  const cannonLength = 36
  const resultText = simulation.outcome === 'impacto'
    ? 'La trayectoria termina en la superficie terrestre.'
    : simulation.outcome === 'orbita'
      ? 'La trayectoria permanece alrededor de la Tierra.'
      : 'La trayectoria sale del campo gravitatorio.'

  return (
    <svg
      className="newton-diagram"
      viewBox="0 0 520 390"
      role="img"
      aria-label={`Diagrama del cañón de Newton. Velocidad inicial ${formatNumber(simulation.speed)} kilómetros por segundo. ${resultText}`}
    >
      <defs>
        <radialGradient id="newton-earth" cx="34%" cy="27%">
          <stop offset="0%" stopColor="#7ca5ad" />
          <stop offset="62%" stopColor="#38616d" />
          <stop offset="100%" stopColor="#1d3545" />
        </radialGradient>
        <linearGradient id="newton-atmosphere" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#b5e9e0" stopOpacity=".8" />
          <stop offset="100%" stopColor="#6ba8ca" stopOpacity=".08" />
        </linearGradient>
        <filter id="newton-glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <rect x="10" y="10" width="500" height="370" rx="16" className="newton-space" />
      <g className="newton-stars" aria-hidden="true">
        <circle cx="50" cy="50" r="1.2" /><circle cx="452" cy="55" r="1" /><circle cx="480" cy="285" r="1.4" />
        <circle cx="78" cy="325" r=".9" /><circle cx="365" cy="44" r=".8" /><circle cx="410" cy="342" r="1" />
        <circle cx="285" cy="70" r=".7" /><circle cx="130" cy="95" r=".8" />
      </g>
      <circle cx={SVG_CENTER.x} cy={SVG_CENTER.y} r={EARTH_SVG_RADIUS + 7} fill="none" stroke="url(#newton-atmosphere)" strokeWidth="2" opacity=".72" />
      <circle cx={SVG_CENTER.x} cy={SVG_CENTER.y} r={EARTH_SVG_RADIUS} fill="url(#newton-earth)" stroke="#91d1c3" strokeWidth="1.2" />
      <path d="M 176 157 C 184 143, 200 145, 207 151 C 205 161, 194 165, 187 172 C 180 174, 174 168, 176 157 Z M 219 129 C 231 119, 245 124, 252 135 C 248 145, 236 148, 229 144 C 224 139, 220 136, 219 129 Z M 250 183 C 262 174, 281 179, 286 191 C 278 198, 265 204, 255 200 C 251 194, 248 189, 250 183 Z M 180 211 C 193 201, 208 204, 211 214 C 203 224, 189 228, 180 220 Z" fill="#79a58f" opacity=".75" aria-hidden="true" />
      <text x={SVG_CENTER.x} y={SVG_CENTER.y + 5} className="newton-earth-label" textAnchor="middle">TIERRA</text>

      <line x1={SVG_CENTER.x} y1={SVG_CENTER.y - EARTH_SVG_RADIUS} x2={launchX} y2={launchY} className="newton-launch-guide" aria-hidden="true" />
      <path d={simulation.trajectory} className={`newton-trajectory newton-trajectory-${simulation.outcome}`} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {simulation.impactPoint && (
        <g className="newton-impact" aria-label="Punto de impacto">
          <circle cx={simulation.impactPoint.x} cy={simulation.impactPoint.y} r="7" />
          <path d={`M ${simulation.impactPoint.x - 5} ${simulation.impactPoint.y - 5} L ${simulation.impactPoint.x + 5} ${simulation.impactPoint.y + 5} M ${simulation.impactPoint.x + 5} ${simulation.impactPoint.y - 5} L ${simulation.impactPoint.x - 5} ${simulation.impactPoint.y + 5}`} />
        </g>
      )}

      <g className="newton-cannon" aria-label={`Cañón a ${formatNumber(simulation.altitude, 0)} kilómetros de altura`}>
        <path d={`M ${launchX - cannonLength} ${launchY} L ${launchX} ${launchY}`} />
        <rect x={launchX - cannonLength} y={launchY - 6} width={cannonLength} height="12" rx="5" />
        <circle cx={launchX} cy={launchY} r="4" />
      </g>
      <circle cx={launchX} cy={launchY} r="4.5" className="newton-projectile" filter="url(#newton-glow)" aria-hidden="true" />
      <g className="newton-labels" aria-hidden="true">
        <text x="42" y="351">modelo de gravedad central</text>
        <text x="438" y="351" textAnchor="end">sin atmósfera</text>
      </g>
    </svg>
  )
}

export default function NewtonCannonSimulator() {
  const [altitude, setAltitude] = useState(300)
  const [speed, setSpeed] = useState(7.73)
  const simulation = useMemo(() => calculateSimulation(altitude, speed), [altitude, speed])

  const setReferenceSpeed = (kind: 'orbital' | 'escape') => {
    const reference = kind === 'orbital' ? simulation.orbitalSpeed : simulation.escapeSpeed
    // The escape reference must round upward to the slider's 0.001 km/s
    // step, otherwise a displayed two-decimal value can remain bound.
    const value = kind === 'escape'
      ? Math.ceil(reference * 1000) / 1000
      : Math.round(reference * 1000) / 1000
    setSpeed(value)
  }

  return (
    <main className="newton-page">
      <div className="newton-shell">
        <header className="newton-header">
          <div>
            <p className="newton-eyebrow">PHYSICS LAB / MECÁNICA ORBITAL</p>
            <h1>El cañón de Newton</h1>
            <p className="newton-intro">Aumenta la velocidad tangencial y descubre cuándo una piedra cae, entra en órbita o escapa de la Tierra.</p>
          </div>
          <div className="newton-badge" aria-label="Simulación en tiempo real">SIMULACIÓN<br /><strong>ACTIVA</strong></div>
        </header>

        <section className="newton-layout" aria-label="Simulador del cañón de Newton">
          <div className="newton-panel newton-visual-panel">
            <div className="newton-panel-heading">
              <div><p className="newton-section-kicker">01 / TRAYECTORIA</p><h2>Una misma gravedad, tres destinos</h2></div>
              <span className={`newton-status-dot newton-status-${simulation.outcome}`} aria-label={simulation.outcomeLabel} />
            </div>
            <EarthDiagram simulation={simulation} />
            <p className="newton-caption">El cañón lanza horizontalmente desde {formatNumber(simulation.altitude, 0)} km de altura. La escala de la trayectoria está comprimida para que puedas verla completa.</p>
          </div>

          <div className="newton-panel newton-controls-panel">
            <p className="newton-section-kicker">02 / PARÁMETROS</p>
            <h2>Configura el lanzamiento</h2>
            <div className="newton-control-block">
              <div className="newton-control-label"><label htmlFor="newton-speed">Velocidad inicial</label><output htmlFor="newton-speed">{formatNumber(speed, 3)} km/s</output></div>
              <input id="newton-speed" className="newton-range" type="range" min="0" max="14" step="0.001" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} aria-describedby="newton-speed-help" />
              <div className="newton-range-scale" aria-hidden="true"><span>0 km/s</span><span>orbital {formatNumber(simulation.orbitalSpeed, 3)} km/s</span><span>escape {formatNumber(simulation.escapeSpeed, 3)} km/s</span><span>14 km/s</span></div>
              <p id="newton-speed-help" className="newton-help">Velocidad tangencial al salir del cañón. La dirección se mantiene horizontal.</p>
            </div>
            <div className="newton-control-block">
              <div className="newton-control-label"><label htmlFor="newton-altitude">Altura del cañón</label><output htmlFor="newton-altitude">{formatNumber(altitude, 0)} km</output></div>
              <input id="newton-altitude" className="newton-range" type="range" min="100" max="2000" step="50" value={altitude} onChange={(event) => setAltitude(Number(event.target.value))} aria-describedby="newton-altitude-help" />
              <div className="newton-range-scale" aria-hidden="true"><span>100 km</span><span>2000 km</span></div>
              <p id="newton-altitude-help" className="newton-help">La altura cambia las velocidades de referencia, porque la gravedad disminuye al alejarse del centro.</p>
            </div>
            <div className="newton-reference-actions" aria-label="Velocidades de referencia">
              <button type="button" onClick={() => setReferenceSpeed('orbital')}>Velocidad orbital · {formatNumber(simulation.orbitalSpeed, 3)} km/s</button>
              <button type="button" onClick={() => setReferenceSpeed('escape')}>Velocidad de escape · {formatNumber(simulation.escapeSpeed, 3)} km/s</button>
            </div>
          </div>
        </section>

        <section className={`newton-result newton-result-${simulation.outcome}`} aria-live="polite" aria-atomic="true">
          <div className="newton-result-icon" aria-hidden="true">{simulation.outcome === 'impacto' ? '↓' : simulation.outcome === 'orbita' ? '↻' : '↗'}</div>
          <div className="newton-result-copy"><p className="newton-section-kicker">03 / RESULTADO</p><h2>{simulation.outcomeLabel}</h2><p>{simulation.explanation}</p></div>
          <dl className="newton-metrics">
            <div><dt>Velocidad inicial</dt><dd>{formatNumber(simulation.speed)} <small>km/s</small></dd></div>
            <div><dt>Órbita circular</dt><dd>{formatNumber(simulation.orbitalSpeed)} <small>km/s</small></dd></div>
            <div><dt>Escape terrestre</dt><dd>{formatNumber(simulation.escapeSpeed)} <small>km/s</small></dd></div>
          </dl>
        </section>

        <footer className="newton-footer"><span>ENERGÍA ESPECÍFICA: {formatNumber(simulation.specificEnergy / 1e6, 2)} MJ/kg</span><span>MODELO: μ = GM · TIERRA IDEALIZADA</span></footer>
      </div>
    </main>
  )
}

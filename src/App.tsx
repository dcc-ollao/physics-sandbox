import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import NewtonCannonSimulator from './NewtonCannonSimulator'
import SandpileSimulator from './SandpileSimulator'
import GravitySimulator from './GravitySimulator'
import FreeBodySimulator from './FreeBodySimulator'
import './App.css'

const ROW_OPTIONS = [8, 10, 12, 14, 16] as const
const RISK_OPTIONS = [
  { id: 'bajo', label: 'Bajo', floor: 0.72, edge: 1.8 },
  { id: 'medio', label: 'Medio', floor: 0.42, edge: 5 },
  { id: 'alto', label: 'Alto', floor: 0.18, edge: 18 },
] as const
const BOARD_WIDTH = 640
const BOARD_CENTER = BOARD_WIDTH / 2
const TOP_Y = 70
const MAX_ANIMATED_BALLS = 24

type Risk = (typeof RISK_OPTIONS)[number]['id']
type BallTrail = { id: number; path: string; bin: number; delay: number; duration: number }

function formatNumber(value: number) {
  return new Intl.NumberFormat('es-CL').format(value)
}

function formatMultiplier(value: number) {
  return `×${value.toFixed(1)}`
}

function getMultipliers(rows: number, risk: Risk) {
  const option = RISK_OPTIONS.find((item) => item.id === risk) ?? RISK_OPTIONS[1]
  return Array.from({ length: rows + 1 }, (_, bin) => {
    const distance = Math.abs(bin - rows / 2) / (rows / 2)
    return option.floor + (option.edge - option.floor) * distance ** 2.35
  })
}

function createDrop(rows: number, spacing: number, gap: number, id: number, delay: number, duration: number): BallTrail {
  let rights = 0
  let x = BOARD_CENTER
  let y = 28
  let path = `M ${x} ${y}`

  for (let step = 0; step < rows; step += 1) {
    const goesRight = Math.random() < 0.5
    const direction = goesRight ? 1 : -1
    if (goesRight) rights += 1

    const nextX = BOARD_CENTER + (2 * rights - (step + 1)) * spacing / 2
    const nextY = TOP_Y + (step + 1) * gap
    const middleY = (y + nextY) / 2
    path += ` C ${x + direction * spacing * 0.34} ${middleY - gap * 0.12}, ${nextX - direction * spacing * 0.34} ${middleY + gap * 0.12}, ${nextX} ${nextY}`
    x = nextX
    y = nextY
  }

  path += ` L ${x} ${TOP_Y + rows * gap + 36}`
  return { id, path, bin: rights, delay, duration }
}

function PlinkoBoard({
  rows,
  counts,
  multipliers,
  trails,
}: {
  rows: number
  counts: number[]
  multipliers: number[]
  trails: BallTrail[]
}) {
  const boardRef = useRef<SVGSVGElement>(null)
  const gap = 36 - rows * 0.65
  const spacing = 548 / (rows + 1)
  const pocketTop = TOP_Y + rows * gap + 11
  const boardHeight = pocketTop + 64
  const binWidth = spacing
  const fontSize = rows > 14 ? 8 : rows > 10 ? 9 : 10
  const resultsDescription = counts
    .map((count, bin) => `salida ${bin + 1}, ${formatMultiplier(multipliers[bin] ?? 0)}, ${formatNumber(count)} bolas`)
    .join('; ')

  useEffect(() => {
    const board = boardRef.current
    if (!board || trails.length === 0) return

    const movingBalls = trails.flatMap((trail) => {
      const group = board.querySelector<SVGGElement>(`[data-trail-id="${trail.id}"]`)
      const path = group?.querySelector<SVGPathElement>('.ball-trail')
      const ball = group?.querySelector<SVGCircleElement>('.plinko-ball')
      if (!path || !ball) return []
      return [{ trail, path, ball, length: path.getTotalLength() }]
    })
    const startedAt = performance.now()
    let frame = 0

    const animate = (time: number) => {
      const elapsed = (time - startedAt) / 1000
      let hasUnfinishedBalls = false

      for (const { trail, path, ball, length } of movingBalls) {
        const localElapsed = elapsed - trail.delay
        if (localElapsed < 0) {
          ball.setAttribute('opacity', '0')
          hasUnfinishedBalls = true
          continue
        }

        const progress = Math.min(localElapsed / trail.duration, 1)
        const point = path.getPointAtLength(length * progress)
        const opacity = progress < 0.06
          ? progress / 0.06
          : progress > 0.82
            ? (1 - progress) / 0.18
            : 1

        ball.setAttribute('cx', point.x.toFixed(2))
        ball.setAttribute('cy', point.y.toFixed(2))
        ball.setAttribute('opacity', Math.max(0, opacity).toFixed(2))
        if (progress < 1) hasUnfinishedBalls = true
      }

      if (hasUnfinishedBalls) frame = window.requestAnimationFrame(animate)
    }

    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [trails])

  return (
    <svg
      ref={boardRef}
      className="plinko-board"
      viewBox={`0 0 ${BOARD_WIDTH} ${boardHeight}`}
      role="img"
      aria-label={`Tablero de Plinko con ${rows} filas y ${rows + 1} casilleros de resultado. ${resultsDescription}.`}
    >
      <defs>
        <linearGradient id="board-surface" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1a2927" />
          <stop offset="100%" stopColor="#101a1a" />
        </linearGradient>
        <radialGradient id="peg-surface" cx="32%" cy="25%">
          <stop offset="0%" stopColor="#f0f8ca" />
          <stop offset="45%" stopColor="#bbd17d" />
          <stop offset="100%" stopColor="#79965a" />
        </radialGradient>
        <radialGradient id="ball-surface" cx="32%" cy="26%">
          <stop offset="0%" stopColor="#fff8d5" />
          <stop offset="45%" stopColor="#ffc95f" />
          <stop offset="100%" stopColor="#f28c38" />
        </radialGradient>
        <filter id="ball-glow" x="-150%" y="-150%" width="400%" height="400%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <rect x="18" y="13" width="604" height={boardHeight - 25} rx="18" fill="url(#board-surface)" stroke="#34413c" />
      <path d={`M ${BOARD_CENTER - 15} 32 L ${BOARD_CENTER} 48 L ${BOARD_CENTER + 15} 32`} fill="none" stroke="#f4b74d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".72" />
      <circle cx={BOARD_CENTER} cy="26" r="3" fill="#f4b74d" />

      {Array.from({ length: rows }, (_, row) =>
        Array.from({ length: row + 1 }, (_, peg) => {
          const pegX = BOARD_CENTER + (2 * peg - row) * spacing / 2
          const pegY = TOP_Y + row * gap
          return (
            <g key={`${row}-${peg}`}>
              <circle cx={pegX} cy={pegY + 1} r="6.4" fill="#080f0e" opacity=".55" />
              <circle cx={pegX} cy={pegY} r="4.5" fill="url(#peg-surface)" stroke="#e1efae" strokeWidth=".55" />
            </g>
          )
        }),
      )}

      <g className="pockets">
        {Array.from({ length: rows + 1 }, (_, bin) => {
          const binX = BOARD_CENTER + (2 * bin - rows) * spacing / 2
          const leftEdge = binX - binWidth / 2
          const distance = Math.abs(bin - rows / 2) / (rows / 2)
          const tone = distance > 0.78 ? 'edge' : distance > 0.42 ? 'middle' : 'center'
          return (
            <g key={bin}>
              <rect x={leftEdge + 1} y={pocketTop + 1} width={binWidth - 2} height={boardHeight - pocketTop - 22} fill={tone === 'edge' ? '#4a3024' : tone === 'middle' ? '#34351f' : '#26372d'} opacity=".75" />
              <line x1={binX - binWidth / 2} y1={pocketTop - 3} x2={binX - binWidth / 2} y2={boardHeight - 21} stroke="#647167" strokeWidth="1" opacity=".7" />
              <text x={binX} y={pocketTop + 17} textAnchor="middle" className={`pocket-multiplier ${tone}`} fontSize={fontSize}>
                {formatMultiplier(multipliers[bin] ?? 0)}
              </text>
              <text x={binX} y={boardHeight - 7} textAnchor="middle" className="pocket-count" fontSize={rows > 12 ? 7 : 8}>
                {counts[bin] ? formatNumber(counts[bin]) : '·'}
              </text>
            </g>
          )
        })}
        <line x1={BOARD_CENTER + (rows + 1) * spacing / 2} y1={pocketTop - 3} x2={BOARD_CENTER + (rows + 1) * spacing / 2} y2={boardHeight - 21} stroke="#647167" strokeWidth="1" opacity=".7" />
        <line x1="52" y1={pocketTop - 3} x2="588" y2={pocketTop - 3} stroke="#758179" strokeWidth="1.2" opacity=".8" />
      </g>

      <g className="ball-trails" aria-hidden="true">
        {trails.map((trail) => (
          <g key={trail.id} data-trail-id={trail.id}>
            <path d={trail.path} className="ball-trail" />
            <circle className="plinko-ball" cx={BOARD_CENTER} cy="28" r="6.2" opacity="0" fill="url(#ball-surface)" stroke="#fff3c4" strokeWidth=".8" filter="url(#ball-glow)" />
          </g>
        ))}
      </g>
    </svg>
  )
}

function PlinkoScreen() {
  const [rows, setRows] = useState(12)
  const [risk, setRisk] = useState<Risk>('medio')
  const [speed, setSpeed] = useState(1)
  const [counts, setCounts] = useState<number[]>(() => Array(13).fill(0))
  const [total, setTotal] = useState(0)
  const [lastBin, setLastBin] = useState<number | null>(null)
  const [trails, setTrails] = useState<BallTrail[]>([])
  const [dropping, setDropping] = useState(false)
  const [notice, setNotice] = useState('Tablero listo para jugar')
  const nextBallId = useRef(0)
  const finishTimer = useRef<number | null>(null)

  const multipliers = useMemo(() => getMultipliers(rows, risk), [rows, risk])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const applyPreference = ({ matches }: MediaQueryListEvent) => {
      if (!matches) return
      setTrails([])
      if (finishTimer.current === null) return
      window.clearTimeout(finishTimer.current)
      finishTimer.current = null
      setDropping(false)
      setNotice('Caída registrada')
    }
    preference.addEventListener('change', applyPreference)
    return () => {
      preference.removeEventListener('change', applyPreference)
      if (finishTimer.current !== null) window.clearTimeout(finishTimer.current)
    }
  }, [])

  const reset = () => {
    if (finishTimer.current !== null) window.clearTimeout(finishTimer.current)
    finishTimer.current = null
    setCounts(Array(rows + 1).fill(0))
    setTotal(0)
    setLastBin(null)
    setTrails([])
    setDropping(false)
    setNotice('Historial reiniciado')
  }

  const changeRows = (value: string) => {
    const nextRows = Number(value)
    if (!ROW_OPTIONS.includes(nextRows as (typeof ROW_OPTIONS)[number])) return
    if (finishTimer.current !== null) window.clearTimeout(finishTimer.current)
    finishTimer.current = null
    setRows(nextRows)
    setCounts(Array(nextRows + 1).fill(0))
    setTotal(0)
    setLastBin(null)
    setTrails([])
    setDropping(false)
    setNotice(`Tablero de ${nextRows} filas listo`)
  }

  const dropBalls = (amount: number) => {
    if (dropping) return
    const gap = 36 - rows * 0.65
    const spacing = 548 / (rows + 1)
    const incoming = Array.from({ length: amount }, (_, index) =>
      createDrop(rows, spacing, gap, nextBallId.current++, index * 0.055 / speed, 1.65 / speed),
    )
    const updated = [...counts]
    for (const trail of incoming) updated[trail.bin] = (updated[trail.bin] ?? 0) + 1

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setCounts(updated)
    setTotal((current) => current + amount)
    setLastBin(incoming[incoming.length - 1]?.bin ?? null)
    const visibleTrails = incoming.slice(-MAX_ANIMATED_BALLS).map((trail, index) => ({
      ...trail,
      delay: index * 0.055 / speed,
    }))
    setTrails(reduceMotion ? [] : visibleTrails)

    if (reduceMotion) {
      setNotice(`${formatNumber(amount)} ${amount === 1 ? 'bola registrada' : 'bolas registradas'}`)
      return
    }

    const visibleCount = Math.min(amount, MAX_ANIMATED_BALLS)
    const finalDelay = (visibleCount - 1) * 0.055 / speed
    const duration = 1.65 / speed
    setDropping(true)
    setNotice(`${amount === 1 ? 'Bola en caída' : `${formatNumber(amount)} bolas en caída`}`)
    finishTimer.current = window.setTimeout(() => {
      setDropping(false)
      setNotice(`${formatNumber(amount)} ${amount === 1 ? 'caída completada' : 'caídas completadas'}`)
      finishTimer.current = null
    }, (duration + finalDelay) * 1000)
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="Plinko Lab, inicio">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span><strong>PLINKO</strong><small>PHYSICS LAB</small></span>
        </a>
        <div className="topbar-meta"><span className="live-indicator" /><span>SIMULACIÓN LOCAL</span><span className="topbar-divider">/</span><span className="meta-detail">PROBABILIDAD Y MOVIMIENTO</span></div>
      </header>

      <section className="intro" id="inicio">
        <div className="intro-copy">
          <p className="eyebrow"><span>SIMULADOR INTERACTIVO</span><i /> CAÍDA LIBRE Y AZAR
          </p>
          <h1>Una bola.<br /><em>Mil caminos.</em></h1>
          <p className="lede">Suelta bolas, observa sus rebotes y descubre cómo el azar dibuja una distribución en el tablero.</p>
        </div>
        <div className="intro-note"><span className="note-number">01</span><p>Cada rebote elige izquierda o derecha con la misma probabilidad.</p></div>
      </section>

      <section className="simulator" aria-label="Simulador de Plinko">
        <div className="simulator-heading">
          <div><span className="section-index">CAMPO DE SIMULACIÓN</span><h2>Tablero de Plinko</h2></div>
          <div className={`status-chip ${dropping ? 'is-running' : ''}`} aria-live="polite"><span />{notice}</div>
        </div>

        <div className="simulator-grid">
          <div className="board-column">
            <div className="board-toolbar"><span><i className="tiny-grid" />{rows} FILAS <b>·</b> {rows + 1} SALIDAS</span><span className="board-key"><i /> TRAYECTORIA DE LA BOLA</span></div>
            <div className="board-wrap">
              <PlinkoBoard rows={rows} counts={counts} multipliers={multipliers} trails={trails} />
            </div>
            <div className="board-legend"><span><i className="legend-peg" />PINES DE REBOTE</span><span><i className="legend-bin" />CASILLEROS DE SALIDA</span></div>
          </div>

          <aside className="control-panel" aria-label="Controles y resultados">
            <div className="panel-title"><span className="section-index">CONFIGURACIÓN</span><span className="panel-symbol" aria-hidden="true">⌘</span></div>
            <label className="field-label" htmlFor="row-count">Filas del tablero</label>
            <div className="select-field">
              <div className="select-wrap">
                <select id="row-count" aria-describedby="row-help" value={rows} onChange={(event) => changeRows(event.currentTarget.value)} disabled={dropping}>
                  {ROW_OPTIONS.map((count) => <option key={count} value={count}>{count} filas · {count + 1} salidas</option>)}
                </select>
                <span aria-hidden="true">⌄</span>
              </div>
              <p className="field-help" id="row-help">Cambiar filas reinicia el historial.</p>
            </div>

            <fieldset className="risk-fieldset">
              <legend className="field-label">Perfil de multiplicadores</legend>
              <div className="risk-options" role="group" aria-label="Perfil de multiplicadores">
                {RISK_OPTIONS.map((option) => (
                  <button key={option.id} type="button" className={risk === option.id ? 'selected' : ''} aria-pressed={risk === option.id} onClick={() => setRisk(option.id)}>
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="risk-help">Los multiplicadores son referenciales y sirven para comparar casilleros.</p>

            <div className="speed-control">
              <label htmlFor="drop-speed">Velocidad de caída</label><output htmlFor="drop-speed">×{speed.toFixed(1)}</output>
              <input id="drop-speed" type="range" min="0.6" max="1.8" step="0.1" value={speed} onChange={(event) => setSpeed(Number(event.currentTarget.value))} style={{ '--range-progress': `${((speed - 0.6) / 1.2) * 100}%` } as CSSProperties} />
              <div className="range-scale"><span>LENTA</span><span>RÁPIDA</span></div>
            </div>

            <div className="drop-actions">
              <button className="drop-primary" type="button" onClick={() => dropBalls(1)} disabled={dropping}><span className="drop-icon">↓</span>Soltar una bola</button>
              <div className="drop-secondary">
                <button type="button" onClick={() => dropBalls(10)} disabled={dropping}>Soltar 10</button>
                <button type="button" onClick={() => dropBalls(100)} disabled={dropping}>Soltar 100</button>
              </div>
            </div>

            <div className="stats-grid">
              <div className="stat"><span>BOLAS LANZADAS</span><strong>{formatNumber(total)}</strong></div>
              <div className="stat"><span>ÚLTIMO CASILLERO</span><strong>{lastBin === null ? '—' : `#${lastBin + 1}`}<small>{lastBin === null ? '' : ` ${formatMultiplier(multipliers[lastBin] ?? 0)}`}</small></strong></div>
            </div>
            <button className="reset-button" type="button" onClick={reset} disabled={total === 0 && !dropping}>Reiniciar historial <span aria-hidden="true">↺</span></button>
          </aside>
        </div>

        <div className="simulator-footer">
          <div className="footer-stat"><span className="footer-mark">↗</span><p>Con más filas, aumenta el número de rutas posibles.</p></div>
          <div className="footer-formula"><span>PROBABILIDAD DE LLEGAR AL CASILLERO <i>k</i></span><strong>P(k) = C(n, k) / 2<sup>n</sup></strong></div>
          <div className="footer-disclaimer">Cada lanzamiento es independiente.<br />No se usan apuestas ni saldo.</div>
        </div>
      </section>
      <footer className="page-footer"><span>PLINKO PHYSICS LAB</span><span>UN EXPERIMENTO DE AZAR Y GRAVEDAD</span></footer>
    </main>
  )
}

function App() {
  const [activeSimulator, setActiveSimulator] = useState<'plinko' | 'sandpile' | 'newton' | 'gravity' | 'dcl'>('plinko')

  return (
    <div className={`app-frame ${activeSimulator === 'sandpile' ? 'is-sandpile' : activeSimulator === 'dcl' ? 'is-dcl' : ''}`}>
      <div className="simulation-switcher" role="group" aria-label="Elegir simulador">
        <button type="button" aria-pressed={activeSimulator === 'plinko'} onClick={() => setActiveSimulator('plinko')}>Plinko</button>
        <button type="button" aria-pressed={activeSimulator === 'sandpile'} onClick={() => setActiveSimulator('sandpile')}>Pila de arena (ASM)</button>
        <button type="button" aria-pressed={activeSimulator === 'newton'} onClick={() => setActiveSimulator('newton')}>Cañón de Newton</button>
        <button type="button" aria-pressed={activeSimulator === 'gravity'} onClick={() => setActiveSimulator('gravity')}>Tres cuerpos</button>
        <button type="button" aria-pressed={activeSimulator === 'dcl'} onClick={() => setActiveSimulator('dcl')}>Cuerpos libres</button>
      </div>
      <div hidden={activeSimulator !== 'plinko'}><PlinkoScreen /></div>
      <div hidden={activeSimulator !== 'sandpile'}><SandpileSimulator /></div>
      <div hidden={activeSimulator !== 'newton'}><NewtonCannonSimulator /></div>
      <div hidden={activeSimulator !== 'gravity'}><GravitySimulator active={activeSimulator === 'gravity'} /></div>
      <div hidden={activeSimulator !== 'dcl'}><FreeBodySimulator active={activeSimulator === 'dcl'} /></div>
    </div>
  )
}

export default App

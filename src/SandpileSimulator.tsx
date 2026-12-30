import { memo, useEffect, useRef, useState } from 'react'
import type { SimulationRequest, SimulationResponse } from './sandpileProtocol'
import './SandpileSimulator.css'

const BOARD_SIZES = [31, 61, 91, 121, 151, 181, 211] as const
const INITIAL_SIDE = 61
const EMPTY_PILE = (side: number) => new Uint32Array(side * side)

type RunState = 'quiet' | 'running' | 'settled'

type SandGridProps = {
  side: number
  pile: Uint32Array
  added: number
}

const SandGrid = memo(function SandGrid({ side, pile, added }: SandGridProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const grainsOnBoard = pile.reduce((sum, height) => sum + height, 0)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const draw = () => {
      const pixelRatio = window.devicePixelRatio || 1
      const size = Math.max(1, Math.round(canvas.getBoundingClientRect().width * pixelRatio))
      canvas.width = size
      canvas.height = size
      context.clearRect(0, 0, size, size)

      const colors = ['#f2f1ed', '#b8c7bd', '#71877a', '#35483d']
      const cellSize = size / side
      for (let index = 0; index < pile.length; index += 1) {
        const row = Math.floor(index / side)
        const column = index % side
        const left = Math.floor(column * size / side)
        const top = Math.floor(row * size / side)
        const right = Math.ceil((column + 1) * size / side)
        const bottom = Math.ceil((row + 1) * size / side)
        const height = Math.min(pile[index] ?? 0, 3)
        context.fillStyle = colors[height]
        context.fillRect(left, top, right - left, bottom - top)

        if (height > 0 && cellSize >= 5) {
          const dots = height === 1
            ? [[0.5, 0.5]]
            : height === 2
              ? [[0.32, 0.32], [0.68, 0.68]]
              : [[0.28, 0.32], [0.72, 0.32], [0.5, 0.72]]
          context.fillStyle = height === 1 ? '#27352d' : '#fff'
          for (const [x, y] of dots) {
            context.beginPath()
            context.arc(left + x * (right - left), top + y * (bottom - top), cellSize * 0.11, 0, Math.PI * 2)
            context.fill()
          }
        }
      }

      if (cellSize >= 3) {
        context.strokeStyle = '#d8d6cf'
        context.lineWidth = Math.max(1, pixelRatio)
        context.beginPath()
        for (let cell = 1; cell < side; cell += 1) {
          const position = Math.round(cell * size / side)
          context.moveTo(position, 0)
          context.lineTo(position, size)
          context.moveTo(0, position)
          context.lineTo(size, position)
        }
        context.stroke()
      }
    }

    draw()
    const resizeObserver = new ResizeObserver(draw)
    resizeObserver.observe(canvas)
    return () => resizeObserver.disconnect()
  }, [side, pile])

  return (
    <canvas
      ref={canvasRef}
      className="sand-grid"
      role="img"
      aria-label={`Cuadrícula de ${side} por ${side}. ${formatNumber(added)} granos agregados; ${formatNumber(grainsOnBoard)} granos en el tablero.`}
      width={side}
      height={side}
    />
  )
})

function formatNumber(value: number) {
  return new Intl.NumberFormat('es-CL').format(value)
}

function SandpileSimulator() {
  const [side, setSide] = useState(INITIAL_SIDE)
  const [pile, setPile] = useState<Uint32Array>(() => EMPTY_PILE(INITIAL_SIDE))
  const [runState, setRunState] = useState<RunState>('quiet')
  const [added, setAdded] = useState(0)
  const [topples, setTopples] = useState(0)
  const [cumulativeTopples, setCumulativeTopples] = useState(0)
  const [notice, setNotice] = useState('Listo para empezar')
  const generation = useRef(0)
  const activeRequest = useRef<number | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const busy = runState === 'running'

  useEffect(() => {
    const worker = new Worker(new URL('./sandpile.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = (event: MessageEvent<SimulationResponse>) => {
      const response = event.data
      if (response.requestId !== generation.current) return

      if (response.type === 'progress') {
        setAdded(response.added)
        setPile(new Uint32Array(response.pileBuffer))
        setTopples(response.topples)
        setCumulativeTopples(response.cumulativeTopples)
        setNotice(`Estabilizando · barrido ${formatNumber(response.sweeps)}`)
        return
      }

      if (response.type === 'frame') {
        setAdded(response.added)
        setPile(new Uint32Array(response.pileBuffer))
        setTopples(response.topples)
        setCumulativeTopples(response.cumulativeTopples)
        setNotice(`Estado precalculado ${response.frame} de ${response.frameCount}`)
        return
      }

      activeRequest.current = null
      setAdded(response.added)
      setPile(new Uint32Array(response.pileBuffer))
      setTopples(response.topples)
      setCumulativeTopples(response.cumulativeTopples)
      setRunState('settled')
      setNotice(response.cacheHit
        ? 'Avalancha estabilizada · estado reutilizado'
        : response.checkpointUsed
          ? 'Avalancha estabilizada · estados precalculados'
          : 'Avalancha estabilizada')
    }
    worker.onerror = () => {
      activeRequest.current = null
      workerRef.current = null
      setRunState('quiet')
      setNotice('No se pudo iniciar el cálculo')
    }

    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  const reset = (nextSide = side, nextNotice = 'Listo para empezar') => {
    const requestId = activeRequest.current
    generation.current += 1
    if (requestId !== null) {
      workerRef.current?.postMessage({ type: 'cancel', requestId } satisfies SimulationRequest)
    }
    activeRequest.current = null
    setSide(nextSide)
    setPile(EMPTY_PILE(nextSide))
    setRunState('quiet')
    setAdded(0)
    setTopples(0)
    setCumulativeTopples(0)
    setNotice(nextNotice)
  }

  const changeSize = (value: string) => {
    const nextSide = Number(value)
    if (busy || nextSide === side || !BOARD_SIZES.includes(nextSide as (typeof BOARD_SIZES)[number])) return
    reset(nextSide, `Tablero ${nextSide} × ${nextSide} listo`)
  }

  const addGrains = (amount: number) => {
    const worker = workerRef.current
    if (busy || !worker) return

    const requestId = ++generation.current
    const buffer = pile.slice().buffer as ArrayBuffer
    const targetAdded = added + amount
    activeRequest.current = requestId
    setAdded(targetAdded)
    setTopples(0)
    setRunState('running')
    setNotice(`Sumando ${formatNumber(amount)} ${amount === 1 ? 'grano' : 'granos'}…`)
    worker.postMessage({
      type: 'run',
      requestId,
      side,
      amount,
      currentAdded: added,
      currentTopples: cumulativeTopples,
      animateCheckpoints: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      pileBuffer: buffer,
    } satisfies SimulationRequest, [buffer])
  }

  const heights = [0, 1, 2, 3] as const

  return (
    <div className="sandpile-page">
      <main className="page-shell">
      <header className="topbar">
        <span className="top-note">Simulación matemática</span>
        <span className="attribution">Modelo de Bak–Tang–Wiesenfeld (BTW)</span>
      </header>

      <section className="intro" id="inicio">
        <p className="eyebrow">Modelo discreto de avalanchas</p>
        <h1>Modelo de pila de arena abeliana (ASM)</h1>
        <p className="lede">Añade granos al centro de la cuadrícula. Al alcanzar cuatro granos, una casilla se vuelca: pierde cuatro y envía uno a cada vecina. En el borde, las transferencias hacia fuera se disipan.</p>
      </section>

      <section className="explorer" aria-label="Visualizador de la pila de arena">
        <div className="board-heading">
          <div><span className="section-index">SIMULACIÓN</span><h2>Tablero</h2></div>
          <span className={`status-chip ${busy ? 'is-running' : ''}`} aria-live="polite"><span />{notice}</span>
        </div>
        <div className="board-layout">
          <div className="board-frame">
            <div className="board-meta">
              <label className="size-setting" htmlFor="board-size">
                <span>TAMAÑO</span>
                <select
                  id="board-size"
                  value={side}
                  aria-describedby="board-size-help"
                  disabled={busy}
                  onChange={(event) => changeSize(event.currentTarget.value)}
                >
                  {BOARD_SIZES.map((size) => <option key={size} value={size}>{size} × {size}</option>)}
                </select>
              </label>
              <span>ALTURA 0—3</span>
            </div>
            <p className="size-help" id="board-size-help">Cambiar el tamaño reinicia la simulación.</p>
            <SandGrid side={side} pile={pile} added={added} />
            <div className="board-caption"><span className="center-marker" /> cada punto es una casilla · en el borde, se disipan las transferencias hacia fuera</div>
          </div>

          <aside className="control-panel" aria-label="Controles de simulación">
            <div className="control-copy"><span className="section-index">CONTROLES</span><h3>Añadir granos</h3><p>Los granos se agregan en la casilla central.</p></div>
            <div className="button-stack">
              <button className="primary-action" type="button" onClick={() => addGrains(1)} disabled={busy}><span className="plus-icon">+</span> Agregar 1 grano</button>
              <div className="amount-actions">
                <button type="button" onClick={() => addGrains(100)} disabled={busy}>+100</button>
                <button type="button" onClick={() => addGrains(10_000)} disabled={busy}>+10 mil</button>
              </div>
              <button className="million-action" type="button" onClick={() => addGrains(1_000_000)} disabled={busy}><span aria-hidden="true">✳</span> Dejar caer un millón</button>
              <button className="reset-action" type="button" onClick={() => reset()}><span>Reiniciar simulación</span><span aria-hidden="true">↺</span></button>
            </div>
            <div className="stats">
              <div><span>Granos agregados</span><strong>{formatNumber(added)}</strong></div>
              <div><span>Vuelcos</span><strong>{formatNumber(topples)}</strong></div>
              <div><span>Granos en el tablero</span><strong>{formatNumber(pile.reduce((sum, height) => sum + height, 0))}</strong></div>
              <div><span>Altura por casilla</span><strong>0—3 <small>máx.</small></strong></div>
            </div>
          </aside>
        </div>
        <div className="legend" aria-label="Leyenda de alturas">
          <span className="legend-title">GRANOS POR CASILLA</span>
          {heights.map((height) => <span className="legend-item" key={height}><i className={`legend-swatch h${height}`} />{height}</span>)}
        </div>
      </section>
      </main>
    </div>
  )
}

export default SandpileSimulator

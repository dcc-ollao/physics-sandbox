import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { AU, DAY, G, KM_S, MAX_BODIES, SOLAR_MASS, SOLAR_RADIUS, DEFAULT_OPTIONS, GravitySimulation, centerBodies, physicalRadius, validateBodies, type Body, type PhysicsOptions, type Snapshot } from './gravityPhysics'
import { PRESETS, createPreset, makeBody, type PresetId } from './gravityPresets'
import { drawGravity, fitCamera, getTransform, velocityFromTip, velocityTip, type Camera, type TrailPoint, type ViewOptions } from './gravityRenderer'
import type { GravityRequest, GravityResponse } from './gravityProtocol'
import './GravitySimulator.css'

const MASS_UNITS = { solar: { label: 'M☉ · masas solares', factor: 1 }, kg: { label: 'kg · kilogramos', factor: 1 / SOLAR_MASS }, earth: { label: 'M⊕ · masas terrestres', factor: 5.9722e24 / SOLAR_MASS } }
const DISTANCE_UNITS = { au: { label: 'UA', factor: 1 }, km: { label: 'km', factor: 1000 / AU }, m: { label: 'm', factor: 1 / AU } }
const VELOCITY_UNITS = { kms: { label: 'km/s', factor: KM_S }, ms: { label: 'm/s', factor: DAY / AU }, aud: { label: 'UA/día', factor: 1 } }
const scientific = (value: number) => Number.isFinite(value) ? value.toExponential(3) : '—'
const decimal = (value: number, digits = 2) => value.toLocaleString('es-CL', { maximumFractionDigits: digits })
const editable = (value: number) => Number(value.toPrecision(10)).toString()

function Icon({ name }: { name: 'play' | 'pause' | 'reset' | 'plus' | 'minus' | 'fit' | 'download' }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'play' && <path d="m8 5 11 7-11 7Z" />}
    {name === 'pause' && <path d="M8 5v14M16 5v14" />}
    {name === 'reset' && <><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" /></>}
    {name === 'plus' && <path d="M12 5v14M5 12h14" />}
    {name === 'minus' && <path d="M5 12h14" />}
    {name === 'fit' && <path d="M9 4H4v5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 12h6M12 9v6" />}
    {name === 'download' && <path d="M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5" />}
  </svg>
}

function NumericField({ label, value, suffix, onCommit, min, max, help }: {
  label: string; value: number; suffix?: string; onCommit: (n: number) => void; min?: number; max?: number; help?: string
}) {
  const [text, setText] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const errorId = useId()
  const commit = (raw: string) => {
    const n = raw.trim() === '' ? NaN : Number(raw)
    if (!Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) { setInvalid(true); return }
    setText(null); setInvalid(false); onCommit(n)
  }
  return <label className={`gravity-number ${invalid ? 'has-error' : ''}`}>
    <span>{label}{suffix && <small>{suffix}</small>}</span>
    <input type="text" inputMode="decimal" value={text ?? editable(value)} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} title={help} onChange={e => { setText(e.target.value); setInvalid(false) }}
      onBlur={e => { if (text !== null) commit(e.target.value) }} onKeyDown={e => { if (e.key === 'Enter') commit(e.currentTarget.value); if (e.key === 'Escape') { setText(null); setInvalid(false) } }} />
    {invalid && <small id={errorId} className="gravity-input-error">Introduce un número{min !== undefined ? ` ≥ ${scientific(min)}` : ''}{max !== undefined ? ` y ≤ ${scientific(max)}` : ''}. Usa punto decimal.</small>}
  </label>
}

function OrbitCanvas({ live: liveRef, camera: viewCameraRef, trails: orbitTrailsRef, view, onSelect, onEdit, active }: {
  live: RefObject<Snapshot>; camera: RefObject<Camera>; trails: RefObject<Map<string, TrailPoint[]>>; view: ViewOptions
  onSelect: (id: string) => void; onEdit: (id: string, patch: Partial<Body>, start: boolean) => void; active: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const optionsRef = useRef(view)
  const dragRef = useRef<{ id: string; mode: 'position' | 'velocity' | 'pan'; started: boolean; startX: number; startY: number; cameraX: number; cameraY: number; offsetX: number; offsetY: number } | null>(null)
  useEffect(() => { optionsRef.current = view }, [view])
  useEffect(() => {
    const canvas = canvasRef.current, context = canvas?.getContext('2d')
    if (!canvas || !context || !active) return
    let width = 0, height = 0, frame = 0, previous = 0
    const resize = () => {
      const box = canvas.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = box.width; height = box.height
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio)
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      if (width > 0 && height > 0) drawGravity(context, width, height, viewCameraRef.current, liveRef.current, optionsRef.current, orbitTrailsRef.current)
    }
    const observer = new ResizeObserver(resize); observer.observe(canvas); resize()
    const render = (time: number) => {
      if (time - previous >= 1000 / 30 && width > 0) {
        drawGravity(context, width, height, viewCameraRef.current, liveRef.current, optionsRef.current, orbitTrailsRef.current)
        previous = time
      }
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = canvas.getBoundingClientRect(), transform = getTransform(box.width, box.height, viewCameraRef.current)
      const world = transform.unproject(event.clientX - box.left, event.clientY - box.top)
      const span = Math.max(1e-7, Math.min(1e6, viewCameraRef.current.span * Math.exp(Math.max(-1, Math.min(1, event.deltaY * 0.001)))))
      const ratio = span / viewCameraRef.current.span
      viewCameraRef.current = { span, x: world.x + (viewCameraRef.current.x - world.x) * ratio, y: world.y + (viewCameraRef.current.y - world.y) * ratio }
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => { cancelAnimationFrame(frame); observer.disconnect(); canvas.removeEventListener('wheel', wheel) }
  }, [active, viewCameraRef, liveRef, orbitTrailsRef])

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top, transform: getTransform(box.width, box.height, viewCameraRef.current) }
  }
  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    const p = point(event), bodies = liveRef.current.bodies
    let id = '', mode: 'position' | 'velocity' | 'pan' = 'pan', offsetX = 0, offsetY = 0
    const selected = bodies.find(b => b.id === view.selected)
    if (selected) {
      const tip = velocityTip(selected, p.transform.project(selected.x, selected.y))
      if (Math.hypot(tip.x - p.x, tip.y - p.y) < 14) { id = selected.id; mode = 'velocity' }
    }
    if (!id) for (const body of [...bodies].reverse()) {
      const center = p.transform.project(body.x, body.y)
      if (Math.hypot(center.x - p.x, center.y - p.y) < Math.max(17, Math.min(60, physicalRadius(body) * p.transform.scale))) {
        id = body.id; mode = 'position'
        const world = p.transform.unproject(p.x, p.y); offsetX = body.x - world.x; offsetY = body.y - world.y; break
      }
    }
    dragRef.current = { id, mode, started: false, startX: p.x, startY: p.y, cameraX: viewCameraRef.current.x, cameraY: viewCameraRef.current.y, offsetX, offsetY }
    if (id) onSelect(id)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const p = point(event)
    if (!drag.started && Math.hypot(p.x - drag.startX, p.y - drag.startY) < 4) return
    const start = !drag.started
    drag.started = true
    if (drag.mode === 'pan') {
      viewCameraRef.current = { ...viewCameraRef.current, x: drag.cameraX - (p.x - drag.startX) / p.transform.scale, y: drag.cameraY + (p.y - drag.startY) / p.transform.scale }
    } else if (drag.mode === 'position') {
      const world = p.transform.unproject(p.x, p.y)
      onEdit(drag.id, { x: world.x + drag.offsetX, y: world.y + drag.offsetY }, start)
    } else {
      const body = liveRef.current.bodies.find(b => b.id === drag.id)
      if (body) { const center = p.transform.project(body.x, body.y); onEdit(drag.id, velocityFromTip(p.x - center.x, p.y - center.y), start) }
    }
  }
  return <canvas ref={canvasRef} className="gravity-canvas" role="img" aria-label="Simulación orbital interactiva. Arrastra un cuerpo para cambiar su posición y la punta de su flecha para cambiar su velocidad. Los mismos valores se pueden editar en el panel de condiciones iniciales."
    onPointerDown={down} onPointerMove={move} onPointerUp={() => { dragRef.current = null }} onPointerCancel={() => { dragRef.current = null }} onLostPointerCapture={() => { dragRef.current = null }} />
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function GravitySimulator({ active }: { active: boolean }) {
  const [bodies, setBodies] = useState<Body[]>(() => createPreset('eight'))
  const [options, setOptions] = useState<PhysicsOptions>(DEFAULT_OPTIONS)
  const [snapshot, setSnapshot] = useState<Snapshot>(() => new GravitySimulation(createPreset('eight')).snapshot())
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(30)
  const [selected, setSelected] = useState('body-1')
  const [preset, setPreset] = useState<PresetId>('eight')
  const [custom, setCustom] = useState(false)
  const [notice, setNotice] = useState('Sistema listo. Inicia la simulación o configura sus condiciones iniciales.')
  const [error, setError] = useState('')
  const [massUnit, setMassUnit] = useState<keyof typeof MASS_UNITS>('solar')
  const [distanceUnit, setDistanceUnit] = useState<keyof typeof DISTANCE_UNITS>('au')
  const [velocityUnit, setVelocityUnit] = useState<keyof typeof VELOCITY_UNITS>('kms')
  const [view, setView] = useState<Omit<ViewOptions, 'selected'>>({ field: 'both', trails: true, vectors: true, labels: true, grid: false, trailDays: 600 })
  const [rotation, setRotation] = useState(0)
  const workerRef = useRef<Worker | null>(null)
  const revisionRef = useRef(0)
  const pendingRef = useRef(false)
  const liveRef = useRef(snapshot)
  const cameraRef = useRef(fitCamera(bodies))
  const trailsRef = useRef(new Map<string, TrailPoint[]>())
  const runRef = useRef({ running, active, speed })
  const lastUiRef = useRef(0)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { runRef.current = { running, active, speed } }, [running, active, speed])
  useEffect(() => {
    const worker = new Worker(new URL('./gravity.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker
    worker.onmessage = (event: MessageEvent<GravityResponse>) => {
      const response = event.data
      if (response.revision !== revisionRef.current) return
      pendingRef.current = false
      if (response.type === 'error') { setError(response.message); setRunning(false); return }
      const next = response.snapshot
      liveRef.current = next
      for (const body of next.bodies) {
        const points = trailsRef.current.get(body.id) ?? []
        if (!points.length || next.time > points[points.length - 1].time) points.push({ x: body.x, y: body.y, time: next.time })
        if (points.length > 2400) points.splice(0, points.length - 2400)
        trailsRef.current.set(body.id, points)
      }
      const now = performance.now()
      if (now - lastUiRef.current > 150 || next.time === 0 || next.halted || !runRef.current.running) { setSnapshot(next); lastUiRef.current = now }
      if (next.halted) { setRunning(false); setNotice(next.halted) }
    }
    worker.onerror = () => { setError('El motor no pudo continuar. Reinicia el sistema para volver a intentarlo.'); setRunning(false); pendingRef.current = false }
    let frame = 0, last = 0
    const tick = (time: number) => {
      const settings = runRef.current
      if (settings.running && settings.active && !pendingRef.current && time - last > 1000 / 30) {
        const duration = Math.min((time - last) / 1000, 0.05) * settings.speed
        pendingRef.current = true
        worker.postMessage({ type: 'advance', revision: revisionRef.current, duration } satisfies GravityRequest)
        last = time
      } else if (!settings.running || !settings.active) last = time
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); worker.terminate(); workerRef.current = null }
  }, [])

  useEffect(() => {
    revisionRef.current++
    pendingRef.current = true
    trailsRef.current.clear()
    workerRef.current?.postMessage({ type: 'init', revision: revisionRef.current, bodies, options } satisfies GravityRequest)
  }, [bodies, options])

  const reset = (nextBodies = bodies, nextOptions = options, message = 'Condiciones iniciales restauradas.') => {
    try {
      const next = new GravitySimulation(nextBodies, nextOptions).snapshot()
      setRunning(false); runRef.current.running = false
      setError(''); setSnapshot(next); liveRef.current = next
      setBodies(nextBodies.map(b => ({ ...b }))); setOptions({ ...nextOptions }); setNotice(message)
      trailsRef.current.clear()
    } catch (e) {
      runRef.current.running = false; setRunning(false); setSnapshot(liveRef.current)
      setError(e instanceof Error ? e.message : 'Revisa las condiciones iniciales.')
    }
  }
  const edit = (id: string, patch: Partial<Body>, start = false) => {
    const source = start ? liveRef.current.bodies : bodies
    reset(source.map(b => b.id === id ? { ...b, ...patch } : b), options, start ? 'Edición en pausa. El estado actual es el nuevo punto de inicio.' : 'Condiciones actualizadas. El tiempo de simulación vuelve a cero.')
    setCustom(true)
  }
  const choosePreset = (id: PresetId) => {
    const next = createPreset(id)
    reset(next, options, 'Escenario cargado. Configura los cuerpos o inicia la simulación.')
    cameraRef.current = fitCamera(next); setPreset(id); setCustom(false); setSelected(next[0].id); setRotation(0)
  }
  const toggleRunning = () => {
    if (liveRef.current.halted || error) return
    runRef.current.running = !running; setRunning(!running)
    setNotice(running ? 'Simulación en pausa.' : 'Integrando las órbitas con paso adaptativo.')
    if (running) setSnapshot(liveRef.current)
  }
  const step = () => {
    if (pendingRef.current || liveRef.current.halted || error) return
    pendingRef.current = true
    workerRef.current?.postMessage({ type: 'advance', revision: revisionRef.current, duration: Math.min(1, options.maxStep) } satisfies GravityRequest)
  }
  const addBody = () => {
    const nextIndex = bodies.reduce((max, b) => Math.max(max, Number(b.id.replace('body-', '')) || 0), 0)
    const angle = bodies.length * 2.39996, r = Math.max(0.2, cameraRef.current.span * 0.8), total = bodies.reduce((sum, b) => sum + b.mass, 0)
    const body = makeBody(nextIndex, { x: cameraRef.current.x + Math.cos(angle) * r, y: cameraRef.current.y + Math.sin(angle) * r, vx: -Math.sin(angle) * Math.sqrt(G * total / r), vy: Math.cos(angle) * Math.sqrt(G * total / r), mass: 0.5 })
    reset([...bodies, body], options, 'Cuerpo añadido. Su órbita inicial es tangencial respecto al centro de la vista.'); setSelected(body.id); setCustom(true)
  }
  const rotateSystem = (degrees: number) => {
    const angle = (degrees - rotation) * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle)
    reset(bodies.map(b => ({ ...b, x: b.x * c - b.y * s, y: b.x * s + b.y * c, vx: b.vx * c - b.vy * s, vy: b.vx * s + b.vy * c })))
    setRotation(degrees); setCustom(true)
  }
  const saveInitial = () => download('sistema-orbital.json', JSON.stringify({ version: 1, model: 'newtonian-2d', units: 'AU-day-solarMass', bodies, options }, null, 2), 'application/json')
  const importInitial = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 100_000) throw new Error('El archivo debe ocupar menos de 100 kB.')
      const data = JSON.parse(await file.text())
      if (data.version !== 1 || data.model !== 'newtonian-2d' || data.units !== 'AU-day-solarMass' || !Array.isArray(data.bodies)) throw new Error('Usa un archivo de sistema exportado desde este simulador.')
      const next: Body[] = data.bodies.map((b: Body, i: number) => ({ ...makeBody(i), ...b, color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : makeBody(i).color }))
      if (next.some(b => typeof b.id !== 'string' || typeof b.name !== 'string' || !['star', 'black-hole'].includes(b.kind))) throw new Error('El archivo contiene cuerpos sin nombre, identificador o tipo válido.')
      validateBodies(next)
      const nextOptions: PhysicsOptions = { ...DEFAULT_OPTIONS, ...data.options }
      if (!['merge', 'halt'].includes(nextOptions.collision)) throw new Error('El modo de colisión no es válido.')
      new GravitySimulation(next, nextOptions)
      reset(next, nextOptions, 'Sistema importado. Puedes reproducir estas condiciones iniciales.'); cameraRef.current = fitCamera(next); setSelected(next[0].id); setCustom(true); setRotation(0)
    } catch (e) {
      runRef.current.running = false; setRunning(false); setSnapshot(liveRef.current)
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo JSON.')
    }
    if (fileRef.current) fileRef.current.value = ''
  }
  const exportCurrent = () => {
    const current = liveRef.current
    const header = 'time_days,id,type,mass_kg,x_m,y_m,vx_m_s,vy_m_s\n'
    const rows = current.bodies.map(b => [current.time, b.id, b.kind, b.mass * SOLAR_MASS, b.x * AU, b.y * AU, b.vx * AU / DAY, b.vy * AU / DAY].join(','))
    download('estado-orbital.csv', header + rows.join('\n'), 'text/csv')
  }
  const body = bodies.find(b => b.id === selected) ?? bodies[0]
  const liveBody = snapshot.bodies.find(b => b.id === body.id)
  const diag = snapshot.diagnostics
  const mass = MASS_UNITS[massUnit], distance = DISTANCE_UNITS[distanceUnit], velocity = VELOCITY_UNITS[velocityUnit]
  const energyUnit = SOLAR_MASS * (AU / DAY) ** 2
  const momentumUnit = SOLAR_MASS * AU / DAY
  const angularUnit = SOLAR_MASS * AU ** 2 / DAY
  const halted = Boolean(snapshot.halted)

  return <main className="gravity-page">
    <header className="gravity-header">
      <div><h1>El problema de tres cuerpos<span>.</span></h1><p>Tres estrellas. Una gravedad compartida. Un futuro sensible a cada condición inicial.</p></div>
      <span className="gravity-model">GRAVEDAD NEWTONIANA <span>2D · HASTA {MAX_BODIES} CUERPOS</span></span>
    </header>

    <section className="gravity-workspace" aria-label="Laboratorio de órbitas">
      <div className="gravity-stage-column">
        <div className="gravity-stage-toolbar">
          <label>Escenario<select value={preset} onChange={e => choosePreset(e.target.value as PresetId)}>{PRESETS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <div className="gravity-live-status"><span className={running && active ? 'is-running' : ''} />{halted ? 'Contacto / límite' : running && active ? 'Simulando' : 'En pausa'}{custom && <small>Personalizado</small>}</div>
        </div>
        <div className="gravity-stage">
          <div className="gravity-stage-readout"><span>TIEMPO SIMULADO</span><strong>{decimal(snapshot.time, 2)} <small>días</small></strong><span>{snapshot.bodies.length} cuerpos activos</span></div>
          <OrbitCanvas live={liveRef} camera={cameraRef} trails={trailsRef} view={{ ...view, selected }} onSelect={setSelected} onEdit={edit} active={active} />
          <div className="gravity-camera-tools" aria-label="Cámara">
            <button type="button" title="Acercar" aria-label="Acercar" onClick={() => { cameraRef.current = { ...cameraRef.current, span: Math.max(1e-7, cameraRef.current.span / 1.4) } }}><Icon name="plus" /></button>
            <button type="button" title="Alejar" aria-label="Alejar" onClick={() => { cameraRef.current = { ...cameraRef.current, span: Math.min(1e6, cameraRef.current.span * 1.4) } }}><Icon name="minus" /></button>
            <button type="button" title="Encuadrar todos los cuerpos" aria-label="Encuadrar todos los cuerpos" onClick={() => { cameraRef.current = fitCamera(liveRef.current.bodies) }}><Icon name="fit" /></button>
          </div>
          <span className="gravity-stage-key"><i />Centro de masa</span>
        </div>
        <div className="gravity-playback">
          <button className="gravity-primary" type="button" onClick={toggleRunning} disabled={halted || Boolean(error)}><Icon name={running ? 'pause' : 'play'} />{running ? 'Pausar' : 'Simular'}</button>
          <button type="button" onClick={() => reset()} aria-label="Reiniciar a las condiciones iniciales" title="Reiniciar condiciones iniciales"><Icon name="reset" /></button>
          <button type="button" onClick={step} disabled={running || halted || Boolean(error)}>Avanzar {decimal(Math.min(1, options.maxStep))} d</button>
          <label className="gravity-speed">Ritmo<input type="range" min="1" max="300" step="1" value={speed} onChange={e => setSpeed(Number(e.target.value))} /><output>{speed} d/s</output></label>
        </div>
        <p className="gravity-interaction-help">Arrastra un cuerpo para situarlo y el extremo de su flecha para orientar su velocidad. Arrastrar pausa y convierte el estado actual en el nuevo inicio. Rueda para zoom; arrastra el fondo para mover la vista.</p>
        <p className="gravity-preset-description">{PRESETS.find(p => p.id === preset)?.description}</p>

        <div className="gravity-layers" aria-label="Capas de visualización">
          <label>Campo gravitatorio<select value={view.field} onChange={e => setView({ ...view, field: e.target.value as ViewOptions['field'] })}><option value="both">Vectores + potencial</option><option value="vectors">Vectores de aceleración</option><option value="potential">Potencial y equipotenciales</option><option value="off">Oculto</option></select></label>
          {(['trails', 'vectors', 'labels', 'grid'] as const).map((key, index) => <label className="gravity-check" key={key}><input type="checkbox" checked={view[key]} onChange={e => setView({ ...view, [key]: e.target.checked })} />{['Estelas', 'Velocidades', 'Nombres', 'Cuadrícula'][index]}</label>)}
          <label className="gravity-trail-control">Estela<select value={view.trailDays} onChange={e => setView({ ...view, trailDays: Number(e.target.value) })}><option value="100">100 días</option><option value="600">600 días</option><option value="3000">3000 días</option></select></label>
        </div>
        <div className="gravity-field-note">Las flechas muestran la dirección de la aceleración total; su longitud usa escala logarítmica. Las curvas son equipotenciales de Φ = −Σ GM/r. Los símbolos tienen un tamaño mínimo visible; el contacto usa los radios físicos.</div>
      </div>

      <aside className="gravity-inspector" aria-label="Condiciones iniciales">
        <div className="gravity-inspector-heading"><h2>Condiciones iniciales</h2><span>{bodies.length} / {MAX_BODIES}</span></div>
        <div className="gravity-body-list" role="group" aria-label="Seleccionar cuerpo">
          {bodies.map(b => <button type="button" key={b.id} aria-pressed={body.id === b.id} onClick={() => setSelected(b.id)}><i style={{ backgroundColor: b.color }} /><span>{b.name}</span><small>{b.kind === 'star' ? 'Estrella' : 'A. negro'}</small></button>)}
        </div>
        <div className="gravity-body-actions"><button type="button" onClick={addBody} disabled={bodies.length >= MAX_BODIES}><Icon name="plus" />Añadir cuerpo</button><button type="button" disabled={bodies.length <= 1} onClick={() => { const next = bodies.filter(b => b.id !== body.id); reset(next); setSelected(next[0].id); setCustom(true) }}>Eliminar</button></div>
        <div className="gravity-body-editor" key={body.id}>
          <label>Tipo de objeto<select value={body.kind} onChange={e => edit(body.id, { kind: e.target.value as Body['kind'] })}><option value="star">Estrella</option><option value="black-hole">Agujero negro</option></select></label>
          <div className="gravity-mass-unit"><label>Unidad de masa<select value={massUnit} onChange={e => setMassUnit(e.target.value as keyof typeof MASS_UNITS)}>{Object.entries(MASS_UNITS).map(([id, unit]) => <option key={id} value={id}>{unit.label}</option>)}</select></label></div>
          <NumericField key={`mass-${massUnit}`} label="Masa" value={body.mass / mass.factor} min={1e-12 / mass.factor} max={1e9 / mass.factor} onCommit={n => edit(body.id, { mass: n * mass.factor })} help="Acepta notación científica, por ejemplo 1.98847e30 kg." />
          <p className="gravity-conversion">{scientific(body.mass * SOLAR_MASS)} kg · {decimal(body.mass, 6)} M☉</p>
          {body.kind === 'star' ? <NumericField label="Radio físico" suffix="R☉" value={body.radius} min={1e-9} max={1e6} onCommit={n => edit(body.id, { radius: n })} /> : <div className="gravity-radius"><span>Radio de Schwarzschild</span><strong>{scientific(physicalRadius(body) * AU / 1000)} km</strong><small>rₛ = 2GM/c² · derivado de la masa</small></div>}
          <div className="gravity-editor-section"><h3>Posición inicial</h3><label className="gravity-unit-select"><span className="sr-only">Unidad de posición</span><select value={distanceUnit} onChange={e => setDistanceUnit(e.target.value as keyof typeof DISTANCE_UNITS)}>{Object.entries(DISTANCE_UNITS).map(([id, u]) => <option key={id} value={id}>{u.label}</option>)}</select></label></div>
          <div className="gravity-pair" key={`position-${distanceUnit}`}><NumericField label="Posición X" suffix={distance.label} value={body.x / distance.factor} onCommit={n => edit(body.id, { x: n * distance.factor })} /><NumericField label="Posición Y" suffix={distance.label} value={body.y / distance.factor} onCommit={n => edit(body.id, { y: n * distance.factor })} /></div>
          <div className="gravity-editor-section"><h3>Velocidad inicial</h3><label className="gravity-unit-select"><span className="sr-only">Unidad de velocidad</span><select value={velocityUnit} onChange={e => setVelocityUnit(e.target.value as keyof typeof VELOCITY_UNITS)}>{Object.entries(VELOCITY_UNITS).map(([id, u]) => <option key={id} value={id}>{u.label}</option>)}</select></label></div>
          <div className="gravity-pair" key={`velocity-${velocityUnit}`}><NumericField label="Velocidad X" suffix={velocity.label} value={body.vx / velocity.factor} onCommit={n => edit(body.id, { vx: n * velocity.factor })} /><NumericField label="Velocidad Y" suffix={velocity.label} value={body.vy / velocity.factor} onCommit={n => edit(body.id, { vy: n * velocity.factor })} /></div>
          <div className="gravity-pair"><NumericField label="Rapidez inicial" suffix="km/s" value={Math.hypot(body.vx, body.vy) / KM_S} min={0} max={299_792.457} onCommit={n => { const angle = Math.atan2(body.vy, body.vx); edit(body.id, { vx: n * KM_S * Math.cos(angle), vy: n * KM_S * Math.sin(angle) }) }} /><NumericField label="Dirección inicial" suffix="°" value={Math.atan2(body.vy, body.vx) * 180 / Math.PI} onCommit={n => { const magnitude = Math.hypot(body.vx, body.vy); edit(body.id, { vx: magnitude * Math.cos(n * Math.PI / 180), vy: magnitude * Math.sin(n * Math.PI / 180) }) }} /></div>
          <NumericField label="Rotación visual" suffix="°/día" value={body.spin} onCommit={n => edit(body.id, { spin: n })} />
          <p className="gravity-help">X hacia la derecha, Y hacia arriba. La rotación visual no modifica la gravedad. Editar parámetros reinicia el tiempo.</p>
        </div>
      </aside>
    </section>

    <div className="gravity-notice" role="status">{notice}</div>
    {error && <div className="gravity-error" role="alert">{error}<button type="button" onClick={() => { setError(''); setNotice('Puedes corregir los parámetros o reiniciar.') }}>Cerrar aviso</button></div>}
    {diag.strongField && <p className="gravity-error" role="status">Régimen relativista: el campo intenso o la velocidad hacen insuficiente este modelo newtoniano. La trayectoria mostrada es una aproximación.</p>}

    <section className="gravity-results" aria-label="Diagnósticos físicos">
      <div className="gravity-results-heading"><h2>El sistema, en números</h2><button type="button" onClick={exportCurrent}><Icon name="download" />Exportar estado CSV</button></div>
      <dl className="gravity-diagnostics">
        <div><dt>Energía total</dt><dd>{scientific(diag.energy * energyUnit)} <small>J</small></dd></div>
        <div><dt>Deriva numérica de energía</dt><dd className={diag.energyDrift > 1e-5 ? 'gravity-warn' : ''}>{scientific(diag.energyDrift * 100)} <small>%</small></dd></div>
        <div><dt>Momento angular orbital</dt><dd>{scientific(diag.angularMomentum * angularUnit)} <small>kg·m²/s</small></dd></div>
        <div><dt>Deriva de momento lineal</dt><dd>{scientific(diag.momentumDrift * momentumUnit)} <small>kg·m/s</small></dd></div>
        <div><dt>Distancia mínima entre centros</dt><dd>{decimal(diag.minDistance, 6)} <small>UA</small></dd></div>
        <div><dt>Último paso aceptado</dt><dd>{scientific(snapshot.lastStep * DAY)} <small>s</small></dd></div>
      </dl>
      <p className="gravity-help">{decimal(snapshot.steps, 0)} pasos aceptados · Rapidez máxima: {decimal(diag.maxSpeed)} km/s{liveBody && ` · ${body.name}: posición actual (${decimal(liveBody.x, 4)}, ${decimal(liveBody.y, 4)}) UA`}. La deriva de energía descuenta los saltos del modelo de fusión y se normaliza por K₀ + |U₀|.</p>
      <div className="gravity-events"><h3>Encuentros y colisiones</h3>{snapshot.events.length ? <ol>{snapshot.events.map((e, i) => <li key={i}><time>{decimal(e.time, 4)} días</time><span>{e.kind === 'halt' ? 'Contacto' : e.kind === 'capture' ? 'Captura / fusión con agujero negro' : 'Fusión estelar'}: {e.names}</span><small>ΔE del modelo: {scientific(e.energyChange * energyUnit)} J</small></li>)}</ol> : <p>No hay contactos físicos registrados. Cruzar estelas no implica una colisión.</p>}</div>
    </section>

    <section className="gravity-settings" aria-label="Configuración del motor">
      <div><h2>Control del experimento</h2><p>Un integrador Dormand–Prince 5(4) adapta el paso al error y a los encuentros cercanos. El ritmo de reproducción no cambia las fuerzas.</p></div>
      <label>Precisión local<select value={options.tolerance} onChange={e => reset(bodies, { ...options, tolerance: Number(e.target.value) }, 'Tolerancia actualizada. Integración reiniciada.')}><option value={1e-7}>Exploración · 10⁻⁷</option><option value={1e-9}>Alta · 10⁻⁹</option><option value={1e-11}>Muy alta · 10⁻¹¹</option></select></label>
      <NumericField label="Paso máximo" suffix="días" value={options.maxStep} min={0.000001} max={100} onCommit={n => reset(bodies, { ...options, maxStep: n })} />
      <label>Al colisionar<select value={options.collision} onChange={e => reset(bodies, { ...options, collision: e.target.value as PhysicsOptions['collision'] })}><option value="merge">Fusionar / capturar</option><option value="halt">Detener en el contacto</option></select></label>
      <NumericField label="Girar todo el sistema" suffix="°" value={rotation} onCommit={rotateSystem} />
      <div className="gravity-file-actions"><button type="button" onClick={() => { reset(centerBodies(bodies)); setCustom(true) }}>Centrar y quitar deriva</button><button type="button" onClick={saveInitial}>Guardar sistema JSON</button><button type="button" onClick={() => fileRef.current?.click()}>Cargar sistema JSON</button><input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Archivo de condiciones iniciales" onChange={e => { void importInitial(e.target.files?.[0]) }} /></div>
    </section>
    <details className="gravity-model-details"><summary>Modelo físico, precisión y límites</summary><div>
      <p>Se resuelve d²rᵢ/dt² = G Σⱼ mⱼ (rⱼ − rᵢ) / |rⱼ − rᵢ|³ en un plano, con todas las interacciones por pares, precisión doble y sin suavizado gravitatorio. G = 6.67430 × 10⁻¹¹ m³·kg⁻¹·s⁻²; 1 M☉ = {scientific(SOLAR_MASS)} kg; 1 R☉ = {decimal(SOLAR_RADIUS / 1000, 0)} km.</p>
      <p>La tolerancia controla una estimación del error local, con piso absoluto de 10⁻³ veces la tolerancia en UA y UA/día. No garantiza ese mismo error global: las órbitas caóticas amplifican pequeñas diferencias. Compara dos tolerancias y observa los invariantes antes de interpretar una predicción larga.</p>
      <p>El contacto se detecta con radios físicos y pasos reducidos en encuentros cercanos. La fusión es perfectamente inelástica: conserva masa y momento lineal, cambia energía mecánica y puede cambiar momento angular orbital. No representa hidrodinámica, evolución estelar, disrupción de marea ni radiación gravitacional.</p>
      <p>Los agujeros negros usan rₛ = 2GM/c². La captura ocurre al contacto con el radio del otro objeto; es un modelo simplificado. No se resuelve la métrica de Kerr, lentes gravitatorias ni relatividad general. Los halos y los anillos de los objetos son recursos visuales.</p>
      <p>Al cambiar de simulador se suspende el avance. Si el motor necesita más trabajo del disponible por cuadro, avanza menos tiempo físico y muestra el tiempo realmente integrado. Las estelas retienen hasta 2400 muestras por cuerpo.</p>
      <p>Referencias: <a href="https://arxiv.org/abs/math/0011268" target="_blank" rel="noreferrer">Chenciner y Montgomery: órbita en ocho</a> · <a href="https://doi.org/10.1016/0771-050X(80)90013-3" target="_blank" rel="noreferrer">Dormand y Prince: integrador 5(4)</a> · <a href="https://science.nasa.gov/universe/black-holes/anatomy/" target="_blank" rel="noreferrer">NASA: anatomía de un agujero negro</a>.</p>
    </div></details>
  </main>
}

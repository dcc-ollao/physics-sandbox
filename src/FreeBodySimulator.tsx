import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import SceneDiagram, { FreeBodyDiagram } from './dcl/Diagram'
import Icon from './dcl/Icon.tsx'
import Tutorial from './dcl/Tutorial.tsx'
import type { GuideSession } from './dcl/Tutorial.tsx'
import { createGuideScene, emptyGuideEvents, GUIDE_LESSONS, guideStart } from './dcl/tutorial.ts'
import type { GuideAction, GuideContext } from './dcl/tutorial.ts'
import Inspector, { MathPanel, NumericField } from './dcl/Inspector'
import { add, direction, dot, emptyScene, fixturePosition, makeBody, mul, norm, normal, PULLEY_RADIUS, pulleyPasses, rebuildScene, removeObjects, sub, surfaceCoordinate, tangent } from './dcl/model.ts'
import type { Body, Endpoint, Layers, PulleyPass, Scene, Vec } from './dcl/model.ts'
import { projectConstraints } from './dcl/constraints.ts'
import { attachNear, changeSurface, fitCamera, lineVector, rotationFromHandle, snap, toScreen, toWorld, type Camera } from './dcl/geometry.ts'
import { advanceSimulation, FIXED_STEP, initialState } from './dcl/simulation.ts'
import { commitHistory, createHistory, redoHistory, undoHistory } from './dcl/history.ts'
import { createPreset, PRESETS, type PresetId } from './dcl/presets.ts'
import { downloadText, exportSvg, loadLibrary, parseScene, saveLibrary, serializeScene, type SavedScene } from './dcl/persistence.ts'
import './FreeBodySimulator.css'

type Tool = 'select' | 'pan' | 'rope' | 'vector' | 'text' | 'angle' | 'line-angle' | 'force'
type ElementKind = 'block' | 'point' | 'floor' | 'incline' | 'pulley' | 'mobile-pulley' | 'anchor' | 'handle'
type Drag = { original: Scene; next: Scene; ids: string[]; id?: string; handle?: string; forceScale?: number; start: Vec; world: Vec; camera: Camera; moved: boolean; mode: 'objects' | 'pan' | 'marquee' }
const STAGES = ['Problema', 'Fuerzas', 'Ángulos', 'Componentes', 'Ecuaciones', 'Resultados']
const LAYER_NAMES: Record<keyof Layers, string> = { forces: 'Fuerzas reales', components: 'Componentes', resultant: 'Resultante', velocity: 'Velocidad', acceleration: 'Aceleración', axes: 'Ejes', angles: 'Ángulos', labels: 'Etiquetas', values: 'Valores', annotations: 'Anotaciones', trails: 'Rastros' }
const LIBRARY: { kind: ElementKind; label: string; icon: string }[] = [{ kind: 'block', label: 'Bloque', icon: 'block' }, { kind: 'point', label: 'Masa puntual', icon: 'point' }, { kind: 'floor', label: 'Suelo horizontal', icon: 'floor' }, { kind: 'incline', label: 'Plano inclinado', icon: 'incline' }, { kind: 'pulley', label: 'Polea fija', icon: 'pulley' }, { kind: 'mobile-pulley', label: 'Polea móvil', icon: 'pulley' }, { kind: 'anchor', label: 'Anclaje', icon: 'anchor' }, { kind: 'handle', label: 'Extremo para tirar', icon: 'pan' }]

const uid = () => crypto.randomUUID()
function connectScene(scene: Scene, ends: [Endpoint, Endpoint], passes: PulleyPass[]): Scene {
  const next = structuredClone(scene)
  const pulleyId = passes.length === 1 && next.fixtures.find(f => f.id === passes[0].id)?.kind === 'pulley' ? passes[0].id : undefined
  if (pulleyId) {
    const pulley = next.fixtures.find(f => f.id === pulleyId)!, radius = pulley.radius ?? PULLEY_RADIUS
    const contactBody = ends.map(e => next.bodies.find(b => b.id === e.id)).find(b => b?.surfaceId)
    if (contactBody) {
      const s = next.surfaces.find(s => s.id === contactBody.surfaceId)!
      pulley.position = add(add(s.origin, mul(tangent(s), Math.max(surfaceCoordinate(contactBody, s) + 1.2, surfaceCoordinate({ ...contactBody, position: pulley.position }, s)))), mul(normal(s), contactBody.height / 2 - radius))
    } else {
      const bodies = ends.map(e => next.bodies.find(b => b.id === e.id)).filter((b): b is Body => !!b)
      if (bodies.length === 2) pulley.position = { x: (bodies[0].position.x + bodies[1].position.x) / 2, y: Math.max(pulley.position.y, ...bodies.map(b => b.position.y + 1)) }
    }
    ends.forEach((e, index) => { const b = next.bodies.find(b => b.id === e.id); if (b && !b.surfaceId) { b.position.x = pulley.position.x + (index === 0 ? -1 : 1) * radius; b.position.y = Math.min(b.position.y, pulley.position.y - 1); if (!contactBody) b.width = Math.min(b.width, 0.4) } })
  } else {
    const b = ends.map(e => next.bodies.find(b => b.id === e.id)).find(b => b?.surfaceId), anchor = ends.map(e => next.fixtures.find(f => f.id === e.id && f.kind === 'anchor')).find(Boolean)
    if (b && anchor) { const s = next.surfaces.find(s => s.id === b.surfaceId)!; anchor.position = add(b.position, mul(tangent(s), 2)) }
  }
  if (passes.length) ends.forEach((e, i) => {
    const fixture = next.fixtures.find(f => f.id === e.id), guide = next.fixtures.find(f => f.id === passes[i === 0 ? 0 : passes.length - 1].id)
    if (fixture && guide && ['anchor', 'handle'].includes(fixture.kind)) { const center = fixturePosition(next, guide), x = center.x + (i === 0 ? -1 : 1) * (guide.radius ?? PULLEY_RADIUS); if (Math.abs(fixture.position.x - x) < 0.2) fixture.position.x = x }
  })
  next.bodies.forEach(b => { b.velocity = { x: 0, y: 0 } })
  next.ropes.push({ id: uid(), name: 'Cuerda ideal', ends, pulleys: passes, length: 0 })
  return rebuildScene(next)
}

export default function FreeBodySimulator({ active }: { active: boolean }) {
  const [history, setHistory] = useState(() => createHistory(emptyScene()))
  const [simulation, setSimulation] = useState(() => initialState(history.present))
  const [selection, setSelected] = useState<string[]>([]), [tool, setTool] = useState<Tool>('select')
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1), [camera, setCamera] = useState<Camera>(() => fitCamera(history.present))
  const [dclMode, setDclMode] = useState<'selected' | 'all' | 'only' | 'hidden'>('hidden'), [teacher, setTeacher] = useState(false), [stage, setStage] = useState(0)
  const [menu, setMenu] = useState<string | null>(null), [panel, setPanel] = useState<'properties' | 'diagram' | 'forces' | 'equations' | null>(null), [pinned, setPinned] = useState(false), [quick, setQuick] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null), [cursor, setCursor] = useState<Vec>({ x: 0, y: 0 }), [contactPreview, setContactPreview] = useState<string | null>(null)
  const [quickPosition, setQuickPosition] = useState<Vec>({ x: 12, y: 70 })
  const [paletteDrag, setPaletteDrag] = useState<ElementKind | null>(null)
  const [routeEdit, setRouteEdit] = useState<{ ropeId: string; index: number } | null>(null)
  const [notice, setNotice] = useState('Arrastra un elemento al lienzo o abre un ejercicio. Los cambios de escena pausan y reinician el tiempo.')
  const [helpPage, setHelpPage] = useState<'catalog' | 'lesson' | null>(null), [guide, setGuide] = useState<GuideSession | null>(null)
  const [guideEvents, setGuideEvents] = useState(emptyGuideEvents)
  const guideReturn = useRef<{ history: typeof history; simulation: typeof simulation; camera: Camera; selection: string[]; dclMode: typeof dclMode; panel: typeof panel; pinned: boolean; teacher: boolean; stage: number; speed: number; notice: string; presetId: PresetId; exportChoice: string } | null>(null)
  const [saved, setSaved] = useState<SavedScene[]>([]), [libraryLoaded, setLibraryLoaded] = useState(false), [savedId, setSavedId] = useState('')
  const [exportChoice, setExportChoice] = useState('scene-svg'), [presetId, setPresetId] = useState<PresetId>('incline')
  const [pendingPoints, setPendingPoints] = useState<Vec[]>([]), [pendingLine, setPendingLine] = useState<string | null>(null), [ropeDraft, setRopeDraft] = useState<{ end: Endpoint; pulleys: PulleyPass[] } | null>(null)
  const ropeGesture = useRef<{ id: string; start: Vec } | null>(null), rewire = useRef<{ ropeId: string; index: number } | null>(null)
  const [marquee, setMarquee] = useState<{ a: Vec; b: Vec } | null>(null)
  const menuTriggerRef = useRef<HTMLElement | null>(null)
  const svgRef = useRef<SVGSVGElement>(null), dclRef = useRef<SVGSVGElement>(null), fileRef = useRef<HTMLInputElement>(null), dragRef = useRef<Drag | null>(null), rootRef = useRef<HTMLElement>(null)
  const scene = simulation.scene, solution = simulation.solution
  const setSelection = (ids: string[]) => { setSelected(ids); if (!teacher) setPanel(ids.length ? 'properties' : pinned ? panel : null); setQuick(null) }
  const selectedBody = scene.bodies.find(b => selection.includes(b.id)), dclBodies = dclMode === 'all' ? scene.bodies : selectedBody ? [selectedBody] : []
  const layers: Layers = teacher ? { ...scene.view.layers, forces: stage >= 1, angles: stage >= 2, components: stage >= 3, resultant: stage >= 5, velocity: stage >= 5, acceleration: stage >= 5, axes: stage >= 1, values: stage >= 5, labels: stage >= 1 } : scene.view.layers
  const revealStage = (next: number) => {
    const value = Math.max(0, Math.min(5, next))
    setStage(value); setPanel(value === 4 ? 'equations' : 'diagram')
  }
  const change = (next: Scene) => {
    const rebuilt = rebuildScene(next)
    setPlaying(false); setHistory(h => commitHistory(h, rebuilt)); setSimulation(initialState(rebuilt))
  }
  const viewChange = (view: Scene['view']) => {
    setHistory(h => commitHistory(h, { ...h.present, view }))
    setSimulation(s => ({ ...s, scene: { ...s.scene, view } }))
  }
  const loadScene = (next: Scene) => { change(next); setSelection(next.bodies.length ? [next.bodies[0].id] : []); setCamera(fitCamera(next)); setRopeDraft(null); setPendingPoints([]); setPendingLine(null); setTool('select'); if (teacher) revealStage(0); else setStage(0) }
  const guideContext: GuideContext = { scene, solution, camera, time: simulation.time, playing, selection, tool, panel, dclMode, teacher, stage, events: guideEvents, exportChoice, ropeDraft }
  const openHelp = () => {
    if (!guideReturn.current) guideReturn.current = structuredClone({ history, simulation, camera, selection, dclMode, panel, pinned, teacher, stage, speed, notice, presetId, exportChoice })
    setPlaying(false); setMenu(null); setQuick(null); setHelpPage('catalog')
  }
  const locateGuide = (action: GuideAction) => {
    const first = scene.bodies[0]
    if (['surfaces', 'bodies', 'visual', 'explain', 'more', 'open'].includes(action)) { if (action === 'open') openLibrary(); setMenu(action); return }
    setMenu(null)
    if (['properties', 'selection', 'diagram', 'equations', 'forces'].includes(action) && first) { setSelected([first.id]); setPanel('properties'); if (action === 'selection') setCurrentTool('select') }
    if (action === 'mobile' || action === 'handle') { setHoverId(null); const fixture = scene.fixtures.find(f => f.kind === (action === 'mobile' ? 'mobile-pulley' : 'handle')); if (fixture) { setSelected([fixture.id]); setPanel(action === 'mobile' ? 'properties' : null) }; setCurrentTool('select') }
    if (action === 'image' || action === 'json' || action === 'print') { setExportChoice(action === 'json' ? 'json' : 'scene-png'); setMenu('export') }
    if (action === 'import') { openLibrary(); setMenu('open') }
    // Point to a tool without completing the action the learner is practicing.
    if (action === 'rope' || action === 'force' || action === 'pan') svgRef.current?.focus()
  }
  const startGuide = (id: string) => {
    const next = createGuideScene(id), camera = fitCamera(next)
    setPlaying(false); setHistory(createHistory(next)); setSimulation(initialState(next)); setCamera(camera)
    setSelected(next.bodies.length ? [next.bodies[0].id] : []); setDclMode('hidden'); setPanel(next.bodies.length ? 'properties' : null); setPinned(false); setTeacher(false); setStage(0); setSpeed(1)
    setRopeDraft(null); rewire.current = null; setRouteEdit(null); setHoverId(null); setContactPreview(null); setTool('select'); setPendingPoints([]); setPendingLine(null); setQuick(null); setMenu(null)
    setGuide({ lessonId: id, step: 0, finished: false, passed: [], skipped: [], start: guideStart({ ...guideContext, scene: next, camera }) }); setHelpPage('lesson')
    setNotice('Práctica guiada. Al salir puedes recuperar tu ejercicio anterior.')
  }
  const exitGuide = (keep: boolean) => {
    const previous = guideReturn.current
    if (previous) {
      if (keep && guide) { setHistory(commitHistory(previous.history, history.present)); setSimulation(initialState(history.present)); setTeacher(false); setStage(0); setNotice('Ejercicio de práctica conservado. Deshacer permite recuperar tu ejercicio anterior.') }
      else { setHistory(previous.history); setSimulation(previous.simulation); setCamera(previous.camera); setSelected(previous.selection); setDclMode(previous.dclMode); setPanel(previous.panel); setPinned(previous.pinned); setTeacher(previous.teacher); setStage(previous.stage); setSpeed(previous.speed); setNotice(previous.notice); setPresetId(previous.presetId); setExportChoice(previous.exportChoice) }
    }
    setPlaying(false); setHelpPage(null); setGuide(null); guideReturn.current = null; setMenu(null); setQuick(null); setRopeDraft(null); rewire.current = null; setRouteEdit(null); setTool('select'); setPendingPoints([]); setPendingLine(null)
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>('[data-guide="help"]')?.focus())
  }
  const undo = () => { const next = undoHistory(history); setHistory(next); setSimulation(initialState(next.present)); setPlaying(false); setNotice('Operación deshecha. Tiempo reiniciado.') }
  const redo = () => { const next = redoHistory(history); setHistory(next); setSimulation(initialState(next.present)); setPlaying(false); setNotice('Operación rehecha. Tiempo reiniciado.') }
  const remove = () => { if (selection.length) { change(removeObjects(scene, selection)); setSelection([]); setNotice('Selección eliminada junto con sus conexiones dependientes.') } }
  const duplicate = () => {
    if (!selection.length) return
    const next = structuredClone(scene), ids: string[] = [], map = new Map<string, string>(), offset = { x: 0.7, y: 0.7 }
    for (const s of scene.surfaces.filter(s => selection.includes(s.id))) { const id = uid(); map.set(s.id, id); ids.push(id); next.surfaces.push({ ...s, id, name: `${s.name} copia`, origin: add(s.origin, offset) }) }
    for (const b of scene.bodies.filter(b => selection.includes(b.id))) { const id = uid(); map.set(b.id, id); ids.push(id); const copy = { ...b, id, name: `${b.name} copia`, position: add(b.position, offset), velocity: { x: 0, y: 0 }, forces: b.forces.map(f => ({ ...f, id: uid() })), surfaceId: b.surfaceId ? map.get(b.surfaceId) : undefined }; next.bodies.push(copy) }
    for (const f of scene.fixtures.filter(f => selection.includes(f.id))) { const id = uid(); map.set(f.id, id); ids.push(id); next.fixtures.push({ ...f, id, name: `${f.name} copia`, position: add(f.position, offset), attachment: f.attachment && map.has(f.attachment.bodyId) ? { ...f.attachment, bodyId: map.get(f.attachment.bodyId)! } : undefined }) }
    for (const r of scene.ropes.filter(r => selection.includes(r.id))) {
      if (r.ends.every(e => map.has(e.id)) && pulleyPasses(r).every(p => map.has(p.id))) { const id = uid(); ids.push(id); next.ropes.push({ ...r, id, ends: r.ends.map(e => ({ ...e, id: map.get(e.id)! })) as [Endpoint, Endpoint], pulleyId: undefined, pulleys: pulleyPasses(r).map(p => ({ ...p, id: map.get(p.id)! })) }) }
    }
    for (const a of scene.annotations.filter(a => selection.includes(a.id))) { const id = uid(); ids.push(id); next.annotations.push({ ...a, id, points: a.points.map(p => add(p, offset)) }) }
    if (!ids.length) { setNotice('Para duplicar una cuerda, selecciona también sus extremos y su polea.'); return }
    change(next); setSelection(ids); setNotice('Selección duplicada. Las conexiones solo se copian con sus extremos.')
  }
  const setCurrentTool = (next: Tool) => { setMenu(null); setRouteEdit(null); rewire.current = null; setTool(next); setPendingPoints([]); setPendingLine(null); setRopeDraft(null); setNotice(next === 'rope' ? 'Empieza en un bloque o anclaje, pasa por las poleas y termina en otro objeto. Puedes hacer clic o arrastrar.' : next === 'angle' ? 'Marca tres puntos: vértice, primer lado y segundo lado.' : next === 'line-angle' ? 'Selecciona dos planos, fuerzas aplicadas o vectores docentes. La medición seguirá sus direcciones.' : next === 'vector' ? 'Marca origen y extremo del vector explicativo. No modifica la física.' : next === 'force' ? 'Pulsa un cuerpo para añadir una fuerza activa. Edita su magnitud/dirección o arrastra su extremo.' : next === 'pan' ? 'Arrastra el lienzo para desplazar la vista.' : 'Arrastra elementos. Shift: selección múltiple. Arrastra el fondo para seleccionar un grupo.') }
  const chooseExplainTool = (e: React.MouseEvent<HTMLButtonElement>) => setCurrentTool(e.currentTarget.dataset.tool as Tool)
  const addElement = (kind: ElementKind, position: Vec) => {
    const next = structuredClone(scene), id = uid(), pos = scene.view.snap ? { x: snap(position.x, 0.1), y: snap(position.y, 0.1) } : position
    if (kind === 'block' || kind === 'point') { const b = makeBody(id, pos, kind); b.name = String.fromCharCode(65 + next.bodies.length % 26); const f = next.fixtures.find(f => f.kind === 'mobile-pulley' && !f.attachment && norm(sub(pos, f.position)) < 0.9); if (f) { b.position = { x: f.position.x, y: f.position.y - (f.radius ?? PULLEY_RADIUS) - b.height / 2 - 0.25 }; f.attachment = { bodyId: b.id, offset: sub(f.position, b.position) }; next.bodies.push(b) } else next.bodies.push(attachNear(b, next)) }
    else if (kind === 'floor' || kind === 'incline') next.surfaces.push({ id, name: kind === 'floor' ? 'Suelo horizontal' : 'Plano inclinado', origin: pos, length: 5, angle: kind === 'floor' ? 0 : 30, muS: 0, muK: 0 })
    else next.fixtures.push({ id, name: LIBRARY.find(i => i.kind === kind)!.label, kind, position: pos })
    change(next); setDclMode('hidden'); setMenu(null); setSelection([id]); setTool('select'); setNotice(`${LIBRARY.find(e => e.kind === kind)!.label} añadido. Ajusta sus propiedades en el inspector.`)
  }
  const screenPoint = (e: { clientX: number; clientY: number }): Vec => {
    const matrix = svgRef.current?.getScreenCTM()
    if (!matrix) return { x: 0, y: 0 }
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
    return { x: point.x, y: point.y }
  }
  const connectionAt = (world: Vec, target?: Element): { id: string; kind: string } | null => {
    const direct = target?.closest('[data-port-id]')?.getAttribute('data-port-id') ?? target?.closest('[data-object-id]')?.getAttribute('data-object-id')
    const items = [...scene.bodies.map(b => ({ id: b.id, kind: 'body', position: b.position, radius: Math.min(b.width, b.height) / 2 })), ...scene.fixtures.map(f => ({ id: f.id, kind: f.kind, position: fixturePosition(scene, f), radius: f.kind.includes('pulley') ? f.radius ?? PULLEY_RADIUS : 0.1 }))]
    const hit = items.find(o => o.id === direct) ?? items.map(o => ({ ...o, distance: norm(sub(o.position, world)) - o.radius })).filter(o => o.distance < 28 / (90 * camera.zoom)).sort((a, b) => a.distance - b.distance)[0]
    return hit ? { id: hit.id, kind: hit.kind } : null
  }
  const connectPort = (id: string, kind: string) => {
    if (kind.includes('pulley')) {
      if (routeEdit) {
        const next = structuredClone(scene), r = next.ropes.find(r => r.id === routeEdit.ropeId)!
        if (pulleyPasses(r).some(p => p.id === id)) { setNotice('Esa polea ya está en el recorrido.'); return }
        const passes = [...pulleyPasses(r)]; passes.splice(routeEdit.index, 0, { id, wrap: kind === 'mobile-pulley' ? 1 : -1 }); r.pulleys = passes; r.pulleyId = undefined
        change(next); setRouteEdit(null); setTool('select'); setNotice('Polea incorporada al recorrido.'); return
      }
      if (!ropeDraft) { setNotice('Empieza en una carga o anclaje; después pasa por la polea.'); return }
      if (ropeDraft.pulleys.some(p => p.id === id)) { setNotice('La cuerda ya pasa por esa garganta.'); return }
      setRopeDraft({ ...ropeDraft, pulleys: [...ropeDraft.pulleys, { id, wrap: kind === 'mobile-pulley' ? 1 : -1 }] }); setNotice('Recorrido añadido. Continúa a otra polea o termina en una carga, anclaje o punto del lienzo.'); return
    }
    const end: Endpoint = { id, kind: kind as Endpoint['kind'] }
    if (!ropeDraft) { setRopeDraft({ end, pulleys: [] }); setNotice('Acerca la cuerda a una polea o a su otro extremo. Escape cancela.'); return }
    if (ropeDraft.end.id === id) { setNotice('Elige un extremo distinto.'); return }
    let next: Scene
    const connectedId = rewire.current?.ropeId
    if (rewire.current) {
      next = structuredClone(scene); const edit = rewire.current, r = next.ropes.find(r => r.id === edit.ropeId)!
      r.ends[edit.index] = end; next = rebuildScene(next); rewire.current = null
    } else next = connectScene(scene, [ropeDraft.end, end], ropeDraft.pulleys)
    change(next); setSelection([connectedId ?? next.ropes.at(-1)!.id]); setRopeDraft(null); setTool('select'); setNotice('Cuerda conectada. Arrastra sus extremos o usa los puntos + para editar el recorrido.')
  }
  const finishAtPoint = (world: Vec) => {
    if (!ropeDraft || rewire.current || routeEdit) return
    const id = uid(), next = structuredClone(scene), last = scene.fixtures.find(f => f.id === ropeDraft.pulleys.at(-1)?.id)
    const position = { ...world }
    if (last && Math.abs(position.x - (last.position.x + (last.radius ?? PULLEY_RADIUS))) < 0.5) position.x = last.position.x + (last.radius ?? PULLEY_RADIUS)
    next.fixtures.push({ id, name: 'Extremo para tirar', kind: 'handle', position })
    const connected = connectScene(next, [ropeDraft.end, { id, kind: 'handle' }], ropeDraft.pulleys)
    change(connected); setSelection([id]); setRopeDraft(null); setTool('select'); setNotice('Extremo creado. Arrástralo para tirar: la carga mantiene la longitud de cuerda.')
  }
  const pointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return
    const target = e.target as Element, objectId = target.closest('[data-object-id]')?.getAttribute('data-object-id'), screen = screenPoint(e), world = toWorld(screen, camera)
    if (teacher) { if (objectId) setSelection([objectId]); return }
    if (tool === 'rope') {
      const hit = connectionAt(world, target)
      if (hit) { ropeGesture.current = { id: hit.id, start: screen }; connectPort(hit.id, hit.kind); e.currentTarget.setPointerCapture(e.pointerId) } else finishAtPoint(world)
      return
    }
    if (tool === 'force' && objectId && scene.bodies.some(b => b.id === objectId)) {
      change({ ...scene, bodies: scene.bodies.map(b => b.id === objectId ? { ...b, forces: [...b.forces, { id: uid(), label: 'F', magnitude: 10, angle: 0 }] } : b) }); setSelection([objectId]); setCurrentTool('select'); return
    }
    if (tool === 'line-angle') {
      const forceHandle = target.closest('[data-handle]')?.getAttribute('data-handle'), lineId = forceHandle?.startsWith('force:') ? forceHandle.slice(6) : objectId
      if (!lineId || !lineVector(scene, lineId)) { setNotice('Selecciona un plano, un vector explicativo o el handle de una fuerza aplicada.'); return }
      if (!pendingLine) { setPendingLine(lineId); setNotice('Primer segmento seleccionado. Selecciona otro.'); return }
      const id = uid(); change({ ...scene, annotations: [...scene.annotations, { id, name: 'Ángulo entre segmentos', kind: 'angle', points: [world, add(world, { x: 1, y: 0 }), add(world, { x: 0, y: 1 })], lineIds: [pendingLine, lineId] }] }); setSelection([id]); setCurrentTool('select'); return
    }
    if (tool === 'vector' || tool === 'angle' || tool === 'text') {
      const points = [...pendingPoints, world], count = tool === 'vector' ? 2 : tool === 'angle' ? 3 : 1
      if (points.length < count) { setPendingPoints(points); return }
      const id = uid(); change({ ...scene, annotations: [...scene.annotations, { id, name: tool === 'text' ? 'Escribe tu explicación' : tool === 'vector' ? 'Vector docente' : 'Ángulo geométrico', kind: tool, points }] }); setSelection([id]); setCurrentTool('select'); return
    }
    const ropeHandle = target.closest('[data-handle]')?.getAttribute('data-handle')
    if (ropeHandle?.startsWith('rope-insert:') && objectId) { setRouteEdit({ ropeId: objectId, index: Number(ropeHandle.split(':')[1]) }); setTool('rope'); setNotice('Pulsa la polea que quieres incorporar en este tramo.'); return }
    if (ropeHandle?.startsWith('rope-end:') && objectId) { const r = scene.ropes.find(r => r.id === objectId)!, index = Number(ropeHandle.split(':')[1]); rewire.current = { ropeId: r.id, index }; setRopeDraft({ end: r.ends[1-index], pulleys: index === 1 ? pulleyPasses(r) : [...pulleyPasses(r)].reverse().map(p => ({ ...p, wrap: p.wrap === 1 ? -1 : 1 })) }); setTool('rope'); ropeGesture.current = { id: r.ends[index].id, start: screen }; e.currentTarget.setPointerCapture(e.pointerId); return }
    const mode = tool === 'pan' || e.button === 1 ? 'pan' : objectId ? 'objects' : 'marquee'
    const ids = objectId ? e.shiftKey ? selection.includes(objectId) ? selection.filter(id => id !== objectId) : [...selection, objectId] : selection.includes(objectId) ? selection : [objectId] : selection
    if (objectId && mode === 'objects') setSelection(ids)
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') ?? undefined
    dragRef.current = { original: structuredClone(scene), next: scene, ids, id: objectId ?? undefined, handle, forceScale: Number(target.getAttribute('data-force-scale')) || undefined, start: screen, world, camera, moved: false, mode }
    setPlaying(false); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus()
  }
  const pointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const screenNow = screenPoint(e), worldNow = toWorld(screenNow, camera)
    if (tool === 'rope') { setCursor(worldNow); setHoverId(connectionAt(worldNow)?.id ?? null); return }
    const drag = dragRef.current
    if (!drag) return
    const screen = screenPoint(e), world = toWorld(screen, drag.camera), delta = sub(world, drag.world)
    if (norm(sub(screen, drag.start)) > 3) drag.moved = true
    if (!drag.moved) return
    if (drag.mode === 'pan') { setCamera({ ...drag.camera, x: drag.camera.x - delta.x, y: drag.camera.y - delta.y }); return }
    if (drag.mode === 'marquee') { setMarquee({ a: drag.start, b: screen }); return }
    let next = structuredClone(drag.original)
    if (drag.handle === 'surface') {
      const s = next.surfaces.find(s => s.id === drag.id)!, angle = Math.max(-80, Math.min(80, rotationFromHandle(s.origin, world, next.view.angleSnap)))
      next = changeSurface(next, s.id, { angle, length: Math.max(0.5, next.view.snap ? snap(norm(sub(world, s.origin)), 0.1) : norm(sub(world, s.origin))) })
    } else if (drag.handle?.startsWith('force:')) {
      const b = next.bodies.find(b => b.id === drag.id)!, v = sub(screen, toScreen(b.position, drag.camera)), magnitude = norm(v) / drag.forceScale!
      b.forces = b.forces.map(f => f.id === drag.handle!.slice(6) ? { ...f, magnitude, angle: rotationFromHandle({ x: 0, y: 0 }, { x: v.x, y: -v.y }, next.view.angleSnap) } : f)
    } else if (drag.handle === 'body-size') {
      const b = next.bodies.find(b => b.id === drag.id)!, delta = sub(world, b.position); b.width = Math.max(0.1, Math.abs(dot(delta, direction(b.angle))) * 2); b.height = Math.max(0.1, Math.abs(dot(delta, direction(b.angle + 90))) * 2)
    } else if (drag.handle === 'body-angle') {
      const b = next.bodies.find(b => b.id === drag.id)!; b.angle = rotationFromHandle(b.position, world, next.view.angleSnap) - 90
    } else {
      const shift = next.view.snap ? { x: snap(delta.x, 0.1), y: snap(delta.y, 0.1) } : delta
      for (const s of drag.original.surfaces.filter(s => drag.ids.includes(s.id))) next = changeSurface(next, s.id, { origin: add(s.origin, shift) })
      next.fixtures = next.fixtures.map(f => drag.ids.includes(f.id) ? { ...f, position: add(drag.original.fixtures.find(x => x.id === f.id)!.position, shift) } : f)
      for (const f of next.fixtures) if (drag.ids.includes(f.id) && f.attachment && !drag.ids.includes(f.attachment.bodyId)) next.bodies = next.bodies.map(b => b.id === f.attachment!.bodyId ? { ...b, position: add(b.position, shift) } : b)
      next.bodies = next.bodies.map(b => drag.ids.includes(b.id) && !drag.ids.includes(b.surfaceId ?? '') ? attachNear({ ...b, position: add(drag.original.bodies.find(x => x.id === b.id)!.position, shift) }, next) : b)
      next.annotations = next.annotations.map(a => drag.ids.includes(a.id) ? { ...a, points: a.points.map(p => add(p, shift)) } : a)
    }
    const movingBody = next.bodies.find(b => drag.ids.includes(b.id))
    if (movingBody) { setContactPreview(movingBody.surfaceId ?? null); setHoverId(next.fixtures.find(f => f.kind === 'mobile-pulley' && !f.attachment && norm(sub(movingBody.position, f.position)) < 0.9)?.id ?? null) }
    const movingHandle = next.fixtures.find(f => drag.ids.includes(f.id) && f.kind === 'handle')
    next.bodies.forEach(b => { b.velocity = { x: 0, y: 0 } })
    if (movingHandle) { const projected = projectConstraints(next); if (projected.diagnostic) { setNotice(projected.diagnostic); return }; next = projected.scene }
    drag.next = rebuildScene(next); setSimulation(initialState(drag.next))
  }
  const pointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (tool === 'rope' && ropeGesture.current) { const gesture = ropeGesture.current; ropeGesture.current = null; const screen = screenPoint(e), world = toWorld(screen, camera), hit = connectionAt(world); if (norm(sub(screen, gesture.start)) > 6) { if (hit && hit.id !== gesture.id) connectPort(hit.id, hit.kind); else if (!hit) finishAtPoint(world) }; if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); return }
    const drag = dragRef.current
    if (!drag) return
    setContactPreview(null); setHoverId(null)
    if (drag.mode === 'objects' && drag.moved) { const b = drag.next.bodies.find(b => drag.ids.includes(b.id)), f = b && drag.next.fixtures.find(f => f.kind === 'mobile-pulley' && !f.attachment && norm(sub(b.position, f.position)) < 0.9); if (b && f) { b.surfaceId = undefined; b.position = { x: f.position.x, y: f.position.y - (f.radius ?? PULLEY_RADIUS) - b.height / 2 - 0.25 }; f.attachment = { bodyId: b.id, offset: sub(f.position, b.position) }; drag.next = rebuildScene(drag.next) } }
    if (drag.mode === 'objects' && drag.moved) { change(drag.next); setNotice('Geometría actualizada. El escenario es ahora la condición inicial.') }
    if (drag.mode === 'marquee') {
      const end = screenPoint(e), minX = Math.min(drag.start.x, end.x), maxX = Math.max(drag.start.x, end.x), minY = Math.min(drag.start.y, end.y), maxY = Math.max(drag.start.y, end.y)
      const objects = [...scene.bodies.map(b => ({ id: b.id, p: b.position })), ...scene.fixtures.map(f => ({ id: f.id, p: f.position })), ...scene.surfaces.map(s => ({ id: s.id, p: add(s.origin, mul(tangent(s), s.length / 2)) })), ...scene.annotations.map(a => ({ id: a.id, p: a.points[0] }))]
      const ids = objects.filter(o => { const p = toScreen(o.p, camera); return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY }).map(o => o.id)
      setSelection(e.shiftKey ? [...new Set([...selection, ...ids])] : ids)
    }
    setMarquee(null); dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  useEffect(() => {
    if (!active || !playing || simulation.halted) return
    let frame = 0, previous = 0, accumulator = 0
    const tick = (now: number) => {
      if (previous) accumulator += Math.min((now - previous) / 1000, 0.1) * speed
      previous = now
      const steps = Math.min(240, Math.floor(accumulator / FIXED_STEP)); accumulator -= steps * FIXED_STEP
      if (steps) setSimulation(s => advanceSimulation(s, steps))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [active, playing, speed, simulation.halted])
  const reset = () => { setPlaying(false); setSimulation(initialState(history.present)); setNotice('Restauradas las condiciones iniciales de la última edición.') }
  const startPause = () => { if (!solution.valid || simulation.halted) { setNotice(simulation.halted ?? solution.diagnostics.join(' ')); return }; setPlaying(p => !p) }
  const openLibrary = () => {
    try { const entries = loadLibrary(localStorage); setSaved(entries); setLibraryLoaded(true); setSavedId(entries[0]?.id ?? ''); setNotice(entries.length ? 'Biblioteca local cargada.' : 'Aún no hay ejercicios guardados.') } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo leer la biblioteca local.') }
  }
  const save = () => {
    try { const entries = loadLibrary(localStorage), entry = { id: uid(), savedAt: new Date().toISOString(), scene: history.present }; saveLibrary(localStorage, [...entries, entry]); setSaved([...entries, entry]); setSavedId(entry.id); setLibraryLoaded(true); setGuideEvents(e => ({ ...e, saved: e.saved + 1 })); setNotice('Ejercicio guardado localmente con sus condiciones iniciales y preferencias.') } catch { setNotice('No se pudo guardar. El almacenamiento del navegador puede estar lleno o bloqueado. Exporta JSON para conservar el ejercicio.') }
  }
  const exportDiagram = async () => {
    try {
      if (exportChoice === 'json') { downloadText(serializeScene(history.present), 'application/json', `${scene.name}.json`); setGuideEvents(e => ({ ...e, exported: e.exported + 1 })); setNotice('JSON exportado con las condiciones iniciales.'); return }
      const svg = exportChoice.startsWith('dcl') ? dclRef.current : svgRef.current
      if (!svg) { setNotice('Selecciona un cuerpo y abre su DCL antes de exportarlo.'); return }
      await exportSvg(svg, `${scene.name}${exportChoice.startsWith('dcl') ? '-DCL' : ''}`, exportChoice.endsWith('png')); setGuideEvents(e => ({ ...e, exported: e.exported + 1 })); setNotice('Diagrama exportado con fondo blanco y sin handles de edición.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'La exportación falló.') }
  }
  const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!active) return
    if (e.key === 'Escape' && helpPage && !menu && !quick && !ropeDraft && !routeEdit && !panel && tool === 'select') { e.preventDefault(); exitGuide(false); return }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return }
    if (e.key === 'Escape') { if (menu) { setMenu(null); menuTriggerRef.current?.focus(); return }; svgRef.current?.focus(); setMenu(null); setPanel(null); setQuick(null); setRouteEdit(null); rewire.current = null; setCurrentTool('select'); setSelected([]); return }
    if ((e.target as HTMLElement).matches('input,textarea,select')) return
    const port = (e.target as Element).closest('[data-port-id]')
    if (port && tool === 'rope' && (e.key === 'Enter' || e.code === 'Space')) { e.preventDefault(); connectPort(port.getAttribute('data-port-id')!, port.getAttribute('data-port-kind')!); return }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !teacher) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !teacher) { e.preventDefault(); redo(); return }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && !teacher) { e.preventDefault(); duplicate(); return }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !teacher) { e.preventDefault(); setSelection([...scene.bodies, ...scene.surfaces, ...scene.fixtures, ...scene.ropes, ...scene.annotations].map(o => o.id)); return }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !teacher) { e.preventDefault(); remove(); return }
    if (e.code === 'Space' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); startPause(); return }
    if (teacher && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); revealStage(stage + (e.key === 'ArrowRight' ? 1 : -1)); return }
    if (!teacher && e.target === svgRef.current && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); const delta = { x: e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0, y: e.key === 'ArrowDown' ? -0.1 : e.key === 'ArrowUp' ? 0.1 : 0 }
      const next = structuredClone(scene); next.bodies = next.bodies.map(b => selection.includes(b.id) ? attachNear({ ...b, position: add(b.position, delta), velocity: { x: 0, y: 0 } }, next) : b); change(next)
    }
  }
  const openDcl = () => { if (!selectedBody && scene.bodies[0]) setSelected([scene.bodies[0].id]); setDclMode('selected'); setPanel('diagram'); setMenu(null) }
  const setView = (value: string) => { if (value !== 'hidden' && !selectedBody && scene.bodies[0]) setSelected([scene.bodies[0].id]); setDclMode(value as typeof dclMode); setPanel(value === 'selected' ? 'diagram' : null); setMenu(null) }
  const closeMenu = () => { setMenu(null); menuTriggerRef.current?.focus() }
  const toggleMenu = (name: string) => { menuTriggerRef.current = document.activeElement as HTMLElement; setMenu(menu === name ? null : name) }
  useEffect(() => { if (menu) rootRef.current?.querySelector<HTMLElement>('[data-popover] .dcl-palette-item, [data-popover] .dcl-presets button, [data-popover] input, [data-popover] select, [data-popover] button')?.focus() }, [menu])
  const openQuick = (id: string) => {
    const b = scene.bodies.find(b => b.id === id), svg = svgRef.current, stage = svg?.parentElement
    if (b && svg && stage) { const box = stage.getBoundingClientRect(), c = toScreen(b.position, camera), point = new DOMPoint(c.x, c.y).matrixTransform(svg.getScreenCTM()!); setQuickPosition({ x: Math.max(8, Math.min(box.width - 238, point.x - box.left + 25)), y: Math.max(60, Math.min(box.height - 160, point.y - box.top - 50)) }) }
    setQuick(id)
  }
  useEffect(() => { if (quick) rootRef.current?.querySelector<HTMLInputElement>('.dcl-quick-edit input')?.focus() }, [quick])
  const quickBody = scene.bodies.find(b => b.id === quick)
  const editingRope = routeEdit && scene.ropes.find(r => r.id === routeEdit.ropeId), hoverPulley = scene.fixtures.find(f => f.id === hoverId && f.kind.includes('pulley'))
  const previewRope = editingRope && hoverPulley && !pulleyPasses(editingRope).some(p => p.id === hoverPulley.id) ? { ...editingRope, pulleys: [...pulleyPasses(editingRope).slice(0, routeEdit!.index), { id: hoverPulley.id, wrap: (hoverPulley.kind === 'mobile-pulley' ? 1 : -1) as 1 | -1 }, ...pulleyPasses(editingRope).slice(routeEdit!.index)] } : undefined
  const diagramList = <div className={`dcl-diagrams ${dclMode === 'all' ? 'dcl-diagrams-all' : ''}`}>{solution.valid && (!teacher || stage >= 1) && dclBodies.map((b, index) => <figure key={b.id}><FreeBodyDiagram scene={scene} body={b} result={solution.bodies[b.id]} layers={layers} maximum={Math.max(1, ...Object.values(solution.bodies).flatMap(b => b.forces.map(f => norm(f.vector))))} svgRef={index === 0 ? dclRef : undefined} /><figcaption>Líneas discontinuas: componentes y cinemática. No se suman como fuerzas. θF se mide desde +X mundial.</figcaption></figure>)}{(!dclBodies.length || !solution.valid || (teacher && stage < 1)) && <p className="dcl-placeholder">{!solution.valid ? 'Revisa las conexiones para obtener un DCL válido.' : teacher && stage < 1 ? 'Revela las fuerzas para mostrar el DCL.' : 'Selecciona un cuerpo para aislar sus fuerzas.'}</p>}</div>
  return <main className={`dcl-page ${teacher ? 'dcl-teacher' : ''}`} ref={rootRef} onKeyDown={onKey} onPointerDown={e => { if (!(e.target as Element).closest('[data-popover],[data-menu-trigger]')) setMenu(null) }}>
    <header className="dcl-topbar" aria-label="Controles del ejercicio">
      <h1>Cuerpos libres</h1><input className="dcl-scene-name" data-guide="name" aria-label="Nombre del ejercicio" value={scene.name} readOnly={teacher} maxLength={100} onChange={e => change({ ...scene, name: e.target.value || 'Ejercicio' })} />
      {!teacher && <><button data-guide="new" aria-label="Nuevo" title="Nuevo" onClick={() => { loadScene(emptyScene()); setSelection([]); setDclMode('hidden'); setPanel(null); setMenu(null) }}><Icon name="plus" /><span className="dcl-button-label">Nuevo</span></button><button data-guide="open" aria-label="Abrir" data-menu-trigger aria-expanded={menu === 'open'} onClick={() => { openLibrary(); toggleMenu('open') }}><Icon name="folder" /><span className="dcl-button-label">Abrir</span></button><button data-guide="undo" className="dcl-secondary-action" aria-label="Deshacer" title="Deshacer · Ctrl+Z" disabled={!history.past.length} onClick={undo}><Icon name="undo" /></button><button data-guide="redo" className="dcl-secondary-action" aria-label="Rehacer" title="Rehacer · Ctrl+Shift+Z" disabled={!history.future.length} onClick={redo}><Icon name="redo" /></button></>}
      <button data-guide="play" className="dcl-primary" aria-label={playing && active ? 'Pausar' : 'Reproducir'} onClick={startPause} disabled={!solution.valid || !!simulation.halted}><Icon name={playing && active ? 'pause' : 'play'} /><span className="dcl-button-label">{playing && active ? 'Pausar' : 'Reproducir'}</span></button><button data-guide="reset" aria-label="Reiniciar" title="Reiniciar" onClick={reset}><Icon name="reset" /></button>
      <select aria-label="Vista" value={dclMode === 'all' ? 'selected' : dclMode} onChange={e => setView(e.target.value)}><option value="hidden">Sistema</option><option value="only">DCL</option><option value="selected">Ambos</option></select>
      {!teacher && <button data-guide="save" aria-label="Guardar" title="Guardar · Ctrl+S" onClick={save}><Icon name="save" /><span className="dcl-button-label">Guardar</span></button>}
      <button data-guide="help" className="dcl-help-button" aria-haspopup="dialog" onClick={openHelp}><Icon name="help" />Cómo usar</button>
      <button data-guide="export" aria-label="Exportar" data-menu-trigger aria-expanded={menu === 'export'} onClick={() => toggleMenu('export')}><Icon name="download" /><span className="dcl-button-label">Exportar</span></button><button data-guide="more" data-menu-trigger aria-expanded={menu === 'more'} onClick={() => toggleMenu('more')} aria-label="Más herramientas" title="Más herramientas"><Icon name="more" /></button>
    </header>
    <div className="dcl-workspace">
      {!teacher && <nav className="dcl-toolrail" aria-label="Herramientas del lienzo">
        <button title="Seleccionar" aria-label="Herramienta seleccionar" aria-pressed={tool === 'select'} onClick={() => setCurrentTool('select')}><Icon name="select" /></button><button title="Mover lienzo" data-guide="pan" aria-label="Desplazar lienzo" aria-pressed={tool === 'pan'} onClick={() => setCurrentTool('pan')}><Icon name="pan" /></button>
        {([{ key: 'bodies', label: 'Cuerpos', icon: 'block' }, { key: 'surfaces', label: 'Superficies', icon: 'incline' }, { key: 'pulleys', label: 'Poleas', icon: 'pulley' }, { key: 'supports', label: 'Soportes', icon: 'anchor' }] as const).map(group => <button key={group.key} data-guide={group.key} data-menu-trigger aria-label={group.label} title={group.label} aria-expanded={menu === group.key} onClick={() => toggleMenu(group.key)}><Icon name={group.icon} /><span className="dcl-variant-indicator">›</span></button>)}
        <button title="Cuerda · clic o arrastre" data-guide="rope" aria-label="Cuerda" aria-pressed={tool === 'rope'} onClick={() => setCurrentTool('rope')}><Icon name="rope" /></button><button title="Fuerza aplicada" data-guide="force" aria-label="Fuerza activa" aria-pressed={tool === 'force'} onClick={() => setCurrentTool('force')}><Icon name="force" /></button><button data-guide="explain" data-menu-trigger title="Medir y explicar" aria-label="Medición y anotación" aria-expanded={menu === 'explain'} onClick={() => toggleMenu('explain')}><Icon name="angle" /><span className="dcl-variant-indicator">›</span></button>
        <div className="dcl-rail-bottom"><button data-menu-trigger aria-label="Ejercicios" title="Ejercicios" onClick={() => { openLibrary(); toggleMenu('open') }}><Icon name="book" /></button></div>
      </nav>}
      <section data-guide="canvas" className="dcl-stage" aria-label="Escenario y diagramas">
        {dclMode !== 'only' ? <SceneDiagram scene={scene} solution={solution} camera={camera} selection={selection} layers={layers} editor={!teacher} tool={tool} svgRef={svgRef} trails={simulation.trails} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} marquee={marquee} pendingPoints={pendingPoints} previewRope={previewRope} hoverId={hoverId} contactPreview={contactPreview} draft={ropeDraft ? { ...ropeDraft, cursor } : null}
          onDoubleClick={e => { if (teacher) return; const id = connectionAt(toWorld(screenPoint(e), camera), e.target as Element)?.id; if (id && scene.bodies.some(b => b.id === id)) { setSelected([id]); openQuick(id) } }}
          onDragOver={e => { if (paletteDrag === 'block' || paletteDrag === 'point') { const b = attachNear(makeBody('__preview', toWorld(screenPoint(e), camera), paletteDrag === 'point' ? 'point' : 'block'), scene); setContactPreview(b.surfaceId ?? null); setHoverId(scene.fixtures.find(f => f.kind === 'mobile-pulley' && !f.attachment && norm(sub(b.position, fixturePosition(scene, f))) < 0.9)?.id ?? null) } }}
          onDrop={e => { e.preventDefault(); setContactPreview(null); setHoverId(null); setPaletteDrag(null); if (teacher) return; const kind = e.dataTransfer.getData('application/x-dcl-element'), world = toWorld(screenPoint(e), camera); if (LIBRARY.some(i => i.kind === kind)) { addElement(kind as ElementKind, world) } }}
          onWheel={e => { const screen = screenPoint(e), before = toWorld(screen, camera), zoom = Math.max(0.15, Math.min(5, camera.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))), after = toWorld(screen, { ...camera, zoom }); setCamera({ x: camera.x + before.x - after.x, y: camera.y + before.y - after.y, zoom }) }} /> : diagramList}
        <div className="dcl-stage-actions">{!teacher && selection.length > 0 && <div className="dcl-context-actions"><span>{[...scene.bodies, ...scene.fixtures, ...scene.surfaces, ...scene.ropes, ...scene.annotations].find(o => o.id === selection[0])?.name}</span>{selectedBody && <><button onClick={() => openQuick(selectedBody.id)} aria-label="Editar masa">{selectedBody.mass} kg</button><button onClick={openDcl}>Analizar DCL</button></>}<button title="Propiedades" aria-label="Abrir propiedades" onClick={() => setPanel('properties')}><Icon name="settings" /></button><button title="Duplicar" aria-label="Duplicar" onClick={duplicate}><Icon name="duplicate" /></button><button title="Eliminar" aria-label="Eliminar" onClick={remove}><Icon name="close" /></button></div>}
          <button data-guide="visual" data-menu-trigger aria-expanded={menu === 'visual'} onClick={() => toggleMenu('visual')}>Visualización</button>
        </div>
        {teacher && <div data-guide="teacher" className="dcl-teacher-strip" aria-label="Revelación progresiva"><button aria-label="Etapa anterior" disabled={stage === 0} onClick={() => revealStage(stage - 1)}><Icon name="previous" /></button><select aria-label="Etapa docente" value={stage} onChange={e => revealStage(Number(e.target.value))}>{STAGES.map((name, i) => <option key={name} value={i}>{i + 1}/6 · {name}</option>)}</select><button aria-label="Revelar siguiente" disabled={stage === 5} onClick={() => revealStage(stage + 1)}><Icon name="next" /></button><button onClick={() => { setTeacher(false); setPanel(null) }}>Volver al editor</button></div>}
        <div data-guide="zoom" className="dcl-camera-actions"><button aria-label="Reducir zoom" onClick={() => setCamera(c => ({ ...c, zoom: Math.max(0.15, c.zoom / 1.2) }))}><Icon name="minus" /></button><span className="dcl-zoom">{Math.round(camera.zoom * 100)}%</span><button aria-label="Ampliar zoom" onClick={() => setCamera(c => ({ ...c, zoom: Math.min(5, c.zoom * 1.2) }))}><Icon name="plus" /></button><button aria-label="Centrar escenario" onClick={() => setCamera(fitCamera(scene))}><Icon name="fit" /></button></div>
        {quickBody && !teacher && <div className="dcl-quick-edit" style={{ left: quickPosition.x, top: quickPosition.y }} role="dialog" aria-label="Editar masa" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setQuick(null); svgRef.current?.focus() } }}><strong>{quickBody.name}</strong><button aria-label="Cerrar edición rápida" onClick={() => setQuick(null)}><Icon name="close" /></button><NumericField key={quickBody.id} label="Masa" value={quickBody.mass} unit="kg" min={0.001} max={1e6} onCommit={mass => { change({ ...scene, bodies: scene.bodies.map(b => b.id === quickBody.id ? { ...b, mass } : b) }); setQuick(null); svgRef.current?.focus() }} /></div>}
      </section>
      {panel && (selection.length > 0 || panel === 'diagram' || pinned) && <aside data-guide="panel" className="dcl-context-panel" aria-label="Panel contextual"><header><strong>{selectedBody?.name ?? 'Selección'}</strong><button aria-label="Mantener panel abierto" title="Mantener abierto" aria-pressed={pinned} onClick={() => setPinned(p => !p)}><Icon name="pin" /></button><button aria-label="Cerrar panel" title="Cerrar panel · Escape" onClick={() => { setPanel(null); svgRef.current?.focus() }}><Icon name="close" /></button></header><div className="dcl-panel-tabs" role="tablist" aria-label="Análisis del elemento" onKeyDown={e => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')); const i = tabs.indexOf(e.target as HTMLButtonElement); const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; next?.click(); next?.focus() }}>{([{ id: 'properties', label: 'Propiedades' }, { id: 'diagram', label: 'DCL' }, { id: 'forces', label: 'Fuerzas' }, { id: 'equations', label: 'Ecuaciones' }] as const).filter(t => (!teacher || t.id === 'diagram' || t.id === 'equations' && stage >= 4 || t.id === 'forces' && stage >= 5) && (selectedBody || t.id === 'properties')).map(t => <button key={t.id} id={`dcl-tab-${t.id}`} aria-controls="dcl-context-content" role="tab" tabIndex={panel === t.id ? 0 : -1} aria-selected={panel === t.id} onClick={() => setPanel(t.id)}>{t.label}</button>)}</div><div className={`dcl-panel-content ${panel === 'diagram' ? 'is-diagram' : ''}`} id="dcl-context-content" aria-labelledby={`dcl-tab-${panel}`} role="tabpanel">
        {panel === 'diagram' ? <><select aria-label="Cuerpos en DCL" value={dclMode === 'all' ? '*' : selectedBody?.id ?? ''} onChange={e => { if (e.target.value === '*') setDclMode('all'); else { setSelected([e.target.value]); setDclMode('selected') } }}><option value="">Selecciona un cuerpo</option>{scene.bodies.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="*">Todos en paralelo</option></select>{diagramList}</> : teacher && panel === 'equations' && selectedBody && solution.bodies[selectedBody.id] ? <MathPanel scene={scene} body={selectedBody} result={solution.bodies[selectedBody.id]} showResults={stage >= 5} /> : <Inspector key={`${selection[0]}:${panel}`} tab={panel} scene={scene} solution={solution} selection={selection} onChange={change} onView={viewChange} onDiagnostic={setNotice} onDelete={remove} onDuplicate={duplicate} onOpenDcl={openDcl} onEditRope={() => { const r = scene.ropes.find(r => r.id === selection[0]); if (r) { setTool('rope'); setRouteEdit({ ropeId: r.id, index: pulleyPasses(r).length }); setNotice('Pulsa la polea que quieres añadir al último tramo.') } }} />}
      </div></aside>}
    </div>
    <footer className="dcl-bottom-bar"><output className="dcl-time" aria-label="Tiempo simulado">t = {simulation.time.toFixed(2)} s</output><select aria-label="Velocidad" value={speed} onChange={e => setSpeed(Number(e.target.value))}>{[0.25, 0.5, 1, 2, 4].map(v => <option key={v} value={v}>{v}×</option>)}</select><button aria-label="Paso" title="Avanzar 0,1 segundos" onClick={() => { setPlaying(false); setSimulation(s => advanceSimulation(s, 24)) }} disabled={!solution.valid || !!simulation.halted}><Icon name="step" /></button><button data-menu-trigger className={`dcl-solver-status ${solution.valid && !simulation.halted ? '' : 'is-invalid'}`} onClick={() => toggleMenu('diagnostics')}>{!solution.valid ? 'Revisar montaje' : simulation.halted ? 'Límite alcanzado' : playing && active ? 'En movimiento' : 'En pausa'}</button><p className="dcl-feedback" role="status" title={notice}>{notice}</p></footer>
    {menu && <div data-popover className={`dcl-popover ${['bodies', 'surfaces', 'pulleys', 'supports', 'explain'].includes(menu) ? 'dcl-tool-popover' : ''}`} role="dialog" aria-label={menu === 'visual' ? 'Visualización' : menu === 'open' ? 'Abrir ejercicio' : menu === 'export' ? 'Exportar ejercicio' : 'Herramientas'}><header><strong>{({ bodies: 'Cuerpos', surfaces: 'Superficies', pulleys: 'Poleas', supports: 'Soportes', explain: 'Medir y explicar', open: 'Abrir ejercicio', export: 'Exportar', visual: 'Visualización', more: 'Herramientas', diagnostics: 'Estado físico' } as Record<string, string>)[menu]}</strong><button aria-label="Cerrar menú" onClick={closeMenu}><Icon name="close" /></button></header>
      {['bodies', 'surfaces', 'pulleys', 'supports'].includes(menu) && <><p>Arrastra al lienzo o pulsa para añadir.</p>{LIBRARY.filter(i => menu === 'bodies' ? ['block', 'point'].includes(i.kind) : menu === 'surfaces' ? ['floor', 'incline'].includes(i.kind) : menu === 'pulleys' ? i.kind.includes('pulley') : ['anchor', 'handle'].includes(i.kind)).map(i => <button className="dcl-palette-item" key={i.kind} draggable onDragEnd={() => { setPaletteDrag(null); setContactPreview(null); setHoverId(null) }} onDragStart={e => { setPaletteDrag(i.kind); e.dataTransfer.setData('application/x-dcl-element', i.kind); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => addElement(i.kind, { x: camera.x + (i.kind === 'floor' || i.kind === 'incline' ? -2.5 : (scene.bodies.length % 3 - 1) * 1.5), y: camera.y + (i.kind.includes('pulley') || i.kind === 'anchor' ? 2 : -0.5) })}><Icon name={i.icon} />{i.label}</button>)}</>}
      {menu === 'explain' && (['vector', 'text', 'angle', 'line-angle'] as const).map((t, i) => <button className="dcl-palette-item" key={t} data-tool={t} onClick={chooseExplainTool}><Icon name={t === 'text' ? 'text' : 'angle'} />{['Vector docente', 'Anotación', 'Medir 3 puntos', 'Ángulo entre líneas'][i]}</button>)}
      {menu === 'open' && <><div className="dcl-presets">{PRESETS.map(p => <button key={p.id} onClick={() => { setPresetId(p.id); loadScene(createPreset(p.id)); setMenu(null); setNotice(p.description) }}><strong>{p.name}</strong><span>{p.description}</span></button>)}</div>{libraryLoaded && <div className="dcl-saved"><label className="dcl-field"><span>Ejercicios guardados</span><select value={savedId} onChange={e => setSavedId(e.target.value)}><option value="">Selecciona un ejercicio</option>{saved.map(e => <option key={e.id} value={e.id}>{e.scene.name}</option>)}</select></label><button disabled={!savedId} onClick={() => { const entry = saved.find(e => e.id === savedId); if (entry) { loadScene(entry.scene); setGuideEvents(e => ({ ...e, restored: e.restored + 1 })); setMenu(null) } }}>Abrir guardado</button><button disabled={!savedId} onClick={() => { const next = saved.filter(e => e.id !== savedId); try { saveLibrary(localStorage, next); setSaved(next); setSavedId(next[0]?.id ?? '') } catch { setNotice('No se pudo eliminar la copia local.') } }}>Eliminar copia</button></div>}<button onClick={() => fileRef.current?.click()}>Importar JSON</button></>}
      {menu === 'export' && <><label className="dcl-field"><span>Formato de exportación</span><select value={exportChoice} onChange={e => setExportChoice(e.target.value)}><option value="scene-svg">Sistema · SVG</option><option value="scene-png">Sistema · PNG</option><option value="dcl-svg">DCL · SVG</option><option value="dcl-png">DCL · PNG</option><option value="json">Escena · JSON</option></select></label><button onClick={exportDiagram}>Descargar</button><button onClick={() => { setGuideEvents(e => ({ ...e, printed: e.printed + 1 })); window.print() }}>Imprimir</button></>}
      {menu === 'visual' && <><div className="dcl-layer-options">{Object.entries(LAYER_NAMES).map(([key, name]) => <label key={key}><input type="checkbox" checked={layers[key as keyof Layers]} disabled={teacher && ['forces', 'angles', 'components', 'resultant', 'velocity', 'acceleration', 'axes', 'values', 'labels'].includes(key)} onChange={e => viewChange({ ...scene.view, layers: { ...scene.view.layers, [key]: e.target.checked } })} />{name}</label>)}</div><label><input type="checkbox" checked={scene.view.grid} onChange={e => viewChange({ ...scene.view, grid: e.target.checked })} />Cuadrícula</label><label><input type="checkbox" checked={scene.view.snap} onChange={e => viewChange({ ...scene.view, snap: e.target.checked })} />Ajuste geométrico</label><label className="dcl-field"><span>Ejes</span><select value={scene.view.axes} onChange={e => viewChange({ ...scene.view, axes: e.target.value as 'world' | 'local' })}><option value="local">Del plano</option><option value="world">Mundiales</option></select></label><button onClick={() => { viewChange({ ...scene.view, grid: false, layers: { ...scene.view.layers, components: false, resultant: false, velocity: false, acceleration: false, axes: false, values: false, annotations: false, trails: false } }); setMenu(null) }}>Vista limpia de libro</button></>}
      {menu === 'more' && <><div className="dcl-mobile-actions">{!teacher && <button onClick={save}>Guardar</button>}<button onClick={() => setMenu('export')}>Exportar</button></div><div className="dcl-small-only"><button onClick={() => { loadScene(emptyScene()); setSelection([]); setDclMode('hidden'); setPanel(null); setMenu(null) }}>Nuevo</button><button onClick={reset}>Reiniciar</button></div>{!teacher && <div className="dcl-menu-history"><button disabled={!history.past.length} onClick={undo}>Deshacer</button><button disabled={!history.future.length} onClick={redo}>Rehacer</button></div>}<button className="dcl-palette-item" onClick={() => { setTeacher(true); setPlaying(false); setStage(0); setTool('select'); setMenu(null); setCamera(fitCamera(scene)); openDcl() }}><Icon name="present" />Modo docente</button><button onClick={() => { loadScene(createPreset(presetId)); setMenu(null) }}>Restablecer plantilla</button><NumericField label="Gravedad" value={scene.gravity} unit="m/s²" min={0} max={1000} onCommit={gravity => change({ ...scene, gravity })} /><div className="dcl-fields-two"><NumericField label="Decimales" value={scene.view.precision} min={0} max={5} onCommit={precision => viewChange({ ...scene.view, precision: Math.round(precision) })} /><NumericField label="Escala de fuerzas" value={scene.view.forceScale} unit="px/N · 0 auto" min={0} max={100} onCommit={forceScale => viewChange({ ...scene.view, forceScale })} /></div><label className="dcl-field"><span>Snapping angular</span><select value={scene.view.angleSnap} onChange={e => viewChange({ ...scene.view, angleSnap: Number(e.target.value) })}><option value={0}>Libre</option><option value={5}>5°</option><option value={15}>15°</option></select></label><label className="dcl-field"><span>Seleccionar objeto</span><select value={selection[0] ?? ''} onChange={e => { setSelection(e.target.value ? [e.target.value] : []); setMenu(null) }}><option value="">Ninguno</option>{[...scene.bodies, ...scene.surfaces, ...scene.fixtures, ...scene.ropes, ...scene.annotations].map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label><p>Ctrl+Z / Ctrl+Shift+Z: historial. Ctrl+D: duplicar. Supr: eliminar. Espacio: reproducir. Escape: cerrar o cancelar.</p></>}
      {menu === 'diagnostics' && <div className="dcl-diagnostics" role="alert">{solution.valid && !simulation.halted ? <p>Newton y las restricciones geométricas tienen una solución compatible.</p> : <>{simulation.halted && <p>{simulation.halted}</p>}{solution.diagnostics.map(d => <p key={d}>{d}</p>)}</>}</div>}
    </div>}
    {helpPage && <Tutorial catalog={helpPage === 'catalog'} session={guide} context={guideContext} root={rootRef} onStart={startGuide} onResume={() => setHelpPage('lesson')} onCatalog={() => { setPlaying(false); setMenu(null); setHelpPage('catalog') }} onStep={(step, passed, skipped, finished) => { if (guide) { setGuide({ ...guide, step, passed, skipped, finished, start: guideStart(guideContext) }); if (!finished && GUIDE_LESSONS.find(l => l.id === guide.lessonId)?.steps[step].action === 'handle') locateGuide('handle') } }} onLocate={locateGuide} onExit={exitGuide} />}
    <input ref={fileRef} className="dcl-file" type="file" accept="application/json,.json" aria-label="Importar archivo de escena JSON" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { loadScene(parseScene(await file.text())); setGuideEvents(e => ({ ...e, imported: e.imported + 1 })); setMenu(null); setNotice('Escena importada. Las conexiones y preferencias se conservaron.') } catch (error) { setNotice(error instanceof Error ? error.message : 'No se pudo importar el archivo.') }; e.target.value = '' }} />
  </main>
}

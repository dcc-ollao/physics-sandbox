import { useEffect, useId, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { add, angleOf, direction, endpointPosition, fixturePosition, mul, norm, PULLEY_RADIUS, pulleyPasses, sub, tangent } from './model.ts'
import type { Body, Layers, Rope, Scene, Vec } from './model.ts'
import { routeGeometry } from './ropeGeometry.ts'
import { axesFor, type BodySolution, type Solution } from './physics.ts'
import { FORCE_COLORS } from './palette.ts'
import { annotationAngle, HEIGHT, lineVector, PIXELS_PER_METRE, toScreen, WIDTH, type Camera } from './geometry.ts'

type LabelBox = { x: number; y: number; w: number; h: number }
const fmt = (n: number, digits: number) => (Math.abs(n) < 1e-8 ? 0 : n).toLocaleString('es-CL', { maximumFractionDigits: digits })
export function Arrow({ start, vector, color, label, dashed = false, width = 2.2 }: { start: Vec; vector: Vec; color: string; label?: string; dashed?: boolean; width?: number }) {
  const length = norm(vector)
  if (length < 0.01) return null
  const end = add(start, vector), u = mul(vector, 1 / length), n = { x: -u.y, y: u.x }, size = Math.min(9, length / 2)
  const base = sub(end, mul(u, size))
  return <g aria-label={label}>
    <line x1={start.x} y1={start.y} x2={base.x} y2={base.y} stroke={color} strokeWidth={width} strokeDasharray={dashed ? '5 4' : undefined} />
    <polygon points={[end, add(base, mul(n, size * 0.42)), sub(base, mul(n, size * 0.42))].map(p => `${p.x},${p.y}`).join(' ')} fill={color} />
  </g>
}
export function AngleArc({ center, from = 0, to, radius = 38, label, color = '#6b5942' }: { center: Vec; from?: number; to: number; radius?: number; label: string; color?: string }) {
  const p = (a: number) => ({ x: center.x + radius * Math.cos(a * Math.PI / 180), y: center.y - radius * Math.sin(a * Math.PI / 180) })
  const a = p(from), b = p(to), middle = p((from + to) / 2), diff = to - from
  if (Math.abs(diff) < 0.1) return null
  return <g pointerEvents="none">
    <path d={`M${a.x} ${a.y} A${radius} ${radius} 0 ${Math.abs(diff) > 180 ? 1 : 0} ${diff > 0 ? 0 : 1} ${b.x} ${b.y}`} fill="none" stroke={color} strokeWidth="1.4" />
    <text x={center.x + (middle.x - center.x) * 1.5} y={center.y + (middle.y - center.y) * 1.5 + 5} fill={color} fontSize="14" textAnchor="middle">{label}</text>
  </g>
}
export function ForceOverlay({ scene, body, result, center, layers, extent = 115, maximum, bodyScale = 75, avoid = [] }: { scene: Scene; body: Body; result: BodySolution; center: Vec; layers: Layers; extent?: number; maximum?: number; bodyScale?: number; avoid?: LabelBox[] }) {
  const maxForce = maximum ?? Math.max(1, ...result.forces.map(f => norm(f.vector))), scale = scene.view.forceScale || extent / maxForce
  const screenVector = (v: Vec, factor = scale): Vec => ({ x: v.x * factor, y: -v.y * factor })
  const [ex, ey] = axesFor(scene, body)
  const forceCenter = (f: BodySolution['forces'][number]) => f.point ? add(center, screenVector(sub(f.point, body.position), bodyScale)) : center
  const labelBoxes: LabelBox[] = [...avoid, { x: center.x - body.width * 40 - 8, y: center.y - body.height * 40 - 8, w: body.width * 80 + 16, h: body.height * 80 + 16 }]
  const placeLabel = (tip: Vec, text: string, height = 34, side = tip.x < center.x - 3 ? -1 : 1, directionText = false) => {
    const w = Math.max(30, text.length * 7.4, directionText ? 165 : 0)
    const x = side < 0 ? Math.min(tip.x - w - 12, center.x - body.width * 40 - w - 24) : Math.max(tip.x + 12, center.x + body.width * 40 + 24)
    let y = tip.y - 8
    for (let attempt = 0; attempt < 12 && labelBoxes.some(b => x < b.x + b.w && x + w > b.x && y - 13 < b.y + b.h && y + height > b.y); attempt++) y += height + 6
    labelBoxes.push({ x, y: y - 13, w, h: height + 13 })
    return { x, y }
  }
  // Reserve real-force labels before auxiliary components and resultants.
  const labelDirections: Vec[] = []
  const forceLabels = result.forces.map(f => {
    const parallel = labelDirections.filter(v => norm(v) > 1e-7 && norm(f.vector) > 1e-7 && (v.x * f.vector.x + v.y * f.vector.y) / (norm(v) * norm(f.vector)) > 0.98).length
    labelDirections.push(f.vector)
    const tip = add(forceCenter(f), screenVector(f.vector)), side = (f.vector.x < -1e-7 ? -1 : 1) * (parallel % 2 ? -1 : 1)
    const name = scene.view.labels[f.id] ?? f.label
    const text = `${layers.labels ? name : ''}${layers.labels && layers.values ? ' · ' : ''}${layers.values ? `${fmt(norm(f.vector), scene.view.precision)} N` : ''}`
    return { id: f.id, text, ...placeLabel(tip, text, layers.angles ? 24 : 14, side) }
  })
  const arrows = layers.forces ? result.forces : []
  return <g pointerEvents="none" fontFamily="Segoe UI, Arial, sans-serif">
    {layers.axes && <g>
      {[ex, ey].map((v, i) => <g key={i}><Arrow start={center} vector={screenVector(v, extent + 33)} color="#6d7771" dashed width={1.1} /><text x={center.x + v.x * (extent + 45)} y={center.y - v.y * (extent + 45) + 4} fontSize="14" fill="#555e58">{i === 0 ? 'x' : 'y'}</text></g>)}
    </g>}
    {layers.components && result.forces.map(f => {
      const fx = f.vector.x * ex.x + f.vector.y * ex.y, fy = f.vector.x * ey.x + f.vector.y * ey.y
      if (Math.abs(fx) < 1e-7 || Math.abs(fy) < 1e-7) return null
      const origin = forceCenter(f), vx = screenVector(mul(ex, fx)), vy = screenVector(mul(ey, fy)), tip = add(origin, screenVector(f.vector)), color = FORCE_COLORS[f.kind]
      const textX = `${scene.view.labels[f.id] ?? f.label}x${layers.values ? ` = ${fmt(fx, scene.view.precision)} N` : ''}`, textY = `${scene.view.labels[f.id] ?? f.label}y${layers.values ? ` = ${fmt(fy, scene.view.precision)} N` : ''}`
      const lx = placeLabel(add(origin, vx), textX, 13), ly = placeLabel(add(origin, vy), textY, 13)
      return <g key={`components:${f.id}`}>
        <Arrow start={origin} vector={vx} color={color} dashed width={1.3} /><Arrow start={origin} vector={vy} color={color} dashed width={1.3} />
        <path d={`M${origin.x + vx.x},${origin.y + vx.y} L${tip.x},${tip.y} L${origin.x + vy.x},${origin.y + vy.y}`} fill="none" stroke={color} strokeDasharray="3 5" strokeWidth="1" />
        <text x={lx.x} y={lx.y} fontSize="13" fill={color} paintOrder="stroke" stroke="white" strokeWidth="3">{textX}</text>
        <text x={ly.x} y={ly.y} fontSize="13" fill={color} paintOrder="stroke" stroke="white" strokeWidth="3">{textY}</text>
      </g>
    })}
    {arrows.map(f => {
      const vector = screenVector(f.vector), name = scene.view.labels[f.id] ?? f.label, color = FORCE_COLORS[f.kind]
      const { x, y, text } = forceLabels.find(l => l.id === f.id)!
      return <g key={f.id} data-force-id={f.id} data-fx={f.vector.x} data-fy={f.vector.y}>
        <Arrow start={forceCenter(f)} vector={vector} color={color} label={`${name}: ${fmt(norm(f.vector), scene.view.precision)} newtons`} />
        {(layers.labels || layers.values) && <><text x={x} y={y} fontSize="15" fontWeight="600" fill={color} paintOrder="stroke" stroke="white" strokeWidth="4">{text}</text>
          {layers.angles && <text x={x} y={y + 17} fontSize="12" fill={color} paintOrder="stroke" stroke="white" strokeWidth="3">θF = {fmt(angleOf(f.vector), 1)}°</text>}</>}
      </g>
    })}
    {layers.resultant && norm(result.net) > 1e-7 && (() => { const text = `ΣF${layers.values ? ` = ${fmt(norm(result.net), scene.view.precision)} N` : ''}`, label = placeLabel(add(center, screenVector(result.net)), text, 14); return <g><Arrow start={center} vector={screenVector(result.net)} color="#202d26" width={3} /><text x={label.x} y={label.y} fill="#202d26" fontSize="14" paintOrder="stroke" stroke="white" strokeWidth="3">{text}</text></g> })()}
    {layers.acceleration && norm(result.acceleration) > 1e-7 && <g>
      <Arrow start={{ x: center.x - 95, y: center.y + 95 }} vector={screenVector(result.acceleration, 30 / Math.max(1, norm(result.acceleration)))} color="#425c76" dashed />
      <text x={center.x - 150} y={center.y + 138} fontSize="13" fill="#425c76" paintOrder="stroke" stroke="white" strokeWidth="3">a{layers.values ? ` = ${fmt(norm(result.acceleration), scene.view.precision)} m/s²` : ''}</text>
    </g>}
    {layers.velocity && norm(body.velocity) > 1e-7 && <g><Arrow start={{ x: center.x + 100, y: center.y + 95 }} vector={screenVector(body.velocity, 30 / Math.max(1, norm(body.velocity)))} color="#506957" dashed /><text x={center.x + 80} y={center.y + 138} fontSize="13" fill="#506957" paintOrder="stroke" stroke="white" strokeWidth="3">v{layers.values ? ` = ${fmt(norm(body.velocity), scene.view.precision)} m/s` : ''}</text></g>}
    {layers.axes && body.surfaceId && <path d={`M${center.x + ex.x * 17},${center.y - ex.y * 17} l${ey.x * 10},${-ey.y * 10} l${-ex.x * 10},${ex.y * 10}`} fill="none" stroke="#6d7771" strokeWidth="1" />}
  </g>
}

export function BodyShape({ body, center, scale, selected = false, label = true }: { body: Body; center: Vec; scale: number; selected?: boolean; label?: boolean }) {
  return <g transform={`translate(${center.x} ${center.y}) rotate(${-body.angle})`}>
    {body.kind === 'point' ? <circle r={body.width * scale / 2} fill="#e2ebe5" stroke={selected ? '#22755d' : '#344c3f'} strokeWidth="2" /> : <rect x={-body.width * scale / 2} y={-body.height * scale / 2} width={body.width * scale} height={body.height * scale} rx="3" fill={selected ? '#e0eee6' : '#e8ede7'} stroke={selected ? '#22755d' : '#45584c'} strokeWidth="2" />}
    {label && <text textAnchor="middle" y="5" fill="#263b2e" fontFamily="Segoe UI, Arial, sans-serif" fontSize="14" fontWeight="600">{body.name}</text>}
  </g>
}
type DiagramProps = {
  scene: Scene; solution: Solution; camera: Camera; selection: string[]; layers: Layers; editor: boolean; tool: string
  svgRef: RefObject<SVGSVGElement | null>; trails: Record<string, Vec[]>
  onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => void; onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => void; onPointerUp: (e: ReactPointerEvent<SVGSVGElement>) => void
  onDrop: (e: React.DragEvent<SVGSVGElement>) => void; onWheel: (e: WheelEvent) => void
  marquee?: { a: Vec; b: Vec } | null; pendingPoints?: Vec[]
  hoverId?: string | null; draft?: { end: import('./model.ts').Endpoint; pulleys: import('./model.ts').PulleyPass[]; cursor: Vec } | null
  previewRope?: Rope; onDragOver?: (e: React.DragEvent<SVGSVGElement>) => void
  onDoubleClick?: (e: React.MouseEvent<SVGSVGElement>) => void; contactPreview?: string | null
}
function routePath(scene: Scene, rope: Rope, p: (v: Vec) => Vec, scale: number) {
  const geometry = routeGeometry(scene, rope)
  if (geometry.diagnostic) return [endpointPosition(scene, rope.ends[0]), ...pulleyPasses(rope).map(pass => { const f = scene.fixtures.find(f => f.id === pass.id); return f && fixturePosition(scene, f) }), endpointPosition(scene, rope.ends[1])].filter((v): v is Vec => !!v).map((v, i) => `${i ? 'L' : 'M'}${p(v).x},${p(v).y}`).join(' ')
  return geometry.segments.map((segment, i) => {
    const a = p(segment.start), b = p(segment.end), arc = geometry.arcs[i], end = arc && p(arc.end)
    return `${i ? '' : `M${a.x},${a.y}`} L${b.x},${b.y}${arc ? ` A${arc.radius * scale},${arc.radius * scale} 0 ${arc.sweep > Math.PI ? 1 : 0} ${arc.wrap === 1 ? 0 : 1} ${end!.x},${end!.y}` : ''}`
  }).join(' ')
}
export default function SceneDiagram(props: DiagramProps) {
  const { scene, solution, camera, selection, layers, editor, tool, svgRef, trails, onWheel } = props
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    // React's wheel listener is passive; cancel page scrolling on the canvas itself.
    const wheel = (event: WheelEvent) => { event.preventDefault(); onWheel(event) }
    svg.addEventListener('wheel', wheel, { passive: false })
    return () => svg.removeEventListener('wheel', wheel)
  }, [svgRef, onWheel])
  const scale = PIXELS_PER_METRE * camera.zoom, p = (v: Vec) => toScreen(v, camera), patternId = useId().replace(/:/g, '')
  const avoid: LabelBox[] = scene.fixtures.flatMap(f => {
    const c = p(fixturePosition(scene, f)), radius = f.kind.includes('pulley') ? (f.radius ?? PULLEY_RADIUS) * scale : 12, label = f.kind === 'mobile-pulley' ? 'Móvil' : f.kind === 'handle' ? 'Tirar' : ''
    return [{ x: c.x - radius - 5, y: c.y - radius - 5, w: radius * 2 + 10, h: radius * 2 + 10 }, ...(layers.labels && label ? [{ x: c.x - label.length * 3.7 - 5, y: c.y + (f.radius ?? PULLEY_RADIUS) * scale + 4, w: label.length * 7.4 + 10, h: 19 }] : [])]
  })
  const maximum = Math.max(1, ...Object.values(solution.bodies).flatMap(b => b.forces.map(f => norm(f.vector))))
  return <svg ref={svgRef} data-tool={tool} className={`dcl-canvas tool-${tool}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="application" aria-label="Lienzo de sistemas físicos. Arrastra elementos o usa el inspector para editar. Shift permite selección múltiple." tabIndex={0}
    onPointerDown={props.onPointerDown} onPointerMove={props.onPointerMove} onPointerUp={props.onPointerUp} onPointerCancel={props.onPointerUp} onDoubleClick={props.onDoubleClick} onDragOver={e => { if (editor) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; props.onDragOver?.(e) } }} onDrop={props.onDrop}>
    <defs><pattern id={patternId} width={scale / 2} height={scale / 2} patternUnits="userSpaceOnUse" x={p({ x: 0, y: 0 }).x} y={p({ x: 0, y: 0 }).y}><circle cx="1" cy="1" r="1" fill="#d7ded8" /></pattern></defs>
    <rect width={WIDTH} height={HEIGHT} fill="white" />
    {scene.view.grid && <rect width={WIDTH} height={HEIGHT} fill={`url(#${patternId})`} data-editor="grid" pointerEvents="none" />}
    {layers.trails && Object.entries(trails).map(([id, points]) => <polyline key={id} points={points.map(v => `${p(v).x},${p(v).y}`).join(' ')} fill="none" stroke="#6c8172" strokeWidth="1.5" strokeDasharray="2 4" />)}
    {scene.surfaces.map(s => {
      const a = p(s.origin), b = p(add(s.origin, mul(tangent(s), s.length))), selected = selection.includes(s.id), bottom = { x: b.x, y: a.y }
      return <g key={s.id} data-object-id={s.id} aria-label={`${s.name}, ${s.angle} grados`}>
        {Math.abs(s.angle) > 0.1 && <path d={`M${a.x} ${a.y} L${b.x} ${b.y} L${bottom.x} ${bottom.y} Z`} fill="#f3f1eb" stroke="#b5b9b0" strokeWidth="1" />}
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={selected || props.contactPreview === s.id ? '#22755d' : '#6b716a'} strokeWidth={selected || props.contactPreview === s.id ? 4 : 3} />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="22" />
        {layers.labels && <text x={(a.x + b.x) / 2} y={Math.max(a.y, b.y) + 32} fill="#576052" fontSize="14" fontFamily="Segoe UI, Arial, sans-serif" textAnchor="middle">{s.name}{layers.values ? ` · μs ${s.muS} / μk ${s.muK}` : ''}</text>}
        {layers.angles && <AngleArc center={a} to={s.angle} radius={Math.min(55, s.length * scale / 4)} label={`${fmt(s.angle, 1)}°`} />}
        {editor && selected && <g data-editor="handles">
          <circle cx={b.x} cy={b.y} r="8" fill="white" stroke="#22755d" strokeWidth="2" data-handle="surface" data-object-id={s.id} aria-label="Handle de ángulo y longitud" />
          <circle cx={a.x} cy={a.y} r="5" fill="#22755d" />
        </g>}
      </g>
    })}
    {scene.ropes.map(r => {
      const d = routePath(scene, r, p, scale), selected = selection.includes(r.id), g = routeGeometry(scene, r)
      return <g key={r.id} data-object-id={r.id} aria-label={r.name}><path d={d} fill="none" stroke={selected ? '#6750a1' : '#827191'} strokeWidth="2.5" /><path d={d} fill="none" stroke="transparent" strokeWidth="18" />
        {editor && selected && <g data-editor="rope-handles">{g.segments.map((s, index) => { const c = p(mul(add(s.start, s.end), 0.5)); return <g key={index} data-object-id={r.id} data-handle={`rope-insert:${index}`}><circle cx={c.x} cy={c.y} r="9" fill="white" stroke="#6750a1" /><text x={c.x} y={c.y + 4} textAnchor="middle" fontSize="14" fill="#6750a1">+</text></g> })}</g>}
      </g>
    })}
    {props.previewRope && <path data-editor="rope-preview" d={routePath(scene, props.previewRope, p, scale)} stroke="#6750a1" strokeWidth="3" strokeDasharray="7 5" fill="none" pointerEvents="none" />}
    {props.draft && (() => { const temporary: Scene = { ...scene, fixtures: [...scene.fixtures, { id: '__preview', name: 'Vista previa', kind: 'handle', position: props.draft.cursor }] }; const rope: Rope = { id: '__draft', name: 'Vista previa', ends: [props.draft.end, { kind: 'handle', id: '__preview' }], pulleys: props.draft.pulleys, length: 0 }; return <path data-editor="rope-preview" d={routePath(temporary, rope, p, scale)} stroke="#6750a1" strokeWidth="2.5" strokeDasharray="7 5" fill="none" pointerEvents="none" /> })()}
    {scene.fixtures.map(f => {
      const c = p(fixturePosition(scene, f)), selected = selection.includes(f.id), mobile = f.kind === 'mobile-pulley', radius = (f.radius ?? PULLEY_RADIUS) * scale, highlighted = props.hoverId === f.id
      return <g key={f.id} data-object-id={f.id} aria-label={f.name}>
        {f.kind === 'pulley' && <path d={`M${c.x - 19},${c.y - radius - 18} h38 M${c.x},${c.y - radius - 18} v18`} stroke="#656d64" strokeWidth="2" fill="none" />}
        {mobile && f.attachment && <line x1={c.x} y1={c.y} x2={p(scene.bodies.find(b => b.id === f.attachment!.bodyId)!.position).x} y2={p(scene.bodies.find(b => b.id === f.attachment!.bodyId)!.position).y} stroke="#566359" strokeWidth="3" />}
        {f.kind === 'pulley' || mobile ? <><circle cx={c.x} cy={c.y} r={radius} fill={mobile ? '#e9e4f2' : '#f4f1f8'} stroke={selected || highlighted ? '#6750a1' : '#827191'} strokeWidth={highlighted ? 4 : 2} /><circle cx={c.x} cy={c.y} r="5" fill="#827191" data-axle-id={f.id} /></> : f.kind === 'handle' ? <g><circle cx={c.x} cy={c.y} r="11" fill="#e6eef6" stroke="#425c76" strokeWidth="2" /><path d={`M${c.x - 4},${c.y} h8 M${c.x},${c.y - 4} v8`} stroke="#425c76" /></g> : <path d={`M${c.x},${c.y - 10} l10,20 h-20 Z`} fill="#eceee8" stroke="#626d60" strokeWidth="2" />}
        {layers.labels && <text x={c.x} y={c.y + radius + 18} textAnchor="middle" fontSize="13" fill="#5c4b77">{mobile ? 'Móvil' : f.kind === 'handle' ? 'Tirar' : ''}</text>}
        {highlighted && <text data-editor="hint" x={c.x + radius + 12} y={c.y - 8} fontSize="13" fill="#6750a1" paintOrder="stroke" stroke="white" strokeWidth="3">{tool === 'rope' ? 'Pasar por la garganta' : 'Enganchar al eje'}</text>}
        {editor && tool === 'rope' && <circle tabIndex={0} role="button" aria-label={`Conectar ${f.name}`} data-port-id={f.id} data-port-kind={f.kind} data-editor="port" cx={c.x} cy={c.y} r={f.kind.includes('pulley') ? radius + 12 : 18} fill="transparent" stroke={highlighted ? '#6750a1' : 'transparent'} strokeWidth="2" />}
      </g>
    })}
    {scene.bodies.map(b => {
      const c = p(b.position), selected = selection.includes(b.id)
      return <g key={b.id}>
        <g data-object-id={b.id} aria-label={`${b.name}, ${b.mass} kilogramos`}><BodyShape body={b} center={c} scale={scale} selected={selected} />
          {editor && selected && (() => { const t = direction(b.angle), n = direction(b.angle + 90), size = p(add(b.position, add(mul(t, b.width / 2), mul(n, -b.height / 2)))), rotate = p(add(b.position, mul(n, b.height / 2 + 28 / scale))); return <g data-editor="handles"><circle cx={size.x} cy={size.y} r="6" fill="white" stroke="#22755d" data-handle="body-size" data-object-id={b.id} />
            {!b.surfaceId && <circle cx={rotate.x} cy={rotate.y} r="6" fill="white" stroke="#22755d" data-handle="body-angle" data-object-id={b.id} />}</g> })()}
        </g>
        {(layers.labels || !editor) && <text x={c.x} y={c.y + b.height * scale / 2 + 20} fontSize="13" fill="#4c6253" textAnchor="middle" pointerEvents="none">{fmt(b.mass, scene.view.precision)} kg</text>}
        {solution.bodies[b.id] && <ForceOverlay scene={scene} body={b} result={solution.bodies[b.id]} center={c} layers={layers} extent={85 * Math.min(1.3, camera.zoom)} maximum={maximum} bodyScale={scale} avoid={avoid} />}
        {editor && selected && tool !== 'rope' && b.forces.map(f => {
          const scaleF = scene.view.forceScale || 85 * Math.min(1.3, camera.zoom) / maximum
          const v = { x: f.magnitude * Math.cos(f.angle * Math.PI / 180) * scaleF, y: -f.magnitude * Math.sin(f.angle * Math.PI / 180) * scaleF }
          return <circle key={f.id} data-editor="handle" data-object-id={b.id} data-handle={`force:${f.id}`} cx={c.x + v.x} cy={c.y + v.y} r="6" fill="white" stroke="#23775f" strokeWidth="2" data-force-scale={scaleF} />
        })}
        {editor && tool === 'rope' && <circle tabIndex={0} role="button" aria-label={`Conectar ${b.name}`} data-port-id={b.id} data-port-kind="body" data-editor="port" cx={c.x} cy={c.y} r={Math.max(18, b.width * scale / 2 + 8)} fill="transparent" stroke={props.hoverId === b.id ? '#6750a1' : 'transparent'} strokeWidth="2" />}
      </g>
    })}
    {layers.annotations && scene.annotations.map(a => {
      const points = a.points.map(p), selected = selection.includes(a.id)
      return <g key={a.id} data-object-id={a.id} opacity="0.95">
        {a.kind === 'vector' && <><Arrow start={points[0]} vector={sub(points[1], points[0])} color="#6c7279" dashed /><line x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y} stroke="transparent" strokeWidth="20" /><text x={points[1].x + 10} y={points[1].y - 8} fontSize="14" fill="#515961">{a.name} (anotación)</text></>}
        {a.kind === 'text' && <text x={points[0].x} y={points[0].y} fontSize="17" fill="#515961">{a.name}</text>}
        {a.kind === 'angle' && (() => {
          const first = a.lineIds ? lineVector(scene, a.lineIds[0]) : sub(a.points[1], a.points[0]), second = a.lineIds ? lineVector(scene, a.lineIds[1]) : sub(a.points[2], a.points[0])
          if (!first || !second) return null
          const angle = annotationAngle(scene, a.points, a.lineIds), from = angleOf(first), directed = ((angleOf(second) - from + 540) % 360) - 180
          return <g><path d={`M${points[0].x + first.x * 60},${points[0].y - first.y * 60} L${points[0].x},${points[0].y} L${points[0].x + second.x * 60},${points[0].y - second.y * 60}`} fill="none" stroke="#7a6950" strokeWidth="1" /><AngleArc center={points[0]} from={from} to={from + directed} label={`${fmt(angle, 1)}°`} /></g>
        })()}
        {editor && selected && <circle cx={points[0].x} cy={points[0].y} r="5" fill="#22755d" data-editor="selection" />}
      </g>
    })}
    {props.pendingPoints?.map((v, i) => <circle key={i} cx={p(v).x} cy={p(v).y} r="5" fill="#7a6950" pointerEvents="none" data-editor="pending" />)}
    {editor && scene.ropes.filter(r => selection.includes(r.id)).map(r => <g key={`ends:${r.id}`} data-editor="rope-handles">{r.ends.map((end, index) => { const position = endpointPosition(scene, end); return position && <circle key={index} cx={p(position).x} cy={p(position).y} r="9" fill="white" stroke="#6750a1" strokeWidth="2" data-object-id={r.id} data-handle={`rope-end:${index}`} /> })}</g>)}
    {props.marquee && <rect data-editor="marquee" x={Math.min(props.marquee.a.x, props.marquee.b.x)} y={Math.min(props.marquee.a.y, props.marquee.b.y)} width={Math.abs(props.marquee.b.x - props.marquee.a.x)} height={Math.abs(props.marquee.b.y - props.marquee.a.y)} fill="#22755d15" stroke="#22755d" strokeDasharray="4 3" pointerEvents="none" />}
    <text x="22" y={HEIGHT - 18} fontSize="12" fill="#626c62" fontFamily="Segoe UI, Arial, sans-serif">{fmt(1, 0)} m = {fmt(scale, 0)} px · coordenadas SI</text>
    {!scene.bodies.length && !scene.surfaces.length && <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" fontSize="20" fill="#646f65" pointerEvents="none">Arrastra una superficie y un cuerpo para comenzar</text>}
  </svg>
}
export function FreeBodyDiagram({ scene, body, result, layers, svgRef, maximum }: { scene: Scene; body: Body; result: BodySolution; layers: Layers; svgRef?: RefObject<SVGSVGElement | null>; maximum?: number }) {
  const mobiles = scene.fixtures.filter(f => f.attachment?.bodyId === body.id)
  return <svg ref={svgRef} className="dcl-isolated" viewBox="0 0 500 340" role="img" aria-label={`Diagrama de cuerpo libre de ${body.name}`}>
    <rect width="500" height="340" fill="white" />
    <text x="20" y="28" fontSize="17" fontFamily="Segoe UI, Arial, sans-serif" fill="#27392e" fontWeight="600">{body.name}{mobiles.length ? ' + poleas ideales' : ''}{layers.values ? ` · ${fmt(body.mass, scene.view.precision)} kg` : ''}</text>
    <BodyShape body={body} center={{ x: 250, y: 168 }} scale={75} label={false} />
    {mobiles.map(f => { const c = sub(fixturePosition(scene, f), body.position), x = 250 + c.x * 75, y = 168 - c.y * 75; return <g key={f.id}><line x1={x} y1={y} x2="250" y2="168" stroke="#566359" strokeWidth="2" /><circle cx={x} cy={y} r={(f.radius ?? PULLEY_RADIUS) * 75} fill="#e9e4f2" stroke="#827191" /><circle cx={x} cy={y} r="3" fill="#827191" /></g> })}
    <ForceOverlay scene={scene} body={body} result={result} center={{ x: 250, y: 168 }} layers={layers} extent={96} maximum={maximum} avoid={[{ x: 15, y: 7, w: 470, h: 28 }, ...mobiles.map(f => { const c = sub(fixturePosition(scene, f), body.position), r = (f.radius ?? PULLEY_RADIUS) * 75; return { x: 250 + c.x * 75 - r - 5, y: 168 - c.y * 75 - r - 5, w: r * 2 + 10, h: r * 2 + 10 } })]} />
    {layers.angles && scene.view.axes === 'local' && body.surfaceId && <AngleArc center={{ x: 250, y: 168 }} from={scene.surfaces.find(s => s.id === body.surfaceId)!.angle - 90} to={-90} radius={42} label="θ" color="#a23b35" />}
    {layers.angles && body.surfaceId && <AngleArc center={{ x: 53, y: 280 }} to={scene.surfaces.find(s => s.id === body.surfaceId)!.angle} radius={28} label={`θ = ${fmt(scene.surfaces.find(s => s.id === body.surfaceId)!.angle, 1)}°`} />}
    <text className="dcl-svg-note" x="20" y="320" fontSize="11" fill="#5b675e" fontFamily="Segoe UI, Arial, sans-serif"><tspan x="20">Discontinuas: componentes y cinemática; no son fuerzas adicionales.</tspan><tspan x="20" dy="14">θF se mide desde +X mundial, también con ejes locales.</tspan></text>
  </svg>
}

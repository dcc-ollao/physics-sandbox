import { G, KM_S, physicalRadius, type Body, type Snapshot } from './gravityPhysics'

export type Camera = { x: number; y: number; span: number }
export type Point = { x: number; y: number }
export type TrailPoint = Point & { time: number }
export type ViewOptions = { field: 'off' | 'vectors' | 'potential' | 'both'; trails: boolean; vectors: boolean; labels: boolean; grid: boolean; selected: string; trailDays: number }
export const VELOCITY_SCALE = 18 // Screen pixels per km/s, compressed logarithmically below.
const fieldCanvases = new WeakMap<CanvasRenderingContext2D, HTMLCanvasElement>()

export function getTransform(width: number, height: number, camera: Camera) {
  const scale = Math.min(width, height) / (camera.span * 2)
  return {
    scale,
    project: (x: number, y: number) => ({ x: width / 2 + (x - camera.x) * scale, y: height / 2 - (y - camera.y) * scale }),
    unproject: (x: number, y: number) => ({ x: camera.x + (x - width / 2) / scale, y: camera.y - (y - height / 2) / scale }),
  }
}

export function velocityTip(body: Body, point: Point) {
  const speed = Math.hypot(body.vx, body.vy)
  const length = Math.min(180, Math.log1p(speed / KM_S / 10) * VELOCITY_SCALE * 2.5)
  return speed > 0 ? { x: point.x + body.vx / speed * length, y: point.y - body.vy / speed * length } : { x: point.x + 22, y: point.y }
}

export function velocityFromTip(dx: number, dy: number) {
  const length = Math.min(180, Math.hypot(dx, dy))
  const speed = Math.expm1(length / (VELOCITY_SCALE * 2.5)) * 10 * KM_S
  return length > 2 ? { vx: dx / Math.hypot(dx, dy) * speed, vy: -dy / Math.hypot(dx, dy) * speed } : { vx: 0, vy: 0 }
}

export function fitCamera(bodies: Body[]): Camera {
  const minX = Math.min(...bodies.map(b => b.x)), maxX = Math.max(...bodies.map(b => b.x))
  const minY = Math.min(...bodies.map(b => b.y)), maxY = Math.max(...bodies.map(b => b.y))
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, span: Math.max(0.02, (maxX - minX) * 0.82, (maxY - minY) * 0.82) }
}

function arrow(ctx: CanvasRenderingContext2D, from: Point, to: Point, head = 5) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y)
  ctx.moveTo(to.x - head * Math.cos(angle - 0.5), to.y - head * Math.sin(angle - 0.5)); ctx.lineTo(to.x, to.y)
  ctx.lineTo(to.x - head * Math.cos(angle + 0.5), to.y - head * Math.sin(angle + 0.5)); ctx.stroke()
}

function fieldLayer(ctx: CanvasRenderingContext2D, width: number, height: number, camera: Camera, bodies: Body[], mode: ViewOptions['field']) {
  const { project, unproject } = getTransform(width, height, camera)
  const total = bodies.reduce((sum, b) => sum + b.mass, 0)
  const reference = G * total / camera.span
  if (mode === 'potential' || mode === 'both') {
    // Sample in screen space so contours stay smooth at every zoom and viewport.
    const gap = 3, cols = Math.ceil(width / gap) + 1, rows = Math.ceil(height / gap) + 1
    const sources = bodies.map(b => ({ x: b.x, y: b.y, strength: G * b.mass, radius: physicalRadius(b) }))
    const values = new Float64Array(cols * rows)
    let fieldCanvas = fieldCanvases.get(ctx)
    if (!fieldCanvas) { fieldCanvas = document.createElement('canvas'); fieldCanvases.set(ctx, fieldCanvas) }
    if (fieldCanvas.width !== cols) fieldCanvas.width = cols
    if (fieldCanvas.height !== rows) fieldCanvas.height = rows
    const fieldContext = fieldCanvas.getContext('2d')
    const pixels = fieldContext?.createImageData(cols, rows)
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const world = unproject(col * gap, row * gap)
      let phi = 0
      for (const source of sources) {
        const dx = world.x - source.x, dy = world.y - source.y
        phi += source.strength / Math.max(Math.sqrt(dx * dx + dy * dy), source.radius, 1e-12)
      }
      const value = Math.log1p(phi / reference)
      values[row * cols + col] = value
      const alpha = Math.min(0.22, Math.max(0, (value - 0.3) * 0.12))
      if (pixels) {
        const index = (row * cols + col) * 4
        pixels.data[index] = 90; pixels.data[index + 1] = 158; pixels.data[index + 2] = 182; pixels.data[index + 3] = Math.round(alpha * 255)
      }
    }
    if (fieldContext && pixels) { fieldContext.putImageData(pixels, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(fieldCanvas, -gap / 2, -gap / 2, cols * gap, rows * gap) }
    // Marching squares of the total Newtonian potential (not per-body rings).
    ctx.strokeStyle = 'rgba(144,194,209,0.22)'; ctx.lineWidth = 0.7
    for (const level of [0.55, 0.7, 0.85, 1, 1.2, 1.45, 1.8, 2.2, 2.8]) {
      ctx.beginPath()
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const topLeft = values[r * cols + c], topRight = values[r * cols + c + 1]
        const bottomRight = values[(r + 1) * cols + c + 1], bottomLeft = values[(r + 1) * cols + c]
        const mask = (topLeft > level ? 1 : 0) | (topRight > level ? 2 : 0) | (bottomRight > level ? 4 : 0) | (bottomLeft > level ? 8 : 0)
        // Most cells contain no contour; avoid allocating vertices for them.
        if (mask === 0 || mask === 15) continue
        const vertices = [
          { x: c * gap, y: r * gap, v: topLeft },
          { x: (c + 1) * gap, y: r * gap, v: topRight },
          { x: (c + 1) * gap, y: (r + 1) * gap, v: bottomRight },
          { x: c * gap, y: (r + 1) * gap, v: bottomLeft },
        ]
        const edges: Point[] = []
        for (let i = 0; i < 4; i++) {
          const a = vertices[i], b = vertices[(i + 1) % 4]
          if ((a.v > level) !== (b.v > level)) {
            const t = (level - a.v) / (b.v - a.v)
            edges.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
          }
        }
        for (let i = 0; i + 1 < edges.length; i += 2) { ctx.moveTo(edges[i].x, edges[i].y); ctx.lineTo(edges[i + 1].x, edges[i + 1].y) }
      }
      ctx.stroke()
    }
  }
  if (mode === 'vectors' || mode === 'both') {
    const gap = width < 500 ? 42 : 48
    for (let y = gap / 2; y < height; y += gap) for (let x = gap / 2; x < width; x += gap) {
      const world = unproject(x, y)
      let ax = 0, ay = 0
      for (const b of bodies) {
        const dx = b.x - world.x, dy = b.y - world.y, r = Math.max(Math.hypot(dx, dy), physicalRadius(b), 1e-12)
        ax += G * b.mass * dx / r ** 3; ay += G * b.mass * dy / r ** 3
      }
      const magnitude = Math.hypot(ax, ay)
      if (magnitude < 1e-20 || bodies.some(b => { const p = project(b.x, b.y); return Math.hypot(p.x - x, p.y - y) < 23 })) continue
      const strength = Math.log1p(magnitude / (reference / camera.span))
      const length = Math.min(22, 5 + strength * 7)
      ctx.strokeStyle = `rgba(133,197,201,${Math.min(0.55, 0.12 + strength * 0.15)})`; ctx.lineWidth = 0.85
      arrow(ctx, { x: x - ax / magnitude * length / 2, y: y + ay / magnitude * length / 2 }, { x: x + ax / magnitude * length / 2, y: y - ay / magnitude * length / 2 }, 3)
    }
  }
}

export function drawGravity(ctx: CanvasRenderingContext2D, width: number, height: number, camera: Camera, snapshot: Snapshot, options: ViewOptions, trails: Map<string, TrailPoint[]>) {
  const { scale, project } = getTransform(width, height, camera)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#0a121a'; ctx.fillRect(0, 0, width, height)
  // Fixed, deterministic star background; no animated randomness or allocations.
  for (let i = 0; i < 100; i++) {
    const x = ((i * 73.791 + 11) % 100) / 100 * width, y = ((i * 31.173 + 3) % 100) / 100 * height
    ctx.fillStyle = i % 7 === 0 ? '#71828e' : '#3b4a56'
    ctx.fillRect(x, y, i % 7 === 0 ? 1.5 : 1, i % 7 === 0 ? 1.5 : 1)
  }
  if (options.grid) {
    const unit = 10 ** Math.floor(Math.log10(camera.span / 2)), step = unit * (camera.span / unit > 6 ? 2 : 1)
    const bounds = getTransform(width, height, camera)
    const low = bounds.unproject(0, height), high = bounds.unproject(width, 0)
    ctx.strokeStyle = '#21303b'; ctx.lineWidth = 0.6; ctx.beginPath()
    for (let x = Math.ceil(low.x / step) * step; x < high.x; x += step) { const p = project(x, 0); ctx.moveTo(p.x, 0); ctx.lineTo(p.x, height) }
    for (let y = Math.ceil(low.y / step) * step; y < high.y; y += step) { const p = project(0, y); ctx.moveTo(0, p.y); ctx.lineTo(width, p.y) }
    ctx.stroke()
  }
  if (options.field !== 'off') fieldLayer(ctx, width, height, camera, snapshot.bodies, options.field)
  if (options.trails) for (const b of snapshot.bodies) {
    const points = (trails.get(b.id) ?? []).filter(p => snapshot.time - p.time <= options.trailDays)
    if (points.length < 2) continue
    ctx.strokeStyle = b.color; ctx.lineWidth = 1.5
    const chunks = 6
    for (let chunk = 0; chunk < chunks; chunk++) {
      const start = Math.floor(chunk * (points.length - 1) / chunks), end = Math.floor((chunk + 1) * (points.length - 1) / chunks)
      ctx.globalAlpha = 0.13 + chunk / chunks * 0.6; ctx.beginPath()
      for (let i = start; i <= end; i++) { const p = project(points[i].x, points[i].y); if (i === start) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y) }
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  const com = project(snapshot.diagnostics.com.x, snapshot.diagnostics.com.y)
  ctx.strokeStyle = '#89a198'; ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(com.x - 5, com.y); ctx.lineTo(com.x + 5, com.y); ctx.moveTo(com.x, com.y - 5); ctx.lineTo(com.x, com.y + 5); ctx.stroke()
  for (const b of snapshot.bodies) {
    const p = project(b.x, b.y), physical = physicalRadius(b) * scale
    const radius = Math.max(b.kind === 'black-hole' ? 7 : 6, Math.min(60, physical))
    if (p.x < -100 || p.y < -100 || p.x > width + 100 || p.y > height + 100) continue
    if (options.vectors || options.selected === b.id) {
      const tip = velocityTip(b, p)
      ctx.strokeStyle = b.color; ctx.lineWidth = 1.1; ctx.globalAlpha = 0.7; arrow(ctx, p, tip)
      if (options.selected === b.id) {
        ctx.globalAlpha = 1; ctx.fillStyle = '#0a121a'; ctx.beginPath(); ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    const glow = ctx.createRadialGradient(p.x, p.y, radius * 0.2, p.x, p.y, radius * 4)
    glow.addColorStop(0, `${b.color}55`); glow.addColorStop(1, `${b.color}00`)
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, radius * 4, 0, Math.PI * 2); ctx.fill()
    if (b.kind === 'black-hole') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-0.4 + snapshot.time * b.spin * Math.PI / 180)
      ctx.strokeStyle = b.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, radius * 2, radius * 0.65, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.restore(); ctx.fillStyle = '#020406'; ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = `${b.color}cc`; ctx.lineWidth = 1.4; ctx.stroke()
    } else {
      const surface = ctx.createRadialGradient(p.x - radius * 0.25, p.y - radius * 0.25, 0, p.x, p.y, radius)
      surface.addColorStop(0, '#fff8e8'); surface.addColorStop(0.4, b.color); surface.addColorStop(1, `${b.color}88`)
      ctx.fillStyle = surface; ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fill()
      const angle = snapshot.time * b.spin * Math.PI / 180
      ctx.fillStyle = '#13202e66'; ctx.beginPath(); ctx.arc(p.x + Math.cos(angle) * radius * 0.55, p.y + Math.sin(angle) * radius * 0.35, radius * 0.18, 0, Math.PI * 2); ctx.fill()
    }
    if (options.selected === b.id) {
      ctx.strokeStyle = `${b.color}aa`; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(p.x, p.y, radius + 7, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
    }
    if (options.labels) {
      ctx.font = '12px Segoe UI, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#e1e9ee'
      ctx.fillText(b.name.length > 22 ? `${b.name.slice(0, 22)}…` : b.name, p.x + radius + 12, p.y - 4)
      ctx.font = '10px Consolas, monospace'; ctx.fillStyle = b.color
      ctx.fillText(`${Number(b.mass.toPrecision(4))} M☉`, p.x + radius + 12, p.y + 12)
    }
  }
  // A transient expanding ring at the calculated contact location.
  for (const e of snapshot.events) {
    const age = snapshot.time - e.time
    if (age < 0 || age > 10) continue
    const p = project(e.x, e.y)
    ctx.strokeStyle = `rgba(255,216,169,${(1 - age / 10) * 0.7})`; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.arc(p.x, p.y, 12 + age * 4, 0, Math.PI * 2); ctx.stroke()
  }
  const barAu = 10 ** Math.floor(Math.log10(90 / scale)), barPx = barAu * scale
  ctx.strokeStyle = '#a4b8c2'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(24, height - 27); ctx.lineTo(24 + barPx, height - 27); ctx.moveTo(24, height - 31); ctx.lineTo(24, height - 23); ctx.moveTo(24 + barPx, height - 31); ctx.lineTo(24 + barPx, height - 23); ctx.stroke()
  ctx.fillStyle = '#afc0c9'; ctx.textAlign = 'left'; ctx.font = '11px Consolas, monospace'; ctx.fillText(`${barAu.toLocaleString('es-CL', { maximumFractionDigits: 8 })} UA`, 24, height - 38)
}

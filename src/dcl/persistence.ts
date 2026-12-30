import { pulleyPasses } from './model.ts'
import type { Scene } from './model.ts'

export const STORAGE_KEY = 'physics-simulator:dcl:scenes:v1'
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e8
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200
const vec = (v: unknown) => obj(v) && num(v.x) && num(v.y)
const arr = (v: unknown): v is unknown[] => Array.isArray(v) && v.length <= 100
export function parseScene(json: string): Scene {
  if (json.length > 1_000_000) throw new Error('El archivo supera el tamaño admitido (1 MB).')
  const s: unknown = JSON.parse(json)
  if (!obj(s) || (s.version !== 1 && s.version !== 2) || !str(s.name) || !num(s.gravity) || s.gravity < 0 || !arr(s.bodies) || !arr(s.surfaces) || !arr(s.fixtures) || !arr(s.ropes) || !arr(s.annotations) || !obj(s.view)) throw new Error('Escena inválida. Se requiere el formato DCL versión 1 o 2.')
  const ids = new Set<string>()
  const id = (o: Record<string, unknown>) => { if (!str(o.id) || ids.has(o.id) || !str(o.name)) return false; ids.add(o.id); return true }
  for (const b of s.bodies) {
    if (!obj(b) || !id(b) || !['block', 'point'].includes(String(b.kind)) || !num(b.mass) || b.mass <= 0 || !vec(b.position) || !vec(b.velocity) || !num(b.width) || b.width <= 0 || !num(b.height) || b.height <= 0 || !num(b.angle) || (b.surfaceId !== undefined && !str(b.surfaceId)) || !arr(b.forces)) throw new Error('Cuerpo inválido: revisa masa, dimensiones, posición y velocidad.')
    for (const f of b.forces) {
      if (!obj(f) || !str(f.id) || ids.has(f.id) || !str(f.label) || !num(f.magnitude) || f.magnitude < 0 || !num(f.angle)) throw new Error('Fuerza aplicada inválida.')
      ids.add(f.id)
    }
  }
  for (const p of s.surfaces) if (!obj(p) || !id(p) || !vec(p.origin) || !num(p.length) || p.length <= 0 || !num(p.angle) || Math.abs(p.angle) > 80 || !num(p.muS) || !num(p.muK) || p.muK < 0 || p.muS < p.muK) throw new Error('Superficie inválida: debe cumplir 0 ≤ μk ≤ μs y |θ| ≤ 80°.')
  for (const f of s.fixtures) if (!obj(f) || !id(f) || !['anchor', 'pulley', 'mobile-pulley', 'handle'].includes(String(f.kind)) || !vec(f.position) || (f.radius !== undefined && (!num(f.radius) || f.radius <= 0 || f.radius > 5)) || (f.velocity !== undefined && !vec(f.velocity)) || (f.attachment !== undefined && (!obj(f.attachment) || !str(f.attachment.bodyId) || !vec(f.attachment.offset)))) throw new Error('Soporte inválido.')
  for (const r of s.ropes) if (!obj(r) || !id(r) || !arr(r.ends) || r.ends.length !== 2 || !r.ends.every(e => obj(e) && ['body', 'anchor', 'handle'].includes(String(e.kind)) && str(e.id)) || !num(r.length) || r.length <= 0 || (r.pulleyId !== undefined && !str(r.pulleyId)) || (r.pulleys !== undefined && (!arr(r.pulleys) || !r.pulleys.every(p => obj(p) && str(p.id) && (p.wrap === 1 || p.wrap === -1))))) throw new Error('Cuerda inválida: revisa sus extremos y longitud.')
  for (const a of s.annotations) if (!obj(a) || !id(a) || !['vector', 'text', 'angle'].includes(String(a.kind)) || !arr(a.points) || !a.points.every(vec) || a.points.length < (a.kind === 'vector' ? 2 : a.kind === 'angle' ? 3 : 1) || (a.lineIds !== undefined && (!arr(a.lineIds) || a.lineIds.length !== 2 || !a.lineIds.every(str)))) throw new Error('Anotación inválida.')
  const v = s.view
  if (!obj(v.layers) || !['forces', 'components', 'resultant', 'velocity', 'acceleration', 'axes', 'angles', 'labels', 'values', 'annotations', 'trails'].every(k => typeof (v.layers as Record<string, unknown>)[k] === 'boolean') || !['world', 'local'].includes(String(v.axes)) || typeof v.grid !== 'boolean' || typeof v.snap !== 'boolean' || !num(v.angleSnap) || v.angleSnap < 0 || v.angleSnap > 90 || !num(v.precision) || !Number.isInteger(v.precision) || v.precision < 0 || v.precision > 5 || !num(v.forceScale) || v.forceScale < 0 || !obj(v.labels) || !Object.values(v.labels).every(str)) throw new Error('Preferencias visuales inválidas.')
  const scene = s as unknown as Scene
  scene.version = 2
  scene.ropes = scene.ropes.map(r => { const { pulleyId: legacy, ...rest } = r; return { ...rest, pulleys: r.pulleys ?? (legacy ? [{ id: legacy, wrap: -1 as const }] : []) } })
  for (const f of scene.fixtures) if (f.attachment && (f.kind !== 'mobile-pulley' || !scene.bodies.some(b => b.id === f.attachment!.bodyId))) throw new Error('La fijación de la polea referencia una carga inexistente.')
  for (const b of scene.bodies) if (b.surfaceId && !scene.surfaces.some(p => p.id === b.surfaceId)) throw new Error('Contacto con una superficie inexistente.')
  for (const r of scene.ropes) {
    if (r.ends[0].id === r.ends[1].id || r.ends.some(e => e.kind === 'body' ? !scene.bodies.some(b => b.id === e.id) : !scene.fixtures.some(f => f.id === e.id && f.kind === e.kind)) || pulleyPasses(r).some(p => !scene.fixtures.some(f => f.id === p.id && ['pulley', 'mobile-pulley'].includes(f.kind)))) throw new Error('La cuerda referencia un objeto inexistente o extremos repetidos.')
  }
  const lines = new Set([...scene.surfaces.map(s => s.id), ...scene.bodies.flatMap(b => b.forces.map(f => f.id)), ...scene.annotations.filter(a => a.kind === 'vector').map(a => a.id)])
  if (scene.annotations.some(a => a.lineIds?.some(id => !lines.has(id)))) throw new Error('La medición angular referencia un segmento inexistente.')
  return structuredClone(scene)
}
export const serializeScene = (scene: Scene) => JSON.stringify(scene, null, 2)
export type SavedScene = { id: string; savedAt: string; scene: Scene }
export function loadLibrary(storage: Pick<Storage, 'getItem'>): SavedScene[] {
  const raw = storage.getItem(STORAGE_KEY)
  if (!raw) return []
  const entries: unknown = JSON.parse(raw)
  if (!Array.isArray(entries)) throw new Error('La biblioteca local no tiene un formato válido.')
  return entries.map(e => { if (!obj(e) || !str(e.id) || !str(e.savedAt)) throw new Error('Registro local inválido.'); return { id: e.id, savedAt: e.savedAt, scene: parseScene(JSON.stringify(e.scene)) } })
}
export function saveLibrary(storage: Pick<Storage, 'setItem'>, entries: SavedScene[]) { storage.setItem(STORAGE_KEY, JSON.stringify(entries)) }
export function downloadText(text: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a')
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function exportSvg(svg: SVGSVGElement, name: string, png: boolean) {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const box = svg.viewBox.baseVal, ratio = box.height / box.width
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); copy.setAttribute('width', '1200'); copy.setAttribute('height', String(Math.round(1200 * ratio)))
  copy.querySelectorAll('[data-editor]').forEach(el => el.remove())
  const markup = new XMLSerializer().serializeToString(copy)
  if (!png) { downloadText(markup, 'image/svg+xml', `${name}.svg`); return }
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const img = new Image(); img.src = url; await img.decode()
    const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = Math.round(2400 * ratio)
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('No se pudo generar la imagen.')), 'image/png'))
    const link = document.createElement('a'), downloadUrl = URL.createObjectURL(blob); link.href = downloadUrl; link.download = `${name}.png`; link.click(); setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
  } finally { URL.revokeObjectURL(url) }
}

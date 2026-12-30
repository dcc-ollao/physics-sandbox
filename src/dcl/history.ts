import type { Scene } from './model.ts'
export type History = { past: Scene[]; present: Scene; future: Scene[] }
export const createHistory = (scene: Scene): History => ({ past: [], present: structuredClone(scene), future: [] })
export function commitHistory(history: History, next: Scene): History {
  if (JSON.stringify(history.present) === JSON.stringify(next)) return history
  return { past: [...history.past.slice(-79), history.present], present: structuredClone(next), future: [] }
}
export const undoHistory = (h: History): History => h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h
export const redoHistory = (h: History): History => h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h

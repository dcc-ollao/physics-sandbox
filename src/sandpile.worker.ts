import type { SimulationRequest, SimulationResponse } from './sandpileProtocol'
import { PRECOMPUTED_CHECKPOINTS, PRECOMPUTED_SIDE } from './sandpileCheckpoints'

type RunRequest = Extract<SimulationRequest, { type: 'run' }>
type CachedState = { pile: Uint8Array; cumulativeTopples: number }
type Checkpoint = (typeof PRECOMPUTED_CHECKPOINTS)[number]
type WorkerScope = {
  onmessage: ((event: MessageEvent<SimulationRequest>) => void) | null
  postMessage: (message: SimulationResponse, transfer?: Transferable[]) => void
}

const CACHE_LIMIT = 8
const SWEEPS_PER_CHUNK = 64
const PROGRESS_SWEEPS = 500
const SEEDED_PROGRESS_SWEEPS = 2_500
const CHECKPOINT_FRAME_DELAY = 50
const MAX_ANIMATED_CHECKPOINTS = 10
const stateCache = new Map<string, CachedState>()
const workerScope = self as unknown as WorkerScope
let activeRequestId: number | null = null

function selectAnimationFrames(checkpoints: Checkpoint[]) {
  if (checkpoints.length <= MAX_ANIMATED_CHECKPOINTS) return checkpoints

  return Array.from({ length: MAX_ANIMATED_CHECKPOINTS }, (_, index) => {
    const sourceIndex = Math.round(index * (checkpoints.length - 1) / (MAX_ANIMATED_CHECKPOINTS - 1))
    return checkpoints[sourceIndex]!
  })
}

function decodeCheckpoint(checkpoint: Checkpoint) {
  const encoded = atob(checkpoint.packedPileBase64)
  const cellCount = PRECOMPUTED_SIDE * PRECOMPUTED_SIDE
  if (encoded.length !== Math.ceil(cellCount / 4)) {
    throw new Error(`Tamaño inválido en checkpoint de ${checkpoint.added} granos`)
  }

  const packed = Uint8Array.from(encoded, (character) => character.charCodeAt(0))
  const pile = new Uint32Array(cellCount)
  for (let index = 0; index < cellCount; index += 1) {
    pile[index] = (packed[index >> 2]! >> ((index & 3) * 2)) & 3
  }
  return pile
}

function postComplete(
  request: RunRequest,
  added: number,
  pile: Uint32Array,
  cumulativeTopples: number,
  cacheHit: boolean,
  checkpointUsed: boolean,
) {
  const buffer = pile.slice().buffer as ArrayBuffer
  workerScope.postMessage({
    type: 'complete',
    requestId: request.requestId,
    added,
    topples: cumulativeTopples - request.currentTopples,
    cumulativeTopples,
    pileBuffer: buffer,
    cacheHit,
    checkpointUsed,
  }, [buffer])
}

function rememberState(key: string, pile: Uint32Array, cumulativeTopples: number) {
  stateCache.delete(key)
  stateCache.set(key, { pile: Uint8Array.from(pile), cumulativeTopples })
  if (stateCache.size > CACHE_LIMIT) {
    const oldestKey = stateCache.keys().next().value
    if (oldestKey !== undefined) stateCache.delete(oldestKey)
  }
}

function simulate(request: RunRequest) {
  const targetAdded = request.currentAdded + request.amount
  const cacheKey = `${request.side}:${targetAdded}`
  const cached = stateCache.get(cacheKey)
  if (cached) {
    stateCache.delete(cacheKey)
    stateCache.set(cacheKey, cached)
    postComplete(request, targetAdded, Uint32Array.from(cached.pile), cached.cumulativeTopples, true, false)
    activeRequestId = null
    return
  }

  const eligibleCheckpoints = request.side === PRECOMPUTED_SIDE
    ? PRECOMPUTED_CHECKPOINTS.filter((checkpoint) => (
      checkpoint.added > request.currentAdded && checkpoint.added <= targetAdded
    ))
    : []
  const seed = eligibleCheckpoints.at(-1)
  const frames = request.animateCheckpoints ? selectAnimationFrames(eligibleCheckpoints) : []
  const baseTopples = seed?.cumulativeTopples ?? request.currentTopples
  const checkpointUsed = seed !== undefined

  const runCalculation = () => {
    if (activeRequestId !== request.requestId) return

    const work = seed
      ? decodeCheckpoint(seed)
      : new Uint32Array(request.pileBuffer)
    const center = (request.side - 1) / 2
    const centerIndex = center * request.side + center
    const amountToAdd = seed ? targetAdded - seed.added : request.amount
    work[centerIndex] += amountToAdd

    const pending = new Uint32Array(work.length)
    const pendingQueued = new Uint8Array(work.length)
    let active = work[centerIndex] >= 4 ? [centerIndex] : []
    let toppled = 0
    let sweeps = 0
    const progressInterval = seed ? SEEDED_PROGRESS_SWEEPS : PROGRESS_SWEEPS
    let nextProgress = progressInterval

    const advance = () => {
      if (activeRequestId !== request.requestId) return

      let chunkSweeps = 0
      while (active.length > 0 && chunkSweeps < SWEEPS_PER_CHUNK) {
        const next: number[] = []
        const touched: number[] = []
        const addToNext = (index: number, count: number) => {
          if (!pendingQueued[index]) {
            pendingQueued[index] = 1
            touched.push(index)
          }
          pending[index] += count
        }

        for (const index of active) {
          const count = Math.floor(work[index]! / 4)
          if (count === 0) continue

          work[index]! -= count * 4
          toppled += count

          const row = Math.floor(index / request.side)
          const column = index % request.side
          if (row > 0) addToNext(index - request.side, count)
          if (row < request.side - 1) addToNext(index + request.side, count)
          if (column > 0) addToNext(index - 1, count)
          if (column < request.side - 1) addToNext(index + 1, count)
        }

        for (const index of touched) {
          work[index]! += pending[index]!
          pending[index] = 0
          pendingQueued[index] = 0
          if (work[index]! >= 4) next.push(index)
        }

        active = next
        sweeps += 1
        chunkSweeps += 1
      }

      if (sweeps >= nextProgress && active.length > 0) {
        const snapshot = work.slice()
        const buffer = snapshot.buffer as ArrayBuffer
        workerScope.postMessage({
          type: 'progress',
          requestId: request.requestId,
          added: targetAdded,
          topples: baseTopples + toppled - request.currentTopples,
          cumulativeTopples: baseTopples + toppled,
          sweeps,
          pileBuffer: buffer,
        }, [buffer])
        nextProgress = sweeps + progressInterval
      }

      if (active.length > 0) {
        setTimeout(advance, 0)
        return
      }

      const cumulativeTopples = baseTopples + toppled
      rememberState(cacheKey, work, cumulativeTopples)
      postComplete(request, targetAdded, work, cumulativeTopples, false, checkpointUsed)
      activeRequestId = null
    }

    advance()
  }

  if (frames.length === 0) {
    runCalculation()
    return
  }

  let frameIndex = 0
  const showNextFrame = () => {
    if (activeRequestId !== request.requestId) return
    const checkpoint = frames[frameIndex]
    if (!checkpoint) {
      runCalculation()
      return
    }

    const pile = decodeCheckpoint(checkpoint)
    const buffer = pile.buffer as ArrayBuffer
    workerScope.postMessage({
      type: 'frame',
      requestId: request.requestId,
      added: checkpoint.added,
      topples: checkpoint.cumulativeTopples - request.currentTopples,
      cumulativeTopples: checkpoint.cumulativeTopples,
      frame: frameIndex + 1,
      frameCount: frames.length,
      pileBuffer: buffer,
    }, [buffer])

    frameIndex += 1
    if (frameIndex < frames.length) {
      setTimeout(showNextFrame, CHECKPOINT_FRAME_DELAY)
    } else {
      setTimeout(runCalculation, CHECKPOINT_FRAME_DELAY)
    }
  }

  showNextFrame()
}

workerScope.onmessage = (event) => {
  const request = event.data
  if (request.type === 'cancel') {
    if (activeRequestId === request.requestId) activeRequestId = null
    return
  }

  activeRequestId = request.requestId
  simulate(request)
}

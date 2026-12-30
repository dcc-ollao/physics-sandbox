export type SimulationRequest =
  | {
      type: 'run'
      requestId: number
      side: number
      amount: number
      currentAdded: number
      currentTopples: number
      animateCheckpoints: boolean
      pileBuffer: ArrayBuffer
    }
  | { type: 'cancel'; requestId: number }

export type SimulationResponse =
  | {
      type: 'progress'
      requestId: number
      added: number
      topples: number
      cumulativeTopples: number
      sweeps: number
      pileBuffer: ArrayBuffer
    }
  | {
      type: 'frame'
      requestId: number
      added: number
      topples: number
      cumulativeTopples: number
      frame: number
      frameCount: number
      pileBuffer: ArrayBuffer
    }
  | {
      type: 'complete'
      requestId: number
      added: number
      topples: number
      cumulativeTopples: number
      pileBuffer: ArrayBuffer
      cacheHit: boolean
      checkpointUsed: boolean
    }

import { GravitySimulation } from './gravityPhysics'
import type { GravityRequest, GravityResponse } from './gravityProtocol'

let simulation: GravitySimulation | null = null
let revision = -1
self.onmessage = (event: MessageEvent<GravityRequest>) => {
  const request = event.data
  try {
    if (request.type === 'init') {
      simulation = new GravitySimulation(request.bodies, request.options)
      revision = request.revision
    }
    if (!simulation || request.revision !== revision) return
    const snapshot = request.type === 'advance' ? simulation.advance(request.duration) : simulation.snapshot()
    self.postMessage({ type: 'snapshot', revision, snapshot } satisfies GravityResponse)
  } catch (error) {
    self.postMessage({ type: 'error', revision: request.revision, message: error instanceof Error ? error.message : 'No se pudo calcular este sistema.' } satisfies GravityResponse)
  }
}

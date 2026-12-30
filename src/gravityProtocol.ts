import type { Body, PhysicsOptions, Snapshot } from './gravityPhysics'

export type GravityRequest =
  | { type: 'init'; revision: number; bodies: Body[]; options: PhysicsOptions }
  | { type: 'advance'; revision: number; duration: number }

export type GravityResponse =
  | { type: 'snapshot'; revision: number; snapshot: Snapshot }
  | { type: 'error'; revision: number; message: string }

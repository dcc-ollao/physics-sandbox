import test from 'node:test'
import assert from 'node:assert/strict'
import { GUIDE_LESSONS, createGuideScene, guideStart, emptyGuideEvents } from '../src/dcl/tutorial.ts'
import { emptyScene, makeBody } from '../src/dcl/model.ts'
import { solveScene } from '../src/dcl/physics.ts'

const context = (scene = emptyScene()) => ({ scene, solution: solveScene(scene), camera: { x: 0, y: 0, zoom: 1 }, time: 0, playing: false, selection: [], tool: 'select', panel: null, dclMode: 'hidden', teacher: false, stage: 0, events: emptyGuideEvents(), exportChoice: 'scene-svg', ropeDraft: null })
test('guide remains usable when the learner clears or rebuilds the scene midway', () => {
  const empty = context(), rebuilt = context(); rebuilt.scene.bodies.push(makeBody('new', { x: 0, y: 0 }))
  rebuilt.scene.bodies[0].forces.push({ id: 'new-force', label: 'F', angle: 0, magnitude: 10 })
  for (const lesson of GUIDE_LESSONS) for (const step of lesson.steps) {
    assert.equal(typeof step.done(empty, guideStart(empty)), 'boolean', step.title)
    assert.equal(typeof step.done(rebuilt, guideStart(empty)), 'boolean', step.title)
    assert.equal(typeof step.done(empty, guideStart(rebuilt)), 'boolean', step.title)
  }
})
test('step snapshots do not change as the learner edits objects, camera and counters', () => {
  const c = context(createGuideScene('forces')), start = guideStart(c)
  c.scene.bodies[0].forces[0].magnitude = 123; c.camera.x = 12; c.events.saved++
  assert.equal(start.scene.bodies[0].forces[0].magnitude, 5); assert.equal(start.camera.x, 0); assert.equal(start.events.saved, 0)
})
test('rope lessons begin without a manufactured constraint or a fictional tension', () => {
  const atwood = createGuideScene('rope'), mobile = createGuideScene('mobile')
  assert.equal(atwood.ropes.length, 0); assert.equal(mobile.ropes.length, 0)
  const result = solveScene(atwood); assert.equal(result.valid, true)
  assert.equal(result.bodies.b1.forces.some(f => f.kind === 'tension'), false)
  assert.equal(solveScene(mobile).valid, false, 'an unattached ideal mobile must keep its real diagnostic')
})
test('opening a lesson creates fresh editable data without changing another exercise', () => {
  const first = createGuideScene('incline'), second = createGuideScene('incline')
  first.bodies[0].mass = 900; first.surfaces[0].angle = 70
  assert.equal(second.bodies[0].mass, 4); assert.equal(second.surfaces[0].angle, 30)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreset } from '../src/dcl/presets.ts'
import { ropePullRelation, solveScene } from '../src/dcl/physics.ts'
import { advanceSimulation, initialState } from '../src/dcl/simulation.ts'
import { emptyScene, makeBody, norm, rebuildScene, ropeLength, dot, sub } from '../src/dcl/model.ts'
import { routeGeometry, ropeJacobian } from '../src/dcl/ropeGeometry.ts'
import { projectConstraints, rowDot, velocities, handleRate } from '../src/dcl/constraints.ts'
import { parseScene, serializeScene } from '../src/dcl/persistence.ts'
const near = (a,b,tol=1e-6) => assert.ok(Math.abs(a-b)<tol, `${a} != ${b}`)
const valid = s => { const r=solveScene(s); assert.equal(r.valid,true,r.diagnostics.join('; ')); return r }

test('mobile ideal equilibrium: 10 kg, two separate tensions 49.05 N, net zero', () => {
  const s=createPreset('mobile'), r=valid(s), fs=r.bodies.load.forces.filter(f=>f.kind==='tension')
  assert.equal(fs.length,2); fs.forEach(f=>near(norm(f.vector),49.05))
  near(r.bodies.load.forces[0].vector.y,-98.1); near(norm(r.bodies.load.net),0)
  near(r.pulleys.mobile.net.y,98.1); near(r.ropes.rope.tension,49.05)
  near(ropeJacobian(s,s.ropes[0])[1],-2)
})
test('fixed + mobile route and 4:1 tackle derive advantage from supporting branches', () => {
  for(const [id,ratio] of [['combined',2],['tackle',4]]) {
    const s=createPreset(id), r=valid(s)
    near(r.ropes.rope.tension,98.1/ratio); near(norm(r.bodies.load.acceleration),0)
    assert.equal(r.bodies.load.forces.filter(f=>f.kind==='tension').length,ratio)
    const length=s.ropes[0].length, initial=s.bodies[0].position.y
    s.fixtures.find(f=>f.kind==='handle').position.y-=2
    const p=projectConstraints(s); assert.equal(p.diagnostic,undefined)
    near(p.scene.bodies[0].position.y-initial,2/ratio)
    near(ropeLength(p.scene,p.scene.ropes[0]),length)
    valid(p.scene)
  }
})
test('kinematic pull enforces 2:1 and 4:1 displacement/velocity over fixed steps', () => {
  for(const [id,ratio] of [['combined',2],['tackle',4]]) {
    const s=createPreset(id), start=s.bodies[0].position.y
    s.fixtures.find(f=>f.kind==='handle').velocity.y=-1
    const p=projectConstraints(s,false); assert.equal(p.diagnostic,undefined)
    const result=advanceSimulation(initialState(p.scene),480)
    assert.equal(result.halted,null); near(result.time,2)
    near(result.scene.bodies[0].position.y-start,2/ratio)
    near(result.scene.bodies[0].velocity.y,1/ratio)
    near(ropeLength(result.scene,result.scene.ropes[0]),s.ropes[0].length)
  }
})
test('mobile with a counterweight solves coupled acceleration, not independent bodies', () => {
  const s=createPreset('combined'); const f=s.fixtures.find(f=>f.id==='handle')
  const b=makeBody('free',f.position); b.mass=3; s.bodies.push(b); s.fixtures=s.fixtures.filter(x=>x.id!=='handle'); s.ropes[0].ends[1]={kind:'body',id:'free'}
  const r=valid(rebuildScene(s)), a=(6-10)*9.81/(10+4*3)
  near(r.bodies.load.acceleration.y,a); near(r.bodies.free.acceleration.y,-2*a)
  near(r.ropes.rope.tension,3*(9.81-2*a))
  const result=advanceSimulation(initialState(rebuildScene(s)),240)
  assert.equal(result.halted,null); near(ropeLength(result.scene,result.scene.ropes[0]),s.ropes[0].length)
})
test('nonparallel strands sum vectorially; tension is not universally P/2', () => {
  const s=createPreset('mobile'); s.fixtures.find(f=>f.id==='anchor').position.x=-1.5; s.fixtures.find(f=>f.id==='handle').position.x=1.5
  const r=valid(rebuildScene(s)), fs=r.bodies.load.forces.filter(f=>f.kind==='tension')
  assert.ok(r.ropes.rope.tension>49.05); near(fs[0].vector.x+fs[1].vector.x,0); near(fs[0].vector.y+fs[1].vector.y,98.1)
})
test('one body with multiple independent ropes gets distinct tensions', () => {
  const s=emptyScene(); const b=makeBody('load',{x:0,y:0}); b.mass=10; s.bodies=[b]
  s.fixtures=[{id:'left',name:'Izquierda',kind:'anchor',position:{x:-2,y:3}},{id:'right',name:'Derecha',kind:'anchor',position:{x:2,y:3}}]
  s.ropes=s.fixtures.map(f=>({id:`r-${f.id}`,name:'Cuerda',ends:[{kind:'body',id:b.id},{kind:'anchor',id:f.id}],pulleys:[],length:Math.hypot(2,3)}))
  const r=valid(s); near(norm(r.bodies.load.acceleration),0); near(r.ropes['r-left'].tension,98.1*Math.hypot(2,3)/6)
})
test('route tangents, circle contact, arcs and velocity constraints share the geometry', () => {
  for(const id of ['atwood','coupled','mobile','combined','tackle']) {
    const s=createPreset(id),g=routeGeometry(s,s.ropes[0])
    assert.equal(g.diagnostic,undefined)
    for(const segment of g.segments) {
      if(segment.from.radius) {near(norm(sub(segment.start,segment.from.center)),segment.from.radius); near(dot(sub(segment.start,segment.from.center),segment.direction),0)}
      if(segment.to.radius) {near(norm(sub(segment.end,segment.to.center)),segment.to.radius); near(dot(sub(segment.end,segment.to.center),segment.direction),0)}
    }
    near(g.length,g.segments.reduce((n,s)=>n+norm(sub(s.end,s.start)),0)+g.arcs.reduce((n,a)=>n+a.radius*a.sweep,0))
    near(rowDot(ropeJacobian(s,s.ropes[0]),velocities(s))+handleRate(s,s.ropes[0]),0)
  }
})
test('v1 migration and v2 roundtrip preserve multiple passes and axle attachment', () => {
  const old=createPreset('atwood'); old.version=1; old.ropes[0].pulleyId='pulley'; delete old.ropes[0].pulleys
  const migrated=parseScene(serializeScene(old)); assert.equal(migrated.version,2); assert.deepEqual(migrated.ropes[0].pulleys,[{id:'pulley',wrap:-1}]); near(valid(migrated).ropes.rope.tension,23.544)
  const s=createPreset('tackle'); assert.deepEqual(parseScene(serializeScene(s)),s)
  const broken=structuredClone(s); broken.fixtures[0].attachment.bodyId='missing'; assert.throws(()=>parseScene(serializeScene(broken)))
})
test('unattached, impossible, redundant and compression cases do not fabricate tensions', () => {
  const mobile=createPreset('mobile'); delete mobile.fixtures[0].attachment; assert.equal(solveScene(mobile).valid,false)
  const redundant=createPreset('atwood'); redundant.ropes.push({...redundant.ropes[0],id:'duplicate'}); assert.equal(solveScene(redundant).valid,false)
  const impossible=createPreset('combined'); impossible.fixtures.find(f=>f.id==='fixed').position={...impossible.fixtures[0].position}; assert.equal(solveScene(impossible).valid,false)
  const compression=createPreset('mobile'); compression.bodies[0].forces=[{id:'F',label:'F',magnitude:150,angle:90}]
  assert.equal(solveScene(compression).valid,false); assert.deepEqual(solveScene(compression).bodies,{})
})

test('curved 2D constraint preserves length, tangent velocity and bounded mechanical energy', () => {
  const s=emptyScene(), b=makeBody('pendulum',{x:1,y:-Math.sqrt(3)},'point'); b.mass=1; s.bodies=[b]
  s.fixtures=[{id:'anchor',name:'Anclaje',kind:'anchor',position:{x:0,y:0}}]
  s.ropes=[{id:'rope',name:'Cuerda',ends:[{kind:'anchor',id:'anchor'},{kind:'body',id:'pendulum'}],pulleys:[],length:2}]
  const energy=scene=>scene.bodies[0].mass*(norm(scene.bodies[0].velocity)**2/2+scene.gravity*(scene.bodies[0].position.y+2))
  const initialEnergy=energy(s), result=advanceSimulation(initialState(s),2400)
  assert.equal(result.halted,null); near(ropeLength(result.scene,result.scene.ropes[0]),2)
  near(rowDot(ropeJacobian(result.scene,result.scene.ropes[0]),velocities(result.scene)),0)
  const drift=Math.abs(energy(result.scene)-initialEnergy)/initialEnergy
  console.log(`Curved rope: energy drift ${drift} after 10 s`)
  assert.ok(drift<0.01)
})

test('two mobile pulleys on separate loads are coupled, rather than assumed to be one 4:1 load', () => {
  const s=emptyScene(), a=makeBody('a',{x:-0.5,y:0}), b=makeBody('b',{x:0.5,y:0}); a.mass=2; b.mass=3; s.bodies=[a,b]
  s.fixtures=[
    {id:'left',name:'Móvil 1',kind:'mobile-pulley',position:{x:-0.5,y:1},attachment:{bodyId:'a',offset:{x:0,y:1}}},
    {id:'guide',name:'Fija',kind:'pulley',position:{x:0,y:4}},
    {id:'right',name:'Móvil 2',kind:'mobile-pulley',position:{x:0.5,y:1},attachment:{bodyId:'b',offset:{x:0,y:1}}},
    {id:'anchor',name:'Soporte',kind:'anchor',position:{x:-0.75,y:4}},
    {id:'handle',name:'Tiro',kind:'handle',position:{x:0.75,y:4}},
  ]
  s.ropes=[{id:'rope',name:'Cuerda',ends:[{kind:'anchor',id:'anchor'},{kind:'handle',id:'handle'}],pulleys:[{id:'left',wrap:1},{id:'guide',wrap:-1},{id:'right',wrap:1}],length:0}]
  const scene=rebuildScene(s), r=valid(scene)
  near(r.bodies.a.acceleration.y,1.962); near(r.bodies.b.acceleration.y,-1.962); near(r.ropes.rope.tension,11.772)
  assert.equal(ropePullRelation(scene,scene.ropes[0]),null)
  const result=advanceSimulation(initialState(scene),240); assert.equal(result.halted,null); near(ropeLength(result.scene,result.scene.ropes[0]),scene.ropes[0].length)
})

test('displayed pull relation follows the actual topology and zero tension has a defined state', () => {
  for (const [id,factor,sameDirection] of [['mobile',2,true],['combined',2,false],['tackle',4,false]]) {
    const s=createPreset(id), relation=ropePullRelation(s,s.ropes[0]); near(relation.factor,factor); assert.equal(relation.sameDirection,sameDirection)
  }
  const s=createPreset('mobile'); s.gravity=0; const r=valid(s); assert.equal(r.ropes.rope.state,'zero'); near(r.ropes.rope.tension,0); near(norm(r.bodies.load.acceleration),0)
})

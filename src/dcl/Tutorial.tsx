import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.tsx'
import { GUIDE_LESSONS, GUIDE_STORAGE_KEY } from './tutorial.ts'
import type { GuideContext, GuideStart, GuideAction } from './tutorial.ts'
import './Tutorial.css'

export type GuideSession = { lessonId: string; step: number; start: GuideStart; finished: boolean; passed: number[]; skipped: number[] }
export default function Tutorial({ catalog, session, context, root, onStart, onResume, onCatalog, onStep, onLocate, onExit }: {
  catalog: boolean; session: GuideSession | null; context: GuideContext; root: React.RefObject<HTMLElement | null>
  onStart: (id: string) => void; onResume: () => void; onCatalog: () => void
  onStep: (step: number, passed: number[], skipped: number[], finished: boolean) => void
  onLocate: (action: GuideAction) => void; onExit: (keep: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [completed, setCompleted] = useState<string[]>(() => {
    try { const ids: unknown = JSON.parse(localStorage.getItem(GUIDE_STORAGE_KEY) ?? '[]'); return Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && GUIDE_LESSONS.some(l => l.id === id)) : [] } catch { return [] }
  })
  const lesson = GUIDE_LESSONS.find(l => l.id === session?.lessonId), step = lesson && session && lesson.steps[session.step]
  const done = !!(step && session && step.done(context, session.start))
  const hasSession = !!session
  useEffect(() => {
    if (catalog) { dialog.current?.showModal(); dialog.current?.querySelector<HTMLButtonElement>('.dcl-guide-first')?.focus() }
    else dialog.current?.close()
  }, [catalog])
  useEffect(() => {
    if (catalog || collapsed || !hasSession) return
    const frame = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [catalog, collapsed, hasSession, session?.lessonId, session?.step, session?.finished])
  useEffect(() => {
    if (!step || catalog || session?.finished) return
    let current: Element | null = null
    const update = () => {
      const next = root.current?.querySelector(step.target) ?? null
      if (current === next) return
      current?.removeAttribute('data-guide-highlight')
      current = next
      current?.setAttribute('data-guide-highlight', 'true')
    }
    update()
    const observer = new MutationObserver(update)
    if (root.current) observer.observe(root.current, { subtree: true, childList: true })
    return () => { observer.disconnect(); current?.removeAttribute('data-guide-highlight') }
  }, [step, catalog, session?.finished, root])
  const advance = (skip: boolean) => {
    if (!session || !lesson || (!skip && !done)) return
    const passed = skip ? session.passed.filter(i => i !== session.step) : [...new Set([...session.passed, session.step])]
    const skipped = skip ? [...new Set([...session.skipped, session.step])] : session.skipped.filter(i => i !== session.step)
    const finished = session.step === lesson.steps.length - 1
    if (finished && passed.length === lesson.steps.length) {
      const ids = [...new Set([...completed, lesson.id])]; setCompleted(ids)
      try { localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(ids)) } catch { /* The guide works without persistent progress. */ }
    }
    onStep(finished ? session.step : session.step + 1, passed, skipped, finished)
  }
  return <div data-guide-ui onKeyDown={e => {
    if (catalog) {
      e.stopPropagation()
      if (e.key === 'Tab') {
        const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])
        const first = buttons[0], last = buttons.at(-1)
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    } else if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onExit(false) }
  }}>
    <dialog ref={dialog} className="dcl-guide-catalog" aria-labelledby="dcl-guide-title" aria-describedby="dcl-guide-intro" onCancel={e => { e.preventDefault(); onExit(false) }}>
      <header><h2 id="dcl-guide-title">Aprende construyendo</h2><button aria-label="Cerrar tutorial" title="Volver a mi ejercicio · Escape" onClick={() => onExit(false)}><Icon name="close" /></button></header>
      <p id="dcl-guide-intro">Elige una lección y practica con el editor real. Al salir recuperas tu ejercicio anterior en pausa, o puedes conservar lo que creaste.</p>
      {session && !session.finished && <button className="dcl-guide-resume" onClick={onResume}><Icon name="play" />Continuar mi lección</button>}
      <button className="dcl-guide-first" autoFocus onClick={() => { setCollapsed(false); onStart('first') }}><span><strong>Crear mi primer ejercicio</strong><span>Empieza desde cero: un bloque, una fuerza y su movimiento.</span></span><Icon name="next" /></button>
      <h3>Después, elige qué quieres aprender</h3>
      <ul className="dcl-guide-lessons">{GUIDE_LESSONS.slice(1).map(item => <li key={item.id}><button onClick={() => { setCollapsed(false); onStart(item.id) }}><span><strong>{item.title}</strong><span>{item.description}</span></span>{completed.includes(item.id) ? <span className="dcl-guide-badge"><Icon name="check" />Completada</span> : <Icon name="next" />}</button></li>)}</ul>
      <p className="dcl-guide-footnote">Una acción por paso. Puedes volver atrás, saltar un paso o salir cuando quieras. El progreso de las lecciones completadas se recuerda en este navegador.</p>
    </dialog>
    {!catalog && session && lesson && step && <aside className={`dcl-guide-coach ${collapsed ? 'is-collapsed' : ''}`} aria-label="Guía paso a paso">
      <header><button onClick={onCatalog} title="Elegir otra lección" aria-label="Ver lecciones"><Icon name="book" /></button><span>{lesson.title}</span><button aria-expanded={!collapsed} aria-label={collapsed ? 'Mostrar instrucciones' : 'Replegar instrucciones'} onClick={() => setCollapsed(v => !v)}><Icon name={collapsed ? 'plus' : 'minus'} /></button><button aria-label="Salir del tutorial" title="Recuperar mi ejercicio · Escape" onClick={() => onExit(false)}><Icon name="close" /></button></header>
      {!collapsed && <div className="dcl-guide-content">
        {session.finished ? <><h2 ref={heading} tabIndex={-1}>{session.skipped.length ? 'Recorrido terminado' : 'Lo hiciste en el editor'}</h2><p>{session.skipped.length ? 'Has terminado el recorrido. Puedes repetir los pasos que saltaste o probar otra lección.' : 'Ya puedes usar estas herramientas en tus propios ejercicios. Elige otra lección o sigue creando.'}</p><div className="dcl-guide-finish"><button className="dcl-primary" onClick={() => onExit(true)}>Conservar este ejercicio</button><button onClick={onCatalog}>Más lecciones</button><button onClick={() => onExit(false)}>Volver a mi ejercicio</button></div></> : <>
          <div className="dcl-guide-copy"><p className="dcl-guide-progress">Paso {session.step + 1} de {lesson.steps.length}</p>
          <h2 ref={heading} tabIndex={-1}>{step.title}</h2><p>{step.instruction}</p>
          {step.hint && <details className="dcl-guide-hint"><summary>Un consejo más</summary><p>{step.hint}</p></details>}</div>
          <div className="dcl-guide-step-actions"><div className="dcl-guide-check" role="status">{done ? <><Icon name="check" />Listo. Puedes continuar.</> : 'Prueba este paso en el editor.'}</div>
          <button className="dcl-guide-locate" onClick={() => { onLocate(step.action); requestAnimationFrame(() => {
            const el = root.current?.querySelector<HTMLElement>(step.target)
            const focus = el?.matches('button,input,select,svg') ? el : el?.querySelector<HTMLElement>('input,select,button:not(:disabled)')
            focus?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }) }}>Mostrar dónde</button>
          <nav aria-label="Pasos de la lección"><button disabled={session.step === 0} onClick={() => onStep(session.step - 1, session.passed, session.skipped, false)}>Anterior</button><button className="dcl-primary" disabled={!done} onClick={() => advance(false)}>{session.step === lesson.steps.length - 1 ? 'Terminar lección' : 'Continuar'}</button></nav>
          <button className="dcl-guide-skip" onClick={() => advance(true)}>Saltar este paso</button></div>
        </>}
      </div>}
    </aside>}
  </div>
}

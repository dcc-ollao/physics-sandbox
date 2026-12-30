import { emptyScene } from './model.ts'
import type { Scene, Endpoint, PulleyPass } from './model.ts'
import { createPreset } from './presets.ts'
import type { Camera } from './geometry.ts'
import type { Solution } from './physics.ts'

export type GuideEvents = { saved: number; restored: number; exported: number; imported: number; printed: number }
export const emptyGuideEvents = (): GuideEvents => ({ saved: 0, restored: 0, exported: 0, imported: 0, printed: 0 })
export type GuideContext = {
  scene: Scene; solution: Solution; camera: Camera; time: number; playing: boolean
  selection: string[]; tool: string; panel: string | null; dclMode: string
  teacher: boolean; stage: number; events: GuideEvents; exportChoice: string
  ropeDraft: { end: Endpoint; pulleys: PulleyPass[] } | null
}
export type GuideStart = Pick<GuideContext, 'scene' | 'camera' | 'events'>
export type GuideAction = 'surfaces' | 'bodies' | 'properties' | 'force' | 'play' | 'reset' | 'diagram' | 'visual' | 'equations' | 'rope' | 'canvas' | 'forces' | 'mobile' | 'handle' | 'open' | 'pan' | 'explain' | 'selection' | 'more' | 'teacher' | 'name' | 'save' | 'image' | 'json' | 'import' | 'print'
export type GuideStep = { title: string; instruction: string; hint?: string; target: string; action: GuideAction; done: (context: GuideContext, start: GuideStart) => boolean }
export type GuideLesson = { id: string; title: string; description: string; steps: GuideStep[] }
const target = (name: string) => `[data-guide="${name}"]`
const field = (name: string) => `[data-field="${name}"]`
const body = (c: GuideContext) => c.scene.bodies[0]
const force = (c: GuideContext) => body(c)?.forces[0]
const surface = (c: GuideContext) => c.scene.surfaces[0]
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-5

export const GUIDE_LESSONS: GuideLesson[] = [
  { id: 'first', title: 'Crear mi primer ejercicio', description: 'Un bloque, una fuerza y su movimiento. Empieza aquí.', steps: [
    { title: 'Añade un suelo', instruction: 'Abre Superficies en la barra izquierda y pulsa Suelo horizontal. También puedes arrastrarlo al lienzo.', hint: 'El suelo será el apoyo físico del bloque.', action: 'surfaces', target: target('surfaces'), done: c => c.scene.surfaces.length > 0 },
    { title: 'Coloca un bloque', instruction: 'Abre Cuerpos y añade un Bloque sobre el suelo. Al acercarlo, se alinea con la superficie.', hint: 'Si queda libre, arrástralo cerca del suelo o elige el suelo en Contacto.', action: 'bodies', target: target('bodies'), done: c => c.scene.bodies.some(b => !!b.surfaceId) },
    { title: 'Dale una masa de 8 kg', instruction: 'Selecciona el bloque. En Masa escribe 8 y pulsa Enter. También puedes hacer doble clic sobre el bloque.', action: 'properties', target: field('Masa'), done: c => near(body(c)?.mass, 8) },
    { title: 'Añade una fuerza', instruction: 'Pulsa Fuerza activa en la barra izquierda y después pulsa el bloque. Aparecerá una flecha verde.', hint: 'La fuerza aplicada sí modifica el movimiento.', action: 'force', target: target('force'), done: c => !!body(c)?.forces.length },
    { title: 'Observa el movimiento', instruction: 'Pulsa Reproducir. Observa cómo se mueve el bloque y vuelve a pulsar el botón para Pausar.', hint: 'Paso, en la barra inferior, avanza 0,1 segundos. El selector × cambia la velocidad de reproducción.', action: 'play', target: target('play'), done: c => c.time > 0 && !c.playing },
    { title: 'Vuelve al comienzo', instruction: 'Pulsa Reiniciar. Recuperarás la posición inicial sin perder tu ejercicio.', action: 'reset', target: target('reset'), done: c => c.time === 0 },
  ] },
  { id: 'forces', title: 'Fuerzas y fricción', description: 'Descubre cuándo un bloque empieza a deslizarse.', steps: [
    { title: 'Supera el umbral', instruction: 'En Magnitud F escribe 12 N y pulsa Enter. La fricción ya no puede mantener el bloque en reposo.', hint: 'Esta práctica tiene una masa de 2 kg, μs = 0,5 y μk = 0,3.', action: 'properties', target: field('Magnitud F'), done: c => near(force(c)?.magnitude, 12) },
    { title: 'Vuelve al equilibrio', instruction: 'Cambia la fuerza a 5 N. En la pestaña Fuerzas podrás comprobar que la fricción estática vale 5 N.', hint: 'La fricción estática toma lo necesario para equilibrar, hasta su límite.', action: 'properties', target: field('Magnitud F'), done: c => near(force(c)?.magnitude, 5) },
    { title: 'Inclina la fuerza', instruction: 'En Dirección F escribe 30°. La componente vertical modifica la normal del apoyo.', action: 'properties', target: field('Dirección F'), done: c => near(force(c)?.angle, 30) },
    { title: 'Edita la flecha directamente', instruction: 'Arrastra la punta verde de F para cambiar su magnitud y dirección. Los campos se actualizan al moverla.', hint: 'Una fuerza activa usa una línea continua.', action: 'selection', target: target('canvas'), done: (c, s) => { const original = s.scene.bodies[0]?.forces[0]; return !!force(c) && !!original && (Math.abs(force(c)!.magnitude - original.magnitude) > 0.1 || Math.abs(force(c)!.angle - original.angle) > 0.1) } },
    { title: 'Cambia la fricción del apoyo', instruction: 'En las propiedades de contacto cambia Fricción estática μs a 0,6. μk debe ser menor o igual que μs.', action: 'properties', target: field('Fricción estática μs'), done: c => near(surface(c)?.muS, 0.6) },
    { title: 'Compara las fuerzas', instruction: 'Abre la pestaña Fuerzas. Lee magnitudes, ángulos y componentes; puedes cambiar la notación de cada fuerza.', action: 'forces', target: '#dcl-tab-forces', done: c => c.panel === 'forces' },
  ] },
  { id: 'incline', title: 'Plano inclinado, DCL y ecuaciones', description: 'Gira el plano y analiza las fuerzas del bloque.', steps: [
    { title: 'Ajusta el plano a 35°', instruction: 'Escribe 35 en Inclinación y pulsa Enter. También puedes seleccionar el plano y arrastrar su handle de ángulo.', action: 'properties', target: field('Inclinación'), done: c => near(surface(c)?.angle, 35) },
    { title: 'Cambia la masa a 8 kg', instruction: 'Selecciona el bloque y escribe 8 en Masa. La normal y el peso se recalculan juntos.', action: 'properties', target: field('Masa'), done: c => near(body(c)?.mass, 8) },
    { title: 'Aísla el cuerpo', instruction: 'Pulsa Analizar DCL junto al bloque, o abre la pestaña DCL. Verás únicamente las fuerzas sobre ese cuerpo.', hint: 'Vista permite elegir Sistema, DCL o Ambos. El selector del panel también muestra varios DCL.', action: 'diagram', target: '#dcl-tab-diagram', done: c => c.panel === 'diagram' || c.dclMode === 'only' },
    { title: 'Muestra las componentes', instruction: 'Abre Visualización y activa Componentes. El peso se descompone en los ejes del plano.', hint: 'Las líneas discontinuas son proyecciones, no fuerzas nuevas.', action: 'visual', target: target('visual'), done: c => c.scene.view.layers.components },
    { title: 'Compara los ejes', instruction: 'En Visualización cambia Ejes a Mundiales. Observa cómo cambian las componentes sin cambiar las fuerzas reales.', action: 'visual', target: target('visual'), done: c => c.scene.view.axes === 'world' },
    { title: 'Lee las ecuaciones', instruction: 'Abre Ecuaciones en el panel derecho. Las igualdades se construyen con las fuerzas de tu ejercicio.', hint: 'En Más herramientas puedes cambiar gravedad, decimales y escala de las flechas.', action: 'equations', target: '#dcl-tab-equations', done: c => c.panel === 'equations' },
  ] },
  { id: 'rope', title: 'Conectar una cuerda con polea fija', description: 'Une dos masas y construye una máquina de Atwood.', steps: [
    { title: 'Elige Cuerda', instruction: 'Las dos masas y la polea están preparadas, pero todavía no están conectadas. Pulsa Cuerda en la barra izquierda.', action: 'rope', target: target('rope'), done: c => c.tool === 'rope' },
    { title: 'Empieza en m₁', instruction: 'Pulsa la masa de la izquierda, m₁. No necesitas buscar un puerto pequeño: puedes pulsar el cuerpo.', action: 'canvas', target: '[data-object-id="b1"]', done: c => c.ropeDraft?.end.id === 'b1' },
    { title: 'Pasa por la polea', instruction: 'Pulsa la polea superior. La vista previa incorpora su recorrido automáticamente.', action: 'canvas', target: '[data-object-id="pulley"]', done: c => !!c.ropeDraft?.pulleys.length },
    { title: 'Termina en m₂', instruction: 'Pulsa la masa de la derecha, m₂. La cuerda une ahora ambos cuerpos mediante una restricción física.', hint: 'Selecciona una cuerda para reconectar extremos, añadir una guía con + o cambiar su lado de paso.', action: 'canvas', target: '[data-object-id="b2"]', done: c => c.scene.ropes.length === 1 && c.solution.valid },
    { title: 'Comprueba la tensión', instruction: 'Selecciona m₁ y abre Fuerzas. Con masas de 2 y 3 kg, la tensión es 23,544 N y la aceleración tiene magnitud 1,962 m/s².', action: 'forces', target: '#dcl-tab-forces', done: c => c.panel === 'forces' && !!c.selection.includes('b1') },
    { title: 'Simula el conjunto', instruction: 'Pulsa Reproducir y después Pausar. Las masas se mueven en sentidos opuestos y mantienen la longitud de la cuerda.', action: 'play', target: target('play'), done: c => c.time > 0 && !c.playing },
  ] },
  { id: 'mobile', title: 'Poleas móviles y polipastos', description: 'Engancha una carga y descubre la relación 2:1.', steps: [
    { title: 'Engancha la carga al eje', instruction: 'Arrastra la carga hacia el eje de la polea móvil. También puedes elegir Carga en el eje en sus propiedades.', hint: 'La garganta guía la cuerda; el eje sostiene la carga. El aviso desaparece al completar el montaje.', action: 'mobile', target: target('panel'), done: c => c.scene.fixtures.some(f => f.kind === 'mobile-pulley' && !!f.attachment) },
    { title: 'Empieza en el anclaje', instruction: 'Pulsa Cuerda y después el soporte triangular de arriba a la izquierda.', action: 'rope', target: '[data-object-id="anchor"]', done: c => c.ropeDraft?.end.id === 'anchor' },
    { title: 'Rodea la polea móvil', instruction: 'Pulsa la polea móvil para que la cuerda pase por su garganta.', action: 'canvas', target: '[data-object-id="mobile"]', done: c => !!c.ropeDraft?.pulleys.length },
    { title: 'Termina en el extremo de tiro', instruction: 'Pulsa el círculo de arriba a la derecha. Dos tramos sostienen la carga de 10 kg: cada uno aporta 49,05 N.', hint: 'También puedes terminar una cuerda en un punto vacío para crear un extremo de tiro.', action: 'canvas', target: '[data-object-id="handle"]', done: c => c.scene.ropes.length === 1 && c.solution.valid },
    { title: 'Tira hacia arriba', instruction: 'El extremo de tiro está seleccionado. Arrástralo hacia arriba. La carga sube la mitad: 1 m del extremo corresponde a 0,5 m de carga.', hint: 'Aquí ambos extremos están arriba. Una guía fija adicional permite tirar hacia abajo para subir la carga.', action: 'handle', target: '[data-object-id="handle"]', done: (c, s) => c.solution.valid && (c.scene.fixtures.find(f => f.id === 'handle')?.position.y ?? 0) > (s.scene.fixtures.find(f => f.id === 'handle')?.position.y ?? 0) + 0.3 },
    { title: 'Prueba un polipasto 4:1', instruction: 'En Abrir elige Polipasto 4:1. Cuatro tramos sostienen una carga de 10 kg; cada tensión vale 24,525 N.', hint: 'La ventaja depende del recorrido y de los tramos que sostienen la carga, no del número de poleas.', action: 'open', target: target('open'), done: c => c.scene.fixtures.filter(f => f.kind === 'mobile-pulley').length === 2 && c.solution.valid },
  ] },
  { id: 'arrange', title: 'Mover, transformar y corregir', description: 'Organiza objetos y usa deshacer sin empezar de nuevo.', steps: [
    { title: 'Mueve el bloque', instruction: 'Arrastra el bloque a otra posición del suelo. Puedes seleccionar varios objetos con Shift o arrastrando un rectángulo sobre el fondo.', action: 'selection', target: target('canvas'), done: (c, s) => !!body(c) && !!s.scene.bodies[0] && Math.abs(body(c)!.position.x - s.scene.bodies[0].position.x) > 0.1 },
    { title: 'Cambia su tamaño', instruction: 'Con el bloque seleccionado, arrastra el handle cuadrado de tamaño. Posición y propiedades avanzadas permite ajustes numéricos precisos.', hint: 'Los cuerpos libres también tienen un handle de orientación. Cuerpos incluye la variante Masa puntual.', action: 'selection', target: target('canvas'), done: (c, s) => !!body(c) && !!s.scene.bodies[0] && (Math.abs(body(c)!.width - s.scene.bodies[0].width) > 0.05 || Math.abs(body(c)!.height - s.scene.bodies[0].height) > 0.05) },
    { title: 'Duplica el bloque', instruction: 'Pulsa Duplicar en la barra que aparece junto a la selección. También funciona Ctrl+D.', action: 'selection', target: '[aria-label="Duplicar"]', done: c => c.scene.bodies.length > 1 },
    { title: 'Deshaz la copia', instruction: 'Pulsa Deshacer en la barra superior o Ctrl+Z. El bloque copiado desaparece.', action: 'canvas', target: target('undo'), done: c => c.scene.bodies.length === 1 },
    { title: 'Recupera la copia', instruction: 'Pulsa Rehacer o Ctrl+Shift+Z. El objeto vuelve con sus propiedades.', action: 'canvas', target: target('redo'), done: c => c.scene.bodies.length > 1 },
    { title: 'Elimina lo que sobra', instruction: 'Selecciona el bloque copiado y pulsa Eliminar, o la tecla Supr. Deshacer permite recuperarlo si te equivocas.', action: 'canvas', target: '[aria-label="Eliminar"]', done: c => c.scene.bodies.length === 1 },
  ] },
  { id: 'explain', title: 'Cámara, capas y anotaciones', description: 'Prepara una explicación visual clara para la clase.', steps: [
    { title: 'Limpia el fondo', instruction: 'Abre Visualización y desactiva Cuadrícula. Allí también puedes ocultar fuerzas, ángulos, valores, velocidades y rastros.', hint: 'Vista limpia de libro prepara una representación sencilla. Los ajustes geométrico y angular ayudan a alinear objetos.', action: 'visual', target: target('visual'), done: c => !c.scene.view.grid },
    { title: 'Acerca el escenario', instruction: 'Pulsa + en el control de zoom o usa la rueda sobre el lienzo. Centrar escenario vuelve a encuadrarlo.', action: 'canvas', target: target('zoom'), done: (c, s) => Math.abs(c.camera.zoom - s.camera.zoom) > 0.01 },
    { title: 'Desplaza la vista', instruction: 'Elige Mover lienzo en la barra izquierda y arrastra el fondo. Mueves la cámara, no los cuerpos.', action: 'pan', target: target('pan'), done: (c, s) => Math.hypot(c.camera.x - s.camera.x, c.camera.y - s.camera.y) > 0.1 },
    { title: 'Dibuja un vector explicativo', instruction: 'En Medir y explicar elige Vector docente y marca dos puntos en el lienzo.', hint: 'Este vector no es una fuerza y no altera la simulación.', action: 'explain', target: target('explain'), done: (c, s) => c.scene.annotations.filter(a => a.kind === 'vector').length > s.scene.annotations.filter(a => a.kind === 'vector').length },
    { title: 'Añade una nota', instruction: 'En Medir y explicar elige Anotación y pulsa el lienzo. Cambia el texto en Nombre, dentro de sus propiedades.', action: 'explain', target: target('explain'), done: (c, s) => c.scene.annotations.filter(a => a.kind === 'text').length > s.scene.annotations.filter(a => a.kind === 'text').length },
    { title: 'Mide un ángulo', instruction: 'Elige Medir 3 puntos: marca el vértice y luego un punto en cada lado. El arco muestra el ángulo real.', hint: 'Ángulo entre líneas también sigue planos, fuerzas activas o vectores docentes cuando los editas.', action: 'explain', target: target('explain'), done: (c, s) => c.scene.annotations.filter(a => a.kind === 'angle').length > s.scene.annotations.filter(a => a.kind === 'angle').length },
  ] },
  { id: 'teacher', title: 'Presentar una clase paso a paso', description: 'Revela fuerzas, componentes, ecuaciones y resultados.', steps: [
    { title: 'Plantea el problema', instruction: 'En Más herramientas elige Modo docente. La primera etapa muestra el problema sin revelar la solución.', action: 'more', target: target('more'), done: c => c.teacher && c.stage === 0 },
    { title: 'Revela las fuerzas', instruction: 'Pulsa Revelar siguiente en la barra docente. Aparecen las fuerzas reales y el DCL.', action: 'teacher', target: target('teacher'), done: c => c.teacher && c.stage === 1 },
    { title: 'Explica los ángulos', instruction: 'Pulsa Revelar siguiente otra vez. Ahora se muestran los ángulos geométricos.', action: 'teacher', target: target('teacher'), done: c => c.teacher && c.stage === 2 },
    { title: 'Descompón las fuerzas', instruction: 'Avanza a Componentes. Las líneas discontinuas muestran las proyecciones sobre los ejes.', action: 'teacher', target: target('teacher'), done: c => c.teacher && c.stage === 3 },
    { title: 'Construye las ecuaciones', instruction: 'Avanza a Ecuaciones. Se muestran las igualdades antes de sustituir los resultados numéricos.', action: 'teacher', target: target('teacher'), done: c => c.teacher && c.stage === 4 },
    { title: 'Revela y demuestra', instruction: 'Avanza a Resultados. Puedes reproducir el movimiento y volver a cualquier etapa con el selector o la flecha anterior.', hint: 'Volver al editor recupera las herramientas de construcción.', action: 'teacher', target: target('teacher'), done: c => c.teacher && c.stage === 5 },
  ] },
  { id: 'share', title: 'Guardar, recuperar y exportar', description: 'Conserva tu ejercicio y prepara material para una guía.', steps: [
    { title: 'Ponle un nombre', instruction: 'Edita el nombre del ejercicio en la barra superior. Usa, por ejemplo, Mi primera guía.', action: 'name', target: target('name'), done: (c, s) => c.scene.name !== s.scene.name && c.scene.name.trim().length > 2 },
    { title: 'Guarda una copia', instruction: 'Pulsa Guardar. Esta acción sí guarda una copia de tu práctica en este navegador.', hint: 'Para llevar el ejercicio a otro equipo, exporta JSON.', action: 'save', target: target('save'), done: (c, s) => c.events.saved > s.events.saved },
    { title: 'Recupera tu ejercicio', instruction: 'Pulsa Nuevo y luego Abrir. En Ejercicios guardados elige la copia que acabas de guardar y pulsa Abrir guardado.', action: 'open', target: target('open'), done: (c, s) => c.events.restored > s.events.restored },
    { title: 'Exporta una imagen', instruction: 'En Exportar elige Sistema · PNG y pulsa Descargar. PNG sirve para documentos; SVG conserva los trazos vectoriales.', hint: 'Para exportar solo un DCL, abre el DCL del cuerpo y elige DCL · PNG o SVG.', action: 'image', target: target('export'), done: (c, s) => c.events.exported > s.events.exported && c.exportChoice.endsWith('png') },
    { title: 'Exporta el ejercicio editable', instruction: 'En Exportar elige Escena · JSON y pulsa Descargar. Guarda cuerpos, conexiones, parámetros y preferencias.', action: 'json', target: target('export'), done: (c, s) => c.events.exported > s.events.exported && c.exportChoice === 'json' },
    { title: 'Importa tu archivo', instruction: 'En Abrir pulsa Importar JSON y elige el archivo que descargaste. El ejercicio debe recuperar sus conexiones.', action: 'import', target: target('open'), done: (c, s) => c.events.imported > s.events.imported },
    { title: 'Prepara la impresión', instruction: 'En Exportar pulsa Imprimir. La hoja preparada elimina los controles del editor; puedes cancelar el diálogo o guardar un PDF.', action: 'print', target: target('export'), done: (c, s) => c.events.printed > s.events.printed },
  ] },
]

export function createGuideScene(id: string): Scene {
  if (id === 'first') return emptyScene()
  const scene = createPreset(id === 'forces' ? 'friction' : id === 'rope' ? 'atwood' : id === 'mobile' ? 'mobile' : id === 'arrange' ? 'rest' : id === 'share' ? 'coupled' : 'incline')
  if (id === 'rope' || id === 'mobile') scene.ropes = []
  if (id === 'mobile') delete scene.fixtures.find(f => f.kind === 'mobile-pulley')!.attachment
  scene.name = `Práctica · ${GUIDE_LESSONS.find(l => l.id === id)?.title ?? 'Cuerpos libres'}`
  return scene
}
export function guideStart(context: GuideContext): GuideStart {
  return structuredClone({ scene: context.scene, camera: context.camera, events: context.events })
}
export const GUIDE_STORAGE_KEY = 'physics-simulator:dcl:tutorial:v1'

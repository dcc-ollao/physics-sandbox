# Diagramas de cuerpo libre

El laboratorio **Cuerpos libres** relaciona una escena editable, los diagramas de cuerpo libre (DCL) de sus cuerpos y las ecuaciones que determinan su movimiento. Se ejecuta en el navegador con React, TypeScript y SVG, dentro de la aplicación Vite existente. Permite explorar equilibrio, fuerzas aplicadas, fricción, planos inclinados y sistemas acoplados por cuerdas ideales, con recorridos por varias poleas fijas y móviles.

## Ejecutar y verificar

Desde la raíz del repositorio:

```sh
npm ci
npm run dev
```

Abre la URL local que imprima Vite y selecciona **Cuerpos libres** en la navegación. El avance físico se suspende mientras se muestra otro simulador.

Los checks del proyecto siguen siendo:

```sh
npm run build
npm run lint
npm test
```

`build` comprueba TypeScript y genera la aplicación con Vite; `lint` ejecuta ESLint. `npm test` requiere Node.js 22.13 o posterior y ejecuta los archivos `tests/*.test.mjs` mediante el soporte de eliminación de tipos de Node. Para ejecutar únicamente el motor DCL:

```sh
node --experimental-strip-types --test tests/dclPhysics.test.mjs tests/dclPulleys.test.mjs
```

[Las pruebas de física](../tests/dclPhysics.test.mjs) contrastan resultados analíticos de equilibrio, plano inclinado, Atwood y fricción; sumas vectoriales y `ΣF = ma`; pérdida de contacto; detención por fricción; integración determinista; geometría, historial y persistencia. [Las pruebas de poleas y restricciones](../tests/dclPulleys.test.mjs) cubren móvil 2:1, guía fija más móvil, polipasto 4:1, varias cuerdas en una carga, puntos de contacto, longitud y velocidades compatibles, tiro cinemático, migración JSON y diagnósticos. Incluyen una masa puntual suspendida de un anclaje con trayectoria curva 2D y conservación de longitud y energía. Los montajes incompatibles no publican resultados parciales.

Las pruebas de navegador son funciones para Playwright CLI, separadas de `npm test`. Mantén `npm run dev` activo y, desde otra terminal en la raíz, abre su **URL real** antes de ejecutarlas. Si Vite indica `http://localhost:5173`, el ejemplo es:

```sh
npx --package @playwright/cli playwright-cli open http://localhost:5173 --headed
npx --package @playwright/cli playwright-cli run-code --filename=tests/dcl-ui.pw.cjs
npx --package @playwright/cli playwright-cli run-code --filename=tests/dcl-tutorial.pw.cjs
npx --package @playwright/cli playwright-cli run-code --filename=tests/dcl-interactions.pw.cjs
npx --package @playwright/cli playwright-cli close
```

Si Vite usa otra dirección o puerto, reemplaza la URL del primer comando. Con `playwright-cli` ya instalado puedes omitir el prefijo `npx --package @playwright/cli`. Los scripts operan sobre controles, arrastre y puertos del navegador, sin inyectar estado de la aplicación:

- [dcl-ui.pw.cjs](../tests/dcl-ui.pw.cjs): construcción manual de plano con bloque de 8 kg, DCL, ecuaciones, reproducción y pausa; Atwood y móvil 2:1 manuales; inserción de guías con deshacer/rehacer; guardado local y SVG; avance y retroceso docente; tres resoluciones de escritorio y límites de popovers.
- [dcl-tutorial.pw.cjs](../tests/dcl-tutorial.pw.cjs): las nueve lecciones con acciones reales del editor, restauración del ejercicio sin guardar y su tiempo, conservación con Deshacer, progreso, saltos, teclado, guía plegable, móvil, etapa docente y plantilla previa; guardado local, descarga PNG/JSON e importación. Recarga la página abierta antes de empezar; el diálogo externo de impresión se sustituye en la prueba.
- [dcl-interactions.pw.cjs](../tests/dcl-interactions.pw.cjs): handles de superficie, cuerpo y fuerza; mediciones angulares, anotaciones y ejes mundiales; cámara y rueda sin scroll de página; conexión de cuerda por teclado, reconexión de extremo y movimiento de guía con deshacer; Escape; fricción con fuerzas de 5 y 12 N; regresión de plano más masa colgante; exportación PNG e importación JSON.

La verificación del tutorial del 15 de octubre de 2026 pasó `build`, `lint` y 53 pruebas de `npm test`: las 49 anteriores y cuatro nuevas de [dclTutorial.test.mjs](../tests/dclTutorial.test.mjs), sobre condiciones de avance con escenas vacías o reconstruidas, snapshots de paso independientes, montajes de cuerda sin tensiones ficticias y prácticas editables independientes. En Chrome real pasaron 86 comprobaciones de tutorial y 43 de regresión DCL: 129 comprobaciones de navegador en esta entrega. Se revisaron escritorio, móvil de 390 y 320 px, zoom y guía plegada sin scroll de página ni overflow horizontal. Estos checks y la revisión visual no constituyen una certificación WCAG.

## Aprender con la guía interactiva

Pulsa **Cómo usar** en la barra superior para abrir el catálogo de nueve lecciones opcionales. Su texto permanece visible también en móvil y con el inspector abierto. Cada lección propone 6–7 acciones sobre el editor real: **Mostrar dónde** abre o enfoca el control y lo resalta; **Continuar** se habilita al comprobar el estado real solicitado. Puedes usar **Anterior**, **Saltar este paso**, elegir otra lección o replegar la guía inferior para liberar espacio. El catálogo contiene el foco y admite Escape; la guía inferior permite seguir usando el editor.

Al salir se recupera el ejercicio anterior, incluido su historial y el tiempo simulado, siempre en pausa. Al terminar puedes elegir **Conservar este ejercicio**; Deshacer permite recuperar el anterior. El navegador recuerda únicamente las lecciones con todos sus pasos completados, y la ayuda no se abre automáticamente. En la lección de guardado, **Guardar** crea una copia local real y **Descargar** genera archivos reales. Consulta [las lecciones y el contrato de conservación](dcl-tutorial.md) para los detalles. Los otros minisimuladores no incluyen este tutorial.

A 600 px o menos, **Guardar** y **Exportar** están en **Más herramientas**; a 800 px o menos, **Deshacer** y **Rehacer** también están disponibles allí. Los atajos de teclado se conservan.

## Construir un ejercicio

El módulo abre con un lienzo vacío. **Abrir** permite elegir una plantilla o un ejercicio guardado; **Nuevo** limpia la escena. Los menús del rail agrupan **Cuerpos**, **Superficies**, **Poleas** y **Soportes**. Arrastra un elemento al lienzo, o pulsa su botón para añadirlo. Selecciona un objeto directamente o mediante **Seleccionar objeto** en el menú de herramientas y ajusta sus valores en el panel contextual, oculto hasta seleccionar. El panel reúne **Propiedades**, **DCL**, **Fuerzas** y **Ecuaciones** y puede mantenerse abierto. Los campos numéricos aceptan punto o coma decimal, se confirman con Enter o al perder foco y permiten cancelar el borrador con Escape. El doble clic en un cuerpo y el botón con su masa abren la edición rápida en kg.

Los elementos disponibles son bloque, masa puntual, suelo horizontal, plano inclinado, polea fija, polea móvil, anclaje y extremo para tirar. Masa, dimensiones, posición y velocidad son parámetros físicos en SI. La orientación de un cuerpo libre cambia su representación; el modelo no integra rotación física. Un cuerpo apoyado sigue la orientación de su superficie. Una polea fija tiene el eje sujeto al mundo; una móvil es ideal y sin masa, y su eje queda unido a una carga mediante un desplazamiento rígido. Para engancharla, arrastra la carga cerca de su eje o elige **Carga en el eje** en sus propiedades. La cuerda pasa por la garganta, mientras la carga se engancha al eje.

El arrastre de un cuerpo cerca de una superficie establece un contacto semántico y lo alinea con ella; alejarlo libera ese contacto. También puedes elegir la superficie en **Contacto**, o dejarlo **Libre / suspendido**. Los contactos nuevos se crean mediante edición. La reproducción no convierte un impacto en un apoyo nuevo.

Los handles permiten cambiar la inclinación y longitud de una superficie, el tamaño y orientación de un cuerpo libre y la magnitud/dirección de una fuerza aplicada. El ajuste geométrico usa incrementos de 0,1 m; el ajuste angular ofrece dirección libre, 5° o 15°. La rueda y los botones de zoom cambian la cámara; **Desplazar lienzo** o el botón central del mouse permiten mover la vista; **Centrar escenario** encuadra sus elementos.

Para aplicar una fuerza, usa **Fuerza activa** y pulsa un cuerpo, o **Añadir fuerza activa** en su inspector. Edita su etiqueta, magnitud en newtons y dirección en grados respecto de +X mundial, o arrastra su extremo. **Vector docente**, **Anotación** y las mediciones de ángulo sirven para explicar la escena y no añaden fuerzas al motor. **Medir 3 puntos** toma vértice y dos lados; **Ángulo entre líneas** relaciona dos superficies, fuerzas aplicadas o vectores docentes y sigue sus direcciones.

Para conectar una cuerda:

1. Activa **Cuerda**.
2. Pulsa el primer cuerpo, anclaje o extremo controlado.
3. Pulsa cada polea fija o móvil por la que debe pasar, en orden.
4. Termina en otro cuerpo o soporte, o pulsa un punto blanco del lienzo para crear un extremo controlado.

La vista previa sigue el cursor y destaca los objetos compatibles al acercarse. También puedes arrastrar desde un puerto y soltar sobre el destino, o enfocar puertos con el teclado y activarlos con Enter o Espacio. La conexión reconstruye el recorrido en SI, reinicia las velocidades y calcula la longitud inicial. Una carga puede participar en varias cuerdas independientes. Cada garganta admite una sola cuerda y una cuerda no puede repetir la misma garganta.

Selecciona una cuerda y arrastra sus extremos para reconectar. Los puntos **+** de sus tramos y **Agregar polea al recorrido** permiten insertar una guía. Sus propiedades enumeran las guías en orden, permiten cambiar el lado de paso o retirarlas; deshacer recupera el recorrido anterior. El dibujo usa los mismos tramos tangentes y arcos de contacto que el motor. Una geometría imposible conserva la escena para corregirla y presenta el diagnóstico.

El **Extremo para tirar** representa un extremo sostenido o prescrito por el profesor. Arrastrarlo conserva la longitud y desplaza las cargas mediante las restricciones; **Velocidad de tiro** prescribe su velocidad vertical durante la reproducción. No representa una mano impulsada por una fuerza. Para duplicar una cuerda debes seleccionar también sus extremos y todas sus guías. Eliminar un extremo elimina la cuerda dependiente; eliminar una guía la retira del recorrido.

## Ejercicios incluidos

Las plantillas usan `g = 9,81 m/s²`. Sus parámetros siguen siendo editables; **Restablecer plantilla** recupera la configuración original de la última plantilla elegida.

| Ejercicio | Configuración inicial | Qué explorar |
| --- | --- | --- |
| Equilibrio horizontal | Bloque de 5 kg, superficie sin fricción | Peso y normal de 49,05 N; fuerza neta y aceleración nulas. |
| Fuerza aplicada | Bloque de 5 kg, fuerza horizontal de 15 N, sin fricción | Dirección de la fuerza, normal y aceleración; una componente vertical aplicada modifica la normal. |
| Umbral de fricción | Bloque de 2 kg, `μs = 0,5`, `μk = 0,3`, fuerza horizontal de 5 N | La fricción estática equilibra la fuerza. Al superar 9,81 N comienza el deslizamiento. |
| Plano inclinado | Bloque de 4 kg, inclinación de 30°, sin fricción | Componentes del peso, normal y aceleración tangencial; comparación de ejes. |
| Máquina de Atwood | Masas de 2 y 3 kg sobre una polea fija ideal | Tensión común de 23,544 N y aceleraciones verticales opuestas de magnitud 1,962 m/s². |
| Plano y masa colgante | Bloque de 4 kg en plano de 30° y masa colgante de 3 kg, sin fricción | Solución conjunta y tensión común; equilibrio o movimiento al modificar masas, ángulo y fricción. |
| Polea móvil 2:1 | Carga de 10 kg unida al eje móvil, anclaje y extremo sostenido arriba | Peso de 98,1 N, dos tensiones de 49,05 N; subir el extremo 1 m sube la carga 0,5 m. |
| Fija y móvil | Carga de 10 kg, una guía fija y una móvil | Tensión de 49,05 N y relación 2:1; la fija invierte el sentido del tiro: bajar el extremo sube la carga. |
| Polipasto 4:1 | Carga de 10 kg con dos móviles rígidamente unidas y dos guías fijas | Cuatro tramos sostienen la carga, cada uno con 24,525 N; relación vertical 4:1. |

Las relaciones 2:1 y 4:1 se derivan de la geometría actual y del jacobiano de longitud. El inspector las muestra solo para una carga y un extremo controlado con relación vertical compatible; no se calculan contando poleas ni se extrapolan a cualquier montaje.

## Leer los diagramas

El selector **Vista** permite elegir **Sistema**, **DCL** o **Ambos**. En la pestaña DCL, **Cuerpos en DCL** permite elegir un cuerpo o **Todos en paralelo**. El inspector presenta fuerzas calculadas con magnitud, dirección y componentes; el panel matemático desarrolla `ΣFx = m·ax` y `ΣFy = m·ay` a partir de los mismos vectores.

En **Visualización** puedes mostrar fuerzas reales, componentes, resultante, velocidad, aceleración, ejes, ángulos, etiquetas, valores, anotaciones y rastros. Cuadrícula y ajuste geométrico tienen controles propios. Las componentes son proyecciones de las fuerzas; la resultante es su suma. Ninguna se vuelve a sumar como una fuerza adicional. La escala de fuerzas y la cantidad de decimales cambian la presentación, sin alterar el cálculo.

El DCL de una carga con poleas móviles a su eje representa el conjunto **carga + poleas ideales**. Dibuja las tensiones de cada tramo por separado en los contactos reales; su suma entra en `ΣF = ma`. Solo la carga aporta masa y peso. La tabla y las ecuaciones usan esos mismos vectores, sin añadir otra fuerza por la polea.

Todas las posiciones y longitudes se almacenan en metros, las masas en kg, el tiempo en segundos, la velocidad en m/s, la aceleración en m/s² y las fuerzas en N. Los ángulos de edición se expresan en grados. El sistema mundial usa +X hacia la derecha y +Y hacia arriba; la transformación SVG invierte Y solamente para dibujar en pantalla.

En **Ejes: Del plano**, un cuerpo apoyado usa +x en la dirección de la superficie y +y perpendicular hacia fuera. Con esa convención, el peso tiene componentes `Px = −mg·sen θ` y `Py = −mg·cos θ`. En **Mundiales**, y para un cuerpo sin superficie, se usan `Px = 0` y `Py = −mg`. El ángulo de cada fuerza mostrado en la tabla siempre se mide respecto de +X mundial.

La interfaz hereda la tipografía de `index.css` y conserva una identidad sobria: superficies claras, lienzo blanco, separadores finos y acento verde para acciones. La [paleta de fuerzas](../src/dcl/palette.ts) mantiene una semántica estable: peso rojo, normal azul, fricción ocre, tensión violeta y fuerza aplicada verde. Las componentes usan el color de su fuerza con trazo discontinuo; las etiquetas y la tabla complementan el color. [el contrato de workspace](dcl-workspace.md) conserva la dirección del rediseño.

## Modelo físico y tiempo

El motor resuelve traslación newtoniana 2D bajo gravedad uniforme y fuerzas aplicadas constantes en dirección y magnitud. Cada cuerpo tiene dos grados de libertad y cumple `ΣF = ma`. Resuelve de forma acoplada aceleraciones, tensiones y reacciones de contacto mediante los jacobianos de longitud y contacto. La derivada del jacobiano aporta el término de curvatura para trayectorias 2D compatibles con cuerda tensa; velocidades iniciales y geometría deben satisfacer las restricciones.

- **Peso:** `P = (0, −mg)`.
- **Normal:** surge del balance perpendicular acoplado, incluyendo peso, fuerzas aplicadas y tensiones; no se fija siempre en `mg`. Si sostener el contacto exigiría una normal negativa, se anula y el cuerpo se desprende para entrar en vuelo libre.
- **Fricción estática:** en reposo toma la reacción tangencial necesaria para mantener equilibrio, siempre que `|f| ≤ μs·N`. Su magnitud no es necesariamente `μs·N`.
- **Fricción cinética:** durante el deslizamiento tiene magnitud `μk·N` y se opone al movimiento tangencial relativo al apoyo; al arrancar desde reposo usa la tendencia del sistema acoplado. Un conjunto activo reevalúa contacto y régimen estático/cinético. La integración divide el paso en el instante de detención para volver a evaluar el equilibrio estático.
- **Tensión:** se resuelve junto con las aceleraciones y la fricción. La cuerda es ideal, sin masa, inextensible y tensa; conserva una tensión común en todos sus tramos, con guías fijas o móviles ideales. Cada cuerda puede tener una tensión distinta. Nunca publica tensión negativa: si la solución requiere compresión, diagnostica la transición a cuerda floja no implementada. Si el equilibrio admite varios valores de tensión y fricción, declara indeterminación.

**Reproducir** usa velocity Verlet restringido con pasos físicos fijos de `dt = 1/240 s`, independientes de los cuadros de dibujo. Actualiza posición y media velocidad, proyecta las posiciones sobre las restricciones, recalcula las fuerzas y completa y proyecta la velocidad. Las guías móviles siguen la carga y el extremo controlado sigue su velocidad prescrita. **Paso** solicita 24 pasos físicos: avanza hasta 0,1 s si no encuentra antes un evento de detención. El selector de velocidad cambia el ritmo de avance respecto del tiempo real, manteniendo el paso físico. El reloj muestra el tiempo integrado.

Una edición de escena pausa y convierte el estado editado en nuevas condiciones iniciales con `t = 0`; **Reiniciar** restaura las condiciones de la última edición. El arrastre geométrico pone las velocidades a cero. Editar una superficie conserva las coordenadas de apoyo, actualiza los cuerpos y soportes conectados y reinicia las velocidades de los cuerpos afectados, incluida una masa suspendida en la misma cuerda. Esto evita que un cambio de inclinación o fricción deje velocidades incompatibles después de avanzar. Las preferencias visuales se pueden editar sin reiniciar el tiempo; deshacer y rehacer sí restauran una escena con tiempo cero.

## Guardado, exportación y modo docente

**Guardar** añade las condiciones iniciales y preferencias a una biblioteca en `localStorage`, bajo la clave `physics-simulator:dcl:scenes:v1`. **Abrir** permite abrir o eliminar copias locales. El almacenamiento pertenece al navegador y origen usados; para conservar o trasladar un ejercicio puedes exportar JSON.

El formato de escena actual es JSON con `version: 2`, nombre, gravedad, cuerpos, superficies, soportes, cuerdas, anotaciones y preferencias de vista. Cada cuerda guarda extremos y un array ordenado `pulleys` con ID de guía y lado de paso; las móviles guardan su unión a la carga y los extremos controlados pueden guardar velocidad. La importación acepta versión 1 y migra el antiguo `pulleyId` al array de guías, devolviendo una escena versión 2. Se conserva la clave local `physics-simulator:dcl:scenes:v1` para recuperar ejercicios antiguos.

Las conexiones usan IDs y valores en SI. La importación valida tipos, números, IDs únicos, referencias y parámetros de contacto. Una escena con formato válido todavía debe satisfacer las restricciones del solver para reproducirse. Guardar y exportar JSON toman las condiciones iniciales de la última edición, sin guardar una instantánea temporal de la reproducción, la cámara ni los rastros.

SVG y PNG exportan la escena visible o un DCL con fondo blanco y sin controles de edición. Cuando se muestran varios DCL, se exporta el primero: elige un cuerpo en el selector del panel DCL antes de exportarlo. Los SVG conservan los vectores; los PNG se rasterizan a 2400 píxeles de ancho. **Imprimir** usa una hoja de estilo que oculta controles de edición y conserva los diagramas.

**Modo docente** oculta las herramientas de edición, pausa la reproducción y permite revelar **Problema → Fuerzas → Ángulos → Componentes → Ecuaciones → Resultados** mediante una barra compacta. Las ecuaciones aparecen antes que los resultados numéricos. Puedes usar **Revelar siguiente**, retroceder, elegir una etapa directamente o usar las flechas izquierda/derecha; las capas y el panel vuelven al estado correspondiente al cambiar de etapa. Puedes exportar o imprimir la explicación visible.

| Atajo | Acción |
| --- | --- |
| Shift + selección, o arrastre del fondo | Selección múltiple o selección por área. |
| Ctrl/Cmd + A | Seleccionar todos los objetos. |
| Ctrl/Cmd + D | Duplicar la selección. |
| Supr o Retroceso | Eliminar la selección y sus conexiones dependientes. |
| Ctrl/Cmd + Z | Deshacer. |
| Ctrl/Cmd + Shift + Z, o Ctrl/Cmd + Y | Rehacer. |
| Ctrl/Cmd + S | Guardar condiciones iniciales en la biblioteca local. |
| Espacio | Reproducir/pausar; en un puerto de cuerda, activar ese puerto. |
| Flechas con foco en el lienzo | Mover los cuerpos seleccionados en incrementos de 0,1 m. |
| Flechas en modo docente | Retroceder/avanzar en la revelación. |
| Escape | Cerrar panel o menú, o cancelar la herramienta en curso y limpiar la selección. |

Los atajos de edición se desactivan en modo docente y se respetan los campos de entrada mientras se escriben valores. En un campo numérico, Escape cancela su borrador.

## Arquitectura

La escena y el cálculo físico se separan de la cámara y la representación. La interfaz consume la solución del motor para dibujar, construir tablas y desarrollar ecuaciones; los píxeles no alimentan el cálculo de fuerzas.

| Archivo | Responsabilidad |
| --- | --- |
| [App.tsx](../src/App.tsx) | Navegación e indicador `active` para suspender el avance cuando se oculta el laboratorio. |
| [FreeBodySimulator.tsx](../src/FreeBodySimulator.tsx) | Estado de edición e historial, selección, herramientas, reproducción con `requestAnimationFrame`, biblioteca local, exportación y revelación docente. |
| [model.ts](../src/dcl/model.ts) | Tipos de escena v1/v2 y unidades SI; operaciones vectoriales, contactos, unión móvil a carga, recorridos y reconstrucción de dependencias. |
| [geometry.ts](../src/dcl/geometry.ts) | Transformación mundo/pantalla, cámara, ajuste, contacto por proximidad, edición coherente de superficies y mediciones geométricas. |
| [ropeGeometry.ts](../src/dcl/ropeGeometry.ts) | Tangentes y arcos de contacto en SI; longitud, contribuciones de tensión y jacobiano usados por dibujo y motor. |
| [constraints.ts](../src/dcl/constraints.ts) | Sistema lineal, jacobianos de contacto, curvatura, extremo prescrito y proyección de posiciones y velocidades. |
| [dynamics.ts](../src/dcl/dynamics.ts) | Newton acoplado con tensiones y contacto; conjunto activo de normal/fricción y diagnóstico de restricciones incompatibles. |
| [physics.ts](../src/dcl/physics.ts) | Tipos de solución, entrada `solveScene`, relaciones de tiro vertical, proyecciones y ecuaciones para la interfaz. |
| [simulation.ts](../src/dcl/simulation.ts) | Estado dinámico, velocity Verlet restringido, paso fijo, eventos de detención y rastros. |
| [presets.ts](../src/dcl/presets.ts) | Construcción de los nueve ejercicios. |
| [history.ts](../src/dcl/history.ts) | Escenas de edición para deshacer y rehacer; una edición nueva descarta el futuro. |
| [persistence.ts](../src/dcl/persistence.ts) | Validación JSON v2, migración v1, biblioteca local y exportación SVG/PNG. |
| [tutorial.ts](../src/dcl/tutorial.ts) | Nueve lecciones, escenas de práctica, condiciones de avance y clave de progreso local. |
| [Tutorial.tsx](../src/dcl/Tutorial.tsx) y [Tutorial.css](../src/dcl/Tutorial.css) | Catálogo modal, guía inferior plegable, resaltado, foco y registro de lecciones completadas. |
| [Diagram.tsx](../src/dcl/Diagram.tsx) | Escena SVG, cuerpos, puertos, handles, fuerzas, capas y DCL aislados. |
| [Inspector.tsx](../src/dcl/Inspector.tsx) | Campos numéricos, edición de propiedades, tabla de fuerzas y panel de Newton. |
| [Icon.tsx](../src/dcl/Icon.tsx) | Vocabulario de iconos SVG compartido por editor e inspector. |
| [palette.ts](../src/dcl/palette.ts) y [FreeBodySimulator.css](../src/FreeBodySimulator.css) | Colores semánticos y composición adaptable del editor, modo docente e impresión. |

`history.present` conserva la última escena de edición. `simulation.scene` es su copia dinámica, acompañada de tiempo, solución, diagnóstico de detención y rastros. La cámara y el estado de herramientas pertenecen al editor. Los módulos del motor se prueban sin React ni DOM; las pruebas de interfaz cubren su conexión con el navegador.

## Límites y posibles extensiones

El laboratorio admite traslación 2D libre o con cuerdas tensas, incluyendo trayectorias curvas compatibles; una masa puntual suspendida de un anclaje puede seguir una trayectoria pendular. Admite contactos sobre superficies rectas finitas, varias guías fijas o móviles en un recorrido y varias cuerdas independientes en una misma carga. Cada cuerda tiene dos extremos distintos entre cuerpos, anclajes y extremos controlados. Cada garganta recibe una cuerda y no se repite dentro del recorrido; toda móvil debe estar unida rígidamente a una carga. Las superficies requieren `|θ| ≤ 80°` y `0 ≤ μk ≤ μs`.

Las posiciones y velocidades deben respetar simultáneamente contacto y longitud, y la geometría debe admitir tangentes y arcos válidos. Las guías son ideales y sin masa; el motor no integra rotación física, torque, resortes, elasticidad, masa o inercia de poleas ni resistencia del aire. El extremo controlado prescribe posición o velocidad; no modela un actuador de mano por fuerza. No es un motor universal de cuerpos rígidos y no resuelve colisiones ni impactos. Las dimensiones delimitan el apoyo y algunos eventos de contacto, pero no constituyen un detector general de colisiones.

El avance se detiene al alcanzar el extremo de una superficie, detectar contacto entre cuerpos o un cruce de superficie en vuelo, o llegar a un límite geométrico de cuerda. Geometría imposible, falta de carga en el eje móvil, singularidad, restricciones redundantes, equilibrio indeterminado, velocidades incompatibles o una solución que exige compresión producen un diagnóstico sin cifras ficticias. No simula la transición a cuerda floja. Una solución inválida no publica fuerzas parciales, pero la escena sigue dibujada para editarla; los eventos de integración conservan el último estado aceptado.

Posibles extensiones, aún no implementadas:

- Cambios entre cuerda tensa y floja, con activación y desactivación de restricciones y tratamiento explícito de sus eventos.
- Contactos e impactos durante la reproducción, con detección geométrica y reglas de restitución o fricción de impacto.
- Rotación y torque para cuerpos rígidos o poleas con inercia.
- Resortes y fuerzas dependientes de posición/velocidad, con integración y pruebas analíticas adecuadas a esos modelos.

Cada extensión puede partir de `Scene`, `solveScene` y `stepSimulation`, manteniendo el cálculo en SI y las proyecciones visuales derivadas de una única solución. Si cambia el formato persistido, necesitará una nueva versión o migración explícita.

## Referencias del modelo

El tratamiento de las fuerzas corresponde a mecánica newtoniana introductoria. Para contrastar las convenciones y ejemplos:

- [OpenStax, fuerzas comunes](https://openstax.org/books/university-physics-volume-1/pages/5-6-common-forces): normal, tensión y proyecciones en un plano inclinado.
- [OpenStax, resolución con las leyes de Newton](https://openstax.org/books/university-physics-volume-1/pages/6-1-solving-problems-with-newtons-laws): aislar cuerpos, elegir ejes y resolver sistemas acoplados.
- [OpenStax, fricción](https://openstax.org/books/university-physics-volume-1/pages/6-2-friction): límite estático y modelo cinético.

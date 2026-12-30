# Guía interactiva DCL

## Uso

**Cómo usar** permanece visible en la barra superior de **Cuerpos libres**, también en móvil y con el inspector abierto. Abre **Aprende construyendo**, un catálogo modal opcional con nombre accesible, foco inicial en el primer ejercicio, navegación Tab contenida y cierre con Escape. La ayuda no se abre automáticamente ni obliga a seguir un recorrido completo. Los otros minisimuladores no incluyen este tutorial.

Elegir una lección prepara una escena de práctica editable. **Crear mi primer ejercicio** comienza vacía; las demás preparan los objetos necesarios para la tarea. Durante la práctica, la guía inferior es no modal: puedes manipular el lienzo, abrir menús y editar propiedades. **Replegar instrucciones** conserva una cabecera compacta y **Mostrar instrucciones** recupera el contenido.

Cada paso indica una acción, resalta el control correspondiente y ofrece **Mostrar dónde** para abrirlo o enfocarlo. **Continuar** o **Terminar lección** se habilita solo cuando la condición del paso se cumple en el editor real. **Anterior** permite volver a un paso y **Saltar este paso** avanza sin acreditarlo como completado. **Ver lecciones** vuelve al catálogo; si hay una práctica en curso, **Continuar mi lección** la retoma.

A 600 px o menos, Guardar y Exportar se encuentran en **Más herramientas**, mientras el texto **Cómo usar** sigue visible. A 800 px o menos, Deshacer y Rehacer pasan a ese menú. Sus atajos de teclado siguen disponibles. El catálogo y el contenido de la guía tienen desplazamiento interno; la guía plegada deja más altura para el editor.

## Lecciones

Son nueve lecciones y 55 pasos en total, definidos en [tutorial.ts](../src/dcl/tutorial.ts). Ocho tienen seis pasos y la de guardado tiene siete. Se eligen por tarea y se pueden repetir manualmente.

| Lección | Pasos | Práctica en el editor |
| --- | --- | --- |
| Crear mi primer ejercicio | 6 | Añadir suelo y bloque, cambiar la masa a 8 kg, aplicar una fuerza, reproducir/pausar y reiniciar. |
| Fuerzas y fricción | 6 | Comparar fuerzas de 12 y 5 N, inclinar y arrastrar la fuerza, editar fricción y leer la tabla de fuerzas. |
| Plano inclinado, DCL y ecuaciones | 6 | Ajustar el plano a 35° y la masa a 8 kg, aislar el DCL, mostrar componentes, comparar ejes y leer ecuaciones. |
| Conectar una cuerda con polea fija | 6 | Conectar manualmente las dos masas mediante una polea, comprobar la tensión de Atwood y simular. |
| Poleas móviles y polipastos | 6 | Enganchar la carga al eje, construir una cuerda 2:1, arrastrar el extremo de tiro y abrir el polipasto 4:1. |
| Mover, transformar y corregir | 6 | Mover, redimensionar, duplicar, deshacer, rehacer y eliminar un bloque. |
| Cámara, capas y anotaciones | 6 | Ocultar cuadrícula, cambiar zoom y cámara, añadir un vector docente y una nota, y medir un ángulo de tres puntos. |
| Presentar una clase paso a paso | 6 | Activar modo docente y recorrer Problema, Fuerzas, Ángulos, Componentes, Ecuaciones y Resultados. |
| Guardar, recuperar y exportar | 7 | Renombrar, guardar una copia local, recuperarla, descargar PNG y JSON, importar el JSON y preparar la impresión. |

Las prácticas usan el mismo motor y los mismos controles que un ejercicio normal. Las condiciones de avance observan escena, solución, cámara, reproducción, selección, paneles, etapa docente o eventos reales de persistencia/exportación. La guía no fabrica tensiones ni oculta el diagnóstico inicial de una polea móvil todavía sin carga.

## Conservación y progreso

Al abrir la ayuda se toma una copia en memoria del ejercicio anterior: historial de edición, estado de simulación y tiempo, cámara, selección, vista DCL, panel y su fijación, modo docente y etapa, velocidad de reproducción, aviso, plantilla seleccionada (`presetId`) y formato de exportación (`exportChoice`). Esa copia se conserva mientras se prueban otras lecciones de la misma sesión.

**Cerrar tutorial**, **Salir del tutorial**, **Volver a mi ejercicio** y Escape desde el catálogo o la guía recuperan esa copia. En el editor, Escape cierra primero el menú, panel o herramienta activo según su comportamiento habitual. Toda salida deja la reproducción en pausa y devuelve el foco a **Cómo usar**.

Al terminar, **Conservar este ejercicio** mantiene la práctica como un cambio del historial previo, reinicia su tiempo y vuelve al editor. **Deshacer** permite recuperar el ejercicio anterior. **Más lecciones** conserva la sesión de práctica y abre de nuevo el catálogo.

Solo los IDs de lecciones cuyos pasos se acreditaron todos se guardan en `localStorage`, bajo `physics-simulator:dcl:tutorial:v1`. Saltar un paso permite terminar el recorrido, pero no acredita la lección completa; se puede repetir y completarla después. No se persisten pasos intermedios ni el ejercicio temporal de práctica mediante esa clave. Si el almacenamiento está bloqueado, la guía sigue funcionando durante la sesión.

La lección de guardado sí produce los efectos de las herramientas: **Guardar** añade una copia real a la biblioteca del navegador, **Descargar** genera archivos reales y **Imprimir** abre el diálogo de impresión. Salir del tutorial no elimina esas copias ni descargas. La biblioteca de ejercicios usa su propia clave, `physics-simulator:dcl:scenes:v1`.

## Implementación y verificación

[Tutorial.tsx](../src/dcl/Tutorial.tsx) gestiona catálogo, foco, guía, resaltado y lecciones completadas; [Tutorial.css](../src/dcl/Tutorial.css) adapta estas superficies al workspace existente. [FreeBodySimulator.tsx](../src/FreeBodySimulator.tsx) conecta las comprobaciones con el estado real y conserva/restaura el ejercicio. El motor físico permanece como fuente única de resultados.

La verificación del 15 de octubre de 2026 pasó `npm run build`, `npm run lint` y las 53 pruebas de `npm test`, incluidas cuatro nuevas de [dclTutorial.test.mjs](../tests/dclTutorial.test.mjs). [dcl-tutorial.pw.cjs](../tests/dcl-tutorial.pw.cjs) completó las nueve lecciones mediante la interfaz real y pasó 86 comprobaciones; [dcl-ui.pw.cjs](../tests/dcl-ui.pw.cjs) pasó otras 43 de regresión: 129 comprobaciones de navegador en esta entrega. El flujo de impresión comprueba la acción de la aplicación con el diálogo externo sustituido, y no valida ese diálogo del sistema.

Las capturas revisadas cubren escritorio, anchos de 1366, 1280 y 1920 px, móvil, 320 px, zoom y guía plegada. Se comprobó ausencia de overflow y scroll de página, foco contenido durante 15 Tab en el catálogo, nombre accesible del diálogo y un contraste de 12,27:1 en la cabecera medida. Esta revisión no constituye una certificación WCAG. [La guía técnica de DCL](dcl.md#ejecutar-y-verificar) explica cómo abrir la URL real de Vite antes de ejecutar los scripts de navegador.

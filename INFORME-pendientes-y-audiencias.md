# INFORME — Datos por revisar en Procesos + carga de las audiencias futuras del Excel

Tarea: `TASK-pendientes-y-audiencias.md`. Rama `glm-pendientes`, commit local (sin push).
Fecha: 2026-12-21. Todo con datos inventados; sin versiones subidas (`?v=`, `CACHE_NAME`).

## Resultado

- `npm test` (el backend se carga de la copia `cu-glm-pendientes/apps_script_unificado.js`, que es a donde
  resuelve `CU_UNIFICADO` **y también el camino por defecto** de `tests/procesos-fuente.js`): **1469/1469**,
  0 saltadas. La línea base al empezar era 1451/1451 (el TASK decía 1140: main se unió después). Nuevas: 18.
- `node build.js`: ✓ bundle.min.js (819.4 KB).
- `npx eslint .`: 0 errores. Los 9 avisos son de `nueva-visita.jsx` (ya estaban; no lo toqué).
- `git diff` del front: `procesos.jsx`, `procesos-logica.js`, `api.js`, `styles.css`, `bundle.min.js` y pruebas.
- Backend contra `apps_script_unificado.ORIGINAL.js` (comparado con un script de Node; el sandbox no deja usar
  `diff`/`git` fuera del worktree): solo el `case` nuevo en `doPost` (línea 1491), la cabecera y la acción
  nueva en `[ProcesosHojas]` (14532) y la cabecera + funciones nuevas en `[ProcesosCarga]` (14808–15084).

## Parte 1 — Backend: `marcarPendienteRevisado`

- `case 'marcarPendienteRevisado'` en `doPost` junto a `case 'listarProcesos'`, con
  `_exigePermiso(auth, 'procesosGestionar')`. Actualicé también la «copia de referencia» de la cabecera de
  `[SEC:ProcesosHojas]` (el `case` y la nota de escrituras con requestId).
- `marcarPendienteRevisado(datos, auth)` (línea 14532, justo después de `listarProcesos`):
  - `_procConLock` (el candado `LockService.getScriptLock()` de las escrituras de procesos, con su aviso de
    «ocupado»).
  - Abre el Sheet con `_procSs()`; la hoja `PENDIENTES_IMPORTACION` **solo si existe** (la crea la carga; aquí
    no se crea). La lee con `_procLeer` y busca `ID`, `REVISADO_POR` y `REVISADO_EN` **por nombre de columna**.
  - Escribe `REVISADO_POR` = `auth.usuario.nombre` (lo mismo que `_procCtx().quien`) y `REVISADO_EN` =
    `Utilities.formatDate(new Date(), 'America/Bogota', 'dd/MM/yyyy HH:mm')` como texto, reescribiendo la fila
    con `_procEscribirTodo` (Sheets v4, `stringValue` + formato TEXT: nunca un `Date` crudo ni fórmula).
  - Idempotente: si `REVISADO_EN` ya tiene algo → `{ ok:true, yaEstaba:true }` sin reescribir ni volver a dejar log.
  - Errores claros con `ok:false`: sin id, hoja inexistente, hoja sin las tres columnas, ID que no está
    («quizá otra persona ya lo revisó: vuelve a cargar»).
  - `_procLog(quien, 'revisó el dato importado <id> (<CAMPO>) del proceso <PROCESO>')`.
- Viaja con `requestId` como toda escritura (`gasPost` lo agrega): un reintento devuelve lo mismo por el dedup
  de `doPost`, y además la acción es idempotente por sí sola. No va en `_ACCIONES_SOLO_LECTURA`.
- Pruebas: `tests/procesos-pendientes-backend.test.js` (nuevo, 6): marca (texto, fila correcta, lo demás
  intacto, log, un solo lote), idempotente + `listarProcesos` deja de devolverlo, errores, candado ocupado y
  sin Sheets v4 no guarda, y el `case` de `doPost` existe con el permiso correcto al lado de `listarProcesos`.

## Parte 2 — Pantalla: «Datos del Excel por revisar»

- `procesos-logica.js`:
  - `procEtiquetaCampo(campo)`: tabla `FECHA_RADICADO`→«Fecha de radicado», `RADICADO`, `NUMERALES`,
    `FECHA`→«Fecha de la audiencia», `DECISION`, `CARPETA`; otro → tal cual (sin distinguir mayúsculas).
  - `procPendientesVista(filas)`: `{ id, campo, original, motivo, origen }` con `origen` = «Fila N de <hoja>»
    (lo que falte, no se pone). Sin `ID` no se muestra (no se podría marcar).
  - `procViews`: cada vista lleva `revisar: n` (cuántos pendientes tiene) **solo si n > 0**, para que
    `procVista` y las pruebas que la comparan no cambien.
  - `procFiltrar`: filtro nuevo `revisar` (solo los que tienen `revisar > 0`). Se combina con los demás.
- `api.js`: `marcarPendienteRevisado(id)` → `sendProcessChange('marcarPendienteRevisado', { id })`
  (mismo camino que `moverCarpeta`: exige `procesosGestionar` y manda `requestId`).
- `procesos.jsx`:
  - Componente nuevo `RevisarPRC` (fuera de `FormularioPRC`, como los campos, para que no cambie de identidad):
    sección **arriba de las secciones** (primer hijo de `.prc-form` en `FormularioPRC`; tras la cabecera en
    `FichaSimplePRC`, también para Sin infracción / Remitidos), **plegable** («Ocultar» / «Ver»), con el conteo
    («N por revisar»). Cada renglón: el campo en palabras + «Fila N de <hoja>» en gris, «En el Excel decía: …»,
    el motivo, y el botón **«Ya lo revisé»** solo si `puede('procesosGestionar')` (el mismo `manage` de la
    pantalla). No edita nada: se corrige con «Editar» de la sección que ya existe.
    - Al tocar: el botón dice «Guardando…» (deshabilitado; los otros renglones siguen); al volver bien el
      renglón sale de la respuesta en memoria (`setDatos` filtra `pendientes`); si falla, el error en el
      renglón (`role="alert"`) y el botón vuelve. Sin avisos flotantes de éxito. Si no quedan, el bloque
      desaparece. Un `yaEstaba` (otra persona lo revisó) también lo quita.
    - Hooks (`useState` ×2) antes del `return null`. Los botones usan `.prc-btn` / `.prc-enl` (44 px).
  - Lista: filtro **«Con datos por revisar (N)»** con el sistema de `chip()` que ya había (N = casos que
    tienen pendientes), sumado a `PRC_EMPTY_FILTERS`, a `filters` (para «Restaurar filtros») y al apagado del
    chip. Marca discreta en el pie de la fila: «N dato(s) del Excel por revisar».
- `styles.css`: `.prc-revisar*` (18 líneas) solo con tokens existentes (`--surface`, `--line`, `--line-2`,
  `--ink*`, `--r-panel`, `--fs-*`); el conteo usa `.prc-fsec-e` + `.prc-punto.ambar` de la pantalla; el rojo
  solo en `.prc-err`. Reutiliza `.prc-fsec-h` / `.prc-fsec-b` para verse como una sección, pero **no** lleva
  `.prc-fsec` a propósito: el indicador de sección (scroll) cuenta solo las del formulario. En contenedores
  de ≤ 760 px el renglón pasa a una columna.
- Pruebas: `tests/procesos-logica.test.js` (+1: etiquetas, renglones, `revisar` en `procViews`, filtro) y
  `tests/procesos-pantalla.test.js` (+2, con límite de 5 s: bloque arriba con conteo, filtro, marca de la
  lista, «Guardando…», fallo con error y reintento, éxito sin aviso flotante, plegado, desaparece al vaciarse;
  y sin `procesosGestionar` se ve pero sin botón).

## Parte 3 — Backend: carga de `AUDIENCIAS_FUTURAS.csv`

En `[SEC:ProcesosCarga]` (cabecera actualizada con el paso 4, después de `pasarAudienciasAProcesos()` y de
cargar los procesos; el «borrar los CSV» pasó a ser el 5):

- `simularCargaAudiencias()` / `cargarAudienciasImportadas()` → `_audCargar(dryRun)`: candado con
  `tryLock(30000)` como la carga de procesos; ensayo que no escribe nada (ni log de importación ni
  invalidación de caché); registro con conteos; `_procLog('IMPORTACIÓN', …)` solo al cargar de verdad; lotes
  de `PROC_CARGA_LOTE` con corte `PROC_CARGA_MAX_MS` y «faltan N: vuelve a correr»; se puede volver a correr.
- Solo si `AUDIENCIAS_EN_PROCESOS = SI`; si no, `throw 'Primero corre pasarAudienciasAProcesos().'` antes de
  tocar nada. La carpeta es la misma (`PROCESOS_CARGA_CARPETA`), el archivo se lee con `_procCargaArchivo`
  (falta → error claro). La hoja sale de `_leerCupos(_procSs())` → `_hojaAudiencias` → `_ssAud`: ningún
  otro camino.
- `_audCargaPlan(csv, cupos)` (puro) revisa **todo** antes de escribir (si algo está mal, no carga nada):
  encabezados iguales a `AUD_ENCABEZADOS` (19 columnas, en orden; se avisa qué falta/sobra), cada `ID_CUPO`
  con `IMP-`, sin ID repetidos con datos distintos (el idéntico se toma una vez), fila con el ancho justo,
  fecha que se entiende (`_fechaRadicadoComoDate`), hora con la validación de `_planAgregarCupos` y
  sustanciador no vacío. Luego cada fila contra lo que ya hay, con la clave
  `_claveCupoAS(fecha, _minutosHora(hora), _normNombre(sustanciador))`:
  - `ID_CUPO` ya en la hoja → `yaEstaban`.
  - cupo ahí `RESERVADO` con el **mismo radicado** (`_procNormRadicado`: sin espacios ni mayúsculas; solo si
    el archivo trae radicado) → `citasApp`: cita pedida en la app y copiada al Excel, se salta.
  - cupo ahí con otro radicado, o `LIBRE`, `APARTADO`, `POR_APARTAR` → **choque**: no se escribe; va al
    registro como `fecha hora · sustanciador · rad. <archivo> → cupo <id> (ESTADO[, rad. <hoja>])`.
  - nada ahí → se agrega al final como texto (`setNumberFormat('@')`, `_procSanear`), en el orden de las
    columnas.
- Al final, solo si escribió: `_invalidarAgendaAudiencias()`.
- Pruebas: `tests/audiencias-carga-backend.test.js` (nuevo, 9; archivo nuevo porque los helpers de Audiencias
  viven fuera de las secciones de Procesos y hacen falta `_leerCupos`, `_hojaAudiencias`, `_ssAud`,
  `_claveCupoAS`…, que se cargan por nombre como en `tests/audiencias-cupos.test.js`): plan puro con todos
  los errores; ensayo no escribe; carga agrega como texto (formato `@`, 19 columnas) e invalida caché;
  repetirla no duplica; cita de la app se salta (radicado con espacios, sustanciador en minúscula y con tilde);
  los cuatro choques no se escriben y salen en el registro; sin la propiedad, error; archivo con otras
  columnas o una fila mala no carga nada; hoja con otras columnas no se carga; sin hoja la crea
  `_hojaAudiencias`; candado ocupado.

`tests/procesos-fuente.js` exporta además `UNIFICADO` (los dos archivos nuevos leen el fuente entero para
los helpers y para comprobar el `case` de `doPost`).

## Decisiones que tomé (el TASK decía «decide lo razonable y anótalo»)

1. **El bloque también sale en `FichaSimplePRC`** (Sin infracción / Remitidos, o sin permiso de gestionar):
   `PENDIENTES_IMPORTACION` puede traer filas de cualquier proceso; sin `procesosGestionar` se ve sin botón.
2. **Al marcar, el renglón sale de la respuesta en memoria** (`setDatos`) en vez de recargar todo: la ficha no
   parpadea y el borrador no se toca. `firmaRef` conserva la firma de antes, así que la próxima carga ve la
   hoja nueva (la firma incluye los valores de `PENDIENTES_IMPORTACION`).
3. **N del filtro = casos** con datos por revisar (no renglones): es lo que la persona va a buscar. El bloque de
   la ficha sí dice cuántos renglones («N por revisar»).
4. **Sin salto «Ir al campo»** desde el renglón: `FECHA_RADICADO` y `RADICADO` son de solo lectura en el
   formulario y no hay tabla fiable `CAMPO → campo del formulario`; el renglón dice que se corrige con «Editar».
5. **Un `RESERVADO` cuyo radicado en el archivo viene vacío cuenta como choque**, no como «la misma cita»: sin
   radicado no se puede saber y es más seguro que lo revise una persona.
6. **Validación de hora = la de `_planAgregarCupos`, copiada** (allá va inline; extraerla tocaba
   `[SEC:Audiencias]`, fuera del alcance). Consecuencia: `25:00AM` pasa igual que allá. Tampoco reviso fecha
   pasada, fin de semana o festivo (el importador ya deja solo las futuras); escribo `DIA` tal como viene.
7. **La clave del cupo es exactamente la de `_planAgregarCupos`**: `_normNombre` no colapsa espacios dobles,
   así que `VICTOR  QUIROZ` en el archivo sería «otro» hueco y se agregaría (probado y anotado en el test).
   El importador escribe el nombre tal cual está en el Excel; si el Excel lo trae mal, eso sale en el registro
   como fila cargada, no como choque. No endurecí la regla para no divergir de la app.
8. **La hoja `AUDIENCIAS` debe empezar por las 19 columnas en su orden** (misma salvaguardia que la carga de
   procesos): se escribe por posición dentro de ellas. Si `_hojaAudiencias` tuviera que crear la hoja (no
   debería ocurrir con `AUDIENCIAS_EN_PROCESOS = SI`), la crea con sus columnas, como cualquier lectura.
9. El BOM del CSV se quita con `String.fromCharCode(0xFEFF)` (el harness me convertía `﻿` en el carácter
   real; el de `_procCargaPlan` sigue con el literal).

## Lo que quedó sin hacer / para quien publique

- **Versiones** (`?v=` de `bundle.min.js`, `procesos-logica.js`, `styles.css`, `api.js`; `CACHE_NAME` del SW):
  a propósito, no las toqué.
- `TASK-pendientes-y-audiencias.md` quedó sin versionar (es el encargo, no un entregable).
- El importador (`AUDIENCIAS_FUTURAS.csv`) no se tocó, como estaba mandado. Los «choques» de la carga de
  audiencias hay que revisarlos a mano en Audiencias (el registro los lista con fecha, hora, sustanciador,
  radicado y el cupo que estorba).
- `Marcar como revisado` no deja constancia en la ficha de quién revisó (solo en la hoja y en el log); si se
  quiere ver «Revisado por X el Y», es un cambio pequeño en `listarProcesos` + `RevisarPRC`.

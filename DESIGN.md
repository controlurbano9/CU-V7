---
name: Control Urbano · Inspección N°9
description: Sistema visual «Valla de obra» de la PWA de inspección de control urbano de Bello. Tinta sobre placa blanca; el amarillo es la firma.
colors:
  ink: "#15140F"
  ink-2: "#2B2923"
  ink-3: "#4A4740"
  ink-4: "#6B675E"
  line: "rgba(21,20,15,0.10)"
  line-2: "rgba(21,20,15,0.18)"
  paper: "#F6F5F2"
  surface: "#FFFFFF"
  surface-2: "#ECEAE4"
  surface-3: "#E0DED7"
  carril: "#EFEEEA"
  brand: "#15140F"
  brand-ink: "#2E2C25"
  brand-glow: "rgba(21,20,15,0.16)"
  valla: "#F2C200"
  valla-ink: "#15140F"
  valla-bg: "#FFF4C2"
  info: "#1F5FBF"
  info-bg: "#E4ECF8"
  green: "#1E7A46"
  green-bg: "#E2F0E7"
  green-ink: "#17603A"
  amber: "#A35200"
  amber-bg: "#FBEBD9"
  red: "#C8261E"
  red-bg: "#F8E3E1"
  resp-0: "#7A4B6E"
  resp-1: "#6427A0"
  resp-2: "#787878"
  resp-3: "#AC288D"
  resp-4: "#995DCF"
  resp-5: "#393939"
typography:
  letra: "'Barlow', -apple-system, system-ui, 'Segoe UI', Roboto, sans-serif"
  letra-fuerte: "'Barlow Semi Condensed', 'Arial Narrow', 'Barlow', sans-serif"
  pantalla: { t: "--t-pantalla", size: "1.625rem", line: "2rem", weight: 700 }
  seccion:  { t: "--t-seccion",  size: "1.125rem", line: "1.5rem", weight: 700 }
  dato:     { t: "--t-dato",     size: "1rem",     line: "1.375rem", weight: 500 }
  texto:    { t: "--t-texto",    size: ".9375rem", line: "1.375rem", weight: 400 }
  segundo:  { t: "--t-segundo",  size: ".875rem",  line: "1.25rem", weight: 400 }
  meta:     { t: "--t-meta",     size: ".8125rem", line: "1.125rem", weight: 400 }
rounded:
  ctl: "6px"
  card: "8px"
  panel: "12px"
  full: "999px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "24px"
  s-6: "32px"
  s-7: "48px"
  s-8: "64px"
  s-9: "96px"
tap: { tap: "44px", tap-min: "36px" }
---

# Design System: Control Urbano · Inspección N°9 — «Valla de obra»

<!-- impeccable:design-map -->
Name: Control Urbano · Inspección N°9
Colors: ink #15140F, ink-2 #2B2923, ink-3 #4A4740, ink-4 #6B675E, line rgba(21,20,15,0.10), line-2 rgba(21,20,15,0.18), paper #F6F5F2, surface #FFFFFF, surface-2 #ECEAE4, surface-3 #E0DED7, carril #EFEEEA, brand-ink #2E2C25, valla #F2C200 (+15 more in the frontmatter)
Fonts: Barlow (`--letra`, para leer) y Barlow Semi Condensed (`--letra-fuerte`, para resaltar)
Type: pantalla 26·700, seccion 18·700, dato 16·500, texto 15·400, segundo 14·400, meta 13·400
Spacing: s-1 4px, s-2 8px, s-3 12px, s-4 16px, s-5 24px, s-6 32px, s-7 48px, s-8 64px, s-9 96px
Radius: ctl 6px, card 8px, panel 12px, full 999px
North Star: "La valla de obra"
Map: styles.css

Esta es la única guía de diseño. Los valores mandan en `:root` de `styles.css`; lo anterior al 29/12/2026 está en el historial de git.

## 1. Principios

La app debe ser **limpia, intuitiva y moderna**. En la práctica:

- **Se arma con las piezas comunes** (§10): cabecera `.ds-cab`, barra `.ds-barra`, `CaseCard`, `HojaAU`, `Esqueleto` y `ErrorCarga`. Si falta una variante, se agrega a la pieza, no a la pantalla.
- **Una acción principal a la vez:** al abrir una ficha al lado, el botón lleno de la lista pasa a suave.
- **Primero el trabajo:** en el celular, las cifras y los resúmenes van después de la lista.
- **Toda lista prevé cuatro casos:** cargando, vacía, sin coincidencias y error con «Reintentar».
- **Se prueba a 320 px y con la letra ampliada:** nada cortado, nada encima de otra cosa, ningún toque bajo 44 px.
- Lo moderno sale de la coherencia y de responder al instante, no de efectos.

- Tinta sobre placa blanca. El fondo es `--paper`; cada pieza es una placa `--surface` con filete de 1 px. Sin sombras, salvo lo que flota (menú y hoja).
- Dos letras de la misma familia: **Barlow** (`--letra`) para leer y **Barlow Semi Condensed** (`--letra-fuerte`) para resaltar: títulos, dirección, expediente, nombre, hora y cifras. Botones, filtros, rótulos y texto corrido nunca van en condensada. Cada renglón resalta **una** cosa: lo que lo identifica, en `--p-clave` (700). Los títulos van también en 700; la hora, el N° de expediente y la dirección de una visita completada, en 600; botones, valores y lo elegido en 500; lo que acompaña en 400.
- Si todo pesa igual, nada se encuentra: al resaltar algo, revisar que lo de alrededor esté en 400.
- Un solo botón lleno (tinta) por pantalla. Los demás son suaves (`--surface-2`) o de texto.
- El amarillo (`--valla`) es la firma: la placa de la siguiente visita y la raya de lo activo. Las pocas excepciones están en §3 y §13; ninguna más.
- Rojo solo para lo urgente, la demora y los errores, y en el botón que **confirma** algo que no se puede deshacer. El botón que abre esa confirmación va en tinta. «Hoy» es una etiqueta negra.
- El estado va siempre con anillo y palabra, nunca solo con color. Toque mínimo de 44 px.
- No anidar tarjetas: «Predio», «Norma POT» y «Revisión del texto» son bloques planos.
- No repetir avisos que el contexto ya dice. Un control apagado dice por qué, en un solo aviso.
- Contar el tiempo con un solo reloj, desde la asignación, solo en Alertas y el Tablero; nunca en la tarjeta ni la ficha.
- Una tabla angosta suelta columnas antes que desplazarse de lado. Excepción: la tabla de Buscar, donde cada persona elige las columnas, se desplaza con «Radicado» fijo. No poner conteos de resumen sobre las vistas; en Inicio, en escritorio, las cifras van en el renglón del título.

## 2. Letra

Todo sale de `--t-*` (tamaño/línea en rem) o de `--fs-0`…`--fs-5` (sin línea). Nada por debajo de 13. Sin mayúsculas sostenidas ni letras separadas.

| Uso | Variable | Tamaño / línea | Peso |
|---|---|---|---|
| Título de pantalla | `--t-pantalla` | 26 / 32 | 700 |
| Título de sección, de grupo, de día | `--t-seccion` | 18 / 24 | 700 |
| Lo que identifica el renglón: dirección, accionado, persona del equipo. El N° en la lista de Procesos va en `--t-seccion` | `--t-dato` | 16 / 22 | `--p-clave` (700) |
| Hora y expediente dentro de una tarjeta | `--t-dato` | 14 a 16 / 22 | 600 |
| Valor de una ficha | `--t-dato` | 15 o 16 / 22 | 500 |
| Texto para leer; botones y enlaces de acción | `--t-texto` | 15 / 22 | 400; 500 en botones y enlaces |
| Dato segundo: barrio, sustanciador, nota, rótulo de lista | `--t-segundo` | 14 / 20 | 400 |
| Metadato: rótulo de campo, cabecera de tabla, conteo | `--t-meta` | 13 / 18 | 400 |

- Cuerpo: 15 (`--fs-2`) · 400 · línea 1.45, en `--ink`, con cifras tabulares.
- En la tarjeta, la dirección va en 16 · 700 y el barrio, la comuna y el radicado en 14 · 400 · `--ink-3` (`.case-meta`). No todo el renglón en 600.
- La placa de la siguiente visita lleva la dirección en 26 · 700 (`.mv-sig-dir`); lo demás de la placa, 16 · 500 en `--valla-ink`.

## 3. Color

| Variable | Valor | Para qué |
|---|---|---|
| `--ink` | #15140F | Tinta principal; botón lleno; filete de lo elegido; «Hoy» |
| `--ink-2` | #2B2923 | Texto de fila; botón suave (`--brand-ink` es su hover) |
| `--ink-3` | #4A4740 | Texto secundario, rótulos, botón de texto |
| `--ink-4` | #6B675E | Texto terciario, placeholder, anillo pendiente |
| `--line` | rgba(21,20,15,.10) | Filete sutil, separador de fila |
| `--line-2` | rgba(21,20,15,.18) | Filete nítido de placa, campo y menú |
| `--paper` | #F6F5F2 | Fondo de la app; hover de fila |
| `--surface` | #FFFFFF | Placa, texto sobre tinta |
| `--surface-2` | #ECEAE4 | Botón suave, chip, selección neutra (`--brand-bg`) |
| `--surface-3` | #E0DED7 | Hover del suave; chips apagados |
| `--carril` | #EFEEEA | Fondo de una lista o de un día |
| `--brand` | #15140F | Igual a `--ink`: la acción principal |
| `--brand-ink` | #2E2C25 | Hover de la acción |
| `--brand-glow` | rgba(21,20,15,.16) | Halo de foco (legacy) |
| `--valla` | #F2C200 | Firma: placa de la siguiente visita y raya de lo activo (pestaña, barra lateral, «Más»). Además, texto seleccionado, foco sobre fondo de tinta y los dibujos del §13 |
| `--valla-ink` | #15140F | Texto sobre `--valla` |
| `--valla-bg` | #FFF4C2 | Firma pálida: coincidencia de búsqueda (`mark`), aviso. Nunca un botón, lo elegido, «hoy» ni un estado |
| `--info` / `--info-bg` | #1F5FBF / #E4ECF8 | Iniciado; información |
| `--green` / `--green-bg` / `--green-ink` | #1E7A46 / #E2F0E7 / #17603A | Completado; éxito |
| `--amber` / `--amber-bg` | #A35200 / #FBEBD9 | Asignado; atención (naranja tostado, distinto de la valla) |
| `--red` / `--red-bg` | #C8261E / #F8E3E1 | Urgente, demora, error; confirmar lo que no se puede deshacer |
| `--resp-0`…`--resp-5` | #7A4B6E #6427A0 #787878 #AC288D #995DCF #393939 | Tinte de cada persona (orden de `COLORES_RESPONSABLE`) |
| `--tb-s0`…`--tb-s5` | #ECEAE4 → #15140F | Rampa gris del mapa del Tablero |

Los alias legacy (`--texto`, `--verde`, `--azul`, `--slate-*`…) apuntan a estos. No usarlos en código nuevo.

## 4. Espacio y radios

- Espaciado base 4: `--s-1` 4 · `--s-2` 8 · `--s-3` 12 · `--s-4` 16 · `--s-5` 24 · `--s-6` 32 · `--s-7` 48 · `--s-8` 64 · `--s-9` 96.
- Tres radios: control `--r-ctl` 6, tarjeta `--r-card` 8, panel `--r-panel` 12. `--r-full` 999 solo en lo que no es botón ni chip. `--r`, `--r-lg`, `--r-sm` son alias de 6 y 12.
- Margen lateral de pantalla `--margen` 32; 16 en el celular. Ancho máximo, siempre `--content-max`: 740 y, desde 1200, 1440 y 1600 px de ventana, 1100, 1280 y 1480.
- Sombra: `--shadow-sm` es ninguna; `--shadow-md` solo en menú, hoja y toast.
- Toque: `--tap` 44 para todo accionable, filtros y casillas incluidos. `--tap-min` 36 solo en controles densos de escritorio, con puntero.

## 5. Botones

- Lleno: `.btn-principal` y `.btn-primary`. Fondo `--brand`, texto `--surface`, 15 · 500, radio de control, relleno 14 × 18 (11 × 18 en `.btn-primary`), mínimo 44 de alto, sin sombra. Hover `--brand-ink`. Uno por pantalla. El rojo (`appConfirm` con `peligro: true`) es solo para confirmar lo que no se puede deshacer. Si se puede deshacer pero conviene pensarlo (desasignar, desactivar, quitar un reiterado), `cuidado: true`: botón en tinta y tampoco se confirma con un Enter reflejo.
- Suave: `.btn-neutro`, `.btn-accion`, `.vc-btn`, `.ds-btn.suave`. Fondo `--surface-2`, texto `--ink` (o `--ink-2`), 14 o 15 · 500, radio de control, mínimo 44 (`.vc-btn`, 36 en escritorio). Hover `--surface-3`.
- De texto: `.btn-texto`. Sin fondo ni borde, `--ink-3`, 14 · 500, relleno 10 × 12, mínimo 44. Hover `--surface-2` y `--ink-2`. Para «Cancelar», «Volver», escapes discretos. Dentro del formulario de la visita (`.nv-pantalla`) se ve como botón suave.
- Solo icono: `.btn-icono`, cuadrado de 44, `--ink-3`, también el que quita o descarta.
- Apagado: opacidad .5 y sin transformación. Ningún botón en píldora ni con sombra.

## 6. Filtros, selector de vista y respuestas del formulario

- Filtro (`.bq-est`, `.bq-op`, `.prc-f`, `.person-filter button`): texto plano, sin caja ni borde, 14 o 15, radio de control. Al señalarlo se subraya o se aclara el fondo.
- Lo elegido en un filtro: `--surface-2` y 500. Lo elegido como respuesta de un formulario o de un diálogo (`.radio-opcion`, `.chip`, `.au-chip`): blanco `--surface` con filete interior de 2 px en `--ink` y texto en tinta (2026-12-30). En negro lleno competía con el único botón lleno de la pantalla. Nunca amarillo.
- El panel de filtros del celular abre opciones en renglones de 48 con casilla de 20 y la marcada en 500.
- Selector de vista (`.ag-seg`, `.adm-segm`, `.tb-seg`, `.ruta-seg`): riel `--surface-2` de 2 px, radio 8; el activo es una placa blanca en 500, sin sombra.
- Opción única del formulario (`.radio-opcion`): `--surface-2`, 15 · 500, mínimo 44; la marcada en blanco con filete de 2 px. Apagada sin elegir: texto `--ink-4`, sin opacidad. Sin edición, la marcada se sigue leyendo y la otra se apaga.
- Respuesta del formulario de audiencia (`.au-res-op`): renglones de 44 separados por `--line`, sin caja; la elegida en `--surface-2` y 500. Casilla con `accent-color: var(--ink)`.
- Casilla (`.check-tap`): la caja mide 18 y el `label`, 44.
- Las personas se eligen con botones; las listas largas que no son personas (comunas, barrios), con lista desplegable. En el celular, los filtros van en el panel «Filtros» (`HojaAU` con `.ds-filtros`, opciones `.ds-op` y pie «Quitar filtros» / «Listo»), y el botón dice lo que se está viendo.

## 7. Campos y foco

- Campo (`.input-campo`, `select`, `textarea`): placa `--surface`, filete 1 px `--line-2`, radio de control, relleno 11 × 14, 16 · 400 en `--ink`, mínimo 44 de alto. Placeholder `--ink-4`.
- Al foco: borde `--ink` y anillo interior de 1 px `--ink`. Sin halo de color.
- Rótulo (`.input-label`): 14 · 400 · `--ink-3`, 6 px encima del campo.
- Foco de teclado: `outline: 2px solid var(--brand)`, desfase 2 px, en toda la app.
- Grupos de opciones: la flecha solo mueve el foco; elige Espacio, Enter o el toque. Pasar por una opción nunca cambia datos. El filete de la elegida va con `box-shadow`, sin tocar su `outline` (es el foco), que va por fuera. Con colores forzados del sistema, la elegida lleva contorno.
- Texto seleccionado: `--valla` con `--valla-ink`.

## 8. Etiquetas de estado

- Siempre anillo o punto más palabra. Anillo (`.anillo`) de 15 px, 13 dentro de `CaseCard`: `--ink-4` pendiente, `--amber` asignado, `--info` iniciado, `--green` completado (`CaseStatus`). La persona lleva un punto de su color (`PersonDot`), el mismo en todas las pantallas. El cupo no usa anillos: punto de 10 px `--green` libre, `--amber` por apartar, `--info` citado y aro `--ink-4` bloqueado (`.au-cl-punto`). No se intercambian. Punto (`.ph-est i`, `.ent-dot`, `.sec-ind-*`) de 10 px.
- Etiqueta (`.badge-suave`, `.estado-badge`, `.ep-*`): 14 · 400, relleno 3 × 10, radio 4 px, tinte de fondo y texto en el color: `--info`/`--info-bg`, `--green-ink`/`--green-bg`, `--amber`/`--amber-bg`, `--red`/`--red-bg`, `--ink-3`/`--surface-2` para lo neutral.
- En la cabecera de la visita, el estado es anillo y palabra sin caja (`.nv-header .estado-badge`).
- Rojo solo si hay urgentes (`.home-al-n.urg`, demora ≥ 5 días hábiles, error). Lo que falta va en tinta. «Vencidas» es demora: rojo una sola vez, en el título del grupo. Lo completado se atenúa, no se sella.
- «Hoy» (`.la-hoy`, `.ph-hoy`): etiqueta negra, texto `--surface` sobre `--ink`, o filete de tinta. Nunca amarillo.

## 9. Ventanas, menús y avisos

- Diálogo (`.dlg`): placa `--surface`, filete `--line`, radio de panel, `--shadow-md`. En el celular es una hoja que sube desde abajo; desde 640 px se centra; alto máximo de 88 vh. El velo es tinta al 45 % con desenfoque de 2 px.
- Tres piezas: **confirmar o avisar**, `appConfirm` / `appAlert`; **trabajar sin salir de la pantalla**, `HojaAU` (desde abajo en el celular, centrada desde 900 px); **ver la ficha al lado**, panel desde 1200 px. Todas con `useCapa`, que cierra con «atrás» y Esc, pregunta si hay algo sin guardar y devuelve el foco.
- El icono dice qué pasó (verde, rojo, ocre, azul); el botón dice qué se hará. Un aviso de error no pinta el botón de rojo.
- Menú de cabecera (`.cab-menu`): placa con filete 1 px `--line-2` y `--shadow-md`; opciones en 15 · 400.
- Toast (`.bq-toast`): fondo `--ink`, texto `--paper`, 14, radio 6, abajo al centro. Aviso pálido (`.ph-bloq-aviso`, `.adm-pie-aviso`) en `--valla-bg` con texto en tinta.
- Enlace de acción (`.fv-lnk`, `.la-enl`, `.ct-enl`, `.ra-enl`…): 500, sin subrayado; al pasar el puntero, subrayado con desfase de 3 px. Dentro de una frase (`p`, `li`), subrayado siempre en `--ink-4`.

## 10. Tarjetas, listas y tablas

- **Cabecera de pantalla** (`.ds-cab`): título 26 · 700, buscador `.ds-buscar` y acciones. Debajo, la barra `.ds-barra` con vistas y filtros. En el celular, el buscador y «Filtros» comparten el renglón bajo el título.
- **`CaseCard`** (visita-card.jsx) es la única tarjeta de caso: dirección, lugar, una referencia, persona y estado; sin faltantes ni demoras. El texto sale de `caseCardLines` y `caseReference` (utils.js), nunca de la pantalla. Tres densidades: `lista` (renglón), `bloque` (columnas de la semana) y `chip` (celdas del mes). Elegida: filete interior de 2 px `--ink`. Las clases `.tv` son viejas: no usarlas en lo nuevo.
- Placa de la siguiente visita (`.mv-sig`): `--valla`, texto `--valla-ink`, radio de panel, relleno 16, sin filete. Sus acciones miden 52: «Iniciar» lleno de tinta; «Cómo llegar» en tinta al 12 %. Con la ficha al lado, las dos al 12 %.
- **Renglón de caso** (`density="lista"` dentro de `.casos`): el de Inicio, Mis visitas y Buscar, y el de cualquier lista de casos nueva. Arriba, dirección (16 · 700) y estado; abajo, lugar · número y persona; la acción, a la derecha. Filetes, sin cajas ni separación. Estado y persona bajan a su propio renglón bajo 20rem de ancho, y en el celular cuando hay persona y botón.
- Sección del formulario (`.nv-pantalla .form-seccion`): placa con filete `--line`, radio de panel, título 18 · 700; en el celular va a sangre. Los grupos de adentro llevan rótulo plano, no tarjeta.
- Ficha de la visita (`.fv-*`): cada bloque sale solo si está diligenciado. No se muestran coordenadas: se ofrece «Copiar ubicación».
- Lista: carril `--carril`; fila con `--line` arriba, 15 · 400 `--ink`, hover `--paper`; cabecera de 40 px en 13 · 400 `--ink-3`. Renglón vacío: 16 · `--ink-3`, sin sombra.
- Tabla de Buscar (`.bqt-tabla`): cabecera fija con filete de 2 px `--ink`, 14 · 400 `--ink-3`; celdas de 40 px con filete `--line`, texto `--ink-2`; hover `--paper`.
- Lista de Audiencias (`.la`): cabecera de 40 px, 13 · 400 con filete de 1 px; filas de alto variable. Si hay un panel al lado, primero se sueltan las columnas que el panel ya muestra. En Audiencias, bajo 53.75rem la fila se arma en cinco renglones y bajo 17rem cada dato en el suyo.

## 11. Esperas y movimiento

- Nunca en blanco. Escalera (`escalonEspera`): nada hasta 0,4 s; luego el esqueleto; a los 3 s, qué se espera; a los 10 s, que tarda más de lo normal.
- Piezas (espera.jsx): `Esqueleto` (`caso`, `placa`, `renglon`, `bloque`) **calca la pieza que viene, con su mismo alto**; si cambia el renglón, cambia el esqueleto. `AvisoEspera` flota y no empuja el contenido. `BarraActividad`, 3 px, al abrir una visita. `ErrorCarga`: qué pasó, qué hacer y «Reintentar».
- Botón ocupado: verbo en gerundio y `.spinner-btn`. Ninguna espera usa amarillo ni rojo.
- Movimiento: transiciones cortas, de 0,08 a 0,35 s, y solo donde dicen algo (abrir, cerrar, cambiar de estado). Con `prefers-reduced-motion`, quieto.

## 12. Celular

- Desde 899 px hacia abajo: `--margen` 16; barra inferior de 72 px con pestañas en `--ink-3` y la activa en `--ink` · 500 con raya superior de 3 px `--valla`. Desde 900 px, barra lateral: ítem activo sobre placa con borde izquierdo `--valla`.
- Toques a 44 en todo, filtros incluidos. La placa de la siguiente visita, 52.
- Las hojas y listas van a sangre (sin margen lateral ni radio).
- La letra está en rem: crece con la que elija la persona, y los contenedores (`@container`) reacomodan el contenido antes de que se monte.

## 13. Excepciones

- Hoja impresa de la norma (`.cnp-*`, `.cn-hoja-print`, `@media print`): cartas sin margen, medidas en pt (9.6 pt el cuerpo, 17 pt · 700 el título), `--font-cond` Barlow Semi Condensed y franja `--valla` de 2.2 mm arriba. La prueba automática la excluye.
- Hoja oficial del informe F-GGO-43: vive en `informe/editor.css` y sigue el Word de la Alcaldía. No tocarla.
- Dibujos en SVG (mapa del Tablero, escáner, marca del login, anillos, iconos): pueden fijar trazo y uso `--valla` / `--valla-bg` como luz o selección sobre el mapa. El texto dentro de `<text>` y `<tspan>` puede llevar tamaño propio.

## 14. Qué revisa la prueba automática

`tests/lenguaje-visual.test.js` lee `styles.css` sin comentarios y falla si:
1. La hoja no se lee completa (2000 reglas o menos).
2. Alguna regla fuera de `.cnp-*` escribe un peso mayor a 600 o `bold`; el 700 solo entra por `--p-clave`.
3. Alguna regla fija `font-size` en píxeles (deben salir de `--fs-*` o `--t-*`).
4. Alguna regla fuera de `:root` nombra una familia (Barlow, Arial, Georgia, serif).
5. Hay `text-transform: uppercase` o `letter-spacing`.
6. Un botón, chip o filtro usa `--r-full` o 99 px de radio.
7. Una variable usada no existe, una llave no cierra o hay un tamaño suelto en rem (salvo la × de cerrar, `.au-x`).
8. Algo en 600 o `--p-clave` no va en `--letra-fuerte` (salvo controles), o lo que acompaña en `CaseCard` lo usa.
9. Algún `.jsx` fija por su cuenta tamaño en px/rem/em, peso 700 u 800, mayúsculas o separación de letras (salvo en `<text>` y `<tspan>`).

Lee lo escrito, no lo que se ve: la cascada, el contraste, los 44 px y el color se miran en pantalla.

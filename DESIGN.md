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
Full: .impeccable/design-full.md (read a section when you need its detail)

## 1. Principios

- Tinta sobre placa blanca. El fondo es `--paper`; cada pieza es una placa `--surface` con filete de 1 px. Sin sombras, salvo lo que flota (menú y hoja).
- Dos letras de la misma familia: **Barlow** (`--letra`) para leer y **Barlow Semi Condensed** (`--letra-fuerte`) para resaltar: títulos, dirección, expediente, nombre, hora y cifras. Botones, filtros, rótulos y texto corrido nunca van en condensada. Cada renglón resalta **una** cosa: lo que lo identifica, en `--p-clave` (700). Los títulos van también en 700; la hora y el N° de expediente, en 600; botones, valores y lo elegido en 500; lo que acompaña en 400.
- Si todo pesa igual, nada se encuentra: al resaltar algo, revisar que lo de alrededor esté en 400.
- Un solo botón lleno (tinta) por pantalla. Los demás son suaves (`--surface-2`) o de texto.
- El amarillo (`--valla`) es la firma: la placa de la siguiente visita y la raya de la pestaña activa. Nada más.
- Rojo solo para lo urgente, la demora y los errores. «Hoy» es una etiqueta negra.
- El estado va siempre con anillo y palabra, nunca solo con color. Toque mínimo de 44 px.
- No anidar tarjetas: «Predio», «Norma POT» y «Revisión del texto» son bloques planos.
- No repetir avisos que el contexto ya dice. Un control apagado dice por qué, en un solo aviso.
- Contar el tiempo con un solo reloj, desde la asignación, solo en Alertas y el Tablero; nunca en la tarjeta ni la ficha.
- Una tabla angosta suelta columnas antes que desplazarse de lado. No poner conteos de resumen sobre las vistas.

## 2. Letra

Todo sale de `--t-*` (tamaño/línea en rem) o de `--fs-0`…`--fs-5` (sin línea). Nada por debajo de 13. Sin mayúsculas sostenidas ni letras separadas.

| Uso | Variable | Tamaño / línea | Peso |
|---|---|---|---|
| Título de pantalla | `--t-pantalla` | 26 / 32 | 700 |
| Título de sección, de grupo, de día | `--t-seccion` | 18 / 24 | 700 |
| Lo que identifica el renglón: dirección, accionado, persona del equipo (16); N° en la lista de Procesos (20, `--fs-lista`) | `--t-dato` | 16 / 22 | `--p-clave` (700) |
| Hora y expediente dentro de una tarjeta | `--t-dato` | 14 a 16 / 22 | 600 |
| Valor de una ficha | `--t-dato` | 15 o 16 / 22 | 500 |
| Texto para leer; botones y enlaces de acción | `--t-texto` | 15 / 22 | 400; 500 en botones y enlaces |
| Dato segundo: barrio, sustanciador, nota, rótulo de lista | `--t-segundo` | 14 / 20 | 400 |
| Metadato: rótulo de campo, cabecera de tabla, conteo | `--t-meta` | 13 / 18 | 400 |

- Cuerpo: 15 (`--fs-2`) · 400 · línea 1.45, en `--ink`, con cifras tabulares. `.t-label` es 14 · 400 · `--ink-3`; `.t-mono` ya no es monoespaciada: Barlow con cifras tabulares.
- En la tarjeta, la dirección va en 16 · 700 y el barrio, la comuna y el radicado en 14 · 400 · `--ink-3` (`.tv-meta`). No todo el renglón en 600.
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
| `--valla` | #F2C200 | Firma: placa de la siguiente visita, raya de la pestaña activa |
| `--valla-ink` | #15140F | Texto sobre `--valla` |
| `--valla-bg` | #FFF4C2 | Firma pálida: coincidencia de búsqueda (`mark`), aviso. Nunca un botón ni lo elegido |
| `--info` / `--info-bg` | #1F5FBF / #E4ECF8 | Iniciado; información |
| `--green` / `--green-bg` / `--green-ink` | #1E7A46 / #E2F0E7 / #17603A | Completado; éxito |
| `--amber` / `--amber-bg` | #A35200 / #FBEBD9 | Asignado; atención (naranja tostado, distinto de la valla) |
| `--red` / `--red-bg` | #C8261E / #F8E3E1 | Urgente, demora, error, destruir |
| `--resp-0`…`--resp-5` | #7A4B6E #6427A0 #787878 #AC288D #995DCF #393939 | Tinte de cada persona (orden de `COLORES_RESPONSABLE`) |
| `--tb-s0`…`--tb-s5` | #ECEAE4 → #15140F | Rampa gris del mapa del Tablero |

Los alias legacy (`--texto`, `--verde`, `--azul`, `--slate-*`…) apuntan a estos. No usarlos en código nuevo.

## 4. Espacio y radios

- Espaciado base 4: `--s-1` 4 · `--s-2` 8 · `--s-3` 12 · `--s-4` 16 · `--s-5` 24 · `--s-6` 32 · `--s-7` 48 · `--s-8` 64 · `--s-9` 96.
- Tres radios: control `--r-ctl` 6, tarjeta `--r-card` 8, panel `--r-panel` 12. `--r-full` 999 solo en lo que no es botón ni chip. `--r`, `--r-lg`, `--r-sm` son alias de 6 y 12.
- Margen lateral de pantalla `--margen` 32; 16 en el celular. Ancho máximo de contenido `--content-max` 740.
- Sombra: `--shadow-sm` es ninguna; `--shadow-md` solo en menú, hoja y toast.
- Toque: `--tap` 44 para todo accionable; `--tap-min` 36 solo en chips de filtro densos.

## 5. Botones

- Lleno: `.btn-principal` y `.btn-primary`. Fondo `--brand`, texto `--surface`, 15 · 500, radio de control, relleno 14 × 18, mínimo 44 de alto, sin sombra. Hover `--brand-ink`. Uno por pantalla. `.rojo` es el destructivo (`--red`).
- Suave: `.btn-neutro`, `.btn-accion`, `.btn-sm`, `.tv-btn`, `.vc-btn`, `.ds-btn.suave`. Fondo `--surface-2`, texto `--ink` (o `--ink-2`), 14 o 15 · 500, radio de control, mínimo 44 (`.btn-sm` 36). Hover `--surface-3`.
- De texto: `.btn-texto`. Sin fondo ni borde, `--ink-3`, 14 · 500, relleno 10 × 12, mínimo 44. Hover `--surface-2` y `--ink-2`. Para «Cancelar», «Volver», escapes discretos.
- Solo icono: `.btn-icono`, cuadrado de 44, `--ink-3`; `.peligro` en `--red`.
- Apagado: opacidad .5 y sin transformación. Ningún botón en píldora ni con sombra.

## 6. Filtros, selector de vista y respuestas del formulario

- Filtro (`.bq-est`, `.bq-op`, `.prc-f`, `.person-filter button`): texto plano, sin caja ni borde, 14 o 15, radio de control. Al señalarlo se subraya o se aclara el fondo.
- Lo elegido en un filtro: `--surface-2` y 500. Lo elegido como respuesta de un formulario o de un diálogo (`.radio-opcion`, `.chip`, `.au-chip`): blanco `--surface` con filete interior de 2 px en `--ink` y texto en tinta (2026-12-30). En negro lleno competía con el único botón lleno de la pantalla. Nunca amarillo.
- El panel de filtros del celular abre opciones en renglones de 48 con casilla de 20 y la marcada en 500.
- Selector de vista (`.ag-seg`, `.adm-segm`, `.tb-seg`, `.ruta-seg`): riel `--surface-2` de 2 px, radio 8; el activo es una placa blanca en 500, sin sombra.
- Opción única del formulario (`.radio-opcion`): `--surface-2`, 14 · 500, mínimo 44; la marcada en blanco con filete de 2 px. Apagada sin elegir: texto `--ink-4`, sin opacidad. Sin edición, la marcada se sigue leyendo y la otra se apaga.
- Respuesta del formulario de audiencia (`.au-res-op`): renglones de 44 separados por `--line`, sin caja; la elegida en `--surface-2` y 500. Casilla con `accent-color: var(--ink)`.
- Casilla (`.check-tap`): la caja mide 18; el `label` mide 36. En el celular, los chips del formulario suben a 44; los de filtro se quedan en 36.
- Las personas se eligen con botones; las listas largas que no son personas (comunas, barrios), con lista desplegable. En el celular van en el panel «Filtros», y el botón dice lo que se está viendo.

## 7. Campos y foco

- Campo (`.input-campo`, `select`, `textarea`): placa `--surface`, filete 1 px `--line-2`, radio de control, relleno 11 × 14, 16 · 400 en `--ink`, mínimo 44 de alto. Placeholder `--ink-4`.
- Al foco: borde `--ink` y anillo interior de 1 px `--ink`. Sin halo de color.
- Rótulo (`.input-label`): 14 · 400 · `--ink-3`, 6 px encima del campo.
- Foco de teclado: `outline: 2px solid var(--brand)`, desfase 2 px, en toda la app.
- Grupos de opciones: la flecha solo mueve el foco; elige Espacio, Enter o el toque. Pasar por una opción nunca cambia datos. El filete de la elegida va con `box-shadow`, sin tocar su `outline` (es el foco).
- Texto seleccionado: `--valla` con `--valla-ink`.

## 8. Etiquetas de estado

- Siempre anillo o punto más palabra. Anillo (`.anillo`) de 15 px: `--ink-4` pendiente, `--amber` asignado, `--info` iniciado, `--green` completado. Punto (`.ph-est i`, `.ent-dot`, `.sec-ind-*`) de 10 px.
- Etiqueta (`.badge-suave`, `.estado-badge`, `.ep-*`): 14 · 400, relleno 3 × 10, radio 4 px, tinte de fondo y texto en el color: `--info`/`--info-bg`, `--green-ink`/`--green-bg`, `--amber`/`--amber-bg`, `--red`/`--red-bg`, `--ink-3`/`--surface-2` para lo neutral.
- En la cabecera de la visita, el estado es anillo y palabra sin caja (`.nv-header .estado-badge`).
- Rojo solo si hay urgentes (`.home-al-n.urg`, demora ≥ 5 días hábiles, error). Lo que falta, «vencida» y la prioridad alta van en tinta. Lo completado se atenúa, no se sella.
- «Hoy» (`.la-hoy`, `.ph-hoy`): etiqueta negra, `--ink` sobre `--surface`, o filete de tinta. Nunca amarillo.

## 9. Ventanas, menús y avisos

- Diálogo (`.dlg`): placa `--surface`, filete `--line`, radio de panel, `--shadow-md`. En el celular es una hoja que sube desde abajo; desde 700 px se centra con alto máximo de 90 vh. El velo es tinta al 45 % con desenfoque de 2 px.
- El icono dice qué pasó (verde, rojo, ocre, azul); el botón dice qué se hará. Un aviso de error no pinta el botón de rojo.
- Menú de cabecera (`.cab-menu`): placa con filete 1 px `--line-2` y `--shadow-md`; opciones en 15 · 400.
- Toast (`.bq-toast`): tinta sobre `--paper`, 14, radio 6, abajo al centro. Aviso pálido (`.ph-bloq-aviso`, `.adm-pie-aviso`) en `--valla-bg` con texto en tinta.
- Enlace de acción (`.fv-lnk`, `.la-enl`, `.ct-enl`, `.ra-enl`…): 500, sin subrayado; al pasar el puntero, subrayado con desfase de 3 px. Dentro de una frase (`p`, `li`), subrayado siempre en `--ink-4`.

## 10. Tarjetas, listas y tablas

- Tarjeta única (`.tv`, visita-card.jsx): dirección, lugar, una referencia, persona y estado; sin faltantes ni demoras. Placa `--surface`, filete `--line-2`, radio de tarjeta, relleno 12, sin sombra, 8 px entre tarjetas. Elegida: filete interior de 2 px `--ink`.
- Placa de la siguiente visita (`.mv-sig`): `--valla`, texto `--valla-ink`, radio de panel, relleno 16, sin filete. Sus acciones miden 52: «Iniciar» lleno de tinta; «Cómo llegar» en tinta al 12 %.
- **Renglón de caso** (`CaseCard density="lista"` dentro de `.casos`): el de Inicio, Mis visitas y Buscar, y el de cualquier lista de casos nueva. Arriba, dirección (16 · 700) y estado; abajo, lugar · número y persona; la acción, a la derecha. Filetes, sin cajas ni separación. Bajo 20rem de ancho, estado y persona bajan a su propio renglón. La tarjeta en bloque queda para las columnas de la semana.
- Lo primero es el trabajo: en el celular, los conteos y resúmenes van después de la lista, no antes.
- Panel (`.card`, `.form-seccion`, `.ind-fila`): placa con filete `--line-2` y radio de panel; título 16 · 700. Grupos con rótulo plano, no con tarjeta.
- Lista: carril `--carril`; fila con `--line` arriba, 15 · 400 `--ink`, hover `--paper`; cabecera de 40 px en 13 · 400 `--ink-3`. Renglón vacío: 16 · `--ink-3`, sin sombra.
- Tabla (`.bqt-tabla`, `.la`): cabecera fija con filete de 2 px `--ink`, 14 · 400 `--ink-3`; celdas de 40 px con filete `--line`, texto `--ink-2`; hover `--paper`. En Audiencias, bajo 53.75rem la fila se arma en cinco renglones y bajo 17rem cada dato en el suyo.

## 11. Celular

- Desde 899 px hacia abajo: `--margen` 16; barra inferior de 72 px con pestañas en `--ink-3` y la activa en `--ink` · 500 con raya superior de 3 px `--valla`. Desde 900 px, barra lateral: ítem activo sobre placa con borde izquierdo `--valla`.
- Toques a 44: botones, campos, chips del formulario, acciones de tarjeta, flechas de semana. Excepción: chips de filtro a 36 (`--tap-min`).
- Las hojas y listas van a sangre (sin margen lateral ni radio). El buscador pasa a su propio renglón.
- La letra está en rem: crece con la que elija la persona, y los contenedores (`@container`) reacomodan el contenido antes de que se monte.

## 12. Excepciones

- Hoja impresa de la norma (`.cnp-*`, `.cn-hoja-print`, `@media print`): cartas sin margen, medidas en pt (9.6 pt el cuerpo, 17 pt · 700 el título), `--font-cond` Barlow Semi Condensed y franja `--valla` de 2.2 mm arriba. La prueba automática la excluye.
- Hoja oficial del informe F-GGO-43: vive en `informe/editor.css` y sigue el Word de la Alcaldía. No tocarla.
- Dibujos en SVG (mapa del Tablero, escáner, marca del login, anillos, iconos): pueden fijar trazo y uso `--valla` / `--valla-bg` como luz o selección sobre el mapa. El texto dentro de `<text>` y `<tspan>` puede llevar tamaño propio.

## 13. Qué revisa la prueba automática

`tests/lenguaje-visual.test.js` lee `styles.css` sin comentarios y falla si:
1. La hoja no se lee completa (menos de 2000 reglas).
2. Alguna regla fuera de `.cnp-*` escribe un peso mayor a 600 o `bold`; el 700 solo entra por `--p-clave`.
3. Alguna regla fija `font-size` en píxeles (deben salir de `--fs-*` o `--t-*`).
4. Alguna regla fuera de `:root` nombra una familia (Barlow, Arial, Georgia, serif).
5. Hay `text-transform: uppercase` o `letter-spacing`.
6. Un botón, chip o filtro usa `--r-full` o 99 px de radio.
7. Una variable usada no existe, una llave no cierra o hay un tamaño suelto en rem.
8. Algún `.jsx` fija por su cuenta tamaño en px/rem/em, peso 700 u 800, mayúsculas o separación de letras (salvo en `<text>` y `<tspan>`).

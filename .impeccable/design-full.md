---
name: Control Urbano · Inspección N°9
description: Sistema visual «Valla de obra» de la PWA de inspección de control urbano de Bello.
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
  brand-ink: "#2E2C25"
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
typography:
  display:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, Barlow, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1.05
  headline:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, Barlow, sans-serif"
    fontSize: "30px"
    fontWeight: 800
    lineHeight: 1.05
  title:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, Barlow, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Barlow, sans-serif"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.55
    fontFeature: "tnum"
  list:
    fontFamily: "Barlow, sans-serif"
    fontSize: "15px"
    fontWeight: 500
  label:
    fontFamily: "Barlow, sans-serif"
    fontSize: "13px"
    fontWeight: 600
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
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "14px 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.brand-ink}"
  button-tint:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.brand-ink}"
    rounded: "{rounded.ctl}"
    padding: "9px 14px"
    height: "44px"
  button-neutral:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.ctl}"
    padding: "11px 16px"
    height: "44px"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    padding: "0 13px"
    height: "36px"
  chip-selected:
    backgroundColor: "{colors.valla-bg}"
    textColor: "{colors.ink}"
  visit-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "12px"
  next-visit-plate:
    backgroundColor: "{colors.valla}"
    textColor: "{colors.valla-ink}"
    rounded: "{rounded.panel}"
    padding: "16px"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "14px 18px 18px"
---

# Design System: Control Urbano · Inspección N°9 — «Valla de obra»

Documentado el 2026-10-28 a partir del artefacto construido (`styles.css`, bloques «VALLA DE OBRA
01–08», `index.html`, los INFORME de las TASK 01–08 y la revisión final medida,
`INFORME-valla-revision-final.md`) y publicado en `main` el 2026-10-30; puesto al día el 2026-12-10
al formato canónico (mismo contenido, títulos estándar y tokens en el encabezado). El contrato de
dirección vive en `.impeccable/surfaces/index-html.md`; la estructura conservada es la de la
revisión de arquitectura 2026-10-27 (`../docs/REVISION_ARQUITECTURA_2026-10-27.md`).

Los tokens del encabezado son los de `:root` en `styles.css`; si cambian ahí, cambian aquí.

## Overview

**Creative North Star: "La valla de obra"**

La app se lee como la **valla informativa** que el inspector verifica en cada obra. Rechaza el
tablero de oficina encogido en el teléfono: **un foco por pantalla**, datos rotulados,
**legible al sol**. Campo primero (`PRODUCT.md`, principio 1): lo que el inspector necesita en
la calle manda sobre lo que el admin quiere ver; la oficina tiene pantalla grande para adaptarse.

El mundo (contrato, OWN-WORLD): placa blanca sobre fondo papel, tinta casi negra, **amarillo de
obra solo donde se señala lo activo**, estados en azul/verde/ámbar/rojo con su palabra, Barlow +
Barlow Semi Condensed, cinco tamaños de letra, filetes de 1 px, radio 8–12.

Lo que el sistema **no es**:

- **No es un tablero de oficina encogido**: un foco por pantalla; la oficina se adapta a la
  pantalla grande, no al revés (contrato THESIS; `PRODUCT.md` principio 1).
- **El amarillo no es un color de estado**: los estados van en azul/verde/ámbar/rojo con su
  palabra (ver Colors).
- **La hoja del informe F-GGO-43 queda fuera del sistema**: sigue igual al Word de la Alcaldía
  (10/11/14 px incluidos, decisión de la TASK 07); el rediseño pinta solo el cromo del generador.
- **Nada desaparece** (contrato STORY). Lo completado conserva su contenido, atenuado.
- Los logos institucionales y los nombres F-GGO-46 / F-GGO-43 no cambian (`PRODUCT.md`).

**Key Characteristics:**

- Placa blanca con filete de 1 px sobre papel; sin sombras en las placas.
- Tinta para la acción; amarillo `valla` solo para lo activo, lo elegido y la placa de la siguiente visita.
- Estado siempre duplicado: forma (anillo o punto) + palabra; el color solo no basta.
- Condensada para lo que se busca con la vista (direcciones, horas, títulos); Barlow para leer.
- Toques de 44 px en el celular; la regla es del pulgar, no del mouse.

## Colors

Paleta de obra: tinta y papel, un amarillo de firma y cuatro colores de estado que nunca se cruzan
con él. Declarados en `:root` (`styles.css`); todo valor nuevo sale de aquí.

### Neutral

- **Tinta** (`ink` #15140F): texto principal y la acción principal llena (`--brand` es alias de tinta).
- **Tinta 2 / 3 / 4** (#2B2923 / #4A4740 / #6B675E): tinta secundaria; texto secundario, rótulos e
  iconos neutros; texto terciario y placeholders (≥5:1 sobre papel).
- **Filete** (`line` rgba(21,20,15,.10)) y **filete nítido** (`line-2` rgba(21,20,15,.18)): bordes;
  los filetes de 1 px de placa van en el nítido.
- **Papel** (`paper` #F6F5F2): fondo de la app. **Placa** (`surface` #FFFFFF): tarjetas, paneles,
  menús, hojas.
- **Neutro destacado** (`surface-2` #ECEAE4): selección neutra y fondo de los botones en tinte
  (`--brand-bg` apunta aquí: ya no es amarillo). **Neutro marcado** (`surface-3` #E0DED7).
- **Carril** (`carril` #EFEEEA): fondo de columna de día y de lista; opaco a propósito.
- **Tinta de hover** (`brand-ink` #2E2C25): hover de la acción llena.

### Firma

- **Amarillo de valla** (`valla` #F2C200) con su texto `valla-ink` #15140F (10,97:1): la placa de la
  siguiente visita, lo activo y la selección.
- **Amarillo pálido** (`valla-bg` #FFF4C2): la misma firma rebajada para el día de hoy, lo
  seleccionado (día de la tira, chip, sugerencia) y el contorno de foco. Nunca un botón.
- `--brand-glow` rgba(242,194,0,.45): la firma en los anillos de foco; acompaña el foco, no señala estado.

### Estados

- **Azul** (`info` #1F5FBF / `info-bg` #E4ECF8): iniciada, informativo.
- **Verde** (`green` #1E7A46 / `green-bg` #E2F0E7 / `green-ink` #17603A): completada, éxito.
- **Ámbar** (`amber` #A35200 / `amber-bg` #FBEBD9): asignada, atención; naranja tostado, **distinto**
  del amarillo de la valla.
- **Rojo** (`red` #C8261E / `red-bg` #F8E3E1): error y urgente.

### Named Rules

**The Yellow Rule (la regla del amarillo).** `valla` pleno solo está permitido en:

1. La **placa de la siguiente visita** (`.mv-sig`).
2. El **ítem o pestaña activa**: raya superior de la pestaña, borde izquierdo del ítem lateral,
   subrayado de pestaña de Administración, «hoy» de Audiencias.
3. La **selección**: `.tv.sel` (filete interior de 2 px), radio de la opción elegida en «Pedir cita»,
   `::selection` global.
4. El **botón del Login** (`.btn-login`: es la única acción de esa pantalla).
5. El **círculo de iniciales del perfil** (`.cab-perfil`; TASK-valla-01, línea 16).

En el formulario no hay nada activo que señalar: cero `valla`. La revisión final verificó la regla
midiendo el DOM: ningún amarillo fuera de los cinco usos (`INFORME-valla-revision-final.md:94-97`).

**The Pale Yellow Rule.** `valla-bg` tiene tres usos: la cabecera del día de hoy, lo seleccionado y
el foco. **Nunca en un botón**: hasta el 2026-10-28 era el fondo de «Ver PQR», «Ruta», «Revisar
informe»… y gastaba la firma en acciones secundarias (decisión del usuario).

**The Status Rule.** El amarillo nunca es estado; los estados van en azul/verde/ámbar/rojo y
siempre con su palabra. **Rojo solo para lo urgente**: audiencia en ≤3 días, demora de ≥5 días
hábiles y errores. «Falta: …», «vencida» y los contadores de pestaña van en tinta.

## Typography

**Display / Title Font:** Barlow Semi Condensed (600–800; `--font-cond`, cae a Arial Narrow), para
direcciones, títulos de pantalla, rótulos de grupo, cifras grandes, horas y radicados: lo que se
busca con la vista.
**Body / Label Font:** Barlow (400–700; `--font-sans`), para todo lo que se lee: cuerpo,
formularios, listas y botones. Carga en `index.html`.

No hay tercera letra ni serif: `--font-serif` y `--font-mono` son alias de las anteriores. El
cuerpo activa `font-variant-numeric: tabular-nums` en toda la app.

### Hierarchy

Solo seis tamaños (`--fs-1…5`, `--fs-display`); nada por debajo de 13 px. La revisión final no
encontró tamaños fuera de escala.

- **Display** (condensada 800, 40 px): display; casi sin uso en pantallas de trabajo.
- **Headline** (condensada 800, 30 px, `--fs-5`): la dirección de la placa; la hora grande de una cita.
- **Title** (condensada 700, 22 px, `--fs-4`): dirección de ficha, cifras, títulos de pantalla.
- **Body** (Barlow 500, 17 px, `--fs-3`, interlínea 1,55): base del `body`; títulos de sección y
  panel; la dirección de una ficha de caso en condensada 700.
- **List** (Barlow 500–600, 15 px, `--fs-2`): texto de lista, chips, dirección en renglón, botones.
- **Label** (Barlow 600, 13 px, `--fs-1`): etiquetas de campo, metadatos, estado de la tarjeta.

## Layout

- **Espaciado** en base 4: `--s-1…9` = 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96.
- **Cortes:** <900 px celular (pestañas abajo, hojas desde abajo, tablas como tarjetas); ≥900
  barra lateral; ≥1200 paneles al lado (la cita de Audiencias, la ficha en Buscar y Mis visitas);
  Inicio crece hasta 1800 px desde 1900 de ventana.
- **Toques de campo:** **mínimo 44 px en el celular** (`max-width: 899px`, bloque «VALLA DE OBRA
  08»); en escritorio los controles quedan como estaban. Los controles densos en fila (chips de
  filtro) usan `--tap-min` 36 px. La placa sube a 52 px. La revisión final lo verificó midiendo el
  DOM a 390 px: 0 toques bajos en los tres roles.
- **Tablas que se angostan:** sueltan columnas según su propio ancho (contenedor), empezando por lo
  que el panel de al lado ya muestra; nunca desplazamiento de lado (tabla de Audiencias, 2026-12-10).

## Elevation & Depth

Plano con filetes: las placas del sistema van **sin sombra**, con filete de 1 px en `line-2`. Las
dos sombras quedan para lo que flota sobre la página.

**Shadow Vocabulary:**

- `--shadow-sm` (`0 1px 2px rgba(21,20,15,.05), 0 1px 1px rgba(21,20,15,.03)`): menús y piezas pequeñas.
- `--shadow-md` (`0 12px 28px -12px rgba(21,20,15,.18), 0 2px 4px rgba(21,20,15,.04)`): paneles al
  lado (la cita en Audiencias ≥1200) y hojas.
- Velo de las hojas modales: `rgba(31,27,22,.45)`.

## Shapes

- **Radios del sistema:** `--r-ctl` 6 (controles), `--r-card` 8 (tarjetas, botón lleno), `--r-panel`
  12 (paneles, hojas, la placa). Heredados que quedan mientras migran: `--r-sm` 6, `--r` 10,
  `--r-lg` 16, `--r-full` 999 (chips).
- **Filetes:** 1 px en `line` / `line-2` en placa, menús y chips. Excepción: la placa de la
  siguiente visita va sin filete; «hoy» en la Semana lleva borde de tinta de 2 px.
- **Raya lateral de 3 px en amarillo** solo para lo activo: el menú lateral, la candidata elegida en
  Norma y «hoy» en Audiencias. No decora avisos ni cajas.

## Components

### Botones

**Un botón lleno por pantalla.** El lleno (`.btn-principal`) es de tinta con texto blanco, 44 px,
radio 8; hover en `brand-ink`, `:active` escala 0,98, deshabilitado al 50 %. Las acciones
secundarias van en **tinte** (`.btn-accion`, fondo `surface-2`, texto `brand-ink`, 13/600) o
**neutro** (`.btn-neutro`, fondo `surface-2`, texto `ink-2`, 15/600). En la tarjeta de visita la
acción va en tinte; llena solo en la placa de la siguiente visita. En el formulario el único lleno es
«Guardar». Un botón apagado dice por qué en un solo aviso (`.ent-motivo`).

### Chips

Píldoras de 36 px (`--tap-min`; 44 en el celular) con filete `line-2`. Seleccionado: `valla-bg` con
borde de tinta, o tinta llena en los filtros de estado; el estado va en `aria-pressed`.

### Tarjeta única (`CaseCard`, `.case-*`) — 2026-12-21

**Una sola tarjeta para visitas y audiencias** en Inicio (semana y día), la Agenda de visitas (Lista,
Semana, «Por agendar»), Audiencias (Semana y Mes) y Buscar (`CaseCard`, `visita-card.jsx`; el texto
sale de `caseCardLines` / `caseReference` en `utils.js`, no se arma en cada pantalla). Dice, en este
orden y nada más:

1. hora y tipo, si aplica (`.case-when`: «9:00 · Inspección al lugar», «Audiencia»);
2. **dirección** en condensada 700 (`.case-title`, botón que abre la ficha);
3. barrio · comuna (`.case-place`);
4. **una** referencia (`.case-ref`): el expediente o, si no hay, el radicado (u orden);
5. persona (punto de su color + nombre; «Tú» para quien mira) y el estado con su anillo y palabra.

**Sin faltantes ni información adicional** (decisión del usuario): ni demoras («N días sin…»),
ni «Falta: …», ni prioridad, ni «Lista para cerrar», ni fecha de radicado. Eso vive en la ficha y el
formulario. La única línea extra permitida es la que explica por qué salió un resultado de Buscar
(«coincide en orden de policía: …»).

Densidades: `bloque` (listas), `renglon` (filas de tabla ≥900; flex debajo) y `chip` (celdas del Mes).
La acción, si la hay, va al pie a la derecha en tinte (`.case-move`: «Iniciar», «Asignar», «Mover»).
Elegida: filete de tinta (`.case-card.sel`) con `aria-current`. Con más de 3 por día, «Ver N más»
(`.case-more`). La tarjeta vieja `TarjetaVisita` (`.tv-*`) queda solo donde no se ha migrado.

**Color por persona** (`colorResponsable`): ciruela `#7A4B6E`, verde azulado `#2F6F6A`, pizarra
`#55606B`, asignados por **orden alfabético** del nombre, igual en todas las pantallas. Nunca café,
ocre, azul, verde ni rojo (son acción o estado).

### Filtros de persona (`PersonFilter`)

Inspectores y sustanciadores se filtran con **botones visibles**, no con una lista desplegable:
«Todos» y un botón por persona con su punto de color, 38 px (44 en el celular), seleccionado en
`valla-bg` con `aria-pressed`. «Inspecciones al lugar» va aparte (`.inspection-toggle`).

### Ficha de la visita (`ficha-visita.jsx`, `.fv-*`) — 2026-12-21

La misma en Buscar, «Ver datos», Mis visitas y el Tablero. Arriba, fijo: anillo + estado (con varias
visitas, el selector «Visita N ▾» y, si esta está cerrada, el enlace a la que sigue viva), dirección
a 30 condensada, barrio · comuna y, si es inspección al lugar, «Inspección al lugar · día · hora».
Una sola acción llena. El caso en **dos renglones** (`.fv-caso-l`): expediente, radicado, visita N,
fecha de visita y prioridad; luego inspector y denunciante. **Sin demoras ni pendientes**: ni
«Para cerrar la visita», ni «Falta», ni «Aún sin diligenciar», ni «Sin iniciar / Sin completar» en el
recorrido; solo «Programada para el …» cuando la fecha es futura. Cada bloque sale solo con lo
diligenciado. Las coordenadas no se muestran: «Punto GPS» y «Copiar ubicación» bajo el mapa. La
gestión del admin son botones de acción y un «Más» (Desasignar, Agregar reiterado, Anular radicado,
este en rojo) en la misma barra.
### Placa de la siguiente visita (`.mv-sig*`) — componente de firma

Vive en **Mis visitas** (Inicio es de admin y supervisor). Es el único elemento con fondo amarillo
pleno: fondo `valla`, texto `valla-ink`, radio 12, padding 16, sin borde. Dirección en condensada
800 a 30 px, envuelve a dos renglones, no se corta. Radicado · barrio · comuna en Barlow 600 a 17.
Acciones a 52 px: «Iniciar» lleno de tinta (18,44:1) y «Cómo llegar» al 12 % de tinta (8,69:1). La
cita urgente va en tinta 700, no en rojo (`red` sobre `valla` mide 3,33:1). Selección en escritorio:
filete exterior de 3 px de tinta (el amarillo sería invisible). Con un panel al lado pasa a tinte
(`.mv-sig.con-panel`).

### Puntos de estado

Punto de 10 px con su palabra: secciones del formulario y entregables (verde listo, ámbar
pendiente, gris no aplica, rojo error; `.sec-ind-*`, `.ent-dot`) y cupos de Audiencias (libre
`green`, por apartar `amber`, citado `info`, bloqueado **aro** `ink-4`; `.au-cl-punto`). Los cupos no
usan los anillos de la visita: «Libre» con el de Completada se leía como «ya está hecho».

### Cabecera y navegación

| Elemento | Regla |
|---|---|
| Cabecera móvil (<900) | barra **negra** de tinta de 56 px, «Control Urbano» en placa condensada 700, ↻ en placa, logo sobre placa blanca de 32 px; el error de ↻ va en `red-bg` (el rojo no llega a 4,5:1 sobre negro) |
| Pestañas abajo | 72 px; la activa: texto tinta 600 + **raya superior amarilla de 3 px** (18 %–82 % del ancho); inactivas `ink-3`; sin fondo; como mucho 5 (Agenda va al menú) |
| Barra lateral (≥900) | ítem activo: placa blanca + **borde izquierdo amarillo de 3 px**; «+ Nueva visita» lleno de tinta |
| «+» (fab) | negro de 56 px, suma la franja de gestos; menús en placa con filete |
| Menú de perfil | iniciales en círculo `valla`; menú en placa, opciones a 48 px |
| Login | placa blanca con el escudo de Bello, botón lleno de `valla` |

### Hojas y paneles (Audiencias, 2026-12-10)

Hojas modales en placa, radio 12, desde abajo en el celular. **Pedir cita, Cita y Decretar
inspección** tienen la misma forma: arriba lo que manda (fecha y hora grandes en la cita; la
dirección del caso en las otras), el caso como ficha (`FichaCasoAU`: dirección en condensada 700;
debajo, en gris, expediente o «Sin expediente», radicado, fecha de radicación y barrio) y las
acciones en una columna de botones neutros. Sin cajas de color: «Cita confirmada» solo al
reservar, en verde y como palabra; una cita que ya existe no lo repite; la pasada dice «Ya pasó».
«Pedida por» y «Liberar cita» (rojo, texto) van al pie. La hoja que llega desde un caso deja ese
caso fijo.

### Esperas

Esqueletos que calcan la tarjeta `.tv`, la placa (en blanco con filete), el renglón de la Semana y
los bloques de Administración y la Agenda; barrido de 1,6 s, quieto con movimiento reducido
(`Esqueleto`, `.esq`). Escalera: nada hasta 0,4 s, esqueleto, aviso a los 3 s, «La señal está
lenta» a los 10 s (`escalonEspera`). Barra de actividad de 3 px. Ninguna espera usa amarillo ni rojo.
Un molde de error (`ErrorCarga`): frase clara, qué hacer, «Reintentar» en tinte.

## Do's and Don'ts

### Do:

- **Do** duplicar cada estado con forma y palabra (anillo o punto de 10 px + texto).
- **Do** dejar un solo botón lleno por pantalla; lo demás en tinte o neutro.
- **Do** llevar los toques a 44 px en el celular (36 px en chips de filtro, 52 en la placa).
- **Do** poner direcciones, horas y títulos en Barlow Semi Condensed, y el texto para leer en Barlow.
- **Do** contar el tiempo con un solo reloj, desde la asignación: «N días sin iniciar / sin completar», solo en Alertas y el Tablero; nunca en la tarjeta ni la ficha.
- **Do** hacer que un control apagado diga por qué, en un solo aviso.
- **Do** dejar que una tabla angosta suelte columnas antes que desplazarse de lado.

### Don't:

- **Don't** usar `valla` fuera de sus cinco usos, ni `valla-bg` en un botón.
- **Don't** usar el amarillo como color de estado, ni el rojo para lo que no es urgente o error.
- **Don't** anidar tarjetas: «Predio», «Norma POT» y «Revisión del texto» son bloques planos
  separados por una línea; la única caja dentro de una sección es la ficha catastral.
- **Don't** usar letra por debajo de 13 px ni fuera de la escala de seis tamaños.
- **Don't** poner sombras en las placas: llevan filete de 1 px.
- **Don't** repetir avisos que el contexto ya dice («Cita confirmada» en una cita existente,
  «sin asignar», conteos «N de M»).
- **Don't** tocar la hoja del informe F-GGO-43: sigue el Word de la Alcaldía.
- **Don't** armar una tarjeta propia en una pantalla nueva: usa `CaseCard`, y si le falta algo, se agrega ahí.
- **Don't** poner conteos de resumen sobre las vistas («N esta semana», «N por gestionar»): la lista ya los dice.

## Movimiento

Las transiciones son **cortas (0,08–0,35 s)** y solo donde comunican estado: menús, hoja del
informe, sello. Las esperas suman dos que dicen «sigo trabajando»: el barrido del esqueleto (1,6 s)
y la barra de actividad. El bloque global `@media (prefers-reduced-motion: reduce)` reduce
animaciones y transiciones a 0,01 ms sin romper las que comunican estado (`PRODUCT.md`).

## Decisiones registradas

### 2026-10-28 (revisión con skills, resuelta por Claude)

Decisiones del usuario sobre lo que encontró la revisión (`INFORME-revision-skills.md`), medidas en
los bancos a 375/390, 1366/1440 y 1920:

| Regla | Qué quiere decir | Dónde |
|---|---|---|
| **Un botón lleno por pantalla** | La acción de cada tarjeta (`.tv-btn`) va en tinte; llena solo en la placa de la siguiente visita. En el formulario el único lleno es «Guardar»: «Generar»/«Abrir» de los entregables van en tinte | `.tv-btn`, `.nv-entregables .ent-btn` |
| **Rojo solo para lo urgente** | Audiencia en ≤3 días, demora de ≥5 días hábiles y errores. «Falta: …», «vencida», contadores de pestaña van en tinta | `.nv-falta`, `.adm-tab-n` |
| **Un solo reloj** | Desde la asignación: «N días sin iniciar» / «N días sin completar»; pendiente sin asignar = «sin asignar» | `_tvDias` (`utils.js`) |
| **Puntos de estado de 10 px** | Mismo punto en secciones del formulario (verde completa / ámbar pendiente, ya no ✓) y entregables; centrado con el título | `.sec-ind-*`, `.ent-dot` |
| **Sin tarjetas anidadas** | «Predio», «Norma POT» y «Revisión del texto» son bloques planos separados por una línea dentro de su sección; la única caja es la ficha catastral | `.predio-panel`, `.norma-panel`, `#nv-revisar-bloque` |
| **Por qué está apagado** | Un «Generar» deshabilitado dice el motivo en un solo aviso (`.ent-motivo`); sin carpeta de Drive no se pintan botones apagados | `nueva-visita.jsx` |
| **Formulario más corto, todo visible** | Art. 135 en rejilla (`.chips-rejilla`), ficha catastral resumida con la ubicación confirmada, mapa con tope de 400 px, fotos en una fila con «+N» | `styles.css`, `nueva-visita.jsx` |
| **Leyenda del mapa por capa** | Un renglón por color (retiro, amenaza, suelo de protección, DRMI) y solo la categoría que cae en el pin, con nombre limpio | `leyendaPOTPorCapa` (`utils.js`) |
| **Agenda en el menú del celular** | Abajo, como mucho 5 pestañas | `app.jsx` |

### Audiencias (revisión del 2026-11-04)

| Regla | Qué quiere decir | Dónde |
|---|---|---|
| **Los cupos no usan los anillos de la visita** | El cupo lleva un **punto de 10 px** con su palabra: libre `green`, por apartar `amber`, citado `info`, bloqueado **aro** `ink-4` (forma distinta, no solo color) | `.au-cl-punto` |
| **Un botón lleno** | «Pedir cita» es el único lleno; «Agregar cupos» va en tinte | `.au-btn-pedir`, `.au-cl-agregar` |
| **Vistas ≠ filtros** | Vistas en control segmentado (44 px en celular); sustanciador en chips con `aria-pressed` | `.au-seg`, `.au-filtro` |
| **Dos personas, con rótulo** | En una fila con inspector y sustanciador: «Insp. …» y «Sust. …» | `_auInsp`, `_auSust` |
| **Bloquear, en Cupos** | El admin bloquea desde la vista Cupos: cupos marcados, «Bloquear el día» y «Días sin audiencias». El supervisor conserva «Días sin audiencias» en la cabecera | `VistaCupos` |
| **Celular: la barra hace el lote** | Los cupos libres y por apartar no repiten «Bloquear»/«Eliminar» en la fila: se marcan y se usa la barra de abajo | `.au-cl-act-lote` |
| **Riel del admin** | ≥1200 a la derecha; más angosto, **arriba** | `.au-riel` |
| **Cita pasada** | Dice «Ya pasó» en neutro, no «Cita confirmada» (2026-12-10: la cita vigente tampoco lo dice) | `.au-pconf.pasada` |

### Esperas (2026-11-04)

Propuesta de estados de carga aprobada por el usuario (barrido animado; peldaños y cascarón
decididos por Claude). Las piezas viven en `espera.jsx` y en el bloque «VALLA DE OBRA · ESPERA» al
final de `styles.css`.

| Regla | Qué quiere decir | Dónde |
|---|---|---|
| **Nunca en blanco** | `index.html` trae un cascarón estático dentro de `#root`: cabecera negra, la forma de la primera pantalla del rol guardado y las pestañas; sin sesión, el fondo del Login. React lo reemplaza al montar | `#cu-cascaron`, `.casc-*` |
| **La forma antes que el dato** | Esqueletos que calcan la tarjeta, la placa, el renglón de la Semana y los bloques de Administración y Agenda. Cabecera, chips y filtros se pintan desde el principio; los conteos esperan con «—» | `Esqueleto`, `.esq` |
| **Escalera** | 0–0,4 s nada; desde 0,4 s el esqueleto; desde 3 s el aviso dice qué espera; desde 10 s, «La señal está lenta». El tope es el de `api.js` (20 o 45 s) y ahí manda el error | `escalonEspera` (`utils.js`), `useEscalera` |
| **Cada toque responde** | Abrir una visita: filete interior de tinta y «Abriendo» en su botón, las demás se apagan, corre la barra de actividad; a los 10 s, «Cancelar» vuelve a la lista | `irContinuar` (`app.jsx`), `.tv.abriendo` |
| **Barra de actividad** | 3 px: papel en el borde de la cabecera negra (celular), tinta arriba de todo (escritorio) | `BarraActividad` |
| **El aviso flota** | Abajo, a la altura del «+» | `.aviso-espera` |
| **Un molde de error** | Frase clara, qué hacer, «Reintentar» en tinte; el error técnico en el `title` | `ErrorCarga` |
| **Agenda sin esperar al servidor** | Las candidatas se calculan en el equipo sobre la copia local de BD VISITAS (`candidatasAgenda`, con prueba de paridad) y las reglas salen de su copia local | `programacion.jsx`, `utils.js` |
| **Lo que llega, se pinta** | Administración lee equipo, visitas y actividad por separado; cada pestaña espera solo lo suyo | `ADM_REQUIERE` (`admin.jsx`) |
| **Progreso con cuenta** | La descarga del mapa y del POT y la cola pendiente van en placa con filete, barra en tinta y la cuenta en palabras; sin emoji, sin sombra, sin botón lleno en ámbar | `.aviso-progreso`, `.cola-offline` |

## De dónde sale cada decisión

- **Contrato de dirección** `.impeccable/surfaces/index-html.md`: tesis, OWN-WORLD (paleta,
  tipografía, escala, filetes, radio), STORY (sello, placa con dirección enorme), FIRST VIEWPORT
  (barra negra 56 px, pestañas 72 px, placa en Mis visitas), FINISH (este documento).
- **Revisión de arquitectura 2026-10-27** (`../docs/REVISION_ARQUITECTURA_2026-10-27.md`): tarjeta
  única (decisión 1), la Semana señala lo que está en Atención (decisión 2), la placa vive en Mis
  visitas (decisión 3), formulario **todo visible**, ni pasos ni plegado (decisión 5).
- **Decisiones del usuario** citadas en TASK/INFORME: el rediseño se publicó **completo y una sola
  vez** (`TASK-valla-00-LEEME.md`); formulario todo visible; «hoy» sin fondo amarillo, con borde de
  tinta; chips del formulario a 44 px y los de filtro a 36.
- **TASK-valla-01 línea 16**: el círculo amarillo de iniciales del perfil.
- **TASK-valla-02**: la placa con texto `valla-ink`, acciones a 52 px, selección de escritorio en
  tinta, rótulos de grupo en condensada.
- **Revisión final medida** (`INFORME-valla-revision-final.md`, 2026-10-28, Playwright + DOM, a
  390/1200/1366): regla del amarillo conforme, toques corregidos y verificados, escala y contraste
  limpios en la app, sin desbordes ni errores de consola.

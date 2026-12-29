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
    backgroundColor: "{colors.surface-2}"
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

<!-- impeccable:design-map -->
Name: Control Urbano · Inspección N°9
Colors: ink #15140F, ink-2 #2B2923, ink-3 #4A4740, ink-4 #6B675E, line rgba(21,20,15,0.10), line-2 rgba(21,20,15,0.18), paper #F6F5F2, surface #FFFFFF, surface-2 #ECEAE4, surface-3 #E0DED7, carril #EFEEEA, brand-ink #2E2C25, valla #F2C200 (+11 more in the frontmatter)
Fonts: Barlow Semi Condensed (display, headline, title); Barlow (body, list, label)
Type sizes: display 40px, headline 30px, title 22px, body 17px, list 15px, label 13px
Spacing: s-1 4px, s-2 8px, s-3 12px, s-4 16px, s-5 24px, s-6 32px, s-7 48px, s-8 64px, s-9 96px
Radius: ctl 6px, card 8px, panel 12px, full 999px
North Star: "La valla de obra"
Rules:
- The Selected Rule (2026-12-29). Lo seleccionado va en `surface-2` con borde `ink` y letra 600, nunca en amarillo.
- The Yellow Rule (2026-12-29). `valla` marca la pestaña activa y «Siguiente visita»; además, foco de teclado, mapas, escáner, impresión y entrada.
  Ni las iniciales ni «hoy» llevan amarillo. `valla-bg` queda para coincidencias de búsqueda y avisos.
- The Status Rule. El amarillo nunca es estado; los estados van en azul/verde/ámbar/rojo y
Don't:
- Don't usar `valla` fuera de esos usos, ni `valla-bg` en un botón o en lo seleccionado.
- Don't usar el amarillo como color de estado, ni el rojo para lo que no es urgente o error.
- Don't anidar tarjetas: «Predio», «Norma POT» y «Revisión del texto» son bloques planos
- Don't usar letra por debajo de 13 px ni fuera de la escala de seis tamaños.
- Don't poner sombras en las placas: llevan filete de 1 px.
- Don't repetir avisos que el contexto ya dice («Cita confirmada» en una cita existente,
- Don't tocar la hoja del informe F-GGO-43: sigue el Word de la Alcaldía.
- Don't armar una tarjeta propia: `CaseCard` (dirección, lugar, una referencia, persona y estado; sin faltantes ni demoras).
- Don't poner conteos de resumen sobre las vistas («N esta semana»).
Do:
- Do duplicar cada estado con forma y palabra (anillo o punto de 10 px + texto).
- Do dejar un solo botón lleno por pantalla; lo demás en tinte o neutro.
- Do llevar los toques a 44 px en el celular (36 px en chips de filtro, 52 en la placa).
- Do poner direcciones, horas y títulos en Barlow Semi Condensed, y el texto para leer en Barlow.
- Do contar el tiempo con un solo reloj, desde la asignación, solo en Alertas y el Tablero; nunca en la tarjeta ni la ficha.
- Do hacer que un control apagado diga por qué, en un solo aviso.
- Do dejar que una tabla angosta suelte columnas antes que desplazarse de lado.
Components (8): Botones, Chips, Tarjeta única, Filtros de persona, Ficha de la visita, Puntos de estado, Cabecera y navegación, Esperas
Map: styles.css
Map: index.html
Map: .impeccable/surfaces/index-html.md
Map: PRODUCT.md
Map: visita-card.jsx
Map: ficha-visita.jsx
Map: utils.js
Map: nueva-visita.jsx
Map: app.jsx
Full: .impeccable/design-full.md (read a section when you need its detail)

---
paths:
  - "web/**"
---

# Front y sistema de diseño

## Sistema de diseño Vigilia
- Artefacto: https://claude.ai/artifact/VVAGDM8z1cBSefrMXj7Vne. Se lee con las herramientas de artefactos: `list_files` y luego `read_file` con el slug `e6ae6a87-7491-4c37-aa40-0a1f0ad4b017`. Empezá por `project/README.md` y `project/tokens.json`.
- Es la fuente de verdad. Leelo antes de crear una pantalla o un componente; no trabajes de memoria.
- Los valores van en variables CSS generadas desde `tokens.json`. Prohibidos los colores, tamaños, radios y espacios escritos a mano.
- Reutilizá sus componentes (`project/components/`), con los mismos nombres y props. Adaptalos a TypeScript; no uses el `bundle.js` tal cual.
- **Si falta algo o no alcanza:** proponé el cambio al usuario, actualizá primero el sistema de diseño y después el código. Nunca al revés ni con excepciones locales.

Componentes: Icon, Button, IconButton, SearchBar, FilterChips, SegmentedControl, VisitedToggle, Badge, PlanetRow, SystemCard, ProgressBar, NotesField, Switch, Stepper, TopBar, BottomNav, Sheet, Toast, EmptyState, CrewCard.

**A corregir en el sistema antes de usarlos:**
- PlanetRow: la flecha va dentro del botón, la etiqueta es fija y falta mostrar sistema y página cuando la fila aparece fuera de su sistema.
- Sheet: usar `<dialog>` con `showModal`. Toast: foco visible, `role="status"` siempre montado y 44 px.
- BottomNav: enlaces, secciones configurables y margen seguro inferior. SystemCard: encabezado real y área táctil grande.
- NotesField: estado de guardado y límite de 5.000. SegmentedControl: 44 px. VisitedToggle y contraste del texto de ejemplo.
- Quitar el filtro y las marcas de "Volver".

**A crear en el sistema:** botón de Google (con su guía de marca), selector y formulario de campaña, campo de texto, aviso (servidor dormido, sin conexión, sesión vencida), indicador de guardado, conflicto de notas, carga e iconos que falten.

## Pantallas
- Acceso, Planetas, Sistemas, detalle de sistema, detalle de lugar, Ajustes, privacidad y no encontrado.
- Barra inferior: Planetas, Sistemas y Ajustes. Tripulación no aparece hasta que exista.
- Filtros de Planetas: Todos, Visitados, Pendientes y Aterrizaje.
- Vocabulario: la sección es "Planetas"; cada elemento, "lugar".

## Comportamiento
- El catálogo se ve sin esperar a la API. Si está dormida: "Despertando el servidor, puede tardar un minuto", con reintento automático y manual. El botón de login consulta antes `/api/health`.
- La campaña activa siempre está visible arriba. El primer ingreso crea "Campaña 1".
- Borrar una campaña pide escribir su nombre, y siempre queda al menos una.
- Marcar "visitado" es inmediato y ofrece Deshacer. Desmarcar no borra la nota.
- Ante un 409, se muestran las dos versiones de la nota y elige el usuario.

## Reglas visuales
- Tema Noche por defecto; Amanecer como alternativa.
- `primary`: acción principal. `visited`: solo visitado o avance. `accent`: aterrizaje y avisos.
- Ningún estado depende solo del color.
- Jost para la interfaz e IBM Plex Mono para códigos, alojadas en el propio sitio. No copies el `@import` de Google Fonts del sistema.
- Textos cortos, con voseo: "Marcá lo que visitaste".

## Accesibilidad
- WCAG 2.2 AA. Áreas táctiles de 44 px como mínimo, foco visible y uso completo con teclado.
- Elementos HTML nativos antes que ARIA. Etiqueta en todo botón de icono.
- Los diálogos atrapan el foco, cierran con Escape y lo devuelven al cerrar.
- Respetá `prefers-reduced-motion`.

## Código
- Componentes de función y TypeScript estricto, sin `any`.
- Datos del servidor con TanStack Query; estado local con React. Sin store global hasta que haga falta.
- Búsqueda y filtros en el cliente, sobre el catálogo local; ignoran mayúsculas, acentos, espacios, guiones y barras.
- Toda pantalla resuelve carga, vacío, error y sesión vencida.
- **Nunca pierdas una nota:** se guarda con demora breve al escribir, se muestra el estado, y si falla el texto se conserva y se puede reintentar. El borrador queda en el teléfono según `seguridad.md`.

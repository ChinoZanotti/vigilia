---
paths:
  - "web/**"
---

# Front y sistema de diseño

## Sistema de diseño Vigilia
- Artefacto: https://claude.ai/artifact/VVAGDM8z1cBSefrMXj7Vne. Se lee con las herramientas de artefactos: `list_files` y luego `read_file` con el slug `e6ae6a87-7491-4c37-aa40-0a1f0ad4b017`. Empezá por `project/README.md`, `project/pantallas.md` y `project/tokens.json`.
- Es la fuente de verdad. Leelo antes de crear una pantalla o un componente; no trabajes de memoria.
- Los valores van en variables CSS generadas desde `tokens.json`: copialo a `web/design/tokens.json` y corré `npm run tokens`. La tipografía se usa como `font: var(--text-label)`. Prohibidos los colores, tamaños, radios y espacios escritos a mano.
- Reutilizá sus componentes (`project/components/`), con los mismos nombres y props. Adaptalos a TypeScript; no uses el `bundle.js` tal cual.
- **Si falta algo o no alcanza:** proponé el cambio al usuario, actualizá primero el sistema de diseño y después el código. Nunca al revés ni con excepciones locales.

Componentes de la versión 1: Icon, Button, IconButton, GoogleButton, SearchBar, FilterChips, VisitedToggle, Badge, PlanetRow, SystemCard, ProgressBar, NotesField, TextField, CampaignSelector, SettingRow, TopBar, BottomNav, Sheet, ConflictDialog, Toast, Notice, EmptyState, Switch.
De tripulación: SegmentedControl, SectionCounts, SectionPicker, AbilityOption, AbilityRow, RecruitCard, CrewCard, CrewSection. Sus textos comunes están en `web/src/crew/text.ts`. En los datos, `null` es «todavía no se sabe» y se ve «—», nunca cero.
Sin uso: Stepper.
Las muestras `Pantalla*` son la referencia visual de cada pantalla.

## Pantallas
- Acceso, Planetas, Sistemas, Lugar, Tripulación (con Salieron Reclutas y Habilidades), Ajustes, Privacidad y No encontrado. Rutas, contenido y estados: `project/pantallas.md`.
- No hay detalle de sistema: al tocar un sistema se abre su grupo en Planetas.
- Barra inferior: Planetas, Sistemas, Tripulación y Ajustes. Con letra grande pasa a dos renglones: `BottomNav` deja su alto en `--nav` y todo lo que va encima usa `--bar`.
- Filtros de Planetas: Todos, Sin visitar y Visitados, excluyentes; Aterrizaje se combina con cualquiera.
- El número del lugar en el mapa no se muestra: el usuario lo descartó.
- Vocabulario: la sección es "Planetas"; cada elemento, "lugar".

## Comportamiento
- El catálogo se ve sin esperar a la API. Si está dormida: "Despertando el servidor, puede tardar un minuto", con reintento automático y manual. El botón de login consulta antes `/api/health`.
- La campaña activa siempre está visible arriba. El primer ingreso crea "Campaña 1".
- La campaña activa se recuerda en el teléfono (solo el id). Crear una la activa. Si se borra la activa, desde acá o desde otro dispositivo, se pasa a la más nueva y se avisa cuál es.
- Borrar una campaña pide escribir su nombre, sin mirar mayúsculas ni espacios de más; los acentos cuentan. Siempre queda al menos una.
- Cerrar sesión no pide confirmación. Espera a que terminen los guardados en curso; si falla, se avisa y la sesión sigue abierta. Las demás pestañas se vacían solas.
- Nunca muestres "no visitado" antes de tener el dato: `visited: null` se ve punteado.
- La fila marcada con el filtro Sin visitar activo no desaparece hasta cambiar de filtro. Al volver de un lugar se conservan búsqueda, filtros y posición.
- Para abrir Planetas sin esperar a la API se guarda en el teléfono un indicador de "hubo sesión", nunca un token.
- Marcar "visitado" es inmediato y ofrece Deshacer 6 segundos. Se guarda de a un pedido por lugar y queda lo último (`registry/saver.ts`); si falla, la marca vuelve atrás y lo pendiente queda en el `Notice` con Reintentar hasta resolverse. Sin conexión no se puede marcar. Desmarcar no borra la nota.
- «Nada pendiente» se marca en Lugar, solo sobre un visitado; en la lista la fila queda hundida, con bandera y texto. Desmarcar visitado la quita también, el aviso lo dice y Deshacer devuelve las dos. Nunca la sugieras ni muestres "pendiente" en los demás lugares.
- Tripulación (`crew/useCrew.ts`): igual que las marcas, se ve al instante, ofrece Deshacer y va de a un pedido por tripulante (`registry/queue.ts`), para que los cambios no se crucen. Límite conocido: si se corta la red con un alta en viaje y se deshace, el alta puede llegar después; reaparece y se quita con un toque. Deshacer un «quitar» lo agrega con el mismo id. Un 404 al quitar es «ya no está»; al cambiar, se avisa y no se lo recrea.
- La tripulación y las prioridades se leen recién al entrar a la sección, siempre por la ruta de la campaña: si en otra pestaña entró otra cuenta, da 404 en lugar de tocar lo suyo. Las cartas elegidas en Salieron Reclutas viven en `Shell`: se conservan al navegar y se vacían al cambiar de campaña. La tarjeta sigue disponible después de reclutar.
- Al sumar otro dato de la cuenta, agregalo a `forgetData` (`session/useLeave.ts`): es lo que vacía la memoria al salir.
- Al tocar memoria o guardado, `visited` y `done` salen siempre del mismo origen. Volver a marcar visitado con un guardado en viaje manda `done: false`: si no, reviviría.
- Privacidad (`PrivacyScreen.tsx`) se lee sin sesión, dentro de `Shell` para no desmontar el registro. El texto lo aprueba el usuario. No lleva nombre ni contacto, por decisión suya.
- Exportar (`account/`) arma el CSV en el teléfono: con `;` y marca UTF-8, para Excel en español, y con `'` delante de lo que una planilla tomaría como fórmula. Antes guarda lo pendiente; lo que no se pudo guardar no entra y se avisa.
- Borrar la cuenta pide escribir «borrar» y ofrece exportar antes. Primero comprueba que la sesión siga y sea de la cuenta que se ve. Un 401 después de un intento sin respuesta quiere decir que ya se borró solo en la misma hoja y por 5 minutos: afuera pudo cerrarse por otro motivo.
- Ante un 409, se muestran las dos versiones de la nota y elige el usuario. La hoja no se abre sola mientras escribe: queda Resolver. Descartar una versión ofrece Deshacer. Juntar pone primero la guardada y abajo la del teléfono.
- Cerrar sesión con notas sin guardar avisa cuántas son y deja elegir.

## Reglas visuales
- Un solo tema, Noche: oscuro con fondo azul. Sin modo claro, sin selector y sin seguir la preferencia del teléfono (`prefers-color-scheme`).
- `primary`: acción principal. `visited`: solo visitado, nada pendiente o avance. `accent`: aterrizaje y avisos.
- Ningún estado depende solo del color.
- Jost para la interfaz e IBM Plex Mono para códigos, alojadas en el propio sitio. Única excepción: el botón de Google lleva Google Sans Medium, porque lo pide su guía de marca. No copies el `@import` de Google Fonts del sistema.
- Textos cortos, con voseo: "Marcá lo que visitaste".

## Accesibilidad
- WCAG 2.2 AA. Áreas táctiles de 44 px como mínimo, foco visible y uso completo con teclado.
- Elementos HTML nativos antes que ARIA. Etiqueta en todo botón de icono.
- La letra va en `rem` y respeta el tamaño del navegador: probá cada pantalla también al 200%.
- El teclado del celular tapa lo que está fijo abajo: `Sheet` lo esquiva con `useKeyboardInset`. Toda hoja con un campo va dentro de `Sheet`.
- Los diálogos atrapan el foco, cierran con Escape y lo devuelven al cerrar.
- Respetá `prefers-reduced-motion`.

## Código
- Componentes de función y TypeScript estricto, sin `any`.
- Rutas con React Router (`web/src/app/App.tsx`). Los pedidos pasan por `web/src/api/client.ts`: decide qué es servidor dormido y nunca reintenta un 4xx.
- Navegadores: desde Safari 16.4 y Chrome 111, que es hasta donde compila Vite. Vite no agrega funciones que falten: antes de usar una API nueva, mirá desde qué versión existe.
- Una falla inesperada cae en `CrashScreen`, nunca en la pantalla del router.
- Datos del servidor con TanStack Query; estado local con React. Sin store global hasta que haga falta.
- Búsqueda y filtros en el cliente, sobre el catálogo local; ignoran mayúsculas, acentos, espacios, guiones y barras.
- El front importa los topes desde `@vigilia/shared/limits`. De `@vigilia/shared/api` usa solo tipos: lo demás cargaría Zod.
- Toda pantalla resuelve carga, vacío, error y sesión vencida.
- **Nunca pierdas una nota** (`registry/notes.ts` y `drafts.ts`): cada cambio queda primero en el teléfono, se guarda tras 1,5 s sin escribir y el borrador se borra recién cuando el servidor confirma. Un pedido por nota. Lo pendiente se envía solo al abrir la app, al volver la conexión y al bloquear el teléfono. Nunca tomes una `notesVersion` sin su texto: el próximo guardado pisaría la nota de otro dispositivo. Entre pestañas manda lo que hay en el teléfono: antes de enviar o escribir se relee.

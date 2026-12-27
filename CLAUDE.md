# Vigilia

App web no oficial para jugadores del juego de mesa ISS Vanguard. Se usa en la mesa, desde el celular, con una mano. Interfaz en español con voseo.

**Estado:** catálogo, login con Google, sesiones y API de campañas listos. Las pantallas están completas: Acceso, Planetas, Lugar (con notas), Sistemas, Ajustes (con exportar y borrar la cuenta), Tripulación (con Salieron Reclutas y Habilidades) y Privacidad. En ensayo, antes de abrir al público: la tripulación se prueba en la misma partida.

**Tareas:** `tareas.md` (local, fuera de git) tiene las fases y sus controles. Leelo al empezar y marcá lo que quede terminado y comprobado. No pases de fase con un control pendiente, salvo la 11, que el usuario autorizó en paralelo con la 10.

## Funciones

### 1. Registro de planetas (publicado)
- Sirve para recordar **qué lugares ya se visitaron**, buscar por lugar o sistema, y guardar notas por lugar.
- El jugador marca "visitado": usó ese lugar del mapa e hizo lo que pedía al menos una vez. Sobre un visitado puede marcar además "nada pendiente": ya no le queda nada que hacer ahí. La app nunca la pone ni la sugiere, y siempre se puede quitar (aprobada el 26/12/2026). No hay marcas de "volver" ni de "aterricé": el usuario las descartó.
- Un usuario tiene varias campañas; cada una lleva su propio registro. Reiniciar el juego es crear otra campaña.
- El catálogo sale del libro oficial de Mapas de sistemas: **21 sistemas (páginas 2 a 22), 72 lugares, 18 con aterrizaje**. Está transcripto en `reglamento/datos/mapas.json`.
- Que un lugar admita aterrizaje es un dato fijo del mapa (símbolo de la nave entre paréntesis), no algo que marque el jugador.
- **Los códigos se repiten** (`Mu Librae A`, `Kelu-8`, `K3-569`, `Beta Tarsoni`). Nunca uses el código como identificador: cada lugar tiene un id propio y estable. Mostrá el nombre completo tal como figura en el mapa.
- Hay planetas, lunas, cometas, cinturones, nubes, señales, estrellas y naves. En la interfaz la sección se llama "Planetas" y cada elemento, "lugar".

### 2. Registro de tripulación (en ensayo)
Plan aprobado el 27/12/2026; etapas en `tareas.md`.
- Sirve para decidir **cuando salen Reclutas**: qué prioridad le puso el jugador a cada Habilidad y cuántos tripulantes la tienen en cada Sección.
- De cada tripulante se guarda Habilidad, Sección y Escalafón (1 a 3). Sin nombre: el usuario lo descartó. Tampoco si descansa o murió: si se va, se quita.
- La Sección no viene en la carta: se asigna al reclutar. Un Recluta entra siempre en Escalafón 1 y no se pregunta (Registro, p. 16). Siempre se comparan las cuatro juntas.
- Prioridad por Habilidad: La busco, Me sirve, No me interesa o sin marcar. Es de la cuenta y vale para todas sus campañas. No la llames "rango" ni "ranking".
- Se dice **Reclutar** para una carta que salió, **Agregar** para quien ya estaba y "en tu tripulación", no "en la nave". Tampoco "despertar": se confunde con "Tripulantes descansando".
- La app cuenta, no opina: nunca dice "te sobra", ni recomienda, ni sugiere prioridades.
- Catálogo de 33 Habilidades precargado y visible desde el inicio: solo nombre en español, tomado de las cartas, y Cargas iniciales. Nunca el efecto. Las que cambian según el personaje se muestran «Abnegado/a» y se encuentran por cualquiera de las dos formas. «Dinámique» y «Protectore» son erratas de imprenta: se encuentran, no se muestran. Si aparece otra al jugar, se agrega.
- Afuera de la primera versión: Cargas gastadas, Lesiones, Equipo, Capacidad de conversión e historial de bajas.

### Sin spoilers
Todos los sistemas y lugares se ven desde el inicio: el libro de mapas está a la vista y no es spoiler. Lo que la app nunca muestra es qué pasa en un lugar: ni descripciones, ni costes, ni efectos, ni Entradas. Solo nombre, sistema, página, si admite aterrizaje y lo que marcó o anotó el jugador. De las Habilidades, solo nombre y Cargas iniciales.

## Decisiones tomadas
| Tema | Decisión |
|---|---|
| Acceso | Pública, con cuentas. Cada usuario ve solo sus datos |
| Login | Solo Google (OpenID Connect). No guardamos contraseñas ni emails |
| Campañas | Varias por usuario. Compartirlas queda para más adelante |
| Apariencia | Un solo tema, oscuro con fondo azul. Sin modo claro ni selector |
| Conexión | Solo online. Sin PWA ni edición offline |
| Repositorio | Público en GitHub, sin `reglamento/` ni `tareas.md` |
| Dominio | Sin dominio propio: subdominios de `onrender.com` |
| Alojamiento | Render y Neon en planes gratuitos |
| Licencia | MIT para el código. No cubre ISS Vanguard ni el nombre y logo de Vigilia |

No las cambies sin consultarlo.

## Arquitectura
- **Front:** React + Vite + TypeScript, sitio estático en Render.
- **API:** Node 24 + Express 5 + TypeScript, web service en Render.
- **Base:** Postgres en Neon, con Drizzle y migraciones SQL versionadas.
- **Validación:** Zod, con esquemas compartidos entre front y API.
- **Pruebas:** Vitest, Supertest y Playwright.
- **Repo:** monorepo con npm workspaces.

```
web/      front
api/      servidor, esquema de base y migraciones
shared/   esquemas Zod, tipos y catálogo de lugares (estático, no va en la base)
e2e/      pruebas de navegador
scripts/  base local, migraciones y arranque de pruebas
render.yaml  servicios, reescrituras y cabeceras de Render
reglamento/  reglas y mapas del juego, solo consulta local
```

**El navegador habla solo con el dominio del front.** Render reescribe `/api/*` hacia la API. Es necesario porque `onrender.com` está en la Public Suffix List: dos subdominios suyos son sitios distintos y la cookie de sesión sería de terceros. No llames a la API por su URL directa ni agregues CORS para resolverlo.
Comprobado en Render el 26/12/2026: métodos, cuerpo, `Origin`, cookies, redirecciones y login con Google llegan intactos.

El plan gratuito de Render duerme la API por inactividad. La primera carga tarda unos 13 segundos (medido) y puede llegar al minuto: el catálogo se ve igual y la interfaz lo explica. No agregues pings para mantenerla despierta.

Render publica solo cuando la CI de `main` aprueba, y cada servicio mira sus propias carpetas. Si la CI falla al unir y el arreglo no toca `api/`, `web/` ni `shared/`, no se publica nada: hay que lanzar **Manual Deploy** en los dos.

## Comandos
```
npm ci              instala exactamente el package-lock
npm run dev         base local, front (5173) y API (3000)
npm run typecheck
npm run lint
npm test            unitarias e integración
npm run test:e2e    compila el front y lo prueba en el Chrome instalado
npm run tokens      regenera tokens.css desde web/design/tokens.json
```
`npm run db:generate -- --name <nombre>` crea una migración desde `api/src/db/schema.ts`. `npm run db:migrate` la aplica en Neon: lo corre solo el usuario.

- La API corre TypeScript directo en Node 24, sin compilar: solo sintaxis que se pueda borrar (sin `enum` ni propiedades en el constructor) e imports con extensión `.ts`.
- Las pruebas y `npm run dev` usan un Postgres propio en `.local/` con los programas de PostgreSQL 18 instalados (`PG_BIN` si no están en el PATH). Las pruebas se conectan con el rol limitado.
- Las de navegador usan otro Postgres, en `.local/postgres-e2e`, y crean la sesión en esa base con el código de la API (`e2e/fixtures.ts`). No hay ninguna entrada alternativa al login. Pueden correr a la vez que `npm test`.
- Si `npm install -w` falla con un error interno, agregá `--package-lock-only` y después corré `npm install`.
- TypeScript queda en 6.0 hasta que `typescript-eslint` admita la 7.
- `.npmrc` impide instalar versiones de menos de 14 días y que los paquetes ejecuten scripts al instalarse.

## Forma de trabajo
- Para cambios de varios archivos, proponé un plan antes de escribir código.
- Cambios chicos y enfocados. Sin refactors ni dependencias que no se pidieron; si hace falta una dependencia, explicá por qué.
- Todo comportamiento nuevo lleva prueba. Un bug se corrige con una prueba que lo reproduzca.
- Antes de dar algo por terminado, corré typecheck, lint y pruebas, y mostrá el resultado. Si algo falla o no se probó, decilo.
- Verificá los cambios visuales en el navegador, a 390 px de ancho.
- Ante una API, versión o límite de plan que no conozcas con certeza, consultá la documentación oficial.
- Git: ramas cortas, commits en español e imperativo. Commit y push solo cuando el usuario lo pida.
- El repositorio es público: antes de cada push, comprobá que no entren material del juego, secretos, datos personales ni rutas locales.
- Nunca corras migraciones, borrados ni despliegues contra producción sin confirmación explícita.
- Si cambia una decisión, un comando o la estructura, actualizá este archivo en el mismo cambio. Mantenelo por debajo de 200 líneas.

### Revisores (subagentes del usuario, solo lectura)
Usalos al terminar una función, antes de darla por cerrada:
- **case:** seguridad. Obligatorio si se tocó autenticación, sesiones, base, API o dependencias.
- **molly:** UX, accesibilidad y sistema de diseño. Para cambios de interfaz.
- **dixie:** coherencia con las reglas del juego. Pasale los archivos de `reglamento/`.

## Referencias
- **Sistema de diseño (obligatorio):** https://claude.ai/artifact/VVAGDM8z1cBSefrMXj7Vne. Cómo usarlo: `.claude/rules/frontend.md`.
- **Reglas y mapas del juego:** empezá por `reglamento/README.md`. Citá la página y no completes reglas de memoria. Del Registro de la nave falta la p. 40 (Instalaciones adicionales), y hay 35 de las 86 cartas de Tripulante.
- **Seguridad:** `.claude/rules/seguridad.md`. **API y base:** `.claude/rules/backend.md`.

## Derechos
- ISS Vanguard pertenece a Awaken Realms. En Ajustes siempre se lee "App no oficial. No afiliada a Awaken Realms".
- No uses arte, logotipos ni textos del juego. Solo se publican los nombres de los lugares y, desde el 27/12/2026, los de las Habilidades de tripulante.
- `reglamento/` contiene material con derechos de autor: va en `.gitignore`, no se sube al repositorio ni se despliega.

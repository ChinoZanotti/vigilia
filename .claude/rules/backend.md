---
paths:
  - "api/**"
  - "shared/**"
---

# API y base de datos

## API
- Rutas públicas: solo salud, inicio y vuelta del login, y cierre de sesión. Se registran antes del control de sesión en `api/src/app.ts`; todo lo demás va después.
- Capas: ruta (valida y responde), servicio (reglas) y repositorio (SQL). Sin lógica en las rutas.
- REST en `/api`, JSON. Errores con forma única: `{ "error": { "code", "message", "requestId" } }`.
- Excepción: al login se llega navegando, así que sus errores no van en JSON. Vuelve con 302 a `/acceso?error=` y un valor de la lista `LoginError` (`cancelado`, `fallo`, `espera`); nunca refleja texto de la URL.
- Los guardados responden sin el texto de la nota (`SavedRecord`); solo el 409 la devuelve. Así un pedido mínimo no gasta la cuota de salida.
- Códigos: 400 entrada inválida, 401 sin sesión, 404 inexistente o ajeno, 409 conflicto, 429 límite.
- `GET /api/health` no consulta la base.
- Cierre ordenado ante SIGTERM, tiempos límite en peticiones y consultas, y `pool.on('error')` para que una conexión cortada por Neon no tire el proceso.
- Logs JSON con `pino`, con `requestId` y campos sensibles censurados.

## Modelo
- `users`: id, google_sub (único), created_at
- `sessions`: token_hash, user_id, created_at, last_used_at, expires_at
- `campaigns`: id, user_id, name, created_at, updated_at
- `place_records`: campaign_id, place_id, visited, done, notes, notes_version, updated_at. Clave primaria (campaign_id, place_id)
- `crew_members`: campaign_id, id, ability_id, section, rank, created_at, updated_at. Clave primaria (campaign_id, id)
- `ability_priorities`: user_id, ability_id, priority, updated_at. Clave primaria (user_id, ability_id)
- `daily_usage`: day, bytes. Consumo de todos juntos, sin datos de usuarios

Ids públicos en UUID. Claves foráneas con borrado en cascada. Fechas en `timestamptz`. Índices en las claves foráneas.
Un lugar sin fila equivale a no visitado y sin notas. Desmarcar "visitado" no borra la nota.
`done` es «nada pendiente»: lo marca solo el jugador y exige `visited`. Va por la misma ruta (`PUT .../visited`, con `done` opcional) en una sola escritura; desmarcar visitado lo quita. No hay `CHECK` en la base, porque la API anterior desmarca sin tocar `done`: se corrige al escribir y al leer. Límite: si se vuelve a esa API, desmarcar y marcar otra vez revive `done`, y los pedidos que lo mandan dan 400.

**Tripulación** (`api/src/crew/`): rutas `/api/campaigns/:id/crew` y `/api/campaigns/:id/priorities`. Las prioridades son de la cuenta: la campaña de la ruta solo confirma que la sesión sea de quien se ve en pantalla, y si no, da 404. El id del tripulante lo crea el front al abrir la hoja: repetir un POST devuelve lo guardado sin duplicar ni pisar. La clave lleva la campaña para que un id repetido no toque la fila de otra persona: nunca la reduzcas a `id`. PATCH nunca crea. Gana el último, sin versión. Una Habilidad sin fila en `ability_priorities` está sin marcar.

**Conflictos:** al guardar una nota se envía `notes_version`; si no coincide, 409 con la versión guardada. No se pisa texto en silencio. Marcar "visitado" no usa versión: gana el último. Reenviar el mismo texto no es un conflicto.

**Cuenta:** `GET /api/me/export` trae todo lo del usuario en una sola consulta, para que sea del mismo momento. Cada lista va en su subconsulta: unir lugares y tripulantes multiplicaría las notas. `DELETE /api/me` borra la fila de `users` y lo demás cae en cascada, en la misma sentencia: toda tabla nueva con datos de usuarios tiene que colgar de `users`. Quien tome filas de una cuenta toma primero la de `users`: en otro orden se traba con el borrado.

**Topes:** 10 campañas, 100 tripulantes por campaña y 500 kB de notas por usuario, comprobados en la misma transacción que escribe, con la fila del usuario tomada (`lockUser`). La última campaña no se borra. Reglas y formas compartidas con el front: `shared/src/api.ts`.

## Catálogo
- Archivo estático `shared/src/catalog.ts`, transcripto de `reglamento/datos/mapas.json`. Cada lugar: id estable, nombre, sistema, página, número y si admite aterrizaje. Sin descripciones, costes ni efectos.
- Un id publicado no cambia ni se reutiliza: hay notas de usuarios que dependen de él.
- Habilidades: `shared/src/abilities.ts`, con id, nombre y Cargas iniciales. Son 33, tomadas de las cartas; una nueva lleva el id siguiente (`h34`), sin mover los demás.
- Una prueba verifica 21 sistemas, 72 lugares, 18 aterrizajes e ids únicos.

## Neon
- La API usa la cadena con `-pooler`; las migraciones, la conexión directa.
- TLS con `sslmode=verify-full`. Comprobá que la versión de `pg` instalada lo respete.
- Dos roles. El de la API se crea por SQL, solo con `USAGE` y `SELECT`, `INSERT`, `UPDATE`, `DELETE`. Comprobá que no herede otros roles y que `CREATE TABLE` le falle.
- La credencial de migraciones no se carga en Render.
- Desarrollo y pruebas en Postgres local o en un proyecto Neon separado, con datos ficticios. Nunca una rama con datos de producción.

- Para transacciones usá `transaction` de `api/src/db/client.ts`, nunca `db.transaction`: la de Drizzle pierde conexiones si la base se corta. Un `AppError` revierte y conserva la conexión; cualquier otra falla la descarta.
- El rol corta consultas a los 8 s y transacciones ociosas a los 15 s. `query_timeout` de `pg` no cancela nada en el servidor.

## Migraciones
- Versionadas, revisadas a mano y nunca editadas después de aplicarse.
- Se aplican antes de unir el PR: Render publica la API sola, y Drizzle nombra todas las columnas en cada insert, así que con la base sin migrar fallarían todo guardado y la lectura de los registros. Con una tabla nueva sin migrar falla la exportación, y nada más lo delata: después de publicar, exportá una vez.
- Compatibles con la versión desplegada: primero agregar, después migrar datos y al final quitar.
- Las de producción las ejecuta el usuario, con un `pg_dump` cifrado, guardado fuera del repositorio y con la restauración ya probada. Cada copia se elimina a los 30 días: lo promete la política de privacidad. Neon agrega `pg_attver` a las columnas: para restaurar en un Postgres común, pasá la copia a SQL con `pg_restore -f` y quitá las líneas `ALTER TABLE ONLY … SET (pg_attver=…);`. La base de destino tiene que estar recién creada.

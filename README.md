# Vigilia

App web para acompañar partidas de ISS Vanguard: marcá los lugares que ya visitaste y guardá tus notas, por campaña.

**App no oficial. No afiliada a Awaken Realms.** ISS Vanguard y sus contenidos pertenecen a sus titulares. Este repositorio no incluye el reglamento, arte ni textos del juego.

**Estado:** en desarrollo. Ya se puede entrar con Google, marcar lo visitado, anotar en cada lugar y manejar varias campañas; faltan exportar los datos, borrar la cuenta y la política de privacidad.

## Desarrollo

Hace falta Node 24, PostgreSQL 18 (alcanza con los programas: el proyecto crea su propia base en `.local/`) y, para las pruebas de navegador, Google Chrome.

```
npm ci
npm run dev
```

El front queda en http://localhost:5173. Comprobaciones: `npm run typecheck`, `npm run lint`, `npm test` y `npm run test:e2e`.

Tecnología: React con Vite, Node con Express y Postgres.

## Licencia

El código está bajo la [licencia MIT](LICENSE). La licencia no cubre el nombre ni los contenidos de ISS Vanguard, que son de sus titulares, ni el nombre y el logo de Vigilia.

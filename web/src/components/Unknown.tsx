/** Un dato que no se conoce, porque todavía carga o porque falló. Nunca se muestra como cero. */
export function Unknown() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Sin datos</span>
    </>
  );
}

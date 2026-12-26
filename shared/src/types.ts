export interface Place {
  /** Identificador propio y estable. El código no sirve: se repite. */
  readonly id: string;
  /** Número del lugar en el mapa. */
  readonly number: number;
  readonly code: string;
  readonly alias: string | null;
  /** El mapa lo marca con el símbolo de la nave entre paréntesis. */
  readonly landing: boolean;
}

export interface System {
  readonly id: string;
  readonly name: string;
  /** Página del libro de Mapas de sistemas. */
  readonly page: number;
  readonly places: readonly Place[];
}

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

/** Habilidad de un Tripulante. Sin su efecto, que es texto del juego. */
export interface Ability {
  readonly id: string;
  readonly name: string;
  /** Cargas iniciales que figuran en la carta. No son un máximo. */
  readonly charges: number;
}

export interface System {
  readonly id: string;
  readonly name: string;
  /** Página del libro de Mapas de sistemas. */
  readonly page: number;
  readonly places: readonly Place[];
}

import type { System } from "./types.ts";

// Transcripto del libro oficial de Mapas de sistemas. Solo nombres, página y aterrizaje.
// Un id publicado no cambia ni se reutiliza: las notas de los usuarios dependen de él.
export const systems: readonly System[] = [
  {
    id: "s02",
    name: "Ojo del vacío",
    page: 2,
    places: [
      { id: "s02-1", number: 1, code: "Señal no identificada", alias: null, landing: false },
    ],
  },
  {
    id: "s03",
    name: "TOI-2",
    page: 3,
    places: [
      { id: "s03-1", number: 1, code: "TOI-2", alias: "«Cuboide»", landing: false },
      { id: "s03-2", number: 2, code: "TOI-2 B", alias: null, landing: false },
      { id: "s03-3", number: 3, code: "TOI-2 C", alias: "«Pelúcido»", landing: true },
    ],
  },
  {
    id: "s04",
    name: "81 INF",
    page: 4,
    places: [
      { id: "s04-1", number: 1, code: "81 INF A", alias: "«Luna de mareas»", landing: false },
      { id: "s04-2", number: 2, code: "81 INF B", alias: "«Alcrebite»", landing: true },
      { id: "s04-3", number: 3, code: "81 INF C", alias: null, landing: false },
      { id: "s04-4", number: 4, code: "81 INF D", alias: null, landing: false },
    ],
  },
  {
    id: "s05",
    name: "NU4 Ceti",
    page: 5,
    places: [
      { id: "s05-1", number: 1, code: "NU4 Ceti A", alias: null, landing: false },
      { id: "s05-2", number: 2, code: "NU4 Ceti B", alias: "«Fósforo»", landing: true },
      { id: "s05-3", number: 3, code: "S/NU4 Ceti B 1", alias: null, landing: false },
      { id: "s05-4", number: 4, code: "NU4 Ceti C", alias: "«Niflheim en llamas»", landing: false },
    ],
  },
  {
    id: "s06",
    name: "GYF-4",
    page: 6,
    places: [
      { id: "s06-1", number: 1, code: "GYF-4", alias: "«Esquirla negra»", landing: false },
      { id: "s06-2", number: 2, code: "GYF-4 B", alias: "«Tormenterna»", landing: true },
      { id: "s06-3", number: 3, code: "GYF-4 C", alias: null, landing: false },
    ],
  },
  {
    id: "s07",
    name: "Iota Pegasi",
    page: 7,
    places: [
      { id: "s07-1", number: 1, code: "Iota Pegasi A", alias: null, landing: false },
      { id: "s07-2", number: 2, code: "Iota Pegasi B", alias: "Cinturón de asteroides rico en minerales", landing: false },
      { id: "s07-3", number: 3, code: "Iota Pegasi C", alias: "«Atropos»", landing: true },
      { id: "s07-4", number: 4, code: "S/Iota Pegasi C 1", alias: null, landing: false },
    ],
  },
  {
    id: "s08",
    name: "MP-212",
    page: 8,
    places: [
      { id: "s08-1", number: 1, code: "MP-212", alias: "«Sirena»", landing: false },
      { id: "s08-2", number: 2, code: "MP-212 C", alias: "Cinturón de asteroides", landing: false },
      { id: "s08-3", number: 3, code: "MP-212 D", alias: null, landing: false },
    ],
  },
  {
    id: "s09",
    name: "LCS-17",
    page: 9,
    places: [
      { id: "s09-1", number: 1, code: "LCS-17 A", alias: "«Bola de golf»", landing: true },
      { id: "s09-2", number: 2, code: "S/LCS-17 A 1", alias: null, landing: false },
      { id: "s09-3", number: 3, code: "C/LCS-17 Cometa", alias: "«Iapetus»", landing: false },
      { id: "s09-4", number: 4, code: "LCS-17", alias: "«Camposanto»", landing: false },
    ],
  },
  {
    id: "s10",
    name: "Kepler 831",
    page: 10,
    places: [
      { id: "s10-1", number: 1, code: "Kepler 831 A", alias: null, landing: false },
      { id: "s10-2", number: 2, code: "Kepler 831 B", alias: "Señal de cúmulo de monolitos", landing: true },
      { id: "s10-3", number: 3, code: "Kepler 831", alias: "«Cultivo»", landing: false },
    ],
  },
  {
    id: "s11",
    name: "51 Arietis",
    page: 11,
    places: [
      { id: "s11-1", number: 1, code: "51 Arietis A", alias: "«Operación Lobo solitario»", landing: true },
      { id: "s11-2", number: 2, code: "51 Arietis B", alias: null, landing: false },
      { id: "s11-3", number: 3, code: "S/51 Arietis C 1", alias: "«Luna crecida»", landing: false },
    ],
  },
  {
    id: "s12",
    name: "12 Leonis",
    page: 12,
    places: [
      { id: "s12-1", number: 1, code: "12 Leonis A", alias: null, landing: false },
      { id: "s12-2", number: 2, code: "12 Leonis", alias: "«Objeto X»", landing: false },
      { id: "s12-3", number: 3, code: "12 Leonis B", alias: "Colonia desértica", landing: true },
      { id: "s12-4", number: 4, code: "12 Leonis C", alias: null, landing: false },
    ],
  },
  {
    id: "s13",
    name: "HR 5730",
    page: 13,
    places: [
      { id: "s13-1", number: 1, code: "HR 5730 B", alias: null, landing: false },
      { id: "s13-2", number: 2, code: "HR 5730 C", alias: "«Primo»", landing: true },
      { id: "s13-3", number: 3, code: "HR 5730 D", alias: "«Tierra primaria»", landing: false },
    ],
  },
  {
    id: "s14",
    name: "Gliese 368-2",
    page: 14,
    places: [
      { id: "s14-1", number: 1, code: "Gliese 368-2 A", alias: "«Cábala Idemiana»", landing: true },
      { id: "s14-2", number: 2, code: "Gliese 368-2 B", alias: null, landing: false },
      { id: "s14-3", number: 3, code: "Gliese 368-2 C", alias: null, landing: false },
    ],
  },
  {
    id: "s15",
    name: "Upsilon Borealis",
    page: 15,
    places: [
      { id: "s15-1", number: 1, code: "P/Upsilon Borealis W 20", alias: null, landing: false },
      { id: "s15-2", number: 2, code: "Upsilon Borealis A", alias: null, landing: false },
      { id: "s15-3", number: 3, code: "Upsilon Borealis B", alias: null, landing: false },
      { id: "s15-4", number: 4, code: "Upsilon Borealis C", alias: null, landing: false },
    ],
  },
  {
    id: "s16",
    name: "Mu Librae",
    page: 16,
    places: [
      { id: "s16-1", number: 1, code: "Mu Librae A", alias: "«Muspelheim»", landing: true },
      { id: "s16-2", number: 2, code: "Mu Librae B", alias: null, landing: false },
      { id: "s16-3", number: 3, code: "Mu Librae D", alias: null, landing: false },
      { id: "s16-4", number: 4, code: "Mu Librae A", alias: "Volutas de plasma", landing: false },
    ],
  },
  {
    id: "s17",
    name: "GJ 1164",
    page: 17,
    places: [
      { id: "s17-1", number: 1, code: "GJ 1164", alias: "Nave Idemiana", landing: false },
      { id: "s17-2", number: 2, code: "GJ 1164 B", alias: null, landing: false },
      { id: "s17-3", number: 3, code: "GJ 1164 C", alias: null, landing: false },
      { id: "s17-4", number: 4, code: "GJ 1164 E", alias: "«Ugnir»", landing: true },
    ],
  },
  {
    id: "s18",
    name: "Kelu-8",
    page: 18,
    places: [
      { id: "s18-1", number: 1, code: "Kelu-8 A", alias: null, landing: false },
      { id: "s18-2", number: 2, code: "Kelu-8 B", alias: "«Operación Alba eterna»", landing: true },
      { id: "s18-3", number: 3, code: "Kelu-8", alias: "Nube orgánica", landing: false },
      { id: "s18-4", number: 4, code: "Kelu-8", alias: "«Objeto 73»", landing: false },
    ],
  },
  {
    id: "s19",
    name: "LF-122",
    page: 19,
    places: [
      { id: "s19-1", number: 1, code: "LF-122/2", alias: null, landing: false },
      { id: "s19-2", number: 2, code: "LF-122/32", alias: null, landing: false },
      { id: "s19-3", number: 3, code: "LF-122/45-47", alias: "«Reunión»", landing: true },
    ],
  },
  {
    id: "s20",
    name: "K3-569",
    page: 20,
    places: [
      { id: "s20-1", number: 1, code: "K3-569 C", alias: null, landing: false },
      { id: "s20-2", number: 2, code: "K3-569", alias: "Nave abandonada", landing: false },
      { id: "s20-3", number: 3, code: "K3-569", alias: "«Estructura»", landing: false },
      { id: "s20-4", number: 4, code: "K3-569", alias: "Espacio oscuro", landing: true },
    ],
  },
  {
    id: "s21",
    name: "Hodeus-B",
    page: 21,
    places: [
      { id: "s21-1", number: 1, code: "Hodeus-B A", alias: null, landing: false },
      { id: "s21-2", number: 2, code: "S/Hodeus-B C 3", alias: null, landing: false },
      { id: "s21-3", number: 3, code: "Hodeus-B D", alias: "«Edan»", landing: true },
      { id: "s21-4", number: 4, code: "Hodeus-B F", alias: null, landing: false },
    ],
  },
  {
    id: "s22",
    name: "Beta Tarsoni",
    page: 22,
    places: [
      { id: "s22-1", number: 1, code: "Beta Tarsoni", alias: "«Anomalía entrópica»", landing: false },
      { id: "s22-2", number: 2, code: "Beta Tarsoni A", alias: null, landing: false },
      { id: "s22-3", number: 3, code: "Beta Tarsoni", alias: "«Banco estelar»", landing: true },
    ],
  },
];

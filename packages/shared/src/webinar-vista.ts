/* Vista medida de la grabación de un webinar (decisión del 23/12/2026). Solo aplica al registro tardío: quien se registra
   con el webinar ya concluido recibe la constancia al ver al menos el 85 % de la grabación (segundos distintos, a
   velocidad normal; 1.5x y 2x no cuentan). Quien se registró a tiempo sigue con la regla del 08/12/2026: constancia a todo
   registrado desde el día siguiente a las 8:00 a.m.
   El reproductor de YouTube (IFrame Player API) reporta tramos [inicio, fin] en segundos del video. La API los fusiona,
   limita lo nuevo al tiempo real transcurrido entre avisos y guarda el total. La misma cifra (85) vive en
   public.emitir_constancias_webinar (supabase/migrations/20261231001300_webinar_vista_tardia.sql). */

/* Porcentaje mínimo de la grabación para liberar la constancia del registro tardío. */
export const VISTA_MINIMA_WEBINAR = 85;

/* Velocidad máxima que cuenta. El reproductor regresa a 1x si el médico elige 1.5x o 2x. */
export const VELOCIDAD_MAXIMA_WEBINAR = 1;

/* Cada cuánto manda el reproductor su avance mientras se ve el video, y el intervalo mínimo que acepta la API. */
export const AVISO_VISTA_MS = 20_000;
export const AVISO_VISTA_MIN_MS = 10_000;

/* Lo nuevo que acepta un aviso: el tiempo real transcurrido desde el anterior (+10 % y 2 s de margen), y nunca más de 120 s. */
export const AVISO_VISTA_MAX_S = 120;

/* Tramo visto, en segundos enteros del video: [inicio, fin), fin > inicio. */
export type TramoVisto = [number, number];

/* POST /api/me/webinars/:slug/vista. tramos: lo visto en esta visita a la página (acumulado; se puede reenviar).
   duracion: segundos del video según el reproductor. Se fija con el primer aviso. */
export interface WebinarVistaRequest {
  tramos: TramoVisto[];
  duracion: number;
}

export interface WebinarVista {
  segundos: number;
  duracion: number;
  /* 0 a 100, entero hacia abajo. */
  porcentaje: number;
  /* true al llegar a VISTA_MINIMA_WEBINAR. */
  suficiente: boolean;
}

/* Ordena, descarta tramos vacíos o inválidos y une los que se tocan o se enciman. */
export const fusionarTramos = (tramos: readonly TramoVisto[]): TramoVisto[] => {
  const ordenados = tramos
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .map(([a, b]) => [Math.max(0, Math.floor(a)), Math.floor(b)] as TramoVisto)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const fuera: TramoVisto[] = [];
  for (const [a, b] of ordenados) {
    const ult = fuera[fuera.length - 1];
    if (ult && a <= ult[1]) ult[1] = Math.max(ult[1], b);
    else fuera.push([a, b]);
  }
  return fuera;
};

/* Recorta los tramos a [0, duracion). */
export const recortarTramos = (tramos: readonly TramoVisto[], duracion: number): TramoVisto[] =>
  fusionarTramos(tramos.map(([a, b]) => [Math.max(0, a), Math.min(duracion, b)] as TramoVisto));

export const segundosVistos = (tramos: readonly TramoVisto[]): number => fusionarTramos(tramos).reduce((n, [a, b]) => n + (b - a), 0);

/* Lo de "nuevos" que no está en "previos". Ambos se fusionan antes. */
export const restarTramos = (nuevos: readonly TramoVisto[], previos: readonly TramoVisto[]): TramoVisto[] => {
  const p = fusionarTramos(previos);
  const fuera: TramoVisto[] = [];
  for (const [a0, b] of fusionarTramos(nuevos)) {
    let a = a0;
    for (const [pa, pb] of p) {
      if (pb <= a) continue;
      if (pa >= b) break;
      if (pa > a) fuera.push([a, pa]);
      a = Math.max(a, pb);
      if (a >= b) break;
    }
    if (a < b) fuera.push([a, b]);
  }
  return fuera;
};

/* Toma, en orden, hasta "limite" segundos de los tramos. */
export const limitarTramos = (tramos: readonly TramoVisto[], limite: number): TramoVisto[] => {
  const fuera: TramoVisto[] = [];
  let resto = Math.max(0, Math.floor(limite));
  for (const [a, b] of fusionarTramos(tramos)) {
    if (resto <= 0) break;
    const fin = Math.min(b, a + resto);
    fuera.push([a, fin]);
    resto -= fin - a;
  }
  return fuera;
};

export const vistaSuficiente = (segundos: number, duracion: number): boolean => duracion > 0 && segundos * 100 >= duracion * VISTA_MINIMA_WEBINAR;

export const resumenVista = (segundos: number, duracion: number): WebinarVista => ({
  segundos,
  duracion,
  porcentaje: duracion > 0 ? Math.min(100, Math.floor((segundos * 100) / duracion)) : 0,
  suficiente: vistaSuficiente(segundos, duracion),
});

/* Avance guardado de una cuenta en un webinar. ultimoAviso: ms desde epoch. */
export interface AvanceVista {
  tramos: TramoVisto[];
  duracion: number;
  ultimoAviso: number;
}

/* Aplica un aviso del reproductor al avance guardado. Devuelve null si el aviso llega antes de AVISO_VISTA_MIN_MS (no
   se guarda nada; el siguiente lo reenvía, porque el reproductor manda lo acumulado). Lo nuevo se limita al tiempo real
   transcurrido: así no cuenta adelantar, ver a 2x ni mandar el avance a mano. */
export const aplicarAviso = (previo: AvanceVista | null, entrada: WebinarVistaRequest, ahora: number): AvanceVista | null => {
  if (previo && ahora - previo.ultimoAviso < AVISO_VISTA_MIN_MS) return null;
  const duracion = previo?.duracion ?? Math.floor(entrada.duracion);
  const base = previo?.tramos ?? [];
  const nuevos = restarTramos(recortarTramos(entrada.tramos, duracion), base);
  /* El primer aviso llega a los AVISO_VISTA_MS de reproducción: se le da ese margen. */
  const transcurrido = previo ? (ahora - previo.ultimoAviso) / 1000 : AVISO_VISTA_MS / 1000;
  const limite = Math.min(AVISO_VISTA_MAX_S, transcurrido * VELOCIDAD_MAXIMA_WEBINAR * 1.1 + 2);
  return { tramos: fusionarTramos([...base, ...limitarTramos(nuevos, limite)]), duracion, ultimoAviso: ahora };
};

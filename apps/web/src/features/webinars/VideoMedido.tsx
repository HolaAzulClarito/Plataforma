/* Grabación del webinar con la vista medida (registro tardío, 23/12/2026). Usa la IFrame Player API de YouTube (gratuita,
   sin clave): mientras el video corre, cada segundo se anota el tramo visto; adelantar no cuenta y 1.5x o 2x regresan a
   velocidad normal. El avance acumulado se manda a la API cada AVISO_VISTA_MS, al pausar, al terminar y al salir de la
   pestaña; la API lo fusiona y lo limita al tiempo real (packages/shared/src/webinar-vista.ts).
   El iframe es siempre el mismo (con enablejsapi): la medición se engancha a él sin recargar el video, también si el médico
   se registra con el video corriendo. La API de YouTube se precarga en cuanto la medición puede hacer falta (preparar). */
import { useEffect, useRef, useState } from "react";
import { AVISO_VISTA_MS, VELOCIDAD_MAXIMA_WEBINAR, fusionarTramos, type MyWebinarStatus, type TramoVisto } from "@kiron/shared";
import { useT } from "../../i18n";
import { apiPost } from "../../lib/api";
import { toast } from "../../state/toasts";

interface ReproductorYT {
  getCurrentTime(): number;
  getDuration(): number;
  getPlaybackRate(): number;
  setPlaybackRate(r: number): void;
  getPlayerState(): number;
  destroy(): void;
}
interface ApiYT {
  Player: new (el: HTMLElement | HTMLIFrameElement, opciones: Record<string, unknown>) => ReproductorYT;
}
declare global {
  interface Window {
    YT?: ApiYT;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/* Estados del reproductor (YT.PlayerState). */
const TERMINADO = 0;
const REPRODUCIENDO = 1;
const PAUSADO = 2;

let carga: Promise<ApiYT> | null = null;
export const cargarApiYoutube = (): Promise<ApiYT> => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (carga) return carga;
  carga = new Promise<ApiYT>((resolve, reject) => {
    const previo = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previo?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      carga = null;
      reject(new Error("No cargó la API de YouTube"));
    };
    document.head.appendChild(s);
  });
  return carga;
};

/* Une tramos en segundos con decimales (los de un segundo de reproducción); los enteros se calculan al mandar. */
const unir = (tramos: TramoVisto[]): TramoVisto[] => {
  const orden = [...tramos].sort((a, b) => a[0] - b[0]);
  const fuera: TramoVisto[] = [];
  for (const [a, b] of orden) {
    const ult = fuera[fuera.length - 1];
    if (ult && a <= ult[1] + 0.5) ult[1] = Math.max(ult[1], b);
    else fuera.push([a, b]);
  }
  return fuera;
};

export function VideoMedido({
  slug,
  video,
  titulo,
  medir,
  preparar = false,
  onAvance,
}: {
  slug: string;
  video: string;
  titulo: string;
  /* true mientras falte medir (registro tardío sin constancia ni 85 % visto). */
  medir: boolean;
  /* true si la medición puede hacer falta pronto (médico sin registro): se precarga la API de YouTube. */
  preparar?: boolean;
  onAvance: (st: MyWebinarStatus) => void;
}) {
  const t = useT();
  /* Una vez enganchada, la medición sigue hasta salir de la página (el avance solo se manda si falta medir). */
  const conApi = useRef(false);
  if (medir) conApi.current = true;
  const [fallo, setFallo] = useState(false);
  const marco = useRef<HTMLIFrameElement>(null);
  const medirRef = useRef(medir);
  medirRef.current = medir;
  const avanceRef = useRef(onAvance);
  avanceRef.current = onAvance;
  const usarApi = conApi.current && !fallo;

  useEffect(() => {
    if (preparar && !fallo) cargarApiYoutube().catch(() => undefined);
  }, [preparar, fallo]);

  useEffect(() => {
    if (!usarApi || !marco.current) return;
    const iframe = marco.current;
    let vivo = true;
    let player: ReproductorYT | null = null;
    let tramos: TramoVisto[] = [];
    let ultimo: number | null = null;
    let enviando = false;
    let pendiente = false;
    let ultimoEnvio = Date.now();
    /* Al engancharse a un iframe que ya existe, los métodos del reproductor existen hasta onReady. */
    let listo = false;

    const enviar = async () => {
      if (!player || !listo || !medirRef.current || tramos.length === 0) return;
      if (enviando) {
        pendiente = true;
        return;
      }
      const duracion = Math.floor(player.getDuration());
      if (!(duracion >= 60)) return;
      enviando = true;
      ultimoEnvio = Date.now();
      try {
        const st = await apiPost<MyWebinarStatus>(`/api/me/webinars/${encodeURIComponent(slug)}/vista`, {
          tramos: fusionarTramos(tramos).slice(0, 300),
          duracion,
        });
        if (vivo) avanceRef.current(st);
      } catch {
        /* Sin conexión o rechazado: el siguiente aviso manda lo acumulado. */
      } finally {
        enviando = false;
        if (pendiente && vivo) {
          pendiente = false;
          void enviar();
        }
      }
    };

    const tic = () => {
      if (!player || !listo) return;
      if (player.getPlayerState() !== REPRODUCIENDO) {
        ultimo = null;
        return;
      }
      if (player.getPlaybackRate() > VELOCIDAD_MAXIMA_WEBINAR) {
        player.setPlaybackRate(1);
        ultimo = null;
        return;
      }
      const ahora = player.getCurrentTime();
      /* Un segundo de reproducción avanza ~1 s; un salto (adelantar o regresar) no cuenta. */
      if (ultimo !== null && ahora > ultimo && ahora - ultimo <= 2.5) tramos = unir([...tramos, [ultimo, ahora]]);
      ultimo = ahora;
      if (Date.now() - ultimoEnvio >= AVISO_VISTA_MS) void enviar();
    };

    cargarApiYoutube()
      .then((YT) => {
        if (!vivo) return;
        player = new YT.Player(iframe, {
          events: {
            onReady: () => {
              listo = true;
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === PAUSADO || e.data === TERMINADO) void enviar();
            },
            onPlaybackRateChange: (e: { data: number }) => {
              if (e.data > VELOCIDAD_MAXIMA_WEBINAR && medirRef.current) {
                player?.setPlaybackRate(1);
                toast("Para tu constancia, la grabación se ve a velocidad normal.");
              }
            },
          },
        });
      })
      .catch(() => {
        if (vivo) setFallo(true);
      });

    const reloj = window.setInterval(tic, 1000);
    const alOcultar = () => {
      if (document.visibilityState === "hidden") void enviar();
    };
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      void enviar();
      vivo = false;
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alOcultar);
      /* No se destruye el reproductor: el iframe es de React y el video sigue donde va. */
      player = null;
    };
  }, [usarApi, slug, video]);

  const origen = typeof window === "undefined" ? "" : `&origin=${encodeURIComponent(window.location.origin)}`;
  return (
    <>
      <div className="wl-video">
        <iframe
          ref={marco}
          src={`https://www.youtube-nocookie.com/embed/${video}?rel=0&playsinline=1&enablejsapi=1${origen}`}
          title={`${t("Grabación del webinar")}: ${titulo}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
      {fallo && medir ? (
        <p className="wl-video-aviso" role="status">
          {t("No pudimos medir tu avance. Si usas un bloqueador de contenido, desactívalo en este sitio y recarga la página.")}
        </p>
      ) : null}
    </>
  );
}

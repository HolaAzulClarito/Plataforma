/* Editor de banners a pantalla completa (15/12/2026). Rutas: /admin/banners/nuevo y /admin/banners/editar/:id.
   - Barra superior: volver, versión que se edita (web o móvil), modo (editar o vista previa), publicado y guardar.
   - Izquierda: los demás banners para pasar de uno a otro y "Nuevo banner".
   - Centro: lienzo grande con la proporción real. Se arrastra para mover la imagen, la rueda del mouse acerca o aleja y
     las flechas del teclado la mueven. Las guías marcan dónde caen las flechas y los puntos del carrusel.
   - Vista previa: el banner dentro de una maqueta del inicio (encabezado, carrusel y buscador), en escritorio o celular.
   - Derecha: imagen, ajuste, zoom, posición (con atajos de esquina), color de fondo, texto alternativo y enlace.
   Si hay cambios sin guardar, salir o cambiar de banner pide confirmación. Ctrl+S guarda. */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { BANNERS_MAX, ENCUADRE_INICIAL, esEnlaceBanner, isoToMx, type Banner, type BannerEncuadre, type BannerGuardar, type BannerImagen } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiPatch, apiPost } from "../../lib/api";
import { cx } from "../../lib/cx";
import { toast } from "../../state/toasts";
import { Biblioteca, RATIO_MOVIL, RATIO_WEB, rutaEditorBanner, Vista, type Elegida } from "./Banners";
import { confirmAction, StateTag, Switch, useAction, useAdminApi } from "./common";

type Version = "web" | "movil";

const FONDOS = [
  ["#ffffff", "Blanco"],
  ["#f0f4f5", "Gris claro"],
  ["#3a5806", "Verde Kirón"],
  ["#181818", "Negro"],
] as const;

/* Atajos de posición: x e y en % (object-position). */
const ANCLAS = [
  [0, 0, "Arriba a la izquierda"],
  [50, 0, "Arriba al centro"],
  [100, 0, "Arriba a la derecha"],
  [0, 50, "Al centro a la izquierda"],
  [50, 50, "Al centro"],
  [100, 50, "Al centro a la derecha"],
  [0, 100, "Abajo a la izquierda"],
  [50, 100, "Abajo al centro"],
  [100, 100, "Abajo a la derecha"],
] as const;

const lim = (n: number, min = 0, max = 100) => Math.round(Math.max(min, Math.min(max, n)));

/* Bloquea el scroll de la página de atrás mientras el editor está abierto. */
function useSinScroll() {
  useEffect(() => {
    const html = document.documentElement;
    const antes = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = antes;
    };
  }, []);
}

export function BannerEditorPage({ id }: { id: string | null }) {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const { data, loading, error, refetch } = useAdminApi<Banner[]>("/admin/banners");
  useSinScroll();
  /* Recién creado: llega en el estado de la navegación mientras la lista se vuelve a pedir. */
  const recien = (location.state as { banner?: Banner } | null)?.banner;
  const banner = id ? (data?.find((b) => b.id === id) ?? (recien?.id === id ? recien : undefined)) : null;

  if (id && !banner) {
    return (
      <div className="be be-solo">
        {data && !loading ? (
          <div className="be-vacio">
            <Icon name="layers" />
            <p>{t("Ese banner ya no existe.")}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate("/admin/banners")}>
              <Icon name="arrow-left" /> {t("Volver a banners")}
            </button>
          </div>
        ) : (
          <ApiStatus loading={!error} error={error} onRetry={refetch} />
        )}
      </div>
    );
  }
  return <Editor key={id ?? "nuevo"} banner={banner ?? null} lista={data ?? []} />;
}

function Editor({ banner, lista }: { banner: Banner | null; lista: Banner[] }) {
  const t = useT();
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const biblio = useAdminApi<BannerImagen[]>("/admin/banners/biblioteca");
  const [titulo, setTitulo] = useState(banner?.titulo ?? "");
  const [enlace, setEnlace] = useState(banner?.enlace ?? "");
  const [publicado, setPublicado] = useState(banner?.publicado ?? true);
  /* Caducidad (K-25): undefined = automática (solo al crear; la calcula la API), null = no vence, AAAA-MM-DD = ese día se quita. */
  const [vence, setVence] = useState<string | null | undefined>(banner ? banner.vence : undefined);
  const [imagen, setImagen] = useState<Elegida | null>(banner ? { ref: banner.imagenRef, url: banner.imagen } : null);
  const [movil, setMovil] = useState<Elegida | null>(banner?.imagenMovilRef ? { ref: banner.imagenMovilRef, url: banner.imagenMovil } : null);
  const [encuadre, setEncuadre] = useState<BannerEncuadre>(banner?.encuadre ?? ENCUADRE_INICIAL);
  const [encuadreMovil, setEncuadreMovil] = useState<BannerEncuadre>(banner?.encuadreMovil ?? ENCUADRE_INICIAL);
  const [version, setVersion] = useState<Version>("web");
  const [previa, setPrevia] = useState(false);
  const [guias, setGuias] = useState(true);
  const [eligiendo, setEligiendo] = useState<Version | null>(banner ? null : "web");

  const foto = JSON.stringify({ titulo, enlace, publicado, vence: vence ?? "auto", i: imagen?.ref ?? null, m: movil?.ref ?? null, encuadre, encuadreMovil });
  const [base, setBase] = useState(foto);
  const sucio = foto !== base;
  const enlaceOk = enlace.trim() === "" || esEnlaceBanner(enlace.trim());
  const actual = version === "web" ? imagen : movil;
  const enc = version === "web" ? encuadre : encuadreMovil;
  const setEnc = version === "web" ? setEncuadre : setEncuadreMovil;
  const info = biblio.data?.find((i) => i.ref === actual?.ref);
  const lleno = lista.length >= BANNERS_MAX;

  const salir = (destino: string) => {
    if (!sucio) return navigate(destino);
    confirmAction({ title: "Descartar cambios", message: t("Tienes cambios sin guardar en este banner. Si sales, se pierden."), confirm: "Descartar", tone: "danger", onConfirm: () => navigate(destino) });
  };

  const guardar = async () => {
    if (!imagen) return toast("Elige la imagen del banner");
    if (!titulo.trim()) return toast("Escribe el texto alternativo del banner");
    if (!enlaceOk) return toast("El enlace debe ser una ruta del sitio (/academia) o una dirección https://");
    const body: BannerGuardar = { titulo: titulo.trim(), enlace: enlace.trim() || null, publicado, imagen: imagen.ref, imagenMovil: movil?.ref ?? null, encuadre, encuadreMovil };
    if (vence !== undefined) body.vence = vence;
    const r = await run(() => (banner ? apiPatch<Banner>(`/admin/banners/${banner.id}`, body) : apiPost<Banner>("/admin/banners", body)), banner ? "Banner actualizado" : "Banner agregado");
    if (!r) return;
    /* La API pudo calcular la caducidad: se muestra la que quedó. */
    setVence(r.vence);
    setBase(JSON.stringify({ titulo, enlace, publicado, vence: r.vence ?? "auto", i: imagen.ref, m: movil?.ref ?? null, encuadre, encuadreMovil }));
    if (!banner) navigate(rutaEditorBanner(r.id), { replace: true, state: { banner: r } });
  };

  /* Ctrl+S guarda; Esc cierra la biblioteca. Se leen los valores del último render. */
  const atajos = useRef({ guardar, eligiendo, imagen });
  atajos.current = { guardar, eligiendo, imagen };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void atajos.current.guardar();
      } else if (e.key === "Escape" && atajos.current.eligiendo && atajos.current.imagen) {
        setEligiendo(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /* Aviso del navegador al cerrar la pestaña con cambios sin guardar. */
  useEffect(() => {
    if (!sucio) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [sucio]);

  const elegir = (i: BannerImagen) => {
    const e = { ref: i.ref, url: i.url };
    if (eligiendo === "web") {
      setImagen(e);
      if (!titulo.trim()) setTitulo(i.nombre);
    } else {
      setMovil(e);
    }
    setVersion(eligiendo ?? "web");
    setEligiendo(null);
  };

  return (
    <div className="be" role="dialog" aria-modal="true" aria-label={t(banner ? "Editar banner" : "Nuevo banner")}>
      <header className="be-top">
        <button type="button" className="be-back" onClick={() => salir("/admin/banners")}>
          <Icon name="arrow-left" /> <span>{t("Banners")}</span>
        </button>
        <div className="be-tit">
          <b>{banner ? banner.titulo : t("Nuevo banner")}</b>
          <small className={sucio ? "be-sucio" : undefined}>{t(sucio ? "Cambios sin guardar" : banner ? "Todo guardado" : "Sin guardar")}</small>
        </div>
        <div className="be-seg" role="tablist" aria-label={t("Versiones del banner")}>
          {(
            [
              ["web", "rectangle-horizontal", "Versión web"],
              ["movil", "rectangle-vertical", "Versión móvil"],
            ] as const
          ).map(([k, ic, label]) => (
            <button key={k} type="button" role="tab" aria-selected={version === k} className={version === k ? "on" : undefined} onClick={() => setVersion(k)}>
              <Icon name={ic} /> {t(label)}
              {k === "movil" && !movil ? <small>{t("opcional")}</small> : null}
            </button>
          ))}
        </div>
        <div className="be-seg" role="group" aria-label={t("Modo")}>
          <button type="button" aria-pressed={!previa} className={!previa ? "on" : undefined} onClick={() => setPrevia(false)}>
            <Icon name="pencil" /> {t("Editar")}
          </button>
          <button type="button" aria-pressed={previa} className={previa ? "on" : undefined} onClick={() => setPrevia(true)}>
            <Icon name="eye" /> {t("Vista previa")}
          </button>
        </div>
        <div className="be-acciones">
          <span className="be-pub">
            <Switch on={publicado} label="Publicado en el inicio" onToggle={() => setPublicado(!publicado)} />
            <span aria-hidden="true">{t(publicado ? "Publicado" : "Oculto")}</span>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => salir("/admin/banners")}>
            {t("Cancelar")}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void guardar()} disabled={busy || (!!banner && !sucio)} title={t("Ctrl + S")}>
            <Icon name="check" /> {t(banner ? "Guardar cambios" : "Agregar banner")}
          </button>
        </div>
      </header>

      <div className="be-cuerpo">
        <nav className="be-rail" aria-label={t("Banners")}>
          <button type="button" className="be-rail-nuevo" onClick={() => salir(rutaEditorBanner(null))} disabled={lleno || !banner} title={lleno ? t(`Máximo ${BANNERS_MAX} banners`) : undefined}>
            <Icon name="plus" /> {t("Nuevo banner")}
          </button>
          <ol>
            {!banner ? (
              <li>
                <span className="be-rail-item on" aria-current="page">
                  <span className="be-rail-img">{imagen?.url ? <Vista url={imagen.url} encuadre={encuadre} /> : <Icon name="layers" />}</span>
                  <b>{t("Nuevo banner")}</b>
                </span>
              </li>
            ) : null}
            {lista.map((b, i) => {
              const on = b.id === banner?.id;
              return (
                <li key={b.id}>
                  <button type="button" className={cx("be-rail-item", on && "on", !b.publicado && "off")} aria-current={on ? "page" : undefined} onClick={() => !on && salir(rutaEditorBanner(b.id))}>
                    <span className="be-rail-img">
                      <Vista url={on ? imagen?.url ?? null : b.imagen} encuadre={on ? encuadre : b.encuadre} />
                      <i>{i + 1}</i>
                    </span>
                    <b>{on ? titulo || b.titulo : b.titulo}</b>
                    <StateTag cls={(on ? publicado : b.publicado) ? "st-ok" : "st-draft"}>{t((on ? publicado : b.publicado) ? "Publicado" : "Oculto")}</StateTag>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <main className={cx("be-lienzo", previa && "previa")}>
          {previa ? (
            <Previa version={version} imagen={imagen} movil={movil} encuadre={encuadre} encuadreMovil={encuadreMovil} titulo={titulo} />
          ) : actual?.url ? (
            <>
              <div className="be-lienzo-bar">
                <span>{t(version === "web" ? "Versión web · 1920 × 800 px (12:5)" : "Versión móvil · 1080 × 1350 px (4:5)")}</span>
                <label className="be-guias">
                  <input type="checkbox" checked={guias} onChange={(e) => setGuias(e.target.checked)} /> {t("Mostrar guías")}
                </label>
              </div>
              <Lienzo url={actual.url} valor={enc} onCambiar={setEnc} movil={version === "movil"} guias={guias} />
              <p className="be-ayuda">{t("Arrastra la imagen para acomodarla. Rueda del mouse: zoom. Flechas del teclado: mover (con Shift, más rápido).")}</p>
            </>
          ) : actual ? (
            <div className="be-vacio">
              <Icon name="triangle-alert" />
              <p>{t("Esa imagen ya no está en la biblioteca. Elige otra.")}</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEligiendo(version)}>
                <Icon name="layers" /> {t("Cambiar imagen")}
              </button>
            </div>
          ) : (
            <div className="be-vacio">
              <Icon name={version === "web" ? "rectangle-horizontal" : "rectangle-vertical"} />
              <p>
                {t(
                  version === "web"
                    ? "Elige la imagen de la versión web en la biblioteca o sube una nueva. Recomendado: 1920 × 800 px (12:5)."
                    : "Sin versión móvil, en celular se muestra la versión web con su encuadre. Recomendado: vertical, 1080 × 1350 px (4:5).",
                )}
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEligiendo(version)}>
                <Icon name="layers" /> {t(version === "web" ? "Elegir imagen" : "Elegir versión móvil")}
              </button>
            </div>
          )}
        </main>

        <aside className="be-panel" aria-label={t("Ajustes del banner")}>
          <section className="be-sec">
            <h3>{t(version === "web" ? "Imagen web" : "Imagen móvil")}</h3>
            {actual?.url ? (
              <div className="be-img">
                <img src={actual.url} alt="" />
                <span>
                  <b>{info?.nombre ?? t("Imagen elegida")}</b>
                  <small>{info?.ancho && info.alto ? `${info.ancho} × ${info.alto} px` : t("Medida no registrada")}</small>
                </span>
              </div>
            ) : null}
            <div className="be-fila">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEligiendo(version)}>
                <Icon name="layers" /> {t(actual ? "Cambiar imagen" : version === "web" ? "Elegir imagen" : "Elegir versión móvil")}
              </button>
              {version === "movil" && movil ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMovil(null)}>
                  <Icon name="x" /> {t("Quitar versión móvil")}
                </button>
              ) : null}
            </div>
            {info?.ancho && info.alto ? <AvisoMedida ancho={info.ancho} alto={info.alto} movil={version === "movil"} ajuste={enc.ajuste} /> : null}
          </section>

          {actual?.url ? <Controles valor={enc} onCambiar={setEnc} /> : null}

          <section className="be-sec">
            <h3>{t("Datos del banner")}</h3>
            <div className="form-row">
              <label className="l" htmlFor="bnTitulo">
                {t("Texto alternativo")}
              </label>
              <input className="input" id="bnTitulo" maxLength={160} required value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={t("Lo que dice el banner, p. ej. Nuevo Spirocard Duo")} />
              <p className="bn-nota">{t("Lo leen los lectores de pantalla y los buscadores.")}</p>
            </div>
            <div className="form-row">
              <label className="l" htmlFor="bnEnlace">
                {t("Enlace (opcional)")}
              </label>
              <input className="input" id="bnEnlace" maxLength={500} value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="/productos" aria-invalid={!enlaceOk || undefined} />
              <p className={cx("bn-nota", !enlaceOk && "be-error")}>{t(enlaceOk ? "Ruta del sitio (/academia) o dirección completa (https://…). Vacío: el banner no lleva a ningún lado." : "El enlace debe ser una ruta del sitio (/academia) o una dirección https://")}</p>
            </div>
            <div className="form-row">
              <label className="l" htmlFor="bnVence">
                {t("Se quita del inicio el")}
              </label>
              <input
                className="input"
                id="bnVence"
                type="date"
                value={vence ?? ""}
                disabled={vence === null}
                onChange={(e) => setVence(e.target.value || (banner ? null : undefined))}
              />
              <label className="be-guias" style={{ marginTop: 8 }}>
                <input type="checkbox" checked={vence === null} onChange={(e) => setVence(e.target.checked ? null : (banner?.vence ?? undefined))} /> {t("No quitarlo nunca")}
              </label>
              <p className="bn-nota">
                {vence === undefined
                  ? t("Automática: si el banner es de un webinar, se quita al día siguiente del webinar; si no, a los 6 meses. Se calcula al guardar.")
                  : vence === null
                    ? t("Se queda en el inicio hasta que lo despubliques.")
                    : `${t("Desde el")} ${isoToMx(vence)} ${t("deja de mostrarse en el inicio; aquí se queda como vencido.")}`}
              </p>
            </div>
          </section>
        </aside>

        {eligiendo ? (
          <div className="be-lib" role="region" aria-label={t("Biblioteca")}>
            <div className="be-lib-h">
              <div>
                <h2>{t(eligiendo === "web" ? "Elige la versión web" : "Elige la versión móvil")}</h2>
                <p>{t(eligiendo === "web" ? "Elige la versión web del banner (1920 × 800 px recomendado) o sube una nueva." : "Elige la versión móvil (vertical, 1080 × 1350 px recomendado) o sube una nueva.")}</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => (imagen || eligiendo === "movil" ? setEligiendo(null) : salir("/admin/banners"))}>
                <Icon name="x" /> {t("Cerrar")}
              </button>
            </div>
            <Biblioteca movil={eligiendo === "movil"} elegida={(eligiendo === "web" ? imagen : movil)?.ref ?? null} onElegir={elegir} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* Explica qué pasa con una imagen de otra proporción. */
function AvisoMedida({ ancho, alto, movil, ajuste }: { ancho: number; alto: number; movil: boolean; ajuste: BannerEncuadre["ajuste"] }) {
  const t = useT();
  const objetivo = movil ? 1080 / 1350 : 1920 / 800;
  const r = ancho / alto;
  if (Math.abs(r - objetivo) / objetivo < 0.04) return <p className="be-ok"><Icon name="circle-check" /> {t("La imagen tiene la proporción exacta del banner.")}</p>;
  const masAncha = r > objetivo;
  const msg =
    ajuste === "rellenar"
      ? masAncha
        ? "La imagen es más ancha que el banner: con Rellenar se recortan los lados. Muévela para elegir qué parte se ve."
        : "La imagen es más alta que el banner: con Rellenar se recorta arriba y abajo. Muévela para elegir qué parte se ve."
      : masAncha
        ? "La imagen es más ancha que el banner: con Completa queda una franja arriba y abajo con el color de fondo."
        : "La imagen es más alta que el banner: con Completa queda una franja a los lados con el color de fondo.";
  return (
    <p className="bn-aviso">
      <Icon name="info" /> {t(msg)}
    </p>
  );
}

/* ---------- Lienzo ---------- */

function Lienzo({ url, valor, onCambiar, movil, guias }: { url: string; valor: BannerEncuadre; onCambiar: (e: BannerEncuadre) => void; movil: boolean; guias: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ x: number; y: number; ex: number; ey: number; w: number; h: number } | null>(null);
  const ultimo = useRef({ valor, onCambiar });
  ultimo.current = { valor, onCambiar };
  const set = (p: Partial<BannerEncuadre>) => onCambiar({ ...valor, ...p });

  /* Rueda: zoom en pasos de 5 % (listener nativo para poder evitar el scroll). */
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { valor: v, onCambiar: cb } = ultimo.current;
      cb({ ...v, zoom: lim(v.zoom + (e.deltaY < 0 ? 5 : -5), 100, 300) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /* Arrastrar la imagen hacia un lado la mueve hacia ese lado (el punto visible va al contrario). */
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    arrastre.current = { x: e.clientX, y: e.clientY, ex: valor.x, ey: valor.y, w: r.width, h: r.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!a) return;
    const k = 100 / (valor.zoom / 100);
    set({ x: lim(a.ex - ((e.clientX - a.x) / a.w) * k), y: lim(a.ey - ((e.clientY - a.y) / a.h) * k) });
  };
  const up = () => {
    arrastre.current = null;
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const paso = e.shiftKey ? 5 : 1;
    const mov: Record<string, Partial<BannerEncuadre>> = {
      ArrowLeft: { x: lim(valor.x + paso) },
      ArrowRight: { x: lim(valor.x - paso) },
      ArrowUp: { y: lim(valor.y + paso) },
      ArrowDown: { y: lim(valor.y - paso) },
      "+": { zoom: lim(valor.zoom + 5, 100, 300) },
      "=": { zoom: lim(valor.zoom + 5, 100, 300) },
      "-": { zoom: lim(valor.zoom - 5, 100, 300) },
    };
    const p = mov[e.key];
    if (!p) return;
    e.preventDefault();
    set(p);
  };

  return (
    <div className={cx("be-marco", movil && "movil")} style={{ aspectRatio: movil ? RATIO_MOVIL : RATIO_WEB }}>
      <div
        ref={ref}
        className="be-arrastre"
        tabIndex={0}
        role="application"
        aria-label={t("Lienzo del banner: arrastra o usa las flechas para mover la imagen, + y - para el zoom")}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <Vista url={url} encuadre={valor} movil={movil} />
        {guias ? (
          <div className="be-guias-capa" aria-hidden="true">
            <i className="v1" />
            <i className="v2" />
            <i className="h1" />
            <i className="h2" />
            <span className="z-flecha izq">{t("Flecha")}</span>
            <span className="z-flecha der">{t("Flecha")}</span>
            <span className="z-puntos">{t("Puntos")}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- Controles del encuadre ---------- */

function Controles({ valor, onCambiar }: { valor: BannerEncuadre; onCambiar: (e: BannerEncuadre) => void }) {
  const t = useT();
  const set = (p: Partial<BannerEncuadre>) => onCambiar({ ...valor, ...p });
  const hex = /^#[0-9a-f]{6}$/i;
  const [texto, setTexto] = useState(valor.fondo);
  useEffect(() => setTexto(valor.fondo), [valor.fondo]);

  return (
    <>
      <section className="be-sec">
        <h3>{t("Ajuste")}</h3>
        <div className="be-ajuste" role="radiogroup" aria-label={t("Ajuste")}>
          {(
            [
              ["rellenar", "Rellenar", "Cubre todo el banner; se recorta lo que sobra"],
              ["completa", "Completa", "Se ve toda la imagen; el espacio libre toma el color de fondo"],
            ] as const
          ).map(([k, label, ayuda]) => (
            <button key={k} type="button" role="radio" aria-checked={valor.ajuste === k} className={valor.ajuste === k ? "on" : undefined} onClick={() => set({ ajuste: k })}>
              <b>{t(label)}</b>
              <small>{t(ayuda)}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="be-sec">
        <h3>{t("Zoom")}</h3>
        <div className="be-zoom">
          <button type="button" className="mini" onClick={() => set({ zoom: lim(valor.zoom - 10, 100, 300) })} aria-label={t("Alejar")} disabled={valor.zoom <= 100}>
            −
          </button>
          <input type="range" min={100} max={300} step={5} value={valor.zoom} onChange={(e) => set({ zoom: Number(e.target.value) })} aria-label={t("Zoom")} />
          <button type="button" className="mini" onClick={() => set({ zoom: lim(valor.zoom + 10, 100, 300) })} aria-label={t("Acercar")} disabled={valor.zoom >= 300}>
            +
          </button>
          <output>{valor.zoom}%</output>
        </div>
      </section>

      <section className="be-sec">
        <h3>{t("Posición")}</h3>
        <div className="be-pos">
          <div className="be-anclas" role="group" aria-label={t("Posición rápida")}>
            {ANCLAS.map(([x, y, label]) => (
              <button key={label} type="button" className={valor.x === x && valor.y === y ? "on" : undefined} aria-pressed={valor.x === x && valor.y === y} aria-label={t(label)} title={t(label)} onClick={() => set({ x, y })}>
                <i />
              </button>
            ))}
          </div>
          <div className="be-rangos">
            <label className="bn-rango">
              <span>{t("Horizontal")}</span>
              <input type="range" min={0} max={100} value={valor.x} onChange={(e) => set({ x: Number(e.target.value) })} />
              <output>{valor.x}%</output>
            </label>
            <label className="bn-rango">
              <span>{t("Vertical")}</span>
              <input type="range" min={0} max={100} value={valor.y} onChange={(e) => set({ y: Number(e.target.value) })} />
              <output>{valor.y}%</output>
            </label>
          </div>
        </div>
      </section>

      <section className="be-sec">
        <h3>{t("Color de fondo")}</h3>
        <p className="bn-nota be-nota-top">{t("Se ve en los espacios libres con Completa o al alejar la imagen.")}</p>
        <div className="be-fondos">
          {FONDOS.map(([c, label]) => (
            <button key={c} type="button" className={valor.fondo === c ? "on" : undefined} style={{ background: c }} aria-pressed={valor.fondo === c} aria-label={t(label)} title={t(label)} onClick={() => set({ fondo: c })} />
          ))}
          <label className="be-color" title={t("Otro color")}>
            <input type="color" value={valor.fondo} onChange={(e) => set({ fondo: e.target.value })} aria-label={t("Otro color")} />
          </label>
          <input
            className="input be-hex"
            value={texto}
            maxLength={7}
            aria-label={t("Color en hexadecimal")}
            onChange={(e) => {
              const v = e.target.value.trim();
              setTexto(v);
              if (hex.test(v)) set({ fondo: v.toLowerCase() });
            }}
            onBlur={() => setTexto(valor.fondo)}
          />
        </div>
      </section>

      <section className="be-sec">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar({ ...ENCUADRE_INICIAL, fondo: valor.fondo })}>
          <Icon name="rotate-ccw" /> {t("Restablecer encuadre")}
        </button>
      </section>
    </>
  );
}

/* ---------- Vista previa ---------- */

/* Maqueta del inicio con el banner: en escritorio, ventana de navegador; en celular, marco de teléfono. En celular se
   usa la versión móvil y, sin ella, la web con su encuadre (igual que el sitio). */
function Previa({ version, imagen, movil, encuadre, encuadreMovil, titulo }: { version: Version; imagen: Elegida | null; movil: Elegida | null; encuadre: BannerEncuadre; encuadreMovil: BannerEncuadre; titulo: string }) {
  const t = useT();
  const enCel = version === "movil";
  const usaMovil = enCel && !!movil?.url;
  const url = usaMovil ? movil!.url : (imagen?.url ?? null);
  return (
    <div className={cx("be-prev", enCel ? "cel" : "web")}>
      <p className="be-prev-nota">
        <Icon name="eye" /> {t(enCel ? (usaMovil ? "Así se verá en celular." : "Sin versión móvil: en celular se ve la versión web.") : "Así se verá en el inicio, en escritorio.")}
      </p>
      <div className="be-disp" aria-label={titulo || undefined}>
        {enCel ? <span className="be-notch" aria-hidden="true" /> : (
          <div className="be-nav" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>kironmexico.com</span>
          </div>
        )}
        <div className="be-pag" aria-hidden="true">
          <div className="be-mhead">
            <img src="/img/kiron-logo.png" alt="" />
            {enCel ? (
              <Icon name="menu" />
            ) : (
              <span className="be-mnav">
                <i>{t("Productos")}</i>
                <i>{t("Academia")}</i>
                <i>{t("Representantes")}</i>
                <i>{t("Distribuidores")}</i>
                <i>{t("Videoteca")}</i>
              </span>
            )}
          </div>
          <div className="be-mban">
            <Vista url={url} encuadre={usaMovil ? encuadreMovil : encuadre} movil={usaMovil} />
            <span className="be-mflecha izq">
              <Icon name="chevron-left" />
            </span>
            <span className="be-mflecha der">
              <Icon name="chevron-right" />
            </span>
            <span className="be-mpuntos">
              <i className="on" />
              <i />
              <i />
            </span>
          </div>
          <div className="be-mbusca">
            <span className="be-minput">
              <Icon name="search" /> {t("Busca por producto o clasificación")}
              <b>{t("Buscar")}</b>
            </span>
            <span className="be-mchips">
              {["Oftálmicos", "Cardiológicos", "Endoparasiticidas", "Biológicos"].map((c) => (
                <i key={c}>{t(c)}</i>
              ))}
            </span>
          </div>
          <div className="be-mresto">
            <i />
            <i />
          </div>
        </div>
      </div>
    </div>
  );
}

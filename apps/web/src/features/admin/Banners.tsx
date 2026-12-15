/* Banners del inicio (decisión del 15/12/2026).
   - Pestaña Banners: los que abren la página de inicio, con orden, publicación, edición y borrado.
   - Pestaña Biblioteca: imágenes que se pueden reutilizar (flyers de webinars, portadas de cursos y las subidas para
     banners). Se suben imágenes nuevas y se borran las subidas que ningún banner usa.
   - Cada banner tiene dos versiones: web (12:5) y móvil (4:5, opcional; sin ella el celular muestra la web). Para cada una
     se elige la imagen de la biblioteca (o se sube ahí mismo) y se ajusta su encuadre: completa o rellenando, zoom,
     posición (arrastrando la vista previa) y color de fondo. Así se acomodan las imágenes que llegan de otros tamaños. Sin banners publicados, el inicio se muestra sin cabecera. */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  BANNER_MAX_BYTES,
  BANNER_MEDIDA,
  BANNER_MEDIDA_MOVIL,
  BANNERS_MAX,
  ENCUADRE_INICIAL,
  esEnlaceBanner,
  estiloEncuadre,
  type Banner,
  type BannerEncuadre,
  type BannerGuardar,
  type BannerImagen,
  type BannerImagenAlta,
  type BannerOrigen,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPatch, apiPost, apiPut } from "../../lib/api";
import { cx } from "../../lib/cx";
import { closeModal, openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { confirmAction, readImage, StateTag, Switch, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

const TIPOS = /^image\/(webp|jpeg|png)$/;
const MENSAJES = { type: "La imagen debe ser WebP, JPG o PNG", size: "La imagen pesa más de 1.5 MB" };
const ORIGENES: Record<BannerOrigen, string> = { subida: "Subida", webinar: "Webinar", curso: "Curso" };
const RATIO_WEB = `${BANNER_MEDIDA.ancho} / ${BANNER_MEDIDA.alto}`;
const RATIO_MOVIL = `${BANNER_MEDIDA_MOVIL.ancho} / ${BANNER_MEDIDA_MOVIL.alto}`;
const esVertical = (i: BannerImagen) => !!i.ancho && !!i.alto && i.alto > i.ancho;

/* Lee el archivo (sin convertirlo: se sube tal cual llega de diseño) con su medida real. */
async function leerArchivo(file: File | undefined): Promise<BannerImagenAlta | null> {
  const url = await readImage(file, TIPOS, BANNER_MAX_BYTES, MENSAJES);
  if (!url || !file) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ nombre: file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 160) || "Imagen", imagen: url, ancho: img.naturalWidth, alto: img.naturalHeight });
    img.onerror = () => {
      toast(MENSAJES.type);
      resolve(null);
    };
    img.src = url;
  });
}

/* El banner tal como se verá en el inicio (misma proporción y encuadre). */
function Vista({ url, encuadre, className, movil }: { url: string | null; encuadre: BannerEncuadre; className?: string; movil?: boolean }) {
  return (
    <div className={cx("bn-vista", movil && "movil", className)} style={{ aspectRatio: movil ? RATIO_MOVIL : RATIO_WEB, background: encuadre.fondo }}>
      {url ? <img src={url} alt="" style={estiloEncuadre(encuadre)} draggable={false} /> : <Icon name="layers" />}
    </div>
  );
}

/* ---------- Biblioteca ---------- */

/* movil: al elegir la versión móvil, las imágenes verticales van primero. */
function Biblioteca({ onElegir, elegida, movil }: { onElegir?: (img: BannerImagen) => void; elegida?: string | null; movil?: boolean }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<BannerImagen[]>("/admin/banners/biblioteca");
  const { busy, run } = useAction();
  const [filtro, setFiltro] = useState<BannerOrigen | "">("");
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const filtradas = (data ?? []).filter((i) => (!filtro || i.origen === filtro) && i.nombre.toLowerCase().includes(q.trim().toLowerCase()));
  const lista = movil ? [...filtradas.filter(esVertical), ...filtradas.filter((i) => !esVertical(i))] : filtradas;

  const subir = async (file: File | undefined) => {
    const alta = await leerArchivo(file);
    if (!alta) return;
    const nueva = await run(() => apiPost<BannerImagen>("/admin/banners/biblioteca", alta), "Imagen agregada a la biblioteca");
    if (nueva && onElegir) onElegir(nueva);
  };
  const borrar = (i: BannerImagen) =>
    confirmAction({
      title: "Quitar de la biblioteca",
      message: t("Se borra la imagen de la biblioteca. Esta acción no se puede deshacer."),
      confirm: "Quitar",
      onConfirm: () => run(() => apiDelete(`/admin/banners/biblioteca/${i.id}`), "Imagen quitada"),
    });

  return (
    <div className="bn-lib">
      <div className="bn-lib-bar">
        <div className="bn-chips" role="group" aria-label={t("Origen")}>
          {(["", "subida", "webinar", "curso"] as const).map((k) => (
            <button key={k || "todas"} type="button" className={filtro === k ? "on" : undefined} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {t(k ? `${ORIGENES[k]}s` : "Todas")}
            </button>
          ))}
        </div>
        <input className="input bn-buscar" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Buscar por nombre")} aria-label={t("Buscar por nombre")} />
        <label className="sr" htmlFor={onElegir ? "bnSubirElegir" : "bnSubir"}>
          {t("Subir imagen (WebP, JPG o PNG, máximo 1.5 MB)")}
        </label>
        <input
          ref={ref}
          className="sr"
          type="file"
          id={onElegir ? "bnSubirElegir" : "bnSubir"}
          accept="image/webp,image/jpeg,image/png"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            void subir(f);
          }}
        />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => ref.current?.click()} disabled={busy}>
          <Icon name="upload" /> {t("Subir imagen")}
        </button>
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        lista.length ? (
          <ul className="bn-grid">
            {lista.map((i) => {
              const sel = elegida === i.ref;
              const cuerpo = (
                <>
                  <span className="bn-grid-img">
                    <img src={i.url} alt="" loading="lazy" />
                  </span>
                  <span className="bn-grid-txt">
                    <b>{i.nombre}</b>
                    <small>
                      {t(ORIGENES[i.origen])}
                      {i.ancho && i.alto ? ` · ${i.ancho} × ${i.alto} px` : ""}
                      {esVertical(i) ? ` · ${t("Vertical")}` : ""}
                    </small>
                    {i.enUso ? <small className="bn-uso">{t(i.enUso === 1 ? "En uso en 1 banner" : `En uso en ${i.enUso} banners`)}</small> : null}
                  </span>
                </>
              );
              return (
                <li key={i.ref} className={cx("bn-grid-item", sel && "sel")}>
                  {onElegir ? (
                    <button type="button" className="bn-grid-pick" onClick={() => onElegir(i)} aria-pressed={sel} aria-label={`${t("Elegir")} · ${i.nombre}`}>
                      {cuerpo}
                    </button>
                  ) : (
                    <div className="bn-grid-pick">{cuerpo}</div>
                  )}
                  {i.origen === "subida" && !onElegir ? (
                    <button
                      type="button"
                      className="mini bn-grid-del"
                      onClick={() => borrar(i)}
                      disabled={busy || i.enUso > 0}
                      title={i.enUso ? t("Un banner usa esta imagen") : undefined}
                      aria-label={`${t("Quitar")} · ${i.nombre}`}
                    >
                      <Icon name="trash-2" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="bn-vacio">{t(data.length ? "Ninguna imagen coincide con la búsqueda." : "La biblioteca está vacía. Sube la primera imagen.")}</p>
        )
      ) : null}
    </div>
  );
}

/* ---------- Encuadre ---------- */

function Encuadre({ url, valor, onCambiar, movil }: { url: string; valor: BannerEncuadre; onCambiar: (e: BannerEncuadre) => void; movil?: boolean }) {
  const t = useT();
  const arrastre = useRef<{ x: number; y: number; ex: number; ey: number; w: number; h: number } | null>(null);
  const set = (p: Partial<BannerEncuadre>) => onCambiar({ ...valor, ...p });
  const lim = (n: number) => Math.round(Math.max(0, Math.min(100, n)));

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

  return (
    <div className="bn-enc">
      <div className={cx("bn-enc-prev", movil && "movil")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title={t("Arrastra para acomodar la imagen")}>
        <Vista url={url} encuadre={valor} movil={movil} />
      </div>
      <p className="bn-nota">{t(movil ? "Así se verá en celular. Arrastra la imagen para acomodarla." : "Así se verá en el inicio. Arrastra la imagen para acomodarla.")}</p>
      <div className="bn-enc-ctrl">
        <div className="bn-seg" role="radiogroup" aria-label={t("Ajuste")}>
          {(
            [
              ["rellenar", "Rellenar", "Cubre todo el banner; se recorta lo que sobra"],
              ["completa", "Completa", "Se ve toda la imagen; el espacio libre toma el color de fondo"],
            ] as const
          ).map(([k, label, ayuda]) => (
            <button key={k} type="button" role="radio" aria-checked={valor.ajuste === k} className={valor.ajuste === k ? "on" : undefined} onClick={() => set({ ajuste: k })} title={t(ayuda)}>
              {t(label)}
            </button>
          ))}
        </div>
        <label className="bn-rango">
          <span>{t("Zoom")}</span>
          <input type="range" min={100} max={300} step={5} value={valor.zoom} onChange={(e) => set({ zoom: Number(e.target.value) })} />
          <output>{valor.zoom}%</output>
        </label>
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
        <label className="bn-color">
          <span>{t("Color de fondo")}</span>
          <input type="color" value={valor.fondo} onChange={(e) => set({ fondo: e.target.value })} />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCambiar({ ...ENCUADRE_INICIAL, fondo: valor.fondo })}>
          <Icon name="rotate-ccw" /> {t("Restablecer")}
        </button>
      </div>
    </div>
  );
}

/* ---------- Formulario ---------- */

interface Elegida {
  ref: string;
  url: string | null;
}

function BannerForm({ banner }: { banner: Banner | null }) {
  const t = useT();
  const { busy, run } = useAction();
  const [titulo, setTitulo] = useState(banner?.titulo ?? "");
  const [enlace, setEnlace] = useState(banner?.enlace ?? "");
  const [publicado, setPublicado] = useState(banner?.publicado ?? true);
  const [imagen, setImagen] = useState<Elegida | null>(banner ? { ref: banner.imagenRef, url: banner.imagen } : null);
  const [movil, setMovil] = useState<Elegida | null>(banner?.imagenMovilRef ? { ref: banner.imagenMovilRef, url: banner.imagenMovil } : null);
  const [encuadre, setEncuadre] = useState<BannerEncuadre>(banner?.encuadre ?? ENCUADRE_INICIAL);
  const [encuadreMovil, setEncuadreMovil] = useState<BannerEncuadre>(banner?.encuadreMovil ?? ENCUADRE_INICIAL);
  const [version, setVersion] = useState<"web" | "movil">("web");
  const [eligiendo, setEligiendo] = useState<"imagen" | "movil" | null>(banner ? null : "imagen");
  const enlaceOk = enlace.trim() === "" || esEnlaceBanner(enlace.trim());

  const guardar = async () => {
    if (!imagen) return toast("Elige la imagen del banner");
    if (!titulo.trim()) return toast("Escribe el texto alternativo del banner");
    if (!enlaceOk) return toast("El enlace debe ser una ruta del sitio (/academia) o una dirección https://");
    const body: BannerGuardar = { titulo: titulo.trim(), enlace: enlace.trim() || null, publicado, imagen: imagen.ref, imagenMovil: movil?.ref ?? null, encuadre, encuadreMovil };
    const ok = await run(() => (banner ? apiPatch<Banner>(`/admin/banners/${banner.id}`, body) : apiPost<Banner>("/admin/banners", body)), banner ? "Banner actualizado" : "Banner agregado");
    if (ok) closeModal();
  };

  if (eligiendo) {
    const actual = eligiendo === "imagen" ? imagen : movil;
    return (
      <div className="modal-b bn-form">
        <p className="bn-paso">
          {t(eligiendo === "imagen" ? "Elige la versión web del banner (1920 × 800 px recomendado) o sube una nueva." : "Elige la versión móvil (vertical, 1080 × 1350 px recomendado) o sube una nueva.")}
        </p>
        <Biblioteca
          movil={eligiendo === "movil"}
          elegida={actual?.ref ?? null}
          onElegir={(i) => {
            const e = { ref: i.ref, url: i.url };
            if (eligiendo === "imagen") {
              setImagen(e);
              if (!titulo.trim()) setTitulo(i.nombre);
              setVersion("web");
            } else {
              setMovil(e);
              setVersion("movil");
            }
            setEligiendo(null);
          }}
        />
        {imagen ? (
          <div className="bn-foot">
            <button type="button" className="btn btn-ghost" onClick={() => setEligiendo(null)}>
              <Icon name="arrow-left" /> {t("Volver al banner")}
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="modal-b bn-form">
      <div className="form-row">
        <div className="bn-fila">
          <div className="bn-versiones" role="tablist" aria-label={t("Versiones del banner")}>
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
          {version === "web" || movil ? (
            <span className="bn-acts">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEligiendo(version === "web" ? "imagen" : "movil")}>
                <Icon name="layers" /> {t("Cambiar imagen")}
              </button>
              {version === "movil" ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMovil(null)}>
                  <Icon name="x" /> {t("Quitar versión móvil")}
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
        {version === "web" ? (
          imagen?.url ? (
            <Encuadre url={imagen.url} valor={encuadre} onCambiar={setEncuadre} />
          ) : (
            <p className="bn-aviso">{t("Esa imagen ya no está en la biblioteca. Elige otra.")}</p>
          )
        ) : movil ? (
          movil.url ? (
            <Encuadre url={movil.url} valor={encuadreMovil} onCambiar={setEncuadreMovil} movil />
          ) : (
            <p className="bn-aviso">{t("Esa imagen ya no está en la biblioteca. Elige otra.")}</p>
          )
        ) : (
          <div className="bn-sin-movil">
            <Icon name="rectangle-vertical" />
            <p>{t("Sin versión móvil, en celular se muestra la versión web con su encuadre. Recomendado: vertical, 1080 × 1350 px (4:5).")}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setEligiendo("movil")}>
              <Icon name="layers" /> {t("Elegir versión móvil")}
            </button>
          </div>
        )}
      </div>
      <div className="bn-dos">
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
          <p className="bn-nota">{t("Ruta del sitio (/academia) o dirección completa (https://…). Vacío: el banner no lleva a ningún lado.")}</p>
        </div>
      </div>
      <label className="bn-check">
        <input type="checkbox" checked={publicado} onChange={(e) => setPublicado(e.target.checked)} /> {t("Publicado en el inicio")}
      </label>
      <div className="bn-foot">
        <button type="button" className="btn btn-ghost" onClick={() => closeModal()}>
          {t("Cancelar")}
        </button>
        <button type="button" className="btn btn-primary" onClick={guardar} disabled={busy}>
          {t(banner ? "Guardar cambios" : "Agregar banner")}
        </button>
      </div>
    </div>
  );
}

const abrirForm = (b: Banner | null) => openModal({ title: b ? "Editar banner" : "Nuevo banner", content: <BannerForm banner={b} /> });

/* ---------- Página ---------- */

function ListaBanners() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<Banner[]>("/admin/banners");
  const { busy, run } = useAction();
  const lista = data ?? [];
  const publicados = lista.filter((b) => b.publicado && b.imagen).length;

  const mover = (i: number, d: number) => {
    const ids = lista.map((b) => b.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    void run(() => apiPut<Banner[]>("/admin/banners/orden", { ids }), "Orden actualizado");
  };
  const publicar = (b: Banner) => void run(() => apiPatch<Banner>(`/admin/banners/${b.id}`, { publicado: !b.publicado }), b.publicado ? "Banner oculto" : "Banner publicado");
  const borrar = (b: Banner) =>
    confirmAction({
      title: "Borrar banner",
      message: t("Se borra el banner. La imagen se queda en la biblioteca."),
      confirm: "Borrar",
      onConfirm: () => run(() => apiDelete(`/admin/banners/${b.id}`), "Banner borrado"),
    });

  return (
    <>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <>
          <p className="bn-intro">
            <Icon name="info" />{" "}
            {publicados
              ? t("El inicio muestra los banners publicados en este orden. Con más de uno, cambian solos cada 7 segundos.")
              : t("No hay banners publicados: el inicio se muestra sin cabecera hasta que publiques uno.")}
          </p>
          <ol className="bn-list">
            {lista.map((b, i) => (
              <li key={b.id} className={b.publicado ? "bn-item" : "bn-item off"}>
                <div className="bn-thumbs">
                  <Vista url={b.imagen} encuadre={b.encuadre} className="bn-thumb" />
                  {b.imagenMovilRef ? <Vista url={b.imagenMovil} encuadre={b.encuadreMovil} className="bn-thumb" movil /> : <span className="bn-thumb-sin" title={t("Sin versión móvil")}><Icon name="rectangle-vertical" /></span>}
                </div>
                <div className="bn-info">
                  <b>{b.titulo}</b>
                  <span>
                    <StateTag cls={b.publicado ? "st-ok" : "st-draft"}>{t(b.publicado ? "Publicado" : "Oculto")}</StateTag>
                    <small>{t(b.imagenMovilRef ? "Web y móvil" : "Solo versión web")}</small>
                    {!b.imagen ? <small className="bn-uso">{t("Su imagen ya no existe")}</small> : null}
                  </span>
                  {b.enlace ? <code>{b.enlace}</code> : <small className="bn-sin">{t("Sin enlace")}</small>}
                </div>
                <div className="bn-tools">
                  <Switch on={b.publicado} label={`Publicado · ${b.titulo}`} onToggle={() => publicar(b)} disabled={busy} />
                  <button type="button" className="mini" onClick={() => mover(i, -1)} disabled={busy || i === 0} aria-label={`${t("Subir")} · ${b.titulo}`}>
                    ↑
                  </button>
                  <button type="button" className="mini" onClick={() => mover(i, 1)} disabled={busy || i === lista.length - 1} aria-label={`${t("Bajar")} · ${b.titulo}`}>
                    ↓
                  </button>
                  <button type="button" className="mini" onClick={() => abrirForm(b)} aria-label={`${t("Editar")} · ${b.titulo}`}>
                    <Icon name="pencil" /> {t("Editar")}
                  </button>
                  <button type="button" className="mini" onClick={() => borrar(b)} disabled={busy} aria-label={`${t("Borrar")} · ${b.titulo}`}>
                    <Icon name="trash-2" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {!lista.length ? (
            <div className="bn-empty">
              <Icon name="layers" />
              <p>{t("Todavía no hay banners. Arma el primero con una imagen de la biblioteca o sube una nueva.")}</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => abrirForm(null)}>
                <Icon name="plus" /> {t("Nuevo banner")}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

export function BannersPage() {
  const t = useT();
  const [vista, setVista] = useState<"banners" | "biblioteca">("banners");
  const { data } = useAdminApi<Banner[]>("/admin/banners");
  const lleno = (data?.length ?? 0) >= BANNERS_MAX;
  return (
    <>
      <MainHead
        title="Banners"
        sub="Imágenes a todo lo ancho al inicio de la página principal"
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => abrirForm(null)} disabled={lleno} title={lleno ? t(`Máximo ${BANNERS_MAX} banners`) : undefined}>
            <Icon name="plus" /> {t("Nuevo banner")}
          </button>
        }
      />
      <div className="atabs" role="tablist" aria-label={t("Banners")}>
        {(
          [
            ["banners", "layers", "Banners"],
            ["biblioteca", "file-check", "Biblioteca"],
          ] as const
        ).map(([k, ic, label]) => (
          <button key={k} type="button" role="tab" aria-selected={vista === k} className={vista === k ? "on" : ""} onClick={() => setVista(k)}>
            <Icon name={ic} />
            <span>{t(label)}</span>
          </button>
        ))}
      </div>
      {vista === "banners" ? (
        <ListaBanners />
      ) : (
        <>
          <p className="bn-intro">
            <Icon name="info" /> {t("Flyers de webinars, portadas de cursos e imágenes subidas para banners. Recomendado: 1920 × 800 px (12:5), WebP de hasta 1.5 MB; las de otra medida se acomodan con el encuadre.")}
          </p>
          <Biblioteca />
        </>
      )}
    </>
  );
}

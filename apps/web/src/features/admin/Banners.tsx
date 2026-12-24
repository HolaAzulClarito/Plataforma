/* Banners del inicio (decisión del 15/12/2026).
   - Pestaña Banners: los que abren la página de inicio, con orden, publicación, edición y borrado.
   - Pestaña Biblioteca: imágenes que se pueden reutilizar (flyers de webinars, portadas de cursos y las subidas para
     banners). Se suben imágenes nuevas y se borran las subidas que ningún banner usa.
   - Cada banner tiene dos versiones: web (12:5) y móvil (4:5, opcional; sin ella el celular muestra la web). Se arman y
     editan en el editor a pantalla completa (BannerEditor.tsx, /admin/banners/nuevo y /admin/banners/editar/:id). */
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  BANNER_MAX_BYTES,
  BANNER_MEDIDA,
  BANNER_MEDIDA_MOVIL,
  BANNERS_MAX,
  estiloEncuadre,
  isoToMx,
  normalize,
  type Banner,
  type BannerEncuadre,
  type BannerImagen,
  type BannerImagenAlta,
  type BannerOrigen,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPatch, apiPost, apiPut } from "../../lib/api";
import { cx } from "../../lib/cx";
import { toast } from "../../state/toasts";
import { confirmAction, readImage, StateTag, Switch, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

const TIPOS = /^image\/(webp|jpeg|png)$/;
const MENSAJES = { type: "La imagen debe ser WebP, JPG o PNG", size: "La imagen pesa más de 1.5 MB" };
const ORIGENES: Record<BannerOrigen, string> = { subida: "Subida", webinar: "Webinar", curso: "Curso" };
export const RATIO_WEB = `${BANNER_MEDIDA.ancho} / ${BANNER_MEDIDA.alto}`;
export const RATIO_MOVIL = `${BANNER_MEDIDA_MOVIL.ancho} / ${BANNER_MEDIDA_MOVIL.alto}`;
export const esVertical = (i: BannerImagen) => !!i.ancho && !!i.alto && i.alto > i.ancho;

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
export function Vista({ url, encuadre, className, movil }: { url: string | null; encuadre: BannerEncuadre; className?: string; movil?: boolean }) {
  return (
    <div className={cx("bn-vista", movil && "movil", className)} style={{ aspectRatio: movil ? RATIO_MOVIL : RATIO_WEB, background: encuadre.fondo }}>
      {url ? <img src={url} alt="" style={estiloEncuadre(encuadre)} draggable={false} /> : <Icon name="layers" />}
    </div>
  );
}

/* ---------- Biblioteca ---------- */

/* movil: al elegir la versión móvil, las imágenes verticales van primero. */
export function Biblioteca({ onElegir, elegida, movil }: { onElegir?: (img: BannerImagen) => void; elegida?: string | null; movil?: boolean }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<BannerImagen[]>("/admin/banners/biblioteca");
  const { busy, run } = useAction();
  const [filtro, setFiltro] = useState<BannerOrigen | "">("");
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const ref = useRef<HTMLInputElement>(null);
  const lista = useMemo(() => {
    const nq = normalize(deferredQ.trim());
    const filtradas = (data ?? []).filter((i) => (!filtro || i.origen === filtro) && (!nq || normalize(i.nombre).includes(nq)));
    return movil ? [...filtradas.filter(esVertical), ...filtradas.filter((i) => !esVertical(i))] : filtradas;
  }, [data, filtro, deferredQ, movil]);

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
      tone: "danger",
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

export interface Elegida {
  ref: string;
  url: string | null;
}

export const rutaEditorBanner = (id: string | null) => (id ? `/admin/banners/editar/${id}` : "/admin/banners/nuevo");

/* ---------- Página ---------- */

function ListaBanners() {
  const t = useT();
  const navigate = useNavigate();
  const abrirForm = (b: Banner | null) => navigate(rutaEditorBanner(b?.id ?? null));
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
      tone: "danger",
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
                    {/* Caducidad (K-25) */}
                    {b.vencido ? (
                      <StateTag cls="st-rev">{t("Vencido")}</StateTag>
                    ) : (
                      <small>{b.vence ? `${t("Se quita el")} ${isoToMx(b.vence)}` : t("Sin caducidad")}</small>
                    )}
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
  const navigate = useNavigate();
  const [vista, setVista] = useState<"banners" | "biblioteca">("banners");
  const { data } = useAdminApi<Banner[]>("/admin/banners");
  const lleno = (data?.length ?? 0) >= BANNERS_MAX;
  return (
    <>
      <MainHead
        title="Banners"
        sub="Imágenes a todo lo ancho al inicio de la página principal"
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(rutaEditorBanner(null))} disabled={lleno} title={lleno ? t(`Máximo ${BANNERS_MAX} banners`) : undefined}>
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

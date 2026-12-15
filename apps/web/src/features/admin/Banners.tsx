/* Banners del inicio (decisión del 15/12/2026): el equipo sube las imágenes (WebP, JPG o PNG de hasta 1.5 MB) que abren
   la página de inicio a todo lo ancho. Versión de escritorio obligatoria y de celular opcional, texto alternativo,
   enlace, publicación y orden. Sin banners publicados, el inicio muestra el carrusel de destacados. */
import { useRef, useState } from "react";
import {
  BANNER_MAX_BYTES,
  BANNER_MEDIDA,
  BANNER_MEDIDA_MOVIL,
  BANNERS_MAX,
  esEnlaceBanner,
  proporcionDistinta,
  type Banner,
  type BannerAlta,
  type BannerEdicion,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPatch, apiPost, apiPut } from "../../lib/api";
import { closeModal, openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { confirmAction, readImage, StateTag, Switch, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

/* ancho y alto en 0: medida desconocida (versión para celular ya guardada). */
interface Imagen {
  url: string;
  ancho: number;
  alto: number;
}

const TIPOS = /^image\/(webp|jpeg|png)$/;
const MENSAJES = { type: "El banner debe ser una imagen WebP, JPG o PNG", size: "La imagen del banner pesa más de 1.5 MB" };

/* Lee el archivo (sin convertirlo: se sube tal cual llega de diseño) y su medida real. */
async function leerBanner(file: File | undefined): Promise<Imagen | null> {
  const url = await readImage(file, TIPOS, BANNER_MAX_BYTES, MENSAJES);
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ url, ancho: img.naturalWidth, alto: img.naturalHeight });
    img.onerror = () => {
      toast(MENSAJES.type);
      resolve(null);
    };
    img.src = url;
  });
}

const medida = (m: { ancho: number; alto: number }) => `${m.ancho} × ${m.alto} px`;

function CampoImagen({
  id,
  etiqueta,
  nota,
  valor,
  referencia,
  movil,
  onCambiar,
  onQuitar,
}: {
  id: string;
  etiqueta: string;
  nota: string;
  valor: Imagen | null;
  referencia: { ancho: number; alto: number };
  movil?: boolean;
  onCambiar: (img: Imagen) => void;
  onQuitar?: () => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const distinta = valor && valor.ancho > 0 ? proporcionDistinta(valor.ancho, valor.alto, referencia) : false;
  return (
    <div className="form-row">
      <span className="l">{t(etiqueta)}</span>
      <div className={movil ? "bn-drop movil" : "bn-drop"} style={{ aspectRatio: `${referencia.ancho} / ${referencia.alto}` }}>
        {valor ? <img src={valor.url} alt="" /> : <Icon name="upload" />}
      </div>
      <div className="bn-acts">
        <label className="sr" htmlFor={id}>
          {t(etiqueta)}
        </label>
        <input
          ref={ref}
          className="sr"
          type="file"
          id={id}
          accept="image/webp,image/jpeg,image/png"
          onChange={async (e) => {
            const img = await leerBanner(e.currentTarget.files?.[0]);
            e.target.value = "";
            if (img) onCambiar(img);
          }}
        />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => ref.current?.click()}>
          <Icon name="upload" /> {t(valor ? "Cambiar imagen" : "Cargar imagen")}
        </button>
        {valor && onQuitar ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onQuitar}>
            <Icon name="x" /> {t("Quitar")}
          </button>
        ) : null}
        {valor && valor.ancho > 0 ? <small className="bn-medida">{medida(valor)}</small> : null}
      </div>
      <p className="bn-nota">{t(nota)}</p>
      {distinta ? (
        <p className="bn-aviso" role="status">
          <Icon name="triangle-alert" /> {t("La proporción es distinta a la recomendada: se mostrará completa, pero cambiará la altura del banner.")}
        </p>
      ) : null}
    </div>
  );
}

function BannerForm({ banner }: { banner: Banner | null }) {
  const t = useT();
  const { busy, run } = useAction();
  const [titulo, setTitulo] = useState(banner?.titulo ?? "");
  const [enlace, setEnlace] = useState(banner?.enlace ?? "");
  const [publicado, setPublicado] = useState(banner?.publicado ?? true);
  const [imagen, setImagen] = useState<Imagen | null>(banner ? { url: banner.imagen, ancho: banner.ancho, alto: banner.alto } : null);
  const [imagenNueva, setImagenNueva] = useState(false);
  /* undefined = sin cambios; null = sin versión para celular; Imagen = nueva. */
  const [movil, setMovil] = useState<Imagen | null | undefined>(undefined);
  const movilVista = movil === undefined ? (banner?.imagenMovil ? { url: banner.imagenMovil, ancho: 0, alto: 0 } : null) : movil;
  const enlaceOk = enlace.trim() === "" || esEnlaceBanner(enlace.trim());

  const guardar = async () => {
    if (!imagen) return toast("Carga la imagen de escritorio");
    if (!titulo.trim()) return toast("Escribe el texto alternativo del banner");
    if (!enlaceOk) return toast("El enlace debe ser una ruta del sitio (/academia) o una dirección https://");
    const comun = { titulo: titulo.trim(), enlace: enlace.trim() || null, publicado };
    const ok = await run(
      () => {
        if (!banner) {
          const body: BannerAlta = { ...comun, imagen: imagen.url, ancho: imagen.ancho, alto: imagen.alto, imagenMovil: movil?.url ?? null };
          return apiPost<Banner>("/admin/banners", body);
        }
        const body: BannerEdicion = {
          ...comun,
          ...(imagenNueva ? { imagen: imagen.url, ancho: imagen.ancho, alto: imagen.alto } : {}),
          ...(movil === undefined ? {} : { imagenMovil: movil?.url ?? null }),
        };
        return apiPatch<Banner>(`/admin/banners/${banner.id}`, body);
      },
      banner ? "Banner actualizado" : "Banner agregado",
    );
    if (ok) closeModal();
  };

  return (
    <div className="modal-b bn-form">
      <CampoImagen
        id="bnImg"
        etiqueta="Imagen de escritorio"
        nota={`Recomendado: ${medida(BANNER_MEDIDA)} (3:1), WebP de hasta 1.5 MB.`}
        valor={imagen}
        referencia={BANNER_MEDIDA}
        onCambiar={(img) => {
          setImagen(img);
          setImagenNueva(true);
        }}
      />
      <CampoImagen
        id="bnMovil"
        etiqueta="Imagen para celular (opcional)"
        nota={`Recomendado: ${medida(BANNER_MEDIDA_MOVIL)} (4:5). Sin ella, en celular se muestra la de escritorio.`}
        valor={movilVista}
        referencia={BANNER_MEDIDA_MOVIL}
        movil
        onCambiar={setMovil}
        onQuitar={() => setMovil(null)}
      />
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

const abrirForm = (b: Banner | null) => openModal({ title: b ? "Editar banner" : "Nuevo banner", size: "md", content: <BannerForm banner={b} /> });

export function BannersPage() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<Banner[]>("/admin/banners");
  const { busy, run } = useAction();
  const lista = data ?? [];
  const lleno = lista.length >= BANNERS_MAX;
  const publicados = lista.filter((b) => b.publicado).length;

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
      message: t("Se borra el banner y sus imágenes. Esta acción no se puede deshacer."),
      confirm: "Borrar",
      onConfirm: () => run(() => apiDelete(`/admin/banners/${b.id}`), "Banner borrado"),
    });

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
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <>
          <p className="bn-intro">
            <Icon name="info" />{" "}
            {publicados
              ? t("El inicio muestra los banners publicados en este orden. Con más de uno, cambian solos cada 7 segundos.")
              : t("No hay banners publicados: el inicio muestra el carrusel de destacados.")}
          </p>
          <ol className="bn-list">
            {lista.map((b, i) => (
              <li key={b.id} className={b.publicado ? "bn-item" : "bn-item off"}>
                <div className="bn-thumb">
                  <img src={b.imagen} alt="" loading="lazy" />
                </div>
                <div className="bn-info">
                  <b>{b.titulo}</b>
                  <span>
                    <StateTag cls={b.publicado ? "st-ok" : "st-draft"}>{t(b.publicado ? "Publicado" : "Oculto")}</StateTag>
                    <small>{medida(b)}</small>
                    {b.imagenMovil ? <small>{t("Con versión para celular")}</small> : null}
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
              <p>{t("Todavía no hay banners. Sube el primero para que abra la página de inicio.")}</p>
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

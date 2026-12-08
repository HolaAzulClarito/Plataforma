/* Galería del producto: la primera foto es la principal (`img`), el resto la galería (`images`).
   Permite cargar desde archivo (subiendo a Supabase Storage si está configurado), elegir desde la
   Biblioteca de Supabase (Kirón / Pet's Pharma) o agregar por URL https. */
import { useMemo, useRef, useState } from "react";
import { PRODUCT_IMAGE_MAX, PRODUCT_IMAGE_MAX_BYTES } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPost } from "../../../lib/api";
import { closeModal, openModal } from "../../../state/modal";
import { toast } from "../../../state/toasts";
import { readImage, useAdminApi } from "../common";

const TYPES = /^image\/(jpeg|png|webp)$/;
const MSGS = { type: "La foto debe ser JPG, PNG o WebP", size: "La foto pesa más de 1 MB" };

export const readProductImage = (file: File | undefined) => readImage(file, TYPES, PRODUCT_IMAGE_MAX_BYTES, MSGS);

interface MediaItem {
  name: string;
  folder: "kiron" | "petspharma";
  path: string;
  url: string;
}

interface MediaResponse {
  configured: boolean;
  items: MediaItem[];
}

function Preview({ src, name }: { src: string; name: string }) {
  return (
    <div className="modal-b" style={{ textAlign: "center" }}>
      <img src={src} alt={name} style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }} />
    </div>
  );
}

/* Modal selector visual de las imágenes subidas en Supabase Storage (Kirón y Pet's Pharma). */
function MediaLibraryModal({ selected, onPick }: { selected: string[]; onPick: (url: string) => void }) {
  const t = useT();
  const [folder, setFolder] = useState<"all" | "kiron" | "petspharma">("all");
  const [q, setQ] = useState("");
  const { data, loading, error, refetch } = useAdminApi<MediaResponse>("/admin/medios");

  const counts = useMemo(() => {
    const items = data?.items ?? [];
    return {
      all: items.length,
      kiron: items.filter((i) => i.folder === "kiron").length,
      petspharma: items.filter((i) => i.folder === "petspharma").length,
    };
  }, [data]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.items ?? []).filter((item) => {
      if (folder !== "all" && item.folder !== folder) return false;
      if (term && !item.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [data, folder, q]);

  return (
    <div className="modal-b media-lib">
      <div className="media-lib-bar">
        <div className="pills" role="group" aria-label={t("Carpeta")}>
          {(
            [
              ["all", "Todas", counts.all],
              ["kiron", "Kirón", counts.kiron],
              ["petspharma", "Pet's Pharma", counts.petspharma],
            ] as const
          ).map(([k, label, n]) => (
            <button key={k} type="button" className={folder === k ? "on" : ""} aria-pressed={folder === k} onClick={() => setFolder(k)}>
              {t(label)} <em>{n}</em>
            </button>
          ))}
        </div>
        <input
          className="input media-lib-search"
          type="search"
          placeholder={t("Buscar imagen por nombre...")}
          aria-label={t("Buscar imagen por nombre")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />

      {data && !data.configured ? (
        <p className="ce-hint">{t("Supabase Storage no está configurado en el servidor (faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY).")}</p>
      ) : null}

      {data && data.configured ? (
        filtered.length ? (
          <div className="media-lib-grid">
            {filtered.map((item) => {
              const added = selected.includes(item.url);
              return (
                <button
                  key={item.path}
                  type="button"
                  className={added ? "media-lib-card added" : "media-lib-card"}
                  onClick={() => {
                    onPick(item.url);
                    closeModal();
                  }}
                >
                  <div className="media-lib-thumb">
                    <img src={item.url} alt={item.name} loading="lazy" />
                    {added ? <span className="badge badge-new">{t("En galería")}</span> : null}
                  </div>
                  <span className="media-lib-name" title={item.name}>
                    {item.name.replace(/\.webp$/i, "")}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="ce-hint" style={{ padding: "24px 0", textAlign: "center" }}>
            {t("No se encontraron imágenes con ese filtro.")}
          </p>
        )
      ) : null}
    </div>
  );
}

export function Galeria({ name, images, onChange }: { name: string; images: string[]; onChange: (images: string[]) => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  /* Índice a reemplazar con el próximo archivo; null = agregar. */
  const [target, setTarget] = useState<number | null>(null);
  const [url, setUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const full = images.length >= PRODUCT_IMAGE_MAX;

  const pick = (i: number | null) => {
    setTarget(i);
    fileRef.current?.click();
  };
  const put = (src: string, i: number | null) => {
    if (i === null) onChange([...images, src]);
    else onChange(images.map((x, k) => (k === i ? src : x)));
  };
  const addUrl = () => {
    const u = url.trim();
    if (!/^https:\/\/[^\s"'<>]+$/.test(u)) {
      toast("La dirección de la foto debe empezar con https://");
      return;
    }
    if (images.includes(u)) {
      toast("Esa foto ya está en la galería");
      return;
    }
    put(u, null);
    setUrl("");
  };

  const openLibrary = () =>
    openModal({
      title: "Biblioteca de imágenes (Supabase Storage)",
      size: "md",
      content: (
        <MediaLibraryModal
          selected={images}
          onPick={(pickedUrl) => {
            if (images.includes(pickedUrl)) {
              toast("Esa foto ya está en la galería");
              return;
            }
            put(pickedUrl, null);
            toast("Imagen agregada desde Supabase Storage");
          }}
        />
      ),
    });

  return (
    <div className="prod-gal">
      <input
        ref={fileRef}
        className="sr"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={t("Cargar foto")}
        data-testid="prod-file"
        onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          const dataUrl = await readProductImage(file);
          input.value = "";
          if (!dataUrl || !file) return;
          setUploading(true);
          try {
            const uploaded = await apiPost<{ url: string }>("/admin/medios", {
              filename: file.name,
              dataUrl,
              folder: "kiron",
            });
            put(uploaded.url, target);
            toast("Foto subida a Supabase Storage");
          } catch {
            /* Si Storage no está disponible en local/tests, conserva la imagen local. */
            put(dataUrl, target);
          } finally {
            setUploading(false);
          }
        }}
      />
      {images.length ? (
        <ul className="prod-gal-grid">
          {images.map((src, i) => (
            <li key={`${i}-${src.slice(0, 40)}`} className={i === 0 ? "main" : undefined}>
              <button
                type="button"
                className="prod-gal-img"
                onClick={() => openModal({ title: name || "Foto del producto", content: <Preview src={src} name={name} /> })}
                aria-label={`${t("Ver en grande")} · ${t("foto")} ${i + 1}`}
              >
                <img src={src} alt="" />
              </button>
              {i === 0 ? <span className="badge badge-new">{t("Principal")}</span> : null}
              <div className="prod-gal-acts">
                {i !== 0 ? (
                  <button
                    type="button"
                    className="mini"
                    onClick={() => onChange([src, ...images.filter((_, k) => k !== i)])}
                    aria-label={`${t("Marcar como principal")} · ${t("foto")} ${i + 1}`}
                  >
                    <Icon name="star" />
                  </button>
                ) : null}
                <button type="button" className="mini" onClick={() => pick(i)} aria-label={`${t("Reemplazar")} · ${t("foto")} ${i + 1}`}>
                  <Icon name="upload" />
                </button>
                <button
                  type="button"
                  className="mini danger"
                  onClick={() => onChange(images.filter((_, k) => k !== i))}
                  aria-label={`${t("Borrar")} · ${t("foto")} ${i + 1}`}
                >
                  <Icon name="x" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ce-hint">{t("Sin fotos. La primera que cargues será la imagen principal.")}</p>
      )}
      <div className="prod-gal-add">
        <button type="button" className="btn btn-ghost btn-sm" disabled={full || uploading} onClick={() => pick(null)}>
          <Icon name="upload" /> {t(uploading ? "Subiendo..." : "Cargar foto")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={full} onClick={openLibrary}>
          <Icon name="layers" /> {t("Biblioteca de Supabase")}
        </button>
        <label className="sr" htmlFor="pgUrl">
          {t("Dirección de la foto")}
        </label>
        <input className="input" id="pgUrl" type="url" placeholder="https://" value={url} disabled={full} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="btn btn-ghost btn-sm" disabled={full || !url.trim()} onClick={addUrl}>
          {t("Agregar por URL")}
        </button>
      </div>
      <p className="ce-hint">{t("JPG, PNG o WebP de hasta 1 MB · máximo 8 fotos.")}</p>
    </div>
  );
}

/* Galería del producto: la primera foto es la principal (`img`), el resto la galería (`images`).
   Cargar desde archivo (JPG, PNG o WebP de hasta 1 MB, validado con readImage) o por URL https; ver en grande,
   reemplazar, marcar como principal y borrar. */
import { useRef, useState } from "react";
import { PRODUCT_IMAGE_MAX, PRODUCT_IMAGE_MAX_BYTES } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { useT } from "../../../i18n";
import { openModal } from "../../../state/modal";
import { toast } from "../../../state/toasts";
import { readImage } from "../common";

const TYPES = /^image\/(jpeg|png|webp)$/;
const MSGS = { type: "La foto debe ser JPG, PNG o WebP", size: "La foto pesa más de 1 MB" };

export const readProductImage = (file: File | undefined) => readImage(file, TYPES, PRODUCT_IMAGE_MAX_BYTES, MSGS);

function Preview({ src, name }: { src: string; name: string }) {
  return (
    <div className="modal-b" style={{ textAlign: "center" }}>
      <img src={src} alt={name} style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }} />
    </div>
  );
}

export function Galeria({ name, images, onChange }: { name: string; images: string[]; onChange: (images: string[]) => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  /* Índice a reemplazar con el próximo archivo; null = agregar. */
  const [target, setTarget] = useState<number | null>(null);
  const [url, setUrl] = useState("");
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
          const src = await readProductImage(input.files?.[0]);
          input.value = "";
          if (src) put(src, target);
        }}
      />
      {images.length ? (
        <ul className="prod-gal-grid">
          {images.map((src, i) => (
            <li key={`${i}-${src.slice(0, 40)}`} className={i === 0 ? "main" : undefined}>
              <button type="button" className="prod-gal-img" onClick={() => openModal({ title: name || "Foto del producto", content: <Preview src={src} name={name} /> })} aria-label={`${t("Ver en grande")} · ${t("foto")} ${i + 1}`}>
                <img src={src} alt="" />
              </button>
              {i === 0 ? <span className="badge badge-new">{t("Principal")}</span> : null}
              <div className="prod-gal-acts">
                {i !== 0 ? (
                  <button type="button" className="mini" onClick={() => onChange([src, ...images.filter((_, k) => k !== i)])} aria-label={`${t("Marcar como principal")} · ${t("foto")} ${i + 1}`}>
                    <Icon name="star" />
                  </button>
                ) : null}
                <button type="button" className="mini" onClick={() => pick(i)} aria-label={`${t("Reemplazar")} · ${t("foto")} ${i + 1}`}>
                  <Icon name="upload" />
                </button>
                <button type="button" className="mini danger" onClick={() => onChange(images.filter((_, k) => k !== i))} aria-label={`${t("Borrar")} · ${t("foto")} ${i + 1}`}>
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
        <button type="button" className="btn btn-ghost btn-sm" disabled={full} onClick={() => pick(null)}>
          <Icon name="upload" /> {t("Cargar foto")}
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

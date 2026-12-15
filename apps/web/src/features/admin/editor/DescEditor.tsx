/* Gestor visual del contenido descriptivo del curso (imágenes en Supabase Storage y bloques de texto).
   Reemplaza la edición manual de HTML: convierte el HTML existente en tarjetas visuales para subir,
   reordenar o eliminar contenido sin escribir código. */
import { useRef, useState, type DragEvent } from "react";
import { Icon } from "../../../components/Icon";
import { useT } from "../../../i18n";
import { apiPost } from "../../../lib/api";
import { cx } from "../../../lib/cx";
import { toast } from "../../../state/toasts";
import { failToast, readImage } from "../common";

export type DescBlock =
  | { id: string; type: "image"; src: string; alt: string }
  | { id: string; type: "text"; text: string };

const IMG_RX = /^image\/(jpeg|png|webp)$/;
const IMG_MAX_BYTES = 5 * 1024 * 1024;
const IMG_MSGS = { type: "La imagen debe ser JPG, PNG o WebP", size: "La imagen pesa más de 5 MB" };

let uid = 0;
const nextId = () => `b-${++uid}`;

const decodeEntities = (s: string) =>
  s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, "&quot;");

const readAttr = (attrs: string, name: string): string => {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attrs);
  return decodeEntities((m?.[2] ?? m?.[3] ?? m?.[4] ?? "").trim());
};

const htmlFragmentToText = (frag: string): string => {
  const plain = frag
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote|figure)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(plain)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

/* Convierte el HTML almacenado en bloques ordenados (imágenes y texto) preservando el contenido existente. */
export function parseDescBlocks(html: string): DescBlock[] {
  if (!html.trim()) return [];
  const blocks: DescBlock[] = [];
  const imgRe = /<img\b([^>]*?)\/?>/gi;
  let last = 0;
  for (const m of html.matchAll(imgRe)) {
    const before = htmlFragmentToText(html.slice(last, m.index));
    if (before) blocks.push({ id: nextId(), type: "text", text: before });
    const src = readAttr(m[1] ?? "", "src");
    if (src) blocks.push({ id: nextId(), type: "image", src, alt: readAttr(m[1] ?? "", "alt") });
    last = m.index + m[0].length;
  }
  const tail = htmlFragmentToText(html.slice(last));
  if (tail) blocks.push({ id: nextId(), type: "text", text: tail });
  return blocks;
}

/* Serializa los bloques visuales de vuelta a HTML limpio compatible con la ficha pública y el sanitizador. */
export function serializeDescBlocks(blocks: readonly DescBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "image") {
      if (!b.src.trim()) continue;
      parts.push(`<img src="${escapeAttr(b.src.trim())}" alt="${escapeAttr(b.alt.trim())}" />`);
    } else {
      const paragraphs = b.text
        .trim()
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const p of paragraphs) {
        parts.push(`<p>${escapeText(p).replace(/\n/g, "<br>")}</p>`);
      }
    }
  }
  return parts.join("\n");
}

export function DescEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const t = useT();
  const [blocks, setBlocks] = useState<DescBlock[]>(() => parseDescBlocks(value));
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const commit = (next: DescBlock[]) => {
    setBlocks(next);
    onChange(serializeDescBlocks(next));
  };

  const uploadFiles = async (files: FileList | File[]) => {
    const list = [...files];
    if (!list.length) return;
    setUploading(true);
    const added: DescBlock[] = [];
    try {
      for (const file of list) {
        const dataUrl = await readImage(file, IMG_RX, IMG_MAX_BYTES, IMG_MSGS);
        if (!dataUrl) continue;
        const res = await apiPost<{ url: string; path: string }>("/admin/editor/imagenes", {
          filename: file.name,
          dataUrl,
        });
        added.push({ id: nextId(), type: "image", src: res.url, alt: "" });
      }
      if (added.length) {
        commit([...blocks, ...added]);
        toast(added.length === 1 ? "Imagen agregada al contenido" : `${added.length} imágenes agregadas al contenido`);
      }
    } catch (e) {
      failToast(e, "No se pudo subir la imagen. Intenta de nuevo.");
    } finally {
      setUploading(false);
    }
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[idx], next[target]] = [next[target]!, next[idx]!];
    commit(next);
  };

  const remove = (id: string) => commit(blocks.filter((b) => b.id !== id));

  const update = (id: string, patch: Partial<DescBlock>) =>
    commit(blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as DescBlock) : b)));

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files);
  };

  return (
    <div
      className={cx("ce-desc-ed", dragging && "is-drag")}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="ce-desc-bar">
        <span className="l" style={{ margin: 0 }}>
          {t("Contenido visual del curso (temario, ponentes e información)")}
        </span>
        <span className="grow" />
        <input
          ref={fileRef}
          className="sr"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          aria-label={t("Subir imágenes")}
          onChange={(e) => {
            const files = e.currentTarget.files;
            if (files?.length) void uploadFiles(files);
            e.currentTarget.value = "";
          }}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
          <Icon name="upload" /> {uploading ? t("Subiendo...") : t("Subir imágenes")}
        </button>
      </div>

      {blocks.length ? (
        <div className="ce-blocks">
          {blocks.map((b, i) => (
            <div className={cx("ce-block", b.type === "text" && "ce-block-full")} key={b.id}>
              <div className="ce-block-head">
                <span className="ce-block-tag">
                  <Icon name={b.type === "image" ? "layers" : "file-text"} />
                  {b.type === "image" ? `${t("Imagen")} ${i + 1}` : `${t("Texto")} ${i + 1}`}
                </span>
                <div className="ce-block-acts">
                  <button
                    type="button"
                    className="mini"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label={`${t("Subir bloque")} ${i + 1}`}
                    title={t("Subir")}
                  >
                    <Icon name="chevron-down" className="ce-ico-up" />
                  </button>
                  <button
                    type="button"
                    className="mini"
                    disabled={i === blocks.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label={`${t("Bajar bloque")} ${i + 1}`}
                    title={t("Bajar")}
                  >
                    <Icon name="chevron-down" />
                  </button>
                  <button
                    type="button"
                    className="mini danger"
                    onClick={() => remove(b.id)}
                    aria-label={`${t("Eliminar bloque")} ${i + 1}`}
                  >
                    <Icon name="trash-2" /> {t("Eliminar")}
                  </button>
                </div>
              </div>
              {b.type === "image" ? (
                <div className="ce-block-img">
                  <img src={b.src} alt={b.alt || t("Imagen del curso")} loading="lazy" />
                </div>
              ) : (
                <textarea
                  className="input"
                  rows={3}
                  maxLength={4000}
                  value={b.text}
                  placeholder={t("Escribe aquí información adicional del curso...")}
                  aria-label={`${t("Texto")} ${i + 1}`}
                  onChange={(e) => update(b.id, { text: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="ce-blocks-empty">
          <Icon name="layers" />
          <p>{t("Sube las imágenes del temario, ponentes o información visual del curso.")}</p>
          <small>{t("JPG, PNG o WebP hasta 5 MB. También puedes arrastrar imágenes aquí.")}</small>
        </div>
      )}
    </div>
  );
}

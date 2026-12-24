/* Diseños de constancia de un grupo (cursos y diplomados, o webinars): galería con el diseño real, alta de un diseño nuevo,
   editor del espacio del nombre (arrastrar, posición, ancho, tamaño, peso y color) con vista previa en vivo y asignación a
   cursos o webinars. Editar un diseño cambia cómo se ven todas sus constancias, también las ya emitidas: el diseño se
   dibuja al abrirlas (solo cambia la imagen y el lugar del nombre; folio, titular y fecha no cambian). */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CAJA_NOMBRE_INICIAL,
  DISENO_MAX_BYTES,
  normalize,
  type CajaNombre,
  type CertificateDocument,
  type DisenoConstancia,
  type DisenoUsosRespuesta,
  type GrupoConstancias,
  type OpcionConstancia,
} from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus } from "../../../components/ui";
import { useI18n, useT } from "../../../i18n";
import { apiDelete, apiPatch, apiPost, apiPut } from "../../../lib/api";
import { closeModal, openModal } from "../../../state/modal";
import { toast } from "../../../state/toasts";
import { previewCertificate } from "../../academia/print";
import { bumpAdmin, confirmAction, failToast, useAction, useAdminApi } from "../common";
import { Lienzo } from "./Lienzo";

/* Nombre de prueba: uno largo, para ver que cabe en el espacio. */
const MUESTRA = "María de la Luz Hernández Castañeda";
const PESOS: ReadonlyArray<readonly [number, string]> = [
  [400, "Normal"],
  [600, "Seminegrita"],
  [700, "Negrita"],
  [800, "Extra negrita"],
];
const num = (n: number) => n.toLocaleString("es-MX");
const igual = (a: CajaNombre, b: CajaNombre) => (Object.keys(a) as Array<keyof CajaNombre>).every((k) => a[k] === b[k]);

/* ---------- Imagen nueva: se lee en el navegador y, si pesa más de 1 MB, se reduce a JPG. ---------- */
const leerArchivo = (f: File) =>
  new Promise<string | null>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === "string" ? r.result : null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(f);
  });
const cargarImagen = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
const pesoDataUrl = (u: string) => Math.floor(((u.length - u.indexOf(",") - 1) * 3) / 4);

export async function prepararImagen(f: File): Promise<{ imagen: string; ancho: number; alto: number } | null> {
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
    toast("El diseño debe ser JPG, PNG o WebP");
    return null;
  }
  const url = await leerArchivo(f);
  const img = url ? await cargarImagen(url) : null;
  if (!url || !img || !img.naturalWidth) {
    toast("No pudimos leer la imagen");
    return null;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (Math.min(w, h) < 300) {
    toast("La imagen es muy pequeña: usa la del equipo de diseño, de al menos 1000 px de ancho");
    return null;
  }
  if (f.size <= DISENO_MAX_BYTES && Math.max(w, h) <= 5000) return { imagen: url, ancho: w, alto: h };
  /* Se reduce: lado mayor de hasta 2400 px, fondo blanco (un PNG transparente no queda negro) y JPG. */
  const escala = Math.min(1, 2400 / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * escala);
  canvas.height = Math.round(h * escala);
  const ctx = canvas.getContext?.("2d");
  if (!ctx) {
    toast("La imagen pesa más de 1 MB");
    return null;
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const q of [0.9, 0.82, 0.72]) {
    const r = canvas.toDataURL("image/jpeg", q);
    if (pesoDataUrl(r) <= DISENO_MAX_BYTES) return { imagen: r, ancho: canvas.width, alto: canvas.height };
  }
  toast("La imagen pesa más de 1 MB aun reducida. Pide al equipo de diseño una versión más ligera.");
  return null;
}

function SubirDiseno({ grupo, onListo }: { grupo: GrupoConstancias; onListo: (d: DisenoConstancia) => void }) {
  const t = useT();
  const [nombre, setNombre] = useState("");
  const [img, setImg] = useState<{ imagen: string; ancho: number; alto: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const subir = async () => {
    if (!img || !nombre.trim()) return;
    setBusy(true);
    try {
      const d = await apiPost<DisenoConstancia>(`/admin/constancias/${grupo}/disenos`, { nombre: nombre.trim(), ...img });
      bumpAdmin();
      closeModal();
      toast("Diseño cargado. Acomoda el nombre y asígnalo.");
      onListo(d);
    } catch (e) {
      failToast(e, "No se pudo subir el diseño. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-b">
      <div className="form-row">
        <label className="l" htmlFor="dzN">
          {t("Nombre del diseño")}
        </label>
        <input
          className="input"
          id="dzN"
          maxLength={200}
          value={nombre}
          placeholder={t(grupo === "webinars" ? "Ej. Webinar de diciembre 2026" : "Ej. Diplomado de oftalmología")}
          onChange={(e) => setNombre(e.target.value)}
        />
      </div>
      {img ? (
        <div className="dz-subida">
          <Lienzo imagen={img.imagen} aspecto={img.ancho / img.alto} caja={CAJA_NOMBRE_INICIAL} nombre={MUESTRA} miniatura altoMax="300px" />
          <button type="button" className="mini" onClick={() => setImg(null)}>
            <Icon name="rotate-ccw" /> {t("Elegir otra imagen")}
          </button>
        </div>
      ) : (
        <label className="ce-drop">
          <Icon name="upload" />
          <b>{t("Elige la imagen del diseño")}</b>
          <small>{t("JPG, PNG o WebP sin el nombre del titular. Si pesa más de 1 MB, se reduce al subirla.")}</small>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setImg(await prepararImagen(f));
            }}
          />
        </label>
      )}
      <p className="ce-hint">
        <Icon name="info" /> {t("Después acomodas el espacio del nombre y eliges en qué cursos o webinars se usa.")}
      </p>
      <div className="dz-acciones">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => closeModal()}>
          {t("Cancelar")}
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!img || !nombre.trim() || busy} onClick={subir}>
          <Icon name="upload" /> {t("Subir diseño")}
        </button>
      </div>
    </div>
  );
}

/* ---------- Editor ---------- */
function Deslizador({ id, label, valor, min, max, paso = 0.5, sufijo, onChange }: { id: string; label: string; valor: number; min: number; max: number; paso?: number; sufijo: string; onChange: (n: number) => void }) {
  const t = useT();
  return (
    <div className="form-row dz-rango">
      <div className="l">
        <label htmlFor={id}>{t(label)}</label>
        <output htmlFor={id}>{`${num(valor)}${sufijo}`}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={paso} value={valor} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function Asignacion({ d, opciones }: { d: DisenoConstancia; opciones: OpcionConstancia[] }) {
  const t = useT();
  const inicial = useMemo(() => opciones.filter((x) => x.diseno === d.clave).map((x) => x.ref), [opciones, d.clave]);
  const [sel, setSel] = useState<string[]>(inicial);
  const [filtro, setFiltro] = useState("");
  const deferredFiltro = useDeferredValue(filtro);
  const { busy, run } = useAction();
  const webinars = d.tipo === "webinar";
  const cambio = sel.length !== inicial.length || sel.some((r) => !inicial.includes(r));
  const q = normalize(deferredFiltro.trim());
  /* Los que ya tienen otro diseño no se eligen aquí: van al final y desactivados (decisión del 11/12/2026). */
  const ocupado = (x: OpcionConstancia) => Boolean(x.diseno && x.diseno !== d.clave);
  /* Primero los asignados, luego los libres y al final los ocupados; cada grupo por título. */
  const lista = opciones
    .filter((x) => !q || normalize(x.titulo).includes(q))
    .sort(
      (a, b) =>
        Number(ocupado(a)) - Number(ocupado(b)) || Number(sel.includes(b.ref)) - Number(sel.includes(a.ref)) || a.titulo.localeCompare(b.titulo, "es"),
    );
  const guardar = () =>
    run(
      () => apiPut<DisenoUsosRespuesta>(`/admin/constancias/disenos/${d.clave}/usos`, { refs: sel }),
      (r) => (r.actualizadas ? t("Asignación guardada · {n} constancias emitidas sin diseño tomaron este").replace("{n}", num(r.actualizadas)) : "Asignación guardada"),
    );
  return (
    <fieldset className="ce-opts dz-asignar">
      <legend>{t(webinars ? "Webinars que usan este diseño" : "Cursos y diplomados que usan este diseño")}</legend>
      <input className="input" type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder={t("Buscar por título")} aria-label={t("Buscar por título")} />
      <div className="dz-lista">
        {lista.map((x) => {
          const otro = ocupado(x);
          return (
            <label className={otro ? "ce-chk dz-ocupado" : "ce-chk"} key={x.ref}>
              <input
                type="checkbox"
                checked={sel.includes(x.ref)}
                disabled={otro}
                onChange={(e) => setSel((s) => (e.target.checked ? [...s, x.ref] : s.filter((r) => r !== x.ref)))}
              />
              <span>
                {otro ? <s>{x.titulo}</s> : x.titulo}
                <small>
                  {t("{n} emitidas").replace("{n}", num(x.emitidas))}
                  {otro ? ` · ${t("tiene otro diseño")}` : ""}
                </small>
              </span>
            </label>
          );
        })}
        {!lista.length ? <p className="ce-hint">{t("Sin resultados.")}</p> : null}
      </div>
      <p className="ce-hint">
        <Icon name="info" />{" "}
        {t(
          webinars
            ? "Cada webinar usa un solo diseño: los que ya tienen otro aparecen al final y no se pueden elegir. Las constancias ya emitidas que usaban el diseño por defecto también toman este."
            : "Cada curso usa un solo diseño: los que ya tienen otro aparecen al final y no se pueden elegir. Las constancias ya emitidas que usaban el diseño por defecto también toman este.",
        )}
      </p>
      <button type="button" className="btn btn-primary btn-sm" disabled={!cambio || busy} onClick={guardar}>
        <Icon name="check" /> {t("Guardar asignación")}
      </button>
    </fieldset>
  );
}

/* Editor del espacio del nombre de un diseño: lienzo con arrastre, controles, vista previa y guardado. Lo usan la galería
   y la constancia de cada curso o webinar (ConstanciaRef.tsx). onSucio avisa si hay cambios sin guardar; extra va al
   final del panel lateral (p. ej. la asignación). */
export function EditorCaja({ d, conNombre = true, onSucio, extra }: { d: DisenoConstancia; conNombre?: boolean; onSucio?: (sucio: boolean) => void; extra?: ReactNode }) {
  const t = useT();
  const { lang } = useI18n();
  const [caja, setCaja] = useState<CajaNombre>(d.caja);
  const [nombre, setNombre] = useState(d.nombre);
  const [muestra, setMuestra] = useState<string>(MUESTRA);
  const { busy, run } = useAction();
  const sucio = !igual(caja, d.caja) || nombre.trim() !== d.nombre;
  useEffect(() => onSucio?.(sucio), [sucio, onSucio]);
  const poner = (p: Partial<CajaNombre>) => setCaja((c) => ({ ...c, ...p }));
  const guardar = () =>
    run(() => apiPatch<DisenoConstancia>(`/admin/constancias/disenos/${d.clave}`, { ...(nombre.trim() && nombre.trim() !== d.nombre ? { nombre: nombre.trim() } : {}), caja }), "Diseño guardado");
  const vistaPrevia = () => {
    const doc: CertificateDocument = {
      constancia: { folio: "KI-2026-000000", tipo: d.tipo === "webinar" ? "webinar" : "curso", ref: "", titulo: d.nombre, fecha: "", origen: d.tipo === "webinar" ? "webinar" : "academia" },
      plantilla: {
        id: d.clave,
        nombre: d.nombre,
        estado: "published",
        orientacion: d.aspecto >= 1 ? "horizontal" : "vertical",
        cursos: [],
        aspecto: d.aspecto,
        vars: {
          nombre: { x: caja.x, y: caja.y, size: caja.tam, on: true, w: caja.w, peso: caja.peso, color: caja.color },
          curso: { x: 50, y: 50, size: 12, on: false },
          fecha: { x: 50, y: 50, size: 12, on: false },
          folio: { x: 50, y: 50, size: 12, on: false },
          qr: { x: 50, y: 50, size: 12, on: false },
        },
      },
      imagen: d.imagen,
      datos: { nombre: muestra.trim() || MUESTRA, curso: d.nombre, fecha: "", folio: "KI-2026-000000" },
    };
    previewCertificate(doc, t, lang);
  };
  return (
    <div className="cert-ed">
      <div>
        <Lienzo imagen={d.imagen} aspecto={d.aspecto} caja={caja} nombre={muestra.trim() || MUESTRA} onMover={(x, y) => poner({ x, y })} altoMax="76vh" />
        <p className="ce-hint" id="dzAyuda" style={{ marginTop: 10 }}>
          <Icon name="info" />{" "}
          {t(
            "Arrastra el nombre a su lugar o muévelo con las flechas del teclado. El recuadro es el espacio del nombre: si un nombre no cabe, se achica solo, hasta la mitad de su tamaño.",
          )}
        </p>
        <div className="dz-muestra">
          <input className="input" value={muestra} maxLength={120} onChange={(e) => setMuestra(e.target.value)} aria-label={t("Nombre de prueba")} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={vistaPrevia}>
            <Icon name="eye" /> {t("Vista previa de impresión")}
          </button>
        </div>
      </div>
      <div className="panel cert-side">
        {conNombre ? (
          <div className="form-row">
            <label className="l" htmlFor="dzNom">
              {t("Nombre del diseño")}
            </label>
            <input className="input" id="dzNom" maxLength={200} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
        ) : null}
        <fieldset className="ce-opts">
          <legend>{t("Espacio del nombre")}</legend>
          <Deslizador id="dzX" label="Posición horizontal" valor={caja.x} min={0} max={100} sufijo=" %" onChange={(x) => poner({ x })} />
          <Deslizador id="dzY" label="Posición vertical" valor={caja.y} min={0} max={100} sufijo=" %" onChange={(y) => poner({ y })} />
          <Deslizador id="dzW" label="Ancho del espacio" valor={caja.w} min={10} max={100} sufijo=" %" onChange={(w) => poner({ w })} />
          <Deslizador id="dzT" label="Tamaño de letra" valor={caja.tam} min={8} max={90} paso={1} sufijo="" onChange={(tam) => poner({ tam })} />
          <div className="dz-fila">
            <div className="form-row">
              <label className="l" htmlFor="dzP">
                {t("Grosor")}
              </label>
              <select className="input" id="dzP" value={caja.peso} onChange={(e) => poner({ peso: Number(e.target.value) })}>
                {PESOS.map(([p, l]) => (
                  <option key={p} value={p}>
                    {t(l)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-row">
              <label className="l" htmlFor="dzC">
                {t("Color")}
              </label>
              <input className="input dz-color" id="dzC" type="color" value={caja.color} onChange={(e) => poner({ color: e.target.value.toLowerCase() })} />
            </div>
          </div>
        </fieldset>
        <div className="dz-acciones">
          <button type="button" className="btn btn-ghost btn-sm" disabled={!sucio || busy} onClick={() => (setCaja(d.caja), setNombre(d.nombre))}>
            {t("Descartar")}
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={!sucio || busy || !nombre.trim()} onClick={guardar}>
            <Icon name="check" /> {t("Guardar cambios")}
          </button>
        </div>
        {extra}
      </div>
    </div>
  );
}

/* Borrar un diseño que todavía no tiene constancias emitidas (10/12/2026). Se quita de los cursos o webinars que lo
   usaban; con emitidas, la API lo rechaza (su diseño se dibuja al abrirlas). */
function useBorrarDiseno() {
  const t = useT();
  const { busy, run } = useAction();
  const borrar = (d: DisenoConstancia, despues?: () => void) =>
    confirmAction({
      title: "Eliminar diseño",
      message: d.usos.length
        ? t("«{d}» se quita de {n} cursos o webinars, que vuelven al diseño por defecto. Esta acción no se puede deshacer.").replace("{d}", d.nombre).replace("{n}", num(d.usos.length))
        : t("Se elimina «{d}». Esta acción no se puede deshacer.").replace("{d}", d.nombre),
      confirm: "Eliminar",
      tone: "danger",
      onConfirm: async () => {
        const r = await run(() => apiDelete(`/admin/constancias/disenos/${d.clave}`).then(() => true), "Diseño eliminado");
        if (r) despues?.();
      },
    });
  return { busy, borrar };
}

function EditorDiseno({ d, opciones, onVolver }: { d: DisenoConstancia; opciones: OpcionConstancia[]; onVolver: () => void }) {
  const t = useT();
  const sucio = useRef(false);
  const marcar = useCallback((b: boolean) => {
    sucio.current = b;
  }, []);
  const volver = () =>
    sucio.current
      ? confirmAction({ title: "Cambios sin guardar", message: t("Los cambios a este diseño no se han guardado. ¿Salir sin guardarlos?"), confirm: "Salir sin guardar", tone: "danger", onConfirm: onVolver })
      : onVolver();
  const eliminar = useBorrarDiseno();
  return (
    <>
      <div className="main-head dz-ed-head">
        <div>
          <button type="button" className="mini" onClick={volver}>
            <Icon name="arrow-left" /> {t("Todos los diseños")}
          </button>
          <h2>{d.nombre}</h2>
          <p>
            {t("{n} constancias emitidas con este diseño").replace("{n}", num(d.emitidas))}
            {d.emitidas ? ` · ${t("los cambios también se ven en ellas al descargarlas")}` : ""}
          </p>
        </div>
        {d.emitidas === 0 ? (
          <div className="ce-actions">
            <button type="button" className="btn btn-ghost btn-sm dz-borrar-btn" disabled={eliminar.busy} onClick={() => eliminar.borrar(d, onVolver)}>
              <Icon name="trash-2" /> {t("Eliminar diseño")}
            </button>
          </div>
        ) : null}
      </div>
      <EditorCaja d={d} onSucio={marcar} extra={<Asignacion key={opciones.map((x) => `${x.ref}:${x.diseno ?? ""}`).join("|")} d={d} opciones={opciones} />} />
    </>
  );
}

/* ---------- Galería ---------- */
export function Disenos({ grupo }: { grupo: GrupoConstancias }) {
  const t = useT();
  const lista = useAdminApi<DisenoConstancia[]>(`/admin/constancias/${grupo}/disenos`);
  const opciones = useAdminApi<OpcionConstancia[]>(`/admin/constancias/${grupo}/opciones`);
  const [sel, setSel] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const deferredFiltro = useDeferredValue(filtro);
  const [soloEnUso, setSoloEnUso] = useState(false);
  const webinars = grupo === "webinars";
  const eliminar = useBorrarDiseno();
  const elegido = sel ? lista.data?.find((x) => x.clave === sel) : undefined;
  if (elegido && opciones.data) return <EditorDiseno key={elegido.clave} d={elegido} opciones={opciones.data} onVolver={() => setSel(null)} />;

  const q = normalize(deferredFiltro.trim());
  const visibles = (lista.data ?? []).filter((d) => (!q || normalize(d.nombre).includes(q) || d.usos.some((u) => normalize(u.titulo).includes(q))) && (!soloEnUso || d.usos.length > 0));
  const sinDiseno = (opciones.data ?? []).filter((x) => !x.diseno).length;
  const subir = () =>
    openModal({ title: webinars ? "Subir diseño de webinar" : "Subir diseño de curso", content: <SubirDiseno grupo={grupo} onListo={(d) => setSel(d.clave)} /> });
  return (
    <>
      <div className="tool-row">
        <input className="input dz-buscar" type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder={t("Buscar diseño, curso o webinar")} aria-label={t("Buscar diseño, curso o webinar")} />
        <label className="ce-chk">
          <input type="checkbox" checked={soloEnUso} onChange={(e) => setSoloEnUso(e.target.checked)} /> {t("Solo los que están en uso")}
        </label>
        <span className="grow" />
        <button type="button" className="btn btn-primary btn-sm" onClick={subir}>
          <Icon name="upload" /> {t("Subir diseño")}
        </button>
      </div>
      {opciones.data && sinDiseno ? (
        <p className="ce-hint" style={{ margin: "0 0 14px" }}>
          <Icon name="info" />{" "}
          {t(webinars ? "{n} webinars usan el diseño por defecto. Asígnales uno desde el diseño." : "{n} cursos usan el diseño por defecto. Asígnales uno desde el diseño.").replace("{n}", num(sinDiseno))}
        </p>
      ) : null}
      <ApiStatus loading={lista.loading && !lista.data} error={lista.error ?? opciones.error} onRetry={() => (lista.refetch(), opciones.refetch())} />
      {lista.data && !lista.data.length ? (
        <div className="dz-vacio">
          <Icon name="layers" />
          <b>{t(webinars ? "Todavía no hay diseños de webinars" : "Todavía no hay diseños de cursos")}</b>
          <p>{t("Sin diseño, las constancias usan el diseño por defecto de Kirón.")}</p>
        </div>
      ) : null}
      {lista.data?.length && !visibles.length ? <p className="ce-hint">{t("Ningún diseño coincide con la búsqueda.")}</p> : null}
      <ul className="dz-grid">
        {visibles.map((d) => (
          <li key={d.clave} className="dz-item">
            <button type="button" className="dz-card" onClick={() => setSel(d.clave)} aria-label={`${t("Editar")} · ${d.nombre}`}>
              <span className="dz-thumb">
                <Lienzo imagen={d.imagen} aspecto={d.aspecto} caja={d.caja} nombre={MUESTRA} miniatura altoMax="180px" />
              </span>
              <span className="dz-card-b">
                <b>{d.nombre}</b>
                <small>
                  {d.usos.length
                    ? `${t("{n} emitidas").replace("{n}", num(d.emitidas))} · ${d.usos.length === 1 ? d.usos[0]!.titulo : t("{n} en uso").replace("{n}", num(d.usos.length))}`
                    : t("Sin asignar")}
                </small>
              </span>
            </button>
            {/* Solo los que todavía no tienen constancias emitidas. */}
            {d.emitidas === 0 ? (
              <button type="button" className="dz-borrar" disabled={eliminar.busy} onClick={() => eliminar.borrar(d)} aria-label={`${t("Eliminar diseño")} · ${d.nombre}`} title={t("Eliminar diseño")}>
                <Icon name="trash-2" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}

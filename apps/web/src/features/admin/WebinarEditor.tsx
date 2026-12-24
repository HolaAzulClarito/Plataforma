/* Editor de webinar (crear y editar) con el mismo diseño del editor de productos: título y enlace permanente arriba,
   cajas en la columna principal y Publicar / Fecha y hora / Registro en la barra lateral (como The Events Calendar en
   WordPress, 09/12/2026). Rutas: /admin/webinars/nuevo y /admin/webinars/editar/:slug.
   Reglas que se conservan del formulario anterior: título y subtítulo en español e inglés; la fecha solo tiene que
   ser futura si cambió; la dirección queda fija si ya hay registrados; flyer sin cambios se conserva y "Quitar flyer"
   lo borra; la liga de Facebook es la página oficial de Kirón (la pone la API); la asistencia no se mide. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import {
  constanciaWebinarDesde,
  esGradoPonente,
  ESPECIE_ETIQUETA,
  ESPECIES_WEBINAR,
  GRADO_MAX,
  isoToMx,
  limpiarGrado,
  mxToIso,
  slugify,
  todayIso,
  youtubeId,
  type AdminWebinar,
  type AdminWebinarList,
  type EspecieWebinar,
  type TipoWebinar,
  type WebinarCreateRequest,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPost, apiPut } from "../../lib/api";
import { openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { bumpAdmin, confirmAction, failToast, readImage, useAction, useAdminApi } from "./common";
import { MetaBox } from "./productos/ProductoEditor";
import { MainHead } from "./Shell";
import { openRegistrados, openStream, webinarEditHref, webinarsHref } from "./Webinars";
import { Flyer } from "../webinars/Flyer";

const DURACIONES = ["60", "90", "120"];

interface Form {
  titulo: string;
  tituloEn: string;
  subtitulo: string;
  subtituloEn: string;
  descripcion: string;
  descripcionEn: string;
  grado: string;
  ponente: string;
  fecha: string;
  hora: string;
  duracion: string;
  umbral: string;
  grabacion: string;
  slug: string;
  publicado: boolean;
  tipo: TipoWebinar;
  categoria: string;
  /* "" = sin especificar. */
  especie: EspecieWebinar | "";
}

const toForm = (w: AdminWebinar | null): Form => ({
  titulo: w?.titulo ?? "",
  tituloEn: w?.tituloEn ?? "",
  subtitulo: w?.subtitulo ?? "",
  subtituloEn: w?.subtituloEn ?? "",
  descripcion: w?.descripcion ?? "",
  descripcionEn: w?.descripcionEn ?? "",
  grado: limpiarGrado(w?.grado ?? "MVZ"),
  ponente: w?.ponente ?? "",
  fecha: w ? mxToIso(w.fecha) : "",
  hora: w?.hora ?? "20:00",
  duracion: String(w?.duracion ?? 90),
  umbral: String(w?.umbral ?? 45),
  grabacion: w?.grabacion ?? "",
  slug: w?.slug ?? "",
  publicado: w?.publicado ?? true,
  /* Un webinar concluido se edita como grabación. */
  tipo: w?.estado === "concluido" ? "grabacion" : "evento",
  categoria: w?.categoria ?? "",
  especie: w?.especie ?? "",
});

export function WebinarEditorPage({ slug }: { slug: string | null }) {
  const t = useT();
  const list = useAdminApi<AdminWebinarList>("/admin/webinars");
  if (!list.data) return <ApiStatus loading={list.loading} error={list.error} onRetry={list.refetch} />;
  const inicial = slug ? (list.data.nuevos.find((w) => w.slug === slug) ?? null) : null;
  /* Recién creado: la lista se vuelve a pedir; mientras llega, se muestra la carga. */
  if (slug && !inicial && list.loading) return <ApiStatus loading error={null} onRetry={list.refetch} />;
  if (slug && !inicial)
    return (
      <>
        <MainHead title="Editar webinar" />
        <p className="sub">{t("No encontramos ese webinar. Puede que lo hayan borrado.")}</p>
        <Link className="btn btn-ghost btn-sm" to={webinarsHref}>
          <Icon name="arrow-left" /> {t("Todos los webinars")}
        </Link>
      </>
    );
  const taken = [...list.data.nuevos, ...list.data.historial].map((w) => w.slug);
  /* Sugerencias de categoría: las que ya se usan, para no escribir la misma de dos formas (K-20). */
  const categorias = [...new Set(list.data.nuevos.map((w) => w.categoria.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  return <Editor key={slug ?? "nuevo"} inicial={inicial} taken={taken} landingBase={list.data.landingBase} categorias={categorias} />;
}

/* Vista previa rápida: como se ve en la tarjeta de Próximos webinars. */
function Preview({ f, flyer }: { f: Form; flyer: string | null }) {
  const t = useT();
  return (
    <div className="modal-b">
      {flyer ? <Flyer className="we-prev-flyer" src={flyer} alt="" /> : null}
      <h3 style={{ margin: "0 0 4px", fontSize: 22 }}>{f.titulo || t("Webinar sin título")}</h3>
      {f.subtitulo ? <p style={{ color: "var(--muted)", margin: "0 0 8px" }}>{f.subtitulo}</p> : null}
      <p style={{ margin: 0, fontWeight: 600 }}>{`${f.grado} ${f.ponente}`.trim()}</p>
      {f.fecha ? (
        <p style={{ color: "var(--muted)", margin: "6px 0 0" }}>
          {isoToMx(f.fecha)} · {f.hora} {t("Hrs (México)")} · {f.duracion} min
        </p>
      ) : null}
    </div>
  );
}

function Editor({
  inicial,
  taken,
  landingBase,
  categorias,
}: {
  inicial: AdminWebinar | null;
  taken: string[];
  landingBase: string;
  categorias: string[];
}) {
  const t = useT();
  const navigate = useNavigate();
  const [f, setF] = useState<Form>(() => toForm(inicial));
  const [manualSlug, setManualSlug] = useState(!!inicial);
  const [editingSlug, setEditingSlug] = useState(false);
  /* undefined = sin cambios (solo al editar); null = sin flyer; string = flyer nuevo. */
  const [flyer, setFlyer] = useState<string | null | undefined>(inicial ? undefined : null);
  const [err, setErr] = useState("");
  /* Pestaña de idioma en Datos del webinar: el título en español va arriba; lo demás se captura por idioma. */
  const [idioma, setIdioma] = useState<"es" | "en">("es");
  const [busy, setBusy] = useState(false);
  const borrar = useAction();
  const slugRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const grab = f.tipo === "grabacion";
  const slugFijo = !!inicial && inicial.registrados > 0;
  const vista = flyer === undefined ? (inicial?.flyer ?? null) : flyer;
  /* K-24: medida real del flyer, para avisar si no es 16:9 (en la landing se vería con franjas o más chico). */
  const [medida, setMedida] = useState<{ src: string; w: number; h: number } | null>(null);
  useEffect(() => {
    if (!vista) return;
    let vivo = true;
    const img = new Image();
    img.onload = () => {
      if (vivo) setMedida({ src: vista, w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = vista;
    return () => {
      vivo = false;
    };
  }, [vista]);
  const fueraDeMedida = !!medida && medida.src === vista && medida.h > 0 && Math.abs(medida.w / medida.h - 16 / 9) > 0.03;
  const fechaIni = inicial ? mxToIso(inicial.fecha) : "";

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const field = (k: keyof Form) => (e: { target: { value: string } }) => set(k, e.target.value as never);

  const inicioIso = f.fecha && /^\d{2}:\d{2}$/.test(f.hora) ? `${f.fecha}T${f.hora}:00-06:00` : "";
  const constancia = inicioIso ? constanciaWebinarDesde(inicioIso) : null;
  const constanciaTxt = constancia ? isoToMx(new Date(constancia.getTime() - 6 * 3_600_000).toISOString().slice(0, 10)) : "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const w = {
      ...f,
      titulo: f.titulo.trim(),
      tituloEn: f.tituloEn.trim(),
      subtitulo: f.subtitulo.trim(),
      subtituloEn: f.subtituloEn.trim(),
      descripcion: f.descripcion.trim(),
      descripcionEn: f.descripcionEn.trim(),
      grado: f.grado.trim(),
      ponente: f.ponente.trim(),
      grabacion: f.grabacion.trim(),
      categoria: f.categoria.trim(),
    };
    const duracion = Number(w.duracion);
    const umbral = Number(w.umbral);
    const s = slugify(w.slug || w.titulo);
    const horarioCambio = !inicial || w.fecha !== fechaIni || w.hora !== inicial.hora;
    let msg = "";
    if (!w.titulo || !w.tituloEn) msg = "Escribe el título en español y en inglés.";
    else if (!w.subtitulo !== !w.subtituloEn) msg = "Escribe el subtítulo en español y en inglés, o deja los dos vacíos.";
    else if (!esGradoPonente(w.grado)) msg = "Escribe el grado del ponente en mayúsculas (por ejemplo, MVZ o MV. MSC.)";
    else if (!w.ponente) msg = "Escribe el nombre del ponente.";
    else if (!inicioIso) msg = "Elige la fecha y la hora.";
    else if (grab && Date.parse(inicioIso) + duracion * 60_000 > Date.now()) msg = "Una grabación es de un webinar que ya terminó: usa una fecha y hora pasadas";
    else if (!grab && horarioCambio && Date.parse(inicioIso) <= Date.now()) msg = "La fecha y la hora tienen que ser futuras.";
    else if (!s) msg = "Escribe la dirección de la landing.";
    else if (s === "proximo") msg = 'La dirección "proximo" está reservada para el próximo webinar; usa otra.';
    else if (s !== inicial?.slug && taken.includes(s)) msg = "Ya existe un webinar con esa dirección; cámbiala.";
    else if (grab && !youtubeId(w.grabacion)) msg = "Pega el enlace de YouTube de la grabación";
    if (msg) {
      setErr(msg);
      /* Si lo que falta está en inglés, se abre esa pestaña. */
      if ((w.titulo && !w.tituloEn) || (w.subtitulo && !w.subtituloEn)) setIdioma("en");
      return;
    }
    const body: WebinarCreateRequest = {
      titulo: w.titulo,
      tituloEn: w.tituloEn,
      subtitulo: w.subtitulo,
      subtituloEn: w.subtituloEn,
      descripcion: w.descripcion,
      descripcionEn: w.descripcionEn,
      grado: w.grado,
      ponente: w.ponente,
      fecha: w.fecha,
      hora: w.hora,
      duracion: duracion as WebinarCreateRequest["duracion"],
      /* La asistencia no se mide (todo registrado recibe constancia); se manda un umbral válido para la API. */
      umbral: Math.min(Math.max(umbral, 1), duracion) || duracion,
      slug: s,
      /* Eventos en Facebook Live (la API pone la página oficial de Kirón); grabaciones en YouTube. */
      modo: grab ? "youtube" : "facebook",
      youtube: grab ? w.grabacion : "",
      facebook: "",
      /* Un evento no pide la grabación: se agrega al editarlo como grabación cuando concluye. */
      grabacion: grab ? w.grabacion : (inicial?.grabacion ?? ""),
      publicado: w.publicado,
      tipo: w.tipo,
      categoria: w.categoria,
      especie: w.especie || null,
      ...(flyer === undefined ? {} : { flyer }),
    };
    setErr("");
    setBusy(true);
    try {
      const r = inicial ? await apiPut<AdminWebinar>(`/admin/webinars/${inicial.slug}`, body) : await apiPost<AdminWebinar>("/admin/webinars", body);
      bumpAdmin();
      toast(inicial ? (w.publicado ? "Webinar actualizado" : "Borrador guardado") : grab ? "Grabación agregada" : w.publicado ? "Webinar publicado" : "Borrador guardado");
      setFlyer(undefined);
      if (!inicial || r.slug !== inicial.slug) navigate(webinarEditHref(r.slug), { replace: true });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "No se pudo guardar el webinar.");
      failToast(ex, "No se pudo guardar el webinar.");
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    inicial &&
    confirmAction({
      title: "Borrar webinar",
      message: t("Se borra el webinar y su flyer. Esta acción no se puede deshacer."),
      confirm: "Borrar",
      tone: "danger",
      onConfirm: async () => {
        const ok = await borrar.run(() => apiDelete(`/admin/webinars/${inicial.slug}`).then(() => true), "Webinar borrado");
        if (ok) navigate(webinarsHref);
      },
    });

  const openPreview = () => openModal({ title: `${t("Vista previa")} · ${f.titulo || t("Webinar")}`, size: "md", content: <Preview f={f} flyer={vista} /> });
  const cambiarFlyer = async (file: File | undefined) => {
    const url = await readImage(file, /^image\/(jpeg|png|webp)$/, 2 * 1024 * 1024, { type: "El flyer debe ser JPG, PNG o WebP", size: "El flyer pesa más de 2 MB" });
    if (fileRef.current) fileRef.current.value = "";
    if (url) setFlyer(url);
  };
  const boton = !f.publicado ? "Guardar borrador" : inicial?.publicado ? "Actualizar" : "Publicar";

  return (
    <>
      <MainHead
        title={inicial ? "Editar webinar" : "Añadir nuevo webinar"}
        sub={inicial ? undefined : "Completa los datos y guárdalo como borrador o publícalo"}
        actions={
          <Link className="btn btn-ghost btn-sm" to={webinarsHref}>
            <Icon name="arrow-left" /> {t("Todos los webinars")}
          </Link>
        }
      />
      <form className="prod-ed wp-ed" noValidate onSubmit={submit}>
        <div className="prod-ed-main">
          {/* Título y enlace permanente (la landing del webinar) */}
          <div className="wp-title-wrap">
            <label className="sr" htmlFor="weTitulo">
              {t("Título en español")}
            </label>
            <input
              className="input wp-title-input"
              id="weTitulo"
              required
              maxLength={120}
              placeholder={t("Título del webinar")}
              value={f.titulo}
              onChange={(e) => {
                const titulo = e.target.value;
                setF((x) => ({ ...x, titulo, slug: manualSlug ? x.slug : slugify(titulo) }));
              }}
            />
            <div className="wp-permalink">
              <span className="wp-permalink-lbl">{t("Enlace permanente")}:</span>
              <span className="wp-permalink-url">
                <span className="wp-permalink-base">{landingBase}</span>
                <label className="sr" htmlFor="weSlug">
                  {t("Dirección de la landing")}
                </label>
                <input
                  ref={slugRef}
                  className={editingSlug ? "wp-slug-input editing" : "wp-slug-input"}
                  id="weSlug"
                  required
                  maxLength={60}
                  readOnly={slugFijo}
                  aria-describedby={slugFijo ? "weSlugFijo" : undefined}
                  value={f.slug}
                  onFocus={() => !slugFijo && setEditingSlug(true)}
                  onChange={(e) => {
                    setManualSlug(true);
                    set("slug", e.target.value.toLowerCase());
                  }}
                  onBlur={() => {
                    set("slug", slugify(f.slug) || slugify(f.titulo));
                    setEditingSlug(false);
                  }}
                />
              </span>
              {slugFijo ? null : (
                <button
                  type="button"
                  className="wp-inline-btn"
                  onClick={() => {
                    if (editingSlug) {
                      set("slug", slugify(f.slug) || slugify(f.titulo));
                      setEditingSlug(false);
                    } else {
                      setEditingSlug(true);
                      requestAnimationFrame(() => slugRef.current?.focus());
                    }
                  }}
                >
                  {t(editingSlug ? "Aceptar" : "Editar")}
                </button>
              )}
            </div>
            {slugFijo ? (
              <p id="weSlugFijo" className="we-nota">
                {t("La dirección ya no se puede cambiar: hay médicos registrados con este enlace.")}
              </p>
            ) : null}
          </div>

          <MetaBox title={t("Datos del webinar")}>
            <div className="we-idiomas" role="tablist" aria-label={t("Idioma")}>
              {(
                [
                  ["es", "Español"],
                  ["en", "Inglés"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  id={`weIdioma-${k}`}
                  aria-selected={idioma === k}
                  aria-controls="weIdiomaPanel"
                  className={idioma === k ? "wp-tool-pill on" : "wp-tool-pill"}
                  onClick={() => setIdioma(k)}
                >
                  {t(label)}
                  {k === "en" && f.titulo && !f.tituloEn ? <span className="we-falta" aria-label={t("Falta el título en inglés")} /> : null}
                </button>
              ))}
            </div>
            <div id="weIdiomaPanel" role="tabpanel" aria-labelledby={`weIdioma-${idioma}`}>
              {idioma === "es" ? (
                <>
                  <div className="form-row">
                    <label className="l" htmlFor="weSub">
                      {t("Subtítulo (opcional)")}
                    </label>
                    <input className="input" id="weSub" maxLength={160} value={f.subtitulo} onChange={field("subtitulo")} />
                  </div>
                  <div className="form-row">
                    <label className="l" htmlFor="weDesc">
                      {t("Descripción (opcional)")}
                    </label>
                    <textarea
                      className="input"
                      id="weDesc"
                      rows={6}
                      maxLength={4000}
                      placeholder={t("De qué trata el webinar, a quién va dirigido y qué aprenderán. Se muestra en la landing.")}
                      value={f.descripcion}
                      onChange={field("descripcion")}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="form-row">
                    <label className="l" htmlFor="weTituloEn">
                      {t("Título en inglés")}
                    </label>
                    <input className="input" id="weTituloEn" maxLength={120} required value={f.tituloEn} onChange={field("tituloEn")} />
                  </div>
                  <div className="form-row">
                    <label className="l" htmlFor="weSubEn">
                      {t("Subtítulo en inglés (opcional)")}
                    </label>
                    <input className="input" id="weSubEn" maxLength={160} value={f.subtituloEn} onChange={field("subtituloEn")} />
                  </div>
                  <div className="form-row">
                    <label className="l" htmlFor="weDescEn">
                      {t("Descripción en inglés (opcional)")}
                    </label>
                    <textarea className="input" id="weDescEn" rows={6} maxLength={4000} value={f.descripcionEn} onChange={field("descripcionEn")} />
                  </div>
                </>
              )}
            </div>
            <p className="we-nota">
              {t("El título en inglés es obligatorio y el subtítulo va en los dos idiomas o en ninguno. Si no hay descripción en inglés, se muestra la de español.")}
            </p>
          </MetaBox>

          <MetaBox title={t("Ponente")}>
            <div className="grid2 we-ponente">
              <div className="form-row">
                <label className="l" htmlFor="weGrado">
                  {t("Grado del ponente")}
                </label>
                <input
                  className="input"
                  id="weGrado"
                  maxLength={GRADO_MAX}
                  placeholder="MVZ, DRA., MV. MSC."
                  value={f.grado}
                  onChange={(e) => set("grado", limpiarGrado(e.target.value))}
                />
                <p className="we-nota">{t("Opcional. Solo mayúsculas y puntos.")}</p>
              </div>
              <div className="form-row">
                <label className="l" htmlFor="wePonente">
                  {t("Nombre del ponente")}
                </label>
                <input className="input" id="wePonente" maxLength={120} required autoComplete="off" value={f.ponente} onChange={field("ponente")} />
              </div>
            </div>
          </MetaBox>

          <MetaBox title={t("Categoría y especie")}>
            <div className="grid2">
              <div className="form-row">
                <label className="l" htmlFor="weCategoria">
                  {t("Categoría o especialidad")}
                </label>
                <input
                  className="input"
                  id="weCategoria"
                  list="weCategorias"
                  maxLength={60}
                  autoComplete="off"
                  placeholder={t("Por ejemplo, Parasitología")}
                  value={f.categoria}
                  onChange={field("categoria")}
                />
                <datalist id="weCategorias">
                  {categorias.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="form-row">
                <label className="l" htmlFor="weEspecie">
                  {t("Especie")}
                </label>
                <select className="input" id="weEspecie" value={f.especie} onChange={(e) => set("especie", e.target.value as Form["especie"])}>
                  <option value="">{t("Sin especificar")}</option>
                  {ESPECIES_WEBINAR.map((x) => (
                    <option key={x} value={x}>
                      {t(ESPECIE_ETIQUETA[x])}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="we-nota">{t("Opcionales. Sirven para buscar y filtrar en Webinars anteriores.")}</p>
          </MetaBox>

          <MetaBox title={t("Flyer del webinar")}>
            <div className="we-flyer">
              <div className={vista ? "wf-prev has" : "wf-prev"}>
                <Icon name="video" />
                {vista ? <Flyer className="wf-prev-img" src={vista} alt={t("Flyer del webinar")} /> : null}
              </div>
              <div className="we-flyer-acts">
                <label className="sr" htmlFor="weFlyer">
                  {t("Flyer o portada (JPG, PNG o WebP, máximo 2 MB)")}
                </label>
                <input
                  ref={fileRef}
                  className="sr"
                  type="file"
                  id="weFlyer"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void cambiarFlyer(e.currentTarget.files?.[0])}
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>
                  <Icon name="upload" /> {t(vista ? "Cambiar flyer" : "Cargar flyer")}
                </button>
                {vista ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFlyer(null)}>
                    <Icon name="x" /> {t("Quitar flyer")}
                  </button>
                ) : null}
              </div>
              {fueraDeMedida && medida ? (
                <p className="we-nota we-nota-aviso" role="status">
                  <Icon name="triangle-alert" />
                  {t("Este flyer mide {w} × {h} px. Para que se vea a todo lo ancho, súbelo en 1920 × 1080 px.")
                    .replace("{w}", String(medida.w))
                    .replace("{h}", String(medida.h))}
                </p>
              ) : null}
              <p className="we-nota">{t("Recomendado: horizontal, 1920 × 1080 px (16:9). Si tiene otra medida se muestra completo, sin recortarlo, en la landing, en Academia y en el carrusel del panel del médico.")}</p>
            </div>
          </MetaBox>

          {grab ? (
            <MetaBox title={t("Grabación en YouTube")}>
              <div className="form-row">
                <label className="l" htmlFor="weGrab">
                  {t("Enlace de la grabación en YouTube")}
                </label>
                <input className="input" id="weGrab" type="url" placeholder="https://youtu.be/..." value={f.grabacion} onChange={field("grabacion")} />
              </div>
              <p className="we-nota">{t("Súbela a YouTube como No listado y pega aquí el enlace.")}</p>
            </MetaBox>
          ) : null}
        </div>

        {/* Barra lateral (Publicar, Fecha y hora, Registro) */}
        <aside className="prod-ed-side">
          <MetaBox title={t("Publicar")} className="wp-publish">
            <div className="wp-pub-top">
              <button type="button" className="btn btn-ghost btn-sm" onClick={openPreview}>
                <Icon name="eye" /> {t("Vista previa de los cambios")}
              </button>
            </div>
            <div className="wp-pub-rows">
              <div className="wp-pub-row">
                <Icon name="file-check" />
                <div className="wp-pub-field">
                  <label className="wp-pub-lbl" htmlFor="weEstado">
                    {t("Estado")}
                  </label>
                  <select className="input wp-pub-select" id="weEstado" value={f.publicado ? "publicado" : "borrador"} onChange={(e) => set("publicado", e.target.value === "publicado")}>
                    <option value="publicado">{t("Publicado")}</option>
                    <option value="borrador">{t("Borrador")}</option>
                  </select>
                </div>
              </div>
              <div className="wp-pub-row">
                <Icon name="video" />
                <div className="wp-pub-field">
                  <label className="wp-pub-lbl" htmlFor="weTipo">
                    {t("Tipo")}
                  </label>
                  <select className="input wp-pub-select" id="weTipo" value={f.tipo} onChange={(e) => set("tipo", e.target.value as TipoWebinar)}>
                    <option value="evento">{t("Evento en vivo")}</option>
                    <option value="grabacion">{t("Grabación de un webinar pasado")}</option>
                  </select>
                </div>
              </div>
              <div className="wp-pub-row">
                <Icon name="globe" />
                <div className="wp-pub-field">
                  <span className="wp-pub-lbl">{t("Visibilidad")}:</span>
                  <b>{t(!f.publicado ? "Solo administrador" : grab ? "Grabaciones de la Academia" : "Público, con registro abierto")}</b>
                </div>
              </div>
              {inicial ? (
                <div className="wp-pub-row">
                  <Icon name="users" />
                  <div className="wp-pub-field">
                    <span className="wp-pub-lbl">{t("Registrados")}:</span>
                    <button type="button" className="wp-link-act" onClick={() => openRegistrados(inicial)}>
                      <b>{inicial.registrados}</b> · {t("Ver lista")}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            {inicial ? (
              <div className="wp-pub-links">
                <a className="wp-link-act" href={`/webinar/${inicial.slug}`} target="_blank" rel="noreferrer">
                  <Icon name="external-link" /> {t("Ver la landing")}
                </a>
                <button type="button" className="wp-link-act" onClick={() => openStream(inicial)}>
                  <Icon name="video" /> {t("Datos para el ponente")}
                </button>
              </div>
            ) : null}
            {err ? (
              <p className="err we-err" role="alert">
                {t(err)}
              </p>
            ) : null}
            <div className="wp-pub-foot">
              {inicial && inicial.registrados === 0 ? (
                <button type="button" className="wp-trash-btn" disabled={busy || borrar.busy} onClick={remove}>
                  <Icon name="trash-2" /> {t("Borrar")}
                </button>
              ) : (
                <span />
              )}
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                {t(boton)}
              </button>
            </div>
          </MetaBox>

          <MetaBox title={t("Fecha y hora")}>
            <div className="form-row">
              <label className="l" htmlFor="weFecha">
                {t("Fecha")}
              </label>
              <input
                className="input"
                type="date"
                id="weFecha"
                min={inicial || grab ? undefined : todayIso()}
                max={grab ? todayIso() : undefined}
                required
                value={f.fecha}
                onChange={field("fecha")}
              />
            </div>
            <div className="grid2">
              <div className="form-row">
                <label className="l" htmlFor="weHora">
                  {t("Hora")}
                </label>
                <input className="input" type="time" id="weHora" step={900} required value={f.hora} onChange={field("hora")} />
              </div>
              <div className="form-row">
                <label className="l" htmlFor="weDuracion">
                  {t("Duración")}
                </label>
                <select className="input" id="weDuracion" value={f.duracion} onChange={field("duracion")}>
                  {DURACIONES.map((x) => (
                    <option key={x} value={x}>
                      {t(`${x} minutos`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="we-nota">
              <Icon name="globe" /> {t("Zona horaria: Ciudad de México")}
            </p>
            {constancia ? (
              <p className="we-nota">
                <Icon name="award" /> {t(`Constancia disponible desde el ${constanciaTxt} a las 8:00 a.m.`)}
              </p>
            ) : null}
          </MetaBox>

          {grab ? null : (
            <MetaBox title={t("Registro")}>
              <ul className="we-reglas">
                <li>
                  <Icon name="lock" /> {t("Solo médicos con sesión iniciada")}
                </li>
                <li>
                  <Icon name="calendar" /> {t("Se abre al publicar y no tiene fecha de cierre")}
                </li>
              </ul>
            </MetaBox>
          )}
        </aside>
      </form>
    </>
  );
}

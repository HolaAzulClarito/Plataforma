/* Webinars (adminWebinars, APP.webinarNew/webinarSave, APP.webinarStream, APP.attendees).
   Alta y edición con el mismo formulario; por fila: landing, editar, publicar o despublicar, registrados, datos para el
   ponente y borrar (solo sin registrados). Con sesión real los webinars viven en Supabase. Los eventos se transmiten en
   Facebook Live: la liga se manda a los inscritos y la ven en la landing al registrarse; las grabaciones van en YouTube
   (aclaración del 09/12/2026). */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  csvDocument,
  mxToIso,
  slugify,
  todayIso,
  youtubeId,
  type AdminWebinar,
  type AdminWebinarList,
  type EstadoWebinar,
  type WebinarCreateRequest,
  type WebinarHistoryRow,
  type TipoWebinar,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus, Notice } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "../../lib/api";
import { downloadText } from "../../lib/download";
import { closeModal, openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { bumpAdmin, confirmAction, copyText, EmptyRow, failToast, readImage, StateTag, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

const HINT = { fontSize: 12.5, color: "var(--muted)", margin: "-12px 0 16px" } as const;

function CopyRow({ id, label, value }: { id: string; label: string; value: string }) {
  const t = useT();
  return (
    <div className="form-row">
      <label className="l" htmlFor={id}>
        {t(label)}
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="input" id={id} value={value} readOnly onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(value)} aria-label={`${t("Copiar")} · ${t(label)}`}>
          <Icon name="copy" /> {t("Copiar")}
        </button>
      </div>
    </div>
  );
}

/* Datos para el ponente y landing (APP.webinarStream). Solo los ve el equipo. */
function StreamInfo({ w }: { w: AdminWebinar }) {
  const t = useT();
  return (
    <div className="modal-b">
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", marginBottom: 18 }}>
        {w.flyer ? <img src={w.flyer} alt={t("Flyer del webinar")} style={{ width: 110, borderRadius: 10, flex: "none" }} /> : null}
        <div>
          <h3 style={{ fontSize: 20, margin: "0 0 4px" }}>{w.titulo}</h3>
          <p style={{ color: "var(--muted)", margin: 0 }}>
            <span>
              {w.fecha} · {w.hora} {t("Hrs (México)")} · {w.duracion} min
            </span>{" "}
            · <span>{`${w.grado} ${w.ponente}`}</span>
          </p>
        </div>
      </div>
      <h4 className="wf-h">{t("Landing del webinar")}</h4>
      <CopyRow id="wRl" label="Dirección pública" value={w.landing} />
      <Link className="btn btn-ghost btn-sm" style={{ margin: "-6px 0 18px" }} to={`/webinar/${w.slug}`} onClick={() => closeModal()}>
        <Icon name="eye" /> {t("Abrir la landing")}
      </Link>
      {w.modo === "facebook" ? (
        <>
          <h4 className="wf-h">{t("Transmisión en Facebook Live")}</h4>
          <CopyRow id="wRf" label="Liga de la transmisión en Facebook" value={w.facebook} />
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 16px" }}>
            {t("La reciben los médicos inscritos y la ven en la página del webinar al registrarse.")}
          </p>
        </>
      ) : w.modo === "zoom" ? (
        <>
          <h4 className="wf-h">{t("Reunión de Zoom")}</h4>
          <CopyRow id="wRz" label="Liga de la reunión de Zoom" value={w.zoom} />
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 16px" }}>
            {t("Privada: no se publica en el sitio. Es la liga que reciben por correo los médicos registrados.")}
          </p>
        </>
      ) : w.modo === "youtube" ? (
        <>
          <Notice style={{ marginBottom: 16 }}>{t("Respaldo con YouTube: el ponente transmite a YouTube en vivo como no listado y la landing incrusta ese enlace.")}</Notice>
          <CopyRow id="wRy" label="Enlace de YouTube" value={w.youtube} />
          <ol style={{ fontSize: 14, lineHeight: 1.6, paddingLeft: 20, margin: "6px 0 16px" }}>
            <li>{t("En YouTube Studio crea la transmisión en vivo con visibilidad No listado.")}</li>
            <li>{t("Desde Zoom: Más, Transmitir en vivo, YouTube; o con la clave de transmisión de YouTube Studio.")}</li>
            <li>{t("Inicia la transmisión 15 minutos antes para probar audio y video.")}</li>
          </ol>
        </>
      ) : (
        <>
          <h4 className="wf-h">{t("Datos para el ponente (Zoom)")}</h4>
          <CopyRow id="wRu" label="Dirección del servidor (URL de transmisión)" value={w.servidor} />
          <CopyRow id="wRk" label="Clave de transmisión" value={w.clave} />
          <ol style={{ fontSize: 14, lineHeight: 1.6, paddingLeft: 20, margin: "6px 0 16px" }}>
            <li>{t("El ponente abre su reunión en Zoom con cuenta de pago.")}</li>
            <li>{t("Más, Transmitir en vivo, Servicio de transmisión en vivo personalizado.")}</li>
            <li>{t("Pega la dirección del servidor y la clave, y en página de transmisión pone la dirección de la landing.")}</li>
            <li>{t("Inicia la transmisión 15 minutos antes para probar audio y video.")}</li>
          </ol>
        </>
      )}
      {w.modo === "cloudflare" ? (
        <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>
          {t("Datos de ejemplo. En la plataforma, la clave la genera Cloudflare Stream, solo la ve el equipo con doble factor y no se envía por correo.")}
        </p>
      ) : null}
    </div>
  );
}

export const openStream = (w: AdminWebinar, recien = false) =>
  openModal({ title: recien ? "Webinar creado" : "Transmisión y landing", content: <StreamInfo w={w} /> });

const ESTADO: Record<EstadoWebinar, [string, string]> = {
  borrador: ["Borrador", "st-draft"],
  programado: ["Programado", "st-rev"],
  en_vivo: ["En vivo", "st-ok"],
  concluido: ["Concluido", "st-draft"],
};

/* Formulario por pasos del demo: 1. datos, 2. ponente y horario, 3. flyer y landing, 4. transmisión.
   inicial: editar ese webinar (PUT). La fecha solo tiene que ser futura si cambió; la dirección queda fija si ya hay
   registrados. Flyer: sin cambios se conserva; "Quitar flyer" lo borra. */
function WebinarForm({ taken, inicial, landingBase }: { taken: string[]; inicial?: AdminWebinar; landingBase: string }) {
  const t = useT();
  const fechaIni = inicial ? mxToIso(inicial.fecha) : "";
  const [f, setF] = useState({
    titulo: inicial?.titulo ?? "",
    tituloEn: inicial?.tituloEn ?? "",
    subtitulo: inicial?.subtitulo ?? "",
    subtituloEn: inicial?.subtituloEn ?? "",
    grado: inicial?.grado ?? "MVZ",
    ponente: inicial?.ponente ?? "",
    fecha: fechaIni,
    hora: inicial?.hora ?? "20:00",
    duracion: String(inicial?.duracion ?? 90),
    umbral: String(inicial?.umbral ?? 45),
    youtube: inicial?.youtube ?? "",
    grabacion: inicial?.grabacion ?? "",
  });
  const [slug, setSlug] = useState(inicial?.slug ?? "");
  const [manual, setManual] = useState(!!inicial);
  const [publicado, setPublicado] = useState(inicial?.publicado ?? true);
  /* Evento en vivo o grabación de un webinar que ya pasó (solo con su video). Un webinar concluido se edita como grabación. */
  const [tipo, setTipo] = useState<TipoWebinar>(inicial?.estado === "concluido" ? "grabacion" : "evento");
  const grab = tipo === "grabacion";
  /* undefined = sin cambios (solo al editar); null = sin flyer; string = flyer nuevo. */
  const [flyer, setFlyer] = useState<string | null | undefined>(inicial ? undefined : null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const slugFijo = !!inicial && inicial.registrados > 0;
  const vista = flyer === undefined ? (inicial?.flyer ?? null) : flyer;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((p) => ({ ...p, [k]: v }));
    if (k === "titulo" && !manual) setSlug(slugify(v));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const w = {
      ...f,
      titulo: f.titulo.trim(),
      tituloEn: f.tituloEn.trim(),
      subtitulo: f.subtitulo.trim(),
      subtituloEn: f.subtituloEn.trim(),
      ponente: f.ponente.trim(),
      youtube: f.youtube.trim(),
      grabacion: f.grabacion.trim(),
    };
    const duracion = Number(w.duracion);
    const umbral = Number(w.umbral);
    const s = slugify(slug);
    const horarioCambio = !inicial || w.fecha !== fechaIni || w.hora !== inicial.hora;
    let msg = "";
    if (!w.titulo || !w.tituloEn) msg = "Escribe el título en español y en inglés.";
    else if (!w.subtitulo !== !w.subtituloEn) msg = "Escribe el subtítulo en español y en inglés, o deja los dos vacíos.";
    else if (!w.ponente) msg = "Escribe el nombre del ponente.";
    else if (!w.fecha || !/^\d{2}:\d{2}$/.test(w.hora)) msg = "Elige la fecha y la hora.";
    else if (grab && new Date(`${w.fecha}T${w.hora}:00-06:00`).getTime() + duracion * 60_000 > Date.now())
      msg = "Una grabación es de un webinar que ya terminó: usa una fecha y hora pasadas";
    else if (!grab && horarioCambio && new Date(`${w.fecha}T${w.hora}:00-06:00`).getTime() <= Date.now()) msg = "La fecha y la hora tienen que ser futuras.";
    else if (!s) msg = "Escribe la dirección de la landing.";
    else if (s === "proximo") msg = 'La dirección "proximo" está reservada para el próximo webinar; usa otra.';
    else if (s !== inicial?.slug && taken.includes(s)) msg = "Ya existe un webinar con esa dirección; cámbiala.";
    else if (grab && !youtubeId(w.grabacion)) msg = "Pega el enlace de YouTube de la grabación";
    if (msg) {
      setErr(msg);
      return;
    }
    const body: WebinarCreateRequest = {
      titulo: w.titulo,
      tituloEn: w.tituloEn,
      subtitulo: w.subtitulo,
      subtituloEn: w.subtituloEn,
      grado: w.grado,
      ponente: w.ponente,
      fecha: w.fecha,
      hora: w.hora,
      duracion: duracion as WebinarCreateRequest["duracion"],
      /* La asistencia no se mide (09/12/2026: todo registrado recibe constancia); se manda un umbral válido para la API. */
      umbral: Math.min(Math.max(umbral, 1), duracion) || duracion,
      slug: s,
      /* Los eventos se transmiten en Facebook Live (aclaración del 09/12/2026); las grabaciones, en YouTube. */
      modo: grab ? "youtube" : "facebook",
      youtube: grab ? w.grabacion : "",
      /* Sin liga por evento: la API usa la página oficial de Kirón en Facebook, como en WordPress (09/12/2026). */
      facebook: "",
      /* Un evento no pide la grabación: se agrega al editarlo como grabación cuando concluye. */
      grabacion: grab ? w.grabacion : (inicial?.grabacion ?? ""),
      publicado,
      tipo,
      ...(flyer === undefined ? {} : { flyer }),
    };
    setErr("");
    setBusy(true);
    try {
      if (inicial) {
        await apiPut<AdminWebinar>(`/admin/webinars/${inicial.slug}`, body);
        bumpAdmin();
        closeModal();
        toast("Webinar actualizado");
      } else if (grab) {
        await apiPost<AdminWebinar>("/admin/webinars", body);
        bumpAdmin();
        closeModal();
        toast("Grabación agregada");
      } else {
        const created = await apiPost<AdminWebinar>("/admin/webinars", body);
        bumpAdmin();
        openStream(created, true);
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "No se pudo guardar el webinar.");
      failToast(ex, "No se pudo guardar el webinar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="modal-b" id="fWeb" noValidate onSubmit={submit}>
      <fieldset className="wf-modo" style={{ marginBottom: 18 }}>
        <legend className="l">{t("Tipo")}</legend>
        <label className="wf-op">
          <input type="radio" name="wTipo" value="evento" checked={!grab} onChange={() => setTipo("evento")} />
          <span>
            <b>{t("Evento en vivo")}</b>
            <small>{t("Webinar por transmitirse: aparece en Próximos webinars con registro.")}</small>
          </span>
        </label>
        <label className="wf-op">
          <input type="radio" name="wTipo" value="grabacion" checked={grab} onChange={() => setTipo("grabacion")} />
          <span>
            <b>{t("Grabación de un webinar pasado")}</b>
            <small>{t("Webinar que ya se transmitió: pegas el enlace de YouTube y aparece en Grabaciones, solo para médicos con sesión iniciada.")}</small>
          </span>
        </label>
      </fieldset>
      <h4 className="wf-h">{t("1. Datos del webinar")}</h4>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="wTi">{t("Título en español")}</label>
          <input className="input" id="wTi" maxLength={120} required value={f.titulo} onChange={set("titulo")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="wTe">{t("Título en inglés")}</label>
          <input className="input" id="wTe" maxLength={120} required value={f.tituloEn} onChange={set("tituloEn")} />
        </div>
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="wSu">{t("Subtítulo en español (opcional)")}</label>
          <input className="input" id="wSu" maxLength={160} value={f.subtitulo} onChange={set("subtitulo")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="wSe">{t("Subtítulo en inglés (opcional)")}</label>
          <input className="input" id="wSe" maxLength={160} value={f.subtituloEn} onChange={set("subtituloEn")} />
        </div>
      </div>
      <p style={HINT}>{t("El sitio se publica en español e inglés: los dos títulos son obligatorios y el subtítulo va en los dos idiomas o en ninguno.")}</p>
      <h4 className="wf-h">{t("2. Ponente y horario")}</h4>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="wGr">{t("Grado del ponente")}</label>
          <select className="input" id="wGr" value={f.grado} onChange={set("grado")}>
            {["MVZ", "Dr.", "Dra.", "M. en C.", "Esp."].map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="wPo">{t("Nombre del ponente")}</label>
          <input className="input" id="wPo" maxLength={120} required autoComplete="off" value={f.ponente} onChange={set("ponente")} />
        </div>
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="wFe">{t("Fecha")}</label>
          <input className="input" type="date" id="wFe" min={inicial || grab ? undefined : todayIso()} max={grab ? todayIso() : undefined} required value={f.fecha} onChange={set("fecha")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="wHo">{t("Hora (centro de México)")}</label>
          <input className="input" type="time" id="wHo" step={900} required value={f.hora} onChange={set("hora")} />
        </div>
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="wDu">{t("Duración")}</label>
          <select className="input" id="wDu" value={f.duracion} onChange={set("duracion")}>
            {["60", "90", "120"].map((x) => (
              <option key={x} value={x}>
                {t(`${x} minutos`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <h4 className="wf-h">{t("3. Flyer y landing")}</h4>
      <div className="wf-flyer">
        <div className="form-row" style={{ margin: 0 }}>
          <label className="l" htmlFor="wFl">{t("Flyer o portada (JPG, PNG o WebP, máximo 2 MB)")}</label>
          <input
            className="input file"
            type="file"
            id="wFl"
            accept="image/jpeg,image/png,image/webp"
            onChange={async (e) => {
              const input = e.currentTarget;
              const url = await readImage(input.files?.[0], /^image\/(jpeg|png|webp)$/, 2 * 1024 * 1024, { type: "El flyer debe ser JPG, PNG o WebP", size: "El flyer pesa más de 2 MB" });
              if (!url) input.value = "";
              setFlyer(url ?? (inicial ? undefined : null));
            }}
          />
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0 0" }}>
            {t("Horizontal, 1920 × 1080 px (16:9). Se muestra completo en la landing, en Academia y en el carrusel del panel del médico.")}
          </p>
          {vista ? (
            <button type="button" className="mini" style={{ marginTop: 8 }} onClick={() => setFlyer(null)}>
              <Icon name="x" /> {t("Quitar flyer")}
            </button>
          ) : null}
        </div>
        <div className={vista ? "wf-prev has" : "wf-prev"} aria-hidden="true">
          <Icon name="video" />
          {vista ? <img src={vista} alt="" /> : null}
        </div>
      </div>
      <div className="form-row" style={{ marginTop: 18 }}>
        <label className="l" htmlFor="wSl">{t("Dirección de la landing")}</label>
        <div className="wf-url">
          <span>{landingBase.replace(/^https?:\/\//, "")}</span>
          <input
            className="input"
            id="wSl"
            maxLength={60}
            required
            readOnly={slugFijo}
            aria-describedby={slugFijo ? "wSlFijo" : undefined}
            value={slug}
            onChange={(e) => {
              setManual(true);
              setSlug(e.target.value);
            }}
          />
        </div>
        <p id="wSlFijo" style={{ fontSize: 12.5, color: "var(--muted)", margin: "8px 0 0" }}>
          {t(
            slugFijo
              ? "La dirección ya no se puede cambiar: hay médicos registrados con este enlace."
              : "Página propia del webinar: ahí se registran los médicos y ven la liga de la transmisión. Se arma sola con el título; puedes ajustarla.",
          )}
        </p>
      </div>
      {grab ? <h4 className="wf-h">{t("4. Video")}</h4> : null}
      {grab ? (
        <div className="form-row">
          <label className="l" htmlFor="wGb">{t("Enlace de la grabación en YouTube")}</label>
          <input className="input" id="wGb" type="url" placeholder="https://youtu.be/..." value={f.grabacion} onChange={set("grabacion")} aria-describedby="wGbAyuda" />
          <small id="wGbAyuda" style={{ color: "var(--muted)", fontSize: 12.5 }}>
            {t("Súbela a YouTube como No listado y pega aquí el enlace.")}
          </small>
        </div>
      ) : null}
      <label style={{ display: "flex", gap: 10, alignItems: "center", margin: "6px 0 18px", fontSize: 14 }}>
        <input type="checkbox" id="wPu" checked={publicado} onChange={(e) => setPublicado(e.target.checked)} /> {t(grab ? "Publicar en Grabaciones de la Academia" : "Publicar en el sitio y abrir el registro")}
      </label>
      {err ? (
        <p className="err" role="alert" style={{ color: "#b42318", fontSize: 13.5, marginBottom: 12 }}>
          {t(err)}
        </p>
      ) : null}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
        <Icon name={inicial ? "check" : "plus"} /> {t(inicial ? "Guardar cambios" : grab ? "Agregar grabación" : "Crear webinar")}
      </button>
    </form>
  );
}

/* Lista de nombres (asistentes del historial de ejemplo o registrados) con exportación a CSV. */
function NameList({ path, file, empty, note }: { path: string; file: string; empty: string; note: string }) {
  const t = useT();
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    apiGet<string[]>(path).then(setList, (e: Error) => setError(e.message));
  }, [path]);
  useEffect(load, [load]);
  const exportList = () => {
    if (!list) return;
    /* csvDocument escapa comillas y neutraliza fórmulas (=, +, -, @) para Excel. */
    downloadText(file, csvDocument([["Nombre"], ...list.map((n) => [n])]), "text/csv;charset=utf-8");
    toast("Lista descargada");
  };
  return (
    <div className="modal-b">
      <ApiStatus loading={list === null && !error} error={error} onRetry={load} />
      {list?.length === 0 ? <p className="sub">{t(empty)}</p> : null}
      {list?.map((n, i) => (
        <div className="list-row" key={`${i}-${n}`}>
          <span className="lr-ico">
            <Icon name="user" />
          </span>
          <div>
            <b>{n}</b>
            <small>{t(note)}</small>
          </div>
        </div>
      ))}
      {list?.length ? (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 14 }} onClick={exportList}>
          <Icon name="download" /> {t("Exportar lista")}
        </button>
      ) : null}
    </div>
  );
}

function Attendees({ row }: { row: WebinarHistoryRow }) {
  return <NameList path={`/admin/webinars/${row.slug}/asistentes`} file={`asistentes-${row.slug}.csv`} empty="Todavía no hay asistentes registrados." note="Entró desde el sitio · nombres de ejemplo" />;
}

function Registrados({ w }: { w: AdminWebinar }) {
  return <NameList path={`/admin/webinars/${w.slug}/registrados`} file={`registrados-${w.slug}.csv`} empty="Todavía no hay médicos registrados." note="Registrado desde el sitio" />;
}

/* Acciones de un webinar creado por el equipo. */
function Acciones({ w, data }: { w: AdminWebinar; data: AdminWebinarList }) {
  const t = useT();
  const { busy, run } = useAction();
  const taken = [...data.nuevos, ...data.historial].map((x) => x.slug);
  const editar = () =>
    openModal({ title: "Editar webinar", content: <WebinarForm taken={taken} inicial={w} landingBase={data.landingBase} /> });
  const publicar = () =>
    run(() => apiPatch<AdminWebinar>(`/admin/webinars/${w.slug}/publicado`, { publicado: !w.publicado }), w.publicado ? "Webinar despublicado" : "Webinar publicado");
  const borrar = () =>
    confirmAction({
      title: "Borrar webinar",
      message: t("Se borra el webinar y su flyer. Esta acción no se puede deshacer."),
      confirm: "Borrar",
      onConfirm: () => run(() => apiDelete(`/admin/webinars/${w.slug}`), "Webinar borrado"),
    });
  return (
    <>
      <Link className="mini" to={`/webinar/${w.slug}`}>
        <Icon name="eye" /> {t("Ver landing")}
      </Link>{" "}
      <button type="button" className="mini" onClick={editar}>
        <Icon name="pencil" /> {t("Editar")}
      </button>{" "}
      <button type="button" className="mini" onClick={publicar} disabled={busy}>
        <Icon name={w.publicado ? "x" : "send"} /> {t(w.publicado ? "Despublicar" : "Publicar")}
      </button>{" "}
      <button type="button" className="mini" onClick={() => openModal({ title: `Registrados · ${w.titulo}`, content: <Registrados w={w} />, size: "sm" })}>
        <Icon name="users" /> {t("Registrados")}
      </button>{" "}
      <button type="button" className="mini" onClick={() => openStream(w)}>
        <Icon name="video" /> {t("Datos para el ponente")}
      </button>{" "}
      {w.registrados === 0 ? (
        <button type="button" className="mini" onClick={borrar} disabled={busy}>
          <Icon name="trash-2" /> {t("Borrar")}
        </button>
      ) : null}
    </>
  );
}

type Pestana = "proximos" | "pasados";
type Filtro = "todos" | "publicados" | "borradores";
const PESTANAS: Array<[Pestana, string]> = [
  ["proximos", "Próximos"],
  ["pasados", "Pasados"],
];
const FILTROS: Array<[Filtro, string]> = [
  ["todos", "Todos"],
  ["publicados", "Publicados"],
  ["borradores", "Borradores"],
];

/* Ya terminó (pasó su hora de inicio más la duración), esté publicado o no. */
const yaPaso = (w: AdminWebinar, ahora: number) => Date.parse(w.inicio) + w.duracion * 60_000 <= ahora;

export function WebinarsPage() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<AdminWebinarList>("/admin/webinars");
  const taken = [...(data?.nuevos ?? []), ...(data?.historial ?? [])].map((w) => w.slug);
  const ejemplo = !!data?.historial.length;
  /* Pestañas Próximos / Pasados y filtro por publicación (09/12/2026). Las filas de ejemplo del historial cuentan como
     publicadas. Los pasados van del más reciente al más antiguo. */
  const [pestana, setPestana] = useState<Pestana>("proximos");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const ahora = Date.now();
  const deLaPestana = (p: Pestana) => ({
    nuevos: (data?.nuevos ?? []).filter((w) => (p === "pasados") === yaPaso(w, ahora)),
    historial: (data?.historial ?? []).filter((w) => (p === "pasados") === (w.estado === "Concluido")),
  });
  const total = (p: Pestana) => {
    const x = deLaPestana(p);
    return x.nuevos.length + x.historial.length;
  };
  const vista = deLaPestana(pestana);
  const nuevos = vista.nuevos
    .filter((w) => filtro === "todos" || (filtro === "publicados") === w.publicado)
    .sort((a, b) => (pestana === "pasados" ? -1 : 1) * (Date.parse(a.inicio) - Date.parse(b.inicio)));
  const historial = filtro === "borradores" ? [] : vista.historial;
  return (
    <>
      <MainHead
        title="Webinars"
        sub={ejemplo ? "Registro y asistencia de cada transmisión · cifras de ejemplo" : "Registro y asistencia de cada transmisión"}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!data}
            onClick={() =>
              data && openModal({ title: "Nuevo webinar", content: <WebinarForm taken={taken} landingBase={data.landingBase} /> })
            }
          >
            <Icon name="plus" /> {t("Nuevo webinar")}
          </button>
        }
      />
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <div className="wb-filtros">
          <div role="tablist" aria-label={t("Webinars")} className="wb-filtros-g">
            {PESTANAS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={pestana === k}
                className={pestana === k ? "chip-t on" : "chip-t"}
                onClick={() => setPestana(k)}
              >
                {t(label)} <b>{total(k)}</b>
              </button>
            ))}
          </div>
          <div role="group" aria-label={t("Filtrar por publicación")} className="wb-filtros-g">
            {FILTROS.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filtro === k} className={filtro === k ? "chip-t on" : "chip-t"} onClick={() => setFiltro(k)}>
                {t(label)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {data ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">{t("Webinar")}</th>
                <th scope="col">{t("Fecha")}</th>
                <th scope="col">{t("Estado")}</th>
                <th scope="col">{t("Registrados")}</th>
                <th scope="col">{t("Asistentes")}</th>
                <th scope="col">
                  <span className="sr">{t("Acciones")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {nuevos.map((w) => (
                <tr key={w.slug}>
                  <td>
                    <b style={{ color: "var(--web-navy)" }}>{w.titulo}</b>
                    {w.subtitulo ? <small style={{ display: "block", color: "var(--muted)" }}>{w.subtitulo}</small> : null}
                    <small style={{ display: "block", color: "var(--muted)" }}>{`${w.grado} ${w.ponente}`}</small>
                  </td>
                  <td>
                    {w.fecha}
                    <small style={{ display: "block", color: "var(--muted)" }}>
                      {w.hora} {t("Hrs")}
                    </small>
                  </td>
                  <td>
                    <StateTag cls={ESTADO[w.estado][1]}>{t(ESTADO[w.estado][0])}</StateTag>
                  </td>
                  <td>{w.registrados}</td>
                  <td>{w.asistentes === null ? "—" : w.asistentes}</td>
                  <td className="nowrap">
                    <Acciones w={w} data={data} />
                  </td>
                </tr>
              ))}
              {historial.map((w) => (
                <tr key={w.slug}>
                  <td>
                    <b style={{ color: "var(--web-navy)" }}>{w.titulo}</b>
                  </td>
                  <td>{w.fecha}</td>
                  <td>
                    <StateTag cls={w.estado === "Próximo" ? "st-rev" : "st-ok"}>{t(w.estado)}</StateTag>
                  </td>
                  <td>{w.registrados}</td>
                  <td>{w.asistentes === null ? "—" : w.asistentes}</td>
                  <td className="nowrap">
                    {w.slug === "proximo" ? (
                      <>
                        <Link className="mini" to="/webinar/proximo">
                          <Icon name="eye" /> {t("Ver landing")}
                        </Link>{" "}
                      </>
                    ) : null}
                    {/* Cada fila del historial tiene slug estable (datos semilla); los asistentes se piden por slug. */}
                    {w.asistentes !== null ? (
                      <button type="button" className="mini" onClick={() => openModal({ title: `Asistentes · ${w.titulo}`, content: <Attendees row={w} />, size: "sm" })}>
                        <Icon name="users" /> {t("Ver asistentes")}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {!data.nuevos.length && !data.historial.length ? (
                <EmptyRow cols={6}>{t("Todavía no hay webinars. Crea el primero con Nuevo webinar.")}</EmptyRow>
              ) : !nuevos.length && !historial.length ? (
                <EmptyRow cols={6}>{t("No hay webinars con este filtro.")}</EmptyRow>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
      <Notice style={{ marginTop: 16 }}>
        {t("Los webinars se transmiten en Facebook Live: los médicos se registran con su cuenta en la landing y ahí ven la liga de la transmisión. Al concluir, pega el enlace de YouTube de la grabación para que aparezca en Grabaciones de la Academia.")}
      </Notice>
    </>
  );
}

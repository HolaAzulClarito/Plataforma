/* Webinars (adminWebinars, APP.webinarNew/webinarSave, APP.webinarStream, APP.attendees).
   Alta y edición en página propia (WebinarEditor.tsx); por fila: landing, editar, publicar o despublicar, registrados,
   constancia (plantilla horizontal y vertical, 10/12/2026; los datos para el ponente siguen en el editor) y borrar (solo
   sin registrados). Con sesión real los webinars viven en Supabase. Los eventos se transmiten en
   Facebook Live: la liga se manda a los inscritos y la ven en la landing al registrarse; las grabaciones van en YouTube
   (aclaración del 09/12/2026). */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import {
  csvDocument,
  type AdminWebinar,
  type AdminWebinarList,
  type EstadoWebinar,
  type WebinarHistoryRow,
  type WebinarRegistradoDatos,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus, Notice } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiGet, apiPatch } from "../../lib/api";
import { downloadText } from "../../lib/download";
import { closeModal, openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { confirmAction, copyText, EmptyRow, StateTag, useAction, useAdminApi } from "./common";
import { rutaConstanciaRef } from "./constancias/ConstanciaRef";
import { MainHead } from "./Shell";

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

/* Lista de nombres (asistentes del historial de ejemplo o registrados) con exportación a CSV.
   datos: ruta con nombre, correo, teléfono y país; si viene, el CSV lleva esas columnas (registrados, K-22). */
function NameList({ path, file, empty, note, datos }: { path: string; file: string; empty: string; note: string; datos?: string }) {
  const t = useT();
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    apiGet<string[]>(path).then(setList, (e: Error) => setError(e.message));
  }, [path]);
  useEffect(load, [load]);
  const exportList = async () => {
    if (!list) return;
    /* csvDocument escapa comillas y neutraliza fórmulas (=, +, -, @) para Excel. */
    if (datos) {
      try {
        const filas = await apiGet<WebinarRegistradoDatos[]>(datos);
        const encabezado = [t("Nombre"), t("Correo"), t("Teléfono"), t("País")];
        downloadText(file, csvDocument([encabezado, ...filas.map((r) => [r.nombre, r.correo ?? "", r.telefono ?? "", r.pais ?? ""])]), "text/csv;charset=utf-8");
      } catch (e) {
        toast(e instanceof Error ? e.message : "No se pudo descargar la lista");
        return;
      }
    } else downloadText(file, csvDocument([["Nombre"], ...list.map((n) => [n])]), "text/csv;charset=utf-8");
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
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 14 }} onClick={() => void exportList()}>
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
  return (
    <NameList
      path={`/admin/webinars/${w.slug}/registrados`}
      datos={`/admin/webinars/${w.slug}/registrados/datos`}
      file={`registrados-${w.slug}.csv`}
      empty="Todavía no hay médicos registrados."
      note="Registrado desde el sitio"
    />
  );
}

function IngresosDirecto({ w }: { w: AdminWebinar }) {
  return <NameList path={`/admin/webinars/${w.slug}/asistentes`} file={`directo-${w.slug}.csv`} empty="Todavía nadie ha entrado al directo." note="Entró a la transmisión en Facebook" />;
}

export const openRegistrados = (w: AdminWebinar) => openModal({ title: `Registrados · ${w.titulo}`, content: <Registrados w={w} />, size: "sm" });
export const openIngresosDirecto = (w: AdminWebinar) => openModal({ title: `Ingresos al directo · ${w.titulo}`, content: <IngresosDirecto w={w} />, size: "sm" });

/* Alta y edición en página propia, con el diseño del editor de productos (WebinarEditor.tsx, 09/12/2026). */
export const webinarsHref = "/admin/webinars";
export const webinarNewHref = "/admin/webinars/nuevo";
export const webinarEditHref = (slug: string) => `/admin/webinars/editar/${encodeURIComponent(slug)}`;

/* Acciones de un webinar creado por el equipo. */
function Acciones({ w }: { w: AdminWebinar }) {
  const t = useT();
  const { busy, run } = useAction();
  const cambiarPublicado = () =>
    run(() => apiPatch<AdminWebinar>(`/admin/webinars/${w.slug}/publicado`, { publicado: !w.publicado }), w.publicado ? "Webinar despublicado" : "Webinar publicado");
  /* QA 24/12/2026: despublicar un webinar con registrados lo quita de su panel; se confirma antes. */
  const publicar = () =>
    w.publicado && w.registrados > 0
      ? confirmAction({
          title: "Despublicar webinar",
          message: t("«{w}» tiene {n} médicos registrados. Deja de verse en el sitio y en su panel.").replace("{w}", w.titulo).replace("{n}", String(w.registrados)),
          confirm: "Despublicar",
          tone: "danger",
          onConfirm: cambiarPublicado,
        })
      : void cambiarPublicado();
  const borrar = () =>
    confirmAction({
      title: "Borrar webinar",
      message: t("Se borra el webinar y su flyer. Esta acción no se puede deshacer."),
      confirm: "Borrar",
      tone: "danger",
      onConfirm: () => run(() => apiDelete(`/admin/webinars/${w.slug}`), "Webinar borrado"),
    });
  return (
    <>
      <Link className="mini" to={`/webinar/${w.slug}`}>
        <Icon name="eye" /> {t("Ver landing")}
      </Link>{" "}
      <Link className="mini" to={webinarEditHref(w.slug)}>
        <Icon name="pencil" /> {t("Editar")}
      </Link>{" "}
      <button type="button" className="mini" onClick={publicar} disabled={busy}>
        <Icon name={w.publicado ? "x" : "send"} /> {t(w.publicado ? "Despublicar" : "Publicar")}
      </button>{" "}
      <button type="button" className="mini" onClick={() => openRegistrados(w)}>
        <Icon name="users" /> {t("Registrados")}
      </button>{" "}
      {w.modo === "facebook" ? (
        <>
          <button type="button" className="mini" onClick={() => openIngresosDirecto(w)}>
            <Icon name="circle-play" /> {t("Directo")}
          </button>{" "}
        </>
      ) : null}
      <Link className="mini" to={rutaConstanciaRef("webinars", w.slug)} aria-label={`${t("Constancia")} · ${w.titulo}`}>
        <Icon name="award" /> {t("Constancia")}
      </Link>{" "}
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
  const ejemplo = !!data?.historial.length;
  /* Pestañas Próximos / Pasados y filtro por publicación (09/12/2026). Las filas de ejemplo del historial cuentan como
     publicadas. Los pasados van del más reciente al más antiguo. */
  const [pestana, setPestana] = useState<Pestana>("proximos");
  const [filtroElegido, setFiltro] = useState<Filtro>("todos");
  const filtro: Filtro = pestana === "proximos" ? filtroElegido : "todos";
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
          <Link className="btn btn-primary btn-sm" to={webinarNewHref}>
            <Icon name="plus" /> {t("Nuevo webinar")}
          </Link>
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
          {/* Publicados / Borradores solo en Próximos: los pasados ya no se publican ni se despublican (10/12/2026). */}
          {pestana === "proximos" ? (
            <div role="group" aria-label={t("Filtrar por publicación")} className="wb-filtros-g">
              {FILTROS.map(([k, label]) => (
                <button key={k} type="button" aria-pressed={filtro === k} className={filtro === k ? "chip-t on" : "chip-t"} onClick={() => setFiltro(k)}>
                  {t(label)}
                </button>
              ))}
            </div>
          ) : null}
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
                    <Link to={webinarEditHref(w.slug)} style={{ color: "var(--web-navy)" }}>
                      <b>{w.titulo}</b>
                    </Link>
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
                    <Acciones w={w} />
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
    </>
  );
}

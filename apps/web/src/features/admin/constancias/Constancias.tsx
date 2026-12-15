/* Constancias del administrador (decisión del 10/12/2026). Rutas: /admin/constancias/:grupo/:vista
   (grupo: cursos | webinars; vista: emitidas | disenos). Las constancias se emiten solas, por las reglas (registro a un
   webinar concluido, curso aprobado): aquí se consultan y se descargan, y se manejan sus diseños. No se emiten ni se
   revocan a mano. */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { CONSTANCIAS_POR_PAGINA, type ConstanciasAdminPagina, type GrupoConstancias, type OpcionConstancia } from "@kiron/shared";
import { Icon, type IconName } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useI18n, useT } from "../../../i18n";
import { cx } from "../../../lib/cx";
import { downloadCertificate } from "../../academia/print";
import { EmptyRow, FilterSelect, qs, SearchBox, useAdminApi } from "../common";
import { MainHead } from "../Shell";
import { Disenos } from "./Disenos";

export type VistaConstancias = "emitidas" | "disenos";

const GRUPOS: ReadonlyArray<readonly [GrupoConstancias, IconName, string]> = [
  ["cursos", "graduation-cap", "Cursos y diplomados"],
  ["webinars", "video", "Webinars"],
];
const VISTAS: ReadonlyArray<readonly [VistaConstancias, IconName, string]> = [
  ["emitidas", "award", "Emitidas"],
  ["disenos", "layers", "Diseños"],
];
const TIPO = { curso: "Curso", diplomado: "Diplomado", webinar: "Webinar" } as const;
const num = (n: number) => n.toLocaleString("es-MX");

export const rutaConstancias = (g: GrupoConstancias, v: VistaConstancias = "emitidas") => `/admin/constancias/${g}${v === "disenos" ? "/disenos" : ""}`;

/* /admin/constancias[/grupo[/disenos]] -> grupo y vista. */
export const leerRutaConstancias = (parts: string[]): { grupo: GrupoConstancias; vista: VistaConstancias } => ({
  grupo: parts[1] === "webinars" ? "webinars" : "cursos",
  vista: parts[2] === "disenos" ? "disenos" : "emitidas",
});

function Emitidas({ grupo }: { grupo: GrupoConstancias }) {
  const t = useT();
  const { lang } = useI18n();
  const [buscar, setBuscar] = useState("");
  const [ref, setRef] = useState("");
  const [pagina, setPagina] = useState(1);
  const opciones = useAdminApi<OpcionConstancia[]>(`/admin/constancias/${grupo}/opciones`);
  const { data, loading, error, refetch } = useAdminApi<ConstanciasAdminPagina>(
    `/admin/constancias/${grupo}` + qs({ buscar, ref, pagina: pagina > 1 ? String(pagina) : "" }),
  );
  const filas = data?.filas ?? [];
  const total = data?.total ?? 0;
  const porPagina = data?.porPagina || CONSTANCIAS_POR_PAGINA;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const desde = (pagina - 1) * porPagina;
  const filtrar = (f: () => void) => {
    f();
    setPagina(1);
  };
  const ir = (p: number) => {
    setPagina(p);
    document.getElementById("admin-main")?.scrollTo?.({ top: 0 });
  };
  const conEmitidas = (opciones.data ?? []).filter((x) => x.emitidas > 0);
  const webinars = grupo === "webinars";
  return (
    <>
      <div className="tool-row">
        <FilterSelect
          id="csRef"
          label={webinars ? "Webinar" : "Curso o diplomado"}
          value={ref}
          options={[["", webinars ? "Todos los webinars" : "Todos los cursos y diplomados"], ...conEmitidas.map((x) => [x.ref, `${x.titulo} · ${num(x.emitidas)}`] as const)]}
          translate={(v) => v === ""}
          onChange={(v) => filtrar(() => setRef(v))}
        />
        <span className="grow" />
        <SearchBox value={buscar} placeholder="Nombre, correo o folio" onSearch={(q) => filtrar(() => setBuscar(q))} loading={loading && Boolean(data)} />
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Titular")}</th>
              <th scope="col">{t(webinars ? "Webinar" : "Curso o diplomado")}</th>
              <th scope="col">{t("Fecha")}</th>
              <th scope="col">{t("Folio")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.folio}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{c.nombre ?? t("Sin nombre en el perfil")}</b>
                  {c.correo ? <small className="cs-sub">{c.correo}</small> : null}
                </td>
                <td>
                  {c.titulo}
                  {webinars ? null : <small className="cs-sub">{t(TIPO[c.tipo])}</small>}
                </td>
                <td className="nowrap">{c.fecha}</td>
                <td className="nowrap cs-folio">{c.folio}</td>
                <td className="nowrap">
                  <button
                    type="button"
                    className="mini"
                    disabled={!c.nombre}
                    title={c.nombre ? undefined : t("El titular no tiene nombre en su perfil: se descarga cuando lo complete.")}
                    onClick={() => void downloadCertificate(c.folio, t, lang, "/api/admin/constancias/folio")}
                    aria-label={`${t("Descargar")} · ${c.folio}`}
                  >
                    <Icon name="download" /> {t("Descargar")}
                  </button>{" "}
                  <Link className="mini" to={`/verificar/${encodeURIComponent(c.folio)}`} target="_blank" rel="noopener" aria-label={`${t("Verificar")} · ${c.folio}`}>
                    <Icon name="shield-check" /> {t("Verificar")}
                  </Link>
                </td>
              </tr>
            ))}
            {data && !filas.length ? (
              <EmptyRow cols={5}>{t(buscar || ref ? "No hay constancias con esa búsqueda." : webinars ? "Todavía no hay constancias de webinars." : "Todavía no hay constancias de cursos.")}</EmptyRow>
            ) : null}
          </tbody>
        </table>
      </div>
      {data && total ? (
        <nav className="usr-pag" aria-label={t("Páginas de constancias")}>
          <span>
            {t("Mostrando {a}–{b} de {total}")
              .replace("{a}", num(desde + 1))
              .replace("{b}", num(desde + filas.length))
              .replace("{total}", num(total))}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pagina <= 1 || loading} onClick={() => ir(pagina - 1)}>
            <Icon name="chevron-left" /> {t("Anterior")}
          </button>
          <span className="usr-pg-n">{t("Página {n} de {total}").replace("{n}", num(pagina)).replace("{total}", num(paginas))}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pagina >= paginas || loading} onClick={() => ir(pagina + 1)}>
            {t("Siguiente")} <Icon name="chevron-right" />
          </button>
        </nav>
      ) : null}
    </>
  );
}

export function ConstanciasPage({ grupo, vista }: { grupo: GrupoConstancias; vista: VistaConstancias }) {
  const t = useT();
  const navigate = useNavigate();
  /* Al cambiar de grupo o vista se vuelve arriba. */
  const clave = `${grupo}/${vista}`;
  useEffect(() => {
    document.getElementById("admin-main")?.scrollTo?.({ top: 0 });
  }, [clave]);
  const aviso = useMemo(
    () =>
      grupo === "webinars"
        ? "Se emiten solas: toda persona registrada recibe la suya al día siguiente del webinar, a las 8:00 a.m. Aquí no se emiten ni se revocan."
        : "Se emiten solas al aprobar el curso o diplomado. Aquí no se emiten ni se revocan.",
    [grupo],
  );
  return (
    <>
      <MainHead title="Constancias" sub="Consulta las emitidas y maneja sus diseños" />
      <nav className="atabs" aria-label={t("Tipo de constancia")}>
        {GRUPOS.map(([g, ic, label]) => (
          <Link key={g} to={rutaConstancias(g, vista)} className={cx(grupo === g && "on")} aria-current={grupo === g ? "page" : undefined}>
            <Icon name={ic} />
            <span>{t(label)}</span>
          </Link>
        ))}
      </nav>
      <div className="cs-head">
        <div className="seg seg-sm" role="group" aria-label={t("Vista")}>
          {VISTAS.map(([v, ic, label]) => (
            <button key={v} type="button" className={cx(vista === v && "on")} aria-pressed={vista === v} onClick={() => navigate(rutaConstancias(grupo, v))}>
              <Icon name={ic} /> {t(label)}
            </button>
          ))}
        </div>
        <Notice icon="shield-check" className="cs-aviso">
          {t(aviso)}
        </Notice>
      </div>
      {vista === "disenos" ? <Disenos key={grupo} grupo={grupo} /> : <Emitidas key={grupo} grupo={grupo} />}
    </>
  );
}

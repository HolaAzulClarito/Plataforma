/* Constancia de un webinar o de un curso (decisión del 10/12/2026). Se abre desde la fila del webinar o del curso:
   /admin/constancias/:grupo/de/:ref. Dos versiones, cada una con su plantilla y su espacio del nombre (posición, ancho,
   tamaño, grosor y color):
   - La de por defecto: con ella se emiten las constancias. Va en la pestaña de su orientación real (16/12/2026: las de los
     webinars migrados son verticales) y la página abre en esa pestaña. Sin plantilla abre en Vertical (21/12/2026) y el
     médico ve "Constancia aún no disponible" hasta que se suba una.
   - Vertical alterna, opcional (solo si la de por defecto es horizontal): el médico la puede elegir al descargar.
   Cada plantilla es un diseño normal: también aparece en Constancias > Diseños. */
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { orientacionDe, type ConstanciaDeRef, type DisenoConstancia, type GrupoConstancias, type OrientacionDiseno } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiDelete, apiPost } from "../../../lib/api";
import { cx } from "../../../lib/cx";
import { toast } from "../../../state/toasts";
import { confirmAction, useAction, useAdminApi } from "../common";
import { EditorCaja, prepararImagen } from "./Disenos";

export const rutaConstanciaRef = (g: GrupoConstancias, ref: string) => `/admin/constancias/${g}/de/${encodeURIComponent(ref)}`;

const num = (n: number) => n.toLocaleString("es-MX");
const ORIENTACIONES: ReadonlyArray<readonly [OrientacionDiseno, string]> = [
  ["horizontal", "Horizontal"],
  ["vertical", "Vertical"],
];
/* En los webinars la constancia es vertical: esa pestaña va primero (16/12/2026). */
const ORIENTACIONES_WEBINAR = [...ORIENTACIONES].reverse();

/* Elegir la imagen de la plantilla: se revisa la orientación antes de subirla. reemplaza = constancias emitidas que tomarán
   la plantilla horizontal nueva (decisión del 11/12/2026): si hay, se pide confirmar antes de subirla. */
function ElegirPlantilla({
  grupo,
  refCurso,
  orientacion,
  reemplaza = 0,
  children,
  className,
}: {
  grupo: GrupoConstancias;
  refCurso: string;
  orientacion: OrientacionDiseno;
  reemplaza?: number;
  children: ReactNode;
  className: string;
}) {
  const t = useT();
  const { busy, run } = useAction();
  const subir = async (f: File) => {
    const img = await prepararImagen(f);
    if (!img) return;
    if (orientacionDe(img.ancho, img.alto) !== orientacion) {
      toast(orientacion === "horizontal" ? "La plantilla horizontal debe ser más ancha que alta" : "La plantilla vertical debe ser más alta que ancha");
      return;
    }
    const cargar = () =>
      run(
        () => apiPost<ConstanciaDeRef>(`/admin/constancias/${grupo}/de/${encodeURIComponent(refCurso)}/${orientacion}`, img),
        (r) =>
          r.actualizadas
            ? t("Plantilla cambiada · {n} constancias emitidas ya usan la nueva").replace("{n}", num(r.actualizadas))
            : "Plantilla cargada. Acomoda el nombre y guarda.",
      );
    if (!reemplaza) return void (await cargar());
    confirmAction({
      title: "Cambiar plantilla",
      message: t("Las {n} constancias ya emitidas también cambiarán a la nueva plantilla. Folio, nombre y fecha no cambian.").replace("{n}", num(reemplaza)),
      confirm: "Cambiar plantilla",
      tone: "danger",
      onConfirm: cargar,
    });
  };
  return (
    <label className={cx(className, busy && "busy")} aria-busy={busy}>
      {children}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr"
        disabled={busy}
        aria-label={t(orientacion === "horizontal" ? "Elegir la plantilla horizontal" : "Elegir la plantilla vertical")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void subir(f);
        }}
      />
    </label>
  );
}

function SinPlantilla({ data, orientacion }: { data: ConstanciaDeRef; orientacion: OrientacionDiseno }) {
  const t = useT();
  const horizontal = orientacion === "horizontal";
  /* Una horizontal que entra sobre una vertical de por defecto pasa a ser la de por defecto: cambia las ya emitidas. */
  const sobreVertical = horizontal && data.porDefecto === "vertical" && !!data.vertical;
  /* Sin ninguna plantilla: la primera que se suba (vertical u horizontal) es con la que se emiten. */
  const ninguna = !data.horizontal && !data.vertical;
  return (
    <div className="cr-vacio">
      <ElegirPlantilla grupo={data.grupo} refCurso={data.ref} orientacion={orientacion} reemplaza={sobreVertical ? data.emitidas : 0} className="ce-drop">
        <Icon name={horizontal ? "rectangle-horizontal" : "rectangle-vertical"} />
        <b>{t(horizontal ? "Sube la plantilla horizontal" : "Sube la plantilla vertical")}</b>
        <small>{t("JPG, PNG o WebP sin el nombre del titular. Si pesa más de 1 MB, se reduce al subirla.")}</small>
      </ElegirPlantilla>
      <p className="ce-hint">
        <Icon name="info" />{" "}
        {t(
          ninguna
            ? horizontal
              ? "Si la constancia va en horizontal, súbela aquí: con ella se emiten las constancias."
              : "Sin plantilla, el médico ve «Constancia aún no disponible». Súbela para que pueda descargarla."
            : sobreVertical
              ? "Opcional. Si la subes, las constancias se emiten en horizontal y la vertical queda como opción al descargar."
              : "Opcional. Si la subes, el médico puede elegir descargar su constancia en vertical.",
        )}
      </p>
    </div>
  );
}

function ConPlantilla({ data, d, orientacion }: { data: ConstanciaDeRef; d: DisenoConstancia; orientacion: OrientacionDiseno }) {
  const t = useT();
  const { busy, run } = useAction();
  const otros = d.usos.filter((u) => u.ref !== data.ref).length;
  const webinars = data.grupo === "webinars";
  const esDefecto = orientacion === data.porDefecto;
  const quitar = () =>
    confirmAction({
      title: "Quitar versión vertical",
      message: t("El médico volverá a descargar solo la versión horizontal. La plantilla se queda en Diseños."),
      confirm: "Quitar",
      tone: "danger",
      onConfirm: () => run(() => apiDelete<ConstanciaDeRef>(`/admin/constancias/${data.grupo}/de/${encodeURIComponent(data.ref)}/vertical`), "Versión vertical quitada"),
    });
  return (
    <>
      {otros ? (
        <Notice style={{ marginBottom: 14 }}>
          {t(webinars ? "Esta plantilla también la usan {n} webinars más: los cambios se ven en todos." : "Esta plantilla también la usan {n} cursos más: los cambios se ven en todos.").replace("{n}", num(otros))}
        </Notice>
      ) : null}
      <EditorCaja
        key={d.clave}
        d={d}
        conNombre={false}
        extra={
          <div className="cr-plantilla">
            <ElegirPlantilla
              grupo={data.grupo}
              refCurso={data.ref}
              orientacion={orientacion}
              reemplaza={esDefecto ? data.emitidas : 0}
              className="btn btn-ghost btn-sm"
            >
              <Icon name="upload" /> {t("Cambiar plantilla")}
            </ElegirPlantilla>
            {!esDefecto ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={quitar} disabled={busy}>
                <Icon name="x" /> {t("Quitar versión vertical")}
              </button>
            ) : null}
            <p className="ce-hint">
              <Icon name="info" />{" "}
              {t(
                esDefecto
                  ? "Con esta plantilla se emiten las constancias. Al cambiarla, también cambia en las ya emitidas, con el mismo espacio del nombre."
                  : "La versión vertical se dibuja con la plantilla vigente: al cambiarla, también cambia para las constancias ya emitidas.",
              )}
            </p>
          </div>
        }
      />
    </>
  );
}

export function ConstanciaRefPage({ grupo, refCurso }: { grupo: GrupoConstancias; refCurso: string }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<ConstanciaDeRef>(`/admin/constancias/${grupo}/de/${encodeURIComponent(refCurso)}`);
  /* Abre en la pestaña de la plantilla con la que se emiten (la de los webinars migrados es vertical). */
  const [elegida, setOrientacion] = useState<OrientacionDiseno | null>(null);
  const orientacion = elegida ?? data?.porDefecto ?? "vertical";
  const webinars = grupo === "webinars";
  const d = data ? data[orientacion] : null;
  return (
    <>
      <div className="main-head dz-ed-head">
        <div>
          <Link className="mini" to={webinars ? "/admin/webinars" : "/admin/academia/cursos"}>
            <Icon name="arrow-left" /> {t(webinars ? "Webinars" : "Cursos")}
          </Link>
          <h2>{t("Constancia")}</h2>
          <p>
            {data ? data.titulo : "—"}
            {data ? ` · ${t("{n} emitidas").replace("{n}", num(data.emitidas))}` : ""}
          </p>
        </div>
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? (
        <>
          <div className="pn-pildoras" role="tablist" aria-label={t("Orientación de la constancia")}>
            {(webinars ? ORIENTACIONES_WEBINAR : ORIENTACIONES).map(([o, label]) => (
              <button key={o} type="button" role="tab" aria-selected={orientacion === o} className={cx("chip-t", orientacion === o && "on")} onClick={() => setOrientacion(o)}>
                <Icon name={o === "horizontal" ? "rectangle-horizontal" : "rectangle-vertical"} /> {t(label)}
                {o === data.porDefecto ? <small className="cr-tag">{t("por defecto")}</small> : null}
                <small className="cr-tag">{t(data[o] ? "lista" : "sin plantilla")}</small>
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={t(orientacion === "horizontal" ? "Horizontal" : "Vertical")}>
            {d ? <ConPlantilla key={`${orientacion}:${d.clave}`} data={data} d={d} orientacion={orientacion} /> : <SinPlantilla data={data} orientacion={orientacion} />}
          </div>
        </>
      ) : null}
    </>
  );
}

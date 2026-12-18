/* Pestaña Ajustes: ajustes globales de la academia (gs() y APP.gsSet). Aplican a todos los cursos por igual. */
import type { AcademySettings, SettingsUpdateRequest } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPatch } from "../../../lib/api";
import { Switch, useAction, useAdminApi } from "../common";

type BoolKey = { [K in keyof AcademySettings]: AcademySettings[K] extends boolean ? K : never }[keyof AcademySettings];

/* Ajustes que se guardan pero el servidor todavía no aplica: se muestran deshabilitados como "Próximamente". */
const SOON: ReadonlySet<BoolKey> = new Set<BoolKey>(["expira"]);

const SWITCHES: Array<[BoolKey, string, string]> = [
  ["enfoque", "Modo enfoque", "Oculta el menú y el pie de página mientras el alumno toma la lección."],
  ["marcarVisto", "Permitir marcar «Lección completa»", "El alumno puede marcar una lección como completada manualmente para avanzar en el curso sin esperar a que el video llegue al 100 %."],
  ["resumen", "Resumen del contenido", "Muestra el temario resumido en la página del curso antes de inscribirse."],
  ["adminSinInsc", "Acceso de administradores sin inscripción", "El equipo puede recorrer cualquier curso sin inscribirse. No se guarda avance."],
  ["login", "Ver cursos solo con sesión iniciada", "Si está activo, el temario y los detalles del curso se ven solo con cuenta."],
  ["expira", "Expiración de la inscripción", "Si está activo, la inscripción vence en la fecha límite del grupo al que pertenece el alumno."],
  ["ocultar", "Ocultar al alumno el detalle de sus intentos", "El alumno ve solo su calificación final, nunca qué preguntas acertó o falló ni las respuestas correctas."],
];

export function AjustesTab() {
  const t = useT();
  const { data: G, loading, error, refetch } = useAdminApi<AcademySettings>("/admin/academia/ajustes");
  const { busy, run } = useAction();
  const set = (k: BoolKey, v: boolean) => {
    const body: SettingsUpdateRequest = { [k]: v };
    void run(() => apiPatch<AcademySettings>("/admin/academia/ajustes", body), "Ajuste guardado para todos los cursos");
  };
  return (
    <>
      <Notice style={{ marginBottom: 18 }}>{t("Estos ajustes aplican a todos los cursos por igual. No hay configuración por curso.")}</Notice>
      <ApiStatus loading={loading && !G} error={error} onRetry={refetch} />
      {G ? (
        <div className="panel set-list">
          <div className="set-row">
            <div>
              <b>{t("Modo de finalización")}</b>
              <small>
                {t(
                  "Siempre estricto. El certificado se emite solo si el alumno vio todas las lecciones al 100 % y aprobó el examen final. Si termina las lecciones y reprueba el examen, no hay certificado.",
                )}
              </small>
            </div>
            <span className="badge badge-ok">
              <Icon name="lock" /> {t("Estricto")}
            </span>
          </div>
          <div className="set-row">
            <div>
              <b>{t("Avance de lección")}</b>
              <small>{t("La lección se completa al reproducir el 100 % del video o cuando el alumno marca la casilla «Visto». Las lecciones sin video aparecen como «Grabación disponible próximamente».")}</small>
              {/* El porcentaje configurable (ajuste "pct") se guarda pero el servidor siempre exige 100 %. */}
              <small>{t("Porcentaje configurable: Próximamente. Hoy siempre es 100 %.")}</small>
            </div>
            <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <span className="badge badge-ok">
                <Icon name="lock" /> {t("100 % del video")}
              </span>
              <span className="badge badge-soft">{t("Próximamente")}</span>
            </span>
          </div>
          {SWITCHES.map(([k, title, desc]) => {
            const soon = SOON.has(k);
            return (
              <div className="set-row" key={k}>
                <div>
                  <b id={`gs-${k}`}>
                    {t(title)} {soon ? <span className="badge badge-soft">{t("Próximamente")}</span> : null}
                  </b>
                  <small>{t(desc)}</small>
                  {soon ? <small>{t("Próximamente: el servidor todavía no aplica este ajuste.")}</small> : null}
                </div>
                <Switch on={soon ? false : G[k]} label={title} onToggle={() => set(k, !G[k])} disabled={busy || soon} />
              </div>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

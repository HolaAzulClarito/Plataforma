/* Pestaña Automatizaciones (APP.autoToggle, APP.autoPreview) + seguimiento de activación y recordatorios (K-12). */
import { isoToMx, type ActivationRecord, type ActivationReminderResult, type Automation, type AutomationList, type AutomationUpdateRequest } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { ApiStatus, Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPatch, apiPost } from "../../../lib/api";
import { cx } from "../../../lib/cx";
import { openModal } from "../../../state/modal";
import { confirmAction, EmptyRow, StateTag, Switch, useAction, useAdminApi } from "../common";

const DIAS_OPCIONES = [1, 3, 5, 7] as const;

const formatTrigger = (a: Automation): string => (a.dias !== undefined ? a.disparador.replace("{dias}", String(a.dias)) : a.disparador);

function Preview({ a }: { a: Automation }) {
  const t = useT();
  return (
    <div className="modal-b">
      <p style={{ color: "var(--muted)", marginBottom: 12 }}>{t(formatTrigger(a))}</p>
      <div className="mail-prev">
        <small>
          {t("Asunto")}: {t(a.nombre)} · {t("Academia Kirón")}
        </small>
        <p>{t(a.mensaje)}</p>
      </div>
      <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 12 }}>{t("Los campos entre llaves se llenan con los datos de cada alumno.")}</p>
    </div>
  );
}

function AutoCard({ a, onRunReminders, enviando }: { a: Automation; onRunReminders?: () => void; enviando?: boolean }) {
  const t = useT();
  const { busy, run } = useAction();
  const toggle = (k: "activa" | "correo" | "panel") => run(() => apiPatch<Automation>(`/admin/academia/automatizaciones/${a.id}`, { [k]: !a[k] }));
  const setDias = (dias: number) =>
    run(() => apiPatch<Automation>(`/admin/academia/automatizaciones/${a.id}`, { dias } satisfies AutomationUpdateRequest), "Plazo actualizado");
  return (
    <div className={cx("panel auto", !a.activa && "off")}>
      <div className="auto-h">
        <div>
          <b>{t(a.nombre)}</b>
          <small>{t(formatTrigger(a))}</small>
        </div>
        <Switch on={a.activa} label={`Activar · ${a.nombre}`} onToggle={() => toggle("activa")} disabled={busy} />
      </div>
      <div className="auto-f">
        <button type="button" className={cx("chip-t", a.correo && "on")} aria-pressed={a.correo} disabled={busy} onClick={() => toggle("correo")}>
          <Icon name="mail" /> {t("Correo")}
        </button>
        <button type="button" className={cx("chip-t", a.panel && "on")} aria-pressed={a.panel} disabled={busy} onClick={() => toggle("panel")}>
          <Icon name="bell" /> {t("Aviso en el panel")}
        </button>
        {a.dias !== undefined ? (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)" }}>
            <span>{t("Plazo")}</span>
            <select
              className="input"
              aria-label={t("Plazo en días")}
              value={String(a.dias)}
              disabled={busy}
              onChange={(e) => void setDias(Number(e.target.value))}
              style={{ width: "auto", padding: "4px 8px", minHeight: 32 }}
            >
              {DIAS_OPCIONES.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? t("1 día") : t(`${d} días`)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <span className="grow" />
        {onRunReminders ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || enviando || !a.activa || !a.correo} onClick={onRunReminders}>
            <Icon name="send" /> {t("Enviar recordatorios pendientes")}
          </button>
        ) : null}
        <button type="button" className="mini" onClick={() => openModal({ title: a.nombre, content: <Preview a={a} />, size: "sm" })} aria-label={`${t("Ver mensaje")} · ${t(a.nombre)}`}>
          <Icon name="eye" /> {t("Ver mensaje")}
        </button>
      </div>
    </div>
  );
}

export function AutomatizacionesTab() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<AutomationList>("/admin/academia/automatizaciones");
  const activations = useAdminApi<ActivationRecord[]>("/admin/academia/activaciones");
  const { busy: enviando, run } = useAction();

  /* QA 24/12/2026: el envío manda correos reales; se confirma y el botón queda deshabilitado mientras corre (antes se
     podía mandar dos veces). */
  const runReminders = () =>
    confirmAction({
      title: "Enviar recordatorios",
      message: t("Se manda el recordatorio de activación por correo a las cuentas pendientes dentro del plazo configurado."),
      confirm: "Enviar recordatorios",
      onConfirm: enviarRecordatorios,
    });
  const enviarRecordatorios = () =>
    run(
      () => apiPost<ActivationReminderResult>("/admin/academia/recordatorios/ejecutar", {}),
      (r) =>
        r.enviados === 0
          ? "No había cuentas pendientes de recordatorio en este plazo."
          : r.enviados === 1
            ? "1 recordatorio de activación enviado."
            : `${r.enviados} recordatorios de activación enviados.`,
    ).then((ok) => {
      if (ok) activations.refetch();
    });

  return (
    <>
      <Notice style={{ marginBottom: 18 }}>
        {t("El recordatorio de activación detecta usuarios asignados por listado que aún no ingresan tras el plazo configurado y deja registro de cada envío.")}
      </Notice>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className="auto-list">{data?.map((a) => <AutoCard key={a.id} a={a} onRunReminders={a.id === 7 ? runReminders : undefined} enviando={enviando} />)}</div>

      <h3 style={{ margin: "28px 0 12px", fontSize: 20 }}>{t("Seguimiento de activaciones")}</h3>
      <ApiStatus loading={activations.loading && !activations.data} error={activations.error} onRetry={activations.refetch} />
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Alumno")}</th>
              <th scope="col">{t("Curso")}</th>
              <th scope="col">{t("Asignado")}</th>
              <th scope="col">{t("Bienvenida")}</th>
              <th scope="col">{t("Recordatorio")}</th>
              <th scope="col">{t("Estado")}</th>
            </tr>
          </thead>
          <tbody>
            {(activations.data ?? []).map((r) => (
              <tr key={r.inscripcionId}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{r.nombre}</b>
                  {r.correo !== r.nombre ? <small style={{ display: "block", color: "var(--muted)" }}>{r.correo}</small> : null}
                </td>
                <td>{r.titulo}</td>
                <td className="nowrap">{isoToMx(r.asignadoEn)}</td>
                <td className="nowrap">{r.bienvenidaEnviadaEn ? isoToMx(r.bienvenidaEnviadaEn) : "—"}</td>
                <td className="nowrap">{r.recordatorioEnviadoEn ? isoToMx(r.recordatorioEnviadoEn) : "—"}</td>
                <td>
                  {r.activadoEn ? (
                    <StateTag cls="st-ok">{t("Activada")}</StateTag>
                  ) : (
                    <StateTag cls="st-rev">{t("Pendiente de activar")}</StateTag>
                  )}
                </td>
              </tr>
            ))}
            {activations.data && !activations.data.length ? <EmptyRow cols={6}>{t("Todavía no hay asignaciones por listado registradas.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

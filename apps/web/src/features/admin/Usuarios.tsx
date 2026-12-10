/* Usuarios (/admin/medicos): cuentas de la plataforma, incluidas las migradas de WordPress. Con sesión real lee Supabase
   (GET /api/admin/usuarios); en demo, los alumnos de ejemplo. El administrador corrige nombre, cédula y nivel, y puede
   mandar el correo para restablecer la contraseña. El rol no se cambia desde aquí. La verificación de cédulas sigue con
   datos de ejemplo y solo se muestra en demo. */
import { useState, type FormEvent } from "react";
import {
  NIVELES_ELEGIBLES,
  type EstadoUsuario,
  type NivelAcademico,
  type UsuarioDetalle,
  type UsuarioFila,
  type UsuariosPagina,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiPatch, apiPost } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { closeModal, openModal } from "../../state/modal";
import { EmptyRow, FilterSelect, qs, SearchBox, StateTag, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";
import { VerifPanel } from "./Tablero";

const NIVEL: Record<NivelAcademico, string> = {
  medico_veterinario: "Médico veterinario",
  estudiante: "Estudiante",
  otro: "Otro",
  sin_dato: "Sin dato",
};

const ESTADOS: Array<[EstadoUsuario, string]> = [
  ["todos", "Todos"],
  ["activos", "Ya entraron"],
  ["sin_acceso", "No han entrado"],
  ["wp_pendiente", "Contraseña de WordPress pendiente"],
  ["perfil_incompleto", "Perfil incompleto"],
  ["admin", "Administradores"],
];

const KPIS: Array<[EstadoUsuario, string, keyof UsuariosPagina["resumen"], string]> = [
  ["todos", "Cuentas", "total", "en la plataforma"],
  ["activos", "Ya entraron", "activos", "al menos una vez"],
  ["wp_pendiente", "Contraseña de WordPress pendiente", "wpPendiente", "la usan al entrar por primera vez"],
  ["perfil_incompleto", "Perfil incompleto", "perfilIncompleto", "les falta nombre o nivel"],
];

const num = (n: number) => n.toLocaleString("es-MX");

function EditForm({ u, onSaved }: { u: UsuarioDetalle; onSaved: (d: UsuarioDetalle) => void }) {
  const t = useT();
  const { busy, run } = useAction();
  const [nombre, setNombre] = useState(u.nombre ?? "");
  const [cedula, setCedula] = useState(u.cedula ?? "");
  const [nivel, setNivel] = useState<string>(u.nivel === "sin_dato" ? "" : u.nivel);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const d = await run(() => apiPatch<UsuarioDetalle>(`/admin/usuarios/${u.cuentaId}`, { nombre, cedula: cedula.trim() || null, nivel }), "Datos del usuario guardados");
    if (d) onSaved(d);
  };
  return (
    <form className="usr-form" onSubmit={submit}>
      <h3 className="stu-sec">{t("Corregir datos")}</h3>
      <div className="form-row">
        <label className="l" htmlFor="usN">
          {t("Nombre")}
        </label>
        <input className="input" id="usN" value={nombre} maxLength={120} required onChange={(e) => setNombre(e.target.value)} />
      </div>
      <div className="usr-form-2">
        <div className="form-row">
          <label className="l" htmlFor="usC">
            {t("Cédula profesional")}
          </label>
          <input className="input" id="usC" value={cedula} inputMode="numeric" maxLength={12} onChange={(e) => setCedula(e.target.value)} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="usL">
            {t("Nivel académico")}
          </label>
          <select className="input" id="usL" value={nivel} required onChange={(e) => setNivel(e.target.value)}>
            <option value="">{t("Selecciona")}</option>
            {NIVELES_ELEGIBLES.map((n) => (
              <option key={n} value={n}>
                {t(NIVEL[n])}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cerrar")}
        </button>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !nombre.trim() || !nivel}>
          {t("Guardar cambios")}
        </button>
      </div>
    </form>
  );
}

function UserView({ id }: { id: string }) {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<UsuarioDetalle>(`/admin/usuarios/${id}`);
  const [editado, setEditado] = useState<UsuarioDetalle | null>(null);
  const { busy, run } = useAction();
  const [confirmar, setConfirmar] = useState(false);
  const u = editado ?? data;
  const restablecer = async (x: UsuarioDetalle) => {
    await run(() => apiPost(`/admin/usuarios/${x.cuentaId}/restablecer`, {}), "Correo de restablecimiento enviado");
    setConfirmar(false);
  };
  return (
    <div className="modal-b stu-detalle">
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {u ? (
        <>
          <h3 className="stu-sec">{t("Datos generales")}</h3>
          <div className="rows">
            <div>
              <span>{t("Correo")}</span>
              <b>{u.correo}</b>
            </div>
            <div>
              <span>{t("Rol")}</span>
              <b>{t(u.rol === "admin" ? "Administrador" : "Médico")}</b>
            </div>
            <div>
              <span>{t("Origen")}</span>
              <b>{t(u.origen === "wordpress" ? "Migrada de WordPress" : "Registro en la plataforma")}</b>
            </div>
            <div>
              <span>{t("Fecha de registro")}</span>
              <b>{u.registro ?? "—"}</b>
            </div>
            <div>
              <span>{t("Último acceso")}</span>
              <b>{u.ultimoAcceso ?? t("Todavía no entra")}</b>
            </div>
            {u.origen === "wordpress" ? (
              <div>
                <span>{t("Contraseña")}</span>
                <b>{t(u.wpPendiente ? "Usará la de WordPress al entrar" : "Ya tiene contraseña en la plataforma")}</b>
              </div>
            ) : null}
            <div>
              <span>{t("Perfil")}</span>
              <StateTag cls={u.perfilCompleto ? "st-ok" : "st-rev"}>{t(u.perfilCompleto ? "Completo" : "Incompleto")}</StateTag>
            </div>
            {u.ocupacionOriginal ? (
              <div>
                <span>{t("Nivel capturado en WordPress")}</span>
                <b>{u.ocupacionOriginal}</b>
              </div>
            ) : null}
            {u.ciudad || u.estado || u.pais ? (
              <div>
                <span>{t("Ubicación")}</span>
                <b>{[u.ciudad, u.estado, u.pais].filter(Boolean).join(", ")}</b>
              </div>
            ) : null}
            <div>
              <span>{t("Certificados")}</span>
              <b>{u.certificados}</b>
            </div>
            <div>
              <span>{t("Registros a webinars")}</span>
              <b>{u.webinars}</b>
            </div>
          </div>
          {confirmar ? (
            <div className="usr-confirm" role="group" aria-label={t("Restablecer contraseña")}>
              <p>{t("Se enviará un correo a {correo} con un enlace para crear una contraseña nueva.").replace("{correo}", u.correo)}</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmar(false)}>
                {t("Cancelar")}
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void restablecer(u)}>
                {t("Enviar correo")}
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => setConfirmar(true)}>
              <Icon name="mail" /> {t("Enviar correo para restablecer contraseña")}
            </button>
          )}
          <EditForm key={u.cuentaId} u={u} onSaved={setEditado} />
        </>
      ) : null}
    </div>
  );
}

const openUser = (u: UsuarioFila) => openModal({ title: "Detalle del usuario", size: "md", content: <UserView id={u.cuentaId} /> });

export function UsuariosPanel() {
  const t = useT();
  const [f, setF] = useState<{ estado: EstadoUsuario; nivel: string; buscar: string; pagina: number }>({ estado: "todos", nivel: "", buscar: "", pagina: 1 });
  const res = useAdminApi<UsuariosPagina>("/admin/usuarios" + qs({ ...f, estado: f.estado === "todos" ? "" : f.estado }));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v, pagina: k === "pagina" ? (v as number) : 1 }));
  const d = res.data;
  const desde = d && d.total ? (d.pagina - 1) * d.porPagina + 1 : 0;
  const hasta = d ? Math.min(d.total, d.pagina * d.porPagina) : 0;
  return (
    <>
      <div className="kpis">
        {KPIS.map(([k, label, campo, sub]) => (
          <button key={k} type="button" className={`kpi kpi-btn ${f.estado === k ? "on" : ""}`} aria-pressed={f.estado === k} onClick={() => set("estado", f.estado === k ? "todos" : k)}>
            <small>{t(label)}</small>
            <b>{num(d?.resumen[campo] ?? 0)}</b>
            <span className="trend">{t(sub)}</span>
          </button>
        ))}
      </div>
      <div className="tool-row">
        <FilterSelect id="us1" label="Estado" value={f.estado} options={ESTADOS} onChange={(v) => set("estado", v as EstadoUsuario)} />
        <FilterSelect
          id="us2"
          label="Nivel"
          value={f.nivel}
          options={[["", "Todos"], ...(Object.entries(NIVEL) as Array<[string, string]>)]}
          onChange={(v) => set("nivel", v)}
        />
        <span className="grow" />
        <SearchBox value={f.buscar} placeholder="Nombre, correo o cédula" onSearch={(v) => set("buscar", v)} />
      </div>
      <ApiStatus loading={res.loading && !d} error={res.error} onRetry={res.refetch} />
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Nombre")}</th>
              <th scope="col">{t("Correo")}</th>
              <th scope="col">{t("Nivel")}</th>
              <th scope="col">{t("Origen")}</th>
              <th scope="col">{t("Registro")}</th>
              <th scope="col">{t("Último acceso")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {d?.filas.map((u) => (
              <tr key={u.cuentaId}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{u.nombre ?? t("Sin nombre")}</b>
                  {u.rol === "admin" ? (
                    <>
                      {" "}
                      <StateTag cls="st-draft">{t("Admin")}</StateTag>
                    </>
                  ) : null}
                </td>
                <td>{u.correo}</td>
                <td>{t(NIVEL[u.nivel])}</td>
                <td>
                  {u.origen === "wordpress" ? (
                    <StateTag cls={u.wpPendiente ? "st-rev" : "st-ok"}>{t(u.wpPendiente ? "WordPress · sin entrar" : "WordPress")}</StateTag>
                  ) : (
                    t("Plataforma")
                  )}
                </td>
                <td className="nowrap">{u.registro ?? "—"}</td>
                <td className="nowrap">{u.ultimoAcceso ?? "—"}</td>
                <td className="nowrap">
                  <button type="button" className="mini" onClick={() => openUser(u)} aria-label={`${t("Ver usuario")} · ${u.nombre ?? u.correo}`}>
                    <Icon name="eye" /> {t("Ver usuario")}
                  </button>
                </td>
              </tr>
            ))}
            {d && !d.filas.length ? <EmptyRow cols={7}>{t("No hay usuarios con esos filtros.")}</EmptyRow> : null}
          </tbody>
        </table>
      </div>
      {d && d.total > d.porPagina ? (
        <nav className="usr-pag" aria-label={t("Paginación")}>
          <span>{t("{desde}–{hasta} de {total}").replace("{desde}", num(desde)).replace("{hasta}", num(hasta)).replace("{total}", num(d.total))}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={d.pagina <= 1} onClick={() => set("pagina", d.pagina - 1)}>
            {t("Anterior")}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={hasta >= d.total} onClick={() => set("pagina", d.pagina + 1)}>
            {t("Siguiente")}
          </button>
        </nav>
      ) : null}
    </>
  );
}

export function UsuariosPage() {
  const real = esAuthReal();
  return (
    <>
      <MainHead title="Usuarios" sub={real ? "Cuentas de la plataforma, incluidas las migradas de WordPress" : "Cuentas de la plataforma · datos de ejemplo"} />
      <UsuariosPanel />
      {real ? null : (
        <div style={{ marginTop: 28 }}>
          <VerifPanel />
        </div>
      )}
    </>
  );
}

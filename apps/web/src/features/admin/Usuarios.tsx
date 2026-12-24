/* Usuarios (/admin/medicos): dos vistas en píldoras, Usuarios (médicos, incluidos los migrados de WordPress) y
   Administradores. Con sesión real lee Supabase (GET /api/admin/usuarios); en demo, los alumnos de ejemplo. La lista va por
   páginas de 50 (una petición por página) con búsqueda por nombre, correo, cédula o siglas. Cada fila se edita
   (detalle: nombre, cédula, siglas, correo y contraseña, que el administrador cambia directamente, sin mandar correos; a un
   médico se le da el rol de administrador y a un administrador se le quita) o se elimina (DELETE /usuarios/:id). En Usuarios se agregan con nombre, correo y
   la contraseña que asigna el administrador (POST /usuarios). En Administradores se agregan con correo y contraseña, como un registro normal; si el correo ya
   está registrado, la cuenta sube a administrador (POST /usuarios/administradores).
   La verificación de cédulas sigue con datos de ejemplo y solo se muestra en demo. */
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AUTH_MENSAJES,
  NOMBRE_MAX,
  normalizarCedula,
  PASSWORD_NUEVA_MIN,
  SIGLAS_MAX,
  USUARIOS_POR_PAGINA,
  type AltaAdministradorRespuesta,
  type AltaUsuarioRespuesta,
  type EliminarUsuarioRespuesta,
  type UsuarioDetalle,
  type UsuarioFila,
  type UsuariosPagina,
} from "@kiron/shared";
import { Icon } from "../../components/Icon";
import type { IconName } from "../../components/icons";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPatch, apiPost } from "../../lib/api";
import { esAuthReal } from "../../lib/authMode";
import { closeModal, openModal } from "../../state/modal";
import { confirmAction, EmptyRow, qs, SearchBox, StateTag, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";
import { VerifPanel } from "./Tablero";

const num = (n: number) => n.toLocaleString("es-MX");

function EditForm({ u, onSaved }: { u: UsuarioDetalle; onSaved: (d: UsuarioDetalle) => void }) {
  const t = useT();
  const { busy, run } = useAction();
  const [nombre, setNombre] = useState(u.nombre ?? "");
  const [cedula, setCedula] = useState(u.cedula ?? "");
  const [siglas, setSiglas] = useState(u.siglas ?? "");
  const [correo, setCorreo] = useState(u.correo);
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (cedula.trim() && normalizarCedula(cedula) === "invalida") {
      setErr(AUTH_MENSAJES.cedulaInvalida);
      return;
    }
    if (password && password.length < PASSWORD_NUEVA_MIN) {
      setErr(AUTH_MENSAJES.passwordPolitica);
      return;
    }
    setErr("");
    const d = await run(
      () => apiPatch<UsuarioDetalle>(`/admin/usuarios/${u.cuentaId}`, { nombre, cedula: cedula.trim() || null, siglas: siglas.trim() || null, correo: correo.trim(), ...(password ? { password } : {}) }),
      password ? "Datos guardados. La contraseña nueva ya funciona." : "Datos del usuario guardados",
    );
    if (d) {
      setPassword("");
      onSaved(d);
    }
  };
  return (
    <form className="usr-form" onSubmit={submit}>
      <h3 className="stu-sec">{t("Corregir datos")}</h3>
      <div className="usr-form-2">
        <div className="form-row">
          <label className="l" htmlFor="usM">
            {t("Correo")}
          </label>
          <input className="input" id="usM" type="email" value={correo} maxLength={254} required autoComplete="off" onChange={(e) => setCorreo(e.target.value)} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="usP">
            {t("Contraseña nueva (opcional)")}
          </label>
          <input className="input" id="usP" type="password" value={password} minLength={8} maxLength={72} autoComplete="new-password" aria-describedby="usPh" onChange={(e) => setPassword(e.target.value)} />
          <p className="usr-hint" id="usPh">
            {t("Déjala vacía para conservar la actual. Los cambios se aplican sin mandar correos.")}
          </p>
        </div>
      </div>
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
            {t("Nivel (siglas, opcional)")}
          </label>
          <input className="input" id="usL" value={siglas} maxLength={SIGLAS_MAX} placeholder="MVZ" onChange={(e) => setSiglas(e.target.value)} />
        </div>
      </div>
      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cerrar")}
        </button>
        {err ? (
        <p className="err" role="alert" style={{ color: "#b42318", fontSize: 13.5, margin: "0 0 10px" }}>
          {t(err)}
        </p>
      ) : null}
      <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !nombre.trim() || !correo.trim()}>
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
  const u = editado ?? data;
  const hacerAdmin = (x: UsuarioDetalle) =>
    confirmAction({
      title: "Hacer administrador",
      message: t("{correo} tendrá acceso al administrador. Conserva su contraseña.").replace("{correo}", x.correo),
      confirm: "Hacer administrador",
      onConfirm: () =>
        run(
          () => apiPost<AltaAdministradorRespuesta>("/admin/usuarios/administradores", { nombre: x.nombre || x.correo.split("@")[0], correo: x.correo }),
          (r) => ALTA_MSG[r.resultado],
        ),
    });
  const quitarAdmin = (x: UsuarioDetalle) =>
    confirmAction({
      title: "Quitar rol de administrador",
      message: t("{correo} dejará de tener acceso al administrador y pasará a la lista de usuarios. Conserva su cuenta y su contraseña.").replace("{correo}", x.correo),
      confirm: "Quitar rol de administrador",
      tone: "danger",
      onConfirm: async () => {
        const d = await run(() => apiPost<UsuarioDetalle>(`/admin/usuarios/${x.cuentaId}/quitar-admin`, {}), "Rol de administrador quitado");
        if (d) setEditado(d);
      },
    });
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
              <b>{t(u.rol === "admin" ? "Administrador" : "Estudiante")}</b>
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
          <div className="usr-acc">
            {u.rol === "admin" ? (
              <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => quitarAdmin(u)}>
                <Icon name="shield-check" /> {t("Quitar rol de administrador")}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => hacerAdmin(u)}>
                <Icon name="shield-check" /> {t("Hacer administrador")}
              </button>
            )}
          </div>
          <EditForm key={u.cuentaId} u={u} onSaved={setEditado} />
        </>
      ) : null}
    </div>
  );
}

const openUser = (u: UsuarioFila) => openModal({ title: "Editar usuario", size: "md", content: <UserView id={u.cuentaId} /> });

const ALTA_MSG: Record<AltaAdministradorRespuesta["resultado"], string> = {
  creado: "Administrador agregado",
  promovido: "El correo ya estaba registrado: ahora es administrador y conserva su contraseña",
  ya_era_admin: "Esa cuenta ya era administrador",
};

function AdminForm() {
  const t = useT();
  const { busy, run } = useAction();
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(
      () => apiPost<AltaAdministradorRespuesta>("/admin/usuarios/administradores", { correo, ...(password ? { password } : {}) }),
      (x) => ALTA_MSG[x.resultado],
    );
    if (r) closeModal();
  };
  return (
    <form className="modal-b" onSubmit={submit}>
      <p className="sub" style={{ marginTop: 0, marginBottom: 16 }}>
        {t("Se registra como cualquier usuario. Si el correo ya está registrado, su cuenta pasa a ser de administrador y conserva su contraseña.")}
      </p>
      <div className="form-row">
        <label className="l" htmlFor="adC">
          {t("Correo")}
        </label>
        <input className="input" id="adC" type="email" value={correo} maxLength={254} required autoComplete="off" onChange={(e) => setCorreo(e.target.value)} />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="adP">
          {t("Contraseña")}
        </label>
        <input className="input" id="adP" type="password" value={password} minLength={8} maxLength={72} autoComplete="new-password" aria-describedby="adPh" onChange={(e) => setPassword(e.target.value)} />
        <p className="usr-hint" id="adPh">
          {t("Mínimo 8 caracteres. No hace falta si el correo ya está registrado.")}
        </p>
      </div>
      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cancelar")}
        </button>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !correo.trim()}>
          {t("Agregar administrador")}
        </button>
      </div>
    </form>
  );
}

const openAdminForm = () => openModal({ title: "Agregar administrador", size: "sm", content: <AdminForm /> });

/* Alta de un usuario: el administrador asigna la contraseña y se la comparte; no se manda ningún correo. */
function UsuarioForm() {
  const t = useT();
  const { busy, run } = useAction();
  const [f, setF] = useState({ nombre: "", correo: "", password: "", cedula: "", siglas: "" });
  const [err, setErr] = useState("");
  const campo = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      if (err) setErr("");
      setF((x) => ({ ...x, [k]: e.target.value }));
    },
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.nombre.trim()) {
      setErr("Escribe el nombre completo.");
      return;
    }
    if (!f.correo.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) {
      setErr("Escribe un correo electrónico válido.");
      return;
    }
    if (f.password.length < PASSWORD_NUEVA_MIN) {
      setErr(AUTH_MENSAJES.passwordPolitica);
      return;
    }
    if (f.cedula.trim() && normalizarCedula(f.cedula) === "invalida") {
      setErr(AUTH_MENSAJES.cedulaInvalida);
      return;
    }
    setErr("");
    const r = await run(
      () =>
        apiPost<AltaUsuarioRespuesta>("/admin/usuarios", {
          nombre: f.nombre.trim(),
          correo: f.correo.trim(),
          password: f.password,
          cedula: f.cedula.trim() || null,
          siglas: f.siglas.trim() || null,
        }),
      (x) => (x.resultado === "creado" ? "Usuario agregado" : "El correo ya tenía cuenta en otra marca: ahora entra a Kirón con su misma contraseña"),
    );
    if (r) closeModal();
  };
  return (
    <form className="modal-b" onSubmit={submit}>
      <div className="form-row">
        <label className="l" htmlFor="nuN">
          {t("Nombre completo")}
        </label>
        <input className="input" id="nuN" maxLength={NOMBRE_MAX} required autoComplete="off" {...campo("nombre")} />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="nuM">
          {t("Correo")}
        </label>
        <input className="input" id="nuM" type="email" maxLength={254} required autoComplete="off" {...campo("correo")} />
      </div>
      <div className="form-row">
        <label className="l" htmlFor="nuP">
          {t("Contraseña")}
        </label>
        <input className="input" id="nuP" type="password" minLength={8} maxLength={72} required autoComplete="new-password" aria-describedby="nuPh" {...campo("password")} />
        <p className="usr-hint" id="nuPh">
          {t("Mínimo 8 caracteres. Compártela con la persona: no se manda ningún correo.")}
        </p>
      </div>
      <div className="usr-form-2">
        <div className="form-row">
          <label className="l" htmlFor="nuC">
            {t("Cédula (opcional)")}
          </label>
          <input className="input" id="nuC" inputMode="numeric" maxLength={12} autoComplete="off" aria-describedby="nuCh" {...campo("cedula")} />
          <p className="usr-hint" id="nuCh">
            {t("Solo números, hasta 8 dígitos.")}
          </p>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="nuS">
            {t("Nivel (siglas, opcional)")}
          </label>
          <input className="input" id="nuS" maxLength={SIGLAS_MAX} placeholder="MVZ" autoComplete="off" {...campo("siglas")} />
        </div>
      </div>
      {err ? (
        <p className="err" role="alert" style={{ color: "#b42318", fontSize: 13.5, margin: "0 0 10px" }}>
          {t(err)}
        </p>
      ) : null}
      <div className="enr-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
          {t("Cancelar")}
        </button>
        <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !f.nombre.trim() || !f.correo.trim() || !f.password}>
          {t("Agregar usuario")}
        </button>
      </div>
    </form>
  );
}

const openUsuarioForm = () => openModal({ title: "Agregar usuario", size: "sm", content: <UsuarioForm /> });

type Vista = "medicos" | "admin";

/* Lista paginada: una petición por página (USUARIOS_POR_PAGINA). Cambiar de vista o de búsqueda regresa a la página 1;
   la búsqueda es AJAX en vivo con debounce desde SearchBox. */
function Tabla({ vista, onResumen }: { vista: Vista; onResumen: (r: UsuariosPagina["resumen"]) => void }) {
  const t = useT();
  const [buscar, setBuscar] = useState("");
  const [pagina, setPagina] = useState(1);
  const { busy, run } = useAction();
  const { data, loading, error, refetch } = useAdminApi<UsuariosPagina>(
    "/admin/usuarios" + qs({ estado: vista, buscar, pagina: pagina > 1 ? String(pagina) : "" }),
  );
  useEffect(() => {
    if (data) onResumen(data.resumen);
  }, [data, onResumen]);
  const filas = data?.filas ?? [];
  const total = data?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / (data?.porPagina || USUARIOS_POR_PAGINA)));
  /* Si una eliminación deja vacía la última página, regresa a la anterior. */
  useEffect(() => {
    if (data && !data.filas.length && pagina > 1) setPagina((p) => Math.min(p - 1, paginas));
  }, [data, pagina, paginas]);
  const filtrar = (f: () => void) => {
    f();
    setPagina(1);
  };
  const ir = (p: number) => {
    setPagina(p);
    document.getElementById("admin-main")?.scrollTo?.({ top: 0 });
  };
  const eliminar = (u: UsuarioFila) =>
    confirmAction({
      title: "Eliminar usuario",
      message: t("Se eliminará la cuenta de {quien}. Sus constancias emitidas se conservan con su folio. No se puede deshacer.").replace("{quien}", u.nombre ?? u.correo),
      confirm: "Eliminar usuario",
      tone: "danger",
      onConfirm: () => run(() => apiDelete<EliminarUsuarioRespuesta>(`/admin/usuarios/${u.cuentaId}`), (r) => (r.cuentaBorrada ? "Usuario eliminado" : "Usuario eliminado de Kirón; su cuenta sigue activa en otra marca")),
    });
  const desde = (pagina - 1) * (data?.porPagina || USUARIOS_POR_PAGINA);
  const cols = vista === "admin" ? 4 : 6;
  return (
    <>
      <div className="tool-row">
        {vista === "admin" ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={openAdminForm}>
            <Icon name="plus" /> {t("Agregar administrador")}
          </button>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={openUsuarioForm}>
            <Icon name="plus" /> {t("Agregar usuario")}
          </button>
        )}
        <span className="grow" />
        <SearchBox value={buscar} placeholder="Nombre, correo, cédula o siglas" onSearch={(q) => filtrar(() => setBuscar(q))} loading={loading && Boolean(data)} />
      </div>
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      <div className={loading && data ? "tbl-wrap is-loading" : "tbl-wrap"}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">{t("Nombre")}</th>
              <th scope="col">{t("Correo")}</th>
              {vista === "medicos" ? (
                <>
                  <th scope="col">{t("Nivel")}</th>
                  <th scope="col">{t("Registro")}</th>
                </>
              ) : null}
              <th scope="col">{t("Último acceso")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((u) => (
              <tr key={u.cuentaId}>
                <td>
                  <b style={{ color: "var(--web-navy)" }}>{u.nombre ?? t("Sin nombre registrado")}</b>
                </td>
                <td>{u.correo}</td>
                {vista === "medicos" ? (
                  <>
                    <td>{u.siglas ?? "—"}</td>
                    <td className="nowrap">{u.registro ?? "—"}</td>
                  </>
                ) : null}
                <td className="nowrap">{u.ultimoAcceso ?? "—"}</td>
                <td className="nowrap">
                  <button type="button" className="mini" onClick={() => openUser(u)} aria-label={`${t("Editar")} · ${u.nombre ?? u.correo}`}>
                    <Icon name="pencil" /> {t("Editar")}
                  </button>{" "}
                  <button type="button" className="mini danger" disabled={busy} onClick={() => eliminar(u)} aria-label={`${t("Eliminar")} · ${u.nombre ?? u.correo}`}>
                    <Icon name="trash-2" /> {t("Eliminar")}
                  </button>
                </td>
              </tr>
            ))}
            {data && !filas.length ? (
              <EmptyRow cols={cols}>{t(vista === "admin" ? "No hay administradores con esa búsqueda." : "No hay usuarios con esos filtros.")}</EmptyRow>
            ) : null}
          </tbody>
        </table>
      </div>
      {data && total ? (
        <nav className="usr-pag" aria-label={t("Páginas de usuarios")}>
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

export function UsuariosPanel() {
  const t = useT();
  const [vista, setVista] = useState<Vista>("medicos");
  /* Conteos de las píldoras: el resumen viene en la respuesta de la lista; no se pide aparte. */
  const [res, setRes] = useState<UsuariosPagina["resumen"] | null>(null);
  const PILDORAS: Array<[Vista, IconName, string, number | null]> = [
    ["medicos", "users", "Usuarios", res ? res.total - res.admins : null],
    ["admin", "shield-check", "Administradores", res ? res.admins : null],
  ];
  return (
    <>
      <div className="atabs" role="tablist" aria-label={t("Tipo de cuenta")}>
        {PILDORAS.map(([k, ic, label, n]) => (
          <button key={k} type="button" role="tab" aria-selected={vista === k} className={vista === k ? "on" : ""} onClick={() => setVista(k)}>
            <Icon name={ic} />
            <span>{t(label)}</span>
            {n !== null ? <span className="usr-n">{num(n)}</span> : null}
          </button>
        ))}
      </div>
      <Tabla key={vista} vista={vista} onResumen={setRes} />
    </>
  );
}

export function UsuariosPage() {
  const real = esAuthReal();
  return (
    <>
      <MainHead title="Usuarios" />
      <UsuariosPanel />
      {real ? null : (
        <div style={{ marginTop: 28 }}>
          <VerifPanel />
        </div>
      )}
    </>
  );
}

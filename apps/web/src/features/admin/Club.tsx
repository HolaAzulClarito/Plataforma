/* Club MVZ (adminClub, APP.ruleSave, APP.rewardAdd, APP.rewardEdit, APP.rewardDel). */
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { isoToMx, todayIso, type AdminCourseList, type AdminCourseRow, type ClubReward, type ClubRule, type RewardCreateRequest, type RewardUpdateRequest } from "@kiron/shared";
import { Icon, type IconName } from "../../components/Icon";
import { ICONS } from "../../components/icons";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiDelete, apiPatch, apiPost, apiPut } from "../../lib/api";
import { closeModal, openModal } from "../../state/modal";
import { confirmAction, EmptyRow, readImage, StateTag, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

const IMG_RX = /^image\/(jpeg|png|webp)$/;
const IMG_MSGS = { type: "La imagen debe ser JPG, PNG o WebP", size: "La imagen pesa más de 2 MB" };
const REWARD_ICONS: Array<{ id: IconName; label: string }> = [
  { id: "gift", label: "Regalo" },
  { id: "graduation-cap", label: "Curso" },
  { id: "award", label: "Reconocimiento" },
  { id: "video", label: "Webinar" },
  { id: "package", label: "Producto" },
  { id: "book-open", label: "Material" },
];

const rewardIcon = (ic?: string): IconName => (ic && Object.hasOwn(ICONS, ic) ? (ic as IconName) : "gift");
const isExpired = (r: Pick<ClubReward, "venceEl">) => !!r.venceEl && r.venceEl < todayIso();

function RuleRow({ r }: { r: ClubRule }) {
  const t = useT();
  const { run } = useAction();
  const [v, setV] = useState(String(r.puntos));
  const commit = () => {
    const puntos = Math.max(0, parseInt(v, 10) || 0);
    setV(String(puntos));
    if (puntos === r.puntos) return;
    void run(() => apiPut<ClubRule>(`/admin/club/reglas/${r.id}`, { puntos }), `Regla guardada · ${r.nombre} · ${puntos} puntos`);
  };
  return (
    <div className="list-row">
      <span className="lr-ico">
        <Icon name="plus" />
      </span>
      <div>
        <b>{t(r.nombre)}</b>
        <small>{t(r.frecuencia)}</small>
      </div>
      <span className="end">
        <input
          className="input pts-in"
          type="number"
          min={0}
          step={10}
          value={v}
          aria-label={`${t("Puntos por")} ${t(r.nombre)}`}
          onChange={(e) => setV(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
        />
      </span>
    </div>
  );
}

function RewardEditModal({ reward, courses, onSaved }: { reward: ClubReward; courses: AdminCourseRow[]; onSaved: () => void }) {
  const t = useT();
  const { busy, run } = useAction();
  const [nombre, setNombre] = useState(reward.nombre);
  const [puntos, setPuntos] = useState(String(reward.puntos));
  const [descripcion, setDescripcion] = useState(reward.descripcion ?? "");
  const [venceEl, setVenceEl] = useState(reward.venceEl ?? "");
  const [icono, setIcono] = useState<IconName>(rewardIcon(reward.icono));
  const [imagen, setImagen] = useState<string | null>(reward.imagen ?? null);
  const [activo, setActivo] = useState(reward.activo !== false);
  const [cursoSlug, setCursoSlug] = useState(reward.cursoSlug ?? "");
  const [enlace, setEnlace] = useState(reward.enlace ?? "");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const pts = parseInt(puntos, 10);
    if (!nombre.trim() || !pts || pts < 1) return;
    const body: RewardUpdateRequest = {
      nombre: nombre.trim(),
      puntos: pts,
      descripcion: descripcion.trim(),
      venceEl,
      icono,
      imagen,
      activo,
      cursoSlug,
      enlace: cursoSlug ? "" : enlace.trim(),
    };
    const r = await run(() => apiPatch<ClubReward>(`/admin/club/premios/${reward.id}`, body), "Premio actualizado");
    if (r) {
      onSaved();
      closeModal();
    }
  };

  return (
    <form className="modal-b" onSubmit={save}>
      <div className="form-row">
        <label className="l" htmlFor="edRwN">
          {t("Nombre del premio")}
        </label>
        <input className="input" id="edRwN" required maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="edRwP">
            {t("Puntos necesarios")}
          </label>
          <input className="input" id="edRwP" type="number" min={1} required value={puntos} onChange={(e) => setPuntos(e.target.value)} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="edRwV">
            {t("Fecha de vencimiento (opcional)")}
          </label>
          <input className="input" id="edRwV" type="date" value={venceEl} onChange={(e) => setVenceEl(e.target.value)} />
        </div>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="edRwC">
          {t("Vincular a un curso (opcional)")}
        </label>
        <select
          className="input"
          id="edRwC"
          value={cursoSlug}
          onChange={(e) => {
            const slug = e.target.value;
            setCursoSlug(slug);
            if (slug) {
              setIcono("graduation-cap");
              const found = courses.find((c) => c.slug === slug);
              if (found && !nombre.trim()) setNombre(found.titulo);
            }
          }}
        >
          <option value="">{t("Sin curso vinculado")}</option>
          {courses.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.titulo}
            </option>
          ))}
        </select>
      </div>
      {!cursoSlug ? (
        <div className="form-row">
          <label className="l" htmlFor="edRwL">
            {t("Enlace de destino (opcional)")}
          </label>
          <input className="input" id="edRwL" maxLength={400} placeholder="https://... /webinar/..." value={enlace} onChange={(e) => setEnlace(e.target.value)} />
        </div>
      ) : null}
      <div className="form-row">
        <label className="l" htmlFor="edRwD">
          {t("Descripción breve (opcional)")}
        </label>
        <textarea className="input" id="edRwD" rows={2} maxLength={240} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="edRwI">
            {t("Ícono")}
          </label>
          <select className="input" id="edRwI" value={icono} onChange={(e) => setIcono(e.target.value as IconName)}>
            {REWARD_ICONS.map((ic) => (
              <option key={ic.id} value={ic.id}>
                {t(ic.label)}
              </option>
            ))}
          </select>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="edRwS">
            {t("Estado")}
          </label>
          <select className="input" id="edRwS" value={activo ? "activo" : "pausado"} onChange={(e) => setActivo(e.target.value === "activo")}>
            <option value="activo">{t("Activo")}</option>
            <option value="pausado">{t("Pausado")}</option>
          </select>
        </div>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="edRwImg">
          {t("Imagen del premio (JPG, PNG o WebP, máx. 2 MB)")}
        </label>
        <input
          className="input file"
          id="edRwImg"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const input = e.currentTarget;
            const url = await readImage(input.files?.[0], IMG_RX, 2 * 1024 * 1024, IMG_MSGS);
            if (!url) input.value = "";
            else setImagen(url);
          }}
        />
        {imagen ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
            <img src={imagen} alt="" style={{ width: 96, height: 60, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
            <button type="button" className="mini" onClick={() => setImagen(null)}>
              <Icon name="x" /> {t("Quitar imagen")}
            </button>
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" style={{ flex: 1 }} onClick={() => closeModal()}>
          {t("Cancelar")}
        </button>
        <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
          <Icon name="check" /> {t("Guardar cambios")}
        </button>
      </div>
    </form>
  );
}

function RewardStatus({ r }: { r: ClubReward }) {
  const t = useT();
  if (r.activo === false) return <StateTag cls="s-warn">{t("Pausado")}</StateTag>;
  if (isExpired(r)) return <StateTag cls="s-bad">{t("Vencido")}</StateTag>;
  if (r.venceEl) return <StateTag cls="s-ok">{`${t("Vence")} ${isoToMx(r.venceEl)}`}</StateTag>;
  return <StateTag cls="s-ok">{t("Vigente")}</StateTag>;
}

export function ClubPage() {
  const t = useT();
  const rules = useAdminApi<ClubRule[]>("/club/reglas");
  const rewards = useAdminApi<ClubReward[]>("/club/premios");
  const coursesRes = useAdminApi<AdminCourseList>("/admin/cursos");
  const courses = coursesRes.data?.items ?? [];
  const { busy, run } = useAction();
  const [nombre, setNombre] = useState("");
  const [puntos, setPuntos] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [venceEl, setVenceEl] = useState("");
  const [icono, setIcono] = useState<IconName>("gift");
  const [imagen, setImagen] = useState<string | null>(null);
  const [cursoSlug, setCursoSlug] = useState("");
  const [enlace, setEnlace] = useState("");

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const pts = parseInt(puntos, 10);
    if (!nombre.trim() || !pts || pts < 1) return;
    const body: RewardCreateRequest = {
      nombre: nombre.trim(),
      puntos: pts,
      ...(descripcion.trim() ? { descripcion: descripcion.trim() } : {}),
      ...(venceEl ? { venceEl } : {}),
      ...(icono !== "gift" ? { icono } : {}),
      ...(imagen ? { imagen } : {}),
      ...(cursoSlug ? { cursoSlug } : {}),
      ...(!cursoSlug && enlace.trim() ? { enlace: enlace.trim() } : {}),
    };
    const r = await run(() => apiPost<ClubReward>("/admin/club/premios", body), "Premio agregado. Ya aparece en el Club de los médicos.");
    if (r) {
      setNombre("");
      setPuntos("");
      setDescripcion("");
      setVenceEl("");
      setIcono("gift");
      setImagen(null);
      setCursoSlug("");
      setEnlace("");
    }
  };

  const openEdit = (r: ClubReward) =>
    openModal({
      title: "Editar premio",
      content: <RewardEditModal reward={r} courses={courses} onSaved={rewards.refetch} />,
    });

  const toggleActive = (r: ClubReward) => {
    const next = r.activo === false;
    void run(() => apiPatch<ClubReward>(`/admin/club/premios/${r.id}`, { activo: next }), next ? `Premio activado · ${r.nombre}` : `Premio pausado · ${r.nombre}`);
  };

  return (
    <>
      <MainHead
        title="Club MVZ"
        sub="Reglas para sumar y premios para canjear"
        actions={
          <Link className="btn btn-ghost btn-sm" to="/club">
            <Icon name="eye" /> {t("Ver página del Club")}
          </Link>
        }
      />
      <div className="two" style={{ marginTop: 0 }}>
        <div className="panel">
          <h3>{t("Cómo se suman puntos")}</h3>
          <p className="sub">{t("Cambia el valor y guarda")}</p>
          <ApiStatus loading={rules.loading && !rules.data} error={rules.error} onRetry={rules.refetch} />
          {rules.data?.map((r) => <RuleRow key={`${r.id}-${r.puntos}`} r={r} />)}
        </div>
        <div className="panel">
          <h3>{t("Nuevo premio")}</h3>
          <p className="sub">{t("Aparece al momento en el Club de cada médico")}</p>
          <form onSubmit={add}>
            <div className="form-row">
              <label className="l" htmlFor="rw1">
                {t("Premio")}
              </label>
              <input className="input" id="rw1" required maxLength={120} placeholder={t("Ej. Diplomado Medicina Interna Felina")} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div className="grid2">
              <div className="form-row">
                <label className="l" htmlFor="rw2">
                  {t("Puntos necesarios")}
                </label>
                <input className="input" id="rw2" type="number" min={1} required placeholder={t("Ej. 2500")} value={puntos} onChange={(e) => setPuntos(e.target.value)} />
              </div>
              <div className="form-row">
                <label className="l" htmlFor="rw3">
                  {t("Fecha de vencimiento (opcional)")}
                </label>
                <input className="input" id="rw3" type="date" value={venceEl} onChange={(e) => setVenceEl(e.target.value)} />
              </div>
            </div>
            <div className="form-row">
              <label className="l" htmlFor="rwC">
                {t("Vincular a un curso (opcional)")}
              </label>
              <select
                className="input"
                id="rwC"
                value={cursoSlug}
                onChange={(e) => {
                  const slug = e.target.value;
                  setCursoSlug(slug);
                  if (slug) {
                    setIcono("graduation-cap");
                    const found = courses.find((c) => c.slug === slug);
                    if (found && !nombre.trim()) setNombre(found.titulo);
                  }
                }}
              >
                <option value="">{t("Sin curso vinculado")}</option>
                {courses.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.titulo}
                  </option>
                ))}
              </select>
            </div>
            {!cursoSlug ? (
              <div className="form-row">
                <label className="l" htmlFor="rwL">
                  {t("Enlace de destino (opcional)")}
                </label>
                <input className="input" id="rwL" maxLength={400} placeholder="https://... /webinar/..." value={enlace} onChange={(e) => setEnlace(e.target.value)} />
              </div>
            ) : null}
            <div className="form-row">
              <label className="l" htmlFor="rw4">
                {t("Descripción breve (opcional)")}
              </label>
              <input className="input" id="rw4" maxLength={240} placeholder={t("Ej. Incluye acceso en vivo y constancia")} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
            </div>
            <div className="grid2">
              <div className="form-row">
                <label className="l" htmlFor="rw5">
                  {t("Ícono")}
                </label>
                <select className="input" id="rw5" value={icono} onChange={(e) => setIcono(e.target.value as IconName)}>
                  {REWARD_ICONS.map((ic) => (
                    <option key={ic.id} value={ic.id}>
                      {t(ic.label)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <label className="l" htmlFor="rw6">
                  {t("Imagen (opcional)")}
                </label>
                <input
                  className="input file"
                  id="rw6"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (e) => {
                    const input = e.currentTarget;
                    const url = await readImage(input.files?.[0], IMG_RX, 2 * 1024 * 1024, IMG_MSGS);
                    if (!url) input.value = "";
                    else setImagen(url);
                  }}
                />
              </div>
            </div>
            {imagen ? (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                <img src={imagen} alt="" style={{ width: 84, height: 52, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }} />
                <button type="button" className="mini" onClick={() => setImagen(null)}>
                  <Icon name="x" /> {t("Quitar imagen")}
                </button>
              </div>
            ) : null}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              <Icon name="plus" /> {t("Agregar premio")}
            </button>
          </form>
        </div>
      </div>
      <h3 style={{ margin: "28px 0 14px", fontSize: 22 }}>{t("Premios vigentes")}</h3>
      <ApiStatus loading={rewards.loading && !rewards.data} error={rewards.error} onRetry={rewards.refetch} />
      {rewards.data ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">{t("Premio")}</th>
                <th scope="col">{t("Puntos")}</th>
                <th scope="col">{t("Vigencia")}</th>
                <th scope="col">
                  <span className="sr">{t("Acciones")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rewards.data.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      {r.imagen ? (
                        <img
                          src={r.imagen}
                          alt=""
                          width={56}
                          height={40}
                          style={{ width: 56, height: 40, objectFit: "cover", borderRadius: 8, flex: "none", border: "1px solid var(--border)" }}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          style={{
                            width: 44,
                            height: 40,
                            borderRadius: 8,
                            flex: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "var(--surface-alt)",
                            color: "var(--pp-navy)",
                          }}
                        >
                          <Icon name={rewardIcon(r.icono)} />
                        </span>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <b style={{ color: "var(--web-navy)" }}>{r.nombre}</b>
                        {r.descripcion ? <small style={{ display: "block", color: "var(--muted)" }}>{r.descripcion}</small> : null}
                      </div>
                    </div>
                  </td>
                  <td className="nowrap">{r.puntos.toLocaleString("es-MX")}</td>
                  <td className="nowrap">
                    <RewardStatus r={r} />
                  </td>
                  <td className="nowrap">
                    <button type="button" className="mini" aria-label={`${t("Editar")} · ${r.nombre}`} onClick={() => openEdit(r)}>
                      <Icon name="pencil" /> {t("Editar")}
                    </button>{" "}
                    <button
                      type="button"
                      className="mini"
                      aria-label={`${t(r.activo === false ? "Activar" : "Pausar")} · ${r.nombre}`}
                      disabled={busy}
                      onClick={() => toggleActive(r)}
                    >
                      {t(r.activo === false ? "Activar" : "Pausar")}
                    </button>{" "}
                    <button
                      type="button"
                      className="mini"
                      aria-label={`${t("Quitar")} · ${r.nombre}`}
                      disabled={busy}
                      onClick={() =>
                        confirmAction({
                          title: "Quitar premio",
                          message: t("Se quita «{p}» del Club: los médicos ya no podrán canjearlo.").replace("{p}", r.nombre),
                          confirm: "Quitar",
                          tone: "danger",
                          onConfirm: () => run(() => apiDelete(`/admin/club/premios/${r.id}`), `Premio quitado · ${r.nombre}`),
                        })
                      }
                    >
                      <Icon name="x" /> {t("Quitar")}
                    </button>
                  </td>
                </tr>
              ))}
              {!rewards.data.length ? <EmptyRow cols={4}>{t("Sin premios vigentes.")}</EmptyRow> : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

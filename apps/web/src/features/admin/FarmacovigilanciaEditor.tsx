/* Editor visual estilo Elementor (WordPress) para Farmacovigilancia (/admin/farmacovigilancia).
   - Barra superior oscura con selector responsivo (Escritorio / Tablet / Móvil), vista (Página / Modal / Aviso) y Publicar.
   - Panel izquierdo oscuro con rejilla de Widgets arrastrables/clicables e Inspector del bloque seleccionado.
   - Lienzo interactivo a la derecha: haz clic en cualquier bloque del formulario para editarlo en vivo o arrastra widgets. */
import { useEffect, useState, type DragEvent } from "react";
import { Link } from "react-router";
import { Icon, type IconName } from "../../components/Icon";
import { useT } from "../../i18n";
import { apiPost, apiPut } from "../../lib/api";
import { cx } from "../../lib/cx";
import { openModal } from "../../state/modal";
import { toast } from "../../state/toasts";
import { DEFAULT_FV_CONFIG, type FarmacovigilanciaConfig, type FvCustomField } from "../sitio/Farmacovigilancia";
import { confirmAction, EmptyRow, readImage, useAction, useAdminApi } from "./common";

interface FvReport {
  folio: string;
  fecha: string;
  correo: string;
  reportante: string;
  producto: string;
  motivo: string;
  datos: Record<string, unknown>;
}

type SelectedBlock =
  | { kind: "widgets" }
  | { kind: "banner" }
  | { kind: "intro" }
  | { kind: "modal" }
  | { kind: "aviso" }
  | { kind: "sec"; num: "1" | "2" | "3" | "4" }
  | { kind: "footer" }
  | { kind: "field"; id: string };

type PreviewMode = "pagina" | "modal" | "aviso" | "reportes";
type DeviceMode = "desktop" | "tablet" | "mobile";

const IMG_RX = /^image\/(jpeg|png|webp)$/;
const IMG_MSGS = { type: "La imagen debe ser JPG, PNG o WebP", size: "La imagen pesa más de 2 MB" };

const WIDGETS: Array<{ tipo: FvCustomField["tipo"]; label: string; icon: IconName; defaultLabel: string }> = [
  { tipo: "text", label: "Campo de texto", icon: "pencil", defaultLabel: "Nuevo campo de texto" },
  { tipo: "textarea", label: "Área de texto", icon: "file-text", defaultLabel: "Observación adicional" },
  { tipo: "select", label: "Lista desplegable", icon: "sliders-horizontal", defaultLabel: "Selecciona una opción" },
  { tipo: "date", label: "Fecha", icon: "calendar", defaultLabel: "Fecha adicional" },
  { tipo: "checkbox", label: "Casilla", icon: "check", defaultLabel: "Acepto / Confirmo" },
  { tipo: "file", label: "Archivo", icon: "upload", defaultLabel: "Adjuntar documento" },
];

const PAGE_BLOCKS: Array<{ kind: SelectedBlock; label: string; icon: IconName; preview: PreviewMode }> = [
  { kind: { kind: "banner" }, label: "Banner verde", icon: "layers", preview: "pagina" },
  { kind: { kind: "intro" }, label: "Introducción", icon: "file-text", preview: "pagina" },
  { kind: { kind: "modal" }, label: "Modal inicial", icon: "shield-check", preview: "modal" },
  { kind: { kind: "aviso" }, label: "Aviso al scroll", icon: "info", preview: "aviso" },
  { kind: { kind: "footer" }, label: "Evidencias y envío", icon: "send", preview: "pagina" },
];

function ReportDetail({ r }: { r: FvReport }) {
  const entries = Object.entries(r.datos).filter(([, v]) => v !== "" && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0));
  return (
    <div className="modal-b" style={{ maxHeight: "70vh", overflowY: "auto" }}>
      <p style={{ marginTop: 0, color: "var(--muted)", fontSize: 13 }}>
        <b>{r.folio}</b> · {r.fecha} · {r.correo}
      </p>
      <div style={{ display: "grid", gap: 8 }}>
        {entries.map(([k, v]) => (
          <div key={k} style={{ padding: "8px 12px", borderRadius: 8, background: "var(--surface-alt)", fontSize: 13.5 }}>
            <small style={{ display: "block", color: "var(--muted)", textTransform: "uppercase", fontSize: 11 }}>{k}</small>
            <b>{typeof v === "object" ? JSON.stringify(v) : String(v)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FarmacovigilanciaEditorPage() {
  const t = useT();
  const cfgRes = useAdminApi<FarmacovigilanciaConfig>("/admin/farmacovigilancia/config");
  const repsRes = useAdminApi<FvReport[]>("/admin/farmacovigilancia/reportes");
  const { busy, run } = useAction();

  const [cfg, setCfg] = useState<FarmacovigilanciaConfig>(DEFAULT_FV_CONFIG);
  const [selected, setSelected] = useState<SelectedBlock>({ kind: "banner" });
  const [preview, setPreview] = useState<PreviewMode>("pagina");
  const [device, setDevice] = useState<DeviceMode>("desktop");
  const [searchWidget, setSearchWidget] = useState("");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (cfgRes.data) {
      setCfg(cfgRes.data);
      setDirty(false);
    }
  }, [cfgRes.data]);

  const set = <K extends keyof FarmacovigilanciaConfig>(k: K, val: FarmacovigilanciaConfig[K]) => {
    setCfg((p) => ({ ...p, [k]: val }));
    setDirty(true);
  };

  const save = async () => {
    const res = await run(() => apiPut<FarmacovigilanciaConfig>("/admin/farmacovigilancia/config", cfg), "Publicado en /farmacovigilancia");
    if (res) {
      setCfg(res);
      setDirty(false);
    }
  };

  /* QA 24/12/2026: restaurar borra toda la configuración publicada; antes corría sin preguntar. */
  const restore = () =>
    confirmAction({
      title: "Restaurar valores originales",
      message: t("Se reemplaza la configuración publicada de /farmacovigilancia por la original. Se pierden los campos y textos personalizados."),
      confirm: "Restaurar",
      tone: "danger",
      onConfirm: restaurar,
    });
  const restaurar = async () => {
    const res = await run(() => apiPost<FarmacovigilanciaConfig>("/admin/farmacovigilancia/config/restaurar"), "Valores originales restaurados");
    if (res) {
      setCfg(res);
      setDirty(false);
      setSelected({ kind: "widgets" });
    }
  };

  const addWidget = (tipo: FvCustomField["tipo"], seccion: FvCustomField["seccion"] = "1") => {
    const w = WIDGETS.find((x) => x.tipo === tipo)!;
    const item: FvCustomField = {
      id: `c_${Date.now().toString(36)}`,
      seccion,
      etiqueta: w.defaultLabel,
      tipo,
      requerido: false,
      ...(tipo === "select" ? { opciones: ["Opción 1", "Opción 2"] } : {}),
    };
    set("camposExtra", [...cfg.camposExtra, item]);
    setPreview("pagina");
    setSelected({ kind: "field", id: item.id });
    toast(`Widget "${w.label}" agregado a Sección ${seccion}`);
  };

  const updateField = (id: string, patch: Partial<FvCustomField>) => {
    set(
      "camposExtra",
      cfg.camposExtra.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    );
  };

  const moveField = (id: string, dir: -1 | 1) => {
    const idx = cfg.camposExtra.findIndex((f) => f.id === id);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= cfg.camposExtra.length) return;
    const next = [...cfg.camposExtra];
    [next[idx], next[j]] = [next[j]!, next[idx]!];
    set("camposExtra", next);
  };

  const deleteField = (id: string) => {
    set("camposExtra", cfg.camposExtra.filter((f) => f.id !== id));
    setSelected({ kind: "widgets" });
  };

  const onWidgetDragStart = (tipo: FvCustomField["tipo"]) => (e: DragEvent) => {
    e.dataTransfer.setData("application/x-kiron-widget", tipo);
    e.dataTransfer.effectAllowed = "copy";
  };

  const onSecDragOver = (sec: FvCustomField["seccion"]) => (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("application/x-kiron-widget")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (dropTarget !== sec) setDropTarget(sec);
  };

  const onSecDrop = (sec: FvCustomField["seccion"]) => (e: DragEvent) => {
    e.preventDefault();
    setDropTarget(null);
    const tipo = e.dataTransfer.getData("application/x-kiron-widget") as FvCustomField["tipo"];
    if (tipo) addWidget(tipo, sec);
  };

  const isSelected = (k: SelectedBlock["kind"], extra?: string) => {
    if (selected.kind !== k) return false;
    if (k === "sec" && selected.kind === "sec") return selected.num === extra;
    if (k === "field" && selected.kind === "field") return selected.id === extra;
    return true;
  };

  const activeField = selected.kind === "field" ? cfg.camposExtra.find((f) => f.id === selected.id) : undefined;
  const filteredWidgets = WIDGETS.filter((w) => !searchWidget.trim() || w.label.toLowerCase().includes(searchWidget.trim().toLowerCase()));
  const filteredBlocks = PAGE_BLOCKS.filter((b) => !searchWidget.trim() || b.label.toLowerCase().includes(searchWidget.trim().toLowerCase()));

  const secTitleKey = (n: "1" | "2" | "3" | "4") => (`sec${n}Titulo` as "sec1Titulo" | "sec2Titulo" | "sec3Titulo" | "sec4Titulo");

  return (
    <div className="el-shell">
      {/* BARRA SUPERIOR ESTILO ELEMENTOR */}
      <header className="el-topbar">
        <div className="el-top-left">
          <button
            type="button"
            className={cx("el-top-btn", selected.kind === "widgets" && "on")}
            title="Ver todos los bloques y campos para agregar"
            onClick={() => setSelected({ kind: "widgets" })}
          >
            <Icon name="plus" />
            <span>Agregar campo</span>
          </button>
          <span className="el-doc-name">Editor · Farmacovigilancia</span>
        </div>

        <div className="el-top-center">
          <div className="el-seg" role="group" aria-label="Vista">
            <button type="button" className={cx(preview === "pagina" && "on")} onClick={() => setPreview("pagina")}>
              Página
            </button>
            <button
              type="button"
              className={cx(preview === "modal" && "on")}
              onClick={() => {
                setPreview("modal");
                setSelected({ kind: "modal" });
              }}
            >
              Modal inicial
            </button>
            <button
              type="button"
              className={cx(preview === "aviso" && "on")}
              onClick={() => {
                setPreview("aviso");
                setSelected({ kind: "aviso" });
              }}
            >
              Aviso scroll
            </button>
            <button type="button" className={cx(preview === "reportes" && "on")} onClick={() => setPreview("reportes")}>
              Reportes ({repsRes.data?.length ?? 0})
            </button>
          </div>

          {preview !== "reportes" ? (
            <div className="el-seg el-devices" role="group" aria-label="Dispositivo">
              <button type="button" className={cx(device === "desktop" && "on")} onClick={() => setDevice("desktop")} title="Escritorio">
                PC
              </button>
              <button type="button" className={cx(device === "tablet" && "on")} onClick={() => setDevice("tablet")} title="Tablet">
                Tablet
              </button>
              <button type="button" className={cx(device === "mobile" && "on")} onClick={() => setDevice("mobile")} title="Móvil">
                Móvil
              </button>
            </div>
          ) : null}
        </div>

        <div className="el-top-right">
          <Link className="el-top-btn" to="/farmacovigilancia" target="_blank" title="Ver página en vivo">
            <Icon name="eye" />
          </Link>
          <button type="button" className="el-top-btn" onClick={restore} disabled={busy} title="Restaurar valores originales">
            Restaurar
          </button>
          <button type="button" className="el-publish-btn" onClick={save} disabled={busy}>
            <Icon name="check" /> {dirty ? "Guardar y publicar *" : "Guardar y publicar"}
          </button>
        </div>
      </header>

      {/* CUERPO ELEMENTOR: PANEL OSCURO IZQUIERDO + LIENZO VIVO DERECHO */}
      <div className="el-workspace">
        <aside className="el-sidebar">
          {selected.kind === "widgets" ? (
            <>
              <div className="el-side-head">
                <b>Elementos</b>
              </div>
              <div className="el-search">
                <Icon name="search" />
                <input
                  type="search"
                  placeholder="Buscar widget..."
                  value={searchWidget}
                  onChange={(e) => setSearchWidget(e.target.value)}
                />
              </div>
              <div className="el-side-body">
                <p className="el-group-lbl">Bloques de la página</p>
                <div className="el-widget-grid">
                  {filteredBlocks.map((b) => (
                    <button
                      key={b.label}
                      type="button"
                      className="el-widget-card"
                      onClick={() => {
                        setPreview(b.preview);
                        setSelected(b.kind);
                      }}
                    >
                      <Icon name={b.icon} />
                      <span>{b.label}</span>
                    </button>
                  ))}
                </div>

                <p className="el-group-lbl" style={{ marginTop: 18 }}>
                  Widgets de formulario (arrastra o haz clic)
                </p>
                <div className="el-widget-grid">
                  {filteredWidgets.map((w) => (
                    <button
                      key={w.tipo}
                      type="button"
                      className="el-widget-card"
                      draggable
                      onDragStart={onWidgetDragStart(w.tipo)}
                      onClick={() => addWidget(w.tipo, "4")}
                    >
                      <Icon name={w.icon} />
                      <span>{w.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="el-side-head">
                <button type="button" className="el-back-btn" onClick={() => setSelected({ kind: "widgets" })}>
                  + Bloques y campos
                </button>
                <b>
                  {selected.kind === "banner"
                    ? "Banner verde"
                    : selected.kind === "intro"
                      ? "Introducción"
                      : selected.kind === "modal"
                        ? "Modal inicial"
                        : selected.kind === "aviso"
                          ? "Aviso al scroll"
                          : selected.kind === "sec"
                            ? `Sección ${selected.num}`
                            : selected.kind === "footer"
                              ? "Evidencias y envío"
                              : "Campo adicional"}
                </b>
              </div>
              <p className="el-tip">Haz clic en cualquier bloque de la derecha para editarlo al instante.</p>

              <div className="el-side-body el-inspector">
                {selected.kind === "banner" ? (
                  <div className="el-ctrl">
                    <label htmlFor="el-bt">Título del banner</label>
                    <input id="el-bt" value={cfg.bannerTitulo} onChange={(e) => set("bannerTitulo", e.target.value)} />
                  </div>
                ) : selected.kind === "intro" ? (
                  <>
                    <div className="el-ctrl">
                      <label htmlFor="el-it">Encabezado primario</label>
                      <textarea id="el-it" rows={3} value={cfg.introTitulo} onChange={(e) => set("introTitulo", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-ix">Aviso de llenado</label>
                      <textarea id="el-ix" rows={4} value={cfg.introTexto} onChange={(e) => set("introTexto", e.target.value)} />
                    </div>
                  </>
                ) : selected.kind === "modal" ? (
                  <>
                    <label className="el-switch">
                      <input type="checkbox" checked={cfg.modalActivo} onChange={(e) => set("modalActivo", e.target.checked)} />
                      <span>Mostrar modal al entrar</span>
                    </label>
                    <div className="el-ctrl">
                      <label htmlFor="el-mt">Mensaje principal</label>
                      <textarea id="el-mt" rows={3} value={cfg.modalTitulo} onChange={(e) => set("modalTitulo", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-ms">Subtítulo</label>
                      <input id="el-ms" value={cfg.modalSubtitulo} onChange={(e) => set("modalSubtitulo", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-mi">Botón Ir al inicio</label>
                      <input id="el-mi" value={cfg.modalBtnInicio} onChange={(e) => set("modalBtnInicio", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-ma">Botón Aceptar</label>
                      <input id="el-ma" value={cfg.modalBtnAceptar} onChange={(e) => set("modalBtnAceptar", e.target.value)} />
                    </div>
                  </>
                ) : selected.kind === "aviso" ? (
                  <>
                    <label className="el-switch">
                      <input type="checkbox" checked={cfg.avisoScrollActivo} onChange={(e) => set("avisoScrollActivo", e.target.checked)} />
                      <span>Mostrar aviso al hacer scroll</span>
                    </label>
                    <div className="el-ctrl">
                      <label htmlFor="el-at">Título</label>
                      <input id="el-at" value={cfg.avisoTitulo} onChange={(e) => set("avisoTitulo", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-ax">Texto de confidencialidad</label>
                      <textarea id="el-ax" rows={7} value={cfg.avisoTexto} onChange={(e) => set("avisoTexto", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-aimg">Imagen lateral (JPG, PNG o WebP)</label>
                      <input
                        id="el-aimg"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          const url = await readImage(input.files?.[0], IMG_RX, 2 * 1024 * 1024, IMG_MSGS);
                          if (!url) input.value = "";
                          else set("avisoImagen", url);
                        }}
                      />
                      {cfg.avisoImagen ? (
                        <button type="button" className="el-danger-btn" style={{ marginTop: 8 }} onClick={() => set("avisoImagen", null)}>
                          Quitar imagen
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : selected.kind === "sec" ? (
                  <>
                    <div className="el-ctrl">
                      <label htmlFor="el-st">Título de la sección {selected.num}</label>
                      <input
                        id="el-st"
                        value={cfg[secTitleKey(selected.num)]}
                        onChange={(e) => set(secTitleKey(selected.num), e.target.value)}
                      />
                    </div>
                    {selected.num === "3" ? (
                      <div className="el-ctrl">
                        <label htmlFor="el-xls">Enlace del formato Excel (Grupo E)</label>
                        <input id="el-xls" value={cfg.excelUrl} onChange={(e) => set("excelUrl", e.target.value)} />
                      </div>
                    ) : null}
                    <p className="el-group-lbl" style={{ marginTop: 16 }}>
                      Agregar campo a Sección {selected.num}
                    </p>
                    <div className="el-widget-grid">
                      {WIDGETS.map((w) => (
                        <button key={w.tipo} type="button" className="el-widget-card" onClick={() => addWidget(w.tipo, selected.num)}>
                          <Icon name={w.icon} />
                          <span>{w.label}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : selected.kind === "footer" ? (
                  <>
                    <div className="el-ctrl">
                      <label htmlFor="el-evi">Aviso de evidencias</label>
                      <textarea id="el-evi" rows={2} value={cfg.evidenciasTexto} onChange={(e) => set("evidenciasTexto", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-fac">Etiqueta de factura</label>
                      <textarea id="el-fac" rows={2} value={cfg.facturaEtiqueta} onChange={(e) => set("facturaEtiqueta", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-cnf">Texto de confirmación</label>
                      <textarea id="el-cnf" rows={2} value={cfg.confirmacionTexto} onChange={(e) => set("confirmacionTexto", e.target.value)} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-btn">Texto del botón enviar</label>
                      <input id="el-btn" value={cfg.botonEnviar} onChange={(e) => set("botonEnviar", e.target.value)} />
                    </div>
                  </>
                ) : activeField ? (
                  <>
                    <div className="el-ctrl">
                      <label htmlFor="el-fl">Etiqueta del campo</label>
                      <input id="el-fl" value={activeField.etiqueta} onChange={(e) => updateField(activeField.id, { etiqueta: e.target.value })} />
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-fs">Sección</label>
                      <select
                        id="el-fs"
                        value={activeField.seccion}
                        onChange={(e) => updateField(activeField.id, { seccion: e.target.value as FvCustomField["seccion"] })}
                      >
                        <option value="1">Sección 1 (Cliente)</option>
                        <option value="2">Sección 2 (Producto)</option>
                        <option value="3">Sección 3 (Motivo)</option>
                        <option value="4">Sección 4 (Evidencias)</option>
                      </select>
                    </div>
                    <div className="el-ctrl">
                      <label htmlFor="el-ft">Tipo de campo</label>
                      <select
                        id="el-ft"
                        value={activeField.tipo}
                        onChange={(e) => updateField(activeField.id, { tipo: e.target.value as FvCustomField["tipo"] })}
                      >
                        {WIDGETS.map((w) => (
                          <option key={w.tipo} value={w.tipo}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {activeField.tipo === "select" ? (
                      <div className="el-ctrl">
                        <label htmlFor="el-fo">Opciones (una por coma)</label>
                        <textarea
                          id="el-fo"
                          rows={3}
                          value={(activeField.opciones ?? []).join(", ")}
                          onChange={(e) =>
                            updateField(activeField.id, {
                              opciones: e.target.value.split(",").map((x) => x.trim()).filter(Boolean),
                            })
                          }
                        />
                      </div>
                    ) : null}
                    <label className="el-switch">
                      <input
                        type="checkbox"
                        checked={activeField.requerido}
                        onChange={(e) => updateField(activeField.id, { requerido: e.target.checked })}
                      />
                      <span>Campo obligatorio</span>
                    </label>
                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                      <button type="button" className="el-top-btn" style={{ flex: 1, justifyContent: "center" }} onClick={() => moveField(activeField.id, -1)}>
                        ↑ Subir
                      </button>
                      <button type="button" className="el-top-btn" style={{ flex: 1, justifyContent: "center" }} onClick={() => moveField(activeField.id, 1)}>
                        ↓ Bajar
                      </button>
                    </div>
                    <button type="button" className="el-danger-btn" style={{ width: "100%", marginTop: 10 }} onClick={() => deleteField(activeField.id)}>
                      Eliminar campo
                    </button>
                  </>
                ) : null}
              </div>
            </>
          )}
        </aside>

        {/* LIENZO INTERACTIVO DERECHO */}
        <main className="el-canvas-wrap">
          {preview === "reportes" ? (
            <div className="panel" style={{ maxWidth: 1020, margin: "0 auto", width: "100%" }}>
              <h3 style={{ marginTop: 0 }}>{t("Reportes recibidos")}</h3>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th scope="col">Folio</th>
                      <th scope="col">Fecha</th>
                      <th scope="col">Reportante</th>
                      <th scope="col">Producto</th>
                      <th scope="col">Motivo</th>
                      <th scope="col">
                        <span className="sr">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(repsRes.data ?? []).map((r) => (
                      <tr key={r.folio}>
                        <td className="nowrap">
                          <b>{r.folio}</b>
                        </td>
                        <td className="nowrap">{r.fecha}</td>
                        <td>
                          {r.reportante}
                          <small style={{ display: "block", color: "var(--muted)" }}>{r.correo}</small>
                        </td>
                        <td>{r.producto}</td>
                        <td>{r.motivo}</td>
                        <td className="nowrap">
                          <button type="button" className="mini" onClick={() => openModal({ title: `Reporte · ${r.folio}`, content: <ReportDetail r={r} /> })}>
                            <Icon name="eye" /> Ver detalle
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!(repsRes.data ?? []).length ? <EmptyRow cols={6}>Todavía no hay reportes recibidos.</EmptyRow> : null}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className={cx("el-viewport", `dev-${device}`)}>
              {preview === "modal" ? (
                <div className="fve-stage-dark" style={{ minHeight: 460, alignItems: "center" }}>
                  <div
                    className={cx("fv-gate-card el-editable", isSelected("modal") && "is-sel")}
                    onClick={() => setSelected({ kind: "modal" })}
                  >
                    <span className="el-handle">Modal de acceso · clic para editar</span>
                    <img className="fv-gate-logo" src="/img/kiron-logo.png" alt="Laboratorios Kirón" />
                    <h2>{cfg.modalTitulo}</h2>
                    <p className="fv-gate-sub">{cfg.modalSubtitulo}</p>
                    <div className="fv-gate-foot">
                      <span className="btn fv-btn-inicio">{cfg.modalBtnInicio}</span>
                      <span className="btn fv-btn-aceptar">{cfg.modalBtnAceptar}</span>
                    </div>
                  </div>
                </div>
              ) : preview === "aviso" ? (
                <div className="fve-stage-dark" style={{ minHeight: 460, alignItems: "center" }}>
                  <div
                    className={cx("fv-aviso-card el-editable", isSelected("aviso") && "is-sel")}
                    onClick={() => setSelected({ kind: "aviso" })}
                  >
                    <span className="el-handle">Aviso de confidencialidad · clic para editar</span>
                    <div className="fv-aviso-body">
                      <h2>{cfg.avisoTitulo}</h2>
                      <p>{cfg.avisoTexto}</p>
                    </div>
                    {cfg.avisoImagen ? (
                      <div className="fv-aviso-img">
                        <img src={cfg.avisoImagen} alt="" />
                      </div>
                    ) : (
                      <div className="fv-aviso-img fv-aviso-placeholder">
                        <Icon name="shield-check" />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="el-page-frame">
                  {/* Bloque 1: Banner verde */}
                  <div
                    className={cx("fv-hero el-editable", isSelected("banner") && "is-sel")}
                    style={{ padding: "36px 24px" }}
                    onClick={() => setSelected({ kind: "banner" })}
                  >
                    <span className="el-handle">Banner verde · ✎ Editar</span>
                    <h1 style={{ fontSize: "clamp(24px,3vw,34px)" }}>{cfg.bannerTitulo}</h1>
                  </div>

                  <div className="el-page-inner">
                    {/* Bloque 2: Introducción */}
                    <div
                      className={cx("fv-intro el-editable", isSelected("intro") && "is-sel")}
                      style={{ padding: 16, borderRadius: 8 }}
                      onClick={() => setSelected({ kind: "intro" })}
                    >
                      <span className="el-handle">Introducción · ✎ Editar</span>
                      <p className="fv-intro-kicker">{cfg.introTitulo}</p>
                      <p className="fv-intro-lead">{cfg.introTexto}</p>
                    </div>

                    {/* Bloques 3-6: Secciones del formulario (con zona de drop para widgets) */}
                    {(
                      [
                        ["1", cfg.sec1Titulo, "Correo electrónico, Nombre, Profesión, Cédula, Ocupación, Establecimiento, Domicilio, WhatsApp"],
                        ["2", cfg.sec2Titulo, "Nombre comercial, Lote, Caducidad, Forma farmacéutica, Contenido neto, Piezas, Distribuidor, Asociado, Factura"],
                        ["3", cfg.sec3Titulo, "Selector condicional: A (Cambios físicos) · B (Transporte) · C (Efectos fármaco) · D (Administrativo) · E (Biológico Excel)"],
                        ["4", cfg.sec4Titulo, "Observaciones, 4 imágenes, Video, Factura obligatoria"],
                      ] as const
                    ).map(([num, titulo, resumen]) => {
                      const extras = cfg.camposExtra.filter((f) => f.seccion === num);
                      return (
                        <div
                          key={num}
                          className={cx("el-sec-block el-editable", isSelected("sec", num) && "is-sel", dropTarget === num && "is-drop")}
                          onClick={() => setSelected({ kind: "sec", num })}
                          onDragOver={onSecDragOver(num)}
                          onDragLeave={() => setDropTarget(null)}
                          onDrop={onSecDrop(num)}
                        >
                          <span className="el-handle">Sección {num} · ✎ Editar o soltar widget</span>
                          <h3 className="fv-sec-h" style={{ marginTop: 0 }}>
                            {titulo}
                          </h3>
                          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{resumen}</p>
                          {extras.length ? (
                            <div className="el-extra-list">
                              {extras.map((f) => (
                                <div
                                  key={f.id}
                                  className={cx("el-extra-chip", isSelected("field", f.id) && "is-sel")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelected({ kind: "field", id: f.id });
                                  }}
                                >
                                  <span>
                                    <b>{f.etiqueta}</b> <small>({f.tipo}{f.requerido ? " *" : ""})</small>
                                  </span>
                                  <button
                                    type="button"
                                    className="el-chip-del"
                                    aria-label="Eliminar"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      deleteField(f.id);
                                    }}
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}

                    {/* Bloque 7: Evidencias y botón enviar */}
                    <div
                      className={cx("el-sec-block el-editable", isSelected("footer") && "is-sel")}
                      onClick={() => setSelected({ kind: "footer" })}
                    >
                      <span className="el-handle">Evidencias y envío · ✎ Editar</span>
                      <p style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 600 }}>{cfg.evidenciasTexto}</p>
                      <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--muted)" }}>{cfg.facturaEtiqueta} *</p>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 13.5 }}>☑ {cfg.confirmacionTexto}</strong>
                        <span className="btn btn-primary btn-sm">{cfg.botonEnviar}</span>
                      </div>
                    </div>

                    {/* Zona punteada clásica de Elementor para soltar widgets */}
                    <div
                      className={cx("el-dropzone", dropTarget === "4" && "is-drop")}
                      onDragOver={onSecDragOver("4")}
                      onDragLeave={() => setDropTarget(null)}
                      onDrop={onSecDrop("4")}
                      onClick={() => setSelected({ kind: "widgets" })}
                    >
                      <span className="el-drop-plus">+</span>
                      <span>Arrastra un widget aquí desde el panel izquierdo o haz clic para agregar un campo</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

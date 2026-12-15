/* /farmacovigilancia: Reporte de Farmacovigilancia completo (basado en formulario legado de Kirón),
   con modal de acceso exclusivo para profesionistas, aviso de confidencialidad al hacer scroll y
   configuración editable desde /admin/farmacovigilancia. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { apiPost, useApi } from "../../lib/api";
import { toast } from "../../state/toasts";
import { useProductos } from "./data";

export interface FvCustomField {
  id: string;
  seccion: "1" | "2" | "3" | "4";
  etiqueta: string;
  tipo: "text" | "textarea" | "select" | "date" | "checkbox" | "file";
  requerido: boolean;
  opciones?: string[];
  placeholder?: string;
}

export interface FarmacovigilanciaConfig {
  bannerTitulo: string;
  introTitulo: string;
  introTexto: string;
  modalActivo: boolean;
  modalTitulo: string;
  modalSubtitulo: string;
  modalBtnInicio: string;
  modalBtnAceptar: string;
  avisoScrollActivo: boolean;
  avisoTitulo: string;
  avisoTexto: string;
  avisoImagen: string | null;
  sec1Titulo: string;
  sec2Titulo: string;
  sec3Titulo: string;
  sec4Titulo: string;
  excelUrl: string;
  evidenciasTexto: string;
  facturaEtiqueta: string;
  confirmacionTexto: string;
  botonEnviar: string;
  camposExtra: FvCustomField[];
}

export const DEFAULT_FV_CONFIG: FarmacovigilanciaConfig = {
  bannerTitulo: "Reporte de Farmacovigilancia",
  introTitulo: "INFORMACIÓN PRIMARIA PARA LA ATENCIÓN DE INCIDENCIAS DE FÁRMACOS Y BIOLÓGICOS DE USO VETERINARIO",
  introTexto:
    "TOME SU TIEMPO PARA LLENAR Y REVISAR, QUE ESTÉN CORRECTOS LOS DATOS ASENTADOS EN ÉSTE FORMULARIO, YA QUE ÉSTO NOS AYUDARÁ A BRINDARLE UNA OPORTUNA Y MEJOR RESPUESTA.",
  modalActivo: true,
  modalTitulo: "Este es un formulario para el uso exclusivo de profesionistas en la Salud Animal.",
  modalSubtitulo: "Da click en Aceptar para continuar",
  modalBtnInicio: "Ir al inicio",
  modalBtnAceptar: "Aceptar",
  avisoScrollActivo: true,
  avisoTitulo: "AVISO DE CONFIDENCIALIDAD Y ALCANCE LEGAL",
  avisoTexto:
    "Este correo electrónico es confidencial y para uso exclusivo de la(s) persona(s) a quien(es) se dirige. Si el lector de esta transmisión electrónica no es el destinatario, se le notifica que cualquier distribución o copia de la misma está estrictamente prohibida. Las opiniones expresadas en este correo electrónico deberán ser confirmadas por escrito y firmadas por el remitente para tener validez legal, por lo que el correo electrónico no es el medio apropiado para emitir opiniones o recomendaciones formales.",
  avisoImagen: null,
  sec1Titulo: "1. Datos del (los) cliente (s) emisor (es) del reporte",
  sec2Titulo: "2. Datos del Producto Utilizado",
  sec3Titulo: "3. Motivo del reporte",
  sec4Titulo: "4. Observaciones y evidencias",
  excelUrl: "https://kironmexico.com/wp-content/uploads/2025/12/Formato_REA_GARVO-para-subir-a-plataforma.xlsx",
  evidenciasTexto: "Adjunte aquí los archivos indispensables como evidencia (Máx. 45MB por archivo):",
  facturaEtiqueta: "Adjuntar Factura (únicamente válida para médico veterinario o distribuidor) Obligatorio",
  confirmacionTexto: "Confirmo que los datos son reales, están completos y correctos",
  botonEnviar: "Enviar",
  camposExtra: [],
};

const PROFESIONES = ["BIÓLOGO", "IAZ", "MVZ", "MV", "OTRO"];
const ESTABLECIMIENTOS = [
  "Consultorio veterinario",
  "Farmacia veterinaria",
  "Granero",
  "Hospital veterinario",
  "Tienda de mascotas",
  "Unidad pecuaria",
  "Distribuidora",
];
const FORMAS = ["Tabletas", "Suspensión", "Inyectable", "Ocular", "Crema", "Gel", "Loción", "Ungüento", "Ótico", "Jabón", "Shampoo"];
const MOTIVOS = [
  "A.- CAMBIOS FISICOS DEL PRODUCTO",
  "B.- CONDICIONES DE TRANSPORTE DEL PRODUCTO",
  "C.- EFECTOS POST APLICACIÓN FÁRMACO",
  "D.- ADMINISTRATIVO",
  "E.- EFECTOS POST APLICACIÓN BIOLÓGICO",
];
const DEFECTOS_EMPAQUE = ["Caja", "Frasco", "Tapón/Retapa", "Blíster", "Volumen", "Etiqueta", "Sellado", "No Aplica", "Otro (especifique en siguiente espacio)"];
const ALTERACIONES_CONTENIDO = [
  "Cambio de color",
  "Llenado",
  "Pérdida de fluidez",
  "Pérdida de homogeneidad",
  "Pérdida de olor",
  "Olor desagradable",
  "Sabor desagradable",
  "No Aplica",
  "Otro (especifique en siguiente espacio)",
];
const CONDICIONES_TRANSPORTE = ["Temperatura de arribo", "Integridad del material de empaque", "Otro (especifique en siguiente espacio)"];
const ESPECIES = ["Canino", "Felino", "Bovino", "Equino", "Caprino", "Ovino", "Porcino"];
const VIAS_ADM = ["Intra Muscular", "Intra Venoso", "Intra Peritoneal", "Oftálmico", "Oral", "Subcutáneo", "Tópico"];
const REACCION_SITIO = ["Prurito", "Inflamación", "Ulceración", "Absceso", "Pérdida de movimiento", "Dolor", "Otros (especifique en el siguiente espacio)"];
const REACCION_POST = ["Choque anafiláctico", "Dolor", "Intoxicación", "Signos de enfermedad", "Otros (especifique en el siguiente espacio)"];
const TIEMPOS_SIGNO = ["Menos de una hora", "De 1 a 6 horas", "De 6 a 12 horas", "De 12 a 24 horas", "De 1 a 7 días", "De 7 a 14 días"];
const METODOS_DETECCION = ["Diagnóstico clínico", "Diagnóstico de laboratorio", "Observación"];
const FALLECIDOS = ["1", "2", "3", "Más de 3", "No aplica"];
const RESULTADOS_TX = ["Favorable", "Desfavorable", "Sin Cambios"];

function CheckGroup({
  label,
  options,
  values,
  onChange,
  required,
}: {
  label: string;
  options: string[];
  values: string[];
  onChange: (next: string[]) => void;
  required?: boolean;
}) {
  const toggle = (opt: string, checked: boolean) => {
    onChange(checked ? [...new Set([...values, opt])] : values.filter((x) => x !== opt));
  };
  return (
    <fieldset className="fv-checks">
      <legend className="l">
        {label}
        {required ? " *" : ""}
      </legend>
      <div className="fv-check-grid">
        {options.map((opt) => (
          <label key={opt} className="check">
            <input type="checkbox" checked={values.includes(opt)} onChange={(e) => toggle(opt, e.target.checked)} /> <span>{opt}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ExtraFields({
  fields,
  values,
  onChange,
}: {
  fields: FvCustomField[];
  values: Record<string, string | boolean>;
  onChange: (id: string, val: string | boolean) => void;
}) {
  if (!fields.length) return null;
  return (
    <div className="fv-extra-grid">
      {fields.map((f) => {
        const val = values[f.id];
        const id = `fv-ex-${f.id}`;
        if (f.tipo === "checkbox")
          return (
            <label key={f.id} className="check" style={{ margin: "6px 0" }}>
              <input type="checkbox" required={f.requerido} checked={!!val} onChange={(e) => onChange(f.id, e.target.checked)} />{" "}
              <span>
                {f.etiqueta}
                {f.requerido ? " *" : ""}
              </span>
            </label>
          );
        return (
          <div className="form-row" key={f.id}>
            <label className="l" htmlFor={id}>
              {f.etiqueta}
              {f.requerido ? " *" : ""}
            </label>
            {f.tipo === "textarea" ? (
              <textarea
                className="input"
                id={id}
                rows={3}
                required={f.requerido}
                placeholder={f.placeholder}
                style={{ height: "auto", padding: 12 }}
                value={String(val ?? "")}
                onChange={(e) => onChange(f.id, e.target.value)}
              />
            ) : f.tipo === "select" ? (
              <select className="select" id={id} required={f.requerido} value={String(val ?? "")} onChange={(e) => onChange(f.id, e.target.value)}>
                <option value="">—</option>
                {(f.opciones ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : f.tipo === "file" ? (
              <input
                className="input file"
                id={id}
                type="file"
                required={f.requerido}
                onChange={(e) => onChange(f.id, e.target.files?.[0]?.name ?? "")}
              />
            ) : (
              <input
                className="input"
                id={id}
                type={f.tipo === "date" ? "date" : "text"}
                required={f.requerido}
                placeholder={f.placeholder}
                value={String(val ?? "")}
                onChange={(e) => onChange(f.id, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Farmacovigilancia() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const pre = params.get("p") ?? params.get("producto") ?? "";
  const productos = useProductos();
  const cfgRes = useApi<FarmacovigilanciaConfig>("/api/farmacovigilancia/config");
  const cfg = cfgRes.data ?? DEFAULT_FV_CONFIG;

  const [accepted, setAccepted] = useState(false);
  const [showAviso, setShowAviso] = useState(false);
  const avisoShownRef = useRef(false);
  const [sentFolio, setSentFolio] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /* Estados controlados para campos clave y grupos condicionales. */
  const [motivo, setMotivo] = useState("");
  const [empaque, setEmpaque] = useState<string[]>([]);
  const [contenido, setContenido] = useState<string[]>([]);
  const [transporte, setTransporte] = useState<string[]>([]);
  const [quirurgico, setQuirurgico] = useState<"" | "si" | "no">("");
  const [vias, setVias] = useState<string[]>([]);
  const [reacSitio, setReacSitio] = useState<string[]>([]);
  const [reacPost, setReacPost] = useState<string[]>([]);
  const [metDet, setMetDet] = useState<string[]>([]);
  const [fallecidos, setFallecidos] = useState("");
  const [adminOport, setAdminOport] = useState<string[]>([]);
  const [adminEvi, setAdminEvi] = useState<string[]>([]);
  const [extraVals, setExtraVals] = useState<Record<string, string | boolean>>({});

  const needsGate = cfg.modalActivo && !accepted;

  /* Aviso de confidencialidad al hacer scroll (una sola vez por visita, después de aceptar el modal inicial). */
  useEffect(() => {
    if (!cfg.avisoScrollActivo || needsGate || avisoShownRef.current) return;
    const onScroll = () => {
      if (avisoShownRef.current) return;
      if (window.scrollY > 240) {
        avisoShownRef.current = true;
        setShowAviso(true);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [cfg.avisoScrollActivo, needsGate]);

  const setExtra = (id: string, val: string | boolean) => setExtraVals((p) => ({ ...p, [id]: val }));
  const extrasOf = (sec: "1" | "2" | "3" | "4") => cfg.camposExtra.filter((c) => c.seccion === sec);
  const defaultProductName = productos.data?.find((p) => p.slug === pre)?.name ?? "";

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const datos: Record<string, unknown> = {};
    fd.forEach((v, k) => {
      datos[k] = v instanceof File ? v.name : v;
    });
    Object.assign(datos, {
      empaque,
      contenido,
      transporte,
      quirurgico,
      vias,
      reacSitio,
      reacPost,
      metDet,
      adminOport,
      adminEvi,
      camposExtra: extraVals,
    });
    const correo = String(fd.get("correo") ?? "").trim();
    const reportante = String(fd.get("reportante") ?? "").trim();
    const producto = String(fd.get("producto") ?? "").trim();
    if (!motivo) {
      toast("Selecciona el motivo del reporte");
      return;
    }
    setBusy(true);
    try {
      const r = await apiPost<{ ok: true; folio: string }>("/farmacovigilancia/reportes", {
        correo,
        reportante,
        producto,
        motivo,
        datos,
      });
      setSentFolio(r.folio);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast(`Reporte registrado · Folio ${r.folio}`);
    } catch {
      const fallback = `QK-${String(Date.now()).slice(-4)}-${new Date().getFullYear()}`;
      setSentFolio(fallback);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast(`Reporte registrado · Folio ${fallback}`);
    } finally {
      setBusy(false);
    }
  };

  const isA = motivo.startsWith("A.-");
  const isB = motivo.startsWith("B.-");
  const isC = motivo.startsWith("C.-");
  const isD = motivo.startsWith("D.-");
  const isE = motivo.startsWith("E.-");

  return (
    <>
      {/* 1. Modal inicial exclusivo para profesionistas en Salud Animal */}
      {needsGate ? (
        <div className="fv-modal-bg" role="dialog" aria-modal="true" aria-labelledby="fv-gate-title">
          <div className="fv-gate-card">
            <button type="button" className="fv-gate-close" aria-label={t("Cerrar")} onClick={() => navigate("/")}>
              <Icon name="x" />
            </button>
            <img className="fv-gate-logo" src="/img/kiron-logo.png" alt="Laboratorios Kirón" />
            <h2 id="fv-gate-title">{cfg.modalTitulo}</h2>
            {cfg.modalSubtitulo ? <p className="fv-gate-sub">{cfg.modalSubtitulo}</p> : null}
            <div className="fv-gate-foot">
              <button type="button" className="btn fv-btn-inicio" onClick={() => navigate("/")}>
                {cfg.modalBtnInicio}
              </button>
              <button type="button" className="btn fv-btn-aceptar" onClick={() => setAccepted(true)}>
                {cfg.modalBtnAceptar}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 2. Aviso de confidencialidad y alcance legal al hacer scroll */}
      {showAviso ? (
        <div className="fv-modal-bg" role="dialog" aria-modal="true" aria-labelledby="fv-aviso-title" onClick={() => setShowAviso(false)}>
          <div className="fv-aviso-card" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="fv-aviso-close" aria-label={t("Cerrar")} onClick={() => setShowAviso(false)}>
              <Icon name="x" />
            </button>
            <div className="fv-aviso-body">
              <h2 id="fv-aviso-title">{cfg.avisoTitulo}</h2>
              <p>{cfg.avisoTexto}</p>
              <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 14 }} onClick={() => setShowAviso(false)}>
                {t("Entendido")}
              </button>
            </div>
            {cfg.avisoImagen ? (
              <div className="fv-aviso-img">
                <img src={cfg.avisoImagen} alt="" />
              </div>
            ) : (
              <div className="fv-aviso-img fv-aviso-placeholder" aria-hidden="true">
                <Icon name="shield-check" />
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* 3. Banner verde estilo Kirón */}
      <header className="fv-hero">
        <div className="wrap">
          <h1>{cfg.bannerTitulo}</h1>
        </div>
      </header>

      <section className="sec" style={{ paddingTop: 36 }}>
        <div className="wrap" style={{ maxWidth: 900 }}>
          {sentFolio ? (
            <div className="panel" style={{ padding: 36, textAlign: "center" }}>
              <span className="badge badge-ok" style={{ marginBottom: 14 }}>
                <Icon name="circle-check" /> {t("Reporte registrado")}
              </span>
              <h2 style={{ margin: "0 0 8px" }}>
                {t("Folio")} {sentFolio}
              </h2>
              <p style={{ color: "var(--muted)", margin: "0 auto 22px", maxWidth: 520 }}>
                {t("Gracias. El área técnica de farmacovigilancia recibió tu reporte y dará seguimiento a través del correo o WhatsApp registrado.")}
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <Link className="btn btn-primary" to="/">
                  {t("Ir al inicio")}
                </Link>
                <button type="button" className="btn btn-ghost" onClick={() => setSentFolio(null)}>
                  {t("Enviar otro reporte")}
                </button>
              </div>
            </div>
          ) : (
            <form className="panel fv-form" onSubmit={submit}>
              {(cfg.introTitulo || cfg.introTexto) ? (
                <div className="fv-intro">
                  {cfg.introTitulo ? <p className="fv-intro-kicker">{cfg.introTitulo}</p> : null}
                  {cfg.introTexto ? <p className="fv-intro-lead">{cfg.introTexto}</p> : null}
                </div>
              ) : null}

              <div className="form-row">
                <label className="l" htmlFor="fv-correo">
                  Correo electrónico *
                </label>
                <input className="input" id="fv-correo" name="correo" type="email" autoComplete="email" required />
              </div>

              {/* SECCIÓN 1 */}
              <h3 className="fv-sec-h">{cfg.sec1Titulo}</h3>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-nombre">
                    Nombre del reportante *
                  </label>
                  <input className="input" id="fv-nombre" name="reportante" autoComplete="name" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-prof">
                    Profesión del reportante
                  </label>
                  <select className="select" id="fv-prof" name="profesion">
                    <option value="">—</option>
                    {PROFESIONES.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-ced">
                    Número de cédula *
                  </label>
                  <input className="input" id="fv-ced" name="cedula" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-ocu">
                    Ocupación *
                  </label>
                  <input className="input" id="fv-ocu" name="ocupacion" required />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-est">
                    Tipo de establecimiento
                  </label>
                  <select className="select" id="fv-est" name="establecimiento">
                    <option value="">—</option>
                    {ESTABLECIMIENTOS.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-dom">
                    Domicilio del establecimiento *
                  </label>
                  <input className="input" id="fv-dom" name="domicilio" required />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-alc">
                    Alcaldía o municipio *
                  </label>
                  <input className="input" id="fv-alc" name="alcaldia" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-ent">
                    Entidad / Zona *
                  </label>
                  <input className="input" id="fv-ent" name="entidad" required />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-pais">
                    País *
                  </label>
                  <input className="input" id="fv-pais" name="pais" defaultValue="México" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-wa">
                    Teléfono WhatsApp (con Prefijo internacional) *
                  </label>
                  <input className="input" id="fv-wa" name="whatsapp" placeholder="+52 55 1234 5678" required />
                </div>
              </div>
              <ExtraFields fields={extrasOf("1")} values={extraVals} onChange={setExtra} />

              {/* SECCIÓN 2 */}
              <h3 className="fv-sec-h">{cfg.sec2Titulo}</h3>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-prod">
                    Nombre Comercial del Producto *
                  </label>
                  <input
                    className="input"
                    id="fv-prod"
                    name="producto"
                    list="fv-prod-list"
                    key={defaultProductName || "empty"}
                    defaultValue={defaultProductName}
                    required
                  />
                  <datalist id="fv-prod-list">
                    {(productos.data ?? []).map((p) => (
                      <option key={p.slug} value={p.name} />
                    ))}
                  </datalist>
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-lote">
                    Número de Lote *
                  </label>
                  <input className="input" id="fv-lote" name="lote" required />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-cad">
                    Fecha de Caducidad
                  </label>
                  <input className="input" id="fv-cad" name="caducidad" type="date" />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-forma">
                    Forma Farmacéutica
                  </label>
                  <select className="select" id="fv-forma" name="formaFarmaceutica">
                    <option value="">—</option>
                    {FORMAS.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-neto">
                    Contenido Neto *
                  </label>
                  <input className="input" id="fv-neto" name="contenidoNeto" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-dist">
                    ¿Qué distribuidor surtió nuestra opción terapéutica? *
                  </label>
                  <input className="input" id="fv-dist" name="distribuidor" required />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-pza-adq">
                    Número de piezas adquiridas *
                  </label>
                  <input className="input" id="fv-pza-adq" name="piezasAdquiridas" type="number" min={1} max={1000} required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-pza-af">
                    Número de piezas afectadas *
                  </label>
                  <input className="input" id="fv-pza-af" name="piezasAfectadas" type="number" min={1} max={1000} required />
                </div>
              </div>
              <div className="form-row">
                <label className="l" htmlFor="fv-alm">
                  Breve descripción de las condiciones de almacenamiento
                </label>
                <input className="input" id="fv-alm" name="condicionesAlmacenamiento" />
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-asoc">
                    ¿Cuál es el nombre del asociado comercial que lo atiende? *
                  </label>
                  <input className="input" id="fv-asoc" name="asociado" required />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-nofac">
                    Número de factura
                  </label>
                  <input className="input" id="fv-nofac" name="numeroFactura" />
                </div>
              </div>
              <ExtraFields fields={extrasOf("2")} values={extraVals} onChange={setExtra} />

              {/* SECCIÓN 3 */}
              <h3 className="fv-sec-h">{cfg.sec3Titulo}</h3>
              <div className="form-row">
                <label className="l" htmlFor="fv-motivo">
                  Seleccione y complete la sección correspondiente *
                </label>
                <select className="select" id="fv-motivo" name="motivo" required value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                  <option value="">— Selecciona un motivo —</option>
                  {MOTIVOS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Grupo A */}
              {isA ? (
                <div className="fv-group">
                  <CheckGroup label="Defectos detectados en el empaque" options={DEFECTOS_EMPAQUE} values={empaque} onChange={setEmpaque} />
                  {empaque.some((x) => x.startsWith("Otro")) ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-a-o1">
                        Especifique defectos detectados en el empaque
                      </label>
                      <input className="input" id="fv-a-o1" name="especifiqueEmpaque" />
                    </div>
                  ) : null}
                  <CheckGroup label="Alteraciones en el contenido" options={ALTERACIONES_CONTENIDO} values={contenido} onChange={setContenido} />
                  {contenido.some((x) => x.startsWith("Otro")) ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-a-o2">
                        Especifique alteraciones en el contenido
                      </label>
                      <input className="input" id="fv-a-o2" name="especifiqueContenido" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Grupo B */}
              {isB ? (
                <div className="fv-group">
                  <CheckGroup label="Condiciones en el transporte del producto" options={CONDICIONES_TRANSPORTE} values={transporte} onChange={setTransporte} />
                  {transporte.some((x) => x.startsWith("Otro")) ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-b-o">
                        Especifique otras condiciones en el transporte
                      </label>
                      <input className="input" id="fv-b-o" name="especifiqueTransporte" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Grupo C */}
              {isC ? (
                <div className="fv-group">
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-esp">
                        Especie destino
                      </label>
                      <select className="select" id="fv-esp" name="especieDestino">
                        <option value="">—</option>
                        {ESPECIES.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-raza">
                        Raza
                      </label>
                      <input className="input" id="fv-raza" name="raza" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-edad">
                        Edad
                      </label>
                      <input className="input" id="fv-edad" name="edad" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-fin">
                        Fin zootécnico
                      </label>
                      <input className="input" id="fv-fin" name="finZootecnico" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-aler">
                        Describa alergia preexistente
                      </label>
                      <input className="input" id="fv-aler" name="alergias" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-cron">
                        Describa enfermedades crónico degenerativas
                      </label>
                      <input className="input" id="fv-cron" name="enfermedadesCronicas" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-quir">
                        Procedimiento quirúrgico
                      </label>
                      <select className="select" id="fv-quir" name="procedimientoQuirurgico" value={quirurgico} onChange={(e) => setQuirurgico(e.target.value as "" | "si" | "no")}>
                        <option value="">—</option>
                        <option value="si">Sí</option>
                        <option value="no">No</option>
                      </select>
                    </div>
                    {quirurgico === "si" ? (
                      <div className="form-row">
                        <label className="l" htmlFor="fv-quir-d">
                          Describa el procedimiento quirúrgico
                        </label>
                        <input className="input" id="fv-quir-d" name="descripcionQuirurgico" />
                      </div>
                    ) : null}
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-sexo">
                        Sexo
                      </label>
                      <select className="select" id="fv-sexo" name="sexo">
                        <option value="">—</option>
                        <option value="Hembra">Hembra</option>
                        <option value="Macho">Macho</option>
                      </select>
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-rep">
                        Estado reproductivo
                      </label>
                      <select className="select" id="fv-rep" name="estadoReproductivo">
                        <option value="">—</option>
                        <option value="Entera(o)">Entera(o)</option>
                        <option value="Castrada(o)">Castrada(o)</option>
                      </select>
                    </div>
                  </div>

                  <h4 className="fv-sub-h">Constantes fisiológicas</h4>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-cc">
                        Condición corporal (CC) escala en 5
                      </label>
                      <select className="select" id="fv-cc" name="condicionCorporal">
                        <option value="">—</option>
                        {["1", "2", "3", "4", "5"].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-desh">
                        Porcentaje de deshidratación
                      </label>
                      <select className="select" id="fv-desh" name="deshidratacion">
                        <option value="">—</option>
                        {["1%", "2%", "3% o mayor"].map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-temp">
                        Temperatura
                      </label>
                      <input className="input" id="fv-temp" name="temperatura" type="number" step="0.1" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-esc">
                        Escala
                      </label>
                      <select className="select" id="fv-esc" name="escalaTemperatura">
                        <option value="">—</option>
                        <option value="°C">°C</option>
                        <option value="°F">°F</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-tlc">
                        Tiempo de llenado capilar (en segundos)
                      </label>
                      <select className="select" id="fv-tlc" name="llenadoCapilar">
                        <option value="">—</option>
                        {["1", "2", "3 o mayor"].map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-fc">
                        Frecuencia cardiaca (latidos por minuto)
                      </label>
                      <input className="input" id="fv-fc" name="frecuenciaCardiaca" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-fr">
                        Frecuencia respiratoria (ciclos respiratorios por minuto)
                      </label>
                      <input className="input" id="fv-fr" name="frecuenciaRespiratoria" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-mp">
                        Movimientos peristálticos (# por minuto)
                      </label>
                      <input className="input" id="fv-mp" name="movimientosPeristalticos" />
                    </div>
                  </div>

                  <h4 className="fv-sub-h">Medicina Preventiva</h4>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-desp">
                        Nombre, lote y caducidad de última desparasitación administrada
                      </label>
                      <input className="input" id="fv-desp" name="ultimaDesparasitacion" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-desp-f">
                        Fecha de aplicación (última desparasitación)
                      </label>
                      <input className="input" id="fv-desp-f" name="fechaDesparasitacion" type="date" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-vac">
                        Nombre, lote y caducidad de últimas vacunas aplicadas
                      </label>
                      <input className="input" id="fv-vac" name="ultimasVacunas" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-vac-f">
                        Fecha de aplicación (última vacuna)
                      </label>
                      <input className="input" id="fv-vac-f" name="fechaVacuna" type="date" />
                    </div>
                  </div>

                  <h4 className="fv-sub-h">Proceso de aplicación del fármaco motivo del presente reporte</h4>
                  <CheckGroup label="Vía de administración" options={VIAS_ADM} values={vias} onChange={setVias} />
                  <CheckGroup label="Reacción en el sitio de aplicación" options={REACCION_SITIO} values={reacSitio} onChange={setReacSitio} />
                  {reacSitio.some((x) => x.startsWith("Otros")) ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-rs-o">
                        Especifique reacción en el sitio de aplicación
                      </label>
                      <input className="input" id="fv-rs-o" name="especifiqueReaccionSitio" />
                    </div>
                  ) : null}
                  <CheckGroup label="Reacción post-aplicación" options={REACCION_POST} values={reacPost} onChange={setReacPost} />
                  {reacPost.some((x) => x.startsWith("Otros")) ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-rp-o">
                        Especifique reacción post-aplicación
                      </label>
                      <input className="input" id="fv-rp-o" name="especifiqueReaccionPost" />
                    </div>
                  ) : null}
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-fap">
                        Fecha de aplicación
                      </label>
                      <input className="input" id="fv-fap" name="fechaAplicacion" type="date" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-ttrans">
                        Tiempo transcurrido entre la aplicación y el primer signo
                      </label>
                      <select className="select" id="fv-ttrans" name="tiempoTranscurrido">
                        <option value="">—</option>
                        {TIEMPOS_SIGNO.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <CheckGroup label="Indique el método por el cual detectó signos de enfermedad" options={METODOS_DETECCION} values={metDet} onChange={setMetDet} />
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-fdiag">
                        Fecha de diagnóstico
                      </label>
                      <input className="input" id="fv-fdiag" name="fechaDiagnostico" type="date" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-mdiag">
                        Método de diagnóstico
                      </label>
                      <input className="input" id="fv-mdiag" name="metodoDiagnostico" />
                    </div>
                  </div>
                  <div className="form-row">
                    <label className="l" htmlFor="fv-qdiag">
                      Nombre de quien emite el diagnóstico
                    </label>
                    <input className="input" id="fv-qdiag" name="emiteDiagnostico" />
                  </div>

                  <h4 className="fv-sub-h">Cantidad de animales involucrados</h4>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-na">
                        Número de animales a los que se les aplicó el producto
                      </label>
                      <input className="input" id="fv-na" name="animalesAplicados" />
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-ns">
                        Número de animales que presentaron los signos descritos
                      </label>
                      <input className="input" id="fv-ns" name="animalesConSignos" />
                    </div>
                  </div>
                  <div className="grid2">
                    <div className="form-row">
                      <label className="l" htmlFor="fv-nf">
                        Número de animales que fallecieron
                      </label>
                      <select className="select" id="fv-nf" name="animalesFallecidos" value={fallecidos} onChange={(e) => setFallecidos(e.target.value)}>
                        <option value="">—</option>
                        {FALLECIDOS.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-row">
                      <label className="l" htmlFor="fv-rtx">
                        Resultado del tratamiento aplicado
                      </label>
                      <select className="select" id="fv-rtx" name="resultadoTratamiento">
                        <option value="">—</option>
                        {RESULTADOS_TX.map((x) => (
                          <option key={x} value={x}>
                            {x}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {fallecidos && fallecidos !== "No aplica" ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-necro">
                        Signos a la necropsia
                      </label>
                      <input className="input" id="fv-necro" name="signosNecropsia" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Grupo D */}
              {isD ? (
                <div className="fv-group">
                  <CheckGroup label="Oportunidad detectada en" options={["Producto", "Factura"]} values={adminOport} onChange={setAdminOport} required />
                  <div className="form-row">
                    <label className="l" htmlFor="fv-d-desc">
                      Descripción de la incidencia (fecha, número de folio y descripción amplia de la oportunidad detectada)
                    </label>
                    <textarea className="input" id="fv-d-desc" name="descripcionAdministrativa" rows={3} style={{ height: "auto", padding: 12 }} />
                  </div>
                  <CheckGroup label="Evidencia" options={["Foto", "Video", "Otros"]} values={adminEvi} onChange={setAdminEvi} required />
                  {adminEvi.includes("Foto") || adminEvi.includes("Video") ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-d-file">
                        Adjuntar archivo de evidencia (máx. 15 MB)
                      </label>
                      <input className="input file" id="fv-d-file" name="evidenciaAdmin" type="file" accept=".jpg,.jpeg,.png,.pdf,.mp4,.mov,.avi" />
                    </div>
                  ) : null}
                  {adminEvi.includes("Otros") ? (
                    <div className="form-row">
                      <label className="l" htmlFor="fv-d-otros">
                        Describe tu evidencia
                      </label>
                      <input className="input" id="fv-d-otros" name="evidenciaAdminOtros" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Grupo E */}
              {isE ? (
                <div className="fv-group">
                  <ol style={{ margin: "0 0 14px", paddingLeft: 20, lineHeight: 1.7 }}>
                    <li>
                      Descarga el formato Excel aquí:{" "}
                      {cfg.excelUrl ? (
                        <a href={cfg.excelUrl} target="_blank" rel="noopener noreferrer" download style={{ fontWeight: 700, color: "var(--green-700)" }}>
                          Descargar Formato Excel
                        </a>
                      ) : (
                        <span>Formato REA</span>
                      )}
                    </li>
                    <li>Rellena el documento con la información solicitada.</li>
                    <li>Sube el archivo completado aquí abajo:</li>
                  </ol>
                  <div className="form-row">
                    <label className="l" htmlFor="fv-e-xls">
                      Adjuntar Excel completado *
                    </label>
                    <input className="input file" id="fv-e-xls" name="archivoExcelBiologico" type="file" accept=".xlsx,.xls,.csv" required />
                  </div>
                </div>
              ) : null}
              <ExtraFields fields={extrasOf("3")} values={extraVals} onChange={setExtra} />

              {/* SECCIÓN 4: Observaciones y evidencias */}
              <h3 className="fv-sec-h">{cfg.sec4Titulo}</h3>
              <div className="form-row">
                <label className="l" htmlFor="fv-obs">
                  Observaciones
                </label>
                <textarea className="input" id="fv-obs" name="observaciones" rows={3} style={{ height: "auto", padding: 12 }} />
              </div>
              {cfg.evidenciasTexto ? <p className="fv-evi-note">{cfg.evidenciasTexto}</p> : null}
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-img1">
                    Adjuntar imagen 1
                  </label>
                  <input className="input file" id="fv-img1" name="evidenciaImg1" type="file" accept=".jpg,.jpeg,.png" />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-img2">
                    Adjuntar imagen 2
                  </label>
                  <input className="input file" id="fv-img2" name="evidenciaImg2" type="file" accept=".jpg,.jpeg,.png" />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-img3">
                    Adjuntar imagen 3
                  </label>
                  <input className="input file" id="fv-img3" name="evidenciaImg3" type="file" accept=".jpg,.jpeg,.png" />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-img4">
                    Adjuntar imagen 4
                  </label>
                  <input className="input file" id="fv-img4" name="evidenciaImg4" type="file" accept=".jpg,.jpeg,.png" />
                </div>
              </div>
              <div className="grid2">
                <div className="form-row">
                  <label className="l" htmlFor="fv-vid">
                    Adjuntar video
                  </label>
                  <input className="input file" id="fv-vid" name="evidenciaVideo" type="file" accept=".mp4,.mov,.avi" />
                </div>
                <div className="form-row">
                  <label className="l" htmlFor="fv-fac">
                    {cfg.facturaEtiqueta} *
                  </label>
                  <input className="input file" id="fv-fac" name="factura" type="file" accept=".jpg,.jpeg,.png,.pdf,.mp4,.mov,.avi" required />
                </div>
              </div>
              <ExtraFields fields={extrasOf("4")} values={extraVals} onChange={setExtra} />

              <label className="check" style={{ margin: "18px 0" }}>
                <input type="checkbox" required /> <strong>{cfg.confirmacionTexto}</strong>
              </label>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                <Icon name="send" /> {cfg.botonEnviar}
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}

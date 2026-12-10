/* Nuevo curso (APP.courseNew, courseModAdd, courseModDel, courseCover, courseSave). Se crea como borrador y abre el
   editor. El precio es informativo: no se cobra en línea ni da acceso. */
import { useState, type FormEvent } from "react";
import type { AdminCourseList, CourseKind, EditorCourseCreateRequest, EditorCourseDetail } from "@kiron/shared";
import { Icon } from "../../../components/Icon";
import { Notice } from "../../../components/ui";
import { useT } from "../../../i18n";
import { apiPost } from "../../../lib/api";
import { closeModal, openModal } from "../../../state/modal";
import { navigate } from "../../../state/session";
import { toast } from "../../../state/toasts";
import { bumpAdmin, readImage, useAdminApi } from "../common";

export const NIVELES = ["Todos los niveles", "Básico", "Intermedio", "Avanzado"] as const;
export const MAX_MODULES = 12;
export const MAX_LESSONS = 60;

/* Validación de precios compartida con "Datos del curso". Devuelve el mensaje de error o "". */
export function priceError(precio: number, regular: number): string {
  if (![precio, regular].every((x) => Number.isInteger(x) && x >= 0)) return "Los precios van en pesos enteros, 0 si es gratuito.";
  if (precio > regular && regular > 0) return "El precio de oferta no puede ser mayor que el regular.";
  return "";
}

export function useCategories(current?: string): string[] {
  const { data } = useAdminApi<AdminCourseList>("/admin/cursos");
  const cats = new Set((data?.items ?? []).map((r) => r.cat).filter(Boolean));
  cats.add("Curso independiente");
  if (current) cats.add(current);
  return [...cats];
}

export const coverMsgs = { type: "La portada debe ser JPG, PNG o WebP", size: "La portada pesa más de 2 MB" };
export const COVER_RX = /^image\/(jpeg|png|webp)$/;

export function CourseNewForm() {
  const t = useT();
  const [f, setF] = useState({
    titulo: "",
    tituloEn: "",
    tipo: "Curso" as CourseKind,
    instructor: "",
    nivel: NIVELES[0] as string,
    precioRegular: "0",
    precio: "0",
    totalModulos: "4",
    leccionesPorModulo: "0",
  });
  const [portada, setPortada] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const nMods = Number(f.totalModulos);
    const nLes = Number(f.leccionesPorModulo);
    const pe = priceError(Number(f.precio), Number(f.precioRegular));
    let msg = "";
    if (!f.titulo.trim() || !f.tituloEn.trim()) msg = "Escribe el título en español y en inglés.";
    else if (!f.instructor.trim()) msg = "Escribe el nombre del autor o ponente.";
    else if (pe) msg = pe;
    else if (!Number.isInteger(nMods) || nMods < 1 || nMods > MAX_MODULES) msg = `El total de módulos debe estar entre 1 y ${MAX_MODULES}.`;
    else if (!Number.isInteger(nLes) || nLes < 0 || nLes > MAX_LESSONS) msg = `Las lecciones por módulo van de 0 (por definir) a ${MAX_LESSONS}.`;
    if (msg) {
      setErr(msg);
      return;
    }
    const modulos = Array.from({ length: nMods }, (_, i) => ({ nombre: `Módulo ${i + 1}`, lecciones: nLes }));
    const body: EditorCourseCreateRequest = {
      titulo: f.titulo.trim(),
      tituloEn: f.tituloEn.trim(),
      tipo: f.tipo,
      categoria: "Curso independiente",
      instructor: f.instructor.trim(),
      nivel: f.nivel,
      precioRegular: Number(f.precioRegular) || Number(f.precio),
      precio: Number(f.precio),
      modulos,
      portada,
    };
    setBusy(true);
    try {
      const d = await apiPost<EditorCourseDetail>("/admin/editor/cursos", body);
      bumpAdmin();
      closeModal();
      navigate(`/admin/academia/editor/${d.curso.id}/0/0`);
      toast("Curso creado y publicado. Las lecciones se desbloquearán conforme cargues el contenido.");
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "No se pudo crear el curso.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="modal-b" id="fCur" noValidate onSubmit={submit}>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="cTi">{t("Título en español")}</label>
          <input className="input" id="cTi" maxLength={140} required value={f.titulo} onChange={set("titulo")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="cTe">{t("Título en inglés")}</label>
          <input className="input" id="cTe" maxLength={140} required value={f.tituloEn} onChange={set("tituloEn")} />
        </div>
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="cTy">{t("Tipo")}</label>
          <select className="input" id="cTy" value={f.tipo} onChange={set("tipo")}>
            <option value="Curso">{t("Curso")}</option>
            <option value="Diplomado">{t("Diplomado")}</option>
          </select>
        </div>
        <div className="form-row">
          <label className="l" htmlFor="cNi">{t("Nivel de dificultad")}</label>
          <select className="input" id="cNi" value={f.nivel} onChange={set("nivel")}>
            {NIVELES.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <label className="l" htmlFor="cIn">{t("Autor o ponente (solo se muestra)")}</label>
        <input className="input" id="cIn" maxLength={120} required autoComplete="off" value={f.instructor} onChange={set("instructor")} />
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="cPr">{t("Precio regular en MXN (informativo)")}</label>
          <input className="input" type="number" id="cPr" min={0} step={1} required value={f.precioRegular} onChange={set("precioRegular")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="cPo">{t("Precio de oferta en MXN (0 = gratuito)")}</label>
          <input className="input" type="number" id="cPo" min={0} step={1} required value={f.precio} onChange={set("precio")} />
        </div>
      </div>
      <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "-12px 0 16px" }}>
        {t("El precio solo se muestra. No se cobra en línea ni da acceso: el médico solicita y el equipo aprueba su inscripción.")} {t("IVA por confirmar")}.
      </p>
      <div className="form-row">
        <label className="l" htmlFor="cPt">{t("Imagen destacada (JPG, PNG o WebP, máximo 2 MB)")}</label>
        <input
          className="input file"
          type="file"
          id="cPt"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const input = e.currentTarget;
            const url = await readImage(input.files?.[0], COVER_RX, 2 * 1024 * 1024, coverMsgs);
            if (!url) input.value = "";
            setPortada(url);
          }}
        />
      </div>
      <div className="grid2">
        <div className="form-row">
          <label className="l" htmlFor="cModTotal">{t("Total de módulos programados")}</label>
          <input className="input" id="cModTotal" type="number" min={1} max={MAX_MODULES} value={f.totalModulos} onChange={set("totalModulos")} />
        </div>
        <div className="form-row">
          <label className="l" htmlFor="cModLes">{t("Lecciones iniciales por módulo (0 = Próximamente)")}</label>
          <input className="input" id="cModLes" type="number" min={0} max={MAX_LESSONS} value={f.leccionesPorModulo} onChange={set("leccionesPorModulo")} />
        </div>
      </div>
      <Notice style={{ marginBottom: 18 }}>
        {t("El curso se crea publicado. Si aún no sabes el total de lecciones, déjalo en 0 y el alumno verá el aviso de Próximamente; las lecciones se desbloquean conforme subas el contenido o según su fecha.")}
      </Notice>
      {err ? (
        <p className="err" role="alert" style={{ color: "#b42318", fontSize: 13.5, marginBottom: 12 }}>
          {t(err)}
        </p>
      ) : null}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
        <Icon name="plus" /> {t("Crear curso y abrir el editor")}
      </button>
    </form>
  );
}

export const openCourseNew = () => openModal({ title: "Nuevo curso", content: <CourseNewForm /> });

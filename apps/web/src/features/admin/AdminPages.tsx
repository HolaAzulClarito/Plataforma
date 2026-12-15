/* Páginas del administrador (rol admin), dentro de AdminShell. Fuente legacy: admin(), adminShell(), adminAcademia(t),
   ceView() y las acciones APP.* del demo v2.4.1. Rutas: /admin/*, /admin/academia/:tab y
   /admin/academia/editor/:ci/:mi/:li (ci = id del curso en el editor; mi = módulo, "datos" o "examen"). */
import { Navigate, useParams } from "react-router";
import { AcademiaAdmin, isAcademiaTab } from "./academia/Academia";
import { BannerEditorPage } from "./BannerEditor";
import { BannersPage } from "./Banners";
import { ClubPage } from "./Club";
import { ConstanciaRefPage } from "./constancias/ConstanciaRef";
import { ConstanciasPage, leerRutaConstancias, rutaConstancias } from "./constancias/Constancias";
import { EditorView } from "./editor/Editor";
import { FarmacovigilanciaEditorPage } from "./FarmacovigilanciaEditor";
import { PaginasPage } from "./Paginas";
import { ProductoEditorPage } from "./productos/ProductoEditor";
import { ProductosPage } from "./productos/Productos";
import { RepresentantesPage } from "./Representantes";
import { AdminShell, type AdminSection } from "./Shell";
import { TableroPage } from "./Tablero";
import { UsuariosPage } from "./Usuarios";
import { WebinarEditorPage } from "./WebinarEditor";
import { WebinarsPage } from "./Webinars";

export function AdminPage() {
  const parts = (useParams()["*"] ?? "").split("/");
  const sub = parts[0] ?? "";
  /* /admin/productos, /admin/productos/nuevo y /admin/productos/editar/:slug */
  if (sub === "productos") {
    const editing = parts[1] === "editar" && parts[2] ? parts[2] : null;
    return (
      <AdminShell section="productos">
        {parts[1] === "nuevo" || editing ? <ProductoEditorPage key={editing ?? "nuevo"} slug={editing} /> : <ProductosPage />}
      </AdminShell>
    );
  }
  /* /admin/webinars/nuevo y /admin/webinars/editar/:slug (editor en página propia, 09/12/2026) */
  if (sub === "webinars" && (parts[1] === "nuevo" || (parts[1] === "editar" && parts[2]))) {
    const editing = parts[1] === "editar" ? decodeURIComponent(parts[2]!) : null;
    return (
      <AdminShell section="webinars">
        <WebinarEditorPage key={editing ?? "nuevo"} slug={editing} />
      </AdminShell>
    );
  }
  /* /admin/banners/nuevo y /admin/banners/editar/:id: editor a pantalla completa (15/12/2026). */
  if (sub === "banners" && (parts[1] === "nuevo" || (parts[1] === "editar" && parts[2]))) {
    const editing = parts[1] === "editar" ? decodeURIComponent(parts[2]!) : null;
    return (
      <AdminShell section="banners">
        <BannerEditorPage key={editing ?? "nuevo"} id={editing} />
      </AdminShell>
    );
  }
  /* /admin/constancias/:grupo/de/:ref: constancia de un webinar o curso (10/12/2026); el menú queda en su sección. */
  if (sub === "constancias" && parts[2] === "de" && parts[3]) {
    const grupo = parts[1] === "webinars" ? "webinars" : "cursos";
    const ref = decodeURIComponent(parts[3]);
    return (
      <AdminShell section={grupo === "webinars" ? "webinars" : "academia"}>
        <ConstanciaRefPage key={`${grupo}:${ref}`} grupo={grupo} refCurso={ref} />
      </AdminShell>
    );
  }
  /* /admin/constancias[/cursos|webinars[/disenos]] */
  if (sub === "constancias") {
    const { grupo, vista } = leerRutaConstancias(parts);
    return (
      <AdminShell section="constancias">
        <ConstanciasPage grupo={grupo} vista={vista} />
      </AdminShell>
    );
  }
  if (sub === "academia")
    return (
      <AdminShell section="academia">
        <AcademiaAdmin tab="cursos" />
      </AdminShell>
    );
  const section: AdminSection =
    sub === "medicos" || sub === "webinars" || sub === "club" || sub === "representantes" || sub === "banners" || sub === "farmacovigilancia" || sub === "paginas" ? sub : "";
  return (
    <AdminShell section={section}>
      {section === "medicos" ? (
        <UsuariosPage />
      ) : section === "webinars" ? (
        <WebinarsPage />
      ) : section === "club" ? (
        <ClubPage />
      ) : section === "representantes" ? (
        <RepresentantesPage />
      ) : section === "banners" ? (
        <BannersPage />
      ) : section === "farmacovigilancia" ? (
        <FarmacovigilanciaEditorPage />
      ) : section === "paginas" ? (
        <PaginasPage />
      ) : (
        <TableroPage />
      )}
    </AdminShell>
  );
}

export function AdminAcademiaPage() {
  const { tab = "cursos" } = useParams();
  /* Las constancias tienen su propia sección (10/12/2026); la pestaña anterior de Academia lleva ahí. */
  if (tab === "constancias" || tab === "plantillas") return <Navigate to={rutaConstancias("cursos", "disenos")} replace />;
  return (
    <AdminShell section="academia">
      <AcademiaAdmin key={tab} tab={isAcademiaTab(tab) ? tab : "cursos"} />
    </AdminShell>
  );
}

export function AdminEditorPage() {
  const { ci = "", mi = "0", li = "0" } = useParams();
  return (
    <AdminShell section="academia">
      <EditorView key={ci} id={ci} mi={mi} li={li} />
    </AdminShell>
  );
}

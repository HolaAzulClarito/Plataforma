/* "Ver más" de la Academia: /academia/webinars/proximos (todos los eventos programados) y /academia/webinars/anteriores
   (todas las grabaciones; cualquiera con sesión iniciada). Con buscador por título o ponente; en las grabaciones, también
   filtros por categoría, ponente y especie (K-20). */
import { useDeferredValue, useState } from "react";
import { Link, useParams } from "react-router";
import { Icon, PageHead } from "../../components";
import { useT } from "../../i18n";
import { NotFound } from "../sitio/NotFound";
import { GrabacionesWebinars, ProximosWebinars } from "./Secciones";

const PAGINAS = {
  proximos: { eyebrow: "Webinars", title: "Próximos webinars", lead: undefined },
  anteriores: { eyebrow: "Grabaciones", title: "Webinars anteriores", lead: "Grabaciones de los webinars de Kirón. Disponibles con sesión iniciada." },
} as const;

export function ListaWebinarsPage() {
  const t = useT();
  const { tipo = "" } = useParams();
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  if (tipo !== "proximos" && tipo !== "anteriores") return <NotFound />;
  const p = PAGINAS[tipo];
  return (
    <>
      <PageHead eyebrow={p.eyebrow} title={p.title} lead={p.lead} />
      <section className="sec">
        <div className="wrap">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 24 }}>
            <Link className="btn btn-ghost" to="/academia?tab=webinars">
              <Icon name="arrow-left" /> {t("Volver a la Academia")}
            </Link>
            <input
              className="input"
              type="search"
              aria-label={t(tipo === "anteriores" ? "Buscar por título, ponente o categoría" : "Buscar por título o ponente")}
              placeholder={t(tipo === "anteriores" ? "Buscar por título, ponente o categoría" : "Buscar por título o ponente")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ flex: "1 1 260px", maxWidth: 420 }}
            />
          </div>
          {tipo === "proximos" ? <ProximosWebinars busqueda={deferredQ} /> : <GrabacionesWebinars busqueda={deferredQ} />}
        </div>
      </section>
    </>
  );
}

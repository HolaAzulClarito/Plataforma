/* Pie de página del sitio público (footer() del demo). En celular (22/12/2026) las listas de enlaces se pliegan en
   acordeón: cada grupo abre con su título y el pie queda corto; en escritorio se ven todas, como columnas. */
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "../../components/Icon";
import { ExtLink } from "../../components/ui";
import { useT } from "../../i18n";
import { GatedLink } from "../../features/auth";
import { LINKS, SAMPLE_FOLIO } from "../links";

const cat = (c: string) => `/productos?cat=${encodeURIComponent(c)}`;

/* Grupo de enlaces. El título fijo (h5) se ve en escritorio; el botón que pliega, solo en celular (CSS). */
function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  return (
    <div className={abierto ? "ftr-grupo abierto" : "ftr-grupo"}>
      <h5 className="ftr-h">{titulo}</h5>
      <button type="button" className="ftr-toggle" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)}>
        {titulo}
        <Icon name="chevron-down" />
      </button>
      <div className="ftr-links" id={id}>
        {children}
      </div>
    </div>
  );
}

export function Footer() {
  const t = useT();
  return (
    <footer className="ftr">
      <div className="wrap">
        <div className="ftr-grid">
          <div className="ftr-marca">
            <Link className="pill" to="/">
              <img src="/img/kiron-logo.png" alt={t("Kirón · Cuidando la salud de tu mejor amigo")} width={124} height={72} />
            </Link>
            <p className="ftr-lema">
              {t("Nacimos con la filosofía de mejorar la calidad de vida de los animales y de sus propietarios, con productos innovadores y de calidad.")}
            </p>
            <div className="social">
              <ExtLink href={LINKS.fb} label="Facebook">
                <Icon name="facebook" />
              </ExtLink>
              <ExtLink href={LINKS.ig} label="Instagram">
                <Icon name="instagram" />
              </ExtLink>
              <ExtLink href={LINKS.yt} label="YouTube">
                <Icon name="youtube" />
              </ExtLink>
              <ExtLink href={LINKS.li} label="LinkedIn">
                <Icon name="linkedin" />
              </ExtLink>
            </div>
            <p className="ftr-razon">{t("Laboratorios Kirón México")}</p>
          </div>
          <Grupo titulo={t("Productos")}>
            <Link to="/productos">{t("Catálogo completo")}</Link>
            <Link to={cat("Oftálmicos")}>{t("Oftálmicos")}</Link>
            <Link to={cat("Endoparasiticidas")}>{t("Endoparasiticidas")}</Link>
            <Link to={cat("Biológicos")}>{t("Biológicos")}</Link>
            <Link to="/videoteca">{t("Videoteca")}</Link>
          </Grupo>
          <Grupo titulo={t("Médicos")}>
            <GatedLink role="mvz" to="/panel">
              {t("Mi panel")}
            </GatedLink>
            <Link to="/academia?tab=cursos">{t("Cursos")}</Link>
            <Link to="/academia?tab=diplomados">{t("Diplomados")}</Link>
            <Link to="/academia?tab=webinars">{t("Webinars")}</Link>
            <Link to="/club">{t("Club MVZ")}</Link>
            <GatedLink role="mvz" to="/panel/constancias">
              {t("Mis certificados")}
            </GatedLink>
            <Link to={`/verificar/${SAMPLE_FOLIO}`}>{t("Verificar certificado")}</Link>
          </Grupo>
          <div className="ftr-col">
            <Grupo titulo={t("Quiero ser distribuidor")}>
              <Link to="/distribuidores/mexico">{t("México")}</Link>
              <Link to="/distribuidores/mundo">{t("Resto del mundo")}</Link>
            </Grupo>
            <Grupo titulo={t("Atención")}>
              <Link to="/representantes">{t("Representantes")}</Link>
              <a href={LINKS.tel}>{t("Línea Kirón · 55 5112 7743")}</a>
              <ExtLink href={LINKS.wa}>{t("Mensaje de WhatsApp")}</ExtLink>
              <Link to="/farmacovigilancia">{t("Reporte de farmacovigilancia")}</Link>
              <Link to="/legal/privacidad">{t("Aviso de privacidad")}</Link>
              <Link to="/legal/condiciones">{t("Condiciones de uso")}</Link>
            </Grupo>
          </div>
        </div>
        <div className="ftr-bottom">
          <span>{t("© 2026 Laboratorios Kirón México")}</span>
          <span>
            <GatedLink role="admin" to="/admin" style={{ color: "inherit", textDecoration: "underline", display: "inline" }}>
              {t("Acceso del equipo Kirón")}
            </GatedLink>{" "}
            {t("· Desarrollado por Azul Clarito Marketing & Developers")}
          </span>
        </div>
      </div>
    </footer>
  );
}

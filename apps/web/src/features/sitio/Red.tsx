/* Red comercial: /representantes y /distribuidores/(mexico|mundo) con el formulario "Quiero ser distribuidor". */
import { useState } from "react";
import { Link, useParams } from "react-router";
import type { RepPerson } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus, ExtLink, PageHead } from "../../components/ui";
import { useT } from "../../i18n";
import { scrollToId } from "../../lib/motion";
import { toast } from "../../state/toasts";
import { LINKS } from "../../app/links";
import { usePaises, useRepresentantes } from "./data";

const tel10 = (p: string) => "tel:+52" + p.replace(/\D/g, "");
const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("");

/* Sin acentos ni mayúsculas, para buscar el estado como sea que lo escriban. */
const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function RepCard({ p }: { p: RepPerson }) {
  const t = useT();
  const [name, role, user, phone] = p;
  const mail = `${user}@kironmexico.com`;
  return (
    <article className="rp-card">
      <div className="rp-who">
        <span className="avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <div>
          <h4>{name}</h4>
          {role ? <small>{t(role)}</small> : null}
        </div>
      </div>
      <ul className="rp-data">
        <li>
          <Icon name="mail" />
          <a href={`mailto:${mail}`}>{mail}</a>
        </li>
        <li>
          <Icon name="phone" />
          <a href={tel10(phone)}>{phone}</a>
        </li>
      </ul>
      <div className="rp-acts">
        <ExtLink className="rp-btn rp-wa" href={`https://wa.me/52${phone.replace(/\D/g, "")}`} label={`WhatsApp · ${name}`}>
          <Icon name="whatsapp" /> WhatsApp
        </ExtLink>
        <a className="rp-btn" href={tel10(phone)} aria-label={`${t("Llamar")} · ${name}`}>
          <Icon name="phone" /> {t("Llamar")}
        </a>
      </div>
    </article>
  );
}

export function Representantes() {
  const t = useT();
  const res = useRepresentantes();
  const [zona, setZona] = useState("");
  const [estado, setEstado] = useState("");
  const zonas = res.data?.zonas ?? [];
  const q = normal(estado);
  const visibles = zonas.filter((z) => (!zona || z.zone === zona) && (!q || normal(z.states).includes(q)));
  const total = zonas.reduce((n, z) => n + z.people.length, 0);
  return (
    <>
      <PageHead eyebrow="Representantes" title="El equipo de Kirón en tu zona" lead="Encuentra a quién contactar en tu estado." />
      <section className="sec rp-sec">
        <div className="wrap">
          <ApiStatus loading={res.loading && !res.data} error={res.error} onRetry={res.refetch} />
          {res.data ? (
            <>
              <div className="rp-tools">
                <div className="rp-chips" role="group" aria-label={t("Filtrar por zona")}>
                  <button type="button" className={zona ? "" : "on"} aria-pressed={!zona} onClick={() => setZona("")}>
                    {t("Todas las zonas")} <span>{total}</span>
                  </button>
                  {zonas.map((z) => (
                    <button key={z.zone} type="button" className={zona === z.zone ? "on" : ""} aria-pressed={zona === z.zone} onClick={() => setZona(zona === z.zone ? "" : z.zone)}>
                      {t(`Zona ${z.zone}`)} <span>{z.people.length}</span>
                    </button>
                  ))}
                </div>
                <label className="rp-search">
                  <Icon name="search" />
                  <span className="sr">{t("Busca tu estado")}</span>
                  <input type="search" value={estado} placeholder={t("Busca tu estado")} onChange={(e) => setEstado(e.target.value)} />
                </label>
              </div>
              {visibles.map((z) => (
                <section className="rp-zone rv" key={z.zone} aria-labelledby={`rpz-${z.zone}`}>
                  <header className="rp-zone-h">
                    <div>
                      <h3 id={`rpz-${z.zone}`}>{t(`Zona ${z.zone}`)}</h3>
                      <p>
                        <Icon name="map-pin" /> {t(z.states)}
                      </p>
                    </div>
                    <span className="rp-count">{t(z.people.length === 1 ? "1 representante" : "{n} representantes").replace("{n}", String(z.people.length))}</span>
                  </header>
                  <div className="rp-grid">
                    {z.people.map((p) => (
                      <RepCard key={p[2]} p={p} />
                    ))}
                  </div>
                </section>
              ))}
              {!visibles.length ? (
                <div className="rp-empty" role="status">
                  <p>{t("No encontramos una zona para ese estado. Escríbenos y te ponemos en contacto con tu representante.")}</p>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setEstado(""), setZona(""))}>
                    {t("Ver todas las zonas")}
                  </button>
                </div>
              ) : null}
              <section className="rp-nac rv" aria-labelledby="rp-nac">
                <div className="rp-nac-h">
                  <div>
                    <span className="eyebrow">{t("Contacto nacional")}</span>
                    <h3 id="rp-nac">{t("¿No encuentras tu zona?")}</h3>
                    <p>{t("El equipo nacional te atiende desde cualquier estado.")}</p>
                  </div>
                  <div className="rp-nac-cta">
                    <ExtLink href={LINKS.wa} className="btn btn-primary btn-sm">
                      <Icon name="whatsapp" /> WhatsApp
                    </ExtLink>
                    <a className="btn btn-ghost btn-sm" href={LINKS.tel}>
                      <Icon name="phone" /> {t("Línea Kirón · 55 5112 7743")}
                    </a>
                  </div>
                </div>
                <div className="rp-grid">
                  {res.data.nacionales.map((p) => (
                    <RepCard key={p[2]} p={p} />
                  ))}
                </div>
              </section>
            </>
          ) : null}
        </div>
      </section>
    </>
  );
}

export const ESTADOS = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua", "Ciudad de México", "Coahuila",
  "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit",
  "Nuevo León", "Oaxaca", "Puebla", "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas",
  "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas",
] as const;

type Kind = "mx" | "mundo";
/* Solicitudes enviadas en la sesión (S.distSent del demo). */
const sent: Record<Kind, boolean> = { mx: false, mundo: false };

export function Distribuidores() {
  const { region } = useParams();
  const kind: Kind = region === "mundo" ? "mundo" : "mx";
  return <DistribuidoresView key={kind} kind={kind} />;
}

function DistribuidoresView({ kind }: { kind: Kind }) {
  const t = useT();
  const mx = kind === "mx";
  const paises = usePaises();
  const [done, setDone] = useState(sent[kind]);
  const activos = paises.data?.activos ?? [];
  const soon = paises.data?.proximamente ?? [];

  /* [FALTA DATO] Endpoint para recibir la solicitud (no está en el contrato). Por ahora, como el demo, solo confirma. */
  const submit = () => {
    sent[kind] = true;
    setDone(true);
    scrollToId("view");
    toast("Solicitud enviada al equipo comercial");
  };

  const lab = (id: string, text: string) => (
    <label className="l" htmlFor={id}>
      {t(text)}
    </label>
  );

  return (
    <>
      {mx ? (
        <PageHead eyebrow="Distribuidores" title="Conviértete en distribuidor en México" lead="Contamos con más de 60 distribuidores a nivel nacional." />
      ) : (
        <PageHead eyebrow="Distribuidores" title="Distribuidores en el mundo" lead={paises.data ? `Kirón tiene presencia en ${activos.length} países.` : undefined} />
      )}
      {mx ? null : (
        <section className="sec" style={{ paddingTop: 36, paddingBottom: 0 }}>
          <div className="wrap">
            <div className="panel">
              <h3>{t("Dónde estamos")}</h3>
              <p className="sub">{t("Países con distribución de Kirón")}</p>
              <ApiStatus loading={paises.loading && !paises.data} error={paises.error} onRetry={paises.refetch} />
              <div className="countries light-c">
                {activos.map((c) => (
                  <span className="country" key={c}>
                    {t(c)}
                  </span>
                ))}
              </div>
              {soon.length ? (
                <p style={{ marginTop: 16, fontSize: 14, color: "var(--web-navy)" }}>
                  <b>{t("Próximamente:")}</b> {soon.map((c) => t(c)).join(` ${t("y")} `)}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      )}
      <section className="sec" style={{ paddingTop: 36 }}>
        <div className="wrap">
          <div className="two dist-grid" style={{ margin: 0 }}>
            {done ? (
              <div className="panel success" role="status">
                <div className="big-ok">
                  <Icon name="circle-check" />
                </div>
                <h3 style={{ fontSize: 24, margin: "10px 0 6px" }}>{t("Gracias por tu interés")}</h3>
                <p style={{ color: "var(--muted)" }}>{t("Recibimos tu información. El equipo comercial la revisa y te contacta.")}</p>
                <Link className="btn btn-ghost" style={{ marginTop: 18 }} to="/">
                  {t("Volver al inicio")}
                </Link>
              </div>
            ) : (
              <form
                className="panel"
                style={{ padding: 32 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <h3>{t("Permítenos conocerte")}</h3>
                <p className="sub">{t("Todos los campos son obligatorios, salvo los indicados.")}</p>
                <div className="grid2">
                  <div className="form-row">
                    {lab("d1", "Tu nombre")}
                    <input className="input" id="d1" autoComplete="name" required />
                  </div>
                  <div className="form-row">
                    {lab("d2", "Tu email")}
                    <input className="input" id="d2" type="email" autoComplete="email" required />
                  </div>
                </div>
                <div className="grid2">
                  <div className="form-row">
                    {lab("d3", "Tu teléfono")}
                    <input className="input" id="d3" type="tel" autoComplete="tel" required />
                  </div>
                  <div className="form-row">
                    {lab("d4", mx ? "Estado" : "País")}
                    {mx ? (
                      <select className="select" id="d4" required defaultValue="">
                        <option value="">{t("Elige tu estado")}</option>
                        {ESTADOS.map((e) => (
                          <option key={e}>{e}</option>
                        ))}
                      </select>
                    ) : (
                      <input className="input" id="d4" autoComplete="country-name" required placeholder={t("Ej. Colombia")} />
                    )}
                  </div>
                </div>
                <div className="form-row">
                  {lab("d5", "¿Qué marcas y en qué laboratorios distribuyes actualmente?")}
                  <textarea className="input" id="d5" rows={3} required style={{ height: "auto", padding: "12px 16px" }} />
                </div>
                {/* Como el sitio actual (17/12/2026): "Número de vendedores" solo se pide en México. */}
                {mx ? (
                  <div className="grid2">
                    <div className="form-row">
                      {lab("d6", "Número de rutas actuales")}
                      <input className="input" id="d6" type="number" min={0} required />
                    </div>
                    <div className="form-row">
                      {lab("d7", "Número de vendedores que tienes")}
                      <input className="input" id="d7" type="number" min={0} required />
                    </div>
                  </div>
                ) : (
                  <div className="form-row">
                    {lab("d6", "Número de rutas actuales")}
                    <input className="input" id="d6" type="number" min={0} required />
                  </div>
                )}
                <div className="form-row">
                  {lab("d8", "Adjunta una presentación de la empresa (opcional)")}
                  <input className="input" id="d8" type="file" style={{ paddingTop: 14 }} />
                </div>
                <div className="form-row">
                  {lab("d9", "Comentarios adicionales (opcional)")}
                  <textarea className="input" id="d9" rows={3} style={{ height: "auto", padding: "12px 16px" }} />
                </div>
                <label className="opt" style={{ marginBottom: 18 }}>
                  <input type="checkbox" required /> {t("Acepto el")} <Link to="/legal/privacidad">{t("aviso de privacidad")}</Link>
                </label>
                <button className="btn btn-accent btn-block" type="submit">
                  <Icon name="send" /> {t("Enviar")}
                </button>
              </form>
            )}
            <div className="panel dist-side">
              <span className="eyebrow">{t(mx ? "Quiero ser distribuidor" : "Distribuye Kirón en tu país")}</span>
              <h3 style={{ marginTop: 12 }}>{t("Escríbenos o llámanos")}</h3>
              <p className="sub">{t("El equipo comercial revisa cada solicitud y te contacta.")}</p>
              <a className="list-row as-btn" href={LINKS.telDist}>
                <span className="lr-ico">
                  <Icon name="phone" />
                </span>
                <div>
                  <b>{LINKS.telDistLabel}</b>
                  <small>{t("Teléfono")}</small>
                </div>
              </a>
              <a className="list-row as-btn" href={`mailto:${LINKS.mailDist}`}>
                <span className="lr-ico">
                  <Icon name="mail" />
                </span>
                <div>
                  <b>{LINKS.mailDist}</b>
                  <small>{t("Correo")}</small>
                </div>
              </a>
              <div style={{ marginTop: 16 }}>
                <ExtLink href={LINKS.wa} className="btn btn-primary btn-block">
                  <Icon name="whatsapp" /> {t("Mensaje de WhatsApp")}
                </ExtLink>
              </div>
              <div className="seg" style={{ marginTop: 14, flexWrap: "wrap" }}>
                <Link className="mini" to={`/distribuidores/${mx ? "mundo" : "mexico"}`}>
                  <Icon name="globe" /> {t(mx ? "Distribuidores en el mundo" : "Distribuidores en México")}
                </Link>
                <Link className="mini" to="/representantes">
                  <Icon name="users" /> {t("Representantes")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

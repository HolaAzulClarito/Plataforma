/* Club MVZ: página pública del programa de puntos (/club, en el menú principal desde el 22/12/2026).
   Lee las mismas reglas y premios que edita el administrador (Admin > Club MVZ, /api/club/*) y que el médico canjea en su
   panel (Panel > Club). Con sesión de médico muestra su saldo en la tarjeta de socio y cuánto le falta para el siguiente
   premio. Los canjes se hacen en el panel: aquí solo se explica y se enlaza. */
import { isoToMx, todayIso, type ClubReward, type ClubRule, type PointsBalance } from "@kiron/shared";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiStatus, ICONS, Icon, type IconName } from "../../components";
import { useT } from "../../i18n";
import { useApi } from "../../lib/api";
import { useCuenta } from "../../state/cuenta";
import { useSession } from "../../state/session";
import { GatedLink, openLogin } from "../auth/LoginModal";
import { useMe } from "../panel/useMe";

const fmt = (n: number) => n.toLocaleString("es-MX");
const RULE_ICON: Record<ClubRule["id"], IconName> = { cedula: "badge-check", registro: "user", webinar: "video", curso: "award", leccion: "book-open" };
const iconoPremio = (r: ClubReward): IconName => (Object.hasOwn(ICONS, r.icono) ? r.icono : "gift") as IconName;

const PASOS: ReadonlyArray<readonly [string, string]> = [
  ["Crea tu cuenta y verifica tu cédula", "Al verificar tu cédula profesional recibes tus primeros puntos."],
  ["Aprende en la Academia Kirón", "Los webinars en vivo, las lecciones y los cursos que terminas suman puntos a tu saldo sin que hagas nada más."],
  ["Canjea desde tu panel", "Elige un premio en Club MVZ de tu panel. Si es un curso, quedas inscrito en ese momento."],
];

/* Acciones según quién ve la página: visitante, médico o administrador. */
function Acciones({ cierre = false }: { cierre?: boolean }) {
  const t = useT();
  const { role } = useSession();
  if (role === "admin")
    return (
      <div className="cb-ctas">
        <Link className="btn btn-primary" to="/admin/club">
          <Icon name="settings" /> {t("Administrar el Club")}
        </Link>
        <GatedLink role="mvz" to="/panel/club" className="cb-link">
          {t("Ver el Club como médico")}
        </GatedLink>
      </div>
    );
  if (role)
    return (
      <div className="cb-ctas">
        <Link className="btn btn-primary" to="/panel/club">
          {t("Ir a mi Club")} <Icon name="arrow-right" />
        </Link>
        <Link className="cb-link" to="/academia">
          {t(cierre ? "Ver cursos y webinars" : "Seguir aprendiendo")}
        </Link>
      </div>
    );
  return (
    <div className="cb-ctas">
      <button className="btn btn-primary" type="button" onClick={() => openLogin({ role: "mvz", stay: true, signup: true })}>
        {t("Crear mi cuenta")} <Icon name="arrow-right" />
      </button>
      <button className="cb-link" type="button" onClick={() => openLogin({ role: "mvz", stay: true })}>
        {t("Ya tengo cuenta")}
      </button>
    </div>
  );
}

/* Premios en carrusel (22/12/2026): una fila que se desliza (con el dedo en celular). Las flechas avanzan una tarjeta y
   la barra verde marca cuánto se ha recorrido; los controles solo aparecen si hay más premios de los que caben. */
function PremiosCarrusel({ children, n }: { children: ReactNode; n: number }) {
  const t = useT();
  const pista = useRef<HTMLDivElement>(null);
  const [vista, setVista] = useState({ inicio: true, fin: true, avance: 1 });

  const medir = useCallback(() => {
    const el = pista.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setVista({ inicio: el.scrollLeft <= 4, fin: el.scrollLeft >= max - 4, avance: max > 4 ? (el.scrollLeft + el.clientWidth) / el.scrollWidth : 1 });
  }, []);

  useEffect(() => {
    medir();
    const el = pista.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [n, medir]);

  const mover = (dir: 1 | -1) => {
    const el = pista.current;
    const tarjeta = el?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollBy({ left: dir * ((tarjeta?.offsetWidth ?? el.clientWidth) + gap), behavior: "smooth" });
  };

  const desborda = !(vista.inicio && vista.fin);
  return (
    <section className="cb-car" aria-roledescription={t("carrusel")} aria-label={t("Premios")}>
      <div className="cb-car-pista" ref={pista} onScroll={medir}>
        {children}
      </div>
      {desborda ? (
        <div className="cb-car-ctrl">
          <span className="cb-car-barra" aria-hidden="true">
            <i style={{ width: `${Math.round(vista.avance * 100)}%` }} />
          </span>
          <button type="button" className="cb-car-nav" aria-label={t("Ver premios anteriores")} disabled={vista.inicio} onClick={() => mover(-1)}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="cb-car-nav" aria-label={t("Ver más premios")} disabled={vista.fin} onClick={() => mover(1)}>
            <Icon name="chevron-right" />
          </button>
        </div>
      ) : null}
    </section>
  );
}

/* Tarjeta de socio: con sesión de médico, su saldo y el avance al siguiente premio; sin sesión, el primer paso. */
function TarjetaSocio({ reglas, premios }: { reglas: ClubRule[]; premios: ClubReward[] }) {
  const t = useT();
  const { role } = useSession();
  const medico = role === "mvz";
  const me = useMe();
  const cuenta = useCuenta();
  const pts = useApi<PointsBalance>(medico ? "/api/me/puntos" : null);
  const saldo = pts.data?.saldo ?? null;
  const nombre = (cuenta.nombre ?? me?.usuario?.name ?? "").trim();
  const siguiente = saldo === null ? undefined : premios.find((r) => r.puntos > saldo && !pts.data?.canjeados.includes(r.id));
  const cedula = reglas.find((r) => r.id === "cedula");
  return (
    <div className="cb-tarjeta-zona" aria-label={t("Tarjeta de socio del Club MVZ")} role="group">
      <div className="cb-tarjeta-sombra" aria-hidden="true" />
      <div className="cb-tarjeta">
        <div className="cb-t-top">
          <img src="/img/kiron-logo.png" alt="" width={70} height={41} />
          <span className="cb-t-club">{t("Club MVZ")}</span>
        </div>
        <span className="cb-t-chip" aria-hidden="true" />
        {medico ? (
          <div className="cb-t-saldo">
            <small>{t("Tu saldo")}</small>
            <b aria-live="polite">{saldo === null ? "—" : fmt(saldo)}</b>
            <span>{t("puntos")}</span>
          </div>
        ) : (
          <div className="cb-t-saldo">
            <small>{t("Tu saldo")}</small>
            <b className="cb-t-vacio">{t("Inicia sesión")}</b>
            <span>{t("para ver tus puntos")}</span>
          </div>
        )}
        <div className="cb-t-pie">
          <span className="cb-t-nombre">{medico && nombre ? nombre : t("Médico veterinario")}</span>
          {medico && siguiente && saldo !== null ? (
            <span className="cb-t-meta">
              <span className="cb-t-barra" aria-hidden="true">
                <i style={{ width: `${Math.min(100, Math.round((saldo / siguiente.puntos) * 100))}%` }} />
              </span>
              {t("Te faltan {n} para").replace("{n}", fmt(siguiente.puntos - saldo))} <b>{siguiente.nombre}</b>
            </span>
          ) : medico && saldo !== null && premios.length ? (
            <span className="cb-t-meta">{t("Ya puedes canjear un premio")}</span>
          ) : !medico && cedula ? (
            <span className="cb-t-meta">
              {t("Tu primer paso:")} {t(cedula.nombre)} · <b>+{fmt(cedula.puntos)}</b>
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Premio({ r, saldo }: { r: ClubReward; saldo: number | null }) {
  const t = useT();
  const alcanza = saldo !== null && saldo >= r.puntos;
  return (
    <article className="cb-premio">
      <div className="cb-p-talon">
        <b>{fmt(r.puntos)}</b>
        <span>{t("puntos")}</span>
        {alcanza ? (
          <span className="cb-p-ok">
            <Icon name="check" /> {t("Te alcanza")}
          </span>
        ) : null}
      </div>
      <div className="cb-p-cuerpo">
        <div className="cb-p-media">
          {r.imagen ? (
            <img src={r.imagen} alt="" loading="lazy" />
          ) : (
            <span className="cb-p-ico" aria-hidden="true">
              <Icon name={iconoPremio(r)} />
            </span>
          )}
        </div>
        <h3>{r.nombre}</h3>
        {r.descripcion ? <p>{r.descripcion}</p> : null}
        <div className="cb-p-pie">
          {r.venceEl ? <small>{`${t("Vence")} ${isoToMx(r.venceEl)}`}</small> : <small>{t("Sin fecha de vencimiento")}</small>}
        </div>
        <GatedLink role="mvz" to="/panel/club" className="cb-p-btn">
          {t("Canjear en mi panel")} <Icon name="arrow-right" />
        </GatedLink>
      </div>
    </article>
  );
}

export function ClubPage() {
  const t = useT();
  const { role } = useSession();
  const reglas = useApi<ClubRule[]>("/api/club/reglas");
  const premios = useApi<ClubReward[]>("/api/club/premios");
  const pts = useApi<PointsBalance>(role === "mvz" ? "/api/me/puntos" : null);
  const hoy = todayIso();
  const listaReglas = reglas.data ?? [];
  /* Solo los premios activos y vigentes, del más accesible al más alto. */
  const listaPremios = (premios.data ?? []).filter((r) => r.activo !== false && !(r.venceEl && r.venceEl < hoy)).sort((a, b) => a.puntos - b.puntos);
  const minimo = listaPremios[0]?.puntos;
  const recargar = () => {
    reglas.refetch();
    premios.refetch();
  };
  return (
    <>
      <section className="cb-hero">
        <div className="wrap cb-hero-in">
          <div>
            <span className="eyebrow">{t("Club MVZ")}</span>
            <h1 className="cb-h1">{t("Tu actualización médica también suma")}</h1>
            <p className="lead cb-lead">
              {t("Cada webinar en vivo, lección y curso que terminas en la Academia Kirón te da puntos. Los cambias por cursos, diplomados y promociones para tu práctica.")}
            </p>
            <Acciones />
            {reglas.data && premios.data ? (
              <dl className="cb-datos">
                <div>
                  <dt>{t("Formas de sumar")}</dt>
                  <dd>{listaReglas.length}</dd>
                </div>
                <div>
                  <dt>{t("Premios disponibles")}</dt>
                  <dd>{listaPremios.length}</dd>
                </div>
                {minimo ? (
                  <div>
                    <dt>{t("Primer canje desde")}</dt>
                    <dd>
                      {fmt(minimo)} <small>{t("pts")}</small>
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </div>
          <TarjetaSocio reglas={listaReglas} premios={listaPremios} />
        </div>
      </section>

      <ApiStatus loading={(reglas.loading && !reglas.data) || (premios.loading && !premios.data)} error={reglas.error ?? premios.error} onRetry={recargar} />

      <section className="cb-sec">
        <div className="wrap">
          <div className="cb-cabeza">
            <span className="eyebrow">{t("Cómo funciona")}</span>
            <h2 className="h-lg">{t("Tres pasos, sin trámites")}</h2>
          </div>
          <ol className="cb-pasos">
            {PASOS.map(([titulo, texto], i) => (
              <li key={titulo}>
                <span className="cb-num" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3>{t(titulo)}</h3>
                <p>{t(texto)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {listaReglas.length ? (
        <section className="cb-sec cb-sec-alt">
          <div className="wrap cb-tabla">
            <div className="cb-cabeza">
              <span className="eyebrow">{t("Tabla de puntos")}</span>
              <h2 className="h-lg">{t("Cómo sumar puntos")}</h2>
              <p className="cb-sub">{t("Los puntos se acreditan solos en tu saldo. Si Kirón cambia una regla, aquí y en tu panel ves el valor vigente.")}</p>
            </div>
            <ul className="cb-reglas">
              {listaReglas.map((r) => (
                <li key={r.id}>
                  <span className="cb-r-ico" aria-hidden="true">
                    <Icon name={RULE_ICON[r.id]} />
                  </span>
                  <span className="cb-r-txt">
                    <b>{t(r.nombre)}</b>
                    <small>{t(r.frecuencia)}</small>
                  </span>
                  <span className="cb-r-pts">
                    +{fmt(r.puntos)}
                    <small>{t("pts")}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {premios.data ? (
        <section className="cb-sec">
          <div className="wrap">
            <div className="cb-cabeza cb-cabeza-fila">
              <div>
                <span className="eyebrow">{t("Premios")}</span>
                <h2 className="h-lg">{t("Qué puedes canjear")}</h2>
              </div>
              <p className="cb-sub">{t("Los premios los publica Kirón y cambian durante el año. El canje se hace desde Club MVZ, en tu panel.")}</p>
            </div>
            {listaPremios.length ? (
              <PremiosCarrusel n={listaPremios.length}>
                {listaPremios.map((r) => (
                  <Premio key={r.id} r={r} saldo={pts.data?.saldo ?? null} />
                ))}
              </PremiosCarrusel>
            ) : (
              <p className="cb-vacio">{t("Por ahora no hay premios publicados. Tus puntos se guardan para cuando haya.")}</p>
            )}
          </div>
        </section>
      ) : null}

      <section className="cb-sec cb-sec-cierre">
        <div className="wrap">
          <div className="cb-cierre">
            <div>
              <h2>{t(role ? "Sigue sumando" : "Empieza a sumar hoy")}</h2>
              <p>{t(role ? "Tu saldo y tus canjes están en Club MVZ, dentro de tu panel." : "Crea tu cuenta con tu correo. Es la misma cuenta de la Academia Kirón.")}</p>
            </div>
            <Acciones cierre />
          </div>
        </div>
      </section>
    </>
  );
}

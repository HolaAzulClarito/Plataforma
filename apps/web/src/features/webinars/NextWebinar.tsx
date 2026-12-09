/* Bloque "Próximo webinar" (nextWebinar() del demo). Lo usan el inicio y la academia.
   Corrección 3: cuenta regresiva hacia startsAt; si ya pasó, muestra "Webinar concluido · ver grabaciones". */
import { Link } from "react-router";
import type { NextWebinar as NextWebinarData } from "@kiron/shared";
import { Countdown } from "../../components/Countdown";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { useNow } from "../../lib/time";
import { useSession } from "../../state/session";
import { useWebinarRegistered, webinarReg } from "./actions";
import { Flyer } from "./Flyer";
import { webinarIsPast, webinarStart, webinarTimeZones } from "./status";

export const RECORDINGS_HREF = "/academia?tab=webinars&sec=grabaciones";

/* Fecha en bloque (.pp-date). */
export function WebinarDate({ w }: { w: NextWebinarData }) {
  const t = useT();
  return (
    <div className="pp-date">
      <span className="wd">{t(w.dow)}</span>
      <span className="d">{w.day}</span>
      <span className="ym">
        <span>{w.year}</span>
        <span>{t(w.month)}</span>
      </span>
    </div>
  );
}

/* revelar={false}: dentro de un carrusel la tarjeta no lleva la animación de entrada (.rv); la lleva el carrusel. */
export function NextWebinar({ webinar: w, now: fixedNow, revelar = true }: { webinar: NextWebinarData; now?: number; revelar?: boolean }) {
  const t = useT();
  const { role } = useSession();
  const slug = w.slug ?? "proximo";
  const registered = useWebinarRegistered(slug);
  const liveNow = useNow();
  const now = fixedNow ?? liveNow;
  const past = webinarIsPast(w, now);
  const rv = revelar ? " rv" : "";

  if (past) {
    return (
      <div className={`next-webinar${rv}`}>
        <div className="nw-body">
          <span className="badge badge-soft">{t("Webinar concluido")}</span>
          <h3>{w.title}</h3>
          <p className="sub">{w.sub}</p>
          <div className="speaker-line">
            {t("IMPARTIDO POR")}
            <b>
              <span>{w.deg}</span> {w.speaker}
            </b>
          </div>
          <div
            style={{
              display: "flex",
              gap: 12,
              marginTop: 30,
              flexWrap: "wrap",
            }}
          >
            <Link className="btn btn-accent" to={RECORDINGS_HREF}>
              <Icon name="circle-play" /> {t("Ver grabaciones")}
            </Link>
          </div>
          <p className="nw-note">
            <Icon name="info" /> {t("Este webinar ya se transmitió. Las grabaciones están disponibles con sesión iniciada.")}
          </p>
        </div>
        <div className="nw-side">
          <WebinarDate w={w} />
          <Link className="wb-ended" to={RECORDINGS_HREF}>
            {t("Webinar concluido · ver grabaciones")} <Icon name="arrow-right" />
          </Link>
        </div>
      </div>
    );
  }

  const logged = role !== null;
  const landing = `/webinar/${slug}`;
  /* Un solo botón (09/12/2026): Registrarme; ya registrado, lleva a la página del webinar, donde está la liga de Facebook. */
  const accion =
    logged && registered ? (
      <Link className="btn btn-accent" to={landing}>
        <Icon name="play" /> {t("Ver el webinar")}
      </Link>
    ) : (
      <button className="btn btn-accent" type="button" onClick={() => webinarReg(w, slug)}>
        <Icon name="calendar" /> {t("Registrarme")}
      </button>
    );

  /* Con flyer (1920 × 1080), 09/12/2026: la etiqueta, la fecha, los horarios por país, la cuenta regresiva y el botón
     van sobrepuestos en la parte baja del flyer (en celular, debajo); el flyer lleva a la landing; abajo, fuera del
     flyer, el título y el ponente. La cuenta regresiva corre sola cada segundo (no se le pasa la hora de la tarjeta). */
  if (w.img) {
    return (
      <div className={`next-webinar nw-con-flyer${rv}`}>
        <div className="nw-media">
          <Link className="nw-flyer" to={landing} aria-label={t("Ver la página del webinar")}>
            <Flyer src={w.img} alt="" ajustar />
          </Link>
          <div className="nw-top">
            <div className="nw-top-fecha">
              <span className="badge badge-new">{t("Próximo webinar · gratuito")}</span>
              <WebinarDate w={w} />
            </div>
            <table className="tz">
              <tbody>
                {webinarTimeZones(w).map(([h, where]) => (
                  <tr key={where}>
                    <th>{h}</th>
                    <td>{t(where)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="nw-top-accion">
              <Countdown target={webinarStart(w)} now={fixedNow} />
              {accion}
            </div>
          </div>
        </div>
        {/* Pie claro (09/12/2026): título y ponente chicos, y la fecha del webinar. */}
        <div className="nw-pie">
          <div className="nw-pie-txt">
            <h3>{w.title}</h3>
            <p className="nw-pie-ponente">
              {t("Impartido por")} <b>{`${w.deg} ${w.speaker}`}</b>
            </p>
          </div>
          <p className="nw-pie-fecha">
            <Icon name="calendar" />
            <span>
              {t(w.dow)} {w.day} {t(w.month)} {w.year} · {w.time}
            </span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`next-webinar${rv}`}>
      <div className="nw-body">
        <span className="badge badge-new">{t("Próximo webinar · gratuito")}</span>
        <h3>{w.title}</h3>
        <p className="sub">{w.sub}</p>
        <div className="speaker-line">
          {t("IMPARTIDO POR")}
          <b>
            <span>{w.deg}</span> {w.speaker}
          </b>
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 30, flexWrap: "wrap" }}>{accion}</div>
      </div>
      <div className="nw-side">
        <WebinarDate w={w} />
        <Countdown target={webinarStart(w)} now={fixedNow} />
        <table className="tz">
          <tbody>
            {webinarTimeZones(w).map(([h, where]) => (
              <tr key={where}>
                <th>{h}</th>
                <td>{t(where)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

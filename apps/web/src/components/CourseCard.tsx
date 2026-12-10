import { Link } from "react-router";
import type { Course, Enrollment } from "@kiron/shared";
import { useT } from "../i18n";
import { Icon } from "./Icon";
import { Price } from "./ProductCard";

/* Tarjeta de curso (ccard del demo). */
export function CourseCard({ c, enr }: { c: Course; enr?: Enrollment }) {
  const t = useT();
  const enrolled = enr?.st === "approved";
  const pending = enr?.st === "pending";
  return (
    <Link className="ccard rv" to={`/academia/curso/${c.slug}`}>
      <div className={`ccover tone-${c.tone}`}>
        <div className="cbg" />
        <Icon name={c.price ? "award" : "heart-pulse"} className="cico" />
        {c.img ? <img className="cimg" src={c.img} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} /> : null}
        <span className="ccat">{c.cat}</span>
        {enrolled ? (
          <span className="ccat enrolled">
            <Icon name="check" /> {t("Inscrito")}
          </span>
        ) : pending ? (
          <span className="ccat enrolled pend">
            <Icon name="clock" /> {t("Solicitud en revisión")}
          </span>
        ) : null}
      </div>
      <div className="cbody">
        <h3>{c.title}</h3>
        <div className="cmeta">
          {c.lessons > 1 ? (
            <span>
              <Icon name="book-open" /> {t(`${c.lessons - 1} lecciones`)}
            </span>
          ) : null}
          {c.reviews ? (
            <span>
              <Icon name="star" className="star" /> {c.rating.toFixed(1)} ({c.reviews})
            </span>
          ) : null}
          <span>
            <Icon name="qr-code" /> {t("Certificado")}
          </span>
        </div>
        <div className="price">
          {enrolled ? (
            <span className="free" style={{ color: "var(--web-blue)" }}>
              {t("Continuar curso")}
            </span>
          ) : c.price ? (
            <Price amount={c.price} was={c.was} />
          ) : (
            <span className="free">{t("GRATUITO")}</span>
          )}
        </div>
      </div>
    </Link>
  );
}

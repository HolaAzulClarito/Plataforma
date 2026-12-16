/* Aviso del panel para actualizar datos (16/12/2026): se muestra si a la cuenta le falta el nombre o el teléfono
   (SesionInfo.pendientes). Se puede cerrar durante la sesión de la pestaña; vuelve a salir en la siguiente visita mientras
   falte algo. Desaparece solo al guardar los datos en Mi perfil, porque la API devuelve la sesión sin pendientes. */
import { useState } from "react";
import { Link } from "react-router";
import type { DatoPendiente } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { useCuenta } from "../../state/cuenta";

const CLAVE = "kiron-aviso-datos-cerrado";

const TITULO: Record<string, string> = {
  "nombre,telefono": "Falta tu nombre y tu teléfono",
  nombre: "Falta tu nombre",
  telefono: "Falta tu teléfono",
};

const leerCerrado = (): string | null => {
  try {
    return sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
};

export function AvisoDatos() {
  const t = useT();
  const { pendientes } = useCuenta();
  const clave = pendientes.join(",");
  const [cerrado, setCerrado] = useState<string | null>(leerCerrado);
  if (!pendientes.length || cerrado === clave) return null;
  const falta = (d: DatoPendiente) => pendientes.includes(d);
  const cerrar = () => {
    try {
      sessionStorage.setItem(CLAVE, clave);
    } catch {
      /* Sin sessionStorage (modo privado estricto): se cierra solo en esta vista. */
    }
    setCerrado(clave);
  };
  return (
    <aside className="pn-aviso" role="status" aria-label={t("Actualiza tus datos")}>
      <span className="pn-aviso-ico" aria-hidden="true">
        <Icon name="user" />
      </span>
      <div className="pn-aviso-txt">
        <b>{t(TITULO[clave] ?? "Actualiza tus datos")}</b>
        <p>
          {falta("nombre") ? t("Tu nombre aparece en tus certificados.") : null}
          {falta("nombre") && falta("telefono") ? " " : null}
          {falta("telefono") ? t("Agrega tu teléfono para tener tus datos de contacto al día.") : null}
        </p>
      </div>
      <Link className="btn btn-primary btn-sm" to="/panel/perfil">
        {t("Actualizar mis datos")} <Icon name="arrow-right" />
      </Link>
      <button type="button" className="pn-aviso-x" onClick={cerrar} aria-label={t("Cerrar aviso")}>
        <Icon name="x" />
      </button>
    </aside>
  );
}

/* Aviso en lugar del botón de la constancia cuando el curso o webinar aún no tiene diseño asignado (sinDiseno en la API):
   no se abre un documento genérico de ejemplo. */
import { Icon } from "../../components";
import { useT } from "../../i18n";

export function ConstanciaNoDisponible({ className }: { className?: string }) {
  const t = useT();
  return (
    <span className={className ? `cnd ${className}` : "cnd"} role="status">
      <Icon name="clock" /> {t("Constancia aún no disponible")}
    </span>
  );
}

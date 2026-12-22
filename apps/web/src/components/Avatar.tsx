/* Avatar circular con las iniciales. Sin foto de perfil: la función se quitó (22/12/2026, K-34 descartada). */
import { cx } from "../lib/cx";

export function Avatar({ iniciales, className }: { iniciales: string; className?: string }) {
  return <span className={cx("avatar", className)}>{iniciales}</span>;
}

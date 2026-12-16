/* Avatar circular: la foto de perfil si existe y carga; si no, las iniciales. Si la URL falla (p. ej. una foto antigua
   alojada fuera de la plataforma que ya no existe), vuelve a las iniciales sin dejar una imagen rota. */
import { useState } from "react";
import { cx } from "../lib/cx";

export function Avatar({ foto, iniciales, className }: { foto?: string | null; iniciales: string; className?: string }) {
  const [rota, setRota] = useState<string | null>(null);
  const conFoto = !!foto && foto !== rota;
  return (
    <span className={cx("avatar", conFoto && "avatar-foto", className)}>
      {conFoto ? <img src={foto} alt="" onError={() => setRota(foto)} /> : iniciales}
    </span>
  );
}

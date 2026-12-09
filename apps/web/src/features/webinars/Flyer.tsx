/* Flyer completo, sin recortar (09/12/2026): los flyers no siempre son 16:9. La imagen va con object-fit: contain dentro
   del marco de cada lugar, y el espacio que sobra se llena con la misma imagen desenfocada y oscurecida, para que no
   queden franjas vacías. El marco (proporción, bordes) lo pone quien lo usa con className.
   ajustar: el marco toma la proporción del flyer (sin fondo desenfocado); lo usan la tarjeta grande y los carruseles. */
import type { SyntheticEvent } from "react";

export function Flyer({
  src,
  alt,
  className,
  loading = "lazy",
  onError,
  ajustar = false,
}: {
  src: string;
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  onError?: (e: SyntheticEvent<HTMLImageElement>) => void;
  ajustar?: boolean;
}) {
  return (
    <span className={["flyer", ajustar && "flyer-ajustado", className].filter(Boolean).join(" ")}>
      {ajustar ? null : <img className="flyer-fondo" src={src} alt="" aria-hidden="true" loading={loading} />}
      <img className="flyer-img" src={src} alt={alt} loading={loading} onError={onError} />
    </span>
  );
}

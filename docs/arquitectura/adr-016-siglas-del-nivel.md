# ADR-016: Siglas del nivel académico en texto libre

**Estado:** Aceptado
**Fecha:** 17/12/2026
**Decide:** Azul Clarito

## Contexto
Mi perfil y el registro pedían elegir un nivel (médico veterinario, estudiante u otro). El valor "Estudiante" se confundía con el rol de la cuenta. Se pidió que la persona escriba sus siglas (por ejemplo, MVZ), que el dato sea opcional como la cédula y que Usuarios muestre esas siglas en la columna Nivel.

## Decisión
1. `public.perfiles.siglas`: texto libre y opcional, de hasta 30 caracteres.
2. Los formularios piden siglas y ya no piden nivel. La columna `nivel` se conserva como dato interno de la migración.
3. El perfil queda completo con el nombre.
4. Las cuentas de WordPress toman sus siglas del nivel original solo si era MVZ, PMVZ o EMVZ. Lo que capture la persona no se pisa.
5. Los roles siguen siendo dos: administrador (`admin`) y estudiante (`mvz` en código y base).

## Consecuencias
- La migración `20261231000400_perfil_siglas.sql` se aplica antes de publicar la API que la usa.
- Usuarios ya no filtra por nivel; las siglas se encuentran desde la búsqueda.
- Al ser texto libre puede haber variantes ("MVZ", "M.V.Z."). No se normalizan.

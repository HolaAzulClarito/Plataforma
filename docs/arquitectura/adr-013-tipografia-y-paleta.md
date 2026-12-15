# ADR-013: Tipografías y paleta de kironmexico.com

**Estado:** Aceptado
**Fecha:** 10/12/2026
**Decide:** Azul Clarito con Laboratorios Kirón (paleta del PDF del 10/12/2026)

## Contexto
Los títulos de la plataforma usaban Montserrat en peso 800, con letras apretadas e interlineado de 1.0. Se veían muy pesados.

El documento "Paleta de colores Kirón" (10/12/2026) fija dos cosas:
- **Tipografías del sitio:** League Spartan para títulos y menú, Poppins para texto.
- **Uso de los colores:** con contrastes medidos (WCAG).

## Decisión
1. **Tipografías.**
   - League Spartan para títulos y menú; Poppins para texto.
   - Se sirven desde `/fonts`, con licencia OFL. No se piden a Google: no se comparten datos de los visitantes con terceros.
   - Se quita Source Sans 3.
2. **Títulos más ligeros.**
   - Peso 600 en títulos y números grandes; 700 solo en etiquetas chicas.
   - Sin espaciado negativo y con interlineado de al menos 1.08 en títulos con texto.
3. **Paleta.** Se cambian los valores de las variables; los nombres se conservan.

   | Uso | Variable | Color |
   |---|---|---|
   | Superficies y bloques | `--green-500` | #8CC802 |
   | Botones y estados activos | `--green-600` | #689901, con texto negro |
   | Enlaces y texto en verde | `--green-700` | #577F00 (propuesta del documento) |
   | Solo decorativo | `--green-400`, `--green-300` | #A9CA48 y #ACCA57 |
   | Texto principal | `--ink` | #181818 |
   | Texto secundario | `--muted` | #69727D |
   | Bordes | `--border` | #E5E5E5 |
   | Fondos secundarios | `--surface-alt` | #F0F4F5 |

   No se pone texto blanco sobre #8CC802 (2.0:1): esos casos pasan a texto negro.
4. **Constancias sin cambio.** Siguen en Montserrat (`--f-constancia`):
   - El tamaño de los nombres se calcula con su ancho (`ANCHO_CARACTER`).
   - Las constancias ya emitidas no deben cambiar de aspecto.

## Consecuencias
- Toda la plataforma (sitio, academia, panel, administrador) toma las fuentes y colores del sitio actual.
- Los verdes 800 y 900 (fondos oscuros) no están en el documento: desde la adenda del 11/12/2026 son #3A5806.
- Si Kirón no aprueba #577F00 para enlaces, el documento indica dejarlos en negro y subrayados.

## Adenda 11/12/2026: solo la paleta oficial
Por decisión del equipo, la plataforma usa solo los colores del PDF:
- Verdes: #8CC802, #689901, #A9CA48 y #ACCA57.
- Neutros: #181818, #69727D, #808080 (solo bordes), #F0F4F5, #E5E5E5 y #FFFFFF.
- Enlaces: #577F00.

Cómo se reemplazó lo demás:
- **Verdes oscuros de fondo** (#2C420A, #3A5806 y otros): pasan a #3A5806 (corrección del 11/12/2026). En negro se veían mal y el anterior, #2C420A, muy oscuro. Es la única excepción de marca a la paleta; con texto blanco da 8.1:1.
- **Tintes verdes claros:** a #F0F4F5 o #E5E5E5.
- **Grises, ámbar y azul de foco:** a su equivalente de la paleta. El foco va en #689901.
- **Estrellas y etiquetas "En vivo":** a #8CC802, con texto negro.
- **Texto verde pequeño sobre #F0F4F5:** pasa a #181818, porque #577F00 sobre #F0F4F5 da 4.27:1, debajo de 4.5:1.

**Excepción pendiente de confirmar:** el rojo de error (#B42318 y sus fondos claros) se conserva solo en mensajes de error, botones de borrar y respuestas incorrectas. Sin él, esos estados no se distinguen.

## Adenda 15/12/2026: solo cuatro verdes
El cliente pidió usar únicamente los cuatro verdes de la paleta: #8CC802, #689901, #A9CA48 y #ACCA57. Sin excepciones.

- Se quitan #3A5806 (fondos oscuros) y #577F00 (enlaces y texto verde). Los dos pasan a #689901.
- Los tokens `--green-700`, `--green-800`, `--green-900`, `--pp-navy`, `--ocean`, `--web-blue` y `--success` valen #689901. Las sombras usan `rgba(104,153,1,a)`.
- Como pide el PDF, el texto sobre #689901 va en negro (#181818). `styles/paleta-verdes.css`, al final de la cascada, cambia a negro el texto blanco de esas superficies: botones y pestañas activas, chat, bloques de color, próximo webinar y saldo de puntos.
- Pendiente de aprobación del cliente: los enlaces y el texto verde chico sobre blanco quedan en #689901, con contraste de 3.4:1, debajo del 4.5:1 recomendado para texto normal. Si se prefiere, pueden ir en negro con subrayado verde.

# ADR-013: Tipografías y paleta de kironmexico.com

**Estado:** Propuesto
**Fecha:** 10/12/2026
**Decide:** Laboratorios Kirón (pendiente de aprobación)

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
- Los verdes 800 y 900 (fondos oscuros) no están en el documento y se conservan. [FALTA DATO] si Kirón tiene un verde oscuro oficial para fondos.
- Si Kirón no aprueba #577F00 para enlaces, el documento indica dejarlos en negro y subrayados.

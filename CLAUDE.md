# CLAUDE.md — Plataforma Kirón (Azul Clarito)

Archivo local de contexto para Claude Code. No se sube al repositorio (está en `.gitignore`).
Skills disponibles y cuándo usarlas: ver `skills.md`.

---

## 1. Quiénes somos

**Azul Clarito** — agencia de growth y desarrollo, México.

- Idioma: español de México. Inglés solo con clientes en EE. UU.
- Voz: confiada, consultiva y directa. Sin emojis. Si suena a IA, no se publica.
- No se explica terminología de performance (CAC, ROAS, CAPI, CPL).
- Moneda en MXN. Fechas en DD/MM/AAAA.
- Todo entregable va como archivo, con una o dos líneas de contexto.

## 2. Este proyecto

Prototipo navegable de la nueva plataforma de **Laboratorios Kirón** (cliente): sitio, catálogo, academia con panel del médico, webinars en vivo, Club MVZ y administrador. Migración de la v2.4.1 (JavaScript vanilla) a React + API.

### Stack y estructura

```
apps/web/        Vite + React 19 + TypeScript + React Router 7
apps/api/        Node 22 + Hono + Zod (datos semilla en memoria)
packages/shared/ Tipos de dominio, reglas del LMS, formatos (DD/MM/AAAA, MXN)
legacy/          Demo v2.4.1 original. NO SE MODIFICA: es la referencia de paridad
supabase/        Migraciones SQL por fases (ADR-007)
docs/            ADRs, mapa de rutas, despliegue
```

### Comandos

```bash
npm install
npm run dev          # API :8787 + web :5173 (Vite reenvía /api)
npm test             # shared, api y web (Vitest)
npm run typecheck
npm run lint
npm run build
```

Antes de dar algo por terminado: `npm run typecheck`, `npm run lint` y `npm test` en verde.

### Despliegue

- API: Render (`render.yaml`, Node 22, `npm start` corre `apps/api/dist/server.mjs`).
- Web: Vercel, con `VITE_API_URL` apuntando a Render. CORS en `apps/api/src/lib/origins.ts`.
- BD: Supabase en preparación (ADR-007, fase 1).
- Detalle en `docs/despliegue-render.md`.

### Reglas de negocio (ADR-005 y ADR-006)

- Un solo examen final por curso; la aprobación es por nota final.
- El precio es informativo; el acceso lo da la inscripción aprobada.
- La constancia exige todas las lecciones completas y el examen aprobado.
- Lección sin video = pendiente de grabación ("Grabación disponible próximamente"); el curso se publica igual. El alumno puede marcar "Visto" (temporal). Los cursos del catálogo se pasan al editor al editarlos (ADR-010).
- Las reglas viven en `packages/shared/src/lms.ts`; front y API las reutilizan, no se duplican.
- Login simulado (ADR-003): no apto para producción.

### Convenciones de código

- Código organizado por módulos: `apps/api/src/modules/<modulo>/{routes,service,schemas}.ts` y `apps/web/src/features/<feature>/`.
- Validación de entrada con Zod en la API.
- Textos de UI vía i18n (`apps/web/src/i18n/`), español e inglés. Nada de strings sueltos.
- Fechas y montos con los formatos de `packages/shared/src/format.ts`.
- Diseño: Kirón tiene design system propio (`apps/web/src/styles/tokens.css`, Montserrat + Source Sans 3). Se usa el suyo, no el de Azul Clarito.
- Decisiones de arquitectura nuevas se documentan como ADR en `docs/arquitectura/`.
- Ramas por cambio (`feat/…`, `fix/…`) y PR a `main`. No se hace commit ni push sin pedirlo.

### Pendientes conocidos

- [FALTA DATO] Si los precios de Kirón incluyen IVA (`PRICE_IVA` en `packages/shared/src/format.ts`).
- [FALTA DATO] Costo mensual en MXN de Render y Supabase.

## 3. Proceso de la agencia

Se usa siempre vía `azulclarito-growth-os`; no se inventa proceso.

- Con el cliente se habla de **A.D.A.P.T.A.™**. Internamente, fases 0 a 4: Venta, Onboarding, Implementación, Lanzamiento y Optimización/Reporting (en loop).
- Nunca se citan SOPs frente a un cliente.
- Onboarding: SOP de 45 días. El día 0 es cuando llegan los accesos completos.
- Cuentas vivas: optimización semanal (SOP-AC-OPS-001).
- Siempre deciden personas: el WIN de calificación, la aceptación de la propuesta y la aprobación de la estrategia.
- Ninguna propuesta se envía sin presentarla antes en vivo.

### Paid media

- Solo se lanza con pixel y CAPI validados y el plan firmado.
- Nunca se lanza en lunes ni en viernes.
- No se toca la estructura en los 7 días posteriores al lanzamiento.
- Escalamiento: hasta +25 % diario. Arriba de +30 % requiere firma del Account Lead.
- Si falla el tracking, la cuenta pasa a **Data Issue** y no se optimiza.

### Reportes

- Nada se reporta como hecho antes de ejecutarlo.
- No se inventan cifras: se marca `[FALTA DATO]`.
- Los reportes internos (Account Lead y trafficker) nunca van al cliente.

## 4. Datos y privacidad

- No mezclar información entre clientes.
- Nombrar solo a clientes que lo autorizaron; si hay duda, anonimizar.
- Datos de leads conforme a la LFPDPPP.
- Nunca incluir contraseñas, tokens ni `.env` en código, commits o entregables. Solo `.env.example`.

## 5. México

- Indicar si un precio lleva IVA y considerar CFDI.
- DC-3 en capacitaciones (aplica a constancias de la academia si son con valor curricular).
- SEP/NEM con clientes escolares.
- Sin precios en material para prospectos fríos.

## 6. Herramientas

- Trabajar con datos reales de los conectores (Meta, Supermetrics, HubSpot, ClickUp, Drive).
- Confirmar antes de gastar presupuesto, publicar, enviar a clientes o borrar.
- Archivos: primero el contenido, después docx, xlsx o pptx.

# Plataforma Kirón

Prototipo navegable de la nueva plataforma de Laboratorios Kirón: sitio, catálogo, academia con panel del médico, webinars en vivo, Club MVZ y administrador. Desarrollado por Azul Clarito.

> Estado: migración de la v2.4.1 (JavaScript vanilla) a React + API en curso. El demo original sigue intacto en `legacy/` como referencia de paridad.

## Estructura

```
apps/
  web/        Frontend · Vite + React 19 + TypeScript + React Router 7
  api/        Backend · Node + Hono + Zod (datos semilla en memoria)
packages/
  shared/     Tipos de dominio, reglas del LMS y formatos (fechas DD/MM/AAAA, MXN)
legacy/       Demo v2.4.1 original, sin cambios
supabase/
  migrations/     Esquema SQL por fases (ADR-007)
docs/
  arquitectura/         ADRs
  mapa-rutas.md         Rutas del frontend y endpoints de la API
  despliegue-render.md  Pruebas en Render (API y web), producción en el servidor de Grupo Garvo, BD en Supabase
```

## Requisitos
- Node 22.9 o superior (probado con Node 22 y 24) y npm 10 o superior.

## Uso

```bash
npm install          # instala todo el monorepo
npm run dev          # API en :8787 y web en :5173 (Vite reenvía /api a la API)
npm run dev:web      # solo frontend
npm run dev:api      # solo API
npm test             # tests de shared, api y web
npm run typecheck
npm run lint
npm run build
```

Para ver el demo original, abre `legacy/index.html` en el navegador.

## Variables de entorno
Copia `apps/api/.env.example` a `apps/api/.env`; la API lo carga sola al arrancar en local. No se sube ningún `.env` al repositorio.
En el frontend, `VITE_API_URL` apunta a la API cuando vive en otro dominio (vacío en local y cuando comparten origen) y `VITE_AUTH_MODE` elige el inicio de sesión: `demo` (por defecto, rol simulado) o `supabase` (sesión real en cookies; exige `AUTH_MODE=supabase` en la API y mismo origen, como el proxy de `npm run dev`). Detalle en `docs/despliegue-render.md`.

Sesión real en local: `npm run dev:supabase` levanta la API con `apps/api/.env.supabase-local` (puerto 8788, sin leer `apps/api/.env`) y la web con `VITE_AUTH_MODE=supabase`, con el proxy de `/api` hacia ese puerto (`KIRON_API_PROXY` lo cambia). `npm run dev` sigue siendo el demo completo. Si la web y la API no están en el mismo modo, la web lo avisa en pantalla (compara con `GET /api/health`, que devuelve `auth`). Con sesión real, el acceso del administrador sigue bloqueado hasta que exista el doble factor y la asistencia a webinars no se registra hasta que el reproductor mida los minutos (la API responde 409).

## Despliegue
- Vercel quedó retirado (web y API). `vercel.json` es obsoleto: sigue en el repo, sin uso.
- Pruebas (provisional): Render. API con `render.yaml` (`npm run build -w @kiron/api` empaqueta `apps/api/dist/server.mjs`) y web estática.
- Producción (definitiva): servidor propio de Grupo Garvo. PENDIENTE de confirmación del equipo: [FALTA DATO] detalles del servidor.
- Base de datos: Supabase con Drizzle (ADR-007, aprobado). Etapa 1 lista: catálogo, marcas, esquema `legado`, perfiles y rol `kiron_api`. Detalle en `supabase/README.md`.

## Reglas de negocio clave
Ver `docs/arquitectura/adr-005-reglas-lms-compartidas.md`. En resumen: un solo examen final por curso, el precio es informativo, el acceso lo da la inscripción aprobada, y la constancia exige todas las lecciones y el examen aprobado.

## Pendientes conocidos
- [FALTA DATO] Si los precios de Kirón incluyen IVA (`packages/shared/src/format.ts`, `PRICE_IVA`).
- [FALTA DATO] Costo mensual en MXN de Supabase (Render es solo para pruebas).
- Login simulado: no apto para producción (ADR-003).

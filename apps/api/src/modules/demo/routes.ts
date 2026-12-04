/* Sesión simulada y reinicio de datos del demo (ADR-003). */
import { Hono } from "hono";
import { DEMO_ADMIN, DEMO_USER, type MeResponse } from "@kiron/shared";
import type { RoleVars } from "../../lib/demo-role";
import { demoResetHabilitado, type Env } from "../../env";
import { resetStore } from "../../store";
import { balanceOf } from "../club/service";

export const demoPublic = new Hono<RoleVars>().get("/sesion", (c) => {
  const role = c.get("role");
  if (!role) return c.json({ error: "Inicia sesión para continuar" }, 401);
  const body: MeResponse =
    role === "admin" ? { rol: role, usuario: { ...DEMO_ADMIN }, puntos: null } : { rol: role, usuario: { ...DEMO_USER }, puntos: balanceOf(DEMO_USER.name) };
  return c.json(body);
});

/* POST /demo/reset restaura todos los datos semilla. Solo se registra con NODE_ENV=development y AUTH_MODE=demo;
   en cualquier otro caso la ruta no existe y responde el 404 general. */
export const demoReset = (e: Pick<Env, "NODE_ENV" | "AUTH_MODE">): Hono<RoleVars> => {
  const r = new Hono<RoleVars>();
  if (!demoResetHabilitado(e)) return r;
  return r.post("/demo/reset", (c) => {
    resetStore();
    return c.json({ ok: true });
  });
};

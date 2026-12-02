import { serve } from "@hono/node-server";
import { app } from "./app";
import { env } from "./env";
import { closeDb } from "./lib/db";

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST }, (info) => {
  console.log(`API Kirón escuchando en el puerto ${info.port} (${env.NODE_ENV})`);
});

/* Render manda SIGTERM al redesplegar: se dejan terminar las peticiones en curso y luego se cierra el pool de Postgres. */
const shutdown = () => server.close(() => void closeDb().finally(() => process.exit(0)));
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

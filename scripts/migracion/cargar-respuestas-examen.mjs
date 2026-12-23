#!/usr/bin/env node
/**
 * Carga el desglose histórico de respuestas por pregunta (respuestas_examen.csv + cursos.json) en los intentos
 * migrados de WordPress guardados en public.academia_registros (coleccion = 'intentos').
 *
 *   - Guarda el arreglo resuelto en datos.detalleHistorico (AnswerDetail[]), visible solo para administración
 *     en /admin/academia/intentos.
 *   - No toca intentos que ya tienen ans (presentados en la nueva plataforma) ni intentos que ya tienen
 *     detalleHistorico (salvo --sobrescribir).
 *   - Funciona con el rol kiron_api (apps/api/.env) y pooler :6543 (prepare: false).
 *   - Antes de escribir guarda un respaldo en --respaldo=<archivo.json> (obligatorio sin --simular).
 *   - Nunca imprime correos, nombres ni respuestas: solo conteos agregados.
 *
 * Uso (desde la raíz):
 *   npx tsx --env-file=apps/api/.env scripts/migracion/cargar-respuestas-examen.mjs <carpeta> --produccion=<ref> [--simular | --respaldo=<archivo.json>] [--sobrescribir]
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "csv-parse/sync";
import postgres from "postgres";
import { opcion, verificarProyecto } from "./guarda.mjs";

const MARCA = "kiron";
const LOTE = 250;

const limpiarTexto = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/* Indexa todas las preguntas de cursos.json por question_id de WordPress. */
export function construirMapaPreguntas(cursosJson) {
  const mapa = new Map();
  for (const c of cursosJson ?? []) {
    for (const m of c.modulos ?? []) {
      for (const e of m.elementos ?? []) {
        for (const q of e.preguntas ?? []) {
          const qid = String(q.question_id ?? "").trim();
          if (!qid) continue;
          const respuestas = new Map();
          const correctas = [];
          for (const r of q.respuestas ?? []) {
            const aid = String(r.answer_id ?? "").trim();
            const texto = limpiarTexto(r.answer_title);
            const correcta = String(r.is_correct) === "1" || r.is_correct === true;
            if (aid) respuestas.set(aid, { texto, correcta });
            if (correcta && texto) correctas.push(texto);
          }
          mapa.set(qid, {
            id: Number.parseInt(qid, 10) || 0,
            titulo: limpiarTexto(q.question_title) || `Pregunta ${qid}`,
            respuestas,
            correctas,
          });
        }
      }
    }
  }
  return mapa;
}

/* Normaliza given_answer de Tutor LMS: JSON array (multiple_choice), ID numérico (true_false) o texto. */
export function parsearElegidas(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return [];
  if (s.startsWith("[")) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) return arr.map((x) => String(x ?? "").trim()).filter(Boolean);
    } catch {
      /* Continúa como texto plano. */
    }
  }
  return [s];
}

/* Convierte las filas de respuestas_examen.csv de un intento en AnswerDetail[] listos para mostrar en Admin. */
export function construirDetalleIntento(filasResp, mapaPreguntas) {
  const ordenadas = [...filasResp].sort((a, b) => (Number(a.attempt_answer_id) || 0) - (Number(b.attempt_answer_id) || 0));
  return ordenadas.map((r, idx) => {
    const qid = String(r.question_id ?? "").trim();
    const q = mapaPreguntas.get(qid);
    const ids = parsearElegidas(r.given_answer);
    const ok = String(r.is_correct) === "1" || r.is_correct === true;
    if (!q) {
      return {
        i: Number.parseInt(qid, 10) || idx,
        q: `Pregunta #${qid || idx + 1}`,
        elegidas: ids,
        correctas: [],
        ok,
      };
    }
    const elegidas = ids.map((id) => q.respuestas.get(id)?.texto ?? id).filter(Boolean);
    return {
      i: q.id || idx,
      q: q.titulo,
      elegidas,
      correctas: q.correctas,
      ok,
    };
  });
}

/* Cruza intentos_examen.csv + respuestas_examen.csv contra los registros de intentos ya existentes en BD. */
export function planearActualizaciones({
  cursosJson,
  usuariosCsv,
  intentosCsv,
  respuestasCsv,
  usuariosDb,
  cursosDb,
  registrosIntentos,
  sobrescribir = false,
}) {
  const mapaPreguntas = construirMapaPreguntas(cursosJson);
  const porCorreo = new Map(usuariosDb.map((u) => [String(u.correo ?? "").trim().toLowerCase(), String(u.cuenta_id)]));
  const cuentaPorWp = new Map();
  for (const u of usuariosCsv) {
    const cid = porCorreo.get(String(u.email ?? "").trim().toLowerCase());
    if (cid) cuentaPorWp.set(String(u.wp_id), cid);
  }
  const slugPorCursoWp = new Map(cursosDb.filter((c) => c.wp_id != null).map((c) => [String(c.wp_id), String(c.slug)]));

  const respPorIntentoWp = new Map();
  for (const r of respuestasCsv) {
    const aid = String(r.quiz_attempt_id ?? "").trim();
    if (!aid) continue;
    const lista = respPorIntentoWp.get(aid) ?? [];
    lista.push(r);
    respPorIntentoWp.set(aid, lista);
  }

  /* Índice de intentos en BD por "cuenta_id|slug|n". */
  const bdPorClave = new Map();
  for (const reg of registrosIntentos) {
    const d = reg.datos ?? {};
    const k = `${reg.cuenta_id}|${d.s}|${Number(d.n)}`;
    bdPorClave.set(k, reg);
  }

  /* Agrupa los intentos cerrados de WordPress por alumno y curso, en orden cronológico (1..N). */
  const grupos = new Map();
  const stats = {
    intentosCerradosWp: 0,
    actualizados: 0,
    respuestasCargadas: 0,
    yaConDetalle: 0,
    nativosSinTocar: 0,
    sinRespuestasEnCsv: 0,
    sinCuentaOCurso: 0,
    sinIntentoEnBd: 0,
  };

  for (const it of intentosCsv) {
    if (it.attempt_status !== "attempt_ended") continue;
    stats.intentosCerradosWp++;
    const cid = cuentaPorWp.get(String(it.user_id));
    const slug = slugPorCursoWp.get(String(it.course_id));
    if (!cid || !slug) {
      stats.sinCuentaOCurso++;
      continue;
    }
    const k = `${cid}|${slug}`;
    const lista = grupos.get(k) ?? [];
    lista.push(it);
    grupos.set(k, lista);
  }

  const cambios = [];
  for (const [k, lista] of grupos) {
    lista.sort((a, b) => String(a.attempt_started_at ?? "").localeCompare(String(b.attempt_started_at ?? "")) || (Number(a.attempt_id) || 0) - (Number(b.attempt_id) || 0));
    lista.forEach((it, idx) => {
      const n = idx + 1;
      const reg = bdPorClave.get(`${k}|${n}`);
      if (!reg) {
        stats.sinIntentoEnBd++;
        return;
      }
      const d = reg.datos ?? {};
      if (Array.isArray(d.ans) && d.ans.length > 0) {
        stats.nativosSinTocar++;
        return;
      }
      if (!sobrescribir && Array.isArray(d.detalleHistorico) && d.detalleHistorico.length > 0) {
        stats.yaConDetalle++;
        return;
      }
      const filasResp = respPorIntentoWp.get(String(it.attempt_id)) ?? [];
      if (!filasResp.length) {
        stats.sinRespuestasEnCsv++;
        return;
      }
      const detalleHistorico = construirDetalleIntento(filasResp, mapaPreguntas);
      cambios.push({
        clave: reg.clave,
        crudo: reg.crudo,
        datos: { ...d, detalleHistorico },
      });
      stats.actualizados++;
      stats.respuestasCargadas += detalleHistorico.length;
    });
  }

  return { cambios, stats };
}

class Simulacion extends Error {}

async function main() {
  const args = process.argv.slice(2);
  const simular = args.includes("--simular");
  const sobrescribir = args.includes("--sobrescribir");
  const respaldo = opcion(args, "respaldo");
  const dir = args.find((a) => !a.startsWith("--"));

  try {
    verificarProyecto({ databaseUrl: process.env.DATABASE_URL, produccion: opcion(args, "produccion") });
    if (!dir) throw new Error("Falta la carpeta de la exportación.");
    if (!simular && !respaldo) throw new Error("Falta --respaldo=<archivo.json>.");
    if (respaldo && fs.existsSync(respaldo)) throw new Error("El archivo de respaldo ya existe.");
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }

  const leerCsv = (f) => parse(fs.readFileSync(path.join(dir, f)), { columns: true, bom: true, relax_quotes: true });
  const cursosJson = JSON.parse(fs.readFileSync(path.join(dir, "cursos.json"), "utf8"));
  const usuariosCsv = leerCsv("usuarios.csv");
  const intentosCsv = leerCsv("intentos_examen.csv");
  const respuestasCsv = leerCsv("respuestas_examen.csv");

  const sql = postgres(process.env.DATABASE_URL, { prepare: false, ssl: "require", max: 1, onnotice: () => {} });
  let codigo = 0;
  try {
    await sql.begin(async (tx) => {
      const usuariosDb = [];
      for (let desde = 0; ; desde += 200) {
        const p = await tx`select cuenta_id::text, correo from public.admin_usuarios(${MARCA}, null, null, 'todos', 200, ${desde})`;
        usuariosDb.push(...p);
        if (p.length < 200) break;
      }
      const cursosDb = await tx`select wp_id::text, slug from public.academia_cursos where marca = ${MARCA} and wp_id is not null`;
      const registrosIntentos = await tx`
        select clave, cuenta_id::text, datos, datos::text as crudo
          from public.academia_registros
         where marca = ${MARCA} and coleccion = 'intentos'`;

      const { cambios, stats } = planearActualizaciones({
        cursosJson,
        usuariosCsv,
        intentosCsv,
        respuestasCsv,
        usuariosDb,
        cursosDb,
        registrosIntentos,
        sobrescribir,
      });

      console.log(
        `Intentos cerrados WP: ${stats.intentosCerradosWp}. Actualizados: ${stats.actualizados} (${stats.respuestasCargadas} respuestas).`,
      );
      console.log(
        `Ya con detalle: ${stats.yaConDetalle}. Nativos sin tocar: ${stats.nativosSinTocar}. Sin respuestas en CSV: ${stats.sinRespuestasEnCsv}. Sin cuenta/curso: ${stats.sinCuentaOCurso}. Sin intento en BD: ${stats.sinIntentoEnBd}.`,
      );

      if (!simular) {
        fs.writeFileSync(
          respaldo,
          JSON.stringify({
            fecha: new Date().toISOString(),
            intentos: registrosIntentos.map((r) => ({ clave: r.clave, cuenta_id: r.cuenta_id, datos: r.datos })),
            actualizados: cambios.map((c) => c.clave),
          }),
          { flag: "wx" },
        );
        console.log(`Respaldo: ${registrosIntentos.length} intentos.`);
      }

      let aplicados = 0;
      for (let i = 0; i < cambios.length; i += LOTE) {
        const lote = cambios.slice(i, i + LOTE);
        const res = await tx`
          update public.academia_registros r
             set datos = x.datos, actualizado_en = now()
            from jsonb_to_recordset(${JSON.stringify(lote)}::text::jsonb) as x(clave text, crudo text, datos jsonb)
           where r.marca = ${MARCA}
             and r.coleccion = 'intentos'
             and r.clave = x.clave
             and r.datos = x.crudo::jsonb`;
        aplicados += res.count;
      }
      if (aplicados !== cambios.length) throw new Error(`Solo se actualizaron ${aplicados} de ${cambios.length}; se deshizo todo.`);
      if (simular) throw new Simulacion();
    });
    console.log("Desglose histórico cargado. Reinicia la API para reflejarlo en memoria.");
  } catch (e) {
    if (e instanceof Simulacion) console.log("Simulación: se probó y se deshizo; no se guardó nada.");
    else {
      console.error("No se cargó nada:", e.code ?? e.message);
      codigo = 2;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}

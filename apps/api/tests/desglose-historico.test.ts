import { describe, expect, it } from "vitest";
import { db } from "../src/store";
import { admin, call, useDemo } from "./helpers";
import {
  construirDetalleIntento,
  construirMapaPreguntas,
  parsearElegidas,
  planearActualizaciones,
} from "../../../scripts/migracion/cargar-respuestas-examen.mjs";

useDemo();

describe("Desglose histórico de respuestas de examen (solo administración)", () => {
  it("expone detalleHistorico en /admin/academia/intentos/:id y lo restringe a admin", async () => {
    const intento = db().intentos.find((a) => a.estado === "calificado");
    expect(intento).toBeTruthy();
    intento!.ans = null;
    intento!.detalleHistorico = [
      {
        i: 11,
        q: "Son características de la córnea",
        elegidas: ["Transparencia, avascular, lisa."],
        correctas: ["Transparencia, avascular, lisa."],
        ok: true,
      },
      {
        i: 12,
        q: "¿La córnea es vascular?",
        elegidas: ["Verdadero"],
        correctas: ["Falso"],
        ok: false,
      },
    ];

    const lista = await admin.get("/academia/intentos");
    expect(lista.status).toBe(200);
    const fila = lista.body.find((r: { id: number }) => r.id === intento!.id);
    expect(fila?.conDetalle).toBe(true);

    const det = await admin.get(`/academia/intentos/${intento!.id}`);
    expect(det.status).toBe(200);
    expect(det.body.respuestas).toHaveLength(2);
    expect(det.body.respuestas[0]).toMatchObject({
      i: 11,
      q: "Son características de la córnea",
      ok: true,
    });
    expect(det.body.respuestas[1]).toMatchObject({
      i: 12,
      elegidas: ["Verdadero"],
      correctas: ["Falso"],
      ok: false,
    });

    /* El alumno nunca puede consultar el desglose de administración. */
    const comoAlumno = await call("GET", `/api/admin/academia/intentos/${intento!.id}`, { role: "mvz" });
    expect(comoAlumno.status).toBe(403);
  });

  it("resuelve preguntas de cursos.json + respuestas_examen.csv y planea actualizaciones idempotentes", () => {
    const cursosJson = [
      {
        wp_id: 29157,
        modulos: [
          {
            elementos: [
              {
                tipo: "tutor_quiz",
                preguntas: [
                  {
                    question_id: "11",
                    question_title: "Son características de la córnea",
                    respuestas: [
                      { answer_id: "41", answer_title: "Vascular", is_correct: "0" },
                      { answer_id: "43", answer_title: "Avascular y lisa", is_correct: "1" },
                    ],
                  },
                  {
                    question_id: "12",
                    question_title: "¿Es verdadero?",
                    respuestas: [
                      { answer_id: "50", answer_title: "Verdadero", is_correct: "1" },
                      { answer_id: "51", answer_title: "Falso", is_correct: "0" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const mapa = construirMapaPreguntas(cursosJson);
    expect(parsearElegidas('["43"]')).toEqual(["43"]);
    expect(parsearElegidas("50")).toEqual(["50"]);
    expect(parsearElegidas("")).toEqual([]);

    const detalle = construirDetalleIntento(
      [
        { attempt_answer_id: "2", question_id: "12", given_answer: "51", is_correct: "0" },
        { attempt_answer_id: "1", question_id: "11", given_answer: '["43"]', is_correct: "1" },
      ],
      mapa,
    );
    expect(detalle).toEqual([
      { i: 11, q: "Son características de la córnea", elegidas: ["Avascular y lisa"], correctas: ["Avascular y lisa"], ok: true },
      { i: 12, q: "¿Es verdadero?", elegidas: ["Falso"], correctas: ["Verdadero"], ok: false },
    ]);

    const dMigrado = { id: 1001, s: "kiroftal-2", n: 1, nota: 5, ok: false, ans: null };
    const dNativo = { id: 1002, s: "kiroftal-2", n: 2, nota: 10, ok: true, ans: [{ i: 0, v: [0], ok: true }] };
    const plan = planearActualizaciones({
      cursosJson,
      usuariosCsv: [{ wp_id: "700", email: "Medico.Uno@kiron.test" }],
      intentosCsv: [
        { attempt_id: "10", course_id: "29157", user_id: "700", attempt_status: "attempt_ended", attempt_started_at: "2025-05-26T10:00:00Z" },
        { attempt_id: "11", course_id: "29157", user_id: "700", attempt_status: "attempt_ended", attempt_started_at: "2025-05-27T10:00:00Z" },
      ],
      respuestasCsv: [
        { attempt_answer_id: "1", quiz_attempt_id: "10", question_id: "11", given_answer: '["43"]', is_correct: "1" },
        { attempt_answer_id: "2", quiz_attempt_id: "10", question_id: "12", given_answer: "51", is_correct: "0" },
        { attempt_answer_id: "3", quiz_attempt_id: "11", question_id: "11", given_answer: '["43"]', is_correct: "1" },
      ],
      usuariosDb: [{ cuenta_id: "11111111-1111-1111-1111-111111111111", correo: "medico.uno@kiron.test" }],
      cursosDb: [{ wp_id: "29157", slug: "kiroftal-2" }],
      registrosIntentos: [
        { clave: "1001", cuenta_id: "11111111-1111-1111-1111-111111111111", datos: dMigrado, crudo: JSON.stringify(dMigrado) },
        { clave: "1002", cuenta_id: "11111111-1111-1111-1111-111111111111", datos: dNativo, crudo: JSON.stringify(dNativo) },
      ],
    });

    expect(plan.stats).toMatchObject({
      intentosCerradosWp: 2,
      actualizados: 1,
      respuestasCargadas: 2,
      nativosSinTocar: 1,
    });
    expect(plan.cambios).toHaveLength(1);
    expect(plan.cambios[0]!.datos.detalleHistorico).toEqual(detalle);

    /* Idempotencia: si ya tiene detalleHistorico no vuelve a actualizarse. */
    const dYaCargado = plan.cambios[0]!.datos;
    const plan2 = planearActualizaciones({
      cursosJson,
      usuariosCsv: [{ wp_id: "700", email: "Medico.Uno@kiron.test" }],
      intentosCsv: [{ attempt_id: "10", course_id: "29157", user_id: "700", attempt_status: "attempt_ended", attempt_started_at: "2025-05-26T10:00:00Z" }],
      respuestasCsv: [{ attempt_answer_id: "1", quiz_attempt_id: "10", question_id: "11", given_answer: '["43"]', is_correct: "1" }],
      usuariosDb: [{ cuenta_id: "11111111-1111-1111-1111-111111111111", correo: "medico.uno@kiron.test" }],
      cursosDb: [{ wp_id: "29157", slug: "kiroftal-2" }],
      registrosIntentos: [{ clave: "1001", cuenta_id: "11111111-1111-1111-1111-111111111111", datos: dYaCargado, crudo: JSON.stringify(dYaCargado) }],
    });
    expect(plan2.cambios).toHaveLength(0);
    expect(plan2.stats.yaConDetalle).toBe(1);
  });
});

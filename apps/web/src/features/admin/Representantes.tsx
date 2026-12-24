/* Representantes (/admin/representantes): edita la página pública /representantes. Zonas (nombre, estados y personas) y
   contactos nacionales, en el orden en que salen en el sitio. Se guarda la página completa con PUT /api/admin/representantes. */
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { RepPerson, RepsResponse, RepZone } from "@kiron/shared";
import { Icon } from "../../components/Icon";
import { ApiStatus } from "../../components/ui";
import { useT } from "../../i18n";
import { apiPut } from "../../lib/api";
import { confirmAction, useAction, useAdminApi } from "./common";
import { MainHead } from "./Shell";

const DOMINIO = "@kironmexico.com";
const PERSONA_VACIA: RepPerson = ["", "", "", ""];

const mover = <T,>(l: T[], i: number, d: number): T[] => {
  const k = i + d;
  if (k < 0 || k >= l.length) return l;
  const c = l.slice();
  [c[i], c[k]] = [c[k]!, c[i]!];
  return c;
};

function Orden({ i, n, label, onMove }: { i: number; n: number; label: string; onMove: (d: number) => void }) {
  const t = useT();
  return (
    <>
      <button type="button" className="mini" onClick={() => onMove(-1)} disabled={i === 0} aria-label={`${t("Subir")} · ${label}`}>
        ↑
      </button>
      <button type="button" className="mini" onClick={() => onMove(1)} disabled={i === n - 1} aria-label={`${t("Bajar")} · ${label}`}>
        ↓
      </button>
    </>
  );
}

function Personas({ id, people, onChange }: { id: string; people: RepPerson[]; onChange: (p: RepPerson[]) => void }) {
  const t = useT();
  const set = (i: number, k: number, v: string) => onChange(people.map((p, j) => (j === i ? (p.map((x, m) => (m === k ? v : x)) as RepPerson) : p)));
  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl rep-adm">
          <thead>
            <tr>
              <th scope="col">{t("Nombre")}</th>
              <th scope="col">{t("Puesto (opcional)")}</th>
              <th scope="col">{t("Correo")}</th>
              <th scope="col">{t("Teléfono")}</th>
              <th scope="col">
                <span className="sr">{t("Acciones")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((p, i) => {
              const quien = p[0] || `${t("Persona")} ${i + 1}`;
              return (
                <tr key={i}>
                  <td>
                    <input className="input" aria-label={`${t("Nombre")} · ${quien}`} value={p[0]} maxLength={120} required onChange={(e) => set(i, 0, e.target.value)} />
                  </td>
                  <td>
                    <input className="input" aria-label={`${t("Puesto (opcional)")} · ${quien}`} value={p[1]} maxLength={80} onChange={(e) => set(i, 1, e.target.value)} />
                  </td>
                  <td>
                    <span className="rep-mail">
                      <input
                        className="input"
                        aria-label={`${t("Usuario del correo")} · ${quien}`}
                        value={p[2]}
                        maxLength={64}
                        required
                        pattern="[A-Za-z0-9._\-]+"
                        title={t("Solo letras, números, punto, guion y guion bajo.")}
                        onChange={(e) => set(i, 2, e.target.value.replace(/@.*$/, ""))}
                      />
                      <small>{DOMINIO}</small>
                    </span>
                  </td>
                  <td>
                    <input
                      className="input"
                      type="tel"
                      aria-label={`${t("Teléfono")} · ${quien}`}
                      value={p[3]}
                      maxLength={20}
                      required
                      pattern="\D*(\d\D*){10}"
                      title={t("10 dígitos, por ejemplo 55 1234 5678.")}
                      placeholder="55 1234 5678"
                      onChange={(e) => set(i, 3, e.target.value)}
                    />
                  </td>
                  <td className="nowrap">
                    <Orden i={i} n={people.length} label={quien} onMove={(d) => onChange(mover(people, i, d))} />
                    <button type="button" className="mini danger" onClick={() => onChange(people.filter((_, j) => j !== i))} aria-label={`${t("Quitar")} · ${quien}`}>
                      <Icon name="trash-2" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" className="mini" id={id} style={{ marginTop: 10 }} onClick={() => onChange([...people, [...PERSONA_VACIA]])}>
        <Icon name="plus" /> {t("Agregar persona")}
      </button>
    </>
  );
}

function Editor({ inicial }: { inicial: RepsResponse }) {
  const t = useT();
  const { busy, run } = useAction();
  const [zonas, setZonas] = useState<RepZone[]>(inicial.zonas);
  const [nacionales, setNacionales] = useState<RepPerson[]>(inicial.nacionales);
  const [base, setBase] = useState(() => JSON.stringify(inicial));
  const cambios = JSON.stringify({ zonas, nacionales }) !== base;
  const setZona = (i: number, z: Partial<RepZone>) => setZonas((l) => l.map((x, j) => (j === i ? { ...x, ...z } : x)));
  const quitarZona = (i: number) =>
    confirmAction({
      title: "Quitar zona",
      message: t("Se quitará la zona {zona} con sus representantes. El cambio se publica al guardar.").replace("{zona}", zonas[i]!.zone || String(i + 1)),
      confirm: "Quitar zona",
      tone: "danger",
      onConfirm: () => setZonas((l) => l.filter((_, j) => j !== i)),
    });
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await run(() => apiPut<RepsResponse>("/admin/representantes", { zonas, nacionales }), "Representantes guardados. Ya se ven en el sitio.");
    if (r) {
      setZonas(r.zonas);
      setNacionales(r.nacionales);
      setBase(JSON.stringify(r));
    }
  };
  return (
    <form onSubmit={guardar}>
      {zonas.map((z, i) => {
        const nombre = z.zone || `${t("Zona")} ${i + 1}`;
        return (
          <section className="panel rep-zona" key={i} aria-label={`${t("Zona")} ${nombre}`}>
            <div className="rep-zona-h">
              <div className="form-row">
                <label className="l" htmlFor={`rz${i}`}>
                  {t("Zona")}
                </label>
                <input className="input" id={`rz${i}`} value={z.zone} maxLength={60} required placeholder={t("Ej. Centro")} onChange={(e) => setZona(i, { zone: e.target.value })} />
              </div>
              <span className="nowrap">
                <Orden i={i} n={zonas.length} label={nombre} onMove={(d) => setZonas((l) => mover(l, i, d))} />
                <button type="button" className="mini danger" onClick={() => quitarZona(i)}>
                  <Icon name="trash-2" /> {t("Quitar zona")}
                </button>
              </span>
            </div>
            <div className="form-row">
              <label className="l" htmlFor={`re${i}`}>
                {t("Estados que atiende")}
              </label>
              <textarea className="input" id={`re${i}`} rows={2} value={z.states} maxLength={400} required onChange={(e) => setZona(i, { states: e.target.value })} />
            </div>
            <Personas id={`rp${i}`} people={z.people} onChange={(people) => setZona(i, { people })} />
          </section>
        );
      })}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setZonas((l) => [...l, { zone: "", states: "", people: [] }])}>
        <Icon name="plus" /> {t("Agregar zona")}
      </button>
      <section className="panel rep-zona" style={{ marginTop: 22 }} aria-label={t("Contacto nacional")}>
        <h3>{t("Contacto nacional")}</h3>
        <p className="sub">{t("Personas que atienden en todo el país. Salen al final de la página.")}</p>
        <Personas id="rpn" people={nacionales} onChange={setNacionales} />
      </section>
      {/* Botones a la izquierda: a la derecha queda el botón flotante «¿Dudas?» del asistente (11/12/2026). */}
      <div className="rep-foot">
        <button className="btn btn-accent" type="submit" disabled={!cambios || busy}>
          {t("Guardar cambios")}
        </button>
        <button type="button" className="btn btn-ghost" disabled={!cambios || busy} onClick={() => {
          setZonas(inicial.zonas);
          setNacionales(inicial.nacionales);
        }}>
          {t("Descartar cambios")}
        </button>
        <span>{t(cambios ? "Hay cambios sin guardar." : "Sin cambios pendientes.")}</span>
      </div>
    </form>
  );
}

export function RepresentantesPage() {
  const t = useT();
  const { data, loading, error, refetch } = useAdminApi<RepsResponse>("/representantes");
  return (
    <>
      <MainHead
        title="Representantes"
        sub="Zonas y contactos de la página Representantes del sitio"
        actions={
          <Link className="btn btn-ghost btn-sm" to="/representantes" target="_blank" rel="noopener">
            <Icon name="external-link" /> {t("Ver página")}
          </Link>
        }
      />
      <ApiStatus loading={loading && !data} error={error} onRetry={refetch} />
      {data ? <Editor key={JSON.stringify(data)} inicial={data} /> : null}
    </>
  );
}

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/Button";
import { Badge, Card, List, ListRow, Section } from "@/components/Card";
import {
  DateInput,
  Field,
  Segmented,
  Select,
  TextArea,
} from "@/components/form";
import { Sheet, confirmDialog, toast } from "@/components/overlay";
import { useTables } from "@/data/hooks";
import { insert, remove, update } from "@/data/repo";
import { friendlyError } from "@/data/errors";
import { IRIS_PRESSURE, IRIS_PROTEINURIA } from "@/data/labels";
import type { RenalStage } from "@/data/schema";
import type { Tables } from "@/data/store";
import { formatDate, todayISO } from "@/lib/dates";
import { formatDecimal } from "@/lib/numbers";
import { analyteDef } from "@/features/exams/analytes";
import { examDate, examsWithValues } from "@/features/exams/trends";
import { pressuresOf } from "@/features/cardio/cardio";

/**
 * Nefrología: etapa IRIS que registra la profesional y los últimos valores renales registrados en exámenes.
 * La app no calcula ni sugiere la etapa (no trae rangos IRIS): solo muestra lo que ella decidió.
 */

type Stage = RenalStage["stage"];
type Proteinuria = NonNullable<RenalStage["proteinuria"]>;
type Pressure = NonNullable<RenalStage["pressure"]>;

export function renalStagesOf(t: Tables, patientId: string): RenalStage[] {
  return [...t.renalStages.values()]
    .filter((r) => r.patientId === patientId)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
}

/** Etapa más reciente de cada paciente. */
export function latestRenalStages(t: Tables): Map<string, RenalStage> {
  const m = new Map<string, RenalStage>();
  for (const r of t.renalStages.values()) {
    const prev = m.get(r.patientId);
    if (
      !prev ||
      r.date > prev.date ||
      (r.date === prev.date && r.createdAt > prev.createdAt)
    )
      m.set(r.patientId, r);
  }
  return m;
}

export function irisText(r: RenalStage): string {
  return [
    `IRIS ${r.stage}`,
    r.proteinuria && IRIS_PROTEINURIA[r.proteinuria],
    r.pressure && IRIS_PRESSURE[r.pressure],
  ]
    .filter(Boolean)
    .join(" · ");
}

export function IrisBadge({ stage }: { stage: RenalStage | undefined }) {
  if (!stage) return null;
  return (
    <Badge
      tone={
        stage.stage >= 3 ? "danger" : stage.stage === 2 ? "warning" : "info"
      }
    >
      IRIS {stage.stage}
    </Badge>
  );
}

const RENAL_CODES = ["crea", "sdma", "upc", "pas"];

/** Último valor registrado de creatinina, SDMA, UPC y presión sistólica, con su fecha (sin interpretar). */
function useLatestRenalValues(patientId: string) {
  const tables = useTables();
  return useMemo(() => {
    const exams = examsWithValues(
      [...tables.exams.values()].filter((e) => e.patientId === patientId),
    );
    const out: Array<{
      code: string;
      name: string;
      text: string;
      date: string;
    }> = [];
    for (const code of RENAL_CODES) {
      for (const e of exams) {
        const v = (e.values ?? []).find(
          (x) =>
            x.analyte === code && (x.value !== undefined || x.text?.trim()),
        );
        if (!v) continue;
        const def = analyteDef(code);
        const val =
          v.value !== undefined
            ? formatDecimal(v.value, def?.digits ?? 2)
            : (v.text ?? "");
        out.push({
          code,
          name: def?.name ?? v.name,
          text: [val, v.unit ?? def?.unit].filter(Boolean).join(" "),
          date: examDate(e),
        });
        break;
      }
    }
    // Si hay una medición de presión registrada aparte (más reciente que la del examen), se muestra esa.
    const bp = pressuresOf(tables, patientId)[0];
    const i = out.findIndex((v) => v.code === "pas");
    if (bp && (i < 0 || bp.date >= out[i].date)) {
      const item = { code: "pas", name: analyteDef("pas")?.name ?? "Presión sistólica", text: `${bp.systolic} mmHg`, date: bp.date };
      if (i < 0) out.push(item);
      else out[i] = item;
    }
    return out;
  }, [tables, patientId]);
}

export function RenalStageSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const stages = renalStagesOf(tables, patientId);
  const values = useLatestRenalValues(patientId);
  const [editing, setEditing] = useState<RenalStage | "new" | null>(null);
  const current = stages[0];
  return (
    <Section
      title="Nefrología (IRIS)"
      action={
        <Button
          size="sm"
          variant="ghost"
          icon={<Plus className="size-4" />}
          onClick={() => setEditing("new")}
        >
          Registrar etapa
        </Button>
      }
    >
      <div role="group" aria-label="Etapa IRIS">
        <Card className="space-y-2">
          {current ? (
            <>
              <p className="text-lg font-bold text-ink-900">
                {irisText(current)}
              </p>
              <p className="text-sm text-ink-600">
                Registrada el {formatDate(current.date)}
              </p>
              {current.notes && (
                <p className="whitespace-pre-wrap text-sm text-ink-700">
                  {current.notes}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-500">Sin etapa IRIS registrada.</p>
          )}
          {values.length > 0 && (
            <dl className="grid grid-cols-2 gap-2 border-t border-sand-100 pt-2 text-sm">
              {values.map((v) => (
                <div key={v.code}>
                  <dt className="text-xs text-ink-500">{v.name}</dt>
                  <dd className="font-semibold text-ink-800">
                    {v.text}{" "}
                    <span className="font-normal text-ink-500">
                      ({formatDate(v.date)})
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>
      {stages.length > 1 && (
        <List>
          {stages.slice(1).map((r) => (
            <ListRow
              key={r.id}
              onClick={() => setEditing(r)}
              title={irisText(r)}
              subtitle={formatDate(r.date)}
            />
          ))}
        </List>
      )}
      {current && (
        <button
          type="button"
          className="mt-1 min-h-11 px-1 text-sm font-semibold text-brand-700"
          onClick={() => setEditing(current)}
        >
          Corregir la etapa actual
        </button>
      )}
      {editing && (
        <RenalStageSheet
          patientId={patientId}
          existing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  );
}

function RenalStageSheet({
  patientId,
  existing,
  onClose,
}: {
  patientId: string;
  existing?: RenalStage;
  onClose: () => void;
}) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [stage, setStage] = useState<string | undefined>(
    existing ? String(existing.stage) : undefined,
  );
  const [proteinuria, setProteinuria] = useState<string>(
    existing?.proteinuria ?? "",
  );
  const [pressure, setPressure] = useState<string>(existing?.pressure ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const save = async () => {
    setTried(true);
    if (!stage || !date) return;
    const data = {
      patientId,
      date,
      stage: Number(stage) as Stage,
      proteinuria: (proteinuria || undefined) as Proteinuria | undefined,
      pressure: (pressure || undefined) as Pressure | undefined,
      notes: notes.trim() || undefined,
    };
    setBusy(true);
    try {
      if (existing)
        await update(
          "renalStages",
          existing.id,
          (cur) => ({ ...cur, ...data }),
          { baseRev: existing.rev },
        );
      else await insert("renalStages", data);
      toast.success("Etapa IRIS guardada");
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({
      title: "Eliminar etapa",
      message:
        "Úsalo solo si se registró por error. El cambio queda en el historial.",
      confirmLabel: "Eliminar",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await remove("renalStages", existing.id);
      toast.success("Etapa eliminada");
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? "Corregir etapa IRIS" : "Registrar etapa IRIS"}
      footer={
        <Button block onClick={save} loading={busy}>
          Guardar etapa
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-600">
          La etapa la defines tú: la app no la calcula ni la sugiere.
        </p>
        <Field
          label="Etapa IRIS"
          required
          error={tried && !stage ? "Elige la etapa" : null}
        >
          <Segmented
            name="Etapa IRIS"
            value={stage}
            onChange={setStage}
            options={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
              { value: "4", label: "4" },
            ]}
          />
        </Field>
        <Field label="Subetapa por proteinuria">
          <Select
            value={proteinuria}
            onChange={(e) => setProteinuria(e.target.value)}
          >
            <option value="">Sin registrar</option>
            {Object.entries(IRIS_PROTEINURIA).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Subetapa por presión arterial">
          <Select
            value={pressure}
            onChange={(e) => setPressure(e.target.value)}
          >
            <option value="">Sin registrar</option>
            {Object.entries(IRIS_PRESSURE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fecha" required>
          <DateInput
            value={date}
            onChange={setDate}
            clearable={false}
            max={todayISO()}
          />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            minRows={2}
            placeholder="Paciente estable, valores de dos controles…"
          />
        </Field>
        {existing && (
          <Button
            variant="secondary"
            className="text-red-700"
            icon={<Trash2 className="size-4" />}
            onClick={del}
          >
            Eliminar esta etapa
          </Button>
        )}
      </div>
    </Sheet>
  );
}

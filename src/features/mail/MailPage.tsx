import { useEffect, useState } from 'react';
import { ExternalLink, Mail, RefreshCw } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Badge, Card, Notice, Section } from '@/components/Card';
import { Segmented } from '@/components/form';
import { clearMailToken, getMailToken, startAuth, takeAuthResult } from '@/features/sync/auth';
import { mailAvailable } from '@/features/sync/config';
import { KIND_ORDER, startOfDay } from './detect';
import { gmailLink, MailAuthError, scanMail, type MailItem, type MailScan } from './gmail';

const DAY_MS = 24 * 60 * 60 * 1000;
const UPCOMING_DAYS = 7;
const SHORT_DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function dayLabel(ms: number): string {
  const d = new Date(ms);
  const days = Math.round((startOfDay(d).getTime() - startOfDay(new Date()).getTime()) / DAY_MS);
  const base = `${SHORT_DAYS[d.getDay()]} ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
  if (days === 0) return `Hoy (${base})`;
  if (days === 1) return `Mañana (${base})`;
  return base;
}

function authErrorText(error?: string): string {
  if (error === 'access_denied') return 'No se dio el permiso en Google. Puedes intentarlo de nuevo cuando quieras.';
  return 'No se pudo conectar con Gmail. Intenta de nuevo.';
}

function MailRow({ item, account, detail }: { item: MailItem; account: string; detail?: boolean }) {
  return (
    <li className="border-l-[3px] border-sand-300 pl-3">
      <a href={gmailLink(account, item.threadId)} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 font-semibold text-brand-800 underline-offset-2 active:underline">
        <span>{item.subject}</span>
        <ExternalLink className="mt-1 size-3.5 shrink-0" aria-hidden />
      </a>
      <p className="text-sm text-ink-500">
        {item.from}
        {item.kind && ` · ${item.kind}`}
        {item.date !== null && ` · fecha: ${dayLabel(item.date)}`}
      </p>
      {detail && item.snippets.map((s, i) => <p key={i} className="mt-1 text-[15px] text-ink-700">«{s}»</p>)}
    </li>
  );
}

/** Más › Pendientes del correo (prueba). Lee Gmail en el dispositivo, solo lectura; no guarda nada. */
export function MailPage() {
  const [days, setDays] = useState<'3' | '7' | '14'>('3');
  const [scan, setScan] = useState<MailScan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (token: string, d = days) => {
    setBusy(true);
    setError(null);
    try {
      setScan(await scanMail(token, Number(d)));
    } catch (e) {
      if (e instanceof MailAuthError) {
        clearMailToken();
        setError('Google pide confirmar el permiso (dura una hora cada vez). Toca «Conectar Gmail y revisar».');
      } else {
        setError(e instanceof Error ? e.message : 'No se pudo revisar el correo.');
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const r = takeAuthResult('mail');
    if (r && !r.ok) setError(authErrorText(r.error));
    const token = getMailToken();
    if (r?.ok && token) void run(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const check = () => {
    const token = getMailToken();
    if (token) void run(token);
    else startAuth({ purpose: 'mail', chooseAccount: true });
  };

  const today = startOfDay(new Date()).getTime();
  const upcoming = (scan?.pending ?? [])
    .filter((p) => p.date !== null && p.date < today + (UPCOMING_DAYS + 1) * DAY_MS)
    .sort((a, b) => (a.date ?? 0) - (b.date ?? 0));

  return (
    <>
      <PageHeader title="Pendientes del correo" back="/mas" />
      <Page>
        <Section title="Cómo funciona">
          <Card className="space-y-2 text-[15px] leading-relaxed text-ink-700">
            <p>
              <Badge tone="accent">Prueba</Badge> La app revisa tu Gmail y te muestra plazos, citas, pagos y pedidos con sus fechas.
            </p>
            <p>
              <b>Solo lee:</b> no puede responder, borrar, mover ni marcar correos. Todo se analiza en este dispositivo, sin IA, y no se guarda: al salir de
              esta pantalla se olvida.
            </p>
            <p>Busca palabras y fechas, así que puede equivocarse. Toca cada correo para abrir el original en Gmail.</p>
          </Card>
        </Section>

        {!mailAvailable() && <Notice tone="info">La lectura del correo no está habilitada en esta versión.</Notice>}
        {error && <Notice tone="warning">{error}</Notice>}

        {mailAvailable() && (
          <Section title="Revisar">
            <Card className="space-y-3">
              <p className="text-sm font-semibold text-ink-700">Correos de los últimos</p>
              <Segmented
                name="Días a revisar"
                value={days}
                onChange={(v) => {
                  setDays(v);
                  const token = getMailToken();
                  if (scan && token) void run(token, v);
                }}
                options={[
                  { value: '3', label: '3 días' },
                  { value: '7', label: '7 días' },
                  { value: '14', label: '14 días' },
                ]}
              />
              <Button block size="lg" loading={busy} icon={scan ? <RefreshCw className="size-5" /> : <Mail className="size-5" />} onClick={check}>
                {scan ? 'Revisar de nuevo' : 'Conectar Gmail y revisar'}
              </Button>
              {scan && <p className="text-sm text-ink-500">Cuenta: {scan.account}</p>}
            </Card>
          </Section>
        )}

        {scan && (
          <>
            <Section title={`Próximos ${UPCOMING_DAYS} días`}>
              <Card>
                {upcoming.length ? (
                  <ul className="space-y-3">
                    {upcoming.map((p) => (
                      <MailRow key={p.threadId} item={p} account={scan.account} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-[15px] text-ink-500">Nada con fecha en los correos revisados.</p>
                )}
              </Card>
            </Section>

            <Section title="Posibles pendientes">
              {scan.pending.length === 0 && (
                <Card>
                  <p className="text-[15px] text-ink-500">No encontré plazos, citas, pagos ni pedidos.</p>
                </Card>
              )}
              {KIND_ORDER.map((kind) => {
                const list = scan.pending.filter((p) => p.kind === kind);
                if (!list.length) return null;
                return (
                  <Card key={kind} className="mb-3 space-y-3">
                    <h3 className="font-semibold text-ink-900">
                      {kind} ({list.length})
                    </h3>
                    <ul className="space-y-3">
                      {list.map((p) => (
                        <MailRow key={p.threadId} item={p} account={scan.account} detail />
                      ))}
                    </ul>
                  </Card>
                );
              })}
            </Section>

            {scan.others.length > 0 && (
              <Section title={`Otros correos de personas (${scan.others.length})`}>
                <Card className="space-y-3">
                  <p className="text-sm text-ink-500">No encontré fechas ni pedidos en estos, pero los escribió una persona: revísalos por si acaso.</p>
                  <ul className="space-y-3">
                    {scan.others.map((o) => (
                      <MailRow key={o.threadId} item={o} account={scan.account} />
                    ))}
                  </ul>
                </Card>
              </Section>
            )}
          </>
        )}
      </Page>
    </>
  );
}

import { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, Notice, Section } from '@/components/Card';
import { Checkbox } from '@/components/form';
import { confirmDialog, Sheet, toast } from '@/components/overlay';
import { friendlyError } from '@/data/errors';
import { formatDateTime } from '@/lib/dates';
import { RestoreFromBackup } from '@/features/auth/RestoreFromBackup';
import type { ParsedBackup } from '@/features/backup/backup';
import { getToken, startAuth, takeAuthResult } from './auth';
import { syncAvailable } from './config';
import { downloadSyncFile, getSyncConfig, overwriteRemote, setSyncConfig, syncFileAsBackup, type SyncConfig } from './engine';
import { driveApi, runSync, useSyncState } from './runner';

function authErrorText(error?: string): string {
  if (error === 'access_denied') return 'No se dio el permiso en Google. Puedes intentarlo de nuevo cuando quieras.';
  if (error === 'interaction_required' || error === 'login_required' || error === 'consent_required' || error === 'account_selection_required')
    return 'Google necesita que confirmes tu cuenta. Toca «Conectar con Google Drive».';
  return 'No se pudo conectar con Google. Intenta de nuevo.';
}

/** Ajustes › Sincronización con Google Drive. */
export function SyncSettings() {
  const state = useSyncState();
  const [cfg, setCfg] = useState<SyncConfig | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [restore, setRestore] = useState<{ parsed: ParsedBackup; fileId: string } | null>(null);

  const reload = async () => setCfg((await getSyncConfig()) ?? null);

  useEffect(() => {
    const r = takeAuthResult('sync');
    if (r && !r.ok) setAuthError(authErrorText(r.error));
    void (async () => {
      const c = await getSyncConfig();
      if (r?.ok && !c?.enabled) await setSyncConfig({ ...(c ?? { autoConnect: true }), enabled: true });
      await reload();
      if (r?.ok) void runSync(true).then(reload);
    })();
  }, []);

  useEffect(() => {
    if (state.phase === 'idle') void reload();
  }, [state.phase, state.lastSyncAt]);

  const connect = () => {
    setAuthError(null);
    if (getToken()) {
      void (async () => {
        await setSyncConfig({ ...(cfg ?? { autoConnect: true }), enabled: true });
        await reload();
        await runSync(true);
      })();
      return;
    }
    startAuth({ purpose: 'sync', chooseAccount: !cfg?.account, hint: cfg?.account });
  };

  const disconnect = async () => {
    const ok = await confirmDialog({
      title: 'Desconectar este dispositivo',
      message: 'Este dispositivo dejará de sincronizarse. Tus datos se mantienen aquí y en Google Drive; puedes volver a conectar cuando quieras.',
      confirmLabel: 'Desconectar',
    });
    if (!ok) return;
    await setSyncConfig({ ...(cfg ?? { autoConnect: true }), enabled: false, fileId: undefined, remoteVersion: undefined });
    useSyncState.setState({ phase: 'off' });
    await reload();
  };

  const bringFromDrive = async () => {
    setBusy(true);
    try {
      const got = await downloadSyncFile(driveApi());
      if (!got) throw new Error('No se encontraron datos en Google Drive.');
      setRestore({ parsed: syncFileAsBackup(got.file), fileId: got.fileId });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const replaceDrive = async () => {
    const ok = await confirmDialog({
      title: 'Reemplazar lo que hay en Google Drive',
      message: 'Lo que está guardado en Google Drive (de la otra cuenta) se reemplazará por los datos de este dispositivo. Los otros dispositivos tendrán que traer los datos de nuevo.',
      confirmLabel: 'Reemplazar',
      tone: 'danger',
      requireText: 'REEMPLAZAR',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await overwriteRemote(driveApi());
      toast.success('Google Drive quedó con los datos de este dispositivo');
      await runSync(true);
      await reload();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const enabled = !!cfg?.enabled;
  const lastSync = state.lastSyncAt ?? cfg?.lastSyncAt;

  return (
    <>
      <PageHeader title="Sincronización con Google Drive" back="/mas" />
      <Page>
        {!syncAvailable() && <Notice tone="info">La sincronización con Google Drive aún no está habilitada en esta versión.</Notice>}

        <Section title="Cómo funciona">
          <Card className="space-y-2 text-[15px] leading-relaxed text-ink-700">
            <p>Mantiene los mismos datos en tu teléfono, tu iPad y tu computador.</p>
            <p>
              Todo se cifra en el dispositivo antes de subir: en tu Google Drive queda una carpeta <b>FreelanceVet (datos cifrados)</b> que ni Google ni nadie
              puede leer sin tu contraseña. La app solo puede ver los archivos que ella misma creó en tu Drive.
            </p>
            <p>
              En un dispositivo nuevo: instala la app, elige <b>Restaurar desde un respaldo › Traer desde Google Drive</b> e ingresa tu contraseña.
            </p>
          </Card>
        </Section>

        {authError && <Notice tone="warning">{authError}</Notice>}

        {syncAvailable() && cfg !== undefined && (
          <Section title="Este dispositivo">
            <Card className="space-y-3">
              {!enabled ? (
                <>
                  <p className="flex items-center gap-2 text-[15px] text-ink-700">
                    <CloudOff className="size-5 text-ink-500" aria-hidden /> No sincroniza.
                  </p>
                  <Button block size="lg" icon={<Cloud className="size-5" />} onClick={connect}>
                    Conectar con Google Drive
                  </Button>
                </>
              ) : (
                <>
                  <div role="status" className="space-y-1 text-[15px] text-ink-700">
                    <p className="flex items-center gap-2 font-semibold text-ink-900">
                      <Cloud className="size-5 text-brand-700" aria-hidden />
                      {state.phase === 'syncing' ? 'Sincronizando…' : 'Sincronización activada'}
                    </p>
                    {cfg?.account && <p>Cuenta: {cfg.account}</p>}
                    <p>{lastSync ? `Última sincronización: ${formatDateTime(lastSync)}` : 'Aún no se sincroniza.'}</p>
                  </div>
                  {state.phase === 'needsAuth' && (
                    <Notice tone="info">Para sincronizar, Google pide confirmar el permiso (dura una hora cada vez).</Notice>
                  )}
                  {state.phase === 'error' && state.message && <Notice tone="danger">{state.message}</Notice>}
                  {state.phase === 'needsAuth' ? (
                    <Button block size="lg" icon={<Cloud className="size-5" />} onClick={connect}>
                      Conectar con Google Drive
                    </Button>
                  ) : (
                    <Button block size="lg" icon={<RefreshCw className="size-5" />} loading={state.phase === 'syncing'} onClick={() => void runSync(true)}>
                      Sincronizar ahora
                    </Button>
                  )}
                  <Checkbox
                    checked={cfg?.autoConnect ?? true}
                    onChange={(v) => void setSyncConfig({ ...(cfg as SyncConfig), autoConnect: v }).then(reload)}
                    label="Conectar automáticamente al abrir la app"
                    description="La app pasa por Google un instante al abrirse para renovar el permiso."
                  />
                  <Button block variant="ghost" onClick={() => void disconnect()}>
                    Desconectar este dispositivo
                  </Button>
                </>
              )}
            </Card>
          </Section>
        )}

        {state.phase === 'mismatch' && (
          <Section title="Hay otra cuenta en Google Drive">
            <Card className="space-y-3">
              <Notice tone="warning">
                {state.message} Elige qué datos conservar. Si tienes dudas, crea antes un respaldo en Ajustes › Respaldo.
              </Notice>
              <Button block variant="secondary" loading={busy} onClick={() => void bringFromDrive()}>
                Usar en este dispositivo los datos de Google Drive
              </Button>
              <Button block variant="secondary" className="text-red-700" disabled={busy} onClick={() => void replaceDrive()}>
                Reemplazar lo de Google Drive por este dispositivo
              </Button>
            </Card>
          </Section>
        )}
      </Page>
      {restore && (
        <Sheet open onClose={() => setRestore(null)} title="Traer datos desde Google Drive" size="full">
          <RestoreFromBackup
            embedded
            initial={{ parsed: restore.parsed, label: 'Datos en Google Drive' }}
            onRestored={() => setSyncConfig({ enabled: true, autoConnect: true, fileId: restore.fileId, account: cfg?.account })}
            onCancel={() => setRestore(null)}
          />
        </Sheet>
      )}
    </>
  );
}

import { describe, expect, it } from 'vitest';
import { setDbNameForTests } from '@/lib/idb';
import { allOf, getRecord, useDataStore } from '@/data/store';
import { lock, unlockWithPassphrase } from '@/data/session';
import { remove, update } from '@/data/repo';
import { freshAccount, makePatient, makeTutor } from '@/test/helpers';
import { readBlob, saveAttachment } from '@/features/attachments/attachments';
import { restoreBackup, unlockBackup } from '@/features/backup/backup';
import type { DriveApi, RemoteFile } from './drive';
import { decodeSyncFile, downloadSyncFile, planMerge, setSyncConfig, SyncKeyMismatchError, syncFileAsBackup, syncNow } from './engine';

/** Google Drive en memoria. */
function fakeDrive() {
  const files = new Map<string, { data: Uint8Array; version: number; sync: boolean }>();
  let n = 0;
  const put = (data: Uint8Array, sync: boolean): RemoteFile => {
    const id = `f${++n}`;
    files.set(id, { data, version: 1, sync });
    return { id, version: '1' };
  };
  const api: DriveApi = {
    async findSyncFile() {
      for (const [id, f] of files) if (f.sync) return { id, version: String(f.version) };
      return null;
    },
    async fileVersion(id) {
      const f = files.get(id);
      return f ? String(f.version) : null;
    },
    async download(id) {
      return files.get(id)!.data;
    },
    async createSyncFile(data) {
      return put(data, true);
    },
    async updateFile(id, data) {
      const f = files.get(id)!;
      f.data = data;
      f.version++;
      return { id, version: String(f.version) };
    },
    async uploadBlob(_blobId, data) {
      return put(data, false).id;
    },
    async accountEmail() {
      return 'prueba@example.com';
    },
  };
  return { api, files };
}

async function switchTo(db: string, pass: string) {
  lock();
  setDbNameForTests(db);
  useDataStore.setState({ status: 'locked' });
  await unlockWithPassphrase(pass);
}

describe('sincronización cifrada con Google Drive', () => {
  it('mantiene dos dispositivos iguales: altas, ediciones, eliminaciones y adjuntos', async () => {
    const { api, files } = fakeDrive();
    const { pass } = await freshAccount();
    const dbA = `freelancevet-sync-a-${Date.now()}`;
    lock();
    setDbNameForTests(dbA);
    useDataStore.setState({ status: 'none' });
    const { createAccount } = await import('@/data/session');
    await createAccount(pass, { fullName: 'Dra. Prueba', title: 'Médica Veterinaria' }, 2_000);

    const t1 = await makeTutor('Paula Rivas', '+56955554444');
    const p1 = await makePatient(t1.id, 'Toby');
    const att = await saveAttachment({ file: new Blob(['ecografía renal'], { type: 'text/plain' }), fileName: 'eco.txt', ownerKind: 'patient', kind: 'document', patientId: p1.id });

    const first = await syncNow(api);
    expect(first.created).toBe(true);
    expect(first.blobsUp).toBeGreaterThan(0);
    // En Drive no queda nada legible.
    const syncFile = [...files.values()].find((f) => f.sync)!;
    const text = JSON.stringify(decodeSyncFile(syncFile.data));
    expect(text).not.toContain('Paula');
    expect(text).not.toContain('Toby');

    // Dispositivo B: trae los datos desde Drive con la contraseña.
    const dbB = `freelancevet-sync-b-${Date.now()}`;
    lock();
    setDbNameForTests(dbB);
    useDataStore.setState({ status: 'none' });
    const got = (await downloadSyncFile(api))!;
    const parsed = syncFileAsBackup(got.file);
    await restoreBackup(parsed, await unlockBackup(parsed, { passphrase: pass }));
    await setSyncConfig({ enabled: true, autoConnect: true, fileId: got.fileId });
    expect(allOf('tutors').map((t) => t.fullName)).toEqual(['Paula Rivas']);
    const onB = await syncNow(api);
    expect(onB.blobsDown).toBeGreaterThan(0);
    expect(await (await readBlob(att.blobId, att.mimeType)).text()).toBe('ecografía renal');

    // B edita y agrega.
    await new Promise((r) => setTimeout(r, 5));
    await update('tutors', t1.id, { phone: '+56911112222' });
    const t2 = await makeTutor('Javiera Soto', '+56933334444');
    expect((await syncNow(api)).uploaded).toBe(true);

    // A elimina un paciente y recibe lo de B.
    await switchTo(dbA, pass);
    await remove('attachments', att.id);
    await remove('patients', p1.id);
    const onA = await syncNow(api);
    expect(onA.received).toBe(4); // 2 registros y sus 2 entradas del historial de cambios
    expect(getRecord('tutors', t1.id)?.phone).toBe('+56911112222');
    expect(getRecord('tutors', t2.id)?.fullName).toBe('Javiera Soto');
    expect(onA.uploaded).toBe(true);

    // B recibe la eliminación y no la revive.
    await switchTo(dbB, pass);
    const back = await syncNow(api);
    expect(back.deleted).toBe(2);
    expect(getRecord('patients', p1.id)).toBeUndefined();
    const again = await syncNow(api);
    expect(again.uploaded).toBe(false);
    expect(again.received + again.deleted).toBe(0);

    // Sin cambios en ningún lado: la revisión rápida no descarga nada.
    const quick = await syncNow(api, { full: false });
    expect(quick.received + quick.deleted).toBe(0);
  });

  it('detecta que Drive tiene datos de otra cuenta y no los mezcla', async () => {
    const { api } = fakeDrive();
    await freshAccount('primera cuenta 123');
    await makeTutor('Ana');
    await syncNow(api);
    await freshAccount('segunda cuenta 456');
    await makeTutor('Berta');
    await expect(syncNow(api)).rejects.toBeInstanceOf(SyncKeyMismatchError);
    expect(allOf('tutors').map((t) => t.fullName)).toEqual(['Berta']);
  });

  it('combina por registro: gana la edición más reciente y una eliminación posterior', () => {
    const rec = (id: string, updatedAt: string, rev = 1, extra: Record<string, unknown> = {}) => ({ id, rev, updatedAt, ...extra });
    const local = new Map([
      ['tutors:a', rec('a', '2026-12-19T10:00:00Z', 2, { n: 'local' })],
      ['tutors:b', rec('b', '2026-12-19T10:00:00Z')],
      ['tutors:c', rec('c', '2026-12-19T12:00:00Z')],
    ]);
    const remote = new Map([
      ['tutors:a', rec('a', '2026-12-19T11:00:00Z', 2, { n: 'remoto' })],
      ['tutors:b', rec('b', '2026-12-19T10:00:00Z')],
      ['tutors:d', rec('d', '2026-12-19T09:00:00Z')],
    ]);
    const plan = planMerge(local, remote, {}, { 'tutors:b': '2026-12-19T10:30:00Z', 'tutors:c': '2026-12-19T11:00:00Z' });
    expect(plan.localPuts.map(([k, r]) => [k, r.n ?? null])).toEqual([
      ['tutors:a', 'remoto'],
      ['tutors:d', null],
    ]);
    // b se eliminó después de su última edición; c se editó después de eliminarse en el otro dispositivo (se conserva).
    expect(plan.localDels).toEqual(['tutors:b']);
    expect(plan.remoteChanged).toBe(true);
  });
});

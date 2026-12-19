import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, Page, StickyActions } from '@/components/layout';
import { Button } from '@/components/Button';
import { toast } from '@/components/overlay';
import { useSettings } from '@/data/hooks';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { profileOf } from './profile';
import { WorkProfileForm } from './WorkProfileForm';

export function WorkProfileSettings() {
  const settings = useSettings();
  const navigate = useNavigate();
  const [value, setValue] = useState(() => profileOf(settings));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await update('settings', 'settings', (cur) => ({ ...cur, profile: value }));
      toast.success('Forma de trabajar guardada');
      navigate('/mas');
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <PageHeader title="Mi forma de trabajar" back="/mas" />
      <Page>
        <WorkProfileForm value={value} onChange={setValue} />
      </Page>
      <StickyActions>
        <Button block onClick={save} loading={saving}>
          Guardar
        </Button>
      </StickyActions>
    </>
  );
}

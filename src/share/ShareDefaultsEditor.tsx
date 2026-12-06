import { useState } from 'react';
import { useSetShareDefaults } from '../api/queries';
import { errorText } from '../api/client';
import type { ProjectDetail } from '../api/types';
import { useToast } from '../ui/Toast';
import { parseShareSettings, toTemplate, type ShareSettings } from './shareSettings';
import { SaveStatus } from './SaveStatus';
import { ShareSettingsEditor } from './ShareSettingsEditor';
import { useAutosave } from './useAutosave';

/**
 * Edits a project's share defaults: the viewer settings a recording's link starts with when it is
 * first made public. Changes save by themselves.
 */
export function ShareDefaultsEditor({ project }: { project: ProjectDetail }) {
  const notify = useToast();
  const [settings, setSettings] = useState<ShareSettings>(() => parseShareSettings(project.shareDefaults));
  const save = useSetShareDefaults(project.id);
  const autosave = useAutosave<ShareSettings>(
    (value) => save.mutateAsync(toTemplate(value)),
    (err) => notify(errorText(err), 'error'),
  );

  return (
    <div className="space-y-4">
      <SaveStatus state={autosave.state} />
      <ShareSettingsEditor
        value={settings}
        template
        cameras={null}
        onChange={(next) => {
          setSettings(next);
          autosave.schedule(next);
        }}
      />
    </div>
  );
}

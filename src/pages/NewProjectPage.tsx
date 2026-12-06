import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateProject } from '../api/queries';
import { errorText } from '../api/client';
import { SetupFrame } from './setup/SetupFrame';
import { Button, LinkButton } from '../ui/Button';
import { Field, FormError } from '../ui/Field';
import { useWindowTitle } from '../lib/useWindowTitle';

export function NewProjectPage() {
  useWindowTitle('New project');
  const [name, setName] = useState('');
  const create = useCreateProject();
  const navigate = useNavigate();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const project = await create.mutateAsync(name.trim()).catch(() => null);
    // A new project goes straight into its setup flow: the one thing to do next.
    if (project) navigate(`/projects/${project.id}/setup`, { replace: true });
  };

  return (
    <SetupFrame bar={<LinkButton to="/projects" variant="ghost" size="sm">Cancel</LinkButton>}>
      <p className="eyebrow">Step 0 · Name your project</p>
      <h1 className="display mt-4 text-[30px] leading-9 text-fg">New project</h1>
      <p className="mt-3 text-[15px] leading-6 text-fg-2">One project per Unity game. It holds every scene and recording.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-7">
        <Field
          label="Project name"
          required
          autoFocus
          maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Aperture"
          hint="Usually the name of the Unity game."
        />
        <FormError>{create.isError ? errorText(create.error) : null}</FormError>
        <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
          Create project
        </Button>
      </form>
    </SetupFrame>
  );
}

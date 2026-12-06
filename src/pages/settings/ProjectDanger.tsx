import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { errorText } from '../../api/client';
import { projectDeleteError, projectNameProblem } from '../../api/projectActions';
import { useDeleteProject, useRenameProject } from '../../api/queries';
import type { ProjectDetail } from '../../api/types';
import { plural } from '../../lib/format';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/Dialog';
import { Field, FormError } from '../../ui/Field';
import { useToast } from '../../ui/Toast';

/** Rename the project, and delete it for good. */
export function ProjectDanger({ project }: { project: ProjectDetail }) {
  return (
    <div className="space-y-8">
      <RenameForm project={project} />
      <DeleteProject project={project} />
    </div>
  );
}

function RenameForm({ project }: { project: ProjectDetail }) {
  const rename = useRenameProject(project.id);
  const notify = useToast();
  const [name, setName] = useState(project.name);
  const problem = projectNameProblem(name);
  const unchanged = name.trim() === project.name;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (problem || unchanged) return;
    rename.mutate(name, { onSuccess: () => notify('Project renamed.') });
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <Field
        label="Project name"
        required
        maxLength={200}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={name !== project.name ? problem : null}
        className="min-w-[16rem] max-w-md flex-1"
        inputClassName="h-11 text-[14px]"
      />
      <Button type="submit" variant="secondary" loading={rename.isPending} disabled={Boolean(problem) || unchanged}>
        Save name
      </Button>
      <FormError>{rename.isError ? errorText(rename.error) : null}</FormError>
    </form>
  );
}

function DeleteProject({ project }: { project: ProjectDetail }) {
  const [open, setOpen] = useState(false);
  const remove = useDeleteProject(project.id);
  const navigate = useNavigate();
  const notify = useToast();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-6">
      <div className="min-w-0">
        <p className="text-[15px] text-fg">Delete this project</p>
        <p className="mt-0.5 text-[13px] text-fg-3">Scenes, versions and recordings are removed for good, and the Unity keys stop working.</p>
      </div>
      <Button variant="danger" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" />
        Delete project
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this project?"
        confirmLabel="Delete project"
        typeToConfirm={project.name}
        body={
          <>
            <p>
              <span className="text-fg">{project.name}</span> and everything in it are deleted for good: {plural(project.scenes.length, 'scene')}, all their versions and every recording, and its record key and upload key stop working.
            </p>
            <p>A recording in progress or a replay being built blocks the delete. Wait for it to finish first.</p>
          </>
        }
        onConfirm={async () => {
          try {
            const result = await remove.mutateAsync(project.name);
            notify(`Project deleted. ${plural(result.deletedSessions, 'recording')} removed.`);
            navigate('/projects', { replace: true });
          } catch (err) {
            throw new Error(projectDeleteError(err));
          }
        }}
      />
    </div>
  );
}

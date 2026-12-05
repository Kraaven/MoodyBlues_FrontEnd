import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { errorText } from '../api/client';
import { projectDeleteError, projectNameProblem } from '../api/projectActions';
import { useDeleteProject, useRenameProject } from '../api/queries';
import type { ProjectDetail } from '../api/types';
import { plural } from '../lib/format';
import { IconButton, Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { Field, FormError } from '../ui/Field';
import { Menu } from '../ui/Menu';
import { useToast } from '../ui/Toast';

/** The project's "more" menu: rename and delete, each in its own dialog. */
export function ProjectManage({ project }: { project: ProjectDetail }) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <Menu
        trigger={
          <IconButton label="Project actions" tooltip={false} className="border border-rule-strong bg-ink-3">
            <MoreHorizontal className="h-5 w-5" />
          </IconButton>
        }
        items={[
          { label: 'Rename…', icon: Pencil, onSelect: () => setRenaming(true) },
          { label: 'Delete project…', icon: Trash2, danger: true, separated: true, onSelect: () => setDeleting(true) },
        ]}
      />
      {renaming && <RenameDialog project={project} onClose={() => setRenaming(false)} />}
      <DeleteDialog project={project} open={deleting} onOpenChange={setDeleting} />
    </>
  );
}

function RenameDialog({ project, onClose }: { project: ProjectDetail; onClose: () => void }) {
  const rename = useRenameProject(project.id);
  const notify = useToast();
  const [name, setName] = useState(project.name);
  const problem = projectNameProblem(name);
  const unchanged = name.trim() === project.name;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (problem || unchanged) return;
    rename.mutate(name, {
      onSuccess: () => {
        notify('Project renamed.');
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !rename.isPending && onClose()}
      title="Rename project"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={rename.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="rename-project-form" loading={rename.isPending} disabled={Boolean(problem) || unchanged}>
            Save name
          </Button>
        </>
      }
    >
      <form id="rename-project-form" onSubmit={submit} className="space-y-4 pb-4">
        <Field label="Project name" autoFocus required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} error={name !== project.name ? problem : null} inputClassName="h-11 text-[14px]" />
        <FormError>{rename.isError ? errorText(rename.error) : null}</FormError>
      </form>
    </Dialog>
  );
}

function DeleteDialog({ project, open, onOpenChange }: { project: ProjectDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
  const remove = useDeleteProject(project.id);
  const navigate = useNavigate();
  const notify = useToast();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete this project?"
      confirmLabel="Delete project"
      typeToConfirm={project.name}
      body={
        <>
          <p>
            <span className="text-fg">{project.name}</span> and everything in it are deleted for good: {plural(project.scenes.length, 'scene')}, all their versions and every recording, and the Unity connection keys stop working.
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
  );
}

import { NavLink } from 'react-router-dom';
import { cn } from '../ui/cn';

/** Scenes and Recordings: the two views of one project. Links, not state, so each has its own address. */
export function ProjectTabs({ projectId, className }: { projectId: string; className?: string }) {
  const tabs = [
    { to: `/projects/${projectId}`, label: 'Scenes', end: true },
    { to: `/projects/${projectId}/recordings`, label: 'Recordings', end: false },
  ];
  return (
    <nav aria-label="Project" className={cn('flex gap-6 border-b border-rule', className)}>
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            cn(
              'relative -mb-px flex h-11 items-center text-[14px] transition-colors duration-[140ms] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
              isActive ? 'text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-accent' : 'text-fg-3 hover:text-fg-2',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

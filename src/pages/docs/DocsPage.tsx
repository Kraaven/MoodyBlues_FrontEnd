import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { useWindowTitle } from '../../lib/useWindowTitle';
import { PageBody, WorkspaceLayout } from '../../shell/WorkspaceLayout';
import { PublicLayout } from '../../shell/PublicLayout';
import { GENERAL_SHORTCUTS, NOTE_SHORTCUTS, PLAYBACK_SHORTCUTS, type ShortcutRow } from '../../studio/shortcutTable';
import { Kbd } from '../../ui/States';

const code = (text: string) => <code className="font-mono text-[13px] text-fg">{text}</code>;
const b = (text: string) => <b className="font-medium text-fg">{text}</b>;

interface Item {
  title: string;
  body: ReactNode;
}

const SETUP: Item[] = [
  {
    title: 'Create a project',
    body: (
      <>
        One project per Unity game. It holds every scene you upload and every recording made in them. Open its settings to see its two keys: the <i>record key</i>, which ships inside
        builds and can only record, and the <i>upload key</i>, which stays with your developers and uploads scenes.
      </>
    ),
  },
  {
    title: 'Connect Unity',
    body: (
      <>
        In Unity, open {b('MoodyBlues > Settings')}, paste the record key and press {b('Test Connection')}. Paste the upload key in the Editor too (Unity keeps it in {code('UserSettings/MoodyBluesUploadKey.txt')};
        in CI set {code('MOODYBLUES_UPLOAD_KEY')}). Keep the upload key out of version control.
      </>
    ),
  },
  {
    title: 'Add the managers to your scene',
    body: (
      <>
        Add {code('MoodyBluesSessionManager')} and {code('MoodyBluesRuntimeManager')} to the scene you want to record. {b('Validate Scenes')} in the MoodyBlues menu warns about anything that cannot be replayed faithfully.
      </>
    ),
  },
  {
    title: 'Upload the scene',
    body: (
      <>
        Choose {b('MoodyBlues > Export This Scene')} to upload the scene. Scenes are also uploaded automatically at build time. Each upload becomes a numbered version of the scene (v.001, v.002, and so on); a recording is always
        replayed on the version it was made in.
      </>
    ),
  },
  {
    title: 'Record and replay',
    body: (
      <>
        Press Play in the Editor, or run a build that has the record key. The session appears under the project&rsquo;s {b('Recordings')} tab while it records; when it ends the replay is built, and you can open it in 3D.
        The checklist on the project page ticks each of these steps off by itself.
      </>
    ),
  },
];

const REPLAY: Item[] = [
  {
    title: 'The replay viewer',
    body: <>Open a recording to see the scene with every tracked object moving as it did. The timeline marks every log and error; click a mark to jump to it. The rail on the right opens windows for logs, the hierarchy, the inspector, materials and more.</>,
  },
  {
    title: 'Notes',
    body: <>Pause where something happens and press {<Kbd>N</Kbd>} (or use the note button on the timeline) to leave a note at that moment. Notes show as flags on the timeline and in the Notes window, where you can edit, delete and jump to them.</>,
  },
  {
    title: 'Labels, tags and builds',
    body: <>Recordings carry what the Unity client reported about itself: the build version, platform and Unity version, and a label and tags when the game sets them. They appear in the lists and the Recording details window, and the Recordings tab can filter and search by them.</>,
  },
  {
    title: 'Sharing',
    body: (
      <>
        {b('Share this recording')} makes a link anyone can open without an account. The link can expire after 7 or 30 days, or never, and {b('Reset link')} replaces it so the old one stops working. {b('Include notes')} shows your notes to
        visitors, read only. {b('Allow embedding')} lets the recording be shown in an iframe on another site, and gives you the code to paste. {b('Viewer settings')} decides what visitors start with and what they cannot change.
      </>
    ),
  },
  {
    title: 'Keeping and deleting recordings',
    body: <>Depending on your account&rsquo;s limits, old recordings are deleted automatically. {b('Keep this recording')} exempts one. On the Recordings tab, tick several rows to delete them together; recordings that are still being recorded or built are skipped.</>,
  },
];

const TROUBLESHOOTING: Item[] = [
  {
    title: 'Test Connection fails',
    body: <>Check that the whole record key was pasted, that it has not been rotated since (rotating replaces the key at once), and that the Editor can reach the server. The project must not be paused: {b('Recording is paused')} on the project page refuses new recordings.</>,
  },
  {
    title: 'A recording never appears',
    body: <>The checklist on the project page shows how far things got. If Unity is connected but nothing is recorded, check that recording is not paused, and that your account is not at a limit (recordings per day, recordings at once, storage); the usage panel on the project page shows them.</>,
  },
  {
    title: 'A recording says it is waiting for its scene',
    body: <>It was recorded in a version of the scene that was never uploaded. Upload that version from Unity with {b('MoodyBlues > Export This Scene')} and the replay is built automatically.</>,
  },
  {
    title: 'The replay could not be built',
    body: <>Open the recording; the message says why. {b('Rebuild replay')} in the recording&rsquo;s menu tries again. If it keeps failing, send the recording&rsquo;s short id (like #3f9c2a) to your administrator.</>,
  },
  {
    title: 'The recording did not end cleanly',
    body: <>The game stopped streaming without ending the recording: a crash, a kill, or a lost connection. Everything up to that point is there; the end may be missing.</>,
  },
  {
    title: 'Some objects are in the wrong place',
    body: <>The Recording details window counts {b('hard clamps')}: transforms that were outside the configured ranges. Raise the ranges in the scene config in Unity and record again.</>,
  },
  {
    title: 'The 3D view is not available',
    body: <>The browser could not create a WebGL context. Turn on hardware acceleration, or try another browser. The lists and windows still work without it.</>,
  },
  {
    title: 'A share link says it is not available',
    body: <>Its owner made it private, reset it, deleted the recording, or it expired. Ask for a new link.</>,
  },
  {
    title: 'An embedded recording says embedding is turned off',
    body: <>Open {b('Share this recording')}, and switch on {b('Allow embedding')}. The embed code is shown beneath it.</>,
  },
  {
    title: 'I cannot sign up',
    body: (
      <>
        Accounts are by invitation. Ask your administrator to invite you, then use the link in the email, or open the <Link to="/invite" className="text-accent hover:text-accent-hover">invitation page</Link> and enter the code from it.
      </>
    ),
  },
  {
    title: 'The data export did not start',
    body: <>An export is already being prepared if a tab opens with an error. Wait a few minutes and try again from the Account page.</>,
  },
];

const SECTIONS = [
  { id: 'getting-started', label: 'Getting started' },
  { id: 'replay-and-share', label: 'Replay and share' },
  { id: 'shortcuts', label: 'Keyboard shortcuts' },
  { id: 'troubleshooting', label: 'Troubleshooting' },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 border-t border-rule pt-8 first:border-0 first:pt-0 [&:not(:first-child)]:mt-12">
      <h2 id={`${id}-title`} className="display text-[26px] leading-8 text-fg">
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ItemList({ items, numbered = false }: { items: Item[]; numbered?: boolean }) {
  const Tag = numbered ? 'ol' : 'ul';
  return (
    <Tag className="space-y-6">
      {items.map((item, i) => (
        <li key={item.title} className="flex gap-4">
          {numbered && <span className="tabular flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-4 font-mono text-[12px] text-fg-3">{String(i + 1).padStart(2, '0')}</span>}
          <div className="min-w-0">
            <h3 className="text-[16px] font-medium text-fg">{item.title}</h3>
            <p className="mt-1.5 max-w-[68ch] text-[14px] leading-6 text-fg-2">{item.body}</p>
          </div>
        </li>
      ))}
    </Tag>
  );
}

function Shortcuts({ title, rows }: { title: string; rows: ShortcutRow[] }) {
  return (
    <div>
      <p className="eyebrow mb-3">{title}</p>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2.5 text-[14px]">
        {rows.map(([keys, label]) => (
          <div key={label} className="contents">
            <dt className="flex flex-wrap gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </dt>
            <dd className="text-fg-2">{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Help inside the app: the integration guide, what the replay viewer can do, the keys, and what to try when something does not work. Public. */
export function DocsPage() {
  const { user } = useAuth();
  useWindowTitle('Documentation');

  const content = (
    <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-14">
      <nav aria-label="On this page" className="mb-8 lg:sticky lg:top-24 lg:mb-0 lg:self-start">
        <p className="eyebrow mb-3">On this page</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] lg:flex-col lg:gap-y-2.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-fg-2 transition-colors hover:text-accent">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="min-w-0">
        <h1 className="display text-[34px] leading-10 text-fg">Documentation</h1>
        <p className="mt-2 max-w-[60ch] text-[15px] leading-6 text-fg-2">How to get a Unity project recording, what you can do with a recording, and what to check when something does not work.</p>

        <div className="mt-10">
          <Section id="getting-started" title="Getting started">
            <ItemList items={SETUP} numbered />
          </Section>
          <Section id="replay-and-share" title="Replay and share">
            <ItemList items={REPLAY} />
          </Section>
          <Section id="shortcuts" title="Keyboard shortcuts">
            <p className="mb-6 text-[14px] text-fg-2">
              In the 3D replay viewer. Press {<Kbd>?</Kbd>} there for this list. Keys do nothing while you type in a field or while a dialog is open.
            </p>
            <div className="grid gap-10 sm:grid-cols-2">
              <Shortcuts title="View" rows={GENERAL_SHORTCUTS} />
              <Shortcuts title="Playback" rows={[...PLAYBACK_SHORTCUTS, ...NOTE_SHORTCUTS]} />
            </div>
            <p className="mt-6 text-[13px] text-fg-3">The owner of a share link can lock some of these for visitors; the viewer then leaves them out of its list.</p>
          </Section>
          <Section id="troubleshooting" title="Troubleshooting">
            <ItemList items={TROUBLESHOOTING} />
          </Section>
        </div>
      </div>
    </div>
  );

  return user ? (
    <WorkspaceLayout crumbs={[{ label: 'Documentation' }]}>
      <PageBody>{content}</PageBody>
    </WorkspaceLayout>
  ) : (
    <PublicLayout>
      <div className="mx-auto w-full max-w-[1120px] px-5 pb-20 pt-8 sm:px-8 lg:pt-10">{content}</div>
    </PublicLayout>
  );
}

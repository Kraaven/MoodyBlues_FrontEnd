import type { LockKey } from '../share/shareSettings';

/** A row of the shortcut table; `lock` names the value it changes, and the row is left out where the owner locked it. */
export type ShortcutRow = [keys: string[], label: string, lock?: LockKey];

export const GENERAL_SHORTCUTS: ShortcutRow[] = [
  [['A'], 'Frame the whole scene', 'cameraTarget'],
  [['Shift', 'F'], 'Frame the selection', 'cameraTarget'],
  [['Esc'], 'Clear the selection'],
  [['C'], "Copy the selection's Unity path"],
  [['G'], 'Grid on / off', 'grid'],
  [['V'], 'Next exported camera', 'cameraTarget'],
  [['Shift', 'V'], 'Free camera', 'cameraTarget'],
  [['P'], 'First person / follow, on the focused camera', 'cameraMode'],
  [['Alt', '1–9, 0'], 'Open the tool windows, in rail order'],
  [['\\'], 'Show / hide the dock'],
  [['?'], 'This list'],
];

export const PLAYBACK_SHORTCUTS: ShortcutRow[] = [
  [['Space', 'K'], 'Play / pause'],
  [['J', 'L'], 'Back / forward 5 s', 'seeking'],
  [['←', '→'], 'Back / forward 1 s', 'seeking'],
  [[',', '.'], 'One capture tick back / forward', 'seeking'],
  [['[', ']'], 'Previous / next log', 'seeking'],
  [['{', '}'], 'Previous / next error', 'seeking'],
  [['Home', 'End'], 'Start / end', 'seeking'],
  [['1', '5'], 'Speed 0.25× to 4×', 'speed'],
  [['F'], 'Follow the selected object', 'cameraTarget'],
];

/** Only in your own recordings: a visitor of a share link cannot write notes. */
export const NOTE_SHORTCUTS: ShortcutRow[] = [[['N'], 'Add a note at the playhead']];

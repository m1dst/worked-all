/**
 * How to get an ADIF file out of common loggers (004 help; 021 adds DXLog.net and Club Log, checked
 * against their own documentation on 2026-12-05). Shown on the help page and the upload page.
 */
export interface LoggerHowTo {
  id: string;
  name: string;
  steps: string;
  /** A caution shown under the steps. */
  note?: string;
}

/** Keeps each menu arrow with the word before it, so a line never starts with "→". */
const nb = (steps: string) => steps.replace(/ → /g, ' → ');

const LIST: LoggerHowTo[] = [
  { id: 'log4om', name: 'Log4OM', steps: 'File → Export → ADIF export. Choose all QSOs (or a date range) and save the .adi file.' },
  { id: 'n1mm', name: 'N1MM Logger+', steps: 'File → Export → Export ADIF to file. Export each contest database you used.' },
  {
    id: 'dxlog',
    name: 'DXLog.net',
    steps: 'Open the contest log, then File → Export → ADIF, and save the .adi file.',
    note: 'Leave the option that puts dupe and multiplier notes in the comments switched off: it replaces your own comments.',
  },
  { id: 'logger32', name: 'Logger32', steps: 'File → Export logbook → ADIF file. Tick "All QSOs" and save.' },
  { id: 'macloggerdx', name: 'MacLoggerDX', steps: 'File → Export → ADIF, choose the whole log, and save.' },
  {
    id: 'wsjtx',
    name: 'WSJT-X and JTDX',
    steps: 'The program keeps wsjtx_log.adi in its log folder (File → Open log directory). Upload that file, or export from the logger it forwards to.',
  },
  { id: 'hrd', name: 'HRD Logbook', steps: 'Tools → Export → ADIF, choose all records, and save.' },
  { id: 'qrz', name: 'QRZ.com logbook', steps: 'Logbook → Settings and actions → Export → ADIF, then download the file.' },
  {
    id: 'clublog',
    name: 'Club Log',
    steps: 'Sign in at clublog.org, open your Settings, and download your log as ADIF (one file per callsign).',
    note: "Club Log's download is a cut-down copy (date, time, band, callsign and QSL status, without comments, names or locators). Use it only if your own logger's file isn't available, and check the preview.",
  },
];

export const LOGGERS: readonly LoggerHowTo[] = LIST.map((l) => ({ ...l, steps: nb(l.steps) }));

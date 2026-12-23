/** The scheduled job handlers (contracts/scheduled-jobs.md). */
import { advanceStage, checkStage } from './country-stages.js';
import type { JobHandlers } from './jobs.js';
import { invitedSyncJob } from './invited.js';
import { pruneJob } from './prune.js';
import { membersSyncJob } from './sync-job.js';
import { scoringStep } from '../scoring/scheduled.js';
import { snapshotStep } from '../public/snapshot.js';
import { organiserDigestJob } from '../organisers/digest-job.js';
import { newsletterJob } from '../newsletter/job.js';
import { qrzJob } from '../qrz/job.js';

export const JOBS: JobHandlers = {
  'country-stage': (c) => advanceStage(c.store, c.now),
  'country-check': (c) =>
    checkStage({ store: c.store, now: c.now, fetch: c.fetch, cursor: c.cursor, ...(c.env.COUNTRY_FILE_URL ? { url: c.env.COUNTRY_FILE_URL } : {}) }),
  'members-sync': (c) => membersSyncJob(c),
  'invited-sync': (c) => invitedSyncJob(c),
  prune: (c) => pruneJob(c),
  scoring: (c) => scoringStep(c.env.DB, c.now, { by: 'cron' }),
  snapshot: (c) => snapshotStep(c.env.DB, c.now, c.cursor),
  // 024: the daily organiser digest (light: one status batch and a few sends).
  'organiser-digest': (c) => organiserDigestJob(c),
  // 031: the weekly newsletter (prepare Sunday evening, send Monday morning).
  newsletter: (c) => newsletterJob(c),
  // 032: daily pulls of QRZ logbook keys kept on the site (at most 2 QRZ requests a run).
  qrz: (c) => qrzJob(c),
};

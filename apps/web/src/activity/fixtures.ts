/** 030: an Activity overview for the web tests. */
export const ACTIVITY = {
  season: { kind: 'open', schemes: [{ id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open' }] },
  quietDays: 30,
  headline: {
    takingPart: 41,
    uploaded7: 23,
    uploaded30: 35,
    enteredNeverUploaded: 6,
    newMembersThisMonth: 3,
    thisWeek: { week: '2027-W48', uploads: 52, accepted: 900 },
    lastWeek: { week: '2027-W47', uploads: 40, accepted: 900 },
  },
  weeks: [
    { week: '2027-W46', uploads: 12, uploaders: 8, accepted: 300, removed: 2, hand: 1 },
    { week: '2027-W47', uploads: 40, uploaders: 20, accepted: 900, removed: 0, hand: 0 },
    { week: '2027-W48', uploads: 52, uploaders: 23, accepted: 900, removed: 5, hand: 4 },
  ],
  schemes: [
    {
      id: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'open',
      entrants: 41,
      uploaded: 35,
      neverUploaded: 6,
      uploads30: 104,
      accepted30: 2100,
      trend: [12, 40, 52],
    },
  ],
  usage: {
    today: { rowsWritten: 18_400, stopAt: 70_000, resetsAt: '2027-12-03T00:00:00Z' },
    days: [
      { day: '2027-11-30', rowsWritten: 12_000, paused: false },
      { day: '2027-12-01', rowsWritten: 70_004, paused: true },
      { day: '2027-12-02', rowsWritten: 18_400, paused: false },
    ],
  },
};

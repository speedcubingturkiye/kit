// Run with `npm test`. A small fictional WCIF covers the badge rows, roles and dates; the QR is pinned to the code on
// the New Age Turkey 2026 test prints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { allGroupRows, badgeComp, badgeLegend, badgePerson, badgeRows, blankBadgePerson, dateRange, groupList, liveUrl, sheetGrid, sheetLayout, titleOf, titleParam } from './badge.ts';
import { EVENTS } from './i18n.ts';
import { ICONS } from './icons.ts';
import { qrPath } from './qr.ts';
import { indexActivities, parseWcif } from './wcif.ts';

const act = (id: number, code: string, start: string) => ({ id, activityCode: code, startTime: start, endTime: start });
const reg = (eventIds: string[], isCompeting = true) => ({ eventIds, status: 'accepted', isCompeting });
const as = (activityId: number, assignmentCode: string) => ({ activityId, assignmentCode, stationNumber: null });
const w = parseWcif(JSON.stringify({
  formatVersion: '1.1', id: 'Test2026', name: 'Test 2026', events: [{ id: '333' }, { id: 'pyram' }],
  schedule: {
    startDate: '2026-10-31', numberOfDays: 2,
    venues: [{ id: 1, name: 'V', timezone: 'Europe/Istanbul', rooms: [{ id: 1, name: 'Ana sahne', color: '#e30a17', activities: [
      { ...act(10, '333-r1', '2026-10-31T07:00:00Z'), childActivities: [act(11, '333-r1-g1', '2026-10-31T07:00:00Z'), act(12, '333-r1-g2', '2026-10-31T07:30:00Z')] },
      { ...act(20, '333-r2', '2026-11-01T07:00:00Z'), childActivities: [act(21, '333-r2-g1', '2026-11-01T07:00:00Z')] },
      { ...act(30, 'pyram-r1', '2026-10-31T09:00:00Z'), childActivities: [act(31, 'pyram-r1-g1', '2026-10-31T09:00:00Z')] },
    ] }] }],
  },
  persons: [
    { registrantId: 7, name: 'Zeynep Arslan', wcaUserId: 1, wcaId: '2019ARSL01', countryIso2: 'TR', roles: [], registration: reg(['333', 'pyram']),
      assignments: [as(12, 'competitor'), as(11, 'staff-judge'), as(31, 'staff-judge'), as(31, 'staff-scrambler'), as(21, 'staff-judge')] },
    { registrantId: 8, name: 'Elif Yıldız', wcaUserId: 2, wcaId: null, countryIso2: 'IQ', roles: [], registration: reg([], false),
      assignments: [as(12, 'staff-judge'), as(11, 'staff-judge')] },
    { registrantId: null, name: 'Ali Veli', wcaUserId: 3, wcaId: '2015VELI01', countryIso2: 'GB', roles: ['trainee-delegate'], registration: null },
  ],
}));
const acts = indexActivities(w);

test('rows: first-round group and tasks per event; blank group until assigned, dash where not competing', () => {
  // Zeynep also judges the 3x3 final (round 2 of 2), which gets a row of its own marked 'f'.
  assert.deepEqual(badgeRows(w.persons[0], w, acts), [
    ['333', '2', 'J 1', '', '', '', '', ''], ['333', '–', 'J 1', '', '', '', '', '', 'f'], ['pyram', '', 'J 1 S 1', '', '', '', '', '']]);
  assert.deepEqual(badgeRows(w.persons[1], w, acts), [['333', '–', 'J 1,2', '', '', '', '', '']]);
  assert.deepEqual(badgeRows(w.persons[2], w, acts), []);
  // With times: from the person's earliest own group in the round (judging group 1 before competing in group 2) to
  // the end of their latest; these groups have no length, so a group alone shows its start.
  assert.deepEqual(badgeRows(w.persons[0], w, acts, { times: true }), [
    ['333', '2', 'J 1', '10:00–10:30', '2026-10-31', '', '', ''], ['333', '–', 'J 1', '10:00', '2026-11-01', '', '', '', 'f'],
    ['pyram', '', 'J 1 S 1', '12:00', '2026-10-31', '', '', '']]);
});

test('later rounds and the person\'s own times: a row for each round they are in, from their first group to their last', () => {
  const g = (id: number, code: string, start: string, end: string) => ({ id, activityCode: code, startTime: start, endTime: end });
  const r3 = parseWcif(JSON.stringify({
    formatVersion: '1.1', id: 'Rounds2026', name: 'Rounds 2026', events: [{ id: '333' }],
    schedule: {
      startDate: '2026-10-31', numberOfDays: 1,
      venues: [{ id: 1, name: 'V', timezone: 'Europe/Istanbul', rooms: [{ id: 1, name: 'Ana sahne', color: '#e30a17', activities: [
        { ...g(10, '333-r1', '2026-10-31T07:00:00Z', '2026-10-31T07:40:00Z'),
          childActivities: [g(11, '333-r1-g1', '2026-10-31T07:00:00Z', '2026-10-31T07:20:00Z'), g(12, '333-r1-g2', '2026-10-31T07:20:00Z', '2026-10-31T07:40:00Z')] },
        { ...g(20, '333-r2', '2026-10-31T11:00:00Z', '2026-10-31T11:30:00Z'), childActivities: [g(21, '333-r2-g1', '2026-10-31T11:00:00Z', '2026-10-31T11:30:00Z')] },
        { ...g(30, '333-r3', '2026-10-31T13:00:00Z', '2026-10-31T13:30:00Z'), childActivities: [g(31, '333-r3-g1', '2026-10-31T13:00:00Z', '2026-10-31T13:30:00Z')] },
        { ...g(40, 'other-lunch', '2026-10-31T09:00:00Z', '2026-10-31T09:45:00Z'), name: 'Öğle arası' },
      ] }] }],
    },
    persons: [
      { registrantId: 1, name: 'Ada Su', wcaUserId: 1, wcaId: null, countryIso2: 'TR', roles: [], registration: reg(['333']),
        assignments: [as(12, 'competitor'), as(11, 'staff-judge'), as(21, 'staff-judge'), as(31, 'competitor')] },
      { registrantId: 2, name: 'Can Ay', wcaUserId: 2, wcaId: null, countryIso2: 'TR', roles: [], registration: reg(['333']), assignments: [] },
    ],
  }));
  const acts3 = indexActivities(r3);
  assert.deepEqual(badgeRows(r3.persons[0], r3, acts3, { times: true }).map((r) => [r[1], r[2], r[3], r[8] ?? '']), [
    ['2', 'J 1', '10:00–10:40', ''], ['–', 'J 1', '14:00–14:30', '2'], ['1', '–', '16:00–16:30', 'f']]);
  // Or the starts alone, if asked.
  assert.deepEqual(badgeRows(r3.persons[0], r3, acts3, { times: true, startsOnly: true }).map((r) => r[3]), ['10:00', '14:00', '16:00']);
  // Rounds the person only works in go with the option; before groups, the round's own times.
  assert.deepEqual(badgeRows(r3.persons[0], r3, acts3, { hideStaffOnly: true }).map((r) => r[8] ?? ''), ['', 'f']);
  assert.deepEqual(badgeRows(r3.persons[1], r3, acts3, { times: true }).map((r) => r.slice(1, 4)), [['', '–', '10:00–10:40']]);
  // Or a row for each group, with its own times: judging group 1, then competing in group 2; before groups, the round.
  assert.deepEqual(badgeRows(r3.persons[0], r3, acts3, { times: true, byGroup: true }).map((r) => [r[1], r[2], r[3], r[8] ?? '']), [
    ['–', 'J 1', '10:00–10:20', ''], ['2', '–', '10:20–10:40', ''], ['–', 'J 1', '14:00–14:30', '2'], ['1', '–', '16:00–16:30', 'f']]);
  assert.deepEqual(badgeRows(r3.persons[1], r3, acts3, { times: true, byGroup: true }).map((r) => r.slice(1, 4)), [['', '–', '10:00–10:40']]);
  // Or every group of the competition and its breaks, in time order: the person's role in each ('C' competing, the
  // task letters, '–' none) and whether the row is theirs; a later round's mark as before.
  assert.deepEqual(allGroupRows(r3.persons[0], r3, { times: true, startsOnly: true }).map((r) => [r[0], r[1], r[2], r[3], r[8], r[9], r[10] ?? '']), [
    ['333', '1', 'J', '10:00', '', '1', ''], ['333', '2', 'C', '10:20', '', '1', ''], ['', '', '', '12:00', '', '0', 'Öğle arası'],
    ['333', '1', 'J', '14:00', '2', '1', ''], ['333', '1', 'C', '16:00', 'f', '1', '']]);
  // Groups the person has no part in, one after another in a round, share a row; the station goes with the C.
  assert.deepEqual(allGroupRows(r3.persons[1], r3).map((r) => [r[1], r[2], r[9]]), [['1,2', '–', '0'], ['', '', '0'], ['1', '–', '0'], ['1', '–', '0']]);
  const at7 = { ...r3.persons[0], assignments: [{ activityId: 12, assignmentCode: 'competitor', stationNumber: 7 }] };
  assert.deepEqual(allGroupRows(at7, r3, { stations: true }).slice(0, 2).map((r) => [r[1], r[2], r[7]]), [['1', '–', ''], ['2', 'C 7', '']]);
  // The front keeps the person's events; the legend explains C.
  const ada = badgePerson(r3.persons[0], r3, acts3, 'en', '', { allGroups: true });
  assert.deepEqual([ada.events, ada.legend[0]], [['333'], ['C', 'Yarışmacı', 'Competitor']]);
});

test('two stages, breaks worked in, Fewest Moves attempts, a competitor with no group yet', () => {
  const g = (id: number, code: string, start: string, end: string) => ({ id, activityCode: code, startTime: start, endTime: end });
  const t = (h: string) => `2026-10-31T${h}:00Z`;
  const two = parseWcif(JSON.stringify({
    formatVersion: '1.1', id: 'Stages2026', name: 'Stages 2026', events: [{ id: '333' }, { id: 'pyram' }, { id: '333fm' }],
    schedule: {
      startDate: '2026-10-31', numberOfDays: 1,
      venues: [{ id: 1, name: 'V', timezone: 'Europe/Istanbul', rooms: [
        { id: 1, name: 'Blue', color: '#1a5fb4', activities: [
          { ...g(10, '333-r1', t('07:00'), t('07:40')), childActivities: [g(11, '333-r1-g1', t('07:00'), t('07:20')), g(12, '333-r1-g3', t('07:20'), t('07:40'))] },
          { ...g(30, 'pyram-r1', t('08:00'), t('08:20')), childActivities: [g(31, 'pyram-r1-g1', t('08:00'), t('08:20'))] },
          { ...g(50, 'other-lunch', t('09:00'), t('10:00')), name: 'Lunch' },
          { ...g(61, 'other-teardown', t('10:00'), t('10:30')), name: 'Teardown' },
          { ...g(70, '333fm-r1-a1', t('11:00'), t('12:00')), childActivities: [g(71, '333fm-r1-g1-a1', t('11:00'), t('12:00'))] },
          { ...g(72, '333fm-r1-a2', t('12:00'), t('13:00')), childActivities: [g(73, '333fm-r1-g1-a2', t('12:00'), t('13:00'))] },
        ] },
        { id: 2, name: 'Red', color: '#ff0000', activities: [
          { ...g(20, '333-r1', t('07:00'), t('07:40')), childActivities: [g(21, '333-r1-g2', t('07:00'), t('07:20')), g(22, '333-r1-g4', t('07:20'), t('07:40'))] },
          g(40, 'pyram-r1', t('08:00'), t('08:20')),
          { ...g(51, 'other-lunch', t('09:00'), t('10:00')), name: 'Lunch' },
          { ...g(60, 'other-teardown', t('10:00'), t('10:30')), name: 'Teardown' },
        ] },
      ] }],
    },
    persons: [
      // Registered in all three, not yet in a pyraminx group but judging and scrambling its group 1, on the teardown
      // crew on the red stage, and in both Fewest Moves attempts.
      { registrantId: 1, name: 'Ada Su', wcaUserId: 1, wcaId: null, countryIso2: 'TR', roles: [], registration: reg(['333', 'pyram', '333fm']),
        assignments: [as(31, 'staff-judge'), as(31, 'staff-scrambler'), as(60, 'staff-setupteardown'), as(71, 'competitor'), as(73, 'competitor')] },
      { registrantId: 2, name: 'Can Ay', wcaUserId: 2, wcaId: null, countryIso2: 'TR', roles: [], registration: reg(['333']), assignments: [] },
    ],
  }));
  const actsTwo = indexActivities(two);
  const [ada, can] = two.persons;
  // A row for each group: pyraminx keeps the row of a round Ada competes in with no group yet; each Fewest Moves attempt
  // has its own, its number last; a group with two tasks gives each its group.
  assert.deepEqual(badgeRows(ada, two, actsTwo, { byGroup: true }).map((r) => [r[0], r[1], r[2], r[11] ?? '']), [
    ['333', '', '–', ''], ['pyram', '', '–', ''], ['pyram', '–', 'J 1 S 1', ''], ['333fm', '1', '–', '1'], ['333fm', '1', '–', '2']]);
  // The front keeps one icon for each event.
  assert.deepEqual(badgePerson(ada, two, actsTwo, 'en', '', { byGroup: true }).events, ['333', 'pyram', '333fm']);
  // Every group: idle groups of a round on both stages share a row with no stage; the red stage's pyraminx copy without
  // groups is left out; the lunch on both stages is one row; the teardown Ada works in is hers, on its stage, with its
  // letter; each attempt is a row.
  assert.deepEqual(allGroupRows(ada, two, { stages: true }).map((r) => [r[0], r[1], r[2], r[5], r[9], r[10], r[11] ?? '']), [
    ['333', '1–4', '–', '', '0', '', ''], ['pyram', '1', 'J S', 'Blue', '1', '', ''], ['', '', '', '', '0', 'Lunch', ''],
    ['', '', 'T', 'Red', '1', 'Teardown', ''], ['333fm', '1', 'C', 'Blue', '1', '', '1'], ['333fm', '1', 'C', 'Blue', '1', '', '2']]);
  assert.deepEqual(badgeLegend(allGroupRows(ada, two)).map((x) => x[0]), ['T']);
  // Without tasks only where she competes is hers.
  assert.deepEqual(allGroupRows(ada, two, { tasks: false }).map((r) => [r[2], r[9]]), [['–', '0'], ['–', '0'], ['', '0'], ['', '0'], ['C', '1'], ['C', '1']]);
  // Idle attempts stay apart, and the day comes without times too.
  assert.deepEqual(allGroupRows(can, two).map((r) => [r[1], r[4], r[11] ?? '']), [
    ['1–4', '2026-10-31', ''], ['1', '2026-10-31', ''], ['', '2026-10-31', ''], ['', '2026-10-31', ''], ['1', '2026-10-31', '1'], ['1', '2026-10-31', '2']]);
});

test('every group: a group held on two stages at once is one row, on the stage of the person’s copy', () => {
  const g = (id: number, code: string, start: string, end: string) => ({ id, activityCode: code, startTime: start, endTime: end });
  const t = (h: string) => `2026-10-31T${h}:00Z`;
  const room = (id: number, name: string, color: string, base: number) => ({ id, name, color, activities: [
    { ...g(base, '333-r1', t('07:00'), t('07:40')), childActivities: [g(base + 1, '333-r1-g1', t('07:00'), t('07:20')), g(base + 2, '333-r1-g2', t('07:20'), t('07:40'))] },
  ] });
  const both = parseWcif(JSON.stringify({
    formatVersion: '1.1', id: 'Both2026', name: 'Both 2026', events: [{ id: '333' }],
    schedule: { startDate: '2026-10-31', numberOfDays: 1, venues: [{ id: 1, name: 'V', timezone: 'Europe/Rome', rooms: [room(1, 'Red', '#ff0000', 10), room(2, 'Blue', '#1a5fb4', 20)] }] },
    persons: [{ registrantId: 1, name: 'Ada Su', wcaUserId: 1, wcaId: null, countryIso2: 'IT', roles: [], registration: reg(['333']), assignments: [as(21, 'competitor')] }],
  }));
  // Ada competes in blue group 1: one row for group 1, hers on the blue stage, and one for group 2, on both stages.
  assert.deepEqual(allGroupRows(both.persons[0], both, { stages: true }).map((r) => [r[1], r[2], r[5], r[9]]), [['1', 'C', 'Blue', '1'], ['2', '–', '', '0']]);
});

test('stations, events the person only works in, local names', () => {
  // Zeynep competes in 3x3 at station 5 (as(12) has no station, so give her one here).
  const zeynep = { ...w.persons[0], name: 'Zeynep Arslan (زینب)', assignments: [{ activityId: 12, assignmentCode: 'competitor', stationNumber: 5 }, as(31, 'staff-judge')] };
  assert.deepEqual(badgeRows(zeynep, w, acts, { stations: true }).map((r) => r[7]), ['5', '']);
  // Elif only judges 3x3: with the option her row is left off.
  assert.deepEqual(badgeRows(w.persons[1], w, acts, { hideStaffOnly: true }), []);
  assert.deepEqual(badgeRows(zeynep, w, acts, { hideStaffOnly: true }).map((r) => r[0]), ['333', 'pyram']);
  assert.equal(badgePerson(zeynep, w, acts, 'en', '', { localNames: true }).localName, 'زینب');
  assert.equal(badgePerson(zeynep, w, acts, 'en').localName, '');
});

test('times and stages are options: before groups the round start, the stage once there is more than one', () => {
  const room = (id: number, name: string, color: string, activities: unknown[]) => ({ id, name, color, activities });
  const two = parseWcif(JSON.stringify({
    formatVersion: '1.1', id: 'Two2026', name: 'Two 2026', events: [{ id: '333' }, { id: '222' }, { id: 'pyram' }],
    schedule: {
      startDate: '2026-10-31', numberOfDays: 2,
      venues: [{ id: 1, name: 'V', timezone: 'Europe/Istanbul', rooms: [
        room(1, 'Red Stage', '#e8423f', [
          { ...act(10, '333-r1', '2026-10-31T07:00:00Z'), childActivities: [act(11, '333-r1-g1', '2026-10-31T07:00:00Z'), act(12, '333-r1-g2', '2026-10-31T07:30:00Z')] },
          act(20, '222-r1', '2026-11-01T07:00:00Z'),
        ]),
        room(2, 'Blue Stage', '#268bcc', [act(30, 'pyram-r1', '2026-10-31T06:00:00Z')]),
      ] }],
    },
    persons: [{ registrantId: 1, name: 'Ada Su', wcaUserId: 1, wcaId: null, countryIso2: 'TR', roles: [], registration: reg(['333', '222', 'pyram']), assignments: [as(12, 'competitor')] }],
  }));
  const acts2 = indexActivities(two);
  // Always in the competition's event order (the back sorts by time itself, the front keeps this order).
  assert.deepEqual(badgeRows(two.persons[0], two, acts2, { times: true, stages: true }), [
    ['333', '2', '–', '10:30', '2026-10-31', 'Red Stage', '#e8423f', ''],
    ['222', '', '–', '10:00', '2026-11-01', 'Red Stage', '#e8423f', ''],
    ['pyram', '', '–', '09:00', '2026-10-31', 'Blue Stage', '#268bcc', ''],
  ]);
  // Off by default; each works without the other.
  assert.deepEqual(badgeRows(two.persons[0], two, acts2).map((r) => r.join('|')), ['333|2|–|||||', '222||–|||||', 'pyram||–|||||']);
  assert.deepEqual(badgeRows(two.persons[0], two, acts2, { stages: true }).map((r) => `${r[3]}|${r[5]}`), ['|Red Stage', '|Red Stage', '|Blue Stage']);
  assert.deepEqual(badgeRows(two.persons[0], two, acts2, { times: true }).map((r) => r[5]), ['', '', '']);
});

test('titles: read from and written to the address, people by WCA user id', () => {
  const t = titleOf('PHOTOGRAPHER~FOTOĞRAFÇI~7C3AED~12.45');
  assert.deepEqual(t, { en: 'PHOTOGRAPHER', tr: 'FOTOĞRAFÇI', color: '#7c3aed', ids: [12, 45] });
  assert.equal(titleParam(t!), 'PHOTOGRAPHER~FOTOĞRAFÇI~7c3aed~12.45');
  // No English words or no colour: no title. No Turkish words or no people yet: still one.
  assert.equal(titleOf('~x~7c3aed~1'), null);
  assert.equal(titleOf('MEDIA~~zz~1'), null);
  assert.deepEqual(titleOf('MEDIA~~0d47a1~'), { en: 'MEDIA', tr: '', color: '#0d47a1', ids: [] });
  assert.equal(titleParam({ en: 'A~B ', tr: '', color: '#000000', ids: [] }), 'A B~~000000~');
});

test('group lists: in order, three or more in a row as a range', () => {
  assert.equal(groupList([10, 1, 2, 3, 4, 9]), '1–4,9,10');
  assert.equal(groupList([6, 5]), '5,6');
  assert.equal(groupList([3, 3, 1]), '1,3');
  assert.equal(groupList([2]), '2');
});

test('letters beyond J, S and R (D delegate, E data entry): the legend adds only those, in the letters\' order', () => {
  const p = { ...w.persons[1], assignments: [as(11, 'staff-dataentry'), as(12, 'staff-delegate'), as(31, 'staff-judge')] };
  const rows = badgeRows(p, w, acts);
  assert.deepEqual(rows.map((r) => r.slice(0, 3)), [['333', '–', 'E 1 D 2'], ['pyram', '–', 'J 1']]);
  assert.deepEqual(badgeLegend(rows), [['D', 'Delege', 'Delegate'], ['E', 'Veri girişi', 'Data entry']]);
  assert.deepEqual(badgeLegend(rows, 'it-en'), [['D', 'Delegato', 'Delegate'], ['E', 'Inserimento dati', 'Data entry']]);
  assert.deepEqual(badgePerson(w.persons[0], w, acts, 'en').legend, []);
});

test('person: registrant number, newcomer, country name, trainee delegate on the delegate band', () => {
  const zeynep = badgePerson(w.persons[0], w, acts, 'en');
  assert.equal(zeynep.id, '7');
  assert.equal(zeynep.role, 'competitor');
  const elif = badgePerson(w.persons[1], w, acts, 'tr-en');
  assert.equal(elif.wcaId, '');
  assert.equal(elif.role, 'staff');
  assert.equal(elif.countryName, 'Irak');
  const ali = badgePerson(w.persons[2], w, acts, 'en');
  assert.equal(ali.id, '');
  assert.equal(ali.role, 'delegate');
  assert.equal(ali.countryName, 'United Kingdom');
});

test('every event the kit names has an icon', () => {
  for (const id of Object.keys(EVENTS)) assert.ok(ICONS[id], id);
});

test('A4 sheets: A6 two people a sheet, A7 four, in either orientation', () => {
  const grid = (w: number, h: number) => { const g = sheetGrid(w, h); return `${g.pw}x${g.ph} ${g.cols}x${g.rows}`; };
  assert.equal(grid(105, 148), '210x297 1x2');
  assert.equal(grid(148, 105), '297x210 1x2');
  assert.equal(grid(74, 105), '297x210 2x2');
  assert.equal(grid(105, 74), '210x297 1x4');
  assert.equal(grid(90, 120), '210x297 1x2');
});

test('sheet layout and cut lines', () => {
  const cuts = (w: number, h: number, o = {}) => { const l = sheetLayout(w, h, o); return { x: l.cutX, y: l.cutY }; };
  const at = (w: number, h: number, o = {}) => { const l = sheetLayout(w, h, o); return { x: l.xs, y: l.ys }; };
  assert.deepEqual(cuts(105, 148), { x: [], y: [148.5] });
  assert.deepEqual(cuts(74, 105), { x: [148.5], y: [105] });
  assert.deepEqual(cuts(90, 120), { x: [15, 195], y: [14.25, 134.25, 162.75, 282.75] });
  assert.deepEqual(at(90, 120), { x: [15], y: [14.25, 162.75] });
  // In the corner: flush with the sheet's top left, neighbours sharing a line.
  assert.deepEqual(at(90, 120, { corner: true }), { x: [0], y: [0, 120] });
  assert.deepEqual(cuts(90, 120, { corner: true }), { x: [180], y: [120, 240] });
  // A 5 mm margin keeps the cards' size, and the corner is the margin's.
  assert.deepEqual(cuts(90, 120, { margin: 5, corner: true }), { x: [5, 185], y: [5, 125, 245] });
  assert.deepEqual(cuts(90, 120, { margin: 5 }), { x: [15, 195], y: [16.75, 136.75, 160.25, 280.25] });
  // A6 pairs fill the portrait sheet's width, so with a margin one fits on a landscape sheet.
  const g = sheetGrid(105, 148, 3);
  assert.equal(`${g.pw}x${g.ph} ${g.cols}x${g.rows}`, '297x210 1x1');
  assert.equal(sheetGrid(110, 150, 50).cols, 0);
});

test('blank badge: each event\'s first round with its time, nothing to say who or where', () => {
  const b = blankBadgePerson(w, acts, { times: true });
  assert.deepEqual([b.name, b.wcaId, b.id, b.country, b.role, b.blank, b.legend], ['', '', '', '', 'competitor', true, []]);
  assert.deepEqual(b.rows, [['333', '', '', '10:00', '2026-10-31', '', '', ''], ['pyram', '', '', '12:00', '2026-10-31', '', '', '']]);
  // With stations the column stays, empty.
  assert.equal(blankBadgePerson(w, acts, { stations: true }).rows[0][7], ' ');
  // Fewest Moves is held as attempts (333fm-r1-a1, -a2): the round runs from the first's start to the last's end.
  const fm = parseWcif(JSON.stringify({
    formatVersion: '1.1', id: 'Fm2026', name: 'Fm 2026', events: [{ id: '333fm' }],
    schedule: { startDate: '2026-10-31', numberOfDays: 1, venues: [{ id: 1, name: 'V', timezone: 'Europe/Istanbul', rooms: [{ id: 1, name: 'A', color: '#e30a17', activities: [
      { id: 1, activityCode: '333fm-r1-a1', startTime: '2026-10-31T07:00:00Z', endTime: '2026-10-31T08:00:00Z' },
      { id: 2, activityCode: '333fm-r1-a2', startTime: '2026-10-31T10:00:00Z', endTime: '2026-10-31T11:00:00Z' },
    ] }] }] },
    persons: [],
  }));
  assert.equal(blankBadgePerson(fm, indexActivities(fm), { times: true }).rows[0][3], '10:00–14:00');
});

test('dates without the year', () => {
  assert.deepEqual(badgeComp(w, 'en'), { name: 'Test 2026', d1: '31 OCT - 1 NOV', date: '31 OCT - 1 NOV' });
  assert.equal(dateRange('2026-10-31', 2, 'tr'), '31 EKİM - 1 KASIM');
  assert.equal(dateRange('2026-11-14', 1, 'en'), '14 NOV');
  assert.equal(dateRange('2026-12-12', 2, 'it'), '12 - 13 DICEMBRE');
  assert.equal(dateRange('2026-11-14', 2, 'tr'), '14 - 15 KASIM');
});

test('QR: live-results links, and the code printed on the test badges', () => {
  assert.equal(liveUrl('SideQuestsIstanbul2026', 'wca_live'), 'https://live.worldcubeassociation.org/link/competitions/SideQuestsIstanbul2026');
  assert.equal(liveUrl('X2026', 'external'), 'https://worldcubeassociation.org/competitions/X2026');
  const nat = qrPath(liveUrl('NewAgeTurkey2026', 'internal'));
  assert.equal(createHash('sha256').update(nat).digest('hex').slice(0, 16), '017a153cf6f4d947');
  assert.throws(() => qrPath('https://example.org/' + 'x'.repeat(80)), /too long/);
});

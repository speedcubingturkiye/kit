// Badge data from the WCIF, in the shape the badge designs take as props (person, comp, qr).

import { TASK_LETTER, TEXT, countryName } from './i18n.ts';
import { TASKS, dayOf, roleOf, scheduleOf, type ActivityInfo, type Person, type Task, type Wcif } from './wcif.ts';

export type BadgeLang = 'en' | 'tr-en';
// On badges that list every group (allGroupRows), also whether the row is the person's ('1' or '0') and, for a break,
// its name (the event is then '').
export type BadgeRow = [event: string, group: string, task: string, time: string, day: string, stage: string, stageColor: string, station: string, round?: string, mine?: string, name?: string];
export type BadgePerson = {
  name: string;
  localName: string;
  wcaId: string;
  id: string;
  country: string;
  countryName: string;
  flag: string;
  role: string;
  rows: BadgeRow[];
  legend: [letter: string, tr: string, en: string][];
  title?: { en: string; tr: string; bg: string };
  // A blank badge, to fill in by hand: the designs leave out the event icons and draw an empty box for the number.
  blank?: boolean;
  events?: string[];
};

// A title of the organisers' own for some people (a photographer, say), in place of their role on the badge: its
// English and Turkish words, its colour, and the people by WCA user id. In the address as 'en~tr~rrggbb~id.id'.
export type BadgeTitle = { en: string; tr: string; color: string; ids: number[] };

export function titleOf(param: string): BadgeTitle | null {
  const [en = '', tr = '', color = '', ids = ''] = param.split('~');
  if (!en.trim() || !/^[0-9a-f]{6}$/i.test(color)) return null;
  return { en: en.trim(), tr: tr.trim(), color: `#${color.toLowerCase()}`, ids: ids.split('.').map(Number).filter((n) => Number.isInteger(n) && n > 0) };
}

export function titleParam(t: BadgeTitle): string {
  const clean = (s: string) => s.replace(/~/g, ' ').trim();
  return [clean(t.en), clean(t.tr), t.color.slice(1), t.ids.join('.')].join('~');
}

const clockOf = (iso: string, timezone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

// Whether the competition's schedule uses more than one stage (room).
export function multiStage(w: Wcif): boolean {
  return new Set(w.schedule.venues.flatMap((v) => v.rooms.filter((r) => r.activities.length).map((r) => r.name))).size > 1;
}

// Group numbers in order, three or more in a row as a range: [10, 1, 2, 3, 4, 9] gives '1–4,9,10'.
export function groupList(groups: number[]): string {
  const n = [...new Set(groups)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < n.length;) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    out.push(j - i >= 2 ? `${n[i]}–${n[j]}` : n.slice(i, j + 1).join(','));
    i = j + 1;
  }
  return out.join(',');
}

// As Badgifier's options, all off by default: times (their starts alone with startsOnly), stages and stations on the
// back, events the person only works in left off, and the local name on the front.
// byGroup splits a round into a row for each of the person's groups in it; allGroups lists every group instead.
export type BadgeOptions = { times?: boolean; startsOnly?: boolean; stages?: boolean; stations?: boolean; hideStaffOnly?: boolean; localNames?: boolean; byGroup?: boolean; allGroups?: boolean };

// One row per event from the first round, in the competition's event order (the front's icons follow it; the back
// sorts its rows by time itself), and after it one for each later round the person competes or works in, marked with
// its number, or 'f' for the last. Each has the group ('' until groups are assigned, '–' in a round the person does
// not compete in) and the tasks ('J 1,3', 'J 1–4 R 6' or '–'). With times, also when: from the start of the person's
// earliest group in the round to the end of their latest ('HH:MM–HH:MM', or the start alone with startsOnly), or the
// round's own times before groups are assigned, with its day, in the venue's time zone. With stages, and when the competition uses more than one, where:
// the stage (room) and its colour. With stations, the competing station ('' when the WCIF has none). With byGroup,
// a round the person has groups in gets a row for each of them instead, with that group's own times and stage: the
// group they compete in ('2', '–' in a row they only work in) and their tasks in it ('J 3', 'J S 3' or '–').
export function badgeRows(
  p: Person, w: Wcif, activities: Map<number, ActivityInfo>,
  { times = false, startsOnly = false, stages = false, stations = false, hideStaffOnly = false, byGroup = false }: BadgeOptions = {},
): BadgeRow[] {
  const own = scheduleOf(p, activities);
  const showStages = stages && multiStage(w);
  // Each round's activities (one per stage it is held on, or per attempt in Fewest Moves: 333fm-r1-a1), and each
  // event's number of rounds.
  const rounds = new Map<string, ActivityInfo[]>();
  const last = new Map<string, number>();
  for (const a of activities.values()) {
    const [e, r] = a.code.split('-');
    if (a.code !== a.parentCode || !r?.startsWith('r')) continue;
    rounds.set(`${e}-${r}`, [...(rounds.get(`${e}-${r}`) ?? []), a]);
    last.set(e, Math.max(last.get(e) ?? 0, Number(r.slice(1))));
  }
  const span = (from: string, to: string, tz: string) => (to > from && !startsOnly ? `${clockOf(from, tz)}–${clockOf(to, tz)}` : clockOf(from, tz));
  const rows: BadgeRow[] = [];
  for (const { id } of w.events) {
    const competes = !!p.registration?.isCompeting && p.registration.eventIds.includes(id);
    const mine = own.filter((x) => x.event === id && x.round != null).sort((x, y) => x.round! - y.round!);
    for (const n of [1, ...mine.filter((x) => x.round! > 1).map((x) => x.round!)]) {
      const r = mine.find((x) => x.round === n);
      const tasks = Object.entries(r?.tasks ?? {}) as [Task, number[]][];
      // The first round shows every event the person is registered in; a later one only once they are in it.
      if (n === 1 && !competes && r?.group == null && !tasks.length) continue;
      if (hideStaffOnly && r?.group == null && (n > 1 || !competes)) continue;
      const group = r?.group != null ? String(r.group) : n === 1 && competes ? '' : '–';
      const task = tasks.map(([t, groups]) => `${TASK_LETTER[t]} ${groupList(groups)}`).join(' ');
      let at = r ? { from: r.first, to: r.last, tz: r.timezone, room: r.room, color: r.roomColor } : null;
      const round = rounds.get(`${id}-r${n}`) ?? [];
      if (!at && round.length) {
        const a = round.reduce((x, y) => (y.start < x.start ? y : x));
        // Before groups are assigned, a round held on several stages at once has no stage yet.
        const one = new Set(round.map((x) => x.room)).size === 1;
        at = { from: a.start, to: round.reduce((t, x) => (x.end > t ? x.end : t), a.end), tz: a.timezone, room: one ? a.room : '', color: one ? a.roomColor : '' };
      }
      const make = (grp: string, tsk: string, a: typeof at, station: number | null): BadgeRow => {
        const when = times ? a : null;
        const where = showStages ? a : null;
        const row: BadgeRow = [id, grp, tsk || '–', when ? span(when.from, when.to, when.tz) : '', when ? dayOf(when.from, when.tz) : '',
          where ? where.room : '', where ? where.color : '', stations && station != null ? String(station) : ''];
        if (n > 1) row.push(n === last.get(id) ? 'f' : String(n));
        return row;
      };
      if (byGroup && r?.slots.length) {
        for (const s of r.slots) {
          rows.push(make(s.competes ? String(s.group) : '–', s.tasks.length ? `${s.tasks.map((t) => TASK_LETTER[t]).join(' ')} ${s.group}` : '',
            { from: s.from, to: s.to, tz: r.timezone, room: s.room, color: s.roomColor }, s.competes ? r.station : null));
        }
        continue;
      }
      rows.push(make(group, task, at, r?.station ?? null));
    }
  }
  return rows;
}

// Every group of every round and every break (lunch, awards; once however many stages hold it), in time order: so
// that the person sees all their duties in order and when they are free. Each group's row has its number ('' for a
// round without groups), the person's role in it ('C' competing, with its station if asked, 'C 12'; the task letters;
// '–' none), with times its own start and end, with stages its stage, a later round's mark, and whether it is the
// person's. Groups of a round the person has no part in share a row ('1–3') until one of theirs or a break, so that the rows fit.
export function allGroupRows(p: Person, w: Wcif, { times = false, startsOnly = false, stages = false, stations = false }: BadgeOptions = {}): BadgeRow[] {
  const showStages = stages && multiStage(w);
  const mine = new Map<number, { competes: boolean; station: number | null; tasks: Task[] }>();
  for (const a of p.assignments ?? []) {
    const task = TASKS[a.assignmentCode];
    if (task === null) continue;
    const m = mine.get(a.activityId) ?? { competes: false, station: null, tasks: [] };
    if (a.assignmentCode === 'competitor') { m.competes = true; m.station = a.stationNumber; }
    else if (!m.tasks.includes(task ?? 'other')) m.tasks.push(task ?? 'other');
    mine.set(a.activityId, m);
  }
  // Each event's number of rounds, and the rounds with groups: a round with groups on one stage and none on another
  // (held there too, the WCIF says) takes rows for its groups alone.
  const last = new Map<string, number>();
  const grouped = new Set<string>();
  for (const v of w.schedule.venues) for (const room of v.rooms) for (const a of room.activities) {
    const [e, r] = a.activityCode.split('-');
    if (r?.startsWith('r')) last.set(e, Math.max(last.get(e) ?? 0, Number(r.slice(1))));
    if ((a.childActivities ?? []).some((c) => /-g\d+/.test(c.activityCode))) grouped.add(`${e}-${r}`);
  }
  type Entry = { at: string; end: string; tz: string; ev: string; round: string; groups: number[]; role: string; room: string; color: string; mine: boolean; name: string };
  const out: Entry[] = [];
  const breaks = new Set<string>();
  for (const v of w.schedule.venues) for (const room of v.rooms) for (const a of room.activities) {
    const [e, r] = a.activityCode.split('-');
    const base = { tz: v.timezone, room: room.name, color: room.color };
    if (e === 'other') {
      const name = a.name || a.activityCode;
      if (breaks.has(a.startTime + name)) continue;
      breaks.add(a.startTime + name);
      out.push({ ...base, at: a.startTime, end: a.endTime, ev: '', round: '', groups: [], role: '', room: '', color: '', mine: false, name });
      continue;
    }
    if (!r?.startsWith('r')) continue;
    const n = Number(r.slice(1));
    const round = n > 1 ? (n === last.get(e) ? 'f' : String(n)) : '';
    const kids = (a.childActivities ?? []).filter((c) => /-g\d+/.test(c.activityCode));
    if (!kids.length && grouped.has(`${e}-${r}`) && !mine.has(a.id)) continue;
    for (const x of kids.length ? kids : [a]) {
      const m = mine.get(x.id);
      const role = m ? [...(m.competes ? ['C' + (stations && m.station != null ? ' ' + m.station : '')] : []), ...m.tasks.map((t) => TASK_LETTER[t])].join(' ') : '';
      const g = /-g(\d+)/.exec(x.activityCode)?.[1];
      out.push({ ...base, at: x.startTime, end: x.endTime, ev: e, round, groups: g ? [Number(g)] : [], role, mine: !!m, name: '' });
    }
  }
  out.sort((x, y) => x.at.localeCompare(y.at));
  // A round's idle groups join the row of its first until one of the person's rows or a break comes between, however
  // many other events' rows (on other stages) do.
  const merged: Entry[] = [];
  const open = new Map<string, Entry>();
  for (const x of out) {
    if (x.mine || x.name) { open.clear(); merged.push(x); continue; }
    const key = `${x.ev}-${x.round}-${dayOf(x.at, x.tz)}`;
    const prev = open.get(key);
    if (prev) {
      prev.groups.push(...x.groups);
      if (x.end > prev.end) prev.end = x.end;
      if (x.room !== prev.room) prev.room = prev.color = '';
      continue;
    }
    const row = { ...x, groups: [...x.groups] };
    open.set(key, row);
    merged.push(row);
  }
  return merged.map((x): BadgeRow => [x.ev, groupList(x.groups), x.name ? '' : x.role || '–',
    times ? (x.end > x.at && !startsOnly ? `${clockOf(x.at, x.tz)}–${clockOf(x.end, x.tz)}` : clockOf(x.at, x.tz)) : '', times ? dayOf(x.at, x.tz) : '',
    showStages ? x.room : '', showStages ? x.color : '', '', x.round, x.mine ? '1' : '0', x.name]);
}

// The task letters on a badge besides J, S and R, which every badge legend explains, as [letter, Turkish, English]
// in the letters' fixed order.
export function badgeLegend(rows: BadgeRow[]): [string, string, string][] {
  const used = new Set(rows.flatMap((r) => r[2].split(' ').filter((x) => /^[A-Z]$/.test(x))));
  return (Object.keys(TASK_LETTER) as Task[])
    .filter((t) => t !== 'judge' && t !== 'scrambler' && t !== 'runner' && used.has(TASK_LETTER[t]))
    .map((t) => [TASK_LETTER[t], TEXT.tr.tasks[t], TEXT.en.tasks[t]]);
}

// flag: an image URI for the country's flag; the designs draw Türkiye's and Italy's themselves.
export function badgePerson(p: Person, w: Wcif, activities: Map<number, ActivityInfo>, lang: BadgeLang, flag = '', options: BadgeOptions = {}): BadgePerson {
  const role = roleOf(p);
  const rows = options.allGroups ? allGroupRows(p, w, options) : badgeRows(p, w, activities, options);
  const legend = badgeLegend(rows);
  if (options.allGroups && rows.some((r) => r[2].split(' ').includes('C'))) legend.unshift(['C', TEXT.tr.roles.competitor, TEXT.en.roles.competitor]);
  return {
    name: p.name,
    // The WCIF gives a local name in brackets after the name, e.g. 'Parsa Askari Rad (پارسا عسکری راد)'.
    localName: options.localNames ? (/\(([^)]*)\)\s*$/.exec(p.name)?.[1].trim() ?? '') : '',
    wcaId: p.wcaId ?? '',
    id: p.registrantId == null ? '' : String(p.registrantId),
    country: p.countryIso2,
    countryName: countryName(p.countryIso2, lang === 'en' ? 'en' : 'tr'),
    flag,
    // The designs have no trainee band; trainee delegates wear the delegate's.
    role: role === 'trainee-delegate' ? 'delegate' : role,
    rows,
    legend,
    // The front's events, as the usual rows have them, when the back lists every group.
    ...(options.allGroups ? { events: badgeRows(p, w, activities).filter((r) => !r[8] && r[1] !== '–').map((r) => r[0]) } : {}),
  };
}

// A blank badge for someone not in the WCIF (a walk-in, say), to fill in by hand: no name, WCA ID, country or number,
// and on the back a row for every event's first round, as for a competitor in all of them, with its time (and stage)
// as asked but no group, station or task. With stations, the station column stays, empty (a space, so that it shows).
export function blankBadgePerson(w: Wcif, activities: Map<number, ActivityInfo>, options: BadgeOptions = {}): BadgePerson {
  const p: Person = { registrantId: null, name: '', wcaUserId: 0, wcaId: null, countryIso2: '',
    registration: { eventIds: w.events.map((e) => e.id), status: 'accepted', isCompeting: true }, assignments: [] };
  const rows = badgeRows(p, w, activities, { ...options, hideStaffOnly: false })
    .map((r): BadgeRow => [r[0], '', '', r[3], r[4], r[5], r[6], options.stations ? ' ' : '']);
  return { name: '', localName: '', wcaId: '', id: '', country: '', countryName: '', flag: '', role: 'competitor', rows, legend: [], blank: true };
}

// Badge A reads the date as d1, badge B as date.
export function badgeComp(w: Wcif, lang: BadgeLang) {
  const d = dateRange(w.schedule.startDate, w.schedule.numberOfDays, lang === 'en' ? 'en' : 'tr');
  return { name: w.name, d1: d, date: d };
}

// '14 NOV', '14 - 15 NOV', '31 OCT - 1 NOV'; in Turkish with full month names, '31 EKİM - 1 KASIM'. No year: the
// competition name carries it. The certificates spell English months in full too ('31 OCTOBER - 1 NOVEMBER').
export function dateRange(start: string, days: number, locale: 'en' | 'tr', months: 'short' | 'long' = locale === 'en' ? 'short' : 'long'): string {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(first.getTime() + (Math.max(days, 1) - 1) * 86_400_000);
  const fmt = new Intl.DateTimeFormat(locale, { month: months, timeZone: 'UTC' });
  const month = (d: Date) => fmt.format(d).toLocaleUpperCase(locale);
  const a = first.getUTCDate();
  const b = last.getUTCDate();
  if (days <= 1) return `${a} ${month(first)}`;
  return month(first) === month(last) ? `${a} - ${b} ${month(last)}` : `${a} ${month(first)} - ${b} ${month(last)}`;
}

// A4 sheet for badges of w × h mm printed as back-and-front pairs (2w × h), inside a blank margin of m mm on every
// edge for printers that cannot print to the edge: the orientation that holds more pairs, portrait on a tie.
export function sheetGrid(w: number, h: number, m = 0) {
  const fit = (pw: number, ph: number) => ({ pw, ph, cols: Math.floor((pw - 2 * m) / (2 * w) + 1e-6), rows: Math.floor((ph - 2 * m) / h + 1e-6) });
  const portrait = fit(210, 297);
  const landscape = fit(297, 210);
  return portrait.cols * portrait.rows >= landscape.cols * landscape.rows ? portrait : landscape;
}

// Where the pairs go on that sheet and its cut lines, in mm from its left (x) and top (y). Centred, each pair sits in
// the middle of its share of the sheet inside the margin, and the lines are symmetric about the sheet's middle. In the
// corner, the pairs are packed against the top left of the margin, so neighbours share their cut lines and, with no
// margin, the sheet's own edges are two of each pair's: the fewest cuts and all the waste in one strip at the right
// and one at the bottom. The lines lie on the pairs' edges; two less than 1 mm apart (A6 and A7 cells) become one
// between them, and none lies on the sheet's edge.
export function sheetLayout(w: number, h: number, { margin = 0, corner = false } = {}) {
  const { pw, ph, cols, rows } = sheetGrid(w, h, margin);
  const axis = (page: number, n: number, size: number) => {
    const cell = (page - 2 * margin) / n;
    const at = Array.from({ length: n }, (_, i) => margin + (corner ? i * size : i * cell + (cell - size) / 2));
    const cuts: number[] = [];
    for (const e of at.flatMap((a) => [a, a + size])) {
      if (e < 0.5 || e > page - 0.5) continue;
      const last = cuts.length - 1;
      if (last >= 0 && e - cuts[last] < 1) cuts[last] = (cuts[last] + e) / 2;
      else cuts.push(e);
    }
    return { at, cuts: cuts.map((c) => Math.round(c * 1000) / 1000) };
  };
  const x = axis(pw, cols, 2 * w);
  const y = axis(ph, rows, h);
  return { pw, ph, cols, rows, xs: x.at, ys: y.at, cutX: x.cuts, cutY: y.cuts };
}

// The back face's QR: the competition's live results. WCA Live's link works once the delegate has imported the
// competition; the WCA site's own live results need no import. Other software gets the competition page.
export function liveUrl(id: string, scoretaking: string | null): string {
  if (scoretaking === 'wca_live') return `https://live.worldcubeassociation.org/link/competitions/${id}`;
  if (scoretaking === 'internal') return `https://worldcubeassociation.org/competitions/${id}/live`;
  return `https://worldcubeassociation.org/competitions/${id}`;
}

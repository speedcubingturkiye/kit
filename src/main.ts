import './style.css';
import '@fontsource-variable/hanken-grotesk';
import '@fontsource-variable/inter';
import badgeA from './designs/BadgeV1_1.dc.html?dc';
import badgeB from './designs/BadgeV2_1.dc.html?dc';
import certDesign from './designs/SertifikaKarma.dc.html?dc';
import { badgeComp, badgePerson, blankBadgePerson, groupList, liveUrl, multiStage, sheetGrid, sheetLayout, titleOf, titleParam, type BadgeLang, type BadgeTitle } from './badge.ts';
import { blankParticipation, blankPodiums, certComp, certificates, participations, signers, type Cert, type Sign } from './certificate.ts';
import { renderDesign } from './dc.ts';
import { EVENTS, TASK_LETTER, TEXT, countryName, fill, type Lang } from './i18n.ts';
import { ICONS } from './icons.ts';
import { decidingResult, fetchLivePodiums, fetchPostedPodiums, formatResult, podiumsFromWcif, type Podium } from './podium.ts';
import { qrPath } from './qr.ts';
import {
  badgePeople, fetchCompetitionInfo, fetchPublicWcif, indexActivities, parseWcif, roleOf, scheduleOf,
  type Person, type Task, type Wcif,
} from './wcif.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

// Badge designs from the design canvas, A the one SCTR uses (the canvas's B), and the card sizes in mm (portrait
// width, height).
const DESIGNS = { A: badgeB, B: badgeA };
const SIZES: Record<string, [number, number]> = {
  '9x12': [90, 120],
  '11x15': [110, 150],
  '9x13': [90, 130],
  A6: [105, 148],
  A7: [74, 105],
  CR80: [54, 85.6],
};
const sizeLabel = (k: string) => (/^\d+x\d+$/.test(k) ? `${k.replace('x', ' × ')} cm` : k);
const BLEED = 3;
// The sheet margin in mm: any from 0 to 20 in half millimetres, typed or picked from the usual ones.
const MARGINS = ['0', '1', '2', '3', '4', '5', '6', '8'];
const marginOf = (v: unknown) => { const n = Math.round(Number(v) * 2) / 2; return Number.isFinite(n) ? Math.min(20, Math.max(0, n)) : 0; };
const MAX_BLANKS = 200;
const PX = 96 / 25.4;
const SVGNS = 'http://www.w3.org/2000/svg';
const svgUri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
// Icons for the events the designs do not draw themselves (cubing/icons).
const ICON_URIS = Object.fromEntries(Object.entries(ICONS).map(([id, svg]) => [id, svgUri(svg)]));
// All 3:2 flags (country-flag-icons), one chunk fetched the first time badges are drawn.
let flags: Record<string, string> | null = null;
async function loadFlags() {
  if (flags) return;
  try {
    flags = { ...(await import('country-flag-icons/string/3x2')) } as Record<string, string>;
  } catch {
    flags = {}; // offline: the country name stays, without a flag
  }
}

let lang: Lang = 'tr';
try { const l = localStorage.getItem('kit.lang'); if (l === 'en' || l === 'it') lang = l; } catch { /* storage blocked: keep Turkish */ }
let wcif: Wcif | null = null;
let scoretaking: string | null = null;
let city = '';
let resultsPosted = false;
let previewAt = 0;
let certAt = 0;
let loadedAt = new Date();
// Podiums for the certificates: from the WCIF as loaded, or refreshed (from WCA Live for competitions scored there,
// from the posted results once they are posted).
let podiums: { list: Podium[]; source: 'wcif' | 'live' | 'results'; at: Date; note?: keyof typeof TEXT.tr } | null = null;
// Who signs the certificates, picked per competition; the first delegate and organiser by default. Each event's
// podium certificates may have their own (byEvent, unset for the ones above), and someone may sign on behalf of an
// organiser that is an organisation, such as a regional organisation (behalf: the organiser's name to the signer's).
let signPick: { delegate: string; organizer: string; byEvent: Record<string, { delegate?: string; organizer?: string }>; behalf: Record<string, string> } | null = null;
// The view and the badge and certificate options live in the address, so a link or a reload keeps them.
const query = new URLSearchParams(location.search);
type View = 'people' | 'badges' | 'certificates';
const VIEWS: View[] = ['people', 'badges', 'certificates'];
let view: View = VIEWS.find((v) => v === query.get('v')) ?? 'people';
const SCTR_RED = '#e30a17';
// The badge designs' role strip colours; the kit can pick others (URL rk: the four in this order, without #).
const ROLE_COLORS = { competitor: '#1a1a1a', delegate: SCTR_RED, organizer: '#f4f4f2', staff: '#f4f4f2' };
type StripRole = keyof typeof ROLE_COLORS;
const STRIP_ROLES = Object.keys(ROLE_COLORS) as StripRole[];
// The badge options from a URL's query; what it leaves out takes its default.
const badgeFrom = (query: URLSearchParams) => {
  const rk = (query.get('rk') ?? '').split('-');
  return {
  design: (query.get('d') === 'B' ? 'B' : 'A') as keyof typeof DESIGNS,
  size: (query.get('s') ?? '') in SIZES ? (query.get('s') as string) : '9x12',
  land: query.get('o') === 'l',
  lang: (['tr-en', 'it-en', 'tr', 'it'].includes(query.get('l') ?? '') ? query.get('l') : 'en') as BadgeLang,
  // Badgifier's options. Times (their starts alone if asked), stages and stations on the back, events the person only
  // works in left off, and local names: off unless ticked. The task column, the front's number and the QR: on unless
  // unticked. The QR's link and caption may be the organiser's own.
  times: query.get('t') === '1',
  startsOnly: query.get('ts') === '1',
  stages: query.get('st') === '1',
  stations: query.get('stn') === '1',
  // The back's rows: one per round, one per group of the person's, or every group of the competition.
  rowsBy: (query.get('bg') === '1' ? 'group' : query.get('bg') === 'a' ? 'all' : '') as '' | 'group' | 'all',
  hideStaffOnly: query.get('hs') === '1',
  localNames: query.get('ln') === '1',
  tasks: query.get('tk') !== '0',
  number: query.get('no') !== '0',
  qr: query.get('qr') !== '0',
  qrLink: query.get('ql') ?? '',
  qrText: query.get('qt') ?? '',
  // The back's schedule as one table or two side by side; '' leaves it to the design (two when one does not fit).
  split: (['one', 'two'].includes(query.get('tb') ?? '') ? query.get('tb') : '') as '' | 'one' | 'two',
  // The back's rows plain (stage dots when stages are shown, URL rf=none), every other one grey, or tinted with their
  // stage.
  rowFill: (query.get('rf') === 'none' ? '' : query.get('rf') === 'stage' ? 'stage' : 'zebra') as '' | 'zebra' | 'stage',
  // Room for a punch hole at the top centre, off unless ticked (cards in a sleeve need none).
  hole: query.get('h') === '1',
  // On A6 and A7 sheets: the cut lines between the people, on unless unticked, and a last page of the lines alone, to
  // print on the sheets' backs and cut from there, leaving the badges clean (off unless ticked).
  cuts: query.get('cut') !== '0',
  // The other sizes on A4 sheets too, as A6 and A7 are, in place of the print shop's single cards (off unless ticked).
  a4: query.get('a4') === '1',
  // Or A6 pages, one face a page (URL a6=1), for the sizes that fit on one.
  a6: query.get('a6') === '1',
  cutPage: query.get('cutp') === '1',
  // The faces printed: both, or the fronts or the backs alone (URL pf=front, pf=back).
  faces: (['front', 'back'].includes(query.get('pf') ?? '') ? query.get('pf') : '') as '' | 'front' | 'back',
  // On sheets: the pairs centred, or packed in the top left corner for the fewest cuts (URL al=c), and a blank margin
  // in mm on every edge for printers that cannot print to the edge (URL mg), the cards keeping their size.
  corner: query.get('al') === 'c',
  margin: marginOf(query.get('mg')),
  // Blank badges after everyone's, to fill in by hand for people not in the WCIF (URL bl, their number).
  blanks: Math.min(MAX_BLANKS, Math.max(0, Math.floor(Number(query.get('bl')) || 0))),
  // Titles of the organisers' own (a photographer, say) for chosen people, in place of their role (URL ut, repeated).
  titles: query.getAll('ut').map(titleOf).filter((x): x is BadgeTitle => !!x),
  roles: Object.fromEntries(STRIP_ROLES.map((k, i) =>
    [k, /^[0-9a-f]{6}$/i.test(rk[i] ?? '') ? `#${rk[i].toLowerCase()}` : ROLE_COLORS[k]])) as Record<StripRole, string>,
  };
};
const badge = badgeFrom(query);
type BadgeFlag = 'times' | 'startsOnly' | 'stages' | 'stations' | 'hideStaffOnly' | 'localNames' | 'tasks' | 'number' | 'qr' | 'hole' | 'cuts' | 'cutPage' | 'a4';
// Certificate designs: the outer one draws the page (ground, frame, bands), the inner one writes on it; any of A-E
// goes with any. event narrows the preview and the print to one event ('' for all).
// The page lists them A-F; each is a design of the canvas's A-E with its own touch: outer A and B are the canvas's B
// with its frame a thin line or a band, inner D and E the canvas's C with its capitals normal width or condensed.
const CERT_OUTERS = { A: ['B', 'line'], B: ['B', 'band'], C: ['A', 'band'], D: ['C', 'band'], E: ['D', 'band'], F: ['E', 'band'] } as const;
const CERT_INNERS = { A: ['D', 'condensed'], B: ['B', 'condensed'], C: ['A', 'condensed'], D: ['C', 'normal'], E: ['C', 'condensed'], F: ['E', 'condensed'] } as const;
type CertDesign = keyof typeof CERT_OUTERS;
const CERT_DESIGNS = Object.keys(CERT_OUTERS) as CertDesign[];
const certDesignOf = (v: string | null) => CERT_DESIGNS.find((k) => k === v) ?? 'A';
// SCTR's certificate, outer A and inner A with inner C's sentence and language as they come, is the default.
const certDefaults = (o: { outer: CertDesign; inner: CertDesign; text: 'short' | 'none' | 'full'; certLang: string }) =>
  o.outer === 'A' && o.inner === 'A' && o.text === 'short' && o.certLang === 'en';
const certOpts = {
  // Podium certificates, or participation ones for every competitor (URL ck=part).
  kind: (query.get('ck') === 'part' ? 'part' : 'podium') as 'podium' | 'part',
  outer: certDesignOf(query.get('out')), inner: certDesignOf(query.get('in')), event: query.get('ev') ?? '',
  // Inner C's sentence and language.
  text: (['none', 'full'].includes(query.get('ct') ?? '') ? query.get('ct') : 'short') as 'short' | 'none' | 'full',
  certLang: ['tr-en', 'it-en', 'tr', 'it'].includes(query.get('cg') ?? '') ? query.get('cg')! : 'en',
  // Blank participation certificates after everyone's, to fill in by hand (URL cbl, their number).
  blanks: Math.min(MAX_BLANKS, Math.max(0, Math.floor(Number(query.get('cbl')) || 0))),
};
// The type of badges and certificates (URL fn=inter or fn=hanken), Archivo by default.
const FONTS = [['Archivo', ''], ['Inter', 'inter'], ['Hanken Grotesk', 'hanken']] as const;
type Font = (typeof FONTS)[number][0];
// The colour in place of SCTR red and an uploaded logo in place of SCTR's, on badges and certificates alike. The logo
// is kept in memory only, with its file so that a rebuilt view's file input still shows it. On a coloured band (the
// badge front, certificate A) the logo stays as it is, sits on white ('plate') or takes the band's type colour ('mono').
// The backdrop is SCTR's mark on every design, certificates D and E included, unless it is the uploaded logo or none
// (URL wm=none).
const brand = {
  accent: /^[0-9a-f]{6}$/i.test(query.get('cc') ?? '') ? `#${query.get('cc')!.toLowerCase()}` : SCTR_RED,
  logo: '',
  file: null as File | null,
  // The badge back's own logo, in place of the front's there.
  backLogo: '',
  backFile: null as File | null,
  onBand: '' as '' | 'plate' | 'mono',
  backdrop: (query.get('wm') === 'none' ? 'none' : 'sctr') as 'sctr' | 'logo' | 'none',
  font: (FONTS.find(([, k]) => k === query.get('fn'))?.[0] ?? 'Archivo') as Font,
};
// The designs measure Inter's and Hanken Grotesk's widths once the font is in, so a view or a print waits for it.
const fontIn = () => document.fonts.load(`800 10px "${brand.font === 'Archivo' ? 'Archivo' : brand.font + ' Variable'}"`, 'AaİıŞşĞğ');
if (brand.font !== 'Archivo') void fontIn().then(() => render());
// The certificate design's props for one certificate.
const certProps = (cert: Cert) => ({
  outer: CERT_OUTERS[certOpts.outer][0], inner: CERT_INNERS[certOpts.inner][0], cert,
  border: CERT_OUTERS[certOpts.outer][1], letters: CERT_INNERS[certOpts.inner][1], text: certOpts.text, lang: certOpts.certLang,
  accent: brand.accent, logo: brand.logo, logoOnBand: brand.onBand, watermark: brand.backdrop, font: brand.font,
});
let statusKey: { key: keyof typeof TEXT.tr; status?: string } | null = null;
const pageStyle = document.head.appendChild(document.createElement('style'));

function t(key: keyof typeof TEXT.tr) {
  return TEXT[lang][key] as string;
}

function setStatus(key: keyof typeof TEXT.tr | null, status?: string) {
  statusKey = key ? { key, status } : null;
  $('status').textContent = key ? fill(t(key), { status: status ?? '' }) : '';
}

let urlTimer = 0;
function syncUrl() {
  if (!wcif) return;
  const q = new URLSearchParams({ c: wcif.id });
  if (view === 'certificates') {
    q.set('v', 'certificates');
    if (certOpts.kind === 'part') q.set('ck', 'part');
    q.set('out', certOpts.outer);
    q.set('in', certOpts.inner);
    if (certOpts.event) q.set('ev', certOpts.event);
    if (certOpts.text !== 'short') q.set('ct', certOpts.text);
    if (certOpts.certLang !== 'en') q.set('cg', certOpts.certLang);
    if (certOpts.blanks) q.set('cbl', String(certOpts.blanks));
  }
  if (view === 'badges') {
    q.set('v', 'badges');
    q.set('d', badge.design);
    q.set('s', badge.size);
    q.set('o', badge.land ? 'l' : 'p');
    q.set('l', badge.lang);
    if (badge.times) q.set('t', '1');
    if (badge.startsOnly) q.set('ts', '1');
    if (badge.stages) q.set('st', '1');
    if (badge.stations) q.set('stn', '1');
    if (badge.rowsBy) q.set('bg', badge.rowsBy === 'all' ? 'a' : '1');
    if (badge.hideStaffOnly) q.set('hs', '1');
    if (badge.localNames) q.set('ln', '1');
    if (!badge.tasks) q.set('tk', '0');
    if (!badge.number) q.set('no', '0');
    if (!badge.qr) q.set('qr', '0');
    if (badge.qrLink) q.set('ql', badge.qrLink);
    if (badge.qrText) q.set('qt', badge.qrText);
    if (badge.split) q.set('tb', badge.split);
    if (badge.rowFill !== 'zebra') q.set('rf', badge.rowFill || 'none');
    if (badge.hole) q.set('h', '1');
    if (!badge.cuts) q.set('cut', '0');
    if (badge.cutPage) q.set('cutp', '1');
    if (badge.a4) q.set('a4', '1');
    if (badge.a6) q.set('a6', '1');
    if (badge.faces) q.set('pf', badge.faces);
    if (badge.corner) q.set('al', 'c');
    if (badge.margin) q.set('mg', String(badge.margin));
    if (badge.blanks) q.set('bl', String(badge.blanks));
    for (const x of badge.titles) q.append('ut', titleParam(x));
    if (STRIP_ROLES.some((k) => badge.roles[k] !== ROLE_COLORS[k])) q.set('rk', STRIP_ROLES.map((k) => badge.roles[k].slice(1)).join('-'));
  }
  if (view !== 'people' && brand.accent !== SCTR_RED) q.set('cc', brand.accent.slice(1));
  if (view !== 'people' && brand.backdrop === 'none') q.set('wm', 'none');
  if (view !== 'people' && brand.font !== 'Archivo') q.set('fn', FONTS.find(([f]) => f === brand.font)![1]);
  // Written once the options settle: a dragged colour picker changes them every frame, and browsers limit how often
  // the address may change (Chrome drops the excess, Safari throws).
  clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => history.replaceState(null, '', `?${q}`), 200);
}

// A colour picker fires on every move of the pointer; its view redraws at most once a frame.
function perFrame(f: () => void) {
  let id = 0;
  return () => { id ||= requestAnimationFrame(() => { id = 0; f(); }); };
}

// Static texts carry data-t attributes; everything else is rebuilt from the loaded WCIF.
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((n) => { n.textContent = t(n.dataset.t as keyof typeof TEXT.tr); });
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  if (statusKey) setStatus(statusKey.key, statusKey.status);
  render();
}

async function loadById(id: string) {
  if (!id.trim()) return;
  setStatus('loading');
  try {
    const [w, info] = await Promise.all([fetchPublicWcif(id), fetchCompetitionInfo(id)]);
    wcif = w;
    ({ scoretaking, city, resultsPosted } = info);
    previewAt = 0;
    certAt = 0;
    podiums = null;
    signPick = null;
    loadedAt = new Date();
    refreshFailed = false;
    setStatus(null);
    syncUrl();
  } catch (e) {
    const msg = (e as Error).message;
    if (msg === 'not-found') setStatus('notFound');
    else if (msg.startsWith('http-')) setStatus('httpError', msg.slice(5));
    else if (msg === 'not-wcif') setStatus('badFile');
    else setStatus('netError');
  }
  render();
}

const time = (d: Date) => d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

// Refresh, for every view: the WCIF and the competition's details anew, keeping the options and the preview's place.
// The podiums are read again too, from WCA Live or the posted results when the certificates are next shown.
let refreshing = false;
let refreshFailed = false;
async function refresh() {
  if (!wcif || refreshing) return;
  refreshing = true;
  render();
  try {
    const [w, info] = await Promise.all([fetchPublicWcif(wcif.id), fetchCompetitionInfo(wcif.id)]);
    wcif = w;
    ({ scoretaking, city, resultsPosted } = info);
    podiums = null;
    loadedAt = new Date();
    refreshFailed = false;
  } catch {
    refreshFailed = true;
  }
  refreshing = false;
  render();
}

async function loadFile(file: File) {
  try {
    wcif = parseWcif(await file.text());
    previewAt = 0;
    certAt = 0;
    podiums = null;
    signPick = null;
    loadedAt = new Date();
    refreshFailed = false;
    setStatus(null);
    ({ scoretaking, city, resultsPosted } = await fetchCompetitionInfo(wcif.id));
  } catch {
    setStatus('badFile');
  }
  render();
}

function render() {
  const out = $('out');
  out.replaceChildren();
  if (!wcif) {
    document.body.classList.remove('split');
    out.append(el('p', 'empty', t('empty')));
    return;
  }
  const w = wcif;
  const people = badgePeople(w);
  const head = el('div', 'comp');
  head.append(el('h2', '', w.name));
  head.append(el('p', 'meta', [
    w.schedule.startDate,
    fill(t('days'), { n: w.schedule.numberOfDays }),
    fill(t('people'), { n: people.length }),
    `WCIF ${w.formatVersion}`,
    fill(t('wcifAt'), { time: time(loadedAt) }),
  ].join(' · ')));
  const again = el('button', 'refresh-btn', t(refreshing ? 'refreshing' : 'refresh'));
  again.setAttribute('type', 'button');
  again.toggleAttribute('disabled', refreshing);
  again.addEventListener('click', refresh);
  head.querySelector('.meta')!.append(' ', again);
  if (refreshFailed) head.append(el('p', 'status', t('refreshError')));
  const views = el('div', 'views');
  const label = { people: 'viewPeople', badges: 'viewBadges', certificates: 'viewCertificates' } as const;
  for (const v of VIEWS) {
    const b = el('button', '', t(label[v]));
    b.setAttribute('type', 'button');
    b.setAttribute('aria-pressed', String(view === v));
    b.addEventListener('click', () => { view = v; syncUrl(); render(); });
    views.append(b);
  }
  document.body.classList.add('split');
  out.append(head, views, ...(view === 'people' ? peopleTable(w, people) : view === 'badges' ? badgeView(w, people) : certView(w)));
}

// Certificates for every place of each finished final, one at a time in the preview; the print button makes them
// all, or one event's. Below, every final with its state and top three. WCA Live competitions are read live from WCA
// Live (the WCIF trails it until the next sync); for the others the WCIF is current. Once the results are posted, the
// podiums come from them. The page's refresh reads them all again.
function certView(w: Wcif) {
  let cur = w;
  let certs: Cert[] = [];
  const meta = el('p', 'hint');
  const list = el('div', 'podiums');
  // The finals' states, which participation certificates do not need.
  const finals = section('finals', t('finals'), list);
  const go = el('button', 'go', t('print'));
  go.setAttribute('type', 'button');
  go.addEventListener('click', () => printCertificates(cur, certs));
  const notes = el('div', 'notes');
  const nav = el('div', 'nav');
  const preview = el('div', 'preview');
  Object.assign(preview.dataset, { w: '297', h: '210', ph: '520' });
  previewFit.disconnect();
  previewFit.observe(preview);
  previewFit.observe(notes);
  const pick = document.createElement('select');
  pick.id = 'preview-pick';
  const count = el('span', 'count');
  const events = document.createElement('select');
  const { delegates, organizers } = signers(w);
  // One person can be both; the organiser line then defaults to someone else when there is anyone.
  const signs = (signPick ??= { delegate: delegates[0] ?? '', organizer: organizers.find((n) => n !== delegates[0]) ?? organizers[0] ?? '', byEvent: {}, behalf: {} });
  // The organiser's line: theirs, or the name of whoever signs on their behalf, with whom they sign for.
  const organizerSign = (o: string): Sign => {
    const by = signs.behalf[o]?.trim();
    return by ? [by, `ON BEHALF OF ${o.toLocaleUpperCase('en')}`,
      certOpts.certLang.startsWith('it') ? `PER CONTO DI ${o.toLocaleUpperCase('it')}` : `${o.toLocaleUpperCase('tr')} ADINA`] : [o, 'ORGANIZER'];
  };
  const signsFor = (event: string): Sign[] => {
    const own = signs.byEvent[event] ?? {};
    return [[own.delegate ?? signs.delegate, 'WCA DELEGATE'], organizerSign(own.organizer ?? signs.organizer)];
  };
  const names = (people: string[]): [string, string][] => [...people.map((n): [string, string] => [n, n]), ['', '—']];
  const evName = (id: string) => EVENTS[id]?.[lang === 'tr' ? 1 : 2] ?? id;
  const preset = presetPick(() => { Object.assign(certOpts, { outer: 'A', inner: 'A', text: 'short', certLang: 'en' }); syncUrl(); render(); });
  const draw = async () => {
    preset.sync(certDefaults(certOpts));
    // In the competition's event order (WCA Live lists its podiums in its own).
    const order = cur.events.map((e) => e.id);
    const shown = [...(podiums?.list ?? podiumsFromWcif(cur))].sort((a, b) => order.indexOf(a.event) - order.indexOf(b.event));
    const source = { live: 'sourceLive', results: 'sourceResults', wcif: 'sourceWcif' } as const;
    meta.textContent = fill(t(source[podiums?.source ?? 'wcif']), { time: time(podiums?.at ?? loadedAt) })
      + (podiums?.note ? ' ' + t(podiums.note) : '');
    list.replaceChildren(...(shown.length ? shown.map(podiumCard) : [el('p', 'empty', t('noRounds'))]));
    await loadFlags();
    // Participation certificates go to every competitor; the event narrows them to those in it.
    const part = certOpts.kind === 'part';
    const args = [certComp(cur, city, certOpts.inner === 'C' && ['tr', 'it'].includes(certOpts.certLang) ? certOpts.certLang as 'tr' | 'it' : 'en'), signsFor(''),
      (c: string) => (flags?.[c] ? svgUri(flags[c]) : ''), (e: string) => ICON_URIS[e] ?? ''] as const;
    // Blank ones come after everyone's: participation ones only with all events shown, podium ones for every event
    // (or the one chosen), finished or not.
    const blanks = part ? Array.from({ length: certOpts.blanks }, () => blankParticipation(args[0], args[1]))
      : blankPodiums(cur, order.includes(certOpts.event) ? [certOpts.event] : order, certOpts.blanks, args[0], args[1], args[3]);
    const all = [...(part ? participations(cur, ...args) : certificates(shown, ...args)), ...blanks]
      .map((c) => (c.part ? c : { ...c, signs: signsFor(c.event) }));
    const inEvent = (c: Cert, e: string) => (part ? (c.events ?? []).some((x) => x.id === e) : c.event === e);
    const done = part ? cur.events.map((e) => e.id).filter((e) => all.some((c) => inEvent(c, e))) : cur.events.map((e) => e.id).filter((e) => all.some((c) => c.event === e));
    if (!done.includes(certOpts.event)) certOpts.event = '';
    syncUrl();
    events.replaceChildren(new Option(t('allEvents'), ''), ...done.map((e) => new Option(evName(e), e)));
    events.value = certOpts.event;
    certs = certOpts.event ? all.filter((c) => inEvent(c, certOpts.event)) : all;
    finals.hidden = part;
    byEventSec.hidden = part || done.length < 2;
    byEventBox.replaceChildren(el('span'), el('span', 'head', t('signDelegate')), el('span', 'head', t('signOrganizer')),
      ...done.flatMap(eventSigns));
    certBlankText.textContent = t(part ? 'certBlanks' : 'certBlanksPodium');
    notes.replaceChildren(
      el('p', 'out', certs.length ? fill(t('outCerts'), { n: certs.length }) : t(part ? 'noParts' : 'noCerts')),
      el('p', 'hint', t('printCerts')),
    );
    nav.hidden = !certs.length;
    go.toggleAttribute('disabled', !certs.length);
    if (!certs.length) {
      preview.replaceChildren();
      return;
    }
    certAt = Math.min(certAt, certs.length - 1);
    pick.replaceChildren(...certs.map((c, i) => new Option(c.part ? c.name || t('blankCert') : `${evName(c.event)} · ${c.place} · ${c.name || t('blankCert')}`, String(i))));
    pick.value = String(certAt);
    count.textContent = `${certAt + 1} / ${certs.length}`;
    const pair = el('div', 'pair');
    pair.append(renderDesign(certDesign, certProps(certs[certAt])));
    preview.replaceChildren(pair);
    fitPreview(preview);
  };
  const arrow = (text: string, label: string, step: number) =>
    stepButton(text, label, () => { certAt = (certAt + step + certs.length) % certs.length; draw(); });
  pick.addEventListener('change', () => { certAt = Number(pick.value); draw(); });
  const pickLabel = el('label', '', t('preview'));
  pickLabel.setAttribute('for', pick.id);
  const row = el('div', 'nav-row');
  row.append(arrow('‹', t('prevCert'), -1), pick, arrow('›', t('nextCert'), 1), count);
  nav.append(pickLabel, row);
  const evLabel = el('label');
  evLabel.append(el('span', '', t('certEvent')), events);
  events.addEventListener('change', () => { certOpts.event = events.value; certAt = 0; draw(); });
  const designs = CERT_DESIGNS.map((d): [string, string] => [d, d]);
  // Each event's signers, the ones above unless picked: every podium certificate prints in one go.
  const byEventBox = el('div', 'event-signs');
  // A row of the table: the event, then its delegate and organiser.
  const eventSigns = (e: string) => {
    const own = (signs.byEvent[e] ??= {});
    const pickOne = (label: string, people: string[], key: 'delegate' | 'organizer') => {
      const s = document.createElement('select');
      s.setAttribute('aria-label', `${evName(e)} · ${label}`);
      for (const [v, text] of [['*', t('signAbove')], ...names(people)]) s.append(new Option(text, v, false, v === (own[key] ?? '*')));
      s.addEventListener('change', () => {
        if (s.value === '*') delete own[key];
        else own[key] = s.value;
        draw();
      });
      return s;
    };
    return [el('span', 'event-name', evName(e)), pickOne(t('signDelegate'), delegates, 'delegate'), pickOne(t('signOrganizer'), organizers, 'organizer')];
  };
  // Someone signing on behalf of an organiser, for an organiser that is an organisation (a regional organisation,
  // say), which cannot sign itself.
  const behalfBox = el('div', 'sub-list');
  behalfBox.append(...organizers.map((o) => {
    const l = el('label');
    const i = document.createElement('input');
    Object.assign(i, { type: 'text', value: signs.behalf[o] ?? '', placeholder: t('signBehalfHint'), spellcheck: false });
    i.addEventListener('change', () => { signs.behalf[o] = i.value.trim(); draw(); });
    l.append(el('span', '', fill(t('signBehalfFor'), { name: o })), i);
    return l;
  }));
  // Both fold inside the signers' section.
  const byEventSec = section('signByEvent', t('signByEvent'), byEventBox);
  const behalfSec = section('signBehalf', t('signBehalf'), behalfBox);
  behalfSec.hidden = !organizers.length;
  // How many blank participation certificates to add after everyone's.
  const certBlanks = el('label');
  const certBlankInput = document.createElement('input');
  Object.assign(certBlankInput, { type: 'number', min: '0', max: String(MAX_BLANKS), value: String(certOpts.blanks) });
  certBlankInput.addEventListener('change', () => {
    certOpts.blanks = Math.min(MAX_BLANKS, Math.max(0, Math.floor(Number(certBlankInput.value)) || 0));
    certBlankInput.value = String(certOpts.blanks);
    draw();
  });
  const certBlankText = el('span', '', t('certBlanks'));
  certBlanks.append(certBlankText, certBlankInput);
  // The colour and the logo first, then the chosen designs' own options: B's frame when B is outside, C's capitals
  // and A's sentence and language when they are inside.
  const brandRow = brandFields(draw);
  const custom = el('div', 'opts');
  const customize = () => {
    custom.replaceChildren(...brandRow, ...[
      certOpts.inner === 'C' && select(t('certText'), [['short', t('textShort')], ['none', t('textNone')], ['full', t('textFull')]], certOpts.text,
        (v) => { certOpts.text = v as typeof certOpts.text; draw(); }),
      certOpts.inner === 'C' && select(t('certLang'), LANGS(), certOpts.certLang,
        (v) => { certOpts.certLang = v; draw(); }),
    ].filter((x): x is HTMLLabelElement => !!x));
  };
  customize();
  const layoutBox = splitLayout([
    section('cert', t('secCert'), preset.l, meta,
      select(t('certKind'), [['podium', t('kindPodium')], ['part', t('kindPart')]], certOpts.kind,
        (v) => { certOpts.kind = v === 'part' ? 'part' : 'podium'; certAt = 0; draw(); }),
      select(t('outer'), designs, certOpts.outer, (v) => { certOpts.outer = certDesignOf(v); customize(); draw(); }),
      select(t('inner'), designs, certOpts.inner, (v) => { certOpts.inner = certDesignOf(v); customize(); draw(); }),
      evLabel, certBlanks),
    section('signers', t('secSigners'),
      select(t('signDelegate'), names(delegates), signs.delegate, (v) => { signs.delegate = v; draw(); }),
      select(t('signOrganizer'), names(organizers), signs.organizer, (v) => { signs.organizer = v; draw(); }),
      byEventSec, behalfSec),
    section('certLook', t('secCertLook'), custom),
    finals,
  ], [stageBar(nav, go), preview, notes]);
  const update = async () => {
    const at = new Date();
    try {
      if (resultsPosted) {
        meta.textContent = t('loadingResults');
        podiums = { list: await fetchPostedPodiums(cur), source: 'results', at };
      } else {
        const live = await fetchLivePodiums(cur);
        podiums = live ? { list: live, source: 'live', at } : { list: podiumsFromWcif(cur), source: 'wcif', at: loadedAt, note: 'liveNotFound' };
      }
    } catch {
      podiums = { list: podiums?.list ?? podiumsFromWcif(cur), source: podiums?.source ?? 'wcif', at: podiums?.at ?? loadedAt, note: 'refreshError' };
    }
    draw();
  };
  draw();
  if ((resultsPosted || scoretaking === 'wca_live') && !podiums) update();
  return [layoutBox];
}

// A4 landscape, one certificate a page, edge to edge.
async function printCertificates(w: Wcif, certs: Cert[]) {
  if (!certs.length) return;
  pageStyle.textContent = '@page { size: 297mm 210mm; margin: 0; }';
  $('print').replaceChildren(...certs.map((c) =>
    page(297, 210, [[renderDesign(certDesign, certProps(c)), 0, 0]])));
  await document.fonts.load('800 10px Archivo', 'AaİıŞşĞğ');
  await fontIn();
  await document.fonts.ready;
  await imagesIn($('print'));
  // The title becomes the PDF's file name.
  const title = document.title;
  document.title = [w.id, lang === 'tr' ? 'derece-belgeleri' : 'certificates', certOpts.outer + certOpts.inner, certOpts.event].filter(Boolean).join('-');
  window.print();
  document.title = title;
}

function podiumCard(p: Podium) {
  const card = el('section', `podium state-${p.state}`);
  const ev = EVENTS[p.event];
  const h = el('h3');
  h.append(el('span', '', ev ? ev[lang === 'tr' ? 1 : 2] : p.event), el('span', 'state', t(p.state === 'done' ? 'stateDone' : p.state === 'running' ? 'stateRunning' : 'stateWaiting')));
  card.append(h, el('p', 'round', fill(t('finalRound'), { n: p.round })));
  if (p.places.length) {
    const ol = el('ol', 'places');
    for (const x of p.places) {
      const { value, kind } = decidingResult(p.format, x);
      const li = el('li');
      li.append(
        el('span', 'place', String(x.place)),
        el('span', 'who', x.name),
        el('span', 'result', `${formatResult(value, p.event, kind !== 'single')} ${t(kind === 'single' ? 'kindSingle' : kind === 'mean' ? 'kindMean' : 'kindAverage')}`),
        el('span', 'country', countryName(x.country, lang)),
      );
      ol.append(li);
    }
    card.append(ol);
  }
  return card;
}

function peopleTable(w: Wcif, people: Person[]) {
  const activities = indexActivities(w);
  const table = el('table');
  const thead = el('thead');
  const hr = el('tr');
  for (const k of ['colNo', 'colName', 'colWcaId', 'colCountry', 'colRole', 'colGroups'] as const) hr.append(el('th', '', t(k)));
  thead.append(hr);
  const tbody = el('tbody');
  const li = lang === 'tr' ? 1 : 2;
  const used = new Set<Task>();
  for (const p of people) {
    const tr = el('tr');
    tr.append(el('td', 'num', p.registrantId == null ? '–' : String(p.registrantId)));
    tr.append(el('td', 'name', p.name));
    tr.append(el('td', 'mono', p.wcaId ?? t('newcomer')));
    tr.append(el('td', '', countryName(p.countryIso2, lang)));
    const role = roleOf(p);
    tr.append(el('td', `role role-${role}`, TEXT[lang].roles[role]));
    const cell = el('td', 'groups');
    const rows = scheduleOf(p, activities);
    if (!rows.length) cell.append(el('span', 'none', t('noGroups')));
    for (const r of rows) {
      const ev = EVENTS[r.event];
      const chip = el('span', 'chip');
      chip.title = ev ? ev[li] : r.event;
      const parts = [`${ev ? ev[0] : r.event}${r.round ? ' R' + r.round : ''}`];
      if (r.group != null) parts.push(fill(t('group'), { n: r.group }) + (r.station != null ? ' ' + fill(t('station'), { n: r.station }) : ''));
      for (const [task, groups] of Object.entries(r.tasks) as [Task, number[]][]) {
        parts.push(`${TASK_LETTER[task]} ${groupList(groups)}`);
        used.add(task);
      }
      chip.textContent = parts.join(' · ');
      cell.append(chip);
    }
    tr.append(cell);
    tbody.append(tr);
  }
  table.append(thead, tbody);
  const wrap = el('div', 'table-wrap');
  wrap.append(table);
  // The task letters this competition uses, in the letters' fixed order.
  const tasks = (Object.keys(TASK_LETTER) as Task[]).filter((k) => used.has(k));
  if (!tasks.length) return [wrap];
  return [wrap, el('p', 'hint', `${t('taskLegend')}: ${tasks.map((k) => `${TASK_LETTER[k]} ${TEXT[lang].tasks[k]}`).join(' · ')}`)];
}

// The organiser's own link when it fits the badge's QR, else the live-results link, or the competition page when that
// link is too long.
function qrOf(w: Wcif) {
  const own = badge.qrLink;
  for (const url of [...(own ? [own] : []), liveUrl(w.id, scoretaking), liveUrl(w.id, null)]) {
    try {
      return { url, path: qrPath(url), own: !!own && url === own };
    } catch { /* too long; the competition page always fits */ }
  }
  throw new Error('qr');
}

// The preview shows a badge pair, or one certificate, in a box of fixed height whatever its size (data-w and data-h
// in mm, data-ph the height in px): a pair side by side, or stacked on narrow screens. Prints are real size; this is
// only the on-screen scale.
const PREVIEW_H = 420;
const previewFit = new ResizeObserver((entries) => entries.forEach((e) => {
  const preview = e.target.closest('.stage')?.querySelector<HTMLElement>('.preview');
  if (preview) fitPreview(preview);
}));
// On a page that fits the window (body.split), the preview is no taller than its column leaves it under the picker,
// with room for the print button below.
addEventListener('resize', () => document.querySelectorAll<HTMLElement>('.preview').forEach(fitPreview));
function fitPreview(preview: HTMLElement) {
  const pair = preview.firstElementChild as HTMLElement | null;
  if (!pair) return;
  const w = Number(preview.dataset.w);
  const h = Number(preview.dataset.h);
  const n = pair.childElementCount;
  const avail = preview.clientWidth;
  const stack = n > 1 && avail < 600;
  const gap = 10;
  const across = stack ? w * PX : n * w * PX + (n - 1) * gap;
  const stage = preview.closest<HTMLElement>('.stage');
  let ph = Number(preview.dataset.ph) || PREVIEW_H;
  if (stage && getComputedStyle(stage).overflowY === 'auto') {
    const gap = parseFloat(getComputedStyle(stage).rowGap) || 0;
    let tail = preview.offsetHeight - pair.getBoundingClientRect().height + 2;
    for (let s = preview.nextElementSibling as HTMLElement | null; s; s = s.nextElementSibling as HTMLElement | null) {
      if (!s.hidden) tail += s.offsetHeight + gap;
    }
    ph = Math.max(200, Math.min(ph, stage.getBoundingClientRect().bottom - preview.getBoundingClientRect().top - tail));
  }
  pair.classList.toggle('stack', stack);
  pair.style.zoom = String(Math.min(ph / (h * PX), avail / across));
}

// The badge and certificate settings in sections that fold, the ones open kept across redraws: to begin with the
// badge's card and back and the certificate's own.
const openSections = new Set(['card', 'back', 'cert']);
function section(key: string, title: string, ...items: HTMLElement[]) {
  const d = el('details', 'sec') as HTMLDetailsElement;
  d.open = openSections.has(key);
  d.addEventListener('toggle', () => { if (d.open) openSections.add(key); else openSections.delete(key); });
  const body = el('div', 'sec-body');
  body.append(...items);
  d.append(el('summary', '', title), body);
  return d;
}

// The preview's picker with the print button at its right, above the preview.
function stageBar(nav: HTMLElement, go: HTMLElement) {
  const bar = el('div', 'stage-bar');
  bar.append(nav, go);
  return bar;
}

// Settings on the left, the preview on the right with the picker and print button over it and the notes under it; on wide screens the page
// fits the window and each side scrolls on its own, on narrow ones the preview comes first.
function splitLayout(settings: HTMLElement[], stage: HTMLElement[]) {
  const left = el('div', 'settings');
  left.append(...settings);
  const right = el('div', 'stage');
  right.append(...stage);
  const box = el('div', 'split-layout');
  box.append(left, right);
  return box;
}

function cardSize() {
  const [a, b] = SIZES[badge.size];
  return badge.land ? { w: b, h: a } : { w: a, h: b };
}

// Front and back of every person's badge.
// Front and back of every person's badge, then of the blank ones.
function cards(w: Wcif, people: Person[], blanks = 0): HTMLElement[][] {
  const activities = indexActivities(w);
  const shared = {
    ...cardSize(), lang: badge.lang, comp: badgeComp(w, badge.lang), icons: ICON_URIS,
    qr: badge.qr ? qrOf(w).path : false, qrCaption: badge.qrText, tasks: badge.tasks, number: badge.number, split: badge.split, hole: badge.hole,
    accent: brand.accent, logo: brand.logo, logoOnBand: brand.onBand, watermark: brand.backdrop, backLogo: brand.backLogo, roles: badge.roles, rowFill: badge.rowFill, font: brand.font,
  };
  // Stage-tinted rows need the stages even when their dots are not asked for.
  const options = { times: badge.times, startsOnly: badge.startsOnly, stages: badge.stages || badge.rowFill === 'stage', stations: badge.stations, hideStaffOnly: badge.hideStaffOnly, localNames: badge.localNames, byGroup: badge.rowsBy === 'group', allGroups: badge.rowsBy === 'all', tasks: badge.tasks };
  return people.map((p) => {
    const flag = flags?.[p.countryIso2];
    const title = badge.titles.find((x) => x.en.trim() && x.ids.includes(p.wcaUserId));
    const person = badgePerson(p, w, activities, badge.lang, flag ? svgUri(flag) : '', options);
    const props = { ...shared, person: title ? { ...person, title: { en: title.en, tr: title.tr, bg: title.color } } : person };
    return (['front', 'back'] as const).map((face) => renderDesign(DESIGNS[badge.design], { ...props, face }));
  }).concat(Array.from({ length: blanks }, () => {
    const props = { ...shared, person: blankBadgePerson(w, activities, options) };
    return (['front', 'back'] as const).map((face) => renderDesign(DESIGNS[badge.design], { ...props, face }));
  }));
}

function select(label: string, options: [string, string][], value: string, set: (v: string) => void) {
  const l = el('label');
  const s = document.createElement('select');
  for (const [v, text] of options) s.append(new Option(text, v, false, v === value));
  s.addEventListener('change', () => set(s.value));
  l.append(el('span', '', label), s);
  return l;
}

// The languages badges and certificate C print in.
const LANGS = (): [string, string][] => [['en', t('cardEn')], ['tr-en', t('cardTrEn')], ['it-en', t('cardItEn')], ['tr', t('cardTr')], ['it', t('cardIt')]];

// The preset picker: SCTR, or Custom once the options leave it; picking SCTR puts its options back.
function presetPick(apply: () => void) {
  const l = select(t('preset'), [['sctr', t('presetSctr')], ['', t('presetCustom')]], 'sctr', (v) => { if (v === 'sctr') apply(); });
  return { l, sync: (on: boolean) => { l.querySelector('select')!.value = on ? 'sctr' : ''; } };
}

function checkbox(label: string, checked: boolean, set: (v: boolean) => void) {
  const l = el('label', 'check');
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.checked = checked;
  c.addEventListener('change', () => set(c.checked));
  l.append(c, el('span', '', label));
  return l;
}

// A small square button (‹ › ↺ ×), its label read out and shown as a tooltip.
function stepButton(text: string, label: string, click: () => void) {
  const b = el('button', 'step', text);
  b.setAttribute('type', 'button');
  b.setAttribute('aria-label', label);
  b.title = label;
  b.addEventListener('click', click);
  return b;
}

// The colour and the logo, each with a way back to SCTR's; redraw is the view's own. Badges (back) take a second logo
// for their back, which shows the front's until one is chosen.
function brandFields(redraw: () => void, back = false) {
  const colorPick = document.createElement('input');
  colorPick.type = 'color';
  colorPick.value = brand.accent;
  const soon = perFrame(redraw);
  const setColor = (v: string) => {
    brand.accent = colorPick.value = v;
    uncolor.hidden = v === SCTR_RED;
    soon();
  };
  const uncolor = stepButton('↺', t('colorReset'), () => setColor(SCTR_RED));
  uncolor.hidden = brand.accent === SCTR_RED;
  colorPick.addEventListener('input', () => setColor(colorPick.value));
  const onBand = select(t('logoBand'), [['', t('logoAsIs')], ['plate', t('logoPlate')], ['mono', t('logoMono')]], brand.onBand,
    (v) => { brand.onBand = v as typeof brand.onBand; redraw(); });
  const backdrop = select(t('backdrop'), [['sctr', 'SCTR'], ['logo', t('backdropLogo')], ['none', t('backdropNone')]],
    brand.backdrop, (v) => { brand.backdrop = v as typeof brand.backdrop; redraw(); });
  const backdropPick = backdrop.querySelector('select')!;
  const show = () => {
    onBand.hidden = !brand.logo;
    // The uploaded logo can be the backdrop only while there is one.
    backdropPick.options[1].disabled = !brand.logo;
    if (!brand.logo && brand.backdrop === 'logo') brand.backdrop = backdropPick.value = 'sctr';
  };
  const field = (label: string, ...items: HTMLElement[]) => {
    const l = el('label');
    const row = el('div', 'pick');
    row.append(...items);
    l.append(el('span', '', label), row);
    return l;
  };
  // A logo's file input and its remove button. The file is kept so that a rebuilt view's input still shows it.
  const logoField = (label: string, url: 'logo' | 'backLogo', file: 'file' | 'backFile') => {
    const pick = document.createElement('input');
    pick.type = 'file';
    pick.accept = 'image/*';
    const un = stepButton('×', t('logoRemove'), () => set(null));
    const sync = () => {
      const files = new DataTransfer();
      if (brand[file]) files.items.add(brand[file]!);
      pick.files = files.files;
      un.hidden = !brand[url];
    };
    const set = (f: File | null) => {
      if (brand[url]) URL.revokeObjectURL(brand[url]);
      brand[file] = f?.type.startsWith('image/') ? f : null;
      brand[url] = brand[file] ? URL.createObjectURL(brand[file]!) : '';
      sync();
      show();
      redraw();
    };
    pick.addEventListener('change', () => set(pick.files?.[0] ?? null));
    sync();
    return field(label, pick, un);
  };
  show();
  const font = select(t('font'), FONTS.map(([f]) => [f, f]), brand.font,
    (v) => { brand.font = v as Font; void fontIn().then(redraw); });
  return [font, field(t('color'), colorPick, uncolor), ...(back ? [logoField(t('logoFront'), 'logo', 'file'), onBand, logoField(t('logoBack'), 'backLogo', 'backFile')] : [logoField(t('logo'), 'logo', 'file'), onBand]), backdrop];
}

// The flags and an uploaded logo are images; a print waits for them.
const imagesIn = (root: HTMLElement) => Promise.all(Array.from(root.querySelectorAll('img'), (i) => i.decode().catch(() => {})));

// One person's badge at a time; the print button makes everyone's pages.
function badgeView(w: Wcif, people: Person[]) {
  const notes = el('div', 'notes');
  const nav = el('div', 'nav');
  const preview = el('div', 'preview');
  previewFit.disconnect();
  previewFit.observe(preview);
  previewFit.observe(notes);
  const pick = document.createElement('select');
  pick.id = 'preview-pick';
  people.forEach((p, i) => pick.append(new Option(p.registrantId == null ? p.name : `${p.registrantId} · ${p.name}`, String(i))));
  const blankOption = new Option(t('blankBadge'), String(people.length));
  pick.append(blankOption);
  const count = el('span', 'count');
  const preset = presetPick(() => { Object.assign(badge, badgeFrom(new URLSearchParams())); syncUrl(); render(); });
  const draw = async () => {
    syncUrl();
    preset.sync(JSON.stringify(badge) === JSON.stringify(badgeFrom(new URLSearchParams())));
    const { w: cw, h: ch } = cardSize();
    Object.assign(preview.dataset, { w: String(cw), h: String(ch) });
    const grid = layout();
    // Everyone's badges and the blank ones; the preview shows one blank after the people.
    const n = people.length + badge.blanks;
    const shown = people.length + (badge.blanks ? 1 : 0);
    const sheetCount = Math.ceil(n / (grid.cols * grid.rows));
    // The papers the size allows: the print shop's cards (not for A6 and A7, always on sheets), A4 sheets, A6 pages.
    const papers: [string, string][] = [
      ...(homeSize() ? [] : [['', t('paperShop')] as [string, string]]),
      ...(homeSize() || fitsA4() ? [['a4', t('onA4')] as [string, string]] : []),
      ...(a6Page() ? [['a6', t('paperA6')] as [string, string]] : []),
    ];
    paperPick.replaceChildren(...papers.map(([v, x]) => new Option(x, v)));
    paperPick.value = onA6() ? 'a6' : onSheets() ? 'a4' : '';
    paperBox.hidden = papers.length < 2;
    alignBox.hidden = marginField.hidden = onA6();
    cutsBox.hidden = !onSheets() && !onA6();
    cutPageBox.hidden = badge.corner || onA6();
    notes.replaceChildren(
      el('p', 'out', onA6() ? fill(t('outA6'), { n, pages: n * (badge.faces ? 1 : 2) }) : onSheets()
        ? fill(t('outSheets'), { n, pages: sheetCount }) + (cutPageOn() ? t('outCutPage') : '')
        : fill(t('outShop'), { n, pages: n * (badge.faces ? 1 : 2), w: (cw + 2 * BLEED).toLocaleString(lang), h: (ch + 2 * BLEED).toLocaleString(lang) })),
      el('p', 'hint', t(onA6() ? 'printA6' : onSheets() ? 'printSheets' : 'printShop')),
    );
    if (onSheets() && cutPageOn()) notes.append(el('p', 'hint', fill(t('printCutPage'), { pages: sheetCount })));
    if (onSheets() && badge.margin && !sheetMargin()) notes.append(el('p', 'hint', fill(t('marginTooBig'), { mm: badge.margin })));
    // Every group of a competition is many rows: on the smaller cards their text is too small to read in print.
    if (badge.rowsBy === 'all' && !['11x15', 'A6'].includes(badge.size)) notes.append(el('p', 'hint warn', t('allGroupsSmall')));
    if (badge.qr) {
      const q = qrOf(w);
      notes.append(el('p', 'hint', fill(t('qrNote'), { url: q.url })
        + (badge.qrLink && !q.own ? ' ' + t('qrTooLong') : !q.own && scoretaking === 'wca_live' ? ' ' + t('qrWcaLive') : '')));
    }
    blankOption.hidden = !badge.blanks;
    if (!shown) return;
    previewAt = Math.min(previewAt, shown - 1);
    pick.value = String(previewAt);
    count.textContent = `${previewAt + 1} / ${shown}`;
    await loadFlags();
    const pair = el('div', 'pair');
    pair.append(...(previewAt < people.length ? cards(w, [people[previewAt]]) : cards(w, [], 1))[0]);
    preview.replaceChildren(pair);
    fitPreview(preview);
  };
  const arrow = (text: string, label: string, step: number) =>
    stepButton(text, label, () => { const k = people.length + (badge.blanks ? 1 : 0); previewAt = (previewAt + step + k) % k; draw(); });
  pick.addEventListener('change', () => { previewAt = Number(pick.value); draw(); });
  if (people.length || badge.blanks) {
    const label = el('label', '', t('preview'));
    label.setAttribute('for', pick.id);
    const row = el('div', 'nav-row');
    row.append(arrow('‹', t('prev'), -1), pick, arrow('›', t('next'), 1), count);
    nav.append(label, row);
  }
  // How many blank badges to add after everyone's.
  const blankCount = el('label');
  const blankInput = document.createElement('input');
  blankInput.type = 'number';
  blankInput.min = '0';
  blankInput.max = String(MAX_BLANKS);
  blankInput.value = String(badge.blanks);
  blankInput.addEventListener('change', () => {
    badge.blanks = Math.min(MAX_BLANKS, Math.max(0, Math.floor(Number(blankInput.value)) || 0));
    blankInput.value = String(badge.blanks);
    draw();
  });
  blankCount.append(el('span', '', t('blanks')), blankInput);
  // Row fills: a stage tint only where there is more than one stage. A back listing every group tints the person's rows
  // itself (with the stage colour when the tint is asked for), so it has no zebra, and the choice goes when nothing is
  // left to choose.
  const fillSelect = () => {
    const all = badge.rowsBy === 'all';
    if (all && badge.rowFill === 'zebra') badge.rowFill = '';
    const options: [string, string][] = [['', t('fillNone')], ...(all ? [] : [['zebra', t('fillZebra')] as [string, string]]),
      ...(multiStage(w) ? [['stage', t('fillStage')] as [string, string]] : [])];
    const l = select(t('rowFill'), options, badge.rowFill, (v) => { badge.rowFill = v as typeof badge.rowFill; draw(); });
    l.hidden = options.length < 2;
    return l;
  };
  let fillPick = fillSelect();
  const cardFields = [
    select(t('design'), Object.keys(DESIGNS).map((k) => [k, k]), badge.design, (v) => { badge.design = v as keyof typeof DESIGNS; draw(); }),
    select(t('size'), Object.keys(SIZES).map((k) => [k, sizeLabel(k)]), badge.size, (v) => { badge.size = v; draw(); }),
    select(t('orientation'), [['p', t('portrait')], ['l', t('landscape')]], badge.land ? 'l' : 'p', (v) => { badge.land = v === 'l'; draw(); }),
    select(t('cardLang'), LANGS(), badge.lang, (v) => { badge.lang = v as BadgeLang; draw(); }),
  ];
  const backFields = [
    select(t('rowsBy'), [['', t('rowsRound')], ['group', t('rowsGroup')], ['all', t('rowsAll')]], badge.rowsBy, (v) => {
      badge.rowsBy = v as typeof badge.rowsBy;
      const next = fillSelect();
      fillPick.replaceWith(next);
      fillPick = next;
      draw();
    }),
    select(t('backTable'), [['', t('tableAuto')], ['one', t('tableOne')], ['two', t('tableTwo')]], badge.split,
      (v) => { badge.split = v as typeof badge.split; draw(); }),
    fillPick,
  ];
  // Badgifier's options, by face; stages only when the competition uses more than one. The QR's own link and caption
  // come next when the QR is on.
  const flag = (k: BadgeFlag, label: string, after?: (v: boolean) => void) =>
    checkbox(t(label as keyof typeof TEXT.tr), badge[k], (v) => { badge[k] = v; after?.(v); draw(); });
  const box = (title: string, ...items: HTMLElement[]) => {
    const f = el('fieldset');
    f.append(el('legend', '', title), ...items);
    return f;
  };
  const text = (label: string, value: string, placeholder: string, set: (v: string) => void) => {
    const l = el('label');
    const i = document.createElement('input');
    i.type = 'text';
    i.value = value;
    i.placeholder = placeholder;
    i.spellcheck = false;
    i.addEventListener('change', () => { set(i.value.trim()); draw(); });
    l.append(el('span', '', label), i);
    return l;
  };
  // Each role's strip colour, with a way back to the design's.
  const soon = perFrame(draw);
  const swatches = STRIP_ROLES.map((k) => {
    const i = document.createElement('input');
    i.type = 'color';
    i.value = badge.roles[k];
    i.addEventListener('input', () => { badge.roles[k] = i.value; showReset(); soon(); });
    const l = el('label', 'swatch');
    l.append(i, el('span', '', TEXT[lang].roles[k]));
    return { k, i, l };
  });
  const rolesReset = stepButton('↺', t('rolesReset'), () => {
    swatches.forEach(({ k, i }) => { badge.roles[k] = i.value = ROLE_COLORS[k]; });
    showReset();
    draw();
  });
  const showReset = () => { rolesReset.hidden = STRIP_ROLES.every((k) => badge.roles[k] === ROLE_COLORS[k]); };
  showReset();
  const qrFields = el('div', 'qr-fields');
  qrFields.hidden = !badge.qr;
  qrFields.append(
    text(t('qrLink'), badge.qrLink, liveUrl(w.id, scoretaking), (v) => { badge.qrLink = v; }),
    text(t('qrText'), badge.qrText, t('qrTextHint'), (v) => { badge.qrText = v; }),
  );
  // The starts alone, under the times and only with them.
  const starts = flag('startsOnly', 'startsOnly');
  starts.classList.add('sub');
  starts.hidden = !badge.times;
  // Whether the other sizes go on A4 sheets, and the sheet's cut lines, shown only for the sizes printed on sheets.
  const paperBox = select(t('paper'), [], '', (v) => { badge.a4 = v === 'a4'; badge.a6 = v === 'a6'; draw(); });
  const paperPick = paperBox.querySelector('select')!;
  // The margin: a number field with the usual values offered (0 for borderless printing).
  const marginField = el('label');
  const marginInput = document.createElement('input');
  Object.assign(marginInput, { type: 'number', min: '0', max: '20', step: '0.5', value: String(badge.margin), title: t('marginNone') });
  const marginList = document.createElement('datalist');
  marginList.id = 'sheet-margins';
  marginList.append(...MARGINS.map((m) => new Option(m === '0' ? t('marginNone') : `${m} mm`, m)));
  marginInput.setAttribute('list', marginList.id);
  marginInput.addEventListener('change', () => { badge.margin = marginOf(marginInput.value); marginInput.value = String(badge.margin); draw(); });
  marginField.append(el('span', '', `${t('margin')} (mm)`), marginInput, marginList);
  const cutsBox = el('div');
  // The cut-line page needs lines symmetric about the sheet's middle, which the corner's are not.
  const cutPageBox = flag('cutPage', 'cutPage');
  const alignBox = select(t('align'), [['', t('alignCentre')], ['c', t('alignCorner')]], badge.corner ? 'c' : '', (v) => { badge.corner = v === 'c'; draw(); });
  cutsBox.append(
    alignBox,
    marginField,
    flag('cuts', 'showCuts'), cutPageBox,
  );
  const facesPick = select(t('printFaces'), [['', t('facesBoth')], ['front', t('facesFront')], ['back', t('facesBack')]], badge.faces,
    (v) => { badge.faces = v as typeof badge.faces; draw(); });
  const sheetBox = section('sheet', t('sheet'), facesPick, paperBox, cutsBox);
  // Titles of the organisers' own: the words in English and Turkish, a colour, and the people, found by name. Adding
  // someone shows their badge; WCIF photographers (staff-photo) can be added in one go.
  const titles = el('fieldset', 'titles');
  const names = document.createElement('datalist');
  names.id = 'title-people';
  const nameOf = (p: Person) => (p.registrantId == null ? p.name : `${p.registrantId} · ${p.name}`);
  names.append(...people.map((p) => new Option(nameOf(p))));
  const photographers = people.filter((p) => (p.assignments ?? []).some((a) => a.assignmentCode === 'staff-photo'));
  const showTitles = () => {
    const add = el('button', 'go', t('titleAdd'));
    add.setAttribute('type', 'button');
    add.addEventListener('click', () => {
      badge.titles.push({ en: 'PHOTOGRAPHER', tr: 'FOTOĞRAFÇI', color: '#7c3aed', ids: [] });
      showTitles();
      draw();
    });
    titles.replaceChildren(el('legend', '', t('titles')), names, ...badge.titles.map(titleRow), add);
  };
  const titleRow = (x: BadgeTitle) => {
    const row = el('div', 'title-row');
    const words = (label: string, value: string, set: (v: string) => void) => {
      const l = el('label');
      const i = document.createElement('input');
      i.type = 'text';
      i.value = value;
      i.spellcheck = false;
      i.addEventListener('input', () => { set(i.value.replace(/~/g, '')); soon(); });
      l.append(el('span', '', label), i);
      return l;
    };
    const color = document.createElement('input');
    color.type = 'color';
    color.value = x.color;
    color.addEventListener('input', () => { x.color = color.value; soon(); });
    const colorLabel = el('label');
    colorLabel.append(el('span', '', t('color')), color);
    const who = document.createElement('input');
    who.type = 'text';
    who.setAttribute('list', names.id);
    who.placeholder = t('titleWho');
    who.addEventListener('change', () => {
      const p = people.find((q) => nameOf(q) === who.value.trim() || q.name === who.value.trim());
      if (!p) return;
      if (!x.ids.includes(p.wcaUserId)) x.ids.push(p.wcaUserId);
      previewAt = people.indexOf(p);
      showTitles();
      draw();
    });
    const whoLabel = el('label');
    whoLabel.append(el('span', '', t('titlePeople')), who);
    const missing = photographers.filter((p) => !x.ids.includes(p.wcaUserId));
    const photo = el('button', 'go', fill(t('titlePhotographers'), { n: missing.length }));
    photo.setAttribute('type', 'button');
    photo.hidden = !missing.length;
    photo.addEventListener('click', () => { x.ids.push(...missing.map((p) => p.wcaUserId)); showTitles(); draw(); });
    const remove = stepButton('×', t('titleRemove'), () => { badge.titles = badge.titles.filter((y) => y !== x); showTitles(); draw(); });
    const chips = el('div', 'chips');
    for (const id of x.ids) {
      const p = people.find((q) => q.wcaUserId === id);
      if (!p) continue;
      const chip = el('span', 'chip', p.name);
      chip.append(stepButton('×', t('titleUnassign'), () => { x.ids = x.ids.filter((y) => y !== id); showTitles(); draw(); }));
      chips.append(chip);
    }
    row.append(words(t('titleEn'), x.en, (v) => { x.en = v; }), words(t('titleTr'), x.tr, (v) => { x.tr = v; }), colorLabel, whoLabel, photo, remove, chips);
    return row;
  };
  showTitles();
  const go = el('button', 'go', t('print'));
  go.setAttribute('type', 'button');
  go.addEventListener('click', () => printBadges(w, people));
  const layoutBox = splitLayout([
    section('card', t('card'), preset.l, ...cardFields, flag('hole', 'showHole'), blankCount),
    section('front', t('faceFront'), flag('number', 'showNumber'), flag('localNames', 'showLocal')),
    section('back', t('faceBack'), ...backFields, flag('times', 'showTimes', (v) => { starts.hidden = !v; }), starts,
      ...(multiStage(w) ? [flag('stages', 'showStages')] : []), flag('stations', 'showStations'), flag('tasks', 'showTasks'),
      flag('hideStaffOnly', 'hideStaffOnly'), flag('qr', 'showQr', (v) => { qrFields.hidden = !v; }), qrFields),
    section('look', t('look'), ...brandFields(draw, true), box(t('roleStrips'), ...swatches.map((s) => s.l), rolesReset), titles),
    sheetBox,
  ], [stageBar(nav, go), preview, notes]);
  draw();
  return [layoutBox];
}

// A6 and A7 go on A4 sheets to print at home; the other sizes go to the print shop as single cards with bleed, or
// on A4 sheets too when asked and a pair fits on one (9 × 12 cm: two to a sheet).
const homeSize = () => badge.size === 'A6' || badge.size === 'A7';
const fitsA4 = () => { const { w, h } = cardSize(); const g = sheetGrid(w, h); return g.cols * g.rows > 0; };
// The A6 page a card fits on, upright or on its side, the card's own way first; none for the larger sizes.
const a6Page = (): [number, number] | null => { const { w, h } = cardSize(); return w <= 105 && h <= 148 ? [105, 148] : w <= 148 && h <= 105 ? [148, 105] : null; };
const onA6 = () => badge.a6 && !!a6Page();
const onSheets = () => !onA6() && (homeSize() || (badge.a4 && fitsA4()));
// The faces printed (badge.faces) of a person's pair.
const facesOf = ([front, back]: HTMLElement[]) => (badge.faces === 'front' ? [front] : badge.faces === 'back' ? [back] : [front, back]);
// A dashed cut line across a page, at mm from its left (cut-v) or top (cut-h).
const cutLine = (cls: 'cut-v' | 'cut-h', mm: number) => {
  const d = el('div', `cut ${cls}`);
  d.style[cls === 'cut-v' ? 'left' : 'top'] = `${mm}mm`;
  return d;
};
const cutPageOn = () => badge.cutPage && !badge.corner;
// The margin asked for, or none when a pair would not fit inside it.
const sheetMargin = () => { const { w, h } = cardSize(); const g = sheetGrid(w, h, badge.margin); return g.cols * g.rows > 0 ? badge.margin : 0; };
const layout = () => { const { w, h } = cardSize(); return sheetLayout(w, h, { margin: sheetMargin(), corner: badge.corner }); };

async function printBadges(w: Wcif, people: Person[]) {
  const { w: cw, h: ch } = cardSize();
  await loadFlags();
  const faces = cards(w, people, badge.blanks);
  const pages = onA6() ? a6Pages(faces, cw, ch) : onSheets() ? sheets(faces, cw) : shopPages(faces.flatMap(facesOf), cw, ch);
  $('print').replaceChildren(...pages);
  // The bleed is measured, so Archivo (both subsets) and the chosen type must be in before the layout is read.
  await document.fonts.load('800 10px Archivo', 'AaİıŞşĞğ');
  await fontIn();
  await document.fonts.ready;
  await imagesIn($('print'));
  if (!onSheets()) for (const page of pages) addBleed(page, cw, ch);
  // The title becomes the PDF's file name.
  const title = document.title;
  document.title = [w.id, lang === 'tr' ? 'yaka-kartlari' : 'badges', badge.design, badge.size].join('-');
  window.print();
  document.title = title;
}

function page(width: number, height: number, cards: [HTMLElement, number, number][]) {
  const p = el('div', 'page');
  p.style.width = `${width}mm`;
  p.style.height = `${height}mm`;
  for (const [card, x, y] of cards) {
    const wrap = el('div', 'card');
    wrap.style.left = `${x}mm`;
    wrap.style.top = `${y}mm`;
    wrap.append(card);
    p.append(wrap);
  }
  return p;
}

// Print shop: one page per face at trim size plus bleed.
function shopPages(cards: HTMLElement[], cw: number, ch: number) {
  pageStyle.textContent = `@page { size: ${cw + 2 * BLEED}mm ${ch + 2 * BLEED}mm; margin: 0; }`;
  return cards.map((card) => page(cw + 2 * BLEED, ch + 2 * BLEED, [[card, BLEED, BLEED]]));
}

// A4 sheets, as in Badgifier: each person's back and front side by side at real size, edge to edge, on whichever
// A4 orientation holds more people, centred or in the corner, inside the margin (sheetLayout). Cut along the dashed
// lines, then fold each piece in the middle. The lines may be left off the sheets, and with the pairs centred a last
// page of the lines alone added, to print on the sheets' backs: they are symmetric about the sheet's middle, so they
// meet the fronts' whichever end of a sheet goes back in.
function sheets(faces: HTMLElement[][], cw: number) {
  const { pw, ph, cols, rows, xs, ys, cutX, cutY } = layout();
  pageStyle.textContent = `@page { size: ${pw}mm ${ph}mm; margin: 0; }`;
  const withCuts = (sheet: HTMLElement) => {
    for (const x of cutX) sheet.append(cutLine('cut-v', x));
    for (const y of cutY) sheet.append(cutLine('cut-h', y));
    return sheet;
  };
  const out: HTMLElement[] = [];
  for (let i = 0; i < faces.length; i += cols * rows) {
    const placed: [HTMLElement, number, number][] = [];
    faces.slice(i, i + cols * rows).forEach(([front, back], k) => {
      const x = xs[k % cols];
      const y = ys[Math.floor(k / cols)];
      // A face left out leaves its place empty, so that the sheets cut as they would with both.
      if (badge.faces !== 'front') placed.push([back, x, y]);
      if (badge.faces !== 'back') placed.push([front, x + cw, y]);
    });
    const sheet = page(pw, ph, placed);
    out.push(badge.cuts ? withCuts(sheet) : sheet);
  }
  if (cutPageOn()) out.push(withCuts(page(pw, ph, [])));
  return out;
}

// A6 pages: each face at real size in the middle of its own page, front then back, to print on both sides, with the
// cut lines on the card's edges unless unticked (none on the page's own edges).
function a6Pages(faces: HTMLElement[][], cw: number, ch: number) {
  const [pw, ph] = a6Page()!;
  pageStyle.textContent = `@page { size: ${pw}mm ${ph}mm; margin: 0; }`;
  const x = (pw - cw) / 2;
  const y = (ph - ch) / 2;
  return faces.flatMap(facesOf).map((card) => {
    const p = page(pw, ph, [[card, x, y]]);
    if (badge.cuts) p.append(...[x, x + cw].filter((v) => v > 0.5 && v < pw - 0.5).map((v) => cutLine('cut-v', v)),
      ...[y, y + ch].filter((v) => v > 0.5 && v < ph - 0.5).map((v) => cutLine('cut-h', v)));
    return p;
  });
}

// 3 mm bleed: every coloured box that touches a trim edge is extended outward behind the card, and the watermark
// may run on past the trim instead of being clipped there.
function addBleed(page: HTMLElement, w: number, h: number) {
  const wrap = page.firstElementChild as HTMLElement;
  const card = wrap.firstElementChild as HTMLElement;
  card.style.overflow = 'visible';
  const body = card.querySelector<HTMLElement>('[data-name="body"]');
  if (body) body.style.overflow = 'visible';
  const o = card.getBoundingClientRect();
  for (const e of [card, ...card.querySelectorAll('*')]) {
    if (e.namespaceURI === SVGNS) continue;
    const bg = getComputedStyle(e).backgroundColor;
    if (!bg || bg === 'transparent' || /,\s*0\)$/.test(bg)) continue;
    const r = e.getBoundingClientRect();
    const L = (r.left - o.left) / PX;
    const T = (r.top - o.top) / PX;
    const R = (r.right - o.left) / PX;
    const B = (r.bottom - o.top) / PX;
    const tl = L < 0.05;
    const tt = T < 0.05;
    const tr = R > w - 0.05;
    const tb = B > h - 0.05;
    if (!(tl || tt || tr || tb)) continue;
    const d = el('div', 'bleed');
    d.style.cssText = `background:${bg};left:${BLEED + L - (tl ? BLEED : 0)}mm;top:${BLEED + T - (tt ? BLEED : 0)}mm;`
      + `width:${R - L + (tl ? BLEED : 0) + (tr ? BLEED : 0)}mm;height:${B - T + (tt ? BLEED : 0) + (tb ? BLEED : 0)}mm`;
    page.insertBefore(d, wrap);
  }
}

addEventListener('afterprint', () => $('print').replaceChildren());
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  loadById($<HTMLInputElement>('comp').value);
});
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) loadFile(f);
});
document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang as Lang;
  try { localStorage.setItem('kit.lang', lang); } catch { /* not saved; fine */ }
  applyLang();
}));

applyLang();
const fromUrl = new URLSearchParams(location.search).get('c');
if (fromUrl) {
  $<HTMLInputElement>('comp').value = fromUrl;
  loadById(fromUrl);
}

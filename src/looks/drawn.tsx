/**
 * The home screen of the four drawn looks: Orbit, Interface, Lattice and Ready.
 *
 * Each look's fixed artwork (frames, rings, panels, the dot grid...) is one picture per tablet, drawn by
 * asset-src/gen.js. Everything live sits on top of it at the places listed in spec.json (made from
 * asset-src/spec.js, the same file the artwork was drawn from): the time, date, week, battery, this
 * month's calendar (Manta only), the ten buttons' pictures and names, and the recent pages.
 * Laid out on a 600 x 800 page and scaled to fit the screen. Greyscale only.
 *
 * e-ink: the minute tick repaints only the clock texts and the battery; the calendar, the buttons and
 * the recent pages are memoised and repaint only when their own inputs change.
 */
import React, {useMemo, useState} from 'react';
import {Image, Text, TouchableOpacity, View} from 'react-native';

import {AnalogClock} from '../analog';
import type {DockItem, LookId} from '../config';
import {ago, CONTROLS, DAYS, isoWeek, monthCells, MONTHS, OWN_ICON_FILL, OwnIcon, pressDock, ThumbFace, timeParts, useNow, useRecentThumbs} from '../home';
import {openFile} from '../open';
import {noteTitle} from '../scanner';
import {buttonPicture} from './icons';
import {FONT_METRICS} from './fontmetrics';
import {ARC, BG} from './parts';
import SPEC_JSON from './spec.json';

const SPEC: any = SPEC_JSON;
const DIGITS: Record<string, string[]> = SPEC._digits;
export type DrawnLook = keyof typeof BG;

const PART = {
  seg: [require('../../assets/looks/interface/seg-off.png'), require('../../assets/looks/interface/seg-on.png')],
  ifToday: require('../../assets/looks/interface/today.png'),
  ifFrame: require('../../assets/looks/interface/frame.png'),
  hex: [require('../../assets/looks/lattice/hex-off.png'), require('../../assets/looks/lattice/hex-on.png')],
  latToday: require('../../assets/looks/lattice/today.png'),
  latFrame: require('../../assets/looks/lattice/frame.png'),
};

const p2 = (n: number) => String(n).padStart(2, '0');
const up3 = (s: string) => s.slice(0, 3).toUpperCase();

/** The live texts the spec names, for this moment. */
function textFor(k: string, now: Date, level: number | null, hour24: boolean): string {
  const wk = isoWeek(now), d = now.getDate(), mo = now.getMonth(), y = now.getFullYear(), dow = now.getDay();
  switch (k) {
    case 'time': return timeParts(now, hour24).time;
    case 'dayDateMonU': return `${up3(DAYS[dow])} ${d} ${up3(MONTHS[mo])}`;
    case 'wkU': return `WK ${wk}`;
    case 'monthYearU': return `${MONTHS[mo].toUpperCase()} ${y}`;
    case 'battPct': return level === null ? '--%' : `${level}%`;
    case 'weekdayU': return DAYS[dow].toUpperCase();
    case 'dateU': return `${d} ${up3(MONTHS[mo])} ${y}`;
    case 'weekU': return `WEEK ${wk}`;
    case 'dotDateWkU': return `${up3(DAYS[dow])} ${p2(d)}.${p2(mo + 1)}.${y} · WK ${wk}`;
    case 'dotDateU': return `${up3(DAYS[dow])} ${p2(d)}.${p2(mo + 1)}.${y}`;
    case 'monShortYearU': return `${up3(MONTHS[mo])} ${y}`;
    case 'weekNum': return String(wk);
    case 'dateWk': return `${DAYS[dow].slice(0, 3)} ${d} ${MONTHS[mo].slice(0, 3)} · Week ${wk}`;
    case 'weekday': return DAYS[dow];
    case 'dayMonth': return `${d} ${MONTHS[mo]}`;
    case 'readyDate': return `${up3(DAYS[dow])} ${d} ${up3(MONTHS[mo])} ${y}  WK ${wk}`;
    case 'dow3U': return up3(DAYS[dow]);
    case 'dotDate': return `${p2(d)}.${p2(mo + 1)}.${y}`;
    case 'dowDayMon': return `${DAYS[dow].slice(0, 3)} ${d} ${MONTHS[mo].slice(0, 3)}`;
    case 'weekWord': return `Week ${wk}`;
    default: return '';
  }
}

type Geo = {ox: number; oy: number; s: number};
const at = (g: Geo, x: number, y: number, w: number, h: number) => ({position: 'absolute' as const, left: g.ox + x * g.s, top: g.oy + y * g.s, width: w * g.s, height: h * g.s});

/** A line of text whose baseline sits at (x, y) on the page, like the artwork's. */
function T({g, x, y, font, size, color, align = 'left', ls = 0, text, small, w = 600, onPress}: {
  g: Geo; x: number; y: number; font: string; size: number; color: string; align?: 'left' | 'center' | 'right'; ls?: number; text: string; small?: string; w?: number; onPress?: () => void;
}) {
  const fm = FONT_METRICS[font] ?? {asc: 1, desc: 0.25};
  const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const lh = (fm.asc + fm.desc) * size * g.s;
  const box = {position: 'absolute' as const, left: g.ox + left * g.s, top: g.oy + (y - fm.asc * size) * g.s, width: w * g.s};
  const style = {fontFamily: font, fontSize: size * g.s, lineHeight: lh, letterSpacing: ls * g.s, color, textAlign: align, includeFontPadding: false};
  const line = (
    <Text style={onPress ? style : [box, style]} numberOfLines={1}>
      {text}
      {small ? <Text style={{fontSize: size * g.s * 0.32, letterSpacing: 1 * g.s}}> {small}</Text> : null}
    </Text>
  );
  // A tap on plain Text does nothing on the Supernote, so a tappable line is a button the size of the line.
  return onPress ? (
    <TouchableOpacity activeOpacity={0.6} onPress={onPress} hitSlop={{top: 6, bottom: 6}} style={[box, {height: lh}]}>
      {line}
    </TouchableOpacity>
  ) : (
    line
  );
}

// ---------------------------------------------------------------- this month's calendar (Manta)
function Calendar({g, S, D, now, onDay}: {g: Geo; S: any; D: any; now: Date; onDay?: (d: Date) => void}) {
  const pick = (d: number) => (onDay ? () => onDay(new Date(now.getFullYear(), now.getMonth(), d)) : undefined);
  if (D.readyCal) {
    // Ready: text columns, today in reverse
    const C = D.readyCal, P = S.font;
    return (
      <>
        <T g={g} x={C.head.x} y={C.head.y} font={P} size={12} color={S.ink} align="center" text={textFor('monthYearU', now, null, true)} />
        {monthCells(now).map(({d, row, col}) => {
          const x = C.x + col * C.colW, y = C.y + row * C.rowH, today = d === now.getDate();
          return (
            <React.Fragment key={d}>
              {today && <View style={[at(g, x - 3, y - 14, 30, 18), {backgroundColor: S.ink}]} />}
              <T g={g} x={x} y={y} w={30} font={P} size={12} color={today ? S.screen : S.ink} text={String(d).padStart(2, ' ')} onPress={pick(d)} />
            </React.Fragment>
          );
        })}
      </>
    );
  }
  const C = D.cal;
  if (!C) return null;
  const cw = C.w / 7, rh = (C.h - C.headH) / 6, m = Math.min(cw, rh);
  return (
    <>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => (
        <T g={g} key={'h' + i} x={C.x + cw * i + cw / 2} y={C.y + C.headH - 6} w={cw} font={C.headFont} size={C.headSize} color={C.dim} align="center" text={l} />
      ))}
      {monthCells(now).map(({d, row, col}) => {
        const cx = C.x + cw * col + cw / 2, cy = C.y + C.headH + rh * row + rh / 2;
        const today = d === now.getDate();
        return (
          <React.Fragment key={d}>
            {today && C.today === 'ring' && (
              <>
                <View style={[at(g, cx - m * 0.47, cy - m * 0.47, m * 0.94, m * 0.94), {borderRadius: m * g.s, borderWidth: 1.3 * g.s, borderColor: C.col}]} />
                <View style={[at(g, cx - 1.6, cy - m * 0.47 - 5.6, 3.2, 3.2), {borderRadius: 2 * g.s, backgroundColor: C.col}]} />
              </>
            )}
            {today && C.today === 'chamfer' && <Image source={PART.ifToday} style={at(g, cx - 11, cy - 10.5, 22, 21)} resizeMode="stretch" fadeDuration={0} />}
            {today && C.today === 'hex' && <Image source={PART.latToday} style={at(g, cx - 14, cy - 14, 28, 28)} resizeMode="stretch" fadeDuration={0} />}
            <T g={g} x={cx} y={cy + C.dy} w={cw} font={C.dayFont} size={C.daySize} align="center" text={String(d)}
              color={today && C.todayCol ? C.todayCol : col >= 5 ? C.weekend ?? C.col : C.col} onPress={pick(d)} />
          </React.Fragment>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- the battery, in each look's own way
function Battery({g, S, B, level}: {g: Geo; S: any; B: any; level: number | null}) {
  if (level === null || B.type === 'none') return null; // unknown: draw nothing rather than a full or empty battery
  if (B.type === 'arc') {
    const r = B.r + 6;
    return <Image source={ARC[B.set as 'm' | 'n'][Math.round(level / 5)]} style={at(g, B.cx - r, B.cy - r, 2 * r, 2 * r)} resizeMode="stretch" fadeDuration={0} />;
  }
  const tens = Math.round(level / 10);
  if (B.type === 'segments')
    return <>{Array.from({length: 10}, (_, k) => <Image key={k} source={PART.seg[k < tens ? 1 : 0]} style={at(g, B.x + k * 17 - 0.5, B.y - 0.5, 14, 17)} resizeMode="stretch" fadeDuration={0} />)}</>;
  if (B.type === 'hexes')
    return <>{Array.from({length: 5}, (_, k) => <Image key={k} source={PART.hex[k < Math.round(level / 20) ? 1 : 0]} style={at(g, B.x + k * 17 - 8, B.y - 8, 16, 16)} resizeMode="stretch" fadeDuration={0} />)}</>;
  return <>{Array.from({length: tens}, (_, k) => <View key={k} style={[at(g, B.x + k * B.step, B.y, B.w, B.h), {backgroundColor: S.ink}]} />)}</>;
}

// ---------------------------------------------------------------- Ready's clock in block digits
function BlockTime({g, S, B, time, ampm}: {g: Geo; S: any; B: any; time: string; ampm: string}) {
  const cells: React.ReactNode[] = [];
  let x = B.x;
  for (const ch of time) {
    const rows = DIGITS[ch];
    if (!rows) continue;
    rows.forEach((row, j) => [...row].forEach((b, i) => b === '1' && cells.push(<View key={`${x}-${i}-${j}`} style={[at(g, x + i * B.cell, B.y + j * B.cell, B.cell + 0.3, B.cell + 0.3), {backgroundColor: S.ink}]} />)));
    x += (rows[0].length + 1) * B.cell;
  }
  return (
    <>
      {cells}
      {ampm ? <T g={g} x={x} y={B.y + 7 * B.cell} font={S.font} size={B.cell * 1.6} color={S.ink} text={ampm} /> : null}
    </>
  );
}

// ---------------------------------------------------------------- the analog clock
// Where each look's analog clock sits (page units, like spec.json), which of its digital texts it
// replaces, and the date texts that move beside the dial where the digits used to be. Orbit's dial is
// the ring in its artwork, so it adds hands only. Ready's block digits give way to a pixel dial.
const IF_TEXT = {font: 'IBMPlexMono-Medium', color: '#18191b'};
const LAT_TEXT = {font: 'Rajdhani-Medium', color: '#000000'};
const ANALOG: Record<string, {manta: any; nomad: any}> = {
  orbit: {
    manta: {cx: 140, cy: 160, D: 152, ring: 76, hide: ['time']},
    nomad: {cx: 150, cy: 165, D: 184, ring: 92, hide: ['time']},
  },
  interface: {
    manta: {cx: 98.3, cy: 137.5, D: 96.7, hide: ['time', 'dotDateWkU'], texts: [
      {k: 'dow3U', x: 166.7, y: 127.5, font: 'Oxanium-SemiBold', size: 33.3, color: '#18191b'},
      {k: 'dotDate', x: 167.5, y: 153.3, size: 13, ls: 1.25, ...IF_TEXT},
      {k: 'wkU', x: 167.5, y: 173.3, size: 13, ls: 1.25, ...IF_TEXT},
    ]},
    nomad: {cx: 105, cy: 150, D: 116, hide: ['time', 'dotDateU'], texts: [
      {k: 'dow3U', x: 190, y: 145, font: 'Oxanium-SemiBold', size: 44, color: '#18191b'},
      {k: 'dotDate', x: 191, y: 182, size: 15, ls: 2, ...IF_TEXT},
    ]},
  },
  lattice: {
    manta: {cx: 116.7, cy: 141.7, D: 100, hide: ['time', 'dateWk'], texts: [
      {k: 'dowDayMon', x: 185, y: 139, size: 22.5, ...LAT_TEXT},
      {k: 'weekWord', x: 185, y: 165, size: 22.5, ...LAT_TEXT},
    ]},
    nomad: {cx: 180, cy: 148, D: 140, hide: ['time']},
  },
  ready: {
    manta: {cx: 112.5, cy: 200, D: 122, hide: []},
    nomad: {cx: 115, cy: 210, D: 136, hide: []},
  },
};

function DrawnAnalog({g, look, A, now, bg}: {g: Geo; look: DrawnLook; A: any; now: Date; bg: string}) {
  return (
    <View pointerEvents="none" style={at(g, A.cx - A.D / 2, A.cy - A.D / 2, A.D, A.D)}>
      <AnalogClock look={look as any} D={A.D * g.s} now={now} bg={bg} ring={A.ring ? A.ring * g.s : undefined} />
    </View>
  );
}

// ---------------------------------------------------------------- the ten buttons
function Buttons({g, look, S, nomad, items, onBlock, onNewNote}: {
  g: Geo; look: DrawnLook; S: any; nomad: boolean; items: DockItem[];
  onBlock: (b: string) => void; onNewNote: (d: Extract<DockItem, {kind: 'create'}>) => void;
}) {
  const B = S.buttons, L = B.label, P = B[nomad ? 'nomad' : 'manta'];
  return (
    <>
      {items.slice(0, P.pos.length).map((d, i) => {
        if (d.kind === 'none') return null; // an unused slot is blank
        const [cx, cy] = P.pos[i];
        const {src, own} = buttonPicture(look as LookId, d.icon);
        const isz = B.icon * P.s, icy = cy + B.iconDy * P.s, ly = cy + P.labelDy;
        const name = d.label;
        return (
          <React.Fragment key={i}>
            {own && d.icon ? (
              <View style={[at(g, cx - isz / 2, icy - isz / 2, isz, isz), {alignItems: 'center', justifyContent: 'center'}]}>
                <OwnIcon path={d.icon} box={isz * g.s * OWN_ICON_FILL.drawn} />
              </View>
            ) : src ? (
              <Image source={src} style={at(g, cx - isz / 2, icy - isz / 2, isz, isz)} resizeMode="contain" fadeDuration={0} />
            ) : (
              <T g={g} x={cx} y={icy + B.empty.size * 0.35 * P.s} w={isz * 2} font={B.empty.font} size={B.empty.size * P.s} color={B.empty.color} align="center" text={d.glyph} />
            )}
            <T g={g} x={cx} y={ly} w={118} font={L.font} size={L.size} color={L.color} align="center" ls={L.ls ?? 0} text={L.upper ? name.toUpperCase() : name} />
            <TouchableOpacity activeOpacity={0.6} onPress={() => pressDock(d, onBlock, onNewNote)} style={at(g, cx - 54, cy - 54, 108, ly - cy + 66)} />
          </React.Fragment>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- recent pages
type Thumbs = ReturnType<typeof useRecentThumbs>;

function RecentPages({g, S, nomad, thumbs, level, show = true}: {g: Geo; S: any; nomad: boolean; thumbs: Thumbs; level: number | null; show?: boolean}) {
  const R = S.recent;
  const list = thumbs ?? [];
  if (R.frame === 'list') {
    // Ready: a disk directory listing, one row per recent page, ending with the battery; with recent
    // pages off, just the battery and READY.
    const P = S.font, fg = S.ink, y0 = nomad && R.yNomad ? R.yNomad : R.y;
    const yb = show ? y0 + 52 + Math.max(list.length, 1) * R.rowH + 8 : y0;
    return (
      <>
        {show && (
          <>
            <T g={g} x={R.x} y={y0} font={P} size={12} color={fg} text={'LOAD"$",8'} />
            <View style={[at(g, 68, y0 + 14, 216, 15), {backgroundColor: fg}]} />
            <T g={g} x={R.x} y={y0 + 27} font={P} size={12} color={fg} text="0" />
            <T g={g} x={70} y={y0 + 27} font={P} size={12} color={S.screen} text={'"RECENT PAGES"'} />
          </>
        )}
        {show && list.map((t, i) => {
          const nm = noteTitle(t.path).toUpperCase().slice(0, 15);
          const short = ago(t.mtime).replace('just now', 'NOW').replace(/ min ago/, 'M').replace(/ h ago/, 'H').replace('yesterday', '1D').replace(/ days ago/, 'D').toUpperCase();
          return <T g={g} key={t.path} x={R.x} y={y0 + 52 + i * R.rowH} font={P} size={12} color={fg} text={`${i + 1}  "${nm}"`.padEnd(24, ' ') + short} onPress={() => openFile(t.path, 0)} />;
        })}
        <T g={g} x={R.x} y={yb} font={P} size={12} color={fg} text={`${level ?? '--'}% BATTERY FREE.`} />
        <T g={g} x={R.x} y={yb + 22} font={P} size={12} color={fg} text="READY." />
        <View style={[at(g, R.x, yb + 30, 12, 13), {backgroundColor: fg}]} />
      </>
    );
  }
  const H = R.header;
  const slots = R.slots[nomad ? 'nomad' : 'manta'];
  const inset = R.frame === 'brackets' ? 4 : 3;
  const frame = R.frame === 'chamfer' ? PART.ifFrame : R.frame === 'cut' ? PART.latFrame : null;
  return (
    <>
      <T g={g} x={H.x} y={H.y} font={H.font} size={H.size} ls={H.ls} color={H.color} text={H.text} />
      {H.line && <View style={[at(g, H.line.x1, H.line.y, H.line.x2 - H.line.x1, H.line.w), {backgroundColor: H.line.color}]} />}
      {H.bullet && <Image source={PART.hex[1]} style={at(g, H.bullet.x - 7, H.bullet.y - 7, 14, 14)} resizeMode="stretch" fadeDuration={0} />}
      {slots.map((sl: any, i: number) => {
        const t = list[i];
        if (!t) return null;
        const sub = ago(t.mtime);
        return (
          <React.Fragment key={t.path}>
            <TouchableOpacity activeOpacity={0.6} onPress={() => openFile(t.path, 0)} style={at(g, sl.x, sl.y, sl.w, sl.h + 36)}>
              {frame && <Image source={frame} style={{position: 'absolute', left: 0, top: 0, width: sl.w * g.s, height: sl.h * g.s}} resizeMode="stretch" fadeDuration={0} />}
              <View style={{position: 'absolute', left: inset * g.s, top: inset * g.s, width: (sl.w - 2 * inset) * g.s, height: (sl.h - 2 * inset) * g.s, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'}}>
                <ThumbFace t={t} size={20 * g.s} />
              </View>
            </TouchableOpacity>
            {R.frame === 'brackets' &&
              [[sl.x, sl.y, 1, 1], [sl.x + sl.w, sl.y, -1, 1], [sl.x, sl.y + sl.h, 1, -1], [sl.x + sl.w, sl.y + sl.h, -1, -1]].map(([px, py, sx, sy], k) => (
                <React.Fragment key={k}>
                  <View style={[at(g, sx > 0 ? px : px - 10, sy > 0 ? py : py - 1.2, 10, 1.2), {backgroundColor: S.ink}]} />
                  <View style={[at(g, sx > 0 ? px : px - 1.2, sy > 0 ? py : py - 10, 1.2, 10), {backgroundColor: S.ink}]} />
                </React.Fragment>
              ))}
            <T g={g} x={sl.x} y={sl.y + sl.h + R.title.dy} w={sl.w + 14} font={R.title.font} size={R.title.size} color={R.title.color} text={noteTitle(t.path)} />
            <T g={g} x={sl.x} y={sl.y + sl.h + R.sub.dy} w={sl.w + 14} font={R.sub.font} size={R.sub.size} color={R.sub.color} ls={R.sub.ls ?? 0} text={R.sub.upper ? sub.toUpperCase() : sub} />
          </React.Fragment>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- the page
export function DrawnHome({look, nomad, items, hour24, analog, recent, preferNoteCover, nonce, onBlock, onNewNote, onDay}: {
  look: DrawnLook;
  nomad: boolean;
  items: DockItem[];
  hour24: boolean;
  analog?: boolean;
  recent: boolean;
  preferNoteCover: boolean;
  nonce: number;
  onBlock: (b: string) => void;
  onNewNote: (d: Extract<DockItem, {kind: 'create'}>) => void;
  onDay?: (d: Date) => void;
}) {
  const [box, setBox] = useState({w: 0, h: 0});
  const {now, level} = useNow(nonce);
  const S = SPEC[look];
  const D = nomad ? S.nomad : S.manta;
  const thumbs = useRecentThumbs(recent ? (nomad ? 3 : 5) : 0, nonce, preferNoteCover && S.recent.frame !== 'list');
  const s = box.w ? Math.min(box.w / 600, box.h / 800) : 0;
  const g = useMemo(() => ({ox: (box.w - 600 * s) / 2, oy: (box.h - 800 * s) / 2, s}), [box.w, box.h, s]);
  const {time, ampm} = timeParts(now, hour24);
  const day = now.toDateString();
  const A = analog ? ANALOG[look]?.[nomad ? 'nomad' : 'manta'] : undefined;
  const texts = A ? [...D.texts.filter((t: any) => !A.hide.includes(t.k)), ...(A.texts ?? [])] : D.texts;

  // these change at most once a day, or when the buttons or recent pages do: not on the minute tick
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const calendar = useMemo(() => <Calendar g={g} S={S} D={D} now={now} onDay={onDay} />, [g, look, nomad, day, onDay]);
  const buttons = useMemo(() => <Buttons g={g} look={look} S={S} nomad={nomad} items={items} onBlock={onBlock} onNewNote={onNewNote} />, [g, look, nomad, items, onBlock, onNewNote]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ready's listing also carries the battery, so it stays (battery line only) when recent pages are off
  const recentPages = useMemo(
    () => (recent || S.recent.frame === 'list' ? <RecentPages g={g} S={S} nomad={nomad} thumbs={thumbs} level={level} show={recent} /> : null),
    [g, look, nomad, recent, thumbs, level], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return (
    <View
      style={{flex: 1, backgroundColor: S.bg}}
      onLayout={e => {
        const {width: w, height: h} = e.nativeEvent.layout;
        if (w !== box.w || h !== box.h) setBox({w, h});
      }}>
      {s > 0 && (
        <>
          <Image source={BG[look][nomad ? 'nomad' : 'manta']} style={at(g, 0, 0, 600, 800)} resizeMode="stretch" fadeDuration={0} />
          {texts.map((t: any) => (
            <T g={g} key={t.k} x={t.x} y={t.y} font={t.font} size={t.size} color={t.color} align={t.align} ls={t.ls} text={textFor(t.k, now, level, hour24)} small={t.k === 'time' && ampm ? ampm.toUpperCase() : undefined} />
          ))}
          {calendar}
          {D.blockTime && !A && <BlockTime g={g} S={S} B={D.blockTime} time={time} ampm={ampm.toUpperCase()} />}
          {A && <DrawnAnalog g={g} look={look} A={A} now={now} bg={S.bg} />}
          <Battery g={g} S={S} B={D.battery} level={level} />
          {buttons}
          {recentPages}
          {S.ctrls.map(([k, x, y]: [keyof typeof CONTROLS, number, number]) => (
            <TouchableOpacity key={k} onPress={CONTROLS[k]} hitSlop={{top: 8, bottom: 8, left: 8, right: 8}} style={at(g, x - 16, y - 16, 32, 32)} />
          ))}
        </>
      )}
    </View>
  );
}

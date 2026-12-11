/**
 * Home layout: a big clock (date, week, battery), a dock of round buttons and
 * the most recent notes as page previews. The page's normal blocks (Stars,
 * Favourites, Keywords...) render underneath it in App.tsx. Greyscale only.
 */
import React, {useEffect, useState} from 'react';
import {AppState, DeviceEventEmitter, Image, NativeModules, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {PluginFileAPI} from 'sn-plugin-lib';

import {AnalogClock} from './analog';
import {DockItem, HomeConfig} from './config';
import {readRecent} from './recent';
import {createDoc, createNote, openFile, openFolder, launchApp} from './open';
import {forgetListings, noteTitle, recentModifiedFiles, scanStars} from './scanner';
import {cacheDir} from './paths';
import {setRoute} from './route';
import {leavePlugin} from './bubble';
import {buttonPicture} from './looks/icons';
import type {LookId, ShelfKind} from './config';
export type {ShelfKind};

/** Where people drop their own button pictures (PNG/JPG). */
export const USER_ICON_DIR = '/storage/emulated/0/MyStyle/SuperHubOne/Icons';

const FRAME = require('../assets/looks/pencil/frame.png');
const PFRAME = require('../assets/looks/pencil/pframe.png');

const TILE = '#ececec'; // the soft grey behind each icon and header button
const HAIR = '#c8c8c8'; // thin card and page borders

const {DashboardNative} = NativeModules;
const INK = '#000000';
const GREY = '#6b6b6b';

function log(m: string) {
  DashboardNative?.appendLog?.(`[home] ${m}`).catch(() => {});
}

export function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ---- Clock ----------------------------------------------------------------
/** Bumps each time the ↻ refresh button is tapped, so a page can reload its data. */
export function useRefreshTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('dashboard_refresh_all', () => setTick(t => t + 1));
    return () => sub.remove();
  }, []);
  return tick;
}

/** The current time (repainted once a minute, on the minute: e-ink) and the battery, whose level is
 *  null while it is unknown (not read yet, or the read failed). */
export function useNow(nonce: number) {
  const [now, setNow] = useState(() => new Date());
  const [bat, setBat] = useState<{level: number | null; charging: boolean} | null>(null);
  useEffect(() => {
    setNow(new Date());
    let iv: ReturnType<typeof setInterval> | undefined;
    const to = setTimeout(() => {
      setNow(new Date());
      iv = setInterval(() => setNow(new Date()), 60000);
    }, 60000 - (Date.now() % 60000));
    DashboardNative?.getBattery?.()
      .then((b: any) => setBat({level: typeof b?.level === 'number' && b.level >= 0 ? b.level : null, charging: !!b?.charging}))
      .catch(() => {});
    return () => {
      clearTimeout(to);
      if (iv) clearInterval(iv);
    };
  }, [nonce]);
  return {now, bat, level: bat?.level ?? null};
}

/** This month, Monday first: each day with its week row and weekday column. */
export function monthCells(now: Date): {d: number; row: number; col: number}[] {
  const y = now.getFullYear(), m = now.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  return Array.from({length: days}, (_, i) => ({d: i + 1, row: Math.floor((lead + i) / 7), col: (lead + i) % 7}));
}

/** What the cog, ↻ and ⌄ buttons do, the same in every look. */
export const CONTROLS = {
  gear: () => setRoute('config'),
  refresh: () => {
    forgetListings(); // once for every page: they then share one fresh walk
    DeviceEventEmitter.emit('dashboard_refresh_all');
  },
  fold: () => leavePlugin(),
};

/** The time as text in 24- or 12-hour form, and 'am'/'pm' ('' for 24-hour). */
export function timeParts(now: Date, hour24: boolean) {
  let h = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  let ampm = '';
  if (!hour24) {
    ampm = h < 12 ? ' am' : ' pm';
    h = h % 12 || 12;
  }
  return {time: `${hour24 ? String(h).padStart(2, '0') : h}:${m}`, ampm: ampm.trim()};
}

function metaLine(now: Date, bat: {level: number | null; charging: boolean} | null) {
  return [`Week ${isoWeek(now)}`, bat?.level != null ? `Battery ${bat.level}%${bat.charging ? ' ⚡' : ''}` : null].filter(Boolean).join('   ·   ');
}

/** Minimal's clock: time, date, week and battery beside this month's calendar. On the Nomad
 *  everything is a little smaller so the calendar still fits. Analog: a big dial with the date,
 *  week and battery in a column beside it. */
export function HomeClock({hour24, analog, nonce, font, bold, onDay, nomad}: {hour24: boolean; analog?: boolean; nonce: number; font?: string; bold?: boolean; onDay?: (d: Date) => void; nomad?: boolean}) {
  const {now, bat} = useNow(nonce);
  const ff = font ? {fontFamily: font} : null;
  const {time, ampm} = timeParts(now, hour24);
  const z = nomad ? {m: 20, t: 104, lh: 112, d: 22, meta: 13, pv: 20, ph: 22, gap: 18, cell: 33} : {m: 26, t: 140, lh: 150, d: 27, meta: 15, pv: 24, ph: 28, gap: 22, cell: 40};
  return (
    <View style={{marginHorizontal: z.m, marginTop: 14, borderWidth: 1.5, borderColor: HAIR, borderRadius: 28, paddingVertical: z.pv, paddingHorizontal: z.ph, flexDirection: 'row', alignItems: 'center'}}>
      {analog ? (
        // Analog: a big dial filling the card's height, the date, week and battery in a column beside it.
        <View style={{flex: 1, flexDirection: 'row', alignItems: 'center'}}>
          <AnalogClock look="minimal" D={nomad ? 186 : 230} now={now} />
          <View style={{flex: 1, marginLeft: nomad ? 20 : 30}}>
            <Text style={[{fontSize: nomad ? 24 : 34, fontWeight: '300', color: INK}, ff]} numberOfLines={1}>
              {DAYS[now.getDay()]}
            </Text>
            <Text style={[{fontSize: nomad ? 24 : 34, fontWeight: '300', color: INK}, ff]} numberOfLines={1}>
              {now.getDate()} {MONTHS[now.getMonth()]}
            </Text>
            {metaLine(now, bat)
              .split('·')
              .map(x => x.trim())
              .map((part, i) => (
                <Text key={i} style={[{fontSize: z.meta, color: GREY, marginTop: i === 0 ? 14 : 4, letterSpacing: 2}, ff]} numberOfLines={1}>
                  {part.toUpperCase()}
                </Text>
              ))}
          </View>
        </View>
      ) : (
        <View style={{flex: 1}}>
          <Text style={[{fontSize: z.t, fontWeight: bold ? '600' : '200', color: INK, letterSpacing: bold ? -2 : -5, lineHeight: z.lh}, ff]} numberOfLines={1}>
            {time}
            {ampm ? <Text style={{fontSize: z.t / 4}}> {ampm}</Text> : null}
          </Text>
          <Text style={[{fontSize: z.d, fontWeight: '300', color: INK, marginTop: 2}, ff]} numberOfLines={1}>
            {DAYS[now.getDay()]}, {now.getDate()} {MONTHS[now.getMonth()]}
          </Text>
          <Text style={[{fontSize: z.meta, color: GREY, marginTop: 10, letterSpacing: 2}, ff]} numberOfLines={1}>{metaLine(now, bat).toUpperCase()}</Text>
        </View>
      )}
      <View style={{width: 1.5, alignSelf: 'stretch', backgroundColor: '#dddddd', marginHorizontal: z.gap}} />
      <MonthGrid now={now} font={font} onDay={onDay} cell={z.cell} />
    </View>
  );
}

/** Pencil sketch's clock: time, date, week and battery inside a hand-drawn frame. Smaller text on the
 *  Nomad, where the frame is smaller, so the week and battery line stays inside it. */
export function PencilClock({hour24, analog, nonce, font, bold, nomad}: {hour24: boolean; analog?: boolean; nonce: number; font?: string; bold?: boolean; nomad?: boolean}) {
  const {now, bat} = useNow(nonce);
  const ff = font ? {fontFamily: font} : null;
  const {time, ampm} = timeParts(now, hour24);
  const z = nomad ? {t: 96, lh: 108, d: 22, meta: 16} : {t: 124, lh: 140, d: 26, meta: 17};
  return (
    <View style={{alignSelf: 'center', width: '92%', aspectRatio: 1720 / 600, alignItems: 'center', justifyContent: 'center', marginTop: 4}}>
      <Image source={FRAME} style={{position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'}} resizeMode="stretch" fadeDuration={0} />
      {analog ? (
        <View style={{marginBottom: 6}}>
          <AnalogClock look="pencil" D={nomad ? 100 : 128} now={now} />
        </View>
      ) : (
        <Text style={[{fontSize: z.t, fontWeight: bold ? '700' : '200', color: INK, letterSpacing: bold ? -1 : -2, lineHeight: z.lh}, ff]}>
          {time}
          {ampm ? <Text style={{fontSize: z.t / 3}}> {ampm}</Text> : null}
        </Text>
      )}
      <Text style={[{fontSize: z.d, fontWeight: '600', color: INK, marginTop: 2}, ff]}>
        {DAYS[now.getDay()]} {now.getDate()} {MONTHS[now.getMonth()]}
      </Text>
      <Text style={[{fontSize: z.meta, color: GREY, marginTop: 6, letterSpacing: 1}, ff]}>{metaLine(now, bat)}</Text>
    </View>
  );
}

/** This month as a small calendar: weeks Monday to Sunday, today as a black circle,
 *  weekends grey. Tapping a day calls onDay (the home screen opens that day's notebook). */
function MonthGrid({now, font, onDay, cell = 40}: {now: Date; font?: string; onDay?: (d: Date) => void; cell?: number}) {
  const ff = font ? {fontFamily: font} : null;
  const y = now.getFullYear();
  const m = now.getMonth();
  const weeks: (number | null)[][] = [];
  for (const {d, row, col} of monthCells(now)) (weeks[row] ??= Array(7).fill(null))[col] = d;
  return (
    <View style={{width: cell * 7}}>
      <Text style={[{fontSize: 20, fontWeight: '500', color: INK, marginBottom: 6, marginLeft: 4}, ff]}>{MONTHS[m]}</Text>
      <View style={{flexDirection: 'row'}}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => (
          <Text key={i} style={[{width: cell, textAlign: 'center', fontSize: 13, fontWeight: '500', color: GREY, marginBottom: 4}, ff]}>
            {l}
          </Text>
        ))}
      </View>
      {weeks.map((wk, w) => (
        <View key={w} style={{flexDirection: 'row'}}>
          {wk.map((d, i) => {
            const today = d === now.getDate();
            return (
              <TouchableOpacity
                key={i}
                disabled={!d || !onDay}
                onPress={() => d && onDay?.(new Date(y, m, d))}
                style={{width: cell, height: cell, alignItems: 'center', justifyContent: 'center'}}>
                {d ? (
                  <View style={{width: cell - 6, height: cell - 6, borderRadius: cell, backgroundColor: today ? INK : 'transparent', alignItems: 'center', justifyContent: 'center'}}>
                    <Text style={[{fontSize: 17, color: today ? '#ffffff' : i > 4 ? GREY : INK}, ff]}>{d}</Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ---- Icon grid -------------------------------------------------------------
/** Today's notebook in a folder of dated notebooks (<root>/YYYY/YYYY-MM-DD.note), on page 2;
 *  else <root>/<folder name> YYYY.note; else the folder itself. */
export async function openToday(root: string, d: Date = new Date()) {
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = `${root}/${d.getFullYear()}/${ymd}.note`;
  const ok = await DashboardNative?.fileExists?.(day).catch(() => false);
  if (ok) return openFile(day, 2);
  const hub = `${root}/${root.substring(root.lastIndexOf('/') + 1)} ${d.getFullYear()}.note`;
  if (await DashboardNative?.fileExists?.(hub).catch(() => false)) return openFile(hub, 1);
  return openFolder(root);
}

/** Any file the Supernote can open. */
export const OPENABLE = /\.(note|pdf|epub|cbz|fb2|xps|txt|doc|docx)$/i;

/** The most recently changed file in a folder (not its subfolders) that the Supernote can open, whatever it
 *  is called: notes open where you left off, documents on page 1. The folder itself when it holds none. */
export async function openNewest(root: string) {
  try {
    const list: any[] = (await DashboardNative.listDir(root)) ?? [];
    const files = list.filter(e => !e.isDir && !e.name.startsWith('.') && OPENABLE.test(e.name));
    if (files.length) {
      const newest = files.reduce((a, b) => ((b.mtime ?? 0) > (a.mtime ?? 0) ? b : a));
      return openFile(newest.path, /\.note$/i.test(newest.name) ? 0 : 1);
    }
  } catch (e: any) {
    log(`newest in ${root} failed: ${e?.message}`);
  }
  return openFolder(root);
}

export function pressDock(d: DockItem, onBlock: (b: string) => void, onNewNote?: (d: Extract<DockItem, {kind: 'create'}>) => void) {
  if (d.kind === 'none') return; // an unused slot is blank and does nothing
  if (d.kind === 'folder') openFolder(d.path);
  else if (d.kind === 'note') void openFile(d.path, 0);
  else if (d.kind === 'app') launchApp(d.component);
  else if (d.kind === 'today') void openToday(d.root);
  else if (d.kind === 'newest') void openNewest(d.root);
  else if (d.kind === 'create' && d.doc) void createDoc(d.folder);
  else if (d.kind === 'create' && d.ask !== false && onNewNote) onNewNote(d);
  else if (d.kind === 'create') void createNote(d.folder, d.template, d.recognition, undefined, d.landscape);
  else onBlock(d.block);
}

// ---- People's own button pictures ------------------------------------------------------------
/** Share of a button's picture box the built-in icons actually fill, per look: an own picture is
 *  trimmed of its empty border and drawn at the same size, so it sits level with the built-in ones. */
export const OWN_ICON_FILL = {minimal: 0.42, pencil: 0.9, drawn: 0.8, settings: 0.5};

const trimmedIcons = new Map<string, string>();

/** An own picture (a path on the tablet), border cut away by the native module and cached. */
export function OwnIcon({path, box}: {path: string; box: number}) {
  const [p, setP] = useState(trimmedIcons.get(path));
  useEffect(() => {
    if (trimmedIcons.has(path)) return setP(trimmedIcons.get(path));
    let live = true;
    const done = (r?: string) => {
      trimmedIcons.set(path, r || path);
      if (live) setP(r || path);
    };
    Promise.resolve(DashboardNative?.trimmedIcon?.(path)).then(done, () => done());
    return () => {
      live = false;
    };
  }, [path]);
  if (!p) return <View style={{width: box, height: box}} />;
  return <Image source={{uri: 'file://' + p}} style={{width: box, height: box}} resizeMode="contain" fadeDuration={0} />;
}

/** A button's picture in Pencil sketch (the sketch alone) or Minimal (a line icon on a soft tile). */
export function DockPicture({d, size, look = 'minimal'}: {d: DockItem; size: number; look?: LookId}) {
  const {src, own} = buttonPicture(look, d.icon);
  if (look === 'pencil') {
    if (own && d.icon)
      return (
        <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'center'}}>
          <OwnIcon path={d.icon} box={size * OWN_ICON_FILL.pencil} />
        </View>
      );
    if (src) return <Image source={src} style={{width: size, height: size}} resizeMode="contain" fadeDuration={0} />;
    return (
      <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'center'}}>
        <View style={{width: size * 0.7, height: size * 0.7, borderRadius: d.kind === 'none' ? 12 : size, borderWidth: d.kind === 'none' ? 2 : 2.5, borderStyle: d.kind === 'none' ? 'dashed' : 'solid', borderColor: d.kind === 'none' ? '#9a9a9a' : INK, alignItems: 'center', justifyContent: 'center'}}>
          <Text style={{fontSize: size * 0.3, color: d.kind === 'none' ? '#9a9a9a' : INK}}>{d.kind === 'none' ? '+' : d.glyph}</Text>
        </View>
      </View>
    );
  }
  const tile = {width: size, height: size, borderRadius: size * 0.28, alignItems: 'center' as const, justifyContent: 'center' as const};
  if (!src && d.kind === 'none')
    return (
      <View style={[tile, {borderWidth: 2, borderStyle: 'dashed', borderColor: '#b0b0b0'}]}>
        <Text style={{fontSize: size * 0.34, color: '#9a9a9a', fontWeight: '200'}}>+</Text>
      </View>
    );
  // built-in icons are line glyphs on a soft tile; people's own pictures sit on it at the same size
  if (own && d.icon)
    return (
      <View style={[tile, {backgroundColor: TILE}]}>
        <OwnIcon path={d.icon} box={size * OWN_ICON_FILL.minimal} />
      </View>
    );
  if (src)
    return (
      <View style={[tile, {backgroundColor: TILE, overflow: 'hidden'}]}>
        <Image source={src} style={{width: size * 0.5, height: size * 0.5}} resizeMode="contain" fadeDuration={0} />
      </View>
    );
  return (
    <View style={[tile, {backgroundColor: TILE}]}>
      <Text style={{fontSize: size * 0.34, color: INK}}>{d.glyph}</Text>
    </View>
  );
}

/** The home buttons: two rows of five, Pencil sketch or Minimal. Same physical size on both tablets
 *  (device units), except Minimal's tiles, which shrink a little on the Nomad. */
export function Dock({items, onBlock, onNewNote, font, look = 'minimal', nomad}: {items: DockItem[]; onBlock: (b: string) => void; onNewNote?: (d: Extract<DockItem, {kind: 'create'}>) => void; font?: string; look?: LookId; nomad?: boolean}) {
  const ff = font ? {fontFamily: font} : null;
  const pencil = look === 'pencil';
  const size = pencil ? (nomad ? 128 : 140) : nomad ? 96 : 116;
  return (
    <View style={{flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: pencil || nomad ? 6 : 20}}>
      {items.map((d, i) =>
        // an unused slot keeps its place in the grid but is blank
        d.kind === 'none' ? (
          <View key={i} style={{width: '20%'}} />
        ) : (
          <TouchableOpacity key={i} onPress={() => pressDock(d, onBlock, onNewNote)} style={{width: '20%', alignItems: 'center', paddingVertical: nomad ? 10 : 14}}>
            <DockPicture d={d} size={size} look={look} />
            <Text
              style={[pencil ? {fontSize: nomad ? 18 : 20, fontWeight: '600', color: INK, marginTop: 8} : {fontSize: nomad ? 16 : 18, fontWeight: '400', color: '#222222', marginTop: nomad ? 10 : 12}, ff]}
              numberOfLines={1}>
              {d.label}
            </Text>
          </TouchableOpacity>
        ),
      )}
    </View>
  );
}

// ---- Recent page previews ---------------------------------------------------
interface Thumb {
  path: string;
  mtime: number;
  png?: string;
}

function hashPath(p: string): string {
  let h = 0;
  for (let i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function unwrap<T>(r: any): T | undefined {
  if (r && typeof r === 'object' && 'success' in r) return r.success ? (r.result as T) : undefined;
  return r as T;
}

async function mtimeOf(path: string): Promise<number> {
  try {
    const dir = path.substring(0, path.lastIndexOf('/'));
    const list: any[] = (await DashboardNative.listDir(dir)) ?? [];
    return list.find(e => e.path === path)?.mtime ?? 0;
  } catch {
    return 0;
  }
}

/** PNG of one page of a note (0-based; -1 = last page), cached by path + page +
 *  modified time. Older PNGs of the same page are pruned. */
async function pagePreview(path: string, mtime: number, page0 = -1): Promise<string | undefined> {
  if (!/\.note$/i.test(path)) return undefined;
  try {
    const dir = await cacheDir();
    const stem = `thumb_${hashPath(path)}_${page0 < 0 ? 'L' : 'p' + page0}_`;
    const name = `${stem}${Math.round(mtime)}.png`;
    const png = dir + name;
    // drawn into the plugin's folder (the only one the Notes app can write to), then kept where
    // an update of the plugin doesn't wipe it
    const kept: string | null = await DashboardNative?.keptPreview?.(name);
    if (kept) return kept;
    const keep = async () => (await DashboardNative?.keepPreview?.(png, stem)) || png;
    if (await DashboardNative?.fileExists?.(png)) return keep();
    let page = page0;
    if (page < 0) {
      const total = unwrap<number>(await PluginFileAPI.getNoteTotalPageNum(path)) ?? 1;
      page = Math.max(0, total - 1);
    }
    const r: any = await PluginFileAPI.generateNotePng({notePath: path, page, times: 1, pngPath: png, type: 1});
    if (!(r === true || r?.success)) {
      log(`preview failed ${path}: ${JSON.stringify(r?.error ?? r)}`);
      return undefined;
    }
    return keep();
  } catch (e: any) {
    log(`preview error ${path}: ${e?.message}`);
    return undefined;
  }
}

const DOCUMENT_COVER_EXT = /\.(pdf|epub)$/i;

function previewsAreVisible(): boolean {
  // Some hosts have not reported their initial state when the dashboard mounts.
  return AppState.currentState == null || AppState.currentState === 'active';
}

function usePreviewVisibility(): boolean {
  const [visible, setVisible] = useState(previewsAreVisible);
  useEffect(() => {
    // The host can hide the dashboard without unmounting it.
    const sub = AppState.addEventListener('change', state => setVisible(state === 'active'));
    setVisible(previewsAreVisible());
    return () => sub.remove();
  }, []);
  return visible;
}

async function fileCoverPreview(path: string, preferNoteCover: boolean): Promise<string | undefined> {
  if (!preferNoteCover || (!/\.note$/i.test(path) && !DOCUMENT_COVER_EXT.test(path))) return undefined;
  try {
    return (await DashboardNative?.fileCoverThumbnail?.(path)) || undefined;
  } catch {
    return undefined;
  }
}

export function ago(ms: number): string {
  if (!ms) return '';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** The most recent notes and documents with their modified time, page previews filled in one at a time. */
export function useRecentThumbs(count: number, nonce: number, preferNoteCover: boolean, showImages = true): Thumb[] | null {
  const [result, setResult] = useState<{preferNoteCover: boolean; items: Thumb[]} | null>(null);
  const tick = useRefreshTick();
  const visible = usePreviewVisibility();
  useEffect(() => {
    if (count <= 0 || !visible) return;
    let alive = true;
    const isCurrent = () => alive && previewsAreVisible();
    (async () => {
      if (!isCurrent()) return;
      const paths = (await readRecent()).slice(0, count);
      if (!isCurrent()) return;
      const base: Thumb[] = await Promise.all(paths.map(async p => ({path: p, mtime: await mtimeOf(p)})));
      if (!isCurrent()) return;
      setResult(prev => ({
        preferNoteCover,
        items: base.map(b => ({
          ...b,
          png: showImages && prev?.preferNoteCover === preferNoteCover
            ? prev.items.find(x => x.path === b.path && x.mtime === b.mtime)?.png
            : undefined,
        })),
      }));
      if (!showImages) return;
      // one at a time: rendering pages is heavy on the tablet
      for (const item of base) {
        if (!isCurrent()) return;
        let png = await fileCoverPreview(item.path, preferNoteCover);
        if (!isCurrent()) return;
        if (!png) png = await pagePreview(item.path, item.mtime);
        if (!isCurrent()) return;
        setResult(cur => {
          if (cur?.preferNoteCover !== preferNoteCover) return cur;
          const changed = (x: Thumb) => x.path === item.path && x.mtime === item.mtime && x.png !== png;
          if (!cur.items.some(changed)) return cur;
          return {...cur, items: cur.items.map(x => (changed(x) ? {...x, png} : x))};
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [count, nonce, tick, preferNoteCover, showImages, visible]);
  return result?.preferNoteCover === preferNoteCover ? result.items : null;
}

/** The page preview inside a frame, or the file type while there is none. */
export function ThumbFace({t, size = 34}: {t: Thumb; size?: number}) {
  return t.png ? (
    <Image source={{uri: 'file://' + t.png}} style={{width: '100%', height: '100%'}} resizeMode={DOCUMENT_COVER_EXT.test(t.path) ? 'contain' : 'cover'} resizeMethod="resize" fadeDuration={0} />
  ) : (
    <Text style={{fontSize: size, color: '#9a9a9a', fontWeight: '300'}}>{/\.pdf$/i.test(t.path) ? 'PDF' : /\.epub$/i.test(t.path) ? 'EPUB' : '…'}</Text>
  );
}

/** Pencil sketch's and Minimal's recent pages along the bottom of the home screen. */
export function RecentStrip({count, nonce, preferNoteCover, font, look = 'minimal'}: {count: number; nonce: number; preferNoteCover: boolean; font?: string; look?: LookId}) {
  const items = useRecentThumbs(count, nonce, preferNoteCover);
  if (count <= 0) return null;
  const ff = font ? {fontFamily: font} : null;
  const pencil = look === 'pencil';
  return (
    <View style={{marginBottom: pencil ? 18 : 30, paddingHorizontal: pencil ? 14 : 30}}>
      <Text style={[pencil ? {fontSize: 15, fontWeight: '700', letterSpacing: 3, color: INK, marginBottom: 10, marginLeft: 4} : {fontSize: 14, fontWeight: '500', letterSpacing: 3, color: GREY, marginBottom: 14, marginLeft: 2}, ff]}>RECENT</Text>
      {items === null && <Text style={{color: GREY, fontSize: 15, marginLeft: 4}}>loading…</Text>}
      {items && items.length === 0 && <Text style={{color: GREY, fontSize: 15, marginLeft: 4}}>No recent notes.</Text>}
      <View style={{flexDirection: 'row'}}>
        {(items ?? []).map((t, i) => (
          <TouchableOpacity key={t.path} style={{flex: 1, marginLeft: i ? 14 : 0, maxWidth: `${100 / count}%`}} onPress={() => openFile(t.path, 0)}>
            {pencil ? (
              // the page sits inside a light pencil frame (pframe.png: 400 x 520, opening 42 px in)
              <View style={{aspectRatio: 400 / 520}}>
                <Image source={PFRAME} style={{position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'}} resizeMode="stretch" fadeDuration={0} />
                <View style={{position: 'absolute', left: '10.5%', right: '10.5%', top: '8.1%', bottom: '8.1%', overflow: 'hidden', backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center'}}>
                  <ThumbFace t={t} size={40} />
                </View>
              </View>
            ) : (
              <View style={{aspectRatio: 0.75, borderWidth: 1, borderColor: HAIR, borderRadius: 16, overflow: 'hidden', backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center'}}>
                <ThumbFace t={t} />
              </View>
            )}
            <Text style={[pencil ? {fontSize: 16, fontWeight: '600', color: INK, marginTop: 7} : {fontSize: 15, fontWeight: '500', color: INK, marginTop: 10}, ff]} numberOfLines={1}>
              {noteTitle(t.path)}
            </Text>
            <Text style={[{fontSize: 13, color: GREY, marginTop: 1}, ff]} numberOfLines={1}>
              {ago(t.mtime)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const isFolder = (p: string) => !/\.[a-z0-9]{2,5}$/i.test(p);
export function openPath(p: string) {
  if (isFolder(p)) openFolder(p);
  else void openFile(p, 0);
}

// ---- Full-screen grids: starred pages / favourites -------------------------
interface Card {
  key: string;
  path: string;
  page0: number; // -1 = last page
  title: string;
  sub: string;
  png?: string;
  mtime: number;
  onPress: () => void;
}

/** Three across, and sized so three rows (nine cards) fit on the screen without scrolling,
 *  on a Manta and a Nomad alike: `fitH` is the height the grid has (measured). */
function CardGrid({cards, font, empty, s = 1, fitH}: {cards: Card[] | null; font?: string; empty: string; s?: number; fitH?: number}) {
  const ff = font ? {fontFamily: font} : null;
  const [gridW, setGridW] = useState(0);
  if (cards === null) return <Text style={{color: GREY, fontSize: 17 * s, margin: 8}}>loading…</Text>;
  if (cards.length === 0) return <Text style={{color: GREY, fontSize: 17 * s, margin: 8}}>{empty}</Text>;
  // card = 8 padding + cover + 7 + title line + sub line + 8 padding + 6 gap
  const textH = 7 + Math.ceil(17 * s * 1.35) + Math.ceil(14 * s * 1.35);
  const byWidth = gridW ? (gridW / 3 - 16) / 0.75 : 0;
  const byHeight = fitH ? fitH / 3 - textH - 22 : 0;
  const coverH = byWidth && byHeight ? Math.max(80, Math.min(byWidth, byHeight)) : 0;
  return (
    <View style={{flexDirection: 'row', flexWrap: 'wrap'}} onLayout={e => setGridW(e.nativeEvent.layout.width)}>
      {cards.map(c => (
        <TouchableOpacity key={c.key} style={{width: '33.33%', padding: 8, marginBottom: 6, alignItems: 'center'}} onPress={c.onPress}>
          <View style={{...(coverH ? {height: coverH, width: coverH * 0.75} : {width: '100%'}), aspectRatio: 0.75, borderWidth: 1.5, borderColor: INK, borderRadius: 6, overflow: 'hidden', backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center'}}>
            {c.png ? (
              <Image source={{uri: 'file://' + c.png}} style={{width: '100%', height: '100%'}} resizeMode={DOCUMENT_COVER_EXT.test(c.path) ? 'contain' : 'cover'} resizeMethod="resize" fadeDuration={0} />
            ) : (
              <Text style={{fontSize: 34, color: '#9a9a9a'}}>{isFolder(c.path) ? '▤' : /\.pdf$/i.test(c.path) ? 'PDF' : /\.epub$/i.test(c.path) ? 'EPUB' : '…'}</Text>
            )}
          </View>
          <Text style={[{fontSize: 17 * s, fontWeight: '700', color: INK, marginTop: 7, alignSelf: 'stretch', textAlign: 'center'}, ff]} numberOfLines={1}>
            {c.title}
          </Text>
          <Text style={[{fontSize: 14 * s, color: GREY, alignSelf: 'stretch', textAlign: 'center'}, ff]} numberOfLines={1}>
            {c.sub}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** Fill in each card's preview, one page at a time (rendering is heavy). */
function usePreviews(cards: Card[] | null, setCards: (f: (c: Card[] | null) => Card[] | null) => void, alive: () => boolean) {
  useEffect(() => {
    if (!cards) return;
    (async () => {
      for (const c of cards) {
        if (c.png || !alive()) continue;
        const png = await pagePreview(c.path, c.mtime, c.page0);
        if (!alive()) return;
        if (png) setCards(cur => (cur ? cur.map(x => (x.key === c.key ? {...x, png} : x)) : cur));
      }
    })();
    // run once per fresh card list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards?.map(c => c.key).join('|')]);
}

function PageHeading({title, sub, font, s = 1}: {title: string; sub: string; font?: string; s?: number}) {
  const ff = font ? {fontFamily: font} : null;
  return (
    <View style={{borderBottomWidth: 2, borderColor: INK, paddingBottom: 8, marginBottom: 12, marginHorizontal: 8, marginTop: 10}}>
      <Text style={[{fontSize: 30 * Math.min(s, 1.4), fontWeight: '700', color: INK}, ff]}>{title}</Text>
      <Text style={[{fontSize: 15 * s, color: GREY, marginTop: 2}, ff]}>{sub}</Text>
    </View>
  );
}

/** Every page with a hand-drawn five-point star, newest notes first. */
export function StarredPages({folders, nonce, font, s = 1}: {folders: string[]; nonce: number; font?: string; s?: number}) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const tick = useRefreshTick();
  const [alive] = useState(() => ({v: true}));
  useEffect(() => () => void (alive.v = false), [alive]);
  useEffect(() => {
    (async () => {
      try {
        const res = await scanStars(folders.length ? folders : ['/storage/emulated/0/Note'], 'off', false);
        const out: Card[] = [];
        for (const n of res.notes)
          for (const pg of n.pages)
            out.push({
              key: `${n.file}#${pg.page}`,
              path: n.file,
              page0: pg.page - 1,
              title: noteTitle(n.file),
              sub: `page ${pg.page}${pg.count > 1 ? ` · ${pg.count} stars` : ''}`,
              mtime: n.mtime,
              onPress: () => void openFile(n.file, pg.page),
            });
        if (alive.v) setCards(out);
      } catch (e: any) {
        log(`stars failed: ${e?.message}`);
        if (alive.v) setCards([]);
      }
    })();
  }, [nonce, tick, folders.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  usePreviews(cards, setCards, () => alive.v);
  const pages = cards?.length ?? 0;
  return (
    <ScrollView style={{flex: 1}}>
      <PageHeading title="★ Starred pages" sub={cards ? `${pages} page${pages === 1 ? '' : 's'} with a star drawn on them · tap one to open it` : 'looking for stars…'} font={font} s={s} />
      <CardGrid cards={cards} font={font} empty="No starred pages yet. Draw a five-point star on a page to add it." s={s} />
    </ScrollView>
  );
}

/** Supernote's own favourites (the ☆ in the file list), with page previews. */
export function FavouritesPage({paths, nonce, preferNoteCover, font, s = 1}: {paths: string[]; nonce: number; preferNoteCover: boolean; font?: string; s?: number}) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [err, setErr] = useState('');
  const tick = useRefreshTick();
  const visible = usePreviewVisibility();
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const isCurrent = () => alive && previewsAreVisible();
    (async () => {
      try {
        if (!isCurrent()) return;
        const out: Card[] = await Promise.all(
          paths.map(async p => {
            const mtime = await mtimeOf(p);
            return {
              key: p,
              path: p,
              page0: 0,
              title: isFolder(p) ? p.substring(p.lastIndexOf('/') + 1) : noteTitle(p),
              sub: isFolder(p) ? 'folder' : ago(mtime),
              mtime,
              onPress: () => openPath(p),
            };
          }),
        );
        if (!isCurrent()) return;
        setErr('');
        setCards(out);
        for (const card of out) {
          if (!isCurrent()) return;
          if (isFolder(card.path)) continue;
          let png = await fileCoverPreview(card.path, preferNoteCover);
          if (!isCurrent()) return;
          if (!png) png = await pagePreview(card.path, card.mtime, card.page0);
          if (!isCurrent()) return;
          if (png) setCards(cur => cur?.map(c => (c.key === card.key ? {...c, png} : c)) ?? null);
        }
      } catch (e: any) {
        if (isCurrent()) {
          setErr(String(e?.message ?? e));
          setCards([]);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [nonce, tick, preferNoteCover, visible, paths.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = cards?.length ?? 0;
  const [pageH, setPageH] = useState(0);
  const [headH, setHeadH] = useState(0);
  return (
    <ScrollView style={{flex: 1}} onLayout={e => setPageH(e.nativeEvent.layout.height)}>
      <View onLayout={e => setHeadH(e.nativeEvent.layout.height + 22)}>
        <PageHeading title="♡ Favourites" sub={cards ? `${n} favourite${n === 1 ? '' : 's'} · tap one to open it · change them in ⚙ settings` : 'loading…'} font={font} s={s} />
      </View>
      <CardGrid cards={cards} font={font} fitH={pageH && headH ? pageH - headH : undefined} empty={err ? `Couldn't load favourites (${err}).` : 'No favourites yet. Add notes and folders in ⚙ settings, under For every look.'} s={s} />
    </ScrollView>
  );
}

export function blockMatches(block: string, z: {type: string; title?: string}): boolean {
  if (block === 'favourites') return z.type === 'shortcuts';
  return z.type === block;
}

export type {HomeConfig};

// ---- Bookshelf: shelves of covers the user chooses ---------------------------
const DOC_EXT = /\.(pdf|epub|doc|docx|txt|cbz|fb2|xps)$/i;
const PER_SHELF = 5; // five covers fit across the page, so shelves don't scroll
const SHELF_GAP = 50; // below a shelf: room for its hanging label
const SHELF_TOP = 14; // above the tallest cover
const PLANK = 18; // plank height as drawn (22, overlapping the covers by 4)
const SHELF_TITLE = 90; // the "Bookshelf" heading with its margins

export const SHELF_TITLES: Record<ShelfKind, string> = {
  notes: 'Recently opened notes',
  docs: 'Recently read',
  favourites: 'Favourites',
  starred: 'Starred pages',
};

interface Book {
  key: string;
  path: string;
  mtime: number;
  page0: number; // page to preview (0-based, -1 = last)
  openPage: number; // page to open (1-based, 0 = where you left off)
  png?: string;
}


function Cover({b, font, s, k = 1}: {b: Book; font?: string; s: number; k?: number}) {
  const ff = font ? {fontFamily: font} : null;
  const t = Math.min(s, 1.0) * k;
  const folder = isFolder(b.path);
  if (folder || (!b.png && DOC_EXT.test(b.path))) {
    return (
      <View style={{aspectRatio: 0.75, backgroundColor: folder ? '#5a5a5a' : '#3a3a3a', borderLeftWidth: 10 * Math.min(1, k + 0.2), borderColor: '#1e1e1e', padding: 16 * k, justifyContent: 'space-between'}}>
        <Text style={[{fontSize: 22 * t, fontWeight: '600', color: '#ffffff', lineHeight: 28 * t}, ff]} numberOfLines={6}>
          {folder ? b.path.substring(b.path.lastIndexOf('/') + 1) : noteTitle(b.path)}
        </Text>
        <Text style={{fontSize: 13 * Math.max(0.8, k), letterSpacing: 3 * k, color: '#cccccc'}}>{folder ? 'FOLDER' : (b.path.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toUpperCase()}</Text>
      </View>
    );
  }
  return (
    <View style={{aspectRatio: 0.75, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#444444', overflow: 'hidden', alignItems: 'center', justifyContent: 'center'}}>
      {b.png ? (
        <Image source={{uri: 'file://' + b.png}} style={{width: '100%', height: '100%'}} resizeMode={DOCUMENT_COVER_EXT.test(b.path) ? 'contain' : 'cover'} resizeMethod="resize" fadeDuration={0} />
      ) : (
        <Text style={[{fontSize: 18 * s, color: GREY, padding: 10, textAlign: 'center'}, ff]}>{noteTitle(b.path)}</Text>
      )}
    </View>
  );
}

/** One shelf: covers standing on a dark plank, its name on a black label, scrolling sideways. */
/** One shelf: covers standing on a dark plank, its name on a black label. `cw` is the cover
 *  width and `lead` the space before the first cover, both worked out by RecentShelves so
 *  the five slots sit centred and every shelf fits on the screen. */
function Shelf({title, books, font, s, cw, lead, gap}: {title: string; books: Book[] | null; font?: string; s: number; cw: number; lead: number; gap: number}) {
  const ff = font ? {fontFamily: font} : null;
  return (
    <View style={{marginBottom: SHELF_GAP}}>
      <View style={{flexDirection: 'row', paddingLeft: lead, alignItems: 'flex-end', minHeight: cw / 0.75 + SHELF_TOP}}>
        {books === null && <Text style={[{fontSize: 17 * s, color: GREY, marginBottom: 20}, ff]}>loading…</Text>}
        {books?.length === 0 && <Text style={[{fontSize: 17 * s, color: GREY, marginBottom: 20}, ff]}>Nothing here yet.</Text>}
        {books?.map(b => (
          <TouchableOpacity key={b.key} onPress={() => (isFolder(b.path) ? openFolder(b.path) : openFile(b.path, b.openPage))} style={{width: cw, marginRight: gap}}>
            <Cover b={b} font={font} s={s} k={Math.min(1, cw / 158)} />
            <View style={{position: 'absolute', right: -4, top: 4, bottom: -4, width: 4, backgroundColor: '#bdbdbd'}} />
          </TouchableOpacity>
        ))}
      </View>
      <View style={{height: 22, backgroundColor: '#5a5a5a', borderBottomWidth: 6, borderColor: '#3a3a3a', marginTop: -4}} />
      <View style={{position: 'absolute', left: Math.max(14, lead + 14), bottom: -28, backgroundColor: '#111111', paddingVertical: 5, paddingHorizontal: 16}}>
        <Text style={[{fontSize: 17 * Math.min(s, 1.3), color: '#ffffff', letterSpacing: 1}, ff]}>{title}</Text>
      </View>
    </View>
  );
}

async function booksFor(kind: ShelfKind, favPaths: string[], starFolders: string[]): Promise<Book[]> {
  if (kind === 'favourites') {
    return Promise.all(favPaths.slice(0, PER_SHELF).map(async p => ({key: p, path: p, mtime: await mtimeOf(p), page0: 0, openPage: 0})));
  }
  if (kind === 'starred') {
    const res = await scanStars(starFolders.length ? starFolders : ['/storage/emulated/0/Note'], 'off', false);
    const out: Book[] = [];
    for (const n of res.notes) for (const pg of n.pages) out.push({key: `${n.file}#${pg.page}`, path: n.file, mtime: n.mtime, page0: pg.page - 1, openPage: pg.page});
    return out.slice(0, PER_SHELF);
  }
  let paths: string[] = [];
  try {
    paths = await recentModifiedFiles(PER_SHELF * 4);
  } catch {
    paths = await readRecent().catch(() => []);
  }
  const want = kind === 'notes' ? (p: string) => /\.note$/i.test(p) : (p: string) => DOC_EXT.test(p);
  const picked = paths.filter(want).slice(0, PER_SHELF);
  return Promise.all(picked.map(async p => ({key: p, path: p, mtime: await mtimeOf(p), page0: -1, openPage: 0})));
}

/** The Bookshelf page: the shelves the user chose in settings, in their order. */
export function RecentShelves({shelves, favPaths, starFolders, nonce, preferNoteCover, font, s = 1}: {shelves: ShelfKind[]; favPaths: string[]; starFolders: string[]; nonce: number; preferNoteCover: boolean; font?: string; s?: number}) {
  const [books, setBooks] = useState<Record<number, Book[] | null>>({});
  const tick = useRefreshTick();
  const visible = usePreviewVisibility();
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const isCurrent = () => alive && previewsAreVisible();
    const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      return Promise.race([p, new Promise<T>(r => (timer = setTimeout(() => r(fallback), ms)))]).finally(() => clearTimeout(timer));
    };
    const fillPreviews = async (kind: ShelfKind, index: number, list: Book[]) => {
      for (const b of list) {
        if (!isCurrent()) return;
        if (isFolder(b.path)) continue;
        const documentCover = DOCUMENT_COVER_EXT.test(b.path);
        if (DOC_EXT.test(b.path) && (!preferNoteCover || !documentCover)) continue;
        let png = kind === 'starred' ? undefined : await fileCoverPreview(b.path, preferNoteCover);
        if (!isCurrent()) return;
        // Only the legacy SDK renderer needs a timeout. The cover worker can
        // finish slowly and still supply the preview without queuing the next job.
        if (!png && !documentCover) png = await withTimeout(pagePreview(b.path, b.mtime, b.page0), 10000, undefined);
        if (!isCurrent()) return;
        if (png) setBooks(cur => ({...cur, [index]: (cur[index] ?? []).map(x => (x.key === b.key ? {...x, png} : x))}));
      }
    };
    // Each shelf feeds its files to one serial render queue as soon as they are listed.
    let queue = Promise.resolve();
    shelves.forEach(async (kind, index) => {
      if (!isCurrent()) return;
      let list: Book[] = [];
      try {
        list = await withTimeout(booksFor(kind, favPaths, starFolders), 15000, [] as Book[]);
      } catch (e: any) {
        log(`shelf ${kind} failed: ${e?.message}`);
      }
      if (!isCurrent()) return;
      log(`shelf ${kind}: ${list.length} covers`);
      setBooks(cur => ({...cur, [index]: list}));
      queue = queue.then(() => fillPreviews(kind, index, list)).catch(e => log(`shelf ${kind} preview failed: ${e?.message}`));
    });
    return () => {
      alive = false;
    };
  }, [nonce, tick, preferNoteCover, visible, shelves.join('|'), favPaths.join('|'), starFolders.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const ff = font ? {fontFamily: font} : null;
  // Size the covers to the screen: as wide as five across allows, but no taller than lets every
  // shelf fit without scrolling (on a Nomad the third shelf used to sit below the screen).
  const [box, setBox] = useState<{w: number; h: number} | null>(null);
  const n = Math.max(1, shelves.length);
  const byWidth = box ? (box.w - 60) / (5 + 4 * 0.17) : 0;
  const byHeight = box ? ((box.h - SHELF_TITLE - 20) / n - SHELF_GAP - PLANK - SHELF_TOP) * 0.75 : 0;
  const cw = box ? Math.max(60, Math.min(byWidth, byHeight)) : 0;
  const gap = cw * 0.17;
  const lead = box ? (box.w - (5 * cw + 4 * gap)) / 2 : 30;
  return (
    <ScrollView style={{flex: 1, backgroundColor: '#ffffff'}} contentContainerStyle={{paddingTop: 16, paddingBottom: 20}} onLayout={e => setBox({w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height})}>
      <Text style={[{fontSize: 34, fontWeight: '300', color: INK, marginLeft: Math.max(16, lead), marginBottom: 26}, ff]}>Bookshelf</Text>
      {box !== null && shelves.map((k, i) => (
        <Shelf key={i} title={SHELF_TITLES[k]} books={books[i] ?? null} font={font} s={s} cw={cw} lead={lead} gap={gap} />
      ))}
    </ScrollView>
  );
}

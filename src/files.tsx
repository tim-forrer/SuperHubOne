/**
 * Files: a file manager page, like SuperSearch a page a button can open.
 * Shows every file and folder, hidden (dot) ones included, on the Supernote's
 * own storage or an SD card. It only reads: it opens notes and documents, shows
 * text files inside the page, and never changes, moves or deletes anything.
 *
 * The firmware lets a plugin look inside only six folders of the internal
 * storage (Note, Document, MyStyle, EXPORT, INBOX, SCREENSHOT; Chauvet's
 * android.os.PluginSecurityManager whitelist) and nothing of the system, so the
 * others are shown as locked rather than as empty.
 */
import React, {useEffect, useState} from 'react';
import {FlatList, NativeModules, ScrollView, Text, TouchableOpacity, View} from 'react-native';

import {openFile, openFolder} from './open';
import {INTERNAL_ROOT, storageRoots, StorageRoot} from './storage';

const {DashboardNative} = NativeModules;
const INK = '#000000';
const GREY = '#6b6b6b';
const HAIR = '#c8c8c8';
/** The internal-storage folders the firmware lets a plugin into. */
const OPEN_TO_PLUGINS = ['Note', 'Document', 'MyStyle', 'EXPORT', 'INBOX', 'SCREENSHOT'];
/** Internal storage outside those six folders: the firmware turns a plugin away. */
function lockedToPlugins(path: string): boolean {
  if (!path.startsWith(INTERNAL_ROOT + '/')) return false;
  const top = path.substring(INTERNAL_ROOT.length + 1).split('/')[0];
  return !OPEN_TO_PLUGINS.includes(top);
}
/** What the Supernote's own readers open: a tap opens these there. */
const OPENABLE = /\.(note|pdf|epub|cbz|fb2|xps|txt|doc|docx|mark)$/i;
const PEEK = 96 * 1024; // the most of a text file shown in the page

interface Entry {
  name: string;
  path: string;
  isDir: boolean;
  mtime: number;
  size: number;
  hidden: boolean;
  readable: boolean;
  link: boolean;
}
type Sort = 'name' | 'newest' | 'size';
const SORTS: Sort[] = ['name', 'newest', 'size'];
const SORT_LABEL: Record<Sort, string> = {name: 'Name', newest: 'Newest', size: 'Largest'};

// Kept between visits while SuperHubOne stays loaded, so the page reopens where it was.
const remembered = {dir: INTERNAL_ROOT, hidden: true, sort: 'name' as Sort};

export function bytes(n: number): string {
  if (n < 0) return '';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

function when(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const parentOf = (p: string) => p.substring(0, p.lastIndexOf('/')) || '/';
const glyph = (e: Entry) => (e.isDir ? (e.link ? '⤷' : lockedToPlugins(e.path) ? '🔒' : '📁') : /\.pdf$/i.test(e.name) ? '📕' : /\.epub$/i.test(e.name) ? '📗' : /\.note$/i.test(e.name) ? '✎' : '📄');

function sorted(list: Entry[], sort: Sort): Entry[] {
  const byName = (a: Entry, b: Entry) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base', numeric: true});
  const cmp = sort === 'newest' ? (a: Entry, b: Entry) => b.mtime - a.mtime || byName(a, b) : sort === 'size' ? (a: Entry, b: Entry) => b.size - a.size || byName(a, b) : byName;
  return [...list].sort((a, b) => (a.isDir === b.isDir ? cmp(a, b) : a.isDir ? -1 : 1));
}

function Chip({label, on, disabled, onPress, s}: {label: string; on?: boolean; disabled?: boolean; onPress: () => void; s: number}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={{borderWidth: 2, borderColor: disabled ? '#b0b0b0' : INK, backgroundColor: on ? INK : '#ffffff', borderRadius: 10, paddingVertical: 8, paddingHorizontal: 14, marginRight: 8, marginBottom: 8}}>
      <Text style={{fontSize: 17 * Math.min(s, 1.3), fontWeight: '700', color: on ? '#ffffff' : disabled ? '#b0b0b0' : INK}}>{label}</Text>
    </TouchableOpacity>
  );
}

/** A file that isn't a note or document: its details, and its text when it has any. */
function FileView({e, onBack, font, s}: {e: Entry; onBack: () => void; font?: string; s: number}) {
  const [peek, setPeek] = useState<any>(null);
  const ff = font ? {fontFamily: font} : null;
  useEffect(() => {
    Promise.resolve(DashboardNative?.readTextHead?.(e.path, PEEK))
      .then(r => setPeek(r ?? {ok: false}))
      .catch(err => setPeek({ok: false, error: String(err?.message ?? err)}));
  }, [e.path]);
  return (
    <View style={{flex: 1, paddingHorizontal: 8}}>
      <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 10}}>
        <Chip label="⬅  Back to the folder" onPress={onBack} s={s} />
        {OPENABLE.test(e.name) && <Chip label="Open" onPress={() => void openFile(e.path, 0)} s={s} />}
      </View>
      <Text style={[{fontSize: 24 * Math.min(s, 1.4), fontWeight: '700', color: INK}, ff]}>{e.name}</Text>
      <Text style={[{fontSize: 16 * s, color: GREY, marginTop: 4}, ff]}>
        {e.path}
        {'\n'}
        {bytes(e.size)} · changed {when(e.mtime)}
        {e.hidden ? ' · hidden' : ''}
        {e.readable ? '' : ' · not readable'}
      </Text>
      <View style={{flex: 1, borderTopWidth: 2, borderColor: INK, marginTop: 12}}>
        {peek === null && <Text style={{fontSize: 17 * s, color: GREY, marginTop: 10}}>reading…</Text>}
        {peek && !peek.ok && <Text style={{fontSize: 17 * s, color: INK, marginTop: 10}}>This file can't be read here{peek.error ? ` (${peek.error})` : ''}.</Text>}
        {peek?.ok && peek.binary && <Text style={{fontSize: 17 * s, color: INK, marginTop: 10}}>Not a text file (a picture, an app, a database or similar), so there is nothing to show here.</Text>}
        {peek?.ok && !peek.binary && (
          <ScrollView style={{flex: 1}}>
            <Text style={{fontFamily: 'monospace', fontSize: 16 * Math.min(s, 1.3), color: INK, paddingVertical: 10}}>{peek.text || '(empty)'}</Text>
            {peek.cut && <Text style={{fontSize: 16 * s, color: GREY, marginBottom: 20}}>Only the first {bytes(PEEK)} of {bytes(peek.size)} are shown.</Text>}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

export function FilesPage({font, s = 1}: {font?: string; s?: number}) {
  const [dir, setDir] = useState(remembered.dir);
  const [items, setItems] = useState<Entry[] | null>(null);
  const [ok, setOk] = useState(true);
  const [showHidden, setShowHidden] = useState(remembered.hidden);
  const [sort, setSort] = useState<Sort>(remembered.sort);
  const [roots, setRoots] = useState<StorageRoot[]>([{label: 'Internal', root: INTERNAL_ROOT}]);
  const [file, setFile] = useState<Entry | null>(null);
  const ff = font ? {fontFamily: font} : null;

  const load = async (d: string) => {
    remembered.dir = d;
    setDir(d);
    setItems(null);
    setFile(null);
    try {
      if (lockedToPlugins(d)) {
        setOk(false);
        setItems([]);
        return;
      }
      const r: any = await DashboardNative.listDirDetailed(d);
      setOk(!!r?.ok);
      setItems(r?.items ?? []);
    } catch {
      setOk(false);
      setItems([]);
    }
  };
  useEffect(() => {
    load(remembered.dir);
    storageRoots().then(setRoots).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (file) return <FileView e={file} onBack={() => setFile(null)} font={font} s={s} />;

  const all = items ?? [];
  const hiddenCount = all.filter(e => e.hidden).length;
  const shown = sorted(showHidden ? all : all.filter(e => !e.hidden), sort);
  const onStorage = dir.startsWith('/storage/');
  const locked = lockedToPlugins(dir);
  const place = roots.find(r => dir === r.root || dir.startsWith(r.root + '/'))?.root;
  const atRoot = !place || dir === place;
  const tap = (e: Entry) => {
    if (e.isDir) load(e.path);
    else if (/\.(note|pdf|epub|cbz|fb2|xps|doc|docx)$/i.test(e.name)) void openFile(e.path, 0);
    else setFile(e);
  };
  const toggleHidden = () => {
    remembered.hidden = !showHidden;
    setShowHidden(!showHidden);
  };
  const nextSort = () => {
    const n = SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length];
    remembered.sort = n;
    setSort(n);
  };

  return (
    <View style={{flex: 1}}>
      <View style={{borderBottomWidth: 2, borderColor: INK, paddingBottom: 8, marginHorizontal: 8, marginTop: 10}}>
        <Text style={[{fontSize: 30 * Math.min(s, 1.4), fontWeight: '700', color: INK}, ff]}>Files</Text>
        <Text style={[{fontSize: 17 * s, color: INK, marginTop: 4, fontWeight: '600'}, ff]} numberOfLines={2}>
          {dir}
        </Text>
        <Text style={[{fontSize: 16 * s, color: GREY, marginTop: 2}, ff]}>
          {items === null
            ? 'loading…'
            : locked
              ? "Supernote doesn't let plugins look inside this folder."
              : !ok
                ? "This folder can't be read from here."
                : `${shown.length} item${shown.length === 1 ? '' : 's'}${hiddenCount ? ` · ${hiddenCount} hidden${showHidden ? ', shown in grey' : ', not shown'}` : ''} · read only, nothing is changed`}
        </Text>
      </View>
      <View style={{flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingTop: 10}}>
        {roots.map(r => (
          <Chip key={r.root} label={r.label} on={place === r.root} onPress={() => load(r.root)} s={s} />
        ))}
      </View>
      <View style={{flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8}}>
        <Chip label="⬆  Up" disabled={atRoot} onPress={() => load(parentOf(dir))} s={s} />
        <Chip label={showHidden ? 'Hidden files: shown' : 'Hidden files: not shown'} on={showHidden} onPress={toggleHidden} s={s} />
        <Chip label={`Sort: ${SORT_LABEL[sort]}`} onPress={nextSort} s={s} />
        {onStorage && ok && <Chip label="Open in Supernote Files" onPress={() => void openFolder(dir)} s={s} />}
      </View>
      <FlatList
        style={{flex: 1, borderTopWidth: 2, borderColor: INK, marginHorizontal: 8}}
        data={shown}
        keyExtractor={e => e.path}
        initialNumToRender={20}
        windowSize={5}
        ListEmptyComponent={items !== null && ok ? <Text style={{fontSize: 17 * s, color: GREY, marginTop: 14}}>{all.length ? 'Only hidden files here.' : 'This folder is empty.'}</Text> : null}
        renderItem={({item: e}) => (
          <TouchableOpacity onPress={() => tap(e)} style={{minHeight: 70, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: HAIR, paddingHorizontal: 4}}>
            <Text style={{fontSize: 26, width: 46, color: e.hidden ? GREY : INK}}>{glyph(e)}</Text>
            <View style={{flex: 1}}>
              <Text style={[{fontSize: 18 * s, color: e.hidden ? GREY : INK, fontWeight: e.isDir ? '700' : '400', fontStyle: e.hidden ? 'italic' : 'normal'}, ff]} numberOfLines={1}>
                {e.name}
              </Text>
              <Text style={[{fontSize: 15.5 * s, color: GREY}, ff]} numberOfLines={1}>
                {[e.isDir ? (e.link ? 'linked folder' : lockedToPlugins(e.path) ? 'folder · locked to plugins' : 'folder') : bytes(e.size), when(e.mtime), e.hidden ? 'hidden' : '', e.readable ? '' : 'not readable'].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

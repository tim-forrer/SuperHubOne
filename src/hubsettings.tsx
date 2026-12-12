/**
 * SuperHubOne settings, in three steps the first time: (1) confirm the tablet (read from the screen size),
 * (2) choose a look from a gallery of large previews, (3) that look's own settings, with the settings every
 * look shares below them. After set-up the cog opens straight onto step 3; the gallery is one tap away.
 * Large type and big tap targets throughout.
 */
import React, {useEffect, useRef, useState} from 'react';
import {Image, NativeModules, ScrollView, Text, TextInput, TouchableOpacity, useWindowDimensions, View} from 'react-native';

import {
  DashboardConfig,
  DockItem,
  defaultDock,
  dockOf,
  deleteProfile,
  deviceTag,
  listProfiles,
  loadConfig,
  loadProfile,
  saveConfig,
  saveProfile,
  TextScale,
} from './config';
import {DockPicture, OPENABLE, OWN_ICON_FILL, OwnIcon, SHELF_TITLES, USER_ICON_DIR} from './home';
import {ICONSETS} from './looks/icons';
import {detectedNomad, lookInfo, LOOKS, nomadLayout, PREVIEWS} from './looks';
import {buttonPicture} from './looks/icons';
import {SHELF_KINDS} from './config';
import type {LookId, ScreenChoice} from './config';
import {leavePlugin} from './bubble';
import {setRoute} from './route';
import {storageRoots, StorageRoot, SD_SYSTEM_DIR} from './storage';
import {systemTemplates} from './open';

const {DashboardNative} = NativeModules;
const ROOT = '/storage/emulated/0';
const INK = '#000000';
const GREY = '#555555';

// ---- type scale: large, sized for a finger --------------------------------------
export const T = {title: 30, h: 26, body: 21, small: 18, btn: 21};

export const st = {
  card: {borderWidth: 1.5, borderColor: '#c8c8c8', borderRadius: 24, padding: 22, marginBottom: 22, backgroundColor: '#ffffff'},
  h: {fontSize: T.h, fontWeight: '700' as const, color: INK, marginBottom: 6},
  p: {fontSize: T.small, color: GREY, marginBottom: 12, lineHeight: 26},
  label: {fontSize: T.body, fontWeight: '600' as const, color: INK, marginTop: 14, marginBottom: 8},
  row: {flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const},
};

export function Btn({label, onPress, on, primary, disabled, wide}: {label: string; onPress: () => void; on?: boolean; primary?: boolean; disabled?: boolean; wide?: boolean}) {
  const dark = on || primary;
  return (
    <TouchableOpacity
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 60,
        minWidth: wide ? 200 : 60,
        paddingHorizontal: 20,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 30,
        backgroundColor: dark ? INK : '#ececec',
        marginRight: 10,
        marginBottom: 10,
      }}>
      <Text style={{fontSize: T.btn, fontWeight: '600', color: disabled ? '#bbbbbb' : dark ? '#ffffff' : INK}}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Choice<V extends string>({options, value, onChange}: {options: {v: V; label: string}[]; value: V; onChange: (v: V) => void}) {
  return (
    <View style={st.row}>
      {options.map(o => (
        <Btn key={o.v} label={o.label} on={o.v === value} onPress={() => onChange(o.v)} />
      ))}
    </View>
  );
}

function Card({title, note, children}: {title: string; note?: string; children: React.ReactNode}) {
  return (
    <View style={st.card}>
      <Text style={st.h}>{title}</Text>
      {note ? <Text style={st.p}>{note}</Text> : null}
      {children}
    </View>
  );
}

/** A full-screen chooser with a big title and a big Cancel. */
function Screen({title, onClose, right, children}: {title: string; onClose: () => void; right?: React.ReactNode; children: React.ReactNode}) {
  return (
    <View style={{flex: 1, backgroundColor: '#ffffff', padding: 20}}>
      <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 14}}>
        <Text style={{fontSize: T.title, fontWeight: '700', color: INK, flex: 1}} numberOfLines={1}>
          {title}
        </Text>
        {right}
        <Btn label="Cancel" onPress={onClose} />
      </View>
      {children}
    </View>
  );
}

// ---- what a button opens ---------------------------------------------------------
const PAGES: {v: string; label: string; note: string}[] = [
  {v: 'favourites', label: 'Favourites', note: 'your chosen notes and folders (set below)'},
  {v: 'stars', label: 'Starred pages', note: 'every page you drew a five-point star on'},
  {v: 'keywords', label: 'Keywords', note: 'the keywords in your notes'},
  {v: 'search', label: 'Search', note: 'search names, keywords and headings'},
  {v: 'supersearch', label: 'SuperSearch', note: 'also your handwriting, text boxes and writing on PDFs, and what you wrote on any day'},
  {v: 'files', label: 'Files', note: "doesn't do much: Supernote only lets plugins into Note, Document, MyStyle, EXPORT, INBOX and SCREENSHOT, so you can see which other folders are on the tablet but not what's in them (read only)"},
  {v: 'clips', label: 'Note Clips', note: 'snippets you lassoed and clipped'},
  {v: 'todo', label: 'To-do', note: 'tasks you captured from notes'},
  {v: 'recent', label: 'Bookshelf', note: 'three shelves you choose: recent notes, recent reading, favourites, starred pages'},
  {v: 'close', label: 'Close SuperHubOne', note: 'the same as the ⌄ fold button: back to where you were, with the floating house'},
];

const short = (p: string) => p.replace(ROOT, '').replace(/^\//, '') || 'Internal storage';
const baseName = (p: string) => p.substring(p.lastIndexOf('/') + 1).replace(/\.(note|pdf|epub)$/i, '');

function describe(d: DockItem): string {
  switch (d.kind) {
    case 'none':
      return 'Nothing yet';
    case 'folder':
      return 'Folder: ' + short(d.path);
    case 'note':
      return 'File: ' + short(d.path);
    case 'app':
      return 'App: ' + (d.appLabel || d.component.split('/')[0]);
    case 'today':
      return "Today's notebook in " + short(d.root);
    case 'newest':
      return 'Newest file in ' + short(d.root);
    case 'block':
      return 'SuperHubOne page: ' + (PAGES.find(p => p.v === d.block)?.label ?? d.block);
    case 'create':
      return (d.doc ? 'A new typed document in ' : 'A new note in ') + short(d.folder);
  }
}

// ---- pickers ------------------------------------------------------------------------
async function listDirSorted(d: string): Promise<any[]> {
  try {
    let list: any[] = (await DashboardNative.listDir(d)) ?? [];
    list = list.filter(e => !e.name.startsWith('.'));
    if (!d.startsWith(ROOT)) list = list.filter(e => !(e.isDir && SD_SYSTEM_DIR.test(e.name)));
    list.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    return list;
  } catch {
    return [];
  }
}

/** Pick a folder (mode 'folder') or a file (mode 'file'). One tap on a file picks it. */
export function PathPicker({mode, start, onPick, onClose}: {mode: 'folder' | 'file'; start?: string; onPick: (path: string) => void; onClose: () => void}) {
  const [dir, setDir] = useState(start ?? ROOT + '/Note');
  const [items, setItems] = useState<any[] | null>(null);
  const [roots, setRoots] = useState<StorageRoot[]>([]);
  const load = async (d: string) => {
    setItems(null);
    setDir(d);
    setItems(await listDirSorted(d));
  };
  useEffect(() => {
    load(dir);
    storageRoots().then(setRoots).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const root = roots.find(r => dir === r.root || dir.startsWith(r.root + '/'))?.root ?? ROOT;
  const atRoot = dir === root;
  const shown = (items ?? []).filter(e => e.isDir || (mode === 'file' && OPENABLE.test(e.name)));
  return (
    <Screen title={mode === 'folder' ? 'Choose a folder' : 'Choose a file'} onClose={onClose}>
      {roots.length > 1 && (
        <View style={st.row}>
          {roots.map(r => (
            <Btn key={r.root} label={r.label} on={r.root === root} onPress={() => load(r.root)} />
          ))}
        </View>
      )}
      <View style={st.row}>
        <Btn label="⬆  Up" disabled={atRoot} onPress={() => load(dir.substring(0, dir.lastIndexOf('/')) || root)} />
        {mode === 'folder' && <Btn primary label="✓  Use this folder" onPress={() => onPick(dir)} />}
      </View>
      <Text style={{fontSize: T.body, color: INK, fontWeight: '600', marginVertical: 8}}>{short(dir)}</Text>
      <ScrollView style={{flex: 1, borderTopWidth: 2, borderColor: INK}}>
        {items === null && <Text style={st.p}>loading…</Text>}
        {items !== null && shown.length === 0 && <Text style={[st.p, {marginTop: 12}]}>{mode === 'file' ? 'No notes or documents here.' : 'No folders inside.'}</Text>}
        {shown.map(e => (
          <TouchableOpacity
            key={e.path}
            onPress={() => (e.isDir ? load(e.path) : onPick(e.path))}
            style={{minHeight: 72, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#cccccc', paddingHorizontal: 6}}>
            <Text style={{fontSize: 26, width: 46}}>{e.isDir ? '📁' : '📄'}</Text>
            <Text style={{fontSize: T.body, color: INK, flex: 1}} numberOfLines={1}>
              {e.name}
            </Text>
            {e.isDir && <Text style={{fontSize: 28, color: GREY}}>›</Text>}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Screen>
  );
}

/** Launcher entries that are not apps a person would open from a home button
 *  (Android internals, Ratta services, and the camera app: the tablet has no camera). */
const NOT_APPS =
  /camera|com\.android\.settings|documentsui|inputmethod|pluginhost|supernote\.unlock|supernote\.background|factorytest|screencast|supernote\.launcher|serverlink|drawpath/i;

function AppPicker({onPick, onClose}: {onPick: (a: {label: string; component: string}) => void; onClose: () => void}) {
  const [apps, setApps] = useState<{label: string; component: string}[] | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const list: any[] = (await DashboardNative.listLaunchableApps()) ?? [];
        const seen = new Set<string>();
        const out = list
          .map(a => ({label: String(a.label ?? ''), component: String(a.component ?? '')}))
          .filter(a => a.component && !NOT_APPS.test(a.component) && !seen.has(a.component) && seen.add(a.component));
        out.sort((a, b) => a.label.localeCompare(b.label));
        setApps(out);
      } catch {
        setApps([]);
      }
    })();
  }, []);
  return (
    <Screen title="Choose an app" onClose={onClose}>
      <Text style={st.p}>The apps installed on this Supernote.</Text>
      <ScrollView style={{flex: 1, borderTopWidth: 2, borderColor: INK}}>
        {apps === null && <Text style={st.p}>loading…</Text>}
        {apps?.map(a => (
          <TouchableOpacity
            key={a.component}
            onPress={() => onPick(a)}
            style={{minHeight: 72, justifyContent: 'center', borderBottomWidth: 1, borderColor: '#cccccc', paddingHorizontal: 10}}>
            <Text style={{fontSize: T.body, color: INK}}>{a.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Screen>
  );
}

function Backups({cfg, onLoad, onClose}: {cfg: DashboardConfig; onLoad: (c: DashboardConfig) => void; onClose: () => void}) {
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const reload = () => listProfiles().then(setNames).catch(() => setNames([]));
  useEffect(() => void reload(), []);
  const save = async () => {
    const n = name.trim() || new Date().toISOString().slice(0, 16).replace('T', ' ');
    await saveProfile(n, cfg);
    setName('');
    setMsg(`Saved “${n}”.`);
    reload();
  };
  return (
    <Screen title="Saved copies of your settings" onClose={onClose}>
      <Text style={st.p}>
        Save a copy of all your SuperHubOne settings under a name, and bring it back at any time. Copies are kept in MyStyle/Plugins/SuperHubOne/profiles.json, so they survive
        updates and reinstalls. SuperHubOne also keeps an automatic backup of the last settings it saved.
      </Text>
      <View style={st.row}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Name (optional)"
          placeholderTextColor="#999999"
          showSoftInputOnFocus
          style={{flex: 1, minWidth: 260, minHeight: 64, fontSize: T.body, borderWidth: 2, borderColor: INK, borderRadius: 12, paddingHorizontal: 14, marginRight: 10, marginBottom: 10, color: INK}}
        />
        <Btn primary label="Save a copy" onPress={save} />
      </View>
      {msg ? <Text style={[st.p, {color: INK}]}>{msg}</Text> : null}
      <ScrollView style={{flex: 1, borderTopWidth: 2, borderColor: INK}}>
        {names.length === 0 && <Text style={[st.p, {marginTop: 12}]}>No saved copies yet.</Text>}
        {names.map(n => (
          <View key={n} style={{minHeight: 76, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#cccccc'}}>
            <Text style={{fontSize: T.body, color: INK, flex: 1}} numberOfLines={1}>
              {n}
            </Text>
            <Btn
              label="Use this"
              onPress={async () => {
                const c = await loadProfile(n);
                if (c) onLoad(c);
              }}
            />
            <Btn
              label="Delete"
              onPress={async () => {
                await deleteProfile(n);
                reload();
              }}
            />
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

// ---- one home button ---------------------------------------------------------------
type Picker = {kind: 'folder' | 'file' | 'today' | 'newest' | 'create' | 'createdoc' | 'app' | 'favourite-file' | 'favourite-folder' | 'scan-folder'} | {kind: 'backups'} | null;

function NameField({value, onSave}: {value: string; onSave: (v: string) => void}) {
  const [t, setT] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setT(value), [value]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return (
    <TextInput
      value={t}
      onChangeText={v => {
        setT(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => onSave(v.trim()), 600);
      }}
      onBlur={() => onSave(t.trim())}
      onSubmitEditing={() => onSave(t.trim())}
      placeholder="Type a name"
      placeholderTextColor="#999999"
      showSoftInputOnFocus
      returnKeyType="done"
      autoCorrect={false}
      style={{minHeight: 68, fontSize: 24, borderWidth: 1.5, borderColor: '#c8c8c8', borderRadius: 18, paddingHorizontal: 18, color: INK, backgroundColor: '#ffffff'}}
    />
  );
}

function ButtonEditor({i, d, n, setItem, swap, clear, openPicker, userIcons, rescanIcons, look}: {
  look: LookId;
  i: number;
  d: DockItem;
  n: number;
  setItem: (d: DockItem) => void;
  swap: (k: number) => void;
  clear: () => void;
  openPicker: (p: Picker) => void;
  userIcons: string[];
  rescanIcons: () => void;
}) {
  const [pages, setPages] = useState(false);
  const [pics, setPics] = useState(false);
  const base = {label: d.label, glyph: d.glyph, icon: d.icon};
  const names = lookInfo(look).slotNames;
  const gamer = !!names; // a console: named buttons, no pictures
  const icons = [...userIcons, ...Object.keys(ICONSETS[look] ?? {}).sort()];
  return (
    <View style={[st.card, {borderColor: INK}]}>
      <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 6}}>
        {!gamer && <LookPicture look={look} d={d} size={110} />}
        <View style={{flex: 1, marginLeft: gamer ? 0 : 16}}>
          <Text style={{fontSize: T.h, fontWeight: '700', color: INK}}>{names?.[i] ?? `Button ${i + 1}`}</Text>
          <Text style={{fontSize: T.small, color: GREY, marginTop: 4}}>{describe(d)}</Text>
        </View>
      </View>

      <Text style={st.label}>Name</Text>
      <NameField value={d.label} onSave={v => v !== d.label && setItem({...d, label: v})} />

      <Text style={st.label}>Opens</Text>
      <View style={st.row}>
        <Btn label="Folder" on={d.kind === 'folder'} onPress={() => openPicker({kind: 'folder'})} />
        <Btn label="Note or document" on={d.kind === 'note'} onPress={() => openPicker({kind: 'file'})} />
        <Btn label="App" on={d.kind === 'app'} onPress={() => openPicker({kind: 'app'})} />
        <Btn label="SuperHubOne page" on={d.kind === 'block' || pages} onPress={() => setPages(p => !p)} />
        <Btn label="Today's notebook" on={d.kind === 'today'} onPress={() => openPicker({kind: 'today'})} />
        <Btn label="Newest file in a folder" on={d.kind === 'newest'} onPress={() => openPicker({kind: 'newest'})} />
        <Btn label="New note" on={d.kind === 'create' && !d.doc} onPress={() => openPicker({kind: 'create'})} />
        <Btn label="New typed document" on={d.kind === 'create' && !!d.doc} onPress={() => openPicker({kind: 'createdoc'})} />
      </View>
      {d.kind === 'create' && !d.doc && (
        <>
          <Text style={st.label}>When tapped</Text>
          <Choice
            options={[{v: 'ask', label: 'Let me choose each time'}, {v: 'go', label: 'Make it straight away'}]}
            value={d.ask === false ? 'go' : 'ask'}
            onChange={v => setItem({...d, ask: v === 'ask'})}
          />
          {d.ask === false ? (
            <NewNoteOptions d={d} setItem={setItem} />
          ) : (
            <Text style={st.p}>Tapping the button opens a New note screen where you choose the name, folder ({short(d.folder)} to start with), page style, handwriting recognition and orientation.</Text>
          )}
        </>
      )}
      {d.kind === 'create' && d.doc && (
        <Text style={st.p}>
          Makes a new document in {short(d.folder)} and opens it in the Supernote's document editor, where you type instead of write. Tap “New typed document” again to choose another folder.
        </Text>
      )}
      {pages && (
        <View style={{marginTop: 4}}>
          {PAGES.map(p => (
            <TouchableOpacity
              key={p.v}
              onPress={() => {
                setItem({...base, kind: 'block', block: p.v as any, label: d.label || p.label});
                setPages(false);
              }}
              style={{minHeight: 68, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#cccccc'}}>
              <Text style={{fontSize: T.body, fontWeight: '700', color: INK, width: 200}}>
                {d.kind === 'block' && d.block === p.v ? '✓ ' : ''}
                {p.label}
              </Text>
              <Text style={{fontSize: T.small, color: GREY, flex: 1}}>{p.note}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {d.kind === 'today' && (
        <Text style={st.p}>
          Opens today's notebook in this folder: a notebook named by date, like {short(d.root)}/{new Date().getFullYear()}/
          {new Date().toISOString().slice(0, 10)}.note. Handy for a planner or journal with one notebook per day.
        </Text>
      )}
      {d.kind === 'newest' && (
        <Text style={st.p}>
          Opens whichever file in {short(d.root)} arrived or changed most recently, whatever it is called: a note, PDF, EPUB or any other document the Supernote opens. Handy when another app drops a new file there every day. Notes open where you left off, documents on page 1.
        </Text>
      )}

      {!gamer && <>
      <Text style={st.label}>Picture</Text>
      <View style={st.row}>
        <Btn label={pics ? 'Hide pictures' : 'Choose a picture'} onPress={() => setPics(p => !p)} />
      </View>
      {pics && (
        <>
          <View style={{borderWidth: 1.5, borderColor: '#c8c8c8', borderRadius: 14, padding: 14, marginBottom: 12}}>
            <Text style={[st.p, {marginTop: 0}]}>
              <Text style={{fontWeight: '700'}}>Your own pictures:</Text> copy PNG or JPG files into the folder{' '}
              <Text style={{fontWeight: '700'}}>MyStyle/SuperHubOne/Icons</Text> on this Supernote, then tap Look again. They come first below, drawn the same size as the built-in icons (any empty border is trimmed off). Dark lines on white look best.
            </Text>
            <View style={[st.row, {alignItems: 'center'}]}>
              <Btn label="Look again" onPress={rescanIcons} />
              <Text style={{fontSize: T.small, color: GREY, marginLeft: 12}}>{userIcons.length ? `${userIcons.length} found` : 'None found yet'}</Text>
            </View>
          </View>
          <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
            {icons.map(name => {
              const on = name === d.icon;
              return (
                <TouchableOpacity
                  key={name}
                  onPress={() => {
                    setItem({...d, icon: name});
                    setPics(false);
                  }}
                  style={{width: '20%', alignItems: 'center', paddingVertical: 8, borderWidth: on ? 3 : 0, borderColor: INK, borderRadius: 12}}>
                  <LookPicture look={look} d={{...d, icon: name}} size={96} />
                  <Text style={{fontSize: 15, color: INK}} numberOfLines={1}>
                    {name.startsWith('/') ? baseName(name).replace(/\.(png|jpe?g)$/i, '') : name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
      </>}

      <Text style={st.label}>{gamer ? 'Move to another button' : 'Place on the home screen'}</Text>
      <Text style={[st.p, {marginBottom: 6}]}>{gamer ? 'Swaps with whatever that button opens now.' : '1–5 top row, 6–10 bottom row. Choosing a place swaps with the button there.'}</Text>
      <View style={st.row}>
        {Array.from({length: n}).map((_, k) => (
          <Btn key={k} label={names?.[k] ?? String(k + 1)} on={k === i} onPress={() => swap(k)} />
        ))}
      </View>

      <View style={[st.row, {marginTop: 10}]}>
        <Btn label="Empty this button" onPress={clear} />
      </View>
    </View>
  );
}

/** Options for a New note button: where it goes, its page style, recognition. */
function NewNoteOptions({d, setItem}: {d: Extract<DockItem, {kind: 'create'}>; setItem: (d: DockItem) => void}) {
  const [styles, setStyles] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && styles === null) systemTemplates().then(setStyles);
  }, [open, styles]);
  const nice = (n: string) => n.replace(/^style_/, '').replace(/_/g, ' ');
  return (
    <View style={{marginTop: 4}}>
      <Text style={st.p}>
        Makes a new notebook in {short(d.folder)}, named with today's date and time like the Supernote does, and opens it. Tap “New note” again to choose another folder.
      </Text>
      <Text style={st.label}>Page style</Text>
      <View style={st.row}>
        <Btn label={d.template ? nice(d.template) : 'Plain white'} on onPress={() => setOpen(o => !o)} />
        <Btn label={open ? 'Hide styles' : 'Choose a style'} onPress={() => setOpen(o => !o)} />
      </View>
      {open && (
        <View>
          {styles === null && <Text style={st.p}>loading…</Text>}
          {styles?.map(n => (
            <TouchableOpacity
              key={n}
              onPress={() => {
                setItem({...d, template: n});
                setOpen(false);
              }}
              style={{minHeight: 64, justifyContent: 'center', borderBottomWidth: 1, borderColor: '#cccccc'}}>
              <Text style={{fontSize: T.body, color: INK}}>
                {n === d.template ? '✓ ' : ''}
                {nice(n)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <Text style={st.label}>Handwriting recognition while you write</Text>
      <Choice options={[{v: 'off', label: 'Off'}, {v: 'on', label: 'On'}]} value={d.recognition ? 'on' : 'off'} onChange={v => setItem({...d, recognition: v === 'on'})} />
    </View>
  );
}

// ---- a button's picture as it looks in the chosen look -------------------------------------
/** Pencil sketch and Minimal draw their own; the drawn looks show their icon on white in a thin frame. */
function LookPicture({look, d, size}: {look: LookId; d: DockItem; size: number}) {
  if (look === 'pencil' || look === 'minimal') return <DockPicture d={d} size={size} look={look} />;
  const {src, own} = buttonPicture(look, d.icon);
  return (
    <View style={{width: size, height: size, borderRadius: 14, borderWidth: 1.5, borderColor: '#c8c8c8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff', overflow: 'hidden'}}>
      {own && d.icon ? (
        <OwnIcon path={d.icon} box={size * OWN_ICON_FILL.settings} />
      ) : src ? (
        <Image source={src} style={{width: size * 0.62, height: size * 0.62}} resizeMode="contain" fadeDuration={0} />
      ) : (
        <Text style={{fontSize: size * 0.34, color: '#9a9a9a', fontWeight: '200'}}>{d.kind === 'none' ? '+' : d.glyph}</Text>
      )}
    </View>
  );
}

// ---- the settings pages ---------------------------------------------------------------------
async function listUserIcons(): Promise<string[]> {
  try {
    const list: any[] = (await DashboardNative.listDir(USER_ICON_DIR)) ?? [];
    return list
      .filter(e => !e.isDir && /\.(png|jpe?g)$/i.test(e.name))
      .map(e => e.path as string)
      .sort();
  } catch {
    return [];
  }
}

/** The bar along the top of every settings page: a title, then Back (or Done) and Close. */
function TopBar({title, step, onBack, backLabel = 'Back'}: {title: string; step?: string; onBack?: () => void; backLabel?: string}) {
  return (
    <View style={{flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1.5, borderColor: '#c8c8c8'}}>
      <View style={{flex: 1}}>
        {step ? <Text style={{fontSize: 15, letterSpacing: 2, color: GREY, marginBottom: 2}}>{step.toUpperCase()}</Text> : null}
        <Text style={{fontSize: T.title, fontWeight: '700', color: INK}} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {onBack && <Btn primary={backLabel === 'Done'} label={backLabel} onPress={onBack} />}
      <Btn label="Close" onPress={() => leavePlugin()} />
    </View>
  );
}

/** A tablet drawn as an outline at its real relative size, with its name: the choice on step 1. */
function TabletChoice({name, sub, w, on, detected, onPress}: {name: string; sub: string; w: number; on: boolean; detected: boolean; onPress: () => void}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingVertical: 26, paddingHorizontal: 12, marginHorizontal: 8, borderRadius: 24, borderWidth: on ? 3 : 1.5, borderColor: on ? INK : '#c8c8c8', backgroundColor: '#ffffff'}}>
      <View style={{width: w, height: (w * 4) / 3, borderRadius: 16, borderWidth: 3, borderColor: INK, padding: 10, marginBottom: 18}}>
        <View style={{flex: 1, borderWidth: 1.5, borderColor: '#9a9a9a', borderRadius: 4}} />
      </View>
      <Text style={{fontSize: T.h, fontWeight: '700', color: INK}}>{name}</Text>
      <Text style={{fontSize: T.small, color: GREY, marginTop: 4}}>{sub}</Text>
      <View style={{height: 40, justifyContent: 'center', marginTop: 8}}>
        {detected ? (
          <Text style={{fontSize: 16, fontWeight: '700', color: on ? '#ffffff' : INK, backgroundColor: on ? INK : '#ececec', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, overflow: 'hidden'}}>THIS SUPERNOTE</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

type Step = 'device' | 'gallery' | 'look';

export function HubSettings(): React.JSX.Element {
  const [cfg, setCfg] = useState<DashboardConfig | null>(null);
  const [step, setStep] = useState<Step>('look');
  const [sel, setSel] = useState(0);
  const [picker, setPicker] = useState<Picker>(null);
  const [userIcons, setUserIcons] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const {width: screenW} = useWindowDimensions();
  const [tag, setTag] = useState('');
  useEffect(() => void deviceTag().then(setTag), []);
  const scroller = useRef<ScrollView | null>(null);
  useEffect(() => {
    loadConfig().then(c => {
      setCfg(c);
      if (!c.home.setupDone) setStep('device');
    });
    listUserIcons().then(setUserIcons);
    // make the folder people drop their own icons into, so it is there to find
    DashboardNative?.writeFile?.(`${USER_ICON_DIR}/README.txt`, 'Put your own SuperHubOne icons here: PNG or JPG files. In SuperHubOne settings, pick a button, tap Choose a picture, then Look again.\n').catch(() => {});
  }, []);

  // The settings live in memory (config.ts), so a change is seen at once by the home screen and the
  // file is written in the background; leaving settings needs no waiting.
  const latest = useRef<DashboardConfig | null>(null);
  latest.current = cfg;
  const update = (fn: (c: DashboardConfig) => void) => {
    if (!latest.current) return;
    const next: DashboardConfig = JSON.parse(JSON.stringify(latest.current));
    fn(next);
    latest.current = next;
    setCfg(next);
    saveConfig(next);
  };
  const done = () => setRoute('dashboard');
  if (!cfg) return <View style={{flex: 1, backgroundColor: '#fff'}}><Text style={[st.p, {margin: 30}]}>loading…</Text></View>;

  const home = cfg.home;
  const look: LookId = home.look ?? 'minimal';
  const nomad = nomadLayout(home.screen);
  const isNomadHere = detectedNomad();
  const go = (s: Step) => {
    setStep(s);
    scroller.current?.scrollTo?.({y: 0, animated: false});
  };

  // ---------------------------------------------------------------- step 1: which tablet
  if (step === 'device') {
    const choice: ScreenChoice = home.screen ?? 'auto';
    const showNomad = choice === 'nomad' || (choice === 'auto' && isNomadHere);
    const pick = (n: boolean) => update(c => void (c.home.screen = n === isNomadHere ? 'auto' : n ? 'nomad' : 'manta'));
    return (
      <View style={{flex: 1, backgroundColor: '#ffffff'}}>
        <TopBar title="Welcome to SuperHubOne" step="Step 1 of 2" onBack={home.setupDone ? () => go('look') : undefined} />
        <ScrollView style={{flex: 1}} contentContainerStyle={{padding: 26}}>
          <Text style={{fontSize: T.h, fontWeight: '700', color: INK, marginBottom: 8}}>Set up for your {isNomadHere ? 'Nomad' : 'Manta'}</Text>
          <Text style={[st.p, {fontSize: T.body, lineHeight: 30, marginBottom: 26}]}>
            SuperHubOne lays out its home screen to suit the size of your Supernote. It has read the screen and picked the right one, so you can go straight on. Change it only if you want the other layout.
          </Text>
          <View style={{flexDirection: 'row', marginHorizontal: -8, marginBottom: 30}}>
            <TabletChoice name="Manta" sub="10.7″ screen · with this month’s calendar" w={150} on={!showNomad} detected={!isNomadHere} onPress={() => pick(false)} />
            <TabletChoice name="Nomad" sub="7.8″ screen · bigger clock, no calendar" w={110} on={showNomad} detected={isNomadHere} onPress={() => pick(true)} />
          </View>
          <View style={{alignItems: 'flex-start'}}>
            <Btn primary wide label="Next: choose a look  →" onPress={() => go('gallery')} />
          </View>
          <Text style={[st.p, {marginTop: 10}]}>You can change this later under Layout in settings.</Text>
        </ScrollView>
      </View>
    );
  }

  // ---------------------------------------------------------------- step 2: the look gallery
  if (step === 'gallery') {
    const dev = nomad ? 'nomad' : 'manta';
    // two previews a row, sized in device units from the screen width (a percentage width lets the
    // picture keep its own, much larger size): page padding 22, card gaps 9, card padding 8 + border 3
    const colW = (screenW - 44) / 2;
    const picW = Math.floor(colW - 18 - 16 - 6);
    const families = ['Classic', 'Futuristic', 'Retro'];
    return (
      <View style={{flex: 1, backgroundColor: '#ffffff'}}>
        <TopBar title="Choose a look" step={home.setupDone ? undefined : 'Step 2 of 2'} onBack={() => go(home.setupDone ? 'look' : 'device')} />
        <ScrollView ref={scroller} style={{flex: 1}} contentContainerStyle={{padding: 22}}>
          <Text style={[st.p, {fontSize: T.body, lineHeight: 30}]}>
            Each picture is the home screen as it will look on your {nomad ? 'Nomad' : 'Manta'}. Tap one to use it; your buttons, favourites and other settings stay the same.
          </Text>
          {families.map(fam => (
            <View key={fam}>
              <Text style={{fontSize: 16, fontWeight: '700', letterSpacing: 3, color: GREY, marginTop: 14, marginBottom: 12}}>{fam.toUpperCase()}</Text>
              <View style={{flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -9, width: screenW - 44 + 18}}>
                {LOOKS.filter(l => l.family === fam).map(l => {
                  const cur = l.id === look && home.setupDone;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      activeOpacity={0.7}
                      onPress={() => {
                        update(c => {
                          c.home.look = l.id;
                          c.home.setupDone = true;
                        });
                        setSel(0);
                        go('look');
                      }}
                      style={{width: colW, paddingHorizontal: 9, marginBottom: 26}}>
                      <View style={{alignSelf: 'flex-start', borderRadius: 18, borderWidth: cur ? 3 : 1.5, borderColor: cur ? INK : '#c8c8c8', padding: 8, backgroundColor: '#ffffff'}}>
                        <Image source={PREVIEWS[l.id][dev]} style={{width: picW, height: Math.round((picW * 4) / 3), borderRadius: 10}} resizeMode="stretch" resizeMethod="resize" fadeDuration={0} />
                      </View>
                      <View style={{flexDirection: 'row', alignItems: 'center', marginTop: 10}}>
                        <Text style={{fontSize: T.h, fontWeight: '700', color: INK, flex: 1}} numberOfLines={1}>
                          {l.name}
                        </Text>
                        {cur ? <Text style={{fontSize: 15, fontWeight: '700', color: '#ffffff', backgroundColor: INK, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, overflow: 'hidden'}}>IN USE</Text> : null}
                      </View>
                      <Text style={{fontSize: T.small, color: GREY, marginTop: 4, lineHeight: 25}}>{l.blurb}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  }

  // ---------------------------------------------------------------- step 3: the look's own settings
  const info = lookInfo(look);
  const gamer = info.renderer === 'console';
  const classic = info.renderer === 'classic';
  const dock = dockOf(home, look).slice(0, info.slots);
  const cur = dock[Math.min(sel, dock.length - 1)];
  const setItem = (k: number, d: DockItem) => update(c => void (dockOf(c.home, look)[k] = d));
  const base = cur ? {label: cur.label, glyph: cur.glyph, icon: cur.icon} : {label: '', glyph: '+'};

  const zoneIndex = (type: string) => cfg.zones.findIndex(z => z.type === type);
  const favPaths: string[] = ((cfg.zones[zoneIndex('favourites')] as any)?.paths ?? []) as string[];
  const scanFolders: string[] = ((cfg.zones[zoneIndex('stars')] as any)?.folders ?? []) as string[];
  const editZone = (type: string, fn: (z: any) => void) =>
    update(c => {
      let k = c.zones.findIndex(z => z.type === type);
      if (k < 0) {
        c.zones.push({type, title: type, paths: [], folders: [], col: 0} as any);
        k = c.zones.length - 1;
      }
      fn(c.zones[k]);
    });
  const setScanFolders = (fn: (f: string[]) => void) => {
    for (const t of ['stars', 'keywords']) editZone(t, z => void fn((z.folders = z.folders ?? [])));
  };

  // ---- pickers take over the whole screen ----
  if (picker) {
    const close = () => setPicker(null);
    if (picker.kind === 'backups')
      return (
        <Backups
          cfg={cfg}
          onClose={close}
          onLoad={c => {
            update(x => void Object.assign(x, c));
            close();
          }}
        />
      );
    if (picker.kind === 'app')
      return (
        <AppPicker
          onClose={close}
          onPick={a => {
            setItem(sel, {...base, kind: 'app', component: a.component, appLabel: a.label, label: cur.label || a.label});
            close();
          }}
        />
      );
    const mode = picker.kind === 'file' || picker.kind === 'favourite-file' ? 'file' : 'folder';
    return (
      <PathPicker
        mode={mode}
        onClose={close}
        onPick={p => {
          if (picker.kind === 'folder') setItem(sel, {...base, kind: 'folder', path: p, label: cur.label || baseName(p)});
          else if (picker.kind === 'file') setItem(sel, {...base, kind: 'note', path: p, label: cur.label || baseName(p)});
          else if (picker.kind === 'createdoc') setItem(sel, {...base, kind: 'create', folder: p, doc: true, label: cur.label || 'New document'});
          else if (picker.kind === 'create')
            setItem(sel, {...base, kind: 'create', folder: p, template: cur.kind === 'create' ? cur.template : undefined, recognition: cur.kind === 'create' ? cur.recognition : undefined, label: cur.label || 'New note'});
          else if (picker.kind === 'today') setItem(sel, {...base, kind: 'today', root: p, label: cur.label || baseName(p)});
          else if (picker.kind === 'newest') setItem(sel, {...base, kind: 'newest', root: p, label: cur.label || baseName(p)});
          else if (picker.kind === 'favourite-file' || picker.kind === 'favourite-folder') editZone('favourites', z => void (!(z.paths ??= []).includes(p) && z.paths.push(p)));
          else if (picker.kind === 'scan-folder') setScanFolders(f => void (!f.includes(p) && f.push(p)));
          close();
        }}
      />
    );
  }

  const layoutText = `${nomad ? 'Nomad' : 'Manta'}${(home.screen ?? 'auto') === 'auto' ? ' (set automatically)' : ''}`;
  return (
    <View style={{flex: 1, backgroundColor: '#ffffff'}}>
      <TopBar title="SuperHubOne settings" onBack={done} backLabel="Done" />
      <ScrollView ref={scroller} style={{flex: 1}} contentContainerStyle={{padding: 22}} keyboardShouldPersistTaps="handled">
        {/* the look in use, with a way back to the gallery */}
        <View style={[st.card, {flexDirection: 'row', alignItems: 'center', borderColor: INK}]}>
          <Image source={PREVIEWS[look][nomad ? 'nomad' : 'manta']} style={{width: 150, height: 200, borderRadius: 10, borderWidth: 1, borderColor: '#c8c8c8'}} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
          <View style={{flex: 1, marginLeft: 22}}>
            <Text style={{fontSize: 15, letterSpacing: 2, color: GREY}}>LOOK</Text>
            <Text style={{fontSize: T.title, fontWeight: '700', color: INK, marginBottom: 6}}>{info.name}</Text>
            <Text style={[st.p, {marginBottom: 14}]}>{info.blurb}</Text>
            <View style={st.row}>
              <Btn primary label="Change look" onPress={() => go('gallery')} />
            </View>
            <Text style={{fontSize: T.small, color: GREY, marginTop: 4}}>
              {tag ? `This Supernote: ${tag} · ` : ''}Layout: {layoutText} ·{' '}
              <Text style={{color: INK, fontWeight: '700', textDecorationLine: 'underline'}} onPress={() => go('device')}>
                change
              </Text>
            </Text>
          </View>
        </View>

        <Text style={{fontSize: 16, fontWeight: '700', letterSpacing: 3, color: GREY, marginTop: 6, marginBottom: 14}}>{info.name.toUpperCase()}</Text>

        <Card title={gamer ? 'Console buttons' : 'Home buttons'} note={
            gamer
              ? 'Tap a button to change its name and what it opens. Changes are saved as you go. Gamer keeps its own buttons: changing them here leaves the other looks’ buttons alone.'
              : 'Tap a button to change its name, picture, place and what it opens. Changes are saved as you go. Every look except Gamer shares these buttons.'
          }>
          <View style={{flexDirection: 'row', flexWrap: 'wrap'}}>
            {dock.map((d, k) => (
              <TouchableOpacity
                key={k}
                onPress={() => setSel(k)}
                style={{width: gamer ? '33.33%' : '20%', alignItems: 'center', paddingVertical: gamer ? 14 : 10, borderWidth: k === sel ? 3 : 0, borderColor: INK, borderRadius: 14}}>
                {info.slotNames ? <Text style={{fontSize: 15, color: GREY}} numberOfLines={1}>{info.slotNames[k]}</Text> : <LookPicture look={look} d={d} size={96} />}
                <Text style={{fontSize: gamer ? 19 : 17, fontWeight: '600', color: d.label ? INK : '#999999', marginTop: 4}} numberOfLines={1}>
                  {d.label || 'Empty'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Card>

        {cur && (
          <ButtonEditor
            key={`${look}-${sel}`}
            look={look}
            i={sel}
            d={cur}
            n={dock.length}
            userIcons={userIcons}
            rescanIcons={() => listUserIcons().then(setUserIcons)}
            setItem={d => setItem(sel, d)}
            swap={k =>
              update(c => {
                const x = dockOf(c.home, look);
                [x[sel], x[k]] = [x[k], x[sel]];
                setSel(k);
              })
            }
            clear={() => setItem(sel, {kind: 'none', label: '', glyph: '+'})}
            openPicker={setPicker}
          />
        )}

        <Card title="Clock" note={gamer ? 'Gamer’s console screen always shows digits.' : home.analog ? 'Hands in this look’s own style. They move once a minute.' : classic ? undefined : 'Digits in this look’s own typeface.'}>
          {!gamer && (
            <Choice options={[{v: 'digital', label: 'Digital'}, {v: 'analog', label: 'Analog'}]} value={home.analog ? 'analog' : 'digital'} onChange={v => update(c => void (c.home.analog = v === 'analog'))} />
          )}
          {(gamer || !home.analog) && (
            <Choice options={[{v: '24', label: '24-hour'}, {v: '12', label: '12-hour'}]} value={home.hour24 ? '24' : '12'} onChange={v => update(c => void (c.home.hour24 = v === '24'))} />
          )}
          {info.clockWeight && !home.analog && (
            <Choice options={[{v: 'bold', label: 'Bold digits'}, {v: 'thin', label: 'Thin digits'}]} value={home.clockBold ? 'bold' : 'thin'} onChange={v => update(c => void (c.home.clockBold = v === 'bold'))} />
          )}
          {info.calendar[nomad ? 'nomad' : 'manta'] && (
            <Text style={[st.p, {marginTop: 6, marginBottom: 0}]}>
              This month’s calendar sits beside the clock. If a button opens a folder of dated notebooks (Today’s notebook), tapping a date opens that day’s notebook.
            </Text>
          )}
        </Card>

        {gamer ? (
          <Card title="Button names" note="Show each console button’s name beside it, or just the buttons.">
            <Choice options={[{v: 'on', label: 'Show names'}, {v: 'off', label: 'Buttons only'}]} value={home.labels === false ? 'off' : 'on'} onChange={v => update(c => void (c.home.labels = v === 'on'))} />
          </Card>
        ) : classic ? (
          <Card title="Recent pages" note="How many of your most recent notes and documents to show at the bottom of the home screen.">
            <Choice options={[0, 3, 4, 5].map(k => ({v: String(k), label: k ? String(k) : 'None'}))} value={String(home.recent)} onChange={v => update(c => void (c.home.recent = Number(v)))} />
          </Card>
        ) : (
          <Card title="Recent pages" note={`Your most recent notes and documents along the bottom of the home screen (${nomad ? 'three' : 'five'} on the ${nomad ? 'Nomad' : 'Manta'}).`}>
            <Choice options={[{v: 'on', label: 'Show'}, {v: 'off', label: 'Hide'}]} value={home.recent > 0 ? 'on' : 'off'} onChange={v => update(c => void (c.home.recent = v === 'on' ? 5 : 0))} />
          </Card>
        )}

        {/* ---- settings every look shares ---- */}
        <TouchableOpacity onPress={() => setMore(m => !m)} style={{flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 14, paddingVertical: 10}}>
          <Text style={{fontSize: 16, fontWeight: '700', letterSpacing: 3, color: GREY, flex: 1}}>FOR EVERY LOOK</Text>
          <Text style={{fontSize: T.body, fontWeight: '600', color: INK}}>{more ? 'Hide  ▴' : 'Favourites, Bookshelf, clips and more  ▾'}</Text>
        </TouchableOpacity>

        {more && (
          <>
            <Card title="Favourites" note="The notes, documents and folders on the Favourites page, in this order.">
              {favPaths.map((p, k) => (
                <View key={p} style={{minHeight: 72, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#cccccc'}}>
                  <Text style={{fontSize: T.body, color: INK, flex: 1}} numberOfLines={1}>
                    {baseName(p)}
                  </Text>
                  <Btn label="↑" disabled={k === 0} onPress={() => editZone('favourites', z => void ([z.paths[k - 1], z.paths[k]] = [z.paths[k], z.paths[k - 1]]))} />
                  <Btn label="↓" disabled={k === favPaths.length - 1} onPress={() => editZone('favourites', z => void ([z.paths[k + 1], z.paths[k]] = [z.paths[k], z.paths[k + 1]]))} />
                  <Btn label="Remove" onPress={() => editZone('favourites', z => void z.paths.splice(k, 1))} />
                </View>
              ))}
              <View style={[st.row, {marginTop: 12}]}>
                <Btn label="Add a note or document" onPress={() => setPicker({kind: 'favourite-file'})} />
                <Btn label="Add a folder" onPress={() => setPicker({kind: 'favourite-folder'})} />
              </View>
            </Card>

            <Card title="File previews" note="How files look in Recent pages, the Bookshelf and Favourites. Last page shows the last page of a note. Cover shows the cover of a note or book and the first page of a PDF; a note with no cover still shows its last page.">
              <Choice
                options={[{v: 'last', label: 'Last page'}, {v: 'cover', label: 'Cover'}]}
                value={home.preferNoteCover ? 'cover' : 'last'}
                onChange={v => update(c => void (c.home.preferNoteCover = v === 'cover'))}
              />
            </Card>

            <Card title="Bookshelf" note="The Bookshelf page has three shelves of up to five covers. Choose what each shelf shows, then point a button at the Bookshelf.">
              {[0, 1, 2].map(k => (
                <View key={k}>
                  <Text style={st.label}>Shelf {k + 1}</Text>
                  <Choice
                    options={SHELF_KINDS.map(v => ({v, label: SHELF_TITLES[v]}))}
                    value={home.shelves[k]}
                    onChange={v =>
                      update(c => {
                        const sh = c.home.shelves.slice(0, 3);
                        sh[k] = v;
                        c.home.shelves = sh;
                      })
                    }
                  />
                </View>
              ))}
            </Card>

            <Card title="Starred pages and keywords" note="The folders SuperHubOne looks through for pages with a drawn star and for keywords. None chosen = the whole Note folder.">
              {scanFolders.map((p, k) => (
                <View key={p} style={{minHeight: 72, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#cccccc'}}>
                  <Text style={{fontSize: T.body, color: INK, flex: 1}} numberOfLines={1}>
                    {short(p)}
                  </Text>
                  <Btn label="Remove" onPress={() => setScanFolders(f => void f.splice(k, 1))} />
                </View>
              ))}
              <View style={[st.row, {marginTop: 12}]}>
                <Btn label="Add a folder" onPress={() => setPicker({kind: 'scan-folder'})} />
              </View>
              <Text style={st.label}>Look again for new stars and keywords</Text>
              <Choice
                options={[
                  {v: 'open', label: 'Every time'},
                  {v: '6', label: 'After 6 hours'},
                  {v: '24', label: 'Once a day'},
                  {v: 'off', label: 'Only when I tap ↻'},
                ]}
                value={cfg.scan.autoOnOpen ? 'open' : cfg.scan.autoRefreshHours === 0 ? 'off' : String(cfg.scan.autoRefreshHours)}
                onChange={v =>
                  update(c => {
                    c.scan.autoOnOpen = v === 'open';
                    if (v !== 'open') c.scan.autoRefreshHours = v === 'off' ? 0 : Number(v);
                  })
                }
              />
            </Card>

            <Card title="Note Clips" note="In a note, lasso something and tap “SuperHubOne Clip” in the lasso toolbar to keep it on the Note Clips page (“SuperHubOne To-do” makes it a task).">
              <Text style={st.label}>Mark the clipped area on the note</Text>
              <Choice options={[{v: 'off', label: 'No'}, {v: 'grey', label: 'Grey frame'}, {v: 'black', label: 'Black frame'}]} value={cfg.clipFrame ?? 'off'} onChange={v => update(c => void (c.clipFrame = v))} />
              <Text style={st.label}>Keep clips as</Text>
              <Choice options={[{v: 'hand', label: 'Handwriting'}, {v: 'ocr', label: 'Typed text'}]} value={cfg.clipText ?? 'hand'} onChange={v => update(c => void (c.clipText = v))} />
              <Text style={st.label}>When pasting a clip, add a link back to where it came from</Text>
              <Choice options={[{v: 'on', label: 'Yes'}, {v: 'off', label: 'No'}]} value={cfg.clipBacklink === false ? 'off' : 'on'} onChange={v => update(c => void (c.clipBacklink = v === 'on'))} />
            </Card>

            <Card title="Text size on SuperHubOne pages" note="For Favourites, Starred pages, Keywords, Search, Note Clips, To-do and the Bookshelf.">
              <Choice options={(['M', 'L', 'XL'] as TextScale[]).map(s => ({v: s, label: s === 'M' ? 'Normal' : s === 'L' ? 'Large' : 'Extra large'}))} value={cfg.textScale} onChange={v => update(c => void (c.textScale = v))} />
            </Card>

            <Card title="Floating home button" note="The small house that floats over every screen. Tap it to open SuperHubOne; drag it to move it. Turn it off to open SuperHubOne from the note toolbar only.">
              <Choice
                options={[{v: 'icon', label: 'Show'}, {v: 'off', label: 'Hide'}]}
                value={cfg.bubble.mode}
                onChange={v => {
                  update(c => void (c.bubble.mode = v));
                  if (v === 'off') DashboardNative.hideBubble?.().catch(() => {});
                }}
              />
            </Card>

            <Card
              title="Saved copies of your settings"
              note="Keep a named copy of everything above and bring it back after a reset or on another Supernote. Each Supernote keeps its own settings, even when your Supernotes sync, so changing the look on one never changes the other. To give a second Supernote the same set-up, save a copy here and load it there.">
              <View style={st.row}>
                <Btn label="Open saved copies" onPress={() => setPicker({kind: 'backups'})} />
                <Btn
                  label={gamer ? 'Empty all console buttons' : 'Empty all home buttons'}
                  onPress={() =>
                    update(c => {
                      if (gamer) c.home.gamerDock = defaultDock('gamer');
                      else c.home.dock = defaultDock(look);
                    })
                  }
                />
              </View>
            </Card>

            <Card title="Troubleshooting" note="Keep a technical log in MyStyle/Plugins/SuperHubOne to attach to a bug report.">
              <Choice options={[{v: 'off', label: 'No log'}, {v: 'on', label: 'Keep a log'}]} value={cfg.debugLog === true ? 'on' : 'off'} onChange={v => update(c => void (c.debugLog = v === 'on'))} />
            </Card>
          </>
        )}

        <Text style={[st.p, {textAlign: 'center', marginTop: 4, marginBottom: 30}]}>
          SuperHubOne is based on SuperDashboard by AgP42 (MIT licence). If you enjoy it, AgP42 welcomes support at ko-fi.com/agp42.
        </Text>
      </ScrollView>
    </View>
  );
}

/**
 * Dashboard: root router. Bubble tap → Dashboard surface; toolbar button →
 * Settings surface. See docs/dashboard-spec.md.
 * @format
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {DeviceEventEmitter, NativeModules, ScrollView, Text, View} from 'react-native';

import {getRoute, setRoute, Route} from './src/route';
import {DashboardConfig, dockOf, loadConfig, saveConfig, blockHeightPx, newZone} from './src/config';
import {tscale, ZoneView} from './src/zones';
import {setCornerRadius, ui} from './src/ui';
import {HubSettings} from './src/hubsettings';
import {NewNoteScreen} from './src/newnote';
import type {DockItem} from './src/config';
import {autoRefreshTitles} from './src/notetoc';
import {forgetListings, invalidateHotDirs} from './src/scanner';
import {timed} from './src/perf';
import {blockMatches, CONTROLS, Dock, FavouritesPage, HomeClock, openToday, PencilClock, RecentShelves, RecentStrip, StarredPages} from './src/home';
import {ConsoleHome} from './src/console';
import {DrawnHome, DrawnLook} from './src/looks/drawn';
import {lookInfo, nomadLayout} from './src/looks';
import {registerLookFonts} from './src/fonts/register';
import {HeaderIcon} from './src/headericon';
import {SearchScreen} from './src/supersearch/SearchScreen';
import {FilesPage} from './src/files';
import {stem as ssStem} from './src/supersearch/engine';
import {openFile, openFolder} from './src/open';
import {leavePlugin} from './src/bubble';
import {allTitles} from './src/notetoc';

const SCALE: Record<string, number> = {S: 1, M: 1.18, L: 1.4, XL: 1.7};
const SUPERHUBONE_VERSION = '1.3.2';

const {DashboardNative} = NativeModules;

/** Stable RN fontFamily name for a MyStyle font path (registered natively at boot). */
function fontFamilyFor(path: string): string {
  let h = 0;
  for (let i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) | 0;
  return 'udf' + (h >>> 0).toString(36);
}

/** An EXPANDED block that reads the shared title database (Contents, or Search
 *  with headings): only these make the open refresh it. A collapsed block isn't
 *  mounted (zones.tsx), so it would pay for an OCR pass nobody sees. */
function needsTitles(z: DashboardConfig['zones'][number]): boolean {
  return !z.collapsed && (z.type === 'toc' || (z.type === 'search' && !!(z as any).searchTitles));
}

function App(): React.JSX.Element {
  const [route, setRouteState] = useState<Route>(getRoute());
  useEffect(() => {
    setRouteState(getRoute());
    const sub = DeviceEventEmitter.addListener('dashboard_route', (r: Route) => setRouteState(r));
    return () => sub.remove();
  }, []);
  return route === 'dashboard' ? <DashboardScreen /> : <HubSettings />;
}

/** A fixed-height block whose inner scroll turns on ONLY when its content
 *  overflows. A block that fits stays non-scrolling, so a drag started on it
 *  scrolls the whole page; a drag on an overflowing block scrolls the block. */
function FixedBlock({height, children}: {height: number; children: React.ReactNode}) {
  const [overflow, setOverflow] = useState(false);
  return (
    <View style={{height}}>
      <ScrollView
        nestedScrollEnabled
        scrollEnabled={overflow}
        showsVerticalScrollIndicator={overflow}
        onContentSizeChange={(_w, h) => setOverflow(h > height + 1)}>
        {children}
      </ScrollView>
    </View>
  );
}

function DashboardScreen(): React.JSX.Element {
  const [cfg, setCfg] = useState<DashboardConfig | null>(null);
  // `nonce` bumps every time the dashboard is (re)entered → live data (Recent)
  // and config re-read even though the view may be kept mounted across opens.
  const [nonce, setNonce] = useState(0);
  // Home layout: a dock button can open one block on its own (null = the home page).
  const [focus, setFocus] = useState<number | null>(null);
  // ...or one of the two full-screen pages: starred pages / Supernote favourites.
  const [page, setPage] = useState<'stars' | 'favourites' | 'recent' | 'supersearch' | 'files' | null>(null);
  // ...or the New note screen for a New note button.
  const [ssOn, setSsOn] = useState(false);
  const [ssWake, setSsWake] = useState(0);
  const [newNote, setNewNote] = useState<Extract<DockItem, {kind: 'create'}> | null>(null);
  // Reload config + bump `nonce` on mount and every dashboard (re)entry, so
  // zones re-read their data against the fresh config in one render even though
  // the view is kept mounted across opens. The bubble is NO LONGER hidden here:
  // showing/hiding it is driven by AppState in index.js (the OS-level truth of
  // whether the view is really on screen), so a failed showPluginView can't hide
  // the bubble on a stale layout read anymore.
  const autoRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aliveRef = useRef(true);
  // Deferred so it never blocks the open (or the expand that triggered it).
  const scheduleTitleRefresh = () => {
    if (autoRefreshTimer.current) clearTimeout(autoRefreshTimer.current); // never stack timers across re-entries
    autoRefreshTimer.current = setTimeout(() => {
      if (aliveRef.current) void timed('toc:autoRefresh', autoRefreshTitles, r => `${r.done}/${r.modified} read`).catch(() => {});
    }, 1800);
  };
  useEffect(() => {
    let alive = true;
    aliveRef.current = true;
    const enter = () => {
      // Re-list the folders most likely edited since the last walk BEFORE anything
      // reads the device (the shared listing cache serves the rest: dirlist.ts).
      Promise.all([loadConfig(), invalidateHotDirs().catch(() => {})]).then(async ([c]) => {
        if (!alive) return;
        // First open: choose a look before anything else.
        if (!c.home.setupDone) {
          setRoute('config');
          return;
        }
        // Register the user's MyStyle font (if any) and a drawn look's own fonts BEFORE showing the
        // config, so the fontFamily resolves on the first render (RN won't re-resolve a font added later).
        if (c.font) {
          try {
            await DashboardNative?.registerFont?.(c.font, fontFamilyFor(c.font));
          } catch (e) {}
        }
        if (lookInfo(c.home.look).renderer === 'drawn') await registerLookFonts(c.home.look);
        if (!alive) return;
        setCfg(c);
        setFocus(null);
        setPage(null);
        setNewNote(null);
        setNonce(n => n + 1);
        // Keep the shared title cache fresh for Search even when no Contents block
        // is shown: re-read notes modified since the last watermark. Runs only when
        // an expanded block actually needs titles.
        if (c.zones.some(needsTitles)) scheduleTitleRefresh();
      });
    };
    enter();
    const sub = DeviceEventEmitter.addListener('dashboard_route', (r: Route) => {
      if (r === 'dashboard') enter();
    });
    return () => {
      alive = false;
      aliveRef.current = false;
      sub.remove();
      if (autoRefreshTimer.current) clearTimeout(autoRefreshTimer.current);
    };
  }, []);

  const textScale = cfg?.textScale;
  const headingScale = cfg?.headingScale;
  const fontFamily = cfg?.font ? fontFamilyFor(cfg.font) : undefined;
  const ts = useMemo(
    () => tscale(textScale ? SCALE[textScale] ?? 1.4 : 1.4, headingScale ? SCALE[headingScale] ?? 1 : 1, fontFamily),
    [textScale, headingScale, fontFamily],
  );
  // If the page has both Stars and Keywords, the first scan warms both in one
  // pass (per-file cache) so the second zone's scan is instant.
  const sib = useMemo(
    () =>
      cfg
        ? {
            // Expanded blocks only: a collapsed one doesn't need its half of the pass.
            stars: cfg.zones.some(z => z.type === 'stars' && !z.collapsed),
            keywords: cfg.zones.some(z => z.type === 'keywords' && !z.collapsed),
          }
        : undefined,
    [cfg],
  );
  // The user's corner radius (Look → Corners) for every block frame / button below.
  setCornerRadius(cfg?.corners);
  const columns = cfg?.layout.columns ?? 1;
  const vmode = cfg?.layout.vmode ?? 'masonry';
  // Collapse/expand a block (persisted in config so it sticks across opens).
  const toggleCollapse = (i: number) => {
    if (!cfg) return;
    const next = {...cfg, zones: cfg.zones.map((z, k) => (k === i ? {...z, collapsed: !z.collapsed} : z))};
    setCfg(next);
    saveConfig(next);
    // Expanding a block that reads the title database: refresh it now, as an open
    // would have (it was skipped while the block was collapsed).
    if (needsTitles(next.zones[i])) scheduleTitleRefresh();
  };
  // One block. In 'fixed' mode a non-spacer, non-collapsed block gets a set height
  // and scrolls inside; otherwise it takes its natural height.
  const renderZone = (z: DashboardConfig['zones'][number], i: number, cols = columns) => {
    const el = (
      <ZoneView
        zone={z}
        scan={cfg!.home?.on ? {...cfg!.scan, autoOnOpen: true} : cfg!.scan}
        theme={cfg!.theme}
        ts={ts}
        nonce={nonce}
        sib={sib}
        index={i}
        onToggleCollapse={toggleCollapse}
        showIcons={cfg!.showIcons}
        columns={cols}
      />
    );
    // Fixed mode reserves each block's slot height; INCLUDING when collapsed, so
    // collapsing one block doesn't pull the blocks below it up off the grid.
    if (vmode === 'fixed' && z.type !== 'spacer') {
      return (
        <FixedBlock key={i} height={blockHeightPx(z)}>
          {el}
        </FixedBlock>
      );
    }
    return <View key={i}>{el}</View>;
  };
  const colOf = (z: DashboardConfig['zones'][number]) => Math.max(0, Math.min(columns - 1, z.col ?? 0));
  // Full-width blocks (issue #3): across all columns, above or below the grid, in
  // list order. Meaningless with one column, where every block is full width and
  // keeps its list position.
  const spanOf = (z: DashboardConfig['zones'][number]) => (columns > 1 ? z.span : undefined);
  const band = (where: 'top' | 'bottom') => {
    const list = (cfg?.zones ?? []).map((z, i) => ({z, i})).filter(({z}) => spanOf(z) === where);
    return list.length ? <View style={{paddingHorizontal: 4}}>{list.map(({z, i}) => renderZone(z, i, 1))}</View> : null;
  };

  // Header chrome adopts the chosen design + font + text size (same ThemedButton as
  // the in-card Refresh buttons), so it stops looking like a heavy black box.
  const theme = cfg?.theme ?? 'boxed';
  const hbLine = theme === 'gridgray' ? '#888888' : '#000000';
  const ff = fontFamily ? {fontFamily} : null;

  const home = cfg?.home?.on ? cfg.home : null;
  // stable between repaints, so the drawn looks' memoised buttons don't redraw every minute
  const openBlock = useCallback((block: string) => {
    if (!cfg) return;
    if (block === 'settings') return CONTROLS.gear();
    if (block === 'close') return CONTROLS.fold();
    if (block === 'supersearch') {
      setSsOn(true);
      setSsWake(w => w + 1);
      return setPage(block);
    }
    if (block === 'stars' || block === 'favourites' || block === 'recent' || block === 'files') return setPage(block);
    const i = cfg.zones.findIndex(z => blockMatches(block, z));
    if (i >= 0) return setFocus(i);
    // No block of that kind yet (e.g. Search, Note Clips, To-do): add a default one, kept hidden on the home screen.
    const z = newZone(block);
    if (!z) return;
    const next = {...cfg, zones: [...cfg.zones, z]};
    setCfg(next);
    saveConfig(next);
    setFocus(next.zones.length - 1);
  }, [cfg]);
  // Tapping a date on a calendar opens that day's notebook, when a button points at dated notebooks.
  const dayRoot = ((home ? dockOf(home) : []).find(d => d.kind === 'today') as any)?.root as string | undefined;
  const onDay = useCallback((d: Date) => void (dayRoot && openToday(dayRoot, d)), [dayRoot]);
  const focused = cfg && focus !== null ? cfg.zones[focus] : undefined;
  const starFolders = (cfg?.zones.find(z => z.type === 'stars') as any)?.folders ?? [];
  const favPaths: string[] = (cfg?.zones.find(z => z.type === 'favourites') as any)?.paths ?? [];

  // The search page stays alive once opened, hidden while away, so leaving and coming back never starts a
  // second read of the files beside one still running: it catches up after it instead.
  const ss = ssOn ? (
    <View style={{flex: 1, display: page === 'supersearch' ? 'flex' : 'none'}}>
      <SearchScreen
        onClose={leavePlugin}
        onBack={() => setPage(null)}
        openFile={(path, p) => void openFile(path, p)}
        openDocument={path => void Promise.resolve(DashboardNative.openDocument(path, 0)).catch(() => {}).finally(leavePlugin)}
        openFolder={path => void openFolder(path)}
        headings={async () => (await allTitles()).map(t => ({path: t.file, name: ssStem(t.file), p: t.page, t: t.title}))}
        version={SUPERHUBONE_VERSION}
        credit="part of SuperHubOne"
        wake={ssWake}
      />
    </View>
  ) : null;
  // Every screen sits beside it, in the same place, so switching screens never throws it away.
  const shell = (content: React.ReactNode) => (
    <View style={{flex: 1}}>
      {page === 'supersearch' ? null : content}
      {ss}
    </View>
  );

  if (newNote) return shell(<NewNoteScreen d={newNote} onClose={() => setNewNote(null)} />);
  const look = home?.look ?? 'minimal';
  const info = lookInfo(look);
  const nomad = nomadLayout(home?.screen);
  const pencil = look === 'pencil';
  const dayTap = dayRoot ? onDay : undefined;

  // Gamer and the four drawn looks fill the page themselves (their own cog and close buttons).
  if (cfg && home && !page && !focused && info.renderer === 'console')
    return shell(<ConsoleHome items={home.gamerDock.slice(0, info.slots)} labels={home.labels !== false} hour24={home.hour24} nonce={nonce} onBlock={openBlock} onNewNote={setNewNote} />);
  if (cfg && home && !page && !focused && info.renderer === 'drawn')
    return shell(
      <DrawnHome look={look as DrawnLook} nomad={nomad} items={home.dock} hour24={home.hour24} analog={home.analog === true} recent={home.recent > 0} preferNoteCover={home.preferNoteCover} nonce={nonce} onBlock={openBlock} onNewNote={setNewNote} onDay={dayTap} />
    );

  return shell(
    <View style={ui.container}>
      <View style={ui.header}>
        {/* Configuration pinned far left; the name centred; refresh + fold on the right. */}
        <View style={ui.headerBtns}>
          {focused || page ? (
            <HeaderIcon pencil={pencil} glyph="back" onPress={() => {setFocus(null); setPage(null);}} />
          ) : (
            <HeaderIcon pencil={pencil} glyph="gear" onPress={CONTROLS.gear} />
          )}
        </View>
        <Text style={[ui.title, {fontSize: 22 * ts.hs, color: hbLine, flex: 1, textAlign: 'center'}, ff]} numberOfLines={1}>
          {home ? '' : 'SuperHubOne'}
        </Text>
        <View style={ui.headerBtns}>
          <HeaderIcon pencil={pencil} glyph="refresh" onPress={CONTROLS.refresh} />
          <HeaderIcon pencil={pencil} glyph="fold" gap onPress={CONTROLS.fold} />
        </View>
      </View>
      {!cfg && <Text style={ui.hint}>loading…</Text>}
      {cfg && !home && cfg.zones.length === 0 && (
        <Text style={ui.hint}>No zone. Configure the dashboard via ⚙ Settings.</Text>
      )}
      {cfg && page === 'stars' && <StarredPages folders={starFolders} nonce={nonce} font={fontFamily} s={ts.s} />}
      {cfg && page === 'recent' && (
        <RecentShelves
          shelves={cfg.home.shelves}
          preferNoteCover={cfg.home.preferNoteCover}
          favPaths={favPaths}
          starFolders={starFolders}
          nonce={nonce}
          font={fontFamily}
          s={ts.s}
        />
      )}
      {cfg && page === 'files' && <FilesPage font={fontFamily} s={ts.s} />}
      {cfg && page === 'favourites' && <FavouritesPage paths={favPaths} nonce={nonce} preferNoteCover={cfg.home.preferNoteCover} font={fontFamily} s={ts.s} />}
      {cfg && !page && focused && (
        <ScrollView style={{flex: 1}}>
          <View style={{paddingHorizontal: 4}}>{renderZone(focused, focus!, 1)}</View>
        </ScrollView>
      )}
      {cfg && !page && !focused && (
        home ? (
          // Home screen: framed clock on top, the icon grid in the middle, recent pages at the bottom.
          // The blocks themselves stay hidden; buttons open them full screen.
          <ScrollView style={{flex: 1}} contentContainerStyle={{flexGrow: 1}}>
            <View style={{flex: 1, justifyContent: 'space-between', paddingHorizontal: 6}}>
              {pencil ? (
                <PencilClock hour24={home.hour24} analog={home.analog === true} nonce={nonce} font={fontFamily} bold={home.clockBold} nomad={nomad} />
              ) : (
                <HomeClock hour24={home.hour24} analog={home.analog === true} nonce={nonce} font={fontFamily} bold={home.clockBold} onDay={dayTap} nomad={nomad} />
              )}
              <View style={{flex: 1, justifyContent: 'center', paddingVertical: nomad ? 10 : 20}}>
                <Dock items={home.dock} onBlock={openBlock} onNewNote={setNewNote} font={fontFamily} look={look} nomad={nomad} />
              </View>
              <RecentStrip count={home.recent} nonce={nonce} preferNoteCover={home.preferNoteCover} font={fontFamily} look={look} />
            </View>
          </ScrollView>
        ) : (
        <ScrollView style={{flex: 1}}>
          {band('top')}
          {/* Each column is its own independent vertical stack (heights differ freely). */}
          <View style={ui.zoneGrid}>
            {Array.from({length: columns}).map((_, ci) => (
              <View key={ci} style={ui.zoneCol}>
                {cfg.zones
                  .map((z, i) => ({z, i}))
                  .filter(({z}) => !spanOf(z) && colOf(z) === ci)
                  .map(({z, i}) => renderZone(z, i))}
              </View>
            ))}
          </View>
          {band('bottom')}
        </ScrollView>
        )
      )}
    </View>
  );
}

export default App;

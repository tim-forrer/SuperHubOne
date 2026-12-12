# SuperHubOne

**SuperHubOne** is a home screen for Supernote with seven looks to choose from. Each look has a clock, buttons you name and point at anything, and your recent pages at a glance. It sets itself up for the Manta or the Nomad.

SuperHubOne brings together [SuperHub](https://github.com/weedwhitesandwine/SuperHub), [SuperHub-v2](https://github.com/weedwhitesandwine/SuperHub-v2) and [SuperHub-v3](https://github.com/weedwhitesandwine/SuperHub-v3), and adds four new looks.

**Big thanks to [AgP42](https://github.com/AgP42)**, who made [SuperDashboard](https://github.com/AgP42/SuperDashboard), the OG Supernote home screen. SuperHubOne started life as a fork of it, and most of the code under the hood is still AgP42's work, used under the MIT licence. Go and check out the original, and if you enjoy SuperHubOne, AgP42 welcomes support at [ko-fi.com/agp42](https://ko-fi.com/agp42).

![SuperHubOne](docs/img/0-hero.png)

![The seven looks](docs/img/1-looks.png)

## The looks

| Look | What it is like |
|---|---|
| **Pencil sketch** | Hand-drawn pencil icons and a sketched frame around the clock. |
| **Minimal** | Clean line icons on soft tiles, with this month's calendar beside the clock. |
| **Gamer** | A retro handheld console. Its nine buttons are yours to point at anything. |
| **Orbit** | Hairline rings like an instrument dial. The battery is the arc around the clock. |
| **Interface** | Cut-corner panels on a faint dot grid, like a cockpit display. |
| **Lattice** | An outlined honeycomb: black lines on white, no filled blocks. |
| **Ready** | An 8-bit home computer at the READY prompt, with pixel icons. Your recent pages are a disk listing. |

Every look except Gamer has its own set of 48 icons, drawn in its own style, plus pictures for the apps people add to Supernotes (Joplin, Obsidian, Syncthing, Kindle, KOReader, EinkBro, SuperPen, InkFlow, InkHub) and for everyday things (hamburger, pizza, utensils, shopping, apple, cake, wallet, plane, music, camera, people, paw, water, sleep, pill, target, gift). When you change look, your buttons keep their pictures in the new style.

| | |
|---|---|
| ![Orbit](docs/img/2-orbit.png) | ![Interface](docs/img/3-interface.png) |
| ![Lattice](docs/img/4-lattice.png) | ![Ready](docs/img/5-ready.png) |

## Manta and Nomad

SuperHubOne reads your Supernote's screen size and lays itself out to suit it:

- **On the Manta**, the clock sits beside this month's calendar (in Minimal, Orbit, Interface, Lattice and Ready), with five recent pages.
- **On the Nomad**, the screen is smaller, so the clock is bigger and there is no calendar (except in Minimal, which keeps a smaller one), with three recent pages.

You can change the layout in settings if you ever want the other one.

## What the buttons can open

Give each button a name and point it at:

- a folder, or a note or document
- any app installed on your Supernote
- a SuperHubOne page: Favourites, Starred pages, Keywords, Search, **SuperSearch**, **Files**, Note Clips, To-do or the Bookshelf
- a **new note** (choose its name, folder, page style, handwriting recognition and orientation) or a **new typed document**
- **today's notebook** in a folder of dated notebooks (`YYYY/YYYY-MM-DD.note`), for a planner or journal
- the **newest file in a folder**: whichever note, PDF, EPUB or other document arrived or changed most recently, whatever it is called. Handy when another app drops a new file in a folder every day.
- closing SuperHubOne (the same as the ⌄ button)

Any button can open anything, and you can point several buttons at the same thing.

### Covers

Recent pages, the Bookshelf and Favourites show each notebook's last page. Settings → **For every look** → **File previews** → **Cover** shows its cover instead, with the first page of a PDF and the cover of an EPUB. A notebook with no cover keeps showing its last page.

### Files, a file manager

Point a button at **Files** for a peek at the Supernote's folders. Don't expect much: the Supernote lets plugins look inside only Note, Document, MyStyle, EXPORT, INBOX and SCREENSHOT, so for every other folder on the tablet you see its name, with a lock, and nothing more. Inside those six it shows everything, hidden files and folders (names starting with a dot) included, which the Supernote's own file manager leaves out. Switch between Internal storage and an SD card, sort by name, newest or largest, and turn hidden files on or off. Notes, PDFs and books open in the Supernote's own reader; any other file shows its size and date, and its text when it is a text file. Files only reads: it never changes, moves or deletes anything.

### SuperSearch, built in

Point a button at **SuperSearch** for the full [SuperSearch](https://github.com/weedwhitesandwine/SuperSearch) plugin inside SuperHubOne: one box for words, a file name or a day. It finds folders, files by name (pictures included) and pages with the words inside them: handwriting in real-time recognition notebooks, typed text boxes, keywords, headings and your handwriting on PDFs and books. Type a day (nov 21, 21/11, yesterday, monday) to see everything written or added that day and why; words and a day together find pages from that day with those words. A When menu narrows it to the last week, the last month or dates you choose. Results open at the right page. You don't need the SuperSearch plugin installed as well.

The simpler **Search** page (names, keywords and headings) is still there too.

### Gamer's buttons

Gamer's nine console buttons are its own: setting them up doesn't change the ten buttons the other looks share.

### Tapping a date on the calendar

The dates on the calendar open that day's notebook, **but only when one of your buttons is set to "Today's notebook"**. SuperHubOne then knows where your dated notebooks are, and a tap on a date opens the matching `YYYY/YYYY-MM-DD.note` in that folder. Without such a button, the calendar is there to read and tapping a date does nothing.

## Install

You need Supernote firmware with plugin support: Chauvet **3.29.43 or later** on Manta and Nomad.

1. Download `SuperHubOne.snplg` from [Releases](https://github.com/weedwhitesandwine/SuperHubOne/releases/latest).
2. Copy it into the **MyStyle** folder on your Supernote (USB cable, Browse & Access, or your cloud sync).
3. On the Supernote: **Settings → Apps → Plugins → Add Plugin**, and choose `SuperHubOne.snplg`.

## First open

1. Open any note. In the toolbar, tap the plugin button (the puzzle piece) and choose **SuperHubOne**. Allow file access when asked: SuperHubOne needs it to show your files and save its settings. It never uses the internet.
2. **Step 1** confirms your Supernote (Manta or Nomad). It has already read the screen, so you can go straight on.
3. **Step 2** is the look gallery: a large preview of every look as it will appear on your Supernote. Tap one.
4. **Step 3** is that look's own settings: its buttons, clock and recent pages. Settings shared by every look (Favourites, the Bookshelf, Starred pages and keywords, Note Clips, text size, the floating button, saved copies) are under **For every look**.
5. Tap **Done**. From then on, a small **house** floats over every screen. Tap it to open SuperHubOne from anywhere; drag it to move it.

If you already use SuperHub, SuperHub-v2 or SuperHub-v3, SuperHubOne starts from those settings the first time: your buttons, favourites and clips come across, and you still choose a look.

To change look later, open settings with the gear and tap **Change look**.

**Your own pictures**: copy PNG or JPG files into `MyStyle/SuperHubOne/Icons`, then in settings tap **Choose a picture** → **Look again**. They come first in the list and are drawn the same size as the built-in icons: any empty border is trimmed off.

## Your settings

Settings are saved as you change them, in `MyStyle/Plugins/SuperHubOne/config.<your Supernote>.json`, with an automatic backup beside it. Updating or reinstalling SuperHubOne keeps them. Under **Saved copies of your settings** you can keep named copies and bring them back.

## Two Supernotes that sync

If you have two Supernotes (a Manta and a Nomad, say) that sync through Supernote Cloud or a Private Cloud, the MyStyle folder is shared between them. SuperHubOne keeps **each Supernote's settings in its own file**, named after the tablet (for example `config.Nomad-6493.json`), so the two never overwrite each other: each can have its own look and its own buttons. Settings shows which Supernote you are on, next to the layout.

To give your second Supernote the same set-up as the first: on the first, open **Saved copies of your settings** and save a copy; on the second, open the same page and tap **Use this** on that copy. Saved copies are shared between your Supernotes on purpose.

Version 1.0.0 kept one shared settings file, which two syncing Supernotes could both write, leaving files with `CONFLICT` in their names in `MyStyle/Plugins/SuperHubOne`. From 1.0.1 each Supernote starts from that shared file once and then uses its own; the old file and any CONFLICT copies can be deleted.

## Permissions

- **File read and write**: to list and open your notes and folders, show previews, make new notes, and save settings in MyStyle.
- **No internet**: SuperHubOne works entirely on your Supernote and sends nothing anywhere.

## Build from source

```bash
npm ci
./buildPlugin.sh                    # -> build/outputs/SuperHubOne.snplg
bash asset-src/build-assets.sh      # redraw the looks' artwork, icons and previews (needs Chromium)
python3 -I asset-src/pencil-icons.py # redraw Pencil sketch's everyday icons (rsvg-convert, ImageMagick); then asset-src/write-modules.py
bash asset-src/build-samples.sh     # redraw the sample pictures in docs/img
```

Needs Node 22, JDK 21 and the Android SDK (platform 35, build-tools 35.0.0, NDK 27.1, CMake 3.22). React Native is fixed at 0.79.2 to match the Supernote's plugin host. The drawn looks' layout lives in one file, `asset-src/spec.js`: the artwork is drawn from it and the plugin places the clock, calendar, buttons and recent pages from it.

## Licence

MIT. See [LICENSE](LICENSE). SuperHubOne keeps AgP42's SuperDashboard copyright notice alongside its own.

- Minimal's icons are from [Lucide](https://lucide.dev) (ISC licence, in `assets/looks/minimal/LUCIDE-LICENSE`), except the app pictures, which are drawn for SuperHubOne in the same style.
- The fonts in the Orbit, Interface and Lattice looks (Chakra Petch, IBM Plex Mono, Oxanium, Rajdhani) are under the SIL Open Font License 1.1; their licences are in `assets/fonts/`.
- The Ready look uses **Pet Me 64** by **Kreative Software** ([kreativekorp.com](https://www.kreativekorp.com/software/fonts/c64/)), the Commodore 64's own character set. It is included whole and unmodified under the Kreative Software Relay Fonts Free Use License 1.2f, reproduced verbatim in `assets/fonts/petme/FreeLicense.txt` and inside the plugin.

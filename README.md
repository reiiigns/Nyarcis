# NYARCIS v0.4

A phosphor CRT desktop drawn into one canvas. Built from DESIGN-v0.1.md.
The OS name lives in one constant, `OS_NAME` in `src/00-font.js`; change it there and rebuild.

## Build

    node tools/build.js        # concatenates src/*.js into dist/index.html

## Test (headless)

    node test/acceptance.js    # writes test/results.json and test/shots/*.png
    node test/keys.js          # SUPER keys, workspaces, STRUDEL; writes test/results-keys.json
    node test/v3.js            # everything new in 0.3; writes test/results-v3.json
    node test/v4.js            # 0.3.1: strudel loop guard, gone files, the phone strip
    node test/v5.js            # 0.4: the new name, key row, VIEW, STEPS, share links, install, AGENT

The harness runs the built page in jsdom with @napi-rs/canvas for drawing and
fake-indexeddb for the disk (installed under /tmp/harness/node_modules). The same
fake disk is handed to each page load, so a reload is a cold start against the
same data. No real browser was available in this environment.

## Layout

    src/00-font.js      OS name, 5x7 bitmap font, glyph atlas
    src/01-gfx.js       palette, drawing helpers, icons
    src/02-vfs.js       disk: files in memory, synced to IndexedDB (localStorage, then memory, as fallbacks)
    src/03-kernel.js    tasks, per-task frame budgets, throttling, kernel log, notifications
    src/04-sound.js     synthesized hum, clicks, blips, modem, degauss
    src/05-input.js     pointer gestures, long press, keyboard, hidden text field for typing
    src/06-textedit.js  text editor drawn on the canvas
    src/07-wm.js        windows, desktop, icons, menus, top and bottom strips
    src/08-crt.js       CRT pass: persistence, curvature, bloom, scanlines, vignette, roll, degauss
    src/09-daemons.js   kernel, shell, presence (dithered eye), klogd, vfsd
    src/10-wired.js     WIRED terminal and its commands
    src/11-sketch.js    sketch compiler and runner, WAVEFORM, installed sketch apps
    src/12-apps.js      NOTES, FILES, MEMORY, DISPLAY
    src/13-keys.js      SUPER key layer, /sys/keys.conf parser, hold hint, KEYS sheet
    src/14-strudel.js   STRUDEL app and the loader for the Strudel engine
    src/15-audio.js     the A values for sound-reactive sketches
    src/16-disk.js      disk export and import, files dropped on the screen
    src/17-samples.js   your own sounds in /home/samples, served to Strudel from the disk
    src/18-touchkeys.js the key row over the phone keyboard
    src/19-viewer.js    VIEW and screenshots
    src/20-seq.js       STEPS, the step sequencer
    src/21-share.js     share links, install as an app
    src/22-agent.js     AGENT chat and /sys/agents.conf
    src/30-boot.js      boot and reboot, main loop
    tools/build.js      builds dist/index.html and the hosted copy in docs/
    tools/icons.js      draws the app icons

## Sketch contract

A sketch is a .js file that defines `draw(ctx, t)` (t in seconds) and optionally
`setup(ctx)`. `P` is the palette. It reloads about 0.2 s after you stop typing; a new
version only replaces the running one after a trial frame succeeds. The last version
that ran is kept at /var/cache/sketch/, so a broken file still shows its last good
picture after reboot.

## Keys

SUPER is ALT (Option on a Mac) by default. You can switch it to META (Win or Cmd)
with the buttons at the top of the KEYS sheet (saved as `settings.superKey`). Meta
is often taken by the system, and Cmd on a Mac would cost you copy and paste, which
is why ALT is the default.

    SUPER+Q / Enter    WIRED           SUPER+C            close window
    SUPER+E            FILES           SUPER+SHIFT+C      kill its task
    SUPER+N            NOTES           SUPER+F            maximise
    SUPER+SHIFT+N      new note        SUPER+T            tile (dwindle)
    SUPER+W            WAVEFORM        SUPER+arrows/HJKL  move focus
    SUPER+SHIFT+W      new sketch      +SHIFT             move window
    SUPER+S            STRUDEL         +CTRL              resize window
    SUPER+M            MEMORY          SUPER+Tab          cycle windows
    SUPER+R / D / Space run menu       SUPER+1..4         go to workspace
    SUPER+/            KEYS sheet      SUPER+SHIFT+1..4   send window there
    SUPER+X            sound           SUPER+[ / ]        previous / next workspace
    SUPER+G            degauss         SUPER+SHIFT+R      reboot (asks first)
    SUPER+B            desktop eye on or off
    SUPER+`            drop-down WIRED   SUPER+SHIFT+T      auto-tile this workspace
    SUPER+Z            screensaver now   SUPER+P            next phosphor color

    SUPER+drag moves a window, SUPER+right drag resizes it, SUPER+wheel switches workspace.
    Hold SUPER alone for a hint panel. WIRED: `ws`, `ws 2`, `tile`, `keys`.

The keys live in /sys/keys.conf, one Hyprland-style line per bind:

    bind = SUPER, Return, exec, wired
    bind = SUPER SHIFT, 2, movetoworkspace, 2

Edit it (EDIT in the KEYS sheet opens it in NOTES) and the change works on the next
key press, no reboot. A line that doesn't parse is reported with its line number and
skipped; the rest still work. A file with no usable binds falls back to the defaults,
and RESET in the KEYS sheet writes the defaults back. The comments at the top of the
file list every dispatcher and key name.

Workspaces and each window's workspace are saved in /sys/session.json and
/sys/workspace.json, so they come back after reboot.

## Desktop eye

The live eye behind the icons can be turned off with SUPER+B, the EYE row in DISPLAY,
HIDE EYE in the desktop menu, or `crt eye off` in WIRED. Off leaves a plain desktop,
the presence task stops doing work, and the choice is kept in /sys/settings.json.

## Windows: snapping, auto-tiling, drop-down

Drag a title to the left or right edge for a half, a corner for a quarter, the top
edge to maximise. A dashed outline shows where it will land before you let go.

SUPER+SHIFT+T (or `tile auto` in WIRED) makes a workspace tile itself: every new
window, close or move retiles it, and dragging one window onto another swaps them.
A thin line under the workspace number marks it. Each workspace remembers this.

SUPER+` drops a WIRED down from the top over whatever workspace you are on, and the
same keys send it back up. It keeps its scrollback and isn't counted as a window on
any workspace. `drop` in WIRED does the same.

## Phosphor colors

green, amber, white and cyan. DISPLAY has a button for each, SUPER+P steps through
them, and `theme amber` in WIRED sets one. Sketches get the new palette in `P` too.

## Screensaver

After 5 idle minutes the screen goes to the eye with a clock. Any key or a real mouse
move wakes it, and that key does nothing else. It runs even with the desktop eye off.
DISPLAY sets the minutes (or off); SUPER+Z or `saver now` starts it; `saver 10` and
`saver off` in WIRED.

## Sound-reactive sketches

Any sketch can read `A`, live values from whatever STRUDEL is playing:
`A.level`, `A.bass`, `A.mid`, `A.high` (0 to 1), `A.beat` (jumps on a hit, then fades),
`A.fft` (512 bins) and `A.wave` (1024 samples) as byte arrays, and `A.playing`.
/home/sketches/react.js is an example. A sketch can still declare its own `A`.

## On a phone

The bottom strip keeps FILES, CODE, WIRED, NOTES and sound, plus MORE, which holds
everything the SUPER keys do: STRUDEL, MEMORY, DISPLAY, KEYS, the drop-down WIRED,
next window, tiling, auto-tiling, close window, next color, the eye, the screensaver
and reboot. Long press anything for its menu. In FILES on a narrow screen, DISK
holds export, copy and import.

## Windows that don't come back

After a reboot, a window whose file was deleted in the meantime stays closed, and a
notice names the file.

## Disk backup and dropping files in

EXPORT in FILES (or `export` in WIRED) downloads the whole disk as one .json, sounds
and settings included. COPY DISK in the FILES menu (or `copydisk`) puts the same
text on the clipboard, for pages that block downloads. IMPORT (or `import`, or
dropping a backup on the screen) asks whether to merge it in or replace the disk;
replacing reboots into the backup exactly as it was.

Drop real files anywhere on the screen to add them: sounds go to /home/samples,
.js to /home/sketches, .str to /home/patterns, text to /home/notes, anything else
to /home/files. Dropped on a FILES window, they go into that folder. One file can
be up to 20 MB. Pictures and other binary files are kept as they are and travel
in backups; they just don't open in an app yet.

## STRUDEL

STRUDEL is a sound sketching app using the Strudel live coding engine
(@strudel/web 1.3.0, loaded from cdn.jsdelivr.net the first time the app opens).
Patterns are .str files; two examples live in /home/patterns.
CTRL+Enter plays or updates, CTRL+. stops, and closing the window or killing its
task stops the sound. A broken edit shows the error and its line while the last good
pattern keeps playing. A loop that runs for 400 ms without a break is stopped with an
error, the same way sketches are, so a `while (true)` can't freeze the page. The page can't fetch sample packs, so the built in synths
are there (sine, square, triangle, sawtooth, supersaw, pulse, sbd, white/pink/brown
noise) plus your own sounds: audio files in /home/samples play by file name, so
kick.wav is `s("kick")`, and a folder hats/ with two files is `s("hats:0")` and
`s("hats:1")`. They are read from the disk when you press play, nothing is fetched.
`samples` in WIRED lists them, and double clicking one in FILES plays it.
Strudel is AGPL-3.0-or-later; it is loaded at run time, not copied into this source.

## The name

The OS is called NYARCIS. The name is one constant, `OS_NAME` in `src/00-font.js`, and the build takes the page title from it.
The disk used to be stored under the old name (CYBEX NAVI). The first time NYARCIS boots in a browser that has the old disk and no new one, it copies the old disk over, so nothing is lost. Backups made under the old name still import.

## Touch key row

On a touch screen, while an editor has the phone keyboard, a row of keys the phone keyboard hides sits over the bottom strip, or just above the keyboard when the page can see where it is: TAB, brackets, quotes, arrows, and a second page with = ' + - * / < > ; , and up and down. The wide key is the app's own action: RUN in STRUDEL, SEND in AGENT, HIDE (the keyboard) elsewhere. DISPLAY has KEY ROW: bottom, top or off.

## VIEW

Pictures dropped on the screen go to `/home/pictures` and open in VIEW. They are dithered into the phosphor colors by default; DITHER/COLOR (or `d`) switches. Arrow keys, space or a swipe step through the folder. SAVE SCREENSHOT (MORE, the desktop menu, VIEW's menu, or `snap` in WIRED) saves the screen as a png in `/home/pictures`.

## STEPS

A 16 step grid with up to 8 rows. Tap or drag across steps to turn them on, tap a row's name for another sound (the synths, then your own samples from `/home/samples`), - and + change the tempo. It plays through the Strudel engine with one cycle per bar (`setcps(bpm/60/4)`). The grid is saved as the first line of a `.str` file in `/home/patterns`, followed by the pattern it makes; CODE copies that pattern to a new file and opens it in STRUDEL for editing by hand. Opening a grid file opens STEPS; any other `.str` opens STRUDEL.

## Share links

SHARE AS LINK in the menus of WAVEFORM, STRUDEL and STEPS (or `share <file>` in WIRED) packs the file into the link itself, deflated and base64url'd after `#navi=`. Nothing is uploaded. Opening the link boots the OS with a copy of the file in `/home/shared`. Inside the claude.ai page there is no web address to share, so you get a code instead; `share open <code>` in WIRED turns it back into the file, and a hosted copy gives full links. The link is copied to the clipboard and also saved as a text file in `/home/shared`, in case the clipboard says no. `shareBase` in `/sys/settings.json` sets the address links point to.

## AGENT

A chat with an AI agent. Agents are listed in `/sys/agents.conf`, one per line: a name, a kind and, for servers, an address and a model.

- `claude` talks through the claude.ai page itself: no key, and it can list and read files, write files under `/home`, open apps and files, and see what is open. Each file it reads or writes shows as a line in the chat. It cannot delete anything or write outside `/home`.
- `openai` is any server that speaks the common chat format: Ollama, LM Studio, OpenRouter, a server of your own. These are chat only for now (no file tools). A key, if the server needs one, is typed with `/key <key>` and kept in this browser's storage, never on the disk, so it never goes out in a backup.

Pick an agent with the button at the top of AGENT, `/agent <name>`, or `agent <name>` in WIRED. The chat is kept in `/home/agent/chat.json`. Inside the claude.ai page, outside addresses are usually blocked, so the `openai` kind works from a hosted copy; a local server also has to allow the page's address (CORS, for Ollama: `OLLAMA_ORIGINS`).

## Install as an app, and the hosted copy

INSTALL APP (MORE, or `installapp` in WIRED) asks the claude.ai page to install the OS as a desktop app where that is offered. `node tools/build.js` also writes `docs/`, a copy that can be hosted as is (GitHub Pages from the `docs` folder works): `index.html` with a web app manifest and a service worker that keeps it working offline, the icons (`tools/icons.js` draws them), and `nyarcis.html`, the single-file version to download and open from disk. A hosted copy keeps its own disk, separate from the claude.ai page; EXPORT and IMPORT move a disk between them.

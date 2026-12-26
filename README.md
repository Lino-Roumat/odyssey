# Odyssey

A quiet web browser. The website fills the window. One thin line on top shows the page name, and a click on it opens everything else. A new tab shows the homepage: one large field to type in, and your websites under it.

Two, three or four tabs can share the window, and one more can stay in a corner while you go on with the others.

It runs on Gecko, the engine of Firefox. uBlock Origin is built in, and Firefox extensions work.

## Install it (Windows)

1. Download `Odyssey-Setup` from the [newest release](https://github.com/Lino-Roumat/odyssey/releases/latest).
2. Open it. Odyssey installs itself and starts.

Windows may warn that it does not know the program, because it has no paid signature yet. Choose "More info", then "Run anyway".

To update, open Settings and choose "Check for updates" at the bottom.

## More than one tab on screen

**Split screen.** Click the page name, go to the row of another tab with the mouse, and click the split sign. Do it again for a third and a fourth. "Split the screen" in the same menu makes an empty place, where you type an address or choose an open tab.

- Drag the line between two tabs to change their size. A double click puts it back in the middle.
- Drag the name of a tab onto another one, and they change places.
- The three buttons beside the name: take it out of the split screen, show only this tab, close it.

**A tab in the corner.** In the same menu, click the corner sign on the row of a tab. It stays there while you open other pages and tabs, and you can click, scroll and type in it.

- Drag its name to another corner. Pull its inner sides to change its size.
- The three buttons beside the name: take it out of the corner, show it large, close it.

Both are there again after a restart.

## Keys

| Keys | What they do |
| --- | --- |
| Ctrl L or Ctrl K | Address, search and open tabs |
| Ctrl T, Ctrl W, Ctrl Shift T | New tab, close it, open it again |
| Alt Home | The homepage |
| Ctrl Tab, Ctrl 1 to 9 | Go to another tab |
| Ctrl Shift L | Split the screen |
| Ctrl Shift F | Keep this tab in the corner, or take it out |
| Ctrl N, Ctrl Shift N | New window, private window |
| Ctrl D, Ctrl Shift O | Add a bookmark, see all bookmarks |
| Ctrl H, Ctrl J, Ctrl , | History, downloads, settings |
| Ctrl F, Ctrl +, Ctrl - | Find on the page, larger, smaller |
| Ctrl Shift A | Turn extensions on or off |

On Linux, Alt 1 to 9 goes to another tab.

## Start it from the source (Windows or Linux)

You need Node 22 or newer.

```
npm install
npm start
```

## How it is made

Odyssey does not build Firefox from its source, which takes hours. It takes the finished files of Firefox's long-term version, checks them, and puts its own window, name and settings in them. This takes seconds.

| Folder | What is in it |
| --- | --- |
| `engine` | Which Firefox and which uBlock Origin are used, with their checksums |
| `src/browser` | The line on top, the menu, the homepage, the split screen, and what they do |
| `src/brand` | Odyssey's name and icons, in the places where Firefox has its own |
| `src/icon.svg` | The icon. `icon-small.svg` is a simpler drawing of it, for 24 pixels and less. The other icon files are made from these two |
| `src/prefs.js` | The settings Odyssey changes in Firefox |
| `scripts` | Puts the program together, and makes the installer |
| `installer` | The Windows installer |
| `test` | The checks |

## For work on it

- `npm test` checks the parts that need no window.
- `npm run test:window` starts the real browser on a virtual screen (Linux, needs `Xvfb`, `xdotool` and `openbox`). Run `npm run build` first.
- `npm run pack:win` makes the Windows installer in `dist/`. It needs `makensis` (NSIS).
- `npm run test:install` installs it and lets it update itself. It only runs on GitHub's Windows machine, because it leaves a test version behind.

### Compatibility release lane

CI uses local websites and extensions, so it does not need accounts or internet sign-ins. For a controlled real-site smoke test, a maintainer must provide a test account and a media page on Windows and Linux. Record the date, OS, sign-in result, media result and any unsupported cases in the release checklist; never put passwords or cookies in the repository. No real-site result is claimed for 0.5.1 yet.

## Keep the engine safe

Mozilla repairs security problems about every two weeks. Odyssey gets them when you put a newer Firefox in it:

1. Find the newest `firefox` package with `esr` in its name on [conda-forge](https://anaconda.org/conda-forge/firefox/files), for `win-64` and `linux-64`.
2. Put its address, checksum, version and build number in `engine/engine.json`.
3. Publish a new version.

uBlock Origin and other extensions update themselves.

## Publish a new version

Change the version in `package.json` (`npm version --no-git-tag-version 0.5.1`), write `release-notes.md`, and merge that into `main`.

GitHub then builds the installer, tests it and publishes the release. Browsers that are already installed find it with the button in the settings. A merge that leaves the version as it was publishes nothing.

## Whose work it is

Odyssey is made from Mozilla's open source code. It is not officially associated with Mozilla or its products. See `NOTICE.md`.

# Odyssey

A quiet web browser. The website fills the window. One thin line on top shows the page name, and a click on it opens everything else.

## Install it (Windows)

1. Download `Odyssey-Setup` from the [newest release](https://github.com/Lino-Roumat/odyssey/releases/latest).
2. Open it. Odyssey installs itself and starts.

Windows may warn that it does not know the program, because it has no paid signature yet. Choose "More info", then "Run anyway".

To update, open Settings and choose "Check for updates" at the bottom.

## Keys

| Keys | What they do |
| --- | --- |
| Ctrl L or Ctrl K | Address, search and open tabs |
| Ctrl T, Ctrl W, Ctrl Shift T | New tab, close it, open it again |
| Ctrl Tab, Ctrl 1 to 9 | Go to another tab |
| Ctrl N, Ctrl Shift N | New window, private window |
| Ctrl D, Ctrl Shift O | Add a bookmark, see all bookmarks |
| Ctrl H, Ctrl J, Ctrl , | History, downloads, settings |
| Ctrl F, Ctrl +, Ctrl - | Find on the page, larger, smaller |

## Start it from the source (Windows, Mac or Linux)

You need Node 22 or newer.

```
npm install
npm start
```

## For work on it

- `npm test` checks the parts that need no window.
- `npm run test:window` starts the real browser on a virtual screen (Linux, needs `Xvfb` and `xdotool`).
- `npm run pack:win` makes the Windows installer in `dist/`. It needs Windows, or Linux with Wine.
- `npm run test:install` installs it and lets it update itself. It only runs on GitHub's Windows machine, because it leaves a test version behind.

| Folder | What is in it |
| --- | --- |
| `src/main` | Windows, tabs, addresses, saved data, questions from websites |
| `src/ui` | The line on top and the menu |
| `test` | The checks |

## Publish a new version

1. Change the version in `package.json` (`npm version --no-git-tag-version 0.3.0`) and write `release-notes.md`.
2. On GitHub, make a release with a new tag of the same number, such as `v0.3.0`, and mark it as a pre-release. Pushing the tag alone works too.

GitHub then builds the installer, tests it, adds it to the release and makes that release the newest one. Browsers that are already installed find it with the button in the settings.

# Odyssey

A quiet web browser. The website fills the window. One thin line on top shows the page name, and a click on it opens everything else.

## Start it (Windows)

`Odyssey-windows.zip` is not in this repository, because it is too large for GitHub. `npm run pack:win` makes the same folder in `dist/`.

1. Unzip `Odyssey-windows.zip`.
2. Open the folder `Odyssey-win32-x64`.
3. Start `Odyssey.exe`.

Windows may warn that it does not know the program, because it has no paid signature yet. Choose "More info", then "Run anyway".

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
- `npm run pack:win` makes the Windows program in `dist/`.

| Folder | What is in it |
| --- | --- |
| `src/main` | Windows, tabs, addresses, saved data, questions from websites |
| `src/ui` | The line on top and the menu |
| `test` | The checks |

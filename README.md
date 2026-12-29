# Nachmil Nachtibil

A small dark mode extension for Chrome. No account, tracking or payment.

## Install

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose **Load unpacked** and pick the `extension` folder.
3. Turn off any other dark mode extension.
4. Pin it from the puzzle menu to see its button.

The toolbar button opens a small window:

- **The big switch** turns it off or on for the site you are on, including its subdomains. Open tabs follow at once. If a page still misbehaves, press **Reload page**: it then loads without the extension.
- **All other sites** turns it off or on for the rest. Turn it off to keep dark mode only on the sites you choose.
- **Report a problem** opens a filled-in GitHub issue with the page address, what is wrong, your note and a few technical facts. You can point at the broken part of the page first, and it can copy a screenshot for you to paste there.

After an update, press the reload arrow on its card. Open tabs follow by themselves. Needs Chrome 127 or newer.

## How it works

It reads the colours the browser has already worked out for each element and overrides them before the page is drawn.

- **It changes only what sits on a light background.** Pages that are already dark keep their exact colours.
- **Text tells it about pictures.** Dark text on a picture means the picture is light, so the picture is dimmed. Light text means it is dark, so it stays.
- **Parts far below the screen, and hidden menus, wait** until they are about to be shown.
- **Dark logos on transparent backgrounds are flipped** when the page behind them turned dark.
- **Printing and text you are editing** are left clean.

There is no AI in it and no per-site rule list. No Dark Reader code or output was used to build the extension.

## Privacy

It stores only whether it is on or off and the sites you chose, and sends nothing about you by itself. A report
is kept in memory until you open it or close the browser. It goes to GitHub only when you open one, and anyone can read it once you submit it. It holds the page address without the part after `?`,
the names, sizes and colours of the part you pointed at, and how long the extension worked. It never copies text from the page, but a
screenshot shows it, so look before you paste. A logo served by another site cannot be read in the page, so it is downloaded a second
time from that same site, without cookies, after the page has loaded. Sites can detect the extension from the `data-dk`
attributes it adds.

## Test

```
cd test && npm install
npm test                          # fixed checks on a local page
node bench.mjs 0 1 python.org     # live comparison; needs Dark Reader's build unpacked in test/darkreader
uv run --no-project --with pillow --with numpy python score.py
```

`sites/set3.txt` was never used for tuning before its first run. Use new sites for the next honest comparison.

## Known gaps

- Light pictures and videos without text on them stay bright (Apple's banner).
- Some logos stay dark or have a white box around them.
- Coloured text inside an editor on a light site is shown in one colour while editing.
- Not tested: pages behind a login, long sessions, Firefox, Android.

## License

MIT, see [LICENSE](LICENSE).

# Sage Grove Hub (the page)

This is the page people open. It holds layout, wording and the logo. **No data lives here.**

- All business data sits in a private database. It only loads after sign-in, and the database decides what each person may read.
- The address and key in `hub.js` are the public kind: they let the page ask, nothing more.
- No names, emails, phone numbers, clients or amounts belong in this repository. Tests use made-up data only.

## Files

| File | What it is |
|---|---|
| `src/index.src.html`, `src/hub.js` | The source. Edit these. |
| `build.py` | Builds `index.html` and `hub.js` (inlines the logo, stamps `VERSION`). |
| `index.html`, `hub.js`, `manifest.webmanifest`, icons, `vendor/` | What GitHub Pages serves. |
| `tests/` | `node tests/check.js` opens the built page with a made-up stand-in database and checks sign-in, every screen, light and dark, and phone widths. |

## Changing it

1. Edit files in `src/`, bump `VERSION`.
2. `python3 build.py`, then `node tests/check.js` (0 problems).
3. Commit and push to `main`. The page updates in a minute or two.

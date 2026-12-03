# TropSplit

**Split group costs. See who owes whom after a trip or a dinner.**

Add the people, log what everyone paid in any currency, and TropSplit works out the balances and the fewest payments needed to settle up. It's part of the Trop family, alongside [TravelTropia](https://febolukbasi.github.io/TravelTropia/) and [Trally](https://febolukbasi.github.io/Trally/).

Live: https://febolukbasi.github.io/TropSplit/

## Features

- **Groups**: one per trip or dinner. Switch between them from the top bar.
- **Flexible splits**: equally, by shares (for example 2 : 1 : 1) or by exact amounts.
- **Multi-currency**: each expense can be in its own currency, with a rate to the group's settle currency. *Use today's rate* fills the rate in from ExchangeRate-API, and TropSplit remembers the last rate you used.
- **Settle up**: the shortest list of payments (at most people − 1). *Mark paid* records each payment.
- **Exact maths**: amounts are stored in cents (or yen, and so on), so shares always add up to the total.
- **Export**:
  - *Send to Trally*: on febolukbasi.github.io this adds the group straight into Trally as a list. Anywhere else it downloads a Trally file (in Trally: Import, pick the file, then Add lists).
  - *CSV*: one row per expense, with each person's share and a balance row. It opens in Excel or Sheets, and Trally can import it too.
  - *Copy text*: a summary ready to paste into the group chat.
  - *Share link*: puts the whole group in a link that someone else can open.
  - *Backup / restore*: all groups as a JSON file.
- **Import from TravelTropia**: when both apps run on the same site, TropSplit reads trips straight from TravelTropia. The travellers become the group, and the logged expenses come along with them.
- Light and dark themes, works on phones, keyboard shortcut `N` for a new expense. There's no account and no server; data stays in the browser (localStorage).

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page structure and dialogs |
| `style.css` | Styles (palette shared with TravelTropia) |
| `core.js` | Calculation core: splitting, conversion, balances, settle-up. No DOM, so it's testable in Node |
| `app.js` | UI, storage, import and export |
| `tests/core.test.js` | Unit tests, including 2,000 randomised groups |

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
node tests/core.test.js   # run the tests
```

## Deploy (GitHub Pages)

Go to Settings → Pages → *Deploy from a branch* → `main` / root. The site appears at `https://<user>.github.io/TropSplit/`. TravelTropia import and direct sending to Trally only work when TropSplit is on the same domain as those apps.

Made by Trop©

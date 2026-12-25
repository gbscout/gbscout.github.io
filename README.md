# GBScout

A static reference site for tracking and comparing peptide group buy organizations, events, prices, fees, testing coverage and completion times. It is a historical database, not a storefront.

The repository ships with **fictional demonstration data**. Remove it before launch: see [Remove the demonstration data](#remove-the-demonstration-data).

## First-time setup on GitHub Pages

1. In the repository, open **Settings**, then **Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main`, or open **Actions**, choose **Check and deploy** and select **Run workflow**.

The site uses relative addresses and `#/` links, so the same build works at `https://name.github.io/` and at `https://name.github.io/repository/`. If you rename or move the repository, update `repositoryUrl` in `data/site.json`. That value only powers the upload link in Data Management.

## Add and update data without code

1. Open the site and go to **Data Management**.
2. Make changes:
   - **Records** adds, edits, archives and deletes single records. Select several rows to change one field on all of them.
   - **Enter prices in bulk** is a spreadsheet-style grid. You can paste cells from Excel or Google Sheets.
   - **Import** reads CSV or JSON and shows a preview with every problem before saving.
3. Open **Review and publish**, download the changed files, and upload them to the `data` folder on GitHub using the link on that page.
4. GitHub checks the data and redeploys. If the data has an error, the deployment stops and the current site stays up. The reason is in the **Actions** tab.

Your draft is stored **only in the browser you used**. Nobody else sees it until you commit the files. Clearing site data deletes it.

Commit both files together when a change spans two tables, for example a new event and its prices.

### Rules that keep the data honest

- **Unknown stays unknown.** Leave a value blank (`null` in JSON). Enter `0` only when zero is documented.
- **`null` and an empty list are different.** For `testingCovered` and `laboratoryIds`, `null` means unknown and `[]` means documented as none. In CSV, use a blank cell and `none`.
- **Prices are never overwritten.** A new price is a new record whose `revisionOf` names the old one. `price_change` means the announced price changed, and both count in averages. `correction` means the old entry was a mistake, and it is left out of averages.
- **Scheduled dates keep the first announcement.** Record what really happened in the actual dates.
- **Announced testing is not completed testing.** What was promised goes in the event's `testingCovered`. Evidence goes in testing records, with a report link.
- **No personal information.** Never enter participant names, addresses, payment details or contact details. The repository and its history are public.

### CSV imports

Download templates from **Import** or `templates/`. The example row is skipped. Columns that point to another record accept an ID, a name or an abbreviation; for events, write the organization and event name together. Separate several values in one cell with `|`. Unit and pricing basis are always required, because they change the calculations.

`totalMilligrams`, `pricePerVial` and `pricePerMilligram` are optional. When present, they are checked against the row, which catches unit and kit-size mistakes. They are never stored.

### Edit the JSON directly

You can also edit `data/*.json` on GitHub or locally. Run `npm run validate` first if you work locally.

## Remove the demonstration data

Demonstration records have `"isDemo": true`, and the site shows a banner while any organization or event has it.

```sh
npm ci
npm run demo:remove
npm run validate
git add data && git commit -m "Remove demonstration data" && git push
```

This removes the fictional organizations, events, prices, laboratories and testing records. It keeps the peptide directory and testing categories, which are real reference entries; edit or delete those in Data Management. If one of your own records still depends on a demonstration record, the command names it and changes nothing.

Without a terminal: in GitHub, replace the contents of `group-buys.json`, `events.json`, `pricing.json`, `laboratories.json` and `testing-records.json` in `data/` with `[]`, in one commit.

`npm run demo:generate` rebuilds the demonstration data. It refuses to run once real records exist.

## Development

Requires Node 22 or later.

| Command | What it does |
|---|---|
| `npm ci` | Install |
| `npm run dev` | Start a local server |
| `npm run check` | Types, data validation, tests and build, as run on GitHub |
| `npm run validate` | Check `data/` |
| `npm run generate:schemas` | Rebuild `schemas/` and `templates/` after changing the model |

### Structure

| Path | Contents |
|---|---|
| `data/` | The database, one JSON file per table, plus `site.json` |
| `schemas/`, `templates/` | JSON Schemas and CSV templates, generated from the model |
| `src/lib/` | Model, calculations, validation, CSV, search and filters. No interface code |
| `src/ui/`, `src/pages/`, `src/manage/` | Shared components, public pages and the data editor |
| `scripts/` | Validation, schema generation and demonstration data tools |
| `tests/` | Tests for calculations, validation, imports, filters and the committed data |

Built with TypeScript, Preact and Vite. Charts are plain SVG. There is no server, database or API key.

### Relationships

```
group-buys 1─* events 1─* pricing *─1 peptides
                  │ 1
                  └──* testing-records *─1 testing-types
                              *─0..1 peptides, laboratories
events *─* laboratories, testing-types      pricing 0..1─1 pricing (revisionOf)
```

### Change the model

`src/lib/model.ts` defines every table and field. Forms, CSV columns, validation and schemas follow from it. After a change, update `src/lib/types.ts` and run `npm run generate:schemas`.

New testing categories, laboratories and peptides are data. They need no code change.

### Add an authenticated backend later

Pages read from a `DataSource` (`src/data-source.ts`), and the editor produces a `ChangeSet` (`src/lib/changes.ts`). To move to an API, implement `load` and `save` for it and pass the new source to `start` in `src/main.tsx`. The pages, calculations and validation stay the same.

## Known limits

- Currencies are never converted, and IU is never converted to milligrams.
- Everything loads up front. This was tested with 40,000 prices across 2,000 events. Far larger data would need splitting.
- Hiding a record in a later commit does not remove it from the Git history.

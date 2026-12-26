# GBScout

A static reference site for tracking and comparing peptide group buy organizations, events, vendors, prices, fees, testing coverage and completion times. It is a historical database, not a storefront.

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

To show a flyer on an event, open `data/flyers` on GitHub, choose **Add file**, then **Upload files**, and add the image. Name it with lowercase letters, numbers and hyphens, such as `my-event-flyer.webp`. Then enter that file name under **Flyers** on the event. Check the image for personal details first, and remove its metadata. The data check fails if a listed flyer is missing.

Commit both files together when a change spans two tables, for example a new event and its prices.

### Rules that keep the data honest

- **Unknown stays unknown.** Leave a value blank (`null` in JSON). Enter `0` only when zero is documented.
- **`null` and an empty list are different.** For `testingCovered` and `laboratoryIds`, `null` means unknown and `[]` means documented as none. In CSV, use a blank cell and `none`.
- **Prices are never overwritten.** A new price is a new record whose `revisionOf` names the old one. `price_change` means the announced price changed, and both count in averages. `correction` means the old entry was a mistake, and it is left out of averages.
- **Scheduled dates keep the first announcement.** Record what really happened in the actual dates.
- **Announced testing is not completed testing.** What was promised goes in the event's `testingCovered`. Evidence goes in testing records, with a report link.
- **Mark assumed kit sizes.** When the source does not print how many vials a kit holds, set **Kit size is** to "Assumed". The site shows "(assumed)" beside the price.
- **Vendors belong to products.** Add the vendor under **Records** first, then choose it on each price. The same product from two vendors is two listings, not a price change. You can fill in an unknown vendor on a published price, but replacing a known one is recorded as a correction.
- **Guarantees are promises, not results.** Record what the vendor guarantees on each price: mass, purity, endotoxins, HGH dimer and reship if seized. Leave a guarantee unknown when the source does not mention it, and choose "Not offered" only when the source says so. Leave the limit blank when a guarantee gives no number. Test results go in testing records. Guarantees can be edited on a published price, and earlier values stay in the Git history.
- **Variance vials are counted per test.** Enter only the extra vials. Each test already uses 1 vial, so 1 variance vial means 2 vials in total. The announced number for each type of test goes on the event. The number for a particular product goes on its testing record.
- **No personal information.** Never enter participant names, addresses, payment details or contact details. For an organizer, enter only the public name or handle and the public website, Telegram and Discord links. The repository and its history are public.

### CSV imports

Download templates from **Import** or `templates/`. The example row is skipped. Columns that point to another record accept an ID, a name or an abbreviation; for events, write the organization and event name together. Separate several values in one cell with `|`. In `announcedVarianceVials`, write each test with its number, such as `M/P: 3 | Endotoxins: 1`. Dates are `2026-01-31`, or `1/31/2026` (month first) as Excel saves them. Unit and pricing basis are always required, because they change the calculations. In `kitSizeSource`, write `stated` or `assumed`. For each guarantee, write `guaranteed` or `not_offered`, or leave it blank when unknown. Percentages are plain numbers, so 99% is `99`. For raw powder sold per gram, use `per_gram` with a strength of 1 `g` and leave `vialsPerKit` blank.

`totalMilligrams`, `pricePerVial` and `pricePerMilligram` are optional. When present, they are checked against the row, which catches unit and kit-size mistakes. They are never stored.

### Edit the JSON directly

You can also edit `data/*.json` on GitHub or locally. Run `npm run validate` first if you work locally.

## Demonstration data

The fictional demonstration records were removed when the first real organizations were added. They remain in the Git history.

To try the site with sample data, work in a separate copy of the repository, empty the files in `data/` except `testing-types.json` and `site.json` to `[]`, and run `npm run demo:generate`. It refuses to run while real records exist. Every record it creates has `"isDemo": true`, the site shows a banner while any are present, and `npm run demo:remove` deletes them all.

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
| `data/` | The database, one JSON file per table, plus `site.json` and event images in `flyers/` |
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
vendors 0..1─* pricing
```

### Change the model

`src/lib/model.ts` defines every table and field. Forms, CSV columns, validation and schemas follow from it. After a change, update `src/lib/types.ts` and run `npm run generate:schemas`.

New testing categories, laboratories, vendors and peptides are data. They need no code change.

### Add an authenticated backend later

Pages read from a `DataSource` (`src/data-source.ts`), and the editor produces a `ChangeSet` (`src/lib/changes.ts`). To move to an API, implement `load` and `save` for it and pass the new source to `start` in `src/main.tsx`. The pages, calculations and validation stay the same.

## Known limits

- Currencies are never converted, and IU is never converted to milligrams.
- Everything loads up front. This was tested with 40,000 prices across 2,000 events. Far larger data would need splitting.
- Hiding a record in a later commit does not remove it from the Git history.

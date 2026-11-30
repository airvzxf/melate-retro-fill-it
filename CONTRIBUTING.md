# Contributing

Technical documentation for developers contributing to the Melate Retro Fill-It project.

## Architecture

This project is a **Tampermonkey userscript** (single-file JavaScript) that runs in the browser context on the Melate Retro lottery page.

### Target Page

- **URL**: `https://miloteria.mx/melate-retro`
- **Framework**: Vue.js / Nuxt.js (detected via `data-v-*` attributes and `window.__NUXT__`)
- **Purchase Page**: `https://miloteria.mx/buy` (navigated to from the selection page)

### DOM Structure

#### Number Selection Grid

Numbers 1–39 are laid out in a `<table>` with 4 columns (1–9, 10–19, 20–29, 30–39). Each number is a table cell:

```html
<td data-v-045c830e="" class="rounded-lg shadow text-center w-10 number-container hover:bg-red-100">
  <label data-v-045c830e="" class="block text-center">
    <input data-v-045c830e="" type="checkbox" hidden="hidden" value="3">
    <span data-v-045c830e="" class="text-center block number-container-number texto">3</span>
  </label>
</td>
```

**Selector to find a number**: `td.number-container input[value="${num}"]`

**Important**: The Vue click handler is on the `<label>` element, NOT the `<td>`. Clicking the `<td>` directly does **not** trigger Vue's reactive system. You must use:
```javascript
input.closest("label").click();
```

#### Action Buttons

| Button | Purpose | Selector Strategy |
|---|---|---|
| **Agregar** | Add current 6-number selection as a series | `button` with text "Agregar" |
| **Eliminar** | Remove the selected series from the table | `button` with text "Eliminar" |
| **Limpiar** | Clear all selected numbers from the grid | `button` with text "Limpiar" |
| **Comprar** | Navigate to purchase page (`/buy`) | `button` with text "Comprar" |

Buttons are found by iterating `document.querySelectorAll("button")` and matching `textContent.trim()`.

#### Combinations Table ("Mis combinaciones")

Shows added series with columns: Boleta (A–F), Combinación, Costo, Juego. Each series is a
`<tr class="cursor-pointer …">`; the combination is the second `<td>` (`13-15-16-24-32-33`).
Clicking a row selects it, and the selected row has the class `melate-color` (the other rows
alternate `bg-white` / `bg-gray-100`):

```html
<tr class="mt-2 cursor-pointer melate-color text-white">
  <td class="mx-1 w-[3.49rem] grid grid-cols-2">…<span class="block">A</span></td>
  <td class="w-auto text-left">13-15-16-24-32-33</td>
  <td class="mr-2 text-right w-20">$10.00</td>
  <td class="text-center">MR</td>
</tr>
```

To delete all series the script selects the first row (`SELECTED_ROW_CLASS`) and clicks
"Eliminar", one row at a time, and stops if a row is not selected or not removed.

**Important**: The page has **4 tables** (number grid, combinations, próximos sorteos, resultados). Always use `.table-container table tr` to scope queries to this table only.

#### Purchase Page (`/buy`)

- "Proceder a pago" table listing all series with prices.
- **"Pagar"** button: `.primary-button.action-button`
- **"Cancelar"** button: `.danger-button.action-button`
- Clicking "Cancelar" navigates back to `/melate-retro` with series preserved.

### Script Flow

```
Page Load → Wait for the page to render (max 30 s) → Show input modal
                           ↓
                 Parse input (4 formats)
                           ↓
              For each series (1–6):
                 ├─ Click "Limpiar" (clear grid)
                 ├─ Click each number cell
                 └─ Click "Agregar"
                           ↓
              Validate combinations table
                           ↓
              Click "Comprar" → /buy page
                           ↓
              User clicks "Pagar" or "Cancelar"
```

### Input Parsing

Four formats supported:

1. **CSV with prefix** (8 values): First 2 values (game number, contest) are stripped.
   ```
   30,1621,3,15,23,24,28,32
   ```
2. **Arrow format**: Content between `>>` and `<<` is split by `-`.
   ```
   >>  3  -  15  -  23  -  24  -  28  -  32  <<
   ```
3. **Plain CSV** (6 values): Whitespace around commas is trimmed.
   ```
   3, 15,  23, 24, 28, 32
   ```
4. **Space-separated** (6 values): Split on any run of spaces or tabs. Leading zeros
   and misaligned indentation are accepted.
   ```
     03  14  18  19  34  35
   ```

## Development

### Automated Tests

The parsing and checks are pure functions tested with Node's built-in test runner
(no dependencies). The modal and the page readiness check are tested against a small
fake DOM. In Node the script exports them instead of running `main()`:

```bash
node --check melate-retro-fill.user.js
node --test test/
```

The **CI** workflow (`.github/workflows/ci.yml`) runs these on every pull request and
push to `main`. It also checks the userscript header and that `CHANGELOG.md` has a
section for the current `@version`.

### End-to-End Check

`e2e/run.js` loads the script into a fresh Chromium (Playwright, no
Tampermonkey) on the real `https://miloteria.mx/melate-retro` page, without
login, and checks the modal, the notice, "Borrar todo", replacing and
appending, "Cancelar" and Escape. Without login "Comprar" leads to the login page,
so nothing is bought. It is not part of CI because it depends on the live site.

```bash
cd e2e
npm install
npm test                                   # CHROMIUM_PATH=/path/to/chromium to pick the browser
```

Screenshots of each step and the browser console log are saved in `e2e/out/`.

### Testing Locally

1. Install Tampermonkey in Firefox.
2. Create a new script and paste the contents of `melate-retro-fill.user.js`.
3. Navigate to `https://miloteria.mx/melate-retro` (logged in).
4. The input modal appears automatically.

### Console Debugging

All script output is prefixed with `[Melate Retro Fill-It]`. Open `F12` → Console to see:
- Parsed series
- Selection progress
- Validation results
- Error details

### Modifying the Script

Key constants at the top of the IIFE:

| Constant | Default | Description |
|---|---|---|
| `MAX_SERIES` | `6` | Maximum number of series (Melate Retro limit) |
| `NUMBERS_PER_SERIES` | `6` | Numbers per series |
| `MIN_NUMBER` | `1` | Minimum valid number |
| `MAX_NUMBER` | `39` | Maximum valid number |
| `DELAY_BETWEEN_ACTIONS_MS` | `400` | Delay after clearing/before adding (ms) |
| `DELAY_BETWEEN_SERIES_MS` | `800` | Delay between adding consecutive series (ms) |

### Releasing

1. In the same pull request as the change, bump `@version` in the userscript header
   and add its section to `CHANGELOG.md` (CI fails without it).
2. After the merge, tag the merge commit and push the tag:
   ```bash
   git switch main && git pull --ff-only
   git tag v1.2.3
   git push origin v1.2.3
   ```
3. The **Release** workflow (`.github/workflows/release.yml`) checks that the tag
   matches `@version`, runs the tests and publishes the GitHub release with the
   `CHANGELOG.md` section as notes and `melate-retro-fill.user.js` attached.
   Tampermonkey picks it up through `@updateURL`.

### Potential DOM Changes

The site may update its Vue components. If the script stops working:

1. Check if `td.number-container` still exists.
2. Check if `input[value="N"]` is still inside the cells.
3. Check if button text has changed.
4. Check the browser console for error messages.

## Detection Considerations

The miloteria.mx site is a standard Vue/Nuxt application with no observed anti-extension or anti-automation measures. However:

- Tampermonkey injects scripts at `document-idle`, which is harder to detect than `document-start`.
- The script uses native DOM clicks (no synthetic events), which are indistinguishable from user interaction.
- If the site ever adds Tampermonkey detection, the same script can be pasted directly in the browser console as a fallback.

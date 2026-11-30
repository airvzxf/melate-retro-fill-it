# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). The release workflow publishes the
section of each version as its GitHub release notes.

## [1.4.0] - 2026-11-30

### Changed

- The modal, its messages and the script's alerts and console log are in
  Spanish, like the page: the buttons are "Llenar series", "Borrar todo" and
  "Cancelar", and the option is "Reemplazarlas con las series pegadas".

### Fixed

- The README and CONTRIBUTING no longer describe the fixed 1.5 s wait before
  the modal opens.

## [1.3.1] - 2026-11-30

### Fixed

- The modal opens once the page has rendered the number grid, "Mis
  combinaciones" and its buttons, instead of after a fixed 1.5 s wait. If they
  are not there after 30 s, the script says so and stops.
- The notice of the series already in "Mis combinaciones" follows the table
  when the page renders it after the modal opens, and "Fill Series" never
  replaces or adds to series the notice did not show.
- After "Clear & Delete", the number grid is cleared too.

### Added

- Tests for the modal and the page readiness check against a fake page.
- `e2e/`: an optional check of the script against the real miloteria.mx page
  in a browser without login (screenshots and console log in `e2e/out/`).

## [1.3.0] - 2026-11-29

### Added

- When "Mis combinaciones" already has series, the modal says how many and
  offers to replace them with the pasted series (checked by default). They are
  deleted only when "Fill Series" is clicked.
- "Clear & Delete" button: empties the text box and deletes every series of
  "Mis combinaciones", after a second click to confirm.
- Tests for reading and deleting the table rows against a fake page.

## [1.2.2] - 2026-11-29

### Fixed

- Series already in "Mis combinaciones" (for example after "Cancelar" on the
  purchase page) are taken into account: the script stops if the new series
  would exceed six in total, and validates only the series it added.

### Added

- Repeated series, within the input or already in the table, are reported in
  the modal. Clicking "Fill Series" again adds them anyway.
- Automated tests for the input parsing and checks (`node --test test/`).
- CI workflow that checks the syntax and runs the tests on every pull request.
- Release workflow: pushing a `v*` tag checks it against `@version`, runs the
  tests and publishes the release with the script attached.
- This changelog.

## [1.2.1] - 2026-11-29

### Added

- `@downloadURL` and `@updateURL` point to the script of the latest release,
  so Tampermonkey updates it on its own.

### Changed

- README and CONTRIBUTING describe the input modal and the space-separated
  format.

## [1.2.0] - 2026-11-28

### Added

- Space-separated input: any amount of spaces or tabs, leading zeros and
  misaligned lines, e.g. `  03  14  18  19  34  35`.

## [1.1.1] - 2026-04-01

### Fixed

- All error messages are shown as alerts.

## [1.1.0] - 2026-03-31

### Changed

- The input prompt is replaced by a custom modal with a textarea.

## [1.0.0] - 2026-03-31

### Added

- First version: parse up to six series (CSV with prefix, arrow format and
  plain CSV), select the numbers, add each series, validate the combinations
  table and click "Comprar".

[1.4.0]: https://github.com/airvzxf/melate-retro-fill-it/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/airvzxf/melate-retro-fill-it/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/airvzxf/melate-retro-fill-it/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/airvzxf/melate-retro-fill-it/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/airvzxf/melate-retro-fill-it/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/airvzxf/melate-retro-fill-it/compare/718c2a4...v1.2.0

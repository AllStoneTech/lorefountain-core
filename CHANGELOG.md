# Changelog

All notable changes to LoreFountain-Core are recorded here. This project follows [Semantic Versioning](https://semver.org/). While the version is 0.x, a minor version can change a format or an API; products pin an exact release.

## [Unreleased]

## [0.6.0] - 2026-12-22

Formats and planners the products asked for (ADR-0011). `pronunciation` widens from a string to a string or an object, so a product that reads it as a string must handle both.

### Added

- **`output.clipResolution`** in `producer.lfp.json`: `720p` (default) or `1080p` for generated video clips.
- **Approved shot lists** (ADR-0013, `producer/shotPlans`): `producer/shotplans.lfp.json` splits scenes written without `SHOT:` lines into planned shots; `readShotPlans`, `sceneRanges`, `sceneSourceText`, `paragraphStarts`, `shotPlanInsertions` (the `SHOT:` lines a plan adds, also for writing them into the script), `applyInsertions` and `plannedShotMap` (the shot map as if they were written, with the original line numbers). A plan whose scene changed is reported as stale and not used.
- **Character versions per scene** (ADR-0012, `assets/versionSelection`): a manifest version can start `from` a Production Code (`"2x01"`, or `"2x01/4"` for a scene) or at a Timeline `event`; `selectVersion` picks the version a scene shows, `versionsInEffect` reads a shot's overrides and `findVersionIssues` reports starts that can't be placed. A new `VERSION: CHARACTER n` line overrides the version for the rest of its scene (flashbacks); shots gain `versions` and `activeVersions`, and the breakdown a cast member's `version`.
- **Presenter Band settings** (`producer/config`): `presenter` (source, clips, side, move, scrolling captions, scene overrides), a shot's `presenter` override with mid-shot `changes`, and a text style's `highlight`. An older reader reports a `producer.lfp.json` that uses them as invalid.
- **Published sidecar formats** (`sidecars/formats`): Zod schemas for `.shots.json` and `.cues.json` as read from disk, `parseShotSidecar`/`parseCueSidecar` and `readShotSidecar`/`readCueSidecar`, which report a missing file, malformed JSON, a wrong shape or a newer `schema_version` without throwing. Objects are loose, so a field added later within version 1 is kept.
- **Line recordings follow their lines** (`producer/lineMatch`): `matchLineTakes` matches per-line recordings to the current lines by fingerprint as well as position (same place and text, then same text elsewhere, then same place with changed text), and `applyLineRenames` moves them all at once. Inserting a line no longer makes every later recording in the shot look stale.
- **Consent records** (`producer/consent`): `producer/consent.lfp.json`, keyed by character id and kind (`likeness`, `voice`), each with who gave it, what it covers, the day it was given, an optional last day and evidence; `readConsent` and `consentFor` (given, expired or missing on a day).
- **Structured pronunciation** (`model/pronunciation`): on entities and now also on glossary terms, a respelling string or `{ respelling, ipa }` with at least one; `pronunciationParts` (IPA without enclosing `/…/` or `[…]`) and `pronunciationLabel`.
- **Several reference images per character version and look**: `references` (each a `file` and an optional `angle` such as `front`, `three-quarter`, `profile`, `back` or `sheet`, any label allowed) on `characters.json` versions and looks; `characterReferenceImages` lists a version's or look's images, main file first.
- **Scene numbers** (`shots/sceneNumbers`): a heading's Fountain `#4A#` is read (`sceneNumber` on scan items and on each shot), and pure planners lock (keep written numbers; a new scene after 4 becomes 4A, before 1 becomes A1), unlock, and renumber with an old-to-new list.
- **The rename map** (`renames/renameMap`): `lorefountain.renames.json`, an append-only, version-controlled list of shot-tag and scene-number renames for the Producer, with `appendRenames`, `serializeRenameMap` and `currentShotTag`, which follows chained renames.
- **A release workflow**: pushing a `v*` tag that matches `package.json` runs the checks, packs the package and attaches it to a GitHub release with the version's changelog section as notes.

### Changed

- `ShotMapEntry` gains an optional `sceneNumber`; `HeadingItem` gains `sceneNumber`. Additive.

### Fixed

- **Consecutive centered lines are no longer dropped.** `> ONE <` followed directly by `> TWO <` left both out of the shot map; each is now recorded with its own line number.

## [0.5.1] - 2026-12-05

A scene that opens with only sound is no longer an untagged shot. Install the prebuilt package attached to the release (`lorefountain-core-0.5.1.tgz`).

### Changed

- **`untagged-implicit-shot` no longer fires for a scene that opens with only sound** (ADR-0010, amended). A scene whose content before its first `SHOT:` is only `AMB:`, `MUSIC:` or `SFX:` cues, `LOOK:` lines or `FADE IN:` has nothing to draw, so it isn't an untagged shot; the Producer already folds it into the shot after it. The shot map itself is unchanged: that opening shot 0 still holds those cues. Orun drops from 21 of these warnings to none.

## [0.5.0] - 2026-11-15

`LOOK:` lines with the per-script breakdown, and named picture overlays in `producer.lfp.json`. Install the prebuilt package attached to the release (`lorefountain-core-0.5.0.tgz`).

### Added

- **`LOOK: CHARACTER label` lines**: a prefix line saying a character is in a look from there until their next `LOOK:` in the script, across shots and scenes. The character is the longest character name or alias the text starts with (so `DR. ADA OKAFOR lab coat` works); a `-`, dash or `:` before the label is dropped. `buildShotMap` writes `looks` (the lines written in the shot) and `activeLooks` (each character's look at the end of the shot) to the shot, only when a script uses them, and warns `look-unknown-character` and `look-missing-label` for a line it can't read. New `shots/looks` exports `findLookIssues`, which warns `unknown-look` when a label isn't one of the character's `looks` in `characters.json` (a character with no looks listed isn't checked). New `shots/breakdown` exports `buildBreakdown` and `breakdownPathFor` (`<script>.breakdown.json`): per scene, the cast with their looks, locations, props, sounds and on-screen text. Exports remove `LOOK:` lines with the shot lines.
- **`producer.lfp.json`:** `overlays` (named picture overlays: `grain` with `strength`, `light-leak` with `color` and `opacity`, `asset` with `file`, `position`, `scale` and `opacity`), `overlayDefaults` (names applied to every shot), `sceneOverlays` (names per scene number) and `shots[tag].overlays`. New exports `overlayDefinitionSchema`, `OverlayDefinition` and `OVERLAY_POSITIONS`. All optional; existing files stay valid.

## [0.4.0] - 2026-11-14

Producer file names carry `.lfp.`, on-screen text prefix lines, shot tags, cue-extension checks and more Producer config. Install the prebuilt package attached to the release (`lorefountain-core-0.4.0.tgz`).

### Changed

- **Producer file names carry `.lfp.`** (ADR-0009): `producer.json` is now `producer.lfp.json`, and `producer/takes.json` and `producer/provenance.json` are `producer/takes.lfp.json` and `producer/provenance.lfp.json`. New: `PRODUCER_FILE_MARKER`, `isProducerFileName`, and the old names as `LEGACY_PRODUCER_CONFIG_FILE_NAME`, `LEGACY_TAKES_FILE` and `LEGACY_PROVENANCE_FILE`. The readers don't fall back to the old names.

### Added

- **`SUPER:`, `TITLE CARD:` and `CHYRON:` prefix lines**: `PREFIX_KEYWORDS` gains the three keywords (`TITLE CARD` is two words), so `matchPrefixLine`, `scanScript` and the misread-as-cue handling recognize them, forced with `!` or not, even when Fountain reads an all-caps line as a character cue. `buildShotMap` writes each to the shot's `onScreen` as `{ kind: 'super' | 'titleCard' | 'chyron', tag?, text, line }`, in script order beside centered text; the optional leading `[tag]` is a text style key (`textStyles` in `producer.lfp.json`). A prefix with no text writes nothing. Exports never remove these lines (they are ordinary screenplay action); only their `[tag]` goes when tags are off.
- **Cue-line extensions written as a parenthetical** (ADR-0010): `buildShotMap` warns `cue-extension-parenthetical` for a parenthetical directly under a cue that starts with `V.O.`, `O.S.`, `O.C.` or `FILTERED`, such as `(V.O., FILTERED — not Lucien)`. New `fountain/cueExtensions` exports `CUE_EXTENSIONS` and `splitExtensionParenthetical`, which separate the extensions from the remaining wording and report an ambiguous form (`(V.O. reading)`) instead of guessing.
- **Shot tags are expected** (ADR-0010): `untagged-shot` (a `SHOT:` line with no `[tag]`) and `untagged-implicit-shot` (a scene whose opening content has no `SHOT:` line to carry a tag; only in a script that uses `SHOT:`) are warnings. New `shots/tagShots` exports `planShotTags` and `applyShotTags`, which generate stable ID tags such as `1x03-04-02`: never overwriting or duplicating a tag, never renumbering on an insert, idempotent.
- **`producer.lfp.json`:** `production` (`type`, one of the nine production types in `PRODUCTION_TYPES`, and optional `outputs`), `budget` (`maxJobsPerRun`, `maxCostPerRun`, `maxCostTotal`), and `shots[tag].treatment` (`still`, `animated` or `card`, in `SHOT_TREATMENTS`). All optional; existing files stay valid.
- **`producer.lfp.json`:** `agents`, the language model each Producer agent uses (`provider` and `model`, by agent id). Optional.
- **`producer/takes.lfp.json`:** optional `references`, accepted takes for Producer-made reference images, keyed `<entity-id>:<version>[:<look>]`. These stay in the Producer's records and never go into LoreFountain's manifests.

## [0.3.0] - 2026-11-13

Project types and the comic script export layout. Install the prebuilt package attached to the release (`lorefountain-core-0.3.0.tgz`).

### Added

- **Project types** (ADR-0007): `config/projectType` with the eight `project_type` values (`screenplay`, `tv_series`, `serialized_universe`, `audio_drama`, `comic`, `prose`, `tabletop`, `custom`), a `PROJECT_TYPE_PROFILES` entry for each, `projectTypeFromConfig` (tolerant: a bad value is reported, never thrown) and `describeProjectType`. `lorefountain.config.json` may now carry `project_type`.
- **Comic script export layout** (ADR-0008): `export/comic` (the comic document model from `extractComic`: page headings such as `PAGE ONE` and `PAGES TWO–THREE`, panel counts, optional left/right marks, panel direction, and lettering numbered per page; `comicExportContent` keeps the comic structure whatever the preset; `hasComicPages`), `export/comicLayout` (comic pages on the Courier grid, in the same output shape as the screenplay layout, with `(CONTINUED)` sheets), and `export/comicHtml`. `export/settings` gains `layout` (`auto`, `screenplay`, `comic`), `comicPageSides` and `language` (a BCP 47 tag), plus `resolveExportLayout` and `defaultLayoutForProjectType`, which reads `project_type` (ADR-0007): a `comic` project defaults to the comic layout.
- **PDF bookmarks:** layout pages carry `bookmarks` (scene headings with their numbers, or comic pages). `export/layout` also exports `paperGeometry`, `printedRuns`, `numberPages` and `titlePageLayout`; `export/html` exports `runsHtml` and `titlePageHtml`; `export/screenplay` exports `shieldEscapes`.

## [0.2.0] - 2026-11-13

The first release products install from GitHub: a prebuilt package attached to the release (`lorefountain-core-0.2.0.tgz`), so installing needs no build step.

### Added

- `CHANGELOG.md` and `ROADMAP.md`.
- **A read-only project loader**, `project/loadProject`: reads a project's config, entities, glossary terms, timeline events, scripts (each with its shot map, cues and title page built in memory) and asset manifests. It never writes and never reads sidecars. Bad files are collected as issues instead of thrown, an invalid manifest counts as empty, and a script the Fountain parser throws on is reported and skipped.
- `project/files`: file discovery matching the extension's index build (`listFilesWithExtension`, `ENTITY_EXCLUDED_SUBDIRS`, `isNonEntityDoc`).
- `config/folders` and `config/readConfig`: folder-name resolution and reading `lorefountain.config.json`, moved from the extension. Writing the config stays in the extension.
- **The `producer.json` format**, `producer/config`: the Zod schema (schema version 1) for LoreFountain-Producer's settings file, covering sources per asset type and per-tag overrides, take policy, media vault, output formats and loudness, casting, text styles, locked references, per-shot fixes and coverage sub-shots, plus a tolerant reader. A file from a newer Producer is reported as `newer-version` without being parsed. Keys are camelCase except `schema_version`.
- **The `producer/` record formats**, `producer/records`: `producer/takes.json` (the accepted take for each shot tag, spoken line `<shot-tag>.<n>` and cue tag: its vault path, file fingerprint, the fingerprint of the script text it was made from, and who accepted it when) and `producer/provenance.json` (keyed by file fingerprint). Tolerant readers, with newer versions reported unparsed.
- **Script-text fingerprints**, `producer/fingerprint`, so both products agree on when a take is stale. A shot's picture depends on its `SHOT:`, `POSE:`, `LIGHT:` and action text; a line's recording on its speaker, directions and words; a cue's sound on its type, role, timing and description. Whitespace changes don't count. `spokenLinesOf` gives the numbering used for line recordings.
- 30 more unit tests (272 in all).

- **The comic script convention** (ADR-0001, `docs/DECISIONS.md`): `PAGE:`/`PANEL:`/`CAPTION:`/`LAYOUT:` prefix lines plus ordinary dialogue for balloons, `comics/parseComic`, `comics/pageMap` (`buildPageMap`, with word counts and issues) and `comics/pageSidecar` (the `.pages.json` schema, version 1). `scanScript` takes `{ comic: true }`; default scans are unchanged.
- **Forced convention lines** (ADR-0005): every convention line may start with Fountain 1.1's forced-action `!` (`!SHOT: CLOSE-UP`), which keeps a stacked all-caps block from being read as a character cue in other Fountain apps. `matchPrefixLine` and `matchComicLine` report it as `forced`, and cues on forced lines are extracted.
- **Script export** (ADR-0006), dependency-free: `export/options` (the Zod schema for what an export includes, and the Pure Fountain, Production draft, Audio draft and Custom presets), `export/filter` (the script as standard Fountain with the chosen content: convention lines, tags, notes, sections, synopses, boneyard, LoreFountain title keys, and scene numbers kept, automatic or removed), `export/screenplay` (the document model with styled text runs; backslash escapes kept literal), the `export/fountain`, `export/html` and `export/fdx` writers, `export/layout` (screenplay pagination on the Courier character grid for a PDF renderer, US Letter or A4, with `(MORE)`/`(CONT'D)`, dual dialogue and a title page), and `export/settings` (the config's `export` section, read field by field). The config schema names `export` explicitly.
- `fountain/misread` exports `bodyStart`, where a script's body starts after any title page.
- **`fountain/misread`**, `findMisreadConventionLines`: one check, for every script, for convention lines standard Fountain reads as a character cue. Forced lines, lines with a lowercase letter and boneyard text are never reported. The shot map now reports `misread-as-character` as a warning for prefix lines on every script, and the comic page map reports it as a warning for comic lines only, so a line is never reported twice.

- **Panels as shots** (ADR-0003): `comics/panelShots` (`buildShotMapFromPages`) derives a normal `.shots.json` shot map from a comic's panels, so a narrated or motion comic feeds LoreFountain-Producer with no Producer change. New panel fields in the convention and `.pages.json` (additive, `schema_version` still 1): an explicit `PANEL: [tag]` (default `<code>-p7-2`, checked for repeats: `duplicate-panel-tag`), `DURATION:` (`durationText`/`durationSeconds`), a new comic keyword `MOVE:` (`moveText`/`motion`) and `pageTurn` from a `TURN` page. Balloons become `spoken` lines; captions become V.O. lines with `caption: true` for the speaker or `NARRATOR`; a lettered `SFX:` is a cue only with `comic.sfxAsCue`. Explicit `SHOT:` lines win (`panels-not-derived`); scripts without pages are unchanged. Derived shots carry optional `page`, `pageLabel`, `panel`, `motion`, `pageTurn`. The project setting `comic.panelsAsShots` (default false) is read by `comicSettingsFromConfig`/`resolveComicSettings`. 35 more unit tests (414 in all).
- **Comic `SFX:` is lettering by default** (ADR-0001, option C): `extractCues(text, { sfxAsCue })` leaves `SFX:` lines inside a comic panel out of the cues, so they are not written to `.cues.json` or checked against `audio.json`. The project setting `comic.sfxAsCue` (default false) keeps them as cues too. `MUSIC:` and `AMB:` are unaffected, as is any script with no `PAGE:` line.
- **Comic word-budget presets**, `comics/limits`: `COMIC_PRESETS` (`western`, `manga`, `european`, `webtoon`, `custom`), `resolveComicSettings` (project `comic.limits` over `comic.preset` over a user-level default over `western`), and `comicSettingsFromConfig`, a tolerant reader for the new `comic` block of `lorefountain.config.json` (`preset`, `limits`, `sfxAsCue`). Any limit may be `null` to switch its note off. `buildPageMap` takes `preset`, `limits` and `overriddenLimits`, and each note names the limit and preset that fired. `loadProject` returns the resolved `comic` settings. The numbers are guidance with sources or "unsourced" noted in the code.

- **The `.lf.md` naming convention** (ADR-0004): a file ending `.lf.md` is a LoreFountain project document, never an entity, glossary term, event or note. `project/files` gains `isProjectDocument` and `PROJECT_DOCUMENT_SUFFIX`; `isNonEntityDoc` (used by `loadProject` and the extension's index, watcher and validator) now calls it instead of reserving `style.md`, so a real entity named Style is allowed. `docs/PROJECT-DOCUMENT-NAMING-IMPACT.md` analyses renaming `OVERVIEW.md` and the folder `README.md` files the same way (report only, nothing renamed).
- **The Story Overview is `world/overview.lf.md`** (ADR-0004): `project/storyOverview` (`OVERVIEW_FILE_NAME`, `LEGACY_OVERVIEW_FILE_NAME`, `findStoryOverviewFile`) finds the new name first and the legacy `OVERVIEW.md` second; the legacy name is still excluded from entity discovery. The extension renames existing files.
- **The project style bible** (ADR-0002, file `world/style.lf.md`): `model/styleBible` (Zod schema, `parseStyleBibleFile`, `serializeStyleBible`, `resolveStyleBible`, `parsePaletteEntry`, `styleAppliesTo`) and `project/styleBible` (`readStyleBible`, `resolveReferenceImage`) for the optional `world/style.lf.md`: tolerant frontmatter (`medium`, `art_style`, `palette`, `reference_images`, `avoid`, `format`, `lettering`, `era_reference`) plus a free body. `loadProject` returns it as `style` (with missing reference images listed, not reported as issues) and files a bad one under a new `style` issue kind. `isNonEntityDoc` now also skips `STYLE.md`. 29 more unit tests.

### Changed

- **Comic default limits changed:** balloons per panel 5 to 3, words per panel 40 to 35 (panels per page 9 and words per balloon 25 stay). `PageLimits` fields may now be `null`.
- The README describes how products link Core during development (`file:../LoreFountain-Core`) and the plan for prebuilt release tarballs.
- `matchPrefixLine` and `matchComicLine` results gain a `forced` field, and `PREFIX_LINE`'s capture groups shift by one (group 1 is now the `!`).
- The comic page map's `misread-as-character` is now a warning (it was an info note), covers comic lines only, and suggests starting the line with `!`.

### Fixed

- **A lyric directly under a character cue no longer fails the whole script.** `fountain-js` 1.2.4 throws on it; `parseFountain` now retries with the lyric shielded and returns it as a lyric token. Scripts that parsed before are unchanged.
- **Tokens whose text `fountain-js` rewrites are no longer dropped** from shot maps, cues and other scans: forced lines (`!`, `@`, `.`, `>`, `~`), backslash escapes, tab indentation, two-space lines inside dialogue, and multi-line tokens in files with Windows line endings.

## [0.1.0] - 2026-11-06

First release: LoreFountain's parsing code, extracted from the extension (AllStoneTech/lorefountain at 30c1f74). The extension's behavior is unchanged.

### Added

- **Fountain:** `fountain/parse` (Fountain 1.1 through `fountain-js`, with each token's line recovered and boneyard text ignored), `fountain/conventions` (LoreFountain's prefix lines and `[tag]` syntax), `fountain/boneyard`.
- **Shots:** `shots/scanScript`, `shots/shotMap`, `shots/parseShots`, `shots/sceneHeading`. The shot map is what the extension writes to `.shots.json` (schema version 1). Per shot it has the numbering and tag, the scene heading broken into parts with resolved locations, the line range, `spoken` (dialogue, every parenthetical with its wording, speaker and scene pauses, lyrics, each with its `line`), `action`, `onScreen`, `transition`, `entities` and `cues`. Script issues are found while it's built: `orphaned-parenthetical`, `bare-pause-line`, `ambiguous-location` and `unforced-transition`.
- **Cues:** `cues/parseCues` for `SFX:`, `MUSIC:` and `AMB:`.
- **Models:** entity, glossary, timeline, story overview and script models in `model/`, with their Zod schemas.
- **Mentions:** `index/mentions`.
- **Manifests:** schemas and a read-only reader for `shots.json`, `audio.json` and the entity manifests (`assets/`).
- 242 unit tests (Vitest), CI (type check, lint, tests, build), MIT license.

### Known issues

- `fountain-js` 1.2.4 throws on a `~` lyric directly under a character cue, so that script fails to parse.

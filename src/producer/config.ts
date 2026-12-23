/**
 * The published format of `producer.lfp.json`, LoreFountain-Producer's settings
 * file at a project's root, and a read-only reader for it. The Producer
 * owns and writes the file; LoreFountain reads it (tolerantly) to show
 * production status. Both validate against this one schema (Producer spec,
 * "Reading each other's data").
 *
 * Exports {@link producerConfigSchema}, its parts, the inferred types,
 * {@link PRODUCER_CONFIG_VERSION}, the file names ({@link PRODUCER_CONFIG_FILE_NAME},
 * {@link PRODUCER_FILE_MARKER}, {@link isProducerFileName}) and {@link readProducerConfig}.
 *
 * Gotchas:
 * - Keys are camelCase, except `schema_version`, matching the sidecars.
 *   The spec's per-shot fix names (`audio_offset`, `hold_after`) are
 *   `audioOffset` and `holdAfter` here.
 * - Objects are strict, so a typo is caught rather than silently ignored.
 *   A file from a newer Producer is reported as `newer-version` before any
 *   parsing, so an older reader never misreads fields it doesn't know.
 * - No secrets live here: API keys belong in the OS keychain.
 * - Every section is optional; an empty `{ "schema_version": 1 }` is valid.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { z } from 'zod';

/** The `schema_version` this module reads and the Producer writes. */
export const PRODUCER_CONFIG_VERSION = 1;

/**
 * The marker in the name of every file LoreFountain-Producer owns, in a
 * project or anywhere else it writes (ADR-0009): `producer.lfp.json`,
 * `producer/takes.lfp.json`, a render's `1x01-16x9.lfp.mp4`.
 */
export const PRODUCER_FILE_MARKER = '.lfp.';

/** Filename of the Producer's settings file, at the project root. */
export const PRODUCER_CONFIG_FILE_NAME = 'producer.lfp.json';

/** The settings file's name before ADR-0009, reported so a project can rename it. */
export const LEGACY_PRODUCER_CONFIG_FILE_NAME = 'producer.json';

/**
 * Whether a file name follows the Producer's naming (ADR-0009).
 *
 * @param fileName - A file name or path; only the last segment is checked, case-insensitively.
 * @returns `true` when the name contains `.lfp.`.
 */
export function isProducerFileName(fileName: string): boolean {
  return path.basename(fileName).toLowerCase().includes(PRODUCER_FILE_MARKER);
}

/** The asset types a project sources (spec, "Sources per asset type"). */
export const PRODUCER_ASSET_TYPES = ['voice', 'stills', 'clips', 'music', 'sfx'] as const;
export const producerAssetTypeSchema = z.enum(PRODUCER_ASSET_TYPES);
export type ProducerAssetType = z.infer<typeof producerAssetTypeSchema>;

/** How one asset type is sourced: the creator supplies files, or a provider generates them. */
export const assetSourceSchema = z
  .object({
    source: z.enum(['provided', 'generated']),
    /** The provider plugin id, e.g. `manual`, `elevenlabs`, `comfyui`. Defaults to `manual`. */
    provider: z.string().min(1).optional(),
    /** Providers to try in order when the main one refuses a job. */
    fallback: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type AssetSource = z.infer<typeof assetSourceSchema>;

/** How takes are chosen (spec, "Take policy"). */
export const takePolicyValueSchema = z.enum(['pick', 'auto-review', 'auto']);
export type TakePolicyValue = z.infer<typeof takePolicyValueSchema>;

export const takePolicySchema = z
  .object({
    default: takePolicyValueSchema,
    /** Per-asset-type overrides, e.g. auto-pick SFX while hand-picking stills. */
    byType: z.partialRecord(producerAssetTypeSchema, takePolicyValueSchema).optional(),
  })
  .strict();
export type TakePolicy = z.infer<typeof takePolicySchema>;

/** One character's text-to-speech casting. */
export const castingEntrySchema = z
  .object({
    provider: z.string().min(1),
    /** The provider's voice id. */
    voice: z.string().min(1),
    /** Free-form style or settings hint for the provider. */
    style: z.string().optional(),
  })
  .strict();
export type CastingEntry = z.infer<typeof castingEntrySchema>;

/** A text style template for on-screen text (fonts and layout are provider/renderer concerns, kept loose). */
export const textStyleSchema = z
  .object({
    font: z.string().optional(),
    size: z.number().positive().optional(),
    color: z.string().optional(),
    background: z.string().optional(),
    /** The color of the word being spoken, in scrolling captions. */
    highlight: z.string().optional(),
    position: z.enum(['top', 'center', 'bottom', 'lower-third']).optional(),
    /** Path to a template file, relative to the project root. */
    template: z.string().optional(),
  })
  .strict();
export type TextStyle = z.infer<typeof textStyleSchema>;

/** Where a recurring overlay asset sits in the frame. */
export const OVERLAY_POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'] as const;

/**
 * A named picture overlay the renderer lays over a shot (spec, "Picture, per
 * shot"): film `grain`, a drifting warm `light-leak`, or a recurring `asset`
 * (an image such as a glyph or logo, with transparency). Shots opt in by name:
 * `overlayDefaults` (every shot), `sceneOverlays` (a scene) or a shot's own
 * `overlays`.
 */
export const overlayDefinitionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('grain'),
      /** Noise strength, 1 (faint) to 100 (heavy). Default 12. */
      strength: z.number().min(1).max(100).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('light-leak'),
      /** An ffmpeg color name or `0xRRGGBB`. Default `orange`. */
      color: z.string().optional(),
      /** How strongly it blends in, 0 to 1. Default 0.35. */
      opacity: z.number().min(0).max(1).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('asset'),
      /** An image with transparency (PNG), relative to the project root. */
      file: z.string().min(1),
      /** Default `top-right`. */
      position: z.enum(OVERLAY_POSITIONS).optional(),
      /** Width as a fraction of the frame width, 0.02 to 1. Default 0.12. */
      scale: z.number().min(0.02).max(1).optional(),
      /** 0 to 1. Default 0.8. */
      opacity: z.number().min(0).max(1).optional(),
    })
    .strict(),
]);
export type OverlayDefinition = z.infer<typeof overlayDefinitionSchema>;

/**
 * How the Producer makes a project: one coordinator per production type
 * (Producer `docs/COORDINATORS.md`). Separate from LoreFountain's
 * `project_type`, which says how a work is written.
 */
export const PRODUCTION_TYPES = [
  'narrated_series',
  'animatic',
  'audio_drama',
  'motion_comic',
  'comic_pages',
  'dialogue_video',
  'audiobook',
  'table_kit',
  'explainer',
] as const;
export const productionTypeSchema = z.enum(PRODUCTION_TYPES);
export type ProductionType = z.infer<typeof productionTypeSchema>;

/** What a production delivers. */
export const PRODUCTION_OUTPUTS = ['video-16x9', 'video-9x16', 'podcast', 'captions', 'segments-9x16', 'audiobook', 'session-pack'] as const;
export const productionOutputSchema = z.enum(PRODUCTION_OUTPUTS);
export type ProductionOutput = z.infer<typeof productionOutputSchema>;

/**
 * How one shot's picture is made: a still with a camera move, a generated
 * animation clip (made from the shot's still), or a title card.
 */
export const SHOT_TREATMENTS = ['still', 'animated', 'card'] as const;
export const shotTreatmentSchema = z.enum(SHOT_TREATMENTS);
export type ShotTreatment = z.infer<typeof shotTreatmentSchema>;

/** Which side of the Presenter Band the presenter sits on. */
export const presenterSideSchema = z.enum(['left', 'right']);
export type PresenterSide = z.infer<typeof presenterSideSchema>;

/** Which way the band's captions travel. */
export const SCROLL_DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export const scrollDirectionSchema = z.enum(SCROLL_DIRECTIONS);
export type ScrollDirection = z.infer<typeof scrollDirectionSchema>;

/** The presenter settings that can change partway through a shot: none of them resizes the picture. */
const presenterMomentShape = {
  headSide: presenterSideSchema.optional(),
  /** How the presenter gets to the other side (default `cut`). */
  headMove: z.enum(['cut', 'slide']).optional(),
  /** How long a slide takes (default 0.4). */
  slideSeconds: z.number().positive().max(10).optional(),
  /** `captions` (the default) scrolls the words beside the presenter; `none` gives the presenter the whole band. */
  bandText: z.enum(['captions', 'none']).optional(),
  scrollDirection: scrollDirectionSchema.optional(),
  /** The character pack, for the drawn sources. */
  pack: z.string().min(1).optional(),
  idleLoop: z.enum(['blink', 'hide']).optional(),
};

/** The presenter settings a project sets, and a scene or a shot can override. */
const presenterShape = {
  ...presenterMomentShape,
  enabled: z.boolean().optional(),
  layout: z.enum(['band', 'corner']).optional(),
  /** The band's height as a share of the frame's (default 0.3). */
  bandHeight: z.number().min(0.1).max(0.5).optional(),
  /** Whether the band keeps running under a title card (default true). */
  showOnCards: z.boolean().optional(),
};

/** A scene's presenter settings. */
export const presenterOverrideSchema = z.object(presenterShape).strict();
export type PresenterOverride = z.infer<typeof presenterOverrideSchema>;

/**
 * A change partway through a shot: on a spoken line (counted from 1), on a
 * word in it, or `seconds` into the shot.
 */
export const presenterChangeSchema = z
  .object({
    ...presenterMomentShape,
    line: z.number().int().positive().optional(),
    word: z.string().min(1).optional(),
    seconds: z.number().nonnegative().optional(),
  })
  .strict()
  .refine((change) => (change.line === undefined) !== (change.seconds === undefined), { message: 'give either line or seconds' })
  .refine((change) => change.word === undefined || change.line !== undefined, { message: 'word needs line' });
export type PresenterChange = z.infer<typeof presenterChangeSchema>;

/** A shot's presenter settings, with any changes during the shot. */
export const shotPresenterSchema = z.object({ ...presenterShape, changes: z.array(presenterChangeSchema).optional() }).strict();
export type ShotPresenter = z.infer<typeof shotPresenterSchema>;

/** The project's Presenter Band (Producer spec, "The Presenter Band"). */
export const presenterSchema = z
  .object({
    ...presenterShape,
    /** What drives the presenter (default `performance`). */
    source: z.enum(['performance', 'clip', 'visemes', 'local-ai']).optional(),
    /**
     * For the `clip` source: presenter videos, relative to the project root,
     * keyed by production code (`"1x01"`) or a scene of it (`"1x01/3"`).
     */
    clips: z.record(z.string().regex(/^[^/]+(\/\d+)?$/), z.string().min(1)).optional(),
    /** Scene overrides, keyed `<production code>/<scene number>`. */
    scenes: z.record(z.string().regex(/^[^/]+\/\d+$/), presenterOverrideSchema).optional(),
  })
  .strict();
export type Presenter = z.infer<typeof presenterSchema>;

/** Per-shot fixes made on the timeline, keyed by shot tag (spec, "The timeline"). */
export const shotFixSchema = z
  .object({
    /** How the shot's picture is made; a shot without one is a `still` (or a `card` when it's only on-screen text). */
    treatment: shotTreatmentSchema.optional(),
    /** Seconds to shift the recording against the picture (lip sync). */
    audioOffset: z.number().optional(),
    /** Seconds trimmed from a clip's start and end. */
    trims: z.object({ start: z.number().nonnegative().optional(), end: z.number().nonnegative().optional() }).strict().optional(),
    /** Seconds of silence after the shot's last line. */
    tail: z.number().nonnegative().optional(),
    /** Seconds to hold the shot's last frame after it ends. */
    holdAfter: z.number().nonnegative().optional(),
    /** Where the subject sits, for the vertical reframe. */
    focus: z.enum(['left', 'center', 'right']).optional(),
    /** Overrides the shot manifest's `motion` for a still. */
    motion: z.string().optional(),
    /** Overrides the shot's length, in seconds. */
    durationSeconds: z.number().positive().optional(),
    /** Names from `overlays` to lay over this shot, in addition to the defaults and its scene's. */
    overlays: z.array(z.string().min(1)).optional(),
    /** The Presenter Band's settings for this shot. */
    presenter: shotPresenterSchema.optional(),
  })
  .strict();
export type ShotFix = z.infer<typeof shotFixSchema>;

/** One accepted coverage sub-shot (spec, "Coverage"). */
export const coverageShotSchema = z
  .object({
    /** The sub-shot's tag, derived from the parent's: `1x03-harbor-wide.c1`. */
    tag: z.string().min(1),
    description: z.string(),
    /** Seconds from the parent shot's start. */
    start: z.number().nonnegative(),
    end: z.number().positive(),
  })
  .strict()
  .refine((shot) => shot.end > shot.start, { message: 'end must be after start' });
export type CoverageShot = z.infer<typeof coverageShotSchema>;

export const producerConfigSchema = z
  .object({
    schema_version: z.literal(PRODUCER_CONFIG_VERSION),
    project: z
      .object({
        /** True when the project will be used commercially, which turns on commercial-terms warnings. */
        commercial: z.boolean().optional(),
        /** The starting profile this project came from, e.g. `short-dialogue`. */
        profile: z.string().optional(),
      })
      .strict()
      .optional(),
    /** How the project is produced. When absent, the Producer suggests a type from LoreFountain's `project_type`. */
    production: z
      .object({
        type: productionTypeSchema,
        outputs: z.array(productionOutputSchema).min(1).optional(),
      })
      .strict()
      .optional(),
    /**
     * Which language model each agent uses, by agent id (e.g. `promptDirector`,
     * `takeReviewer`). Agents not listed use the Producer's defaults.
     */
    agents: z
      .record(
        z.string().min(1),
        z
          .object({
            /** The model provider's id, e.g. `anthropic`. */
            provider: z.string().min(1),
            /** The provider's model id, e.g. `claude-haiku-5-5`. */
            model: z.string().min(1),
          })
          .strict(),
      )
      .optional(),
    /** Spending caps, in US dollars. A run stops before a call that would cross one. */
    budget: z
      .object({
        /** Most jobs one run may do (default 5). */
        maxJobsPerRun: z.number().int().positive().optional(),
        /** Most one run may spend (default 2). */
        maxCostPerRun: z.number().nonnegative().optional(),
        /** Most the project may spend in total, across runs. */
        maxCostTotal: z.number().nonnegative().optional(),
      })
      .strict()
      .optional(),
    sources: z.partialRecord(producerAssetTypeSchema, assetSourceSchema).optional(),
    /** Below-type overrides, keyed by shot or cue tag. */
    overrides: z.record(z.string(), z.partialRecord(producerAssetTypeSchema, assetSourceSchema)).optional(),
    takePolicy: takePolicySchema.optional(),
    vault: z
      .object({
        /** The media vault folder, outside the project. */
        path: z.string().min(1),
        /** Days before a rejected take is cleared (default 30). */
        keepRejectedDays: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
    output: z
      .object({
        formats: z.array(z.enum(['16:9', '9:16'])).min(1).optional(),
        /**
         * How sharp generated video clips are made (default `720p`). `1080p`
         * costs more; it matters most when the vertical video is cropped
         * from widescreen clips, which keeps only a third of each frame.
         */
        clipResolution: z.enum(['720p', '1080p']).optional(),
        loudness: z.object({ video: z.number().optional(), podcast: z.number().optional() }).strict().optional(),
      })
      .strict()
      .optional(),
    /** Text-to-speech casting, keyed by character entity id. */
    casting: z.record(z.string(), castingEntrySchema).optional(),
    /** On-screen text styles, keyed by style tag; the keys `super`, `titleCard`, `chyron` and `captions` are the defaults. */
    textStyles: z.record(z.string(), textStyleSchema).optional(),
    /** Named picture overlays (grain, light leaks, a recurring asset), by name. */
    overlays: z.record(z.string(), overlayDefinitionSchema).optional(),
    /** Names from `overlays` laid over every shot. */
    overlayDefaults: z.array(z.string().min(1)).optional(),
    /** Names from `overlays` laid over every shot of a scene, keyed by scene number (`"3"`). */
    sceneOverlays: z.record(z.string().regex(/^\d+$/), z.array(z.string().min(1))).optional(),
    /** Accepted takes promoted to a character's references, keyed by character id; values are file fingerprints. */
    lockedReferences: z.record(z.string(), z.array(z.string().min(1))).optional(),
    shots: z.record(z.string(), shotFixSchema).optional(),
    presenter: presenterSchema.optional(),
    /** Accepted coverage, keyed by parent shot tag. */
    coverage: z.record(z.string(), z.array(coverageShotSchema)).optional(),
  })
  .strict();

/** A parsed `producer.lfp.json`. */
export type ProducerConfig = z.infer<typeof producerConfigSchema>;

/** Outcome of {@link readProducerConfig}. */
export type ReadProducerConfigResult =
  | { ok: true; found: false }
  | { ok: true; found: true; config: ProducerConfig }
  | { ok: false; reason: 'malformed-json' | 'invalid-schema' | 'newer-version'; message: string };

/**
 * Read and validate `producer.lfp.json` from a project root. Never throws for a
 * bad file.
 *
 * @param projectRoot - Absolute path to the project root.
 * @returns The config, `found: false` when there's none, or a described failure.
 */
export async function readProducerConfig(projectRoot: string): Promise<ReadProducerConfigResult> {
  let text: string;
  try {
    text = await fsp.readFile(path.join(projectRoot, PRODUCER_CONFIG_FILE_NAME), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, found: false };
    return { ok: false, reason: 'malformed-json', message: errorMessage(err) };
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { ok: false, reason: 'malformed-json', message: `Invalid JSON: ${errorMessage(err)}` };
  }

  const version = z.object({ schema_version: z.number() }).safeParse(json);
  if (version.success && version.data.schema_version > PRODUCER_CONFIG_VERSION) {
    return {
      ok: false,
      reason: 'newer-version',
      message: `producer.lfp.json is schema version ${version.data.schema_version}; this reader supports version ${PRODUCER_CONFIG_VERSION}. Update to read it.`,
    };
  }

  const parsed = producerConfigSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'invalid-schema',
      message: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; '),
    };
  }
  return { ok: true, found: true, config: parsed.data };
}

/** Extract a message from an unknown thrown value. */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

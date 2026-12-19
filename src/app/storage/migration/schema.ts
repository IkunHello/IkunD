import * as v from 'valibot'

export const migrationDraftSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  documentName: v.string(),
  updatedAt: v.string(),
  byteLength: v.pipe(v.number(), v.integer(), v.minValue(0)),
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  figBase64: v.string()
})

export const migrationPreferencesSchema = v.object({
  theme: v.optional(v.string()),
  interfaceScale: v.optional(v.string())
})

/**
 * Portable migration bundle for moving unsaved drafts and safe non-secret preferences between
 * legacy OpenPencil/IkunD builds and the standalone IkunD desktop app.
 * Credentials, tokens, and remote sessions are explicitly excluded.
 */
export const migrationBundleSchema = v.object({
  schemaVersion: v.literal(1),
  exportedAt: v.string(),
  sourceApp: v.string(),
  drafts: v.array(migrationDraftSchema),
  preferences: v.optional(migrationPreferencesSchema)
})

export type MigrationDraft = v.InferOutput<typeof migrationDraftSchema>
export type MigrationPreferences = v.InferOutput<typeof migrationPreferencesSchema>
export type MigrationBundle = v.InferOutput<typeof migrationBundleSchema>

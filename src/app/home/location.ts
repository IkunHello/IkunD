import * as v from 'valibot'
import { computed, ref } from 'vue'

const homeLocationSchema = v.variant('kind', [
  v.object({ kind: v.literal('recent') }),
  v.object({ kind: v.literal('recovery') }),
  v.object({ kind: v.literal('storage') }),
  v.object({ kind: v.literal('shared') }),
  /** Documents deleted from the workspaces of the server Home shows, while they can be restored. */
  v.object({ kind: v.literal('trash') }),
  /** A workspace of the server Home shows. */
  v.object({ kind: v.literal('workspace'), id: v.string() })
])

export type HomeLocation = v.InferOutput<typeof homeLocationSchema>

const RECENT: HomeLocation = { kind: 'recent' }

/** Kept per session so relaunching the app always lands on Workspace files instead of OSS/Drafts. */
const stored = ref<unknown>(null)

/** Where Home lists documents from; Recent until the person picks another place. */
export const homeLocation = computed<HomeLocation>({
  get() {
    const parsed = v.safeParse(homeLocationSchema, stored.value)
    return parsed.success ? parsed.output : RECENT
  },
  set(location) {
    stored.value = location
  }
})

/** Whether the person picked a place on Home, rather than Home showing its default. */
export const homeLocationChosen = computed(() => v.is(homeLocationSchema, stored.value))

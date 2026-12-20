import { computed, ref } from 'vue'

import { computeAllLayouts } from '@open-pencil/core/layout'
import { CJK_CHARACTER, DocumentFontUses, fontManager, fontResolver } from '@open-pencil/core/text'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { useEditorEvent } from '@open-pencil/vue/editor/events'

import { useEditorStore } from '@/app/editor/active-store'
import {
  loadFont,
  localFontAccessState,
  onInstalledFontsChanged,
  requestLocalFontAccess
} from '@/app/editor/fonts'
import { toast } from '@/app/shell/ui'
import { IS_TAURI } from '@/constants'

function collectPageCjkCharacters(graph: SceneGraph, pageId: string): string {
  const stack = [pageId]
  let collected = ''
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id) continue
    const node = graph.getNode(id)
    if (!node) continue
    if (node.type === 'TEXT' && CJK_CHARACTER.test(node.text)) {
      collected += node.text
    }
    for (const childId of node.childIds) stack.push(childId)
  }
  return collected
}

export function useDocumentFontStatus() {
  const editor = useEditorStore()
  const revision = ref(0)
  const retrying = ref(false)
  const grantingLocalFonts = ref(false)
  /** A font installed while a retry runs, which may have missed it, retries once more after. */
  let retryAgain = false

  // The page's text faces, kept by layer: a keystroke updates one layer rather than walking
  // a page of tens of thousands of layers again.
  let uses = new DocumentFontUses(editor.graph, editor.state.currentPageId)

  const refresh = () => {
    revision.value++
  }
  const rebuild = () => {
    uses = new DocumentFontUses(editor.graph, editor.state.currentPageId)
    refresh()
  }
  const updateNode = (nodeId: string) => {
    uses.update(nodeId)
    refresh()
  }

  useEditorEvent('font:resolution-changed', refresh)
  // Fonts a paste or script loads reach no resolver, so their arrival refreshes the status too.
  useEditorEvent('font:loaded', refresh)
  useEditorEvent('graph:replaced', rebuild)
  useEditorEvent('page:changed', rebuild)
  useEditorEvent('node:created', (node) => updateNode(node.id))
  useEditorEvent('node:updated', updateNode)
  useEditorEvent('node:reparented', updateNode)
  useEditorEvent('node:reordered', updateNode)
  useEditorEvent('node:deleted', (nodeId) => {
    uses.remove(nodeId)
    refresh()
  })

  const status = computed(() => {
    void revision.value
    return uses.status()
  })

  const pageCjkCharacters = computed(() => {
    void revision.value
    return collectPageCjkCharacters(editor.graph, editor.state.currentPageId)
  })

  const localFontAccess = computed(() => {
    void revision.value
    return localFontAccessState()
  })

  const needsLocalCjkAccess = computed(() => {
    void revision.value
    if (IS_TAURI) return false
    if (!pageCjkCharacters.value) return false
    return fontManager.getCJKFallbackFamilies().length === 0
  })

  async function grantLocalCjkFonts() {
    if (grantingLocalFonts.value) return
    grantingLocalFonts.value = true
    try {
      await requestLocalFontAccess()
      refresh()
      fontResolver.reset()
      if (localFontAccess.value !== 'granted') {
        toast.warning('未获得本机系统字体权限，请在浏览器地址栏允许访问本地字体后重试。')
        return
      }
      const chars = pageCjkCharacters.value
      await fontManager.ensureFallbackPack(['cjk-sc', 'cjk-tc', 'cjk-jp', 'cjk-kr'], chars)
      editor.renderer?.invalidateAllPictures()
      editor.graph.applyDerivedLayoutDuring(() =>
        computeAllLayouts(editor.graph, editor.state.currentPageId)
      )
      editor.requestRender()
      refresh()
      if (fontManager.getCJKFallbackFamilies().length > 0) {
        toast.info('已加载本机中文字体，画布文本已更新。')
      }
    } catch (error) {
      refresh()
      toast.error(`无法读取本机字体：${errorMessage(error)}`)
    } finally {
      grantingLocalFonts.value = false
    }
  }

  async function retry() {
    if (retrying.value) {
      retryAgain = true
      return
    }
    retrying.value = true
    const preparation = editor.preparationController.begin({ kind: 'font-retry' })
    let succeeded = false
    try {
      if (fontManager.localAccessState() === 'prompt') {
        await requestLocalFontAccess().catch(() => [])
      }
      const issues = status.value.issues
      await Promise.all(
        issues.map(async ({ family, style }) => {
          fontManager.resetWebFontFailures(family, style)
          fontResolver.reset(
            `face:${family.trim().toLocaleLowerCase()}:${style.toLocaleLowerCase()}`
          )
          await loadFont(family, style, '', preparation.signal)
        })
      )
      editor.renderer?.invalidateAllPictures()
      editor.graph.applyDerivedLayoutDuring(() =>
        computeAllLayouts(editor.graph, editor.state.currentPageId)
      )
      preparation.update({ phase: 'preparing-render' })
      editor.requestRender()
      if (editor.renderer) {
        await editor.preparationController.waitForPresentation(preparation.id, editor.state)
      }
      refresh()
      succeeded = true
    } catch (error) {
      if (!preparation.signal.aborted) {
        preparation.fail({
          code: 'font-failed',
          message: errorMessage(error),
          retryable: true
        })
      }
    } finally {
      if (succeeded) preparation.complete()
      retrying.value = false
    }
    if (retryAgain) {
      retryAgain = false
      if (status.value.issues.length > 0) await retry()
    }
  }

  // A missing font installed while the document is open is loaded then, as a retry would.
  onInstalledFontsChanged(() => {
    if (status.value.issues.length > 0) void retry()
  })

  function selectAffectedNodes() {
    editor.select(status.value.issues.flatMap((issue) => issue.nodeIds))
  }

  return {
    status,
    retrying,
    retry,
    selectAffectedNodes,
    needsLocalCjkAccess,
    localFontAccess,
    grantingLocalFonts,
    grantLocalCjkFonts
  }
}

<script setup lang="ts">
import { useElementSize, useEventListener, useFullscreen, useTimeoutFn } from '@vueuse/core'
import { noop } from 'es-toolkit/function'
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { slideIslandRoots, type CanvasView, type EditorState } from '@open-pencil/core'
import { placeSlide } from '@open-pencil/core/present'
import { SlideIslands } from '@open-pencil/vue/canvas'
import { useCanvas } from '@open-pencil/vue/canvas/surface'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { usePresenterLink } from '@/app/editor/present/link'

/**
 * A deck being presented, filling the screen: its own canvas draws the slide on show and the
 * motion between steps and slides. Keys and clicks move through the deck; Escape, or leaving full
 * screen, ends it.
 */
const store = useEditorStore()
const messages = useMessages('slides')
const root = useTemplateRef<HTMLElement>('root')
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvas')

const status = computed(() => store.state.presentation)
const { width, height } = useElementSize(root)

/**
 * Layers the build keeps off the slide for now, those it has not brought on and those it took
 * off: islands draw them transparent, as the canvas leaves them out, and stay live around them.
 */
const faded = computed(() => {
  void status.value?.played
  void status.value?.index
  return new Set(
    [...store.presentationScene().layers].flatMap(([id, frame]) =>
      frame.opacity === 0 ? [id] : []
    )
  )
})
/**
 * The slide on show's layers that hold controls, run as live islands while nothing moves, unless
 * the build keeps the whole layer off the slide. While a step or a transition moves, the canvas
 * draws them, so they move with the rest.
 */
const islands = computed(() => {
  const current = status.value
  const slideId = current?.slideIds[current.index]
  if (!current || current.moving || !slideId) return []
  const off = faded.value
  return slideIslandRoots(store.graph, slideId).flatMap((id) => {
    const node = store.graph.getNode(id)
    return node && !off.has(id) ? [{ id, x: node.x, y: node.y }] : []
  })
})
const islandIds = computed(() => new Set(islands.value.map((island) => island.id)))
const placement = computed(() => {
  const current = status.value
  const slide = current && store.graph.getNode(current.slideIds[current.index] ?? '')
  return slide
    ? placeSlide(slide.width, slide.height, width.value, height.value)
    : { x: 0, y: 0, scale: 1 }
})

const view: CanvasView = {
  id: 'present',
  scene: () => ({ ...store.presentationScene(), islands: islandIds.value })
}
/** The editor's state with this canvas's view; its pan and zoom go unused. */
const getRenderState = (): EditorState => ({ ...store.state, canvasView: view })

usePresenterLink(store)

// The canvas sizes only itself: the editor's own viewport stays as it was.
useCanvas(canvasRef, store, { showRulers: false, getRenderState, onViewportResize: noop })

const counter = computed(() =>
  status.value
    ? messages.value.presentedSlide({
        number: String(status.value.index + 1),
        total: String(status.value.slideIds.length)
      })
    : ''
)

const { isFullscreen, enter, exit } = useFullscreen(root)
let wasFullscreen = false
/** How long the on-screen presentation HUD remains visible after pointer movement. */
const CONTROLS_HIDE_DELAY_MS = 3000

const controlsVisible = ref(true)
const controlsHovered = ref(false)
const { start: scheduleHideControls, stop: cancelHideControls } = useTimeoutFn(
  () => {
    if (!controlsHovered.value) controlsVisible.value = false
  },
  CONTROLS_HIDE_DELAY_MS,
  { immediate: false }
)

function revealControls() {
  controlsVisible.value = true
  cancelHideControls()
  if (!controlsHovered.value) scheduleHideControls()
}

function onControlsEnter() {
  controlsHovered.value = true
  controlsVisible.value = true
  cancelHideControls()
}

function onControlsLeave() {
  controlsHovered.value = false
  scheduleHideControls()
}

const slidePositionLabel = computed(() =>
  status.value ? `${status.value.index + 1} / ${status.value.slideIds.length}` : ''
)
const isFirstSlide = computed(() => (status.value?.index ?? 0) <= 0)
const isLastSlide = computed(() => {
  const current = status.value
  return !current || current.index >= current.slideIds.length - 1
})

onMounted(() => {
  // A browser may refuse full screen; the deck then fills the window.
  enter().catch(noop)
  root.value?.focus()
  scheduleHideControls()
})
watch(isFullscreen, (full) => {
  if (full) wasFullscreen = true
  else if (wasFullscreen) store.stopPresenting()
})
onUnmounted(() => {
  if (isFullscreen.value) exit().catch(noop)
})

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'])
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'])

// The window's keys, before anything else hears them: the menu that started the deck hands focus
// back to its button, and the editor behind the deck takes no keys while it shows.
useEventListener(
  window,
  'keydown',
  (event: KeyboardEvent) => {
    if (inControl(event)) return
    if (NEXT_KEYS.has(event.key)) store.presentNext()
    else if (PREVIOUS_KEYS.has(event.key)) store.presentPrevious()
    else if (event.key === 'Home') store.presentSlide(0)
    else if (event.key === 'End') store.presentSlide((status.value?.slideIds.length ?? 1) - 1)
    else if (event.key === 'Escape') store.stopPresenting()
    else return
    event.preventDefault()
    event.stopPropagation()
  },
  { capture: true }
)

/**
 * Whether an event belongs to a live control on the slide or to a button of the presentation,
 * which take their own keys. Focus left on the editor's buttons behind the deck does not count.
 */
function inControl(event: Event): boolean {
  return event
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        (target.dataset.testId === 'slide-islands' ||
          (target.tagName === 'BUTTON' && Boolean(root.value?.contains(target))))
    )
}

function onPointerDown(event: PointerEvent) {
  if (inControl(event)) return
  if (event.button === 0) store.presentNext()
  else if (event.button === 2) store.presentPrevious()
}
</script>

<template>
  <div
    ref="root"
    tabindex="-1"
    dir="ltr"
    role="application"
    :aria-label="counter"
    data-test-id="slides-presentation"
    class="fixed inset-0 z-50 bg-black outline-none"
    @pointerdown="onPointerDown"
    @pointermove="revealControls"
    @contextmenu.prevent
  >
    <canvas ref="canvas" class="block size-full" />
    <SlideIslands
      v-if="islands.length > 0"
      :islands="islands"
      :faded="faded"
      :placement="placement"
      :revision="0"
    />
    <div
      data-test-id="slides-presentation-controls"
      class="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2.5 py-1.5 text-xs text-white shadow-lg backdrop-blur-md transition-opacity duration-200"
      :class="controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'"
      @pointerdown.stop
      @pointerenter="onControlsEnter"
      @pointerleave="onControlsLeave"
    >
      <button
        type="button"
        class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 disabled:cursor-default disabled:opacity-40"
        :disabled="isFirstSlide"
        aria-label="上一页"
        @click="store.presentPrevious()"
      >
        <icon-lucide-chevron-left data-direction="reading" class="size-4" />
      </button>
      <span class="min-w-12 px-1 text-center text-xs tabular-nums text-white/90">
        {{ slidePositionLabel }}
      </span>
      <button
        type="button"
        class="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 disabled:cursor-default disabled:opacity-40"
        :disabled="isLastSlide"
        aria-label="下一页"
        @click="store.presentNext()"
      >
        <icon-lucide-chevron-right data-direction="reading" class="size-4" />
      </button>
      <span class="mx-1 h-4 w-px bg-white/20" aria-hidden="true" />
      <button
        type="button"
        data-test-id="slides-exit-presentation"
        :aria-label="messages.exitPresentation"
        class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/15"
        @click="store.stopPresenting()"
      >
        <icon-lucide-x class="size-3.5" />
        <span>退出 (Esc)</span>
      </button>
    </div>
  </div>
</template>

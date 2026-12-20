<script setup lang="ts">
import { computed } from 'vue'

import { CLOUD_INCLUDED, isCloudBinding } from '@/app/cloud/integration'
import { useEditorStore } from '@/app/editor/active-store'
import { CloudShareButton } from '@/components/cloud/integration'
import CollabAvatarStack from '@/components/collab-panel/CollabAvatarStack.vue'
import CollabSharePopover from '@/components/collab-panel/CollabSharePopover.vue'
import { provideCollabPanel } from '@/components/collab-panel/context'
import VoiceCallControl from '@/components/voice-call/VoiceCallControl.vue'

const collab = provideCollabPanel()
const store = useEditorStore()
// Cloud documents share through their server; local desktop builds hide upstream P2P room sharing.
const cloud = computed(() => isCloudBinding(store.getStorageBinding()))
</script>

<template>
  <div class="flex w-full items-center justify-end gap-1.5">
    <CollabAvatarStack v-if="CLOUD_INCLUDED || collab.state.inRoom" />
    <VoiceCallControl v-if="collab.state.inRoom" :people="collab.callRows" />
    <div class="flex-1" />
    <CloudShareButton v-if="cloud" />
    <CollabSharePopover v-else-if="CLOUD_INCLUDED" />
  </div>
</template>

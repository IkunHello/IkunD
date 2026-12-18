import { createHead } from '@unhead/vue/client'
import { createApp, h, shallowRef } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'

import { createCloudAPIClient } from '@open-pencil/cloud/client'

import { PORTAL_CONTEXT } from '@/app/cloud-portal/context'
import Manager from '@/components/home/cloud/CloudSpaceManager.vue'
import Workspace from '@/components/home/cloud/CloudWorkspaceView.vue'
import Workbench from '@/views/cloud/WorkbenchView.vue'
import '@/app.css'
const workspace = { id: '10000000-0000-4000-8000-000000000000', name: 'Studio' }
const apiURL = location.origin + '/api'
const api = createCloudAPIClient(apiURL)
const app = createApp(
  location.search === '?portal'
    ? Workbench
    : {
        render: () =>
          h(
            Workspace,
            { heading: 'Studio', documents: [], role: 'admin' },
            { default: () => h(Manager, { workspace, api }) }
          )
      }
)
app.use(createHead())
app.provide(PORTAL_CONTEXT, { discovery: { apiURL }, account: shallowRef(null) })
app.use(
  createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: Workbench }] })
)
app.mount('#app')

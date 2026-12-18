import { createPostgresCloudDatabase } from '#cloud/runtime/postgres/database'
import { createStorageReconciliationService } from '#cloud/server'

import { loadNodeCloudServerConfig } from './config'

// Do not use the migrating command bootstrap for a read-only audit.
const config = await loadNodeCloudServerConfig(process.env)
const database = createPostgresCloudDatabase({ connectionString: config.databaseURL })
try {
  const rows = await createStorageReconciliationService(database).auditOwners()
  const differences = rows.filter((row) => row.recordedBytes !== row.calculatedBytes)
  console.log(JSON.stringify({ owners: rows.length, differences }))
} finally {
  await database.destroy()
}

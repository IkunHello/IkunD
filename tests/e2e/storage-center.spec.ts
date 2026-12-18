import { test, expect } from '@playwright/test'
if (process.env.IKUND_CHROME) test.use({ channel: 'chrome' })
test.use({ locale: 'zh-CN' })
test.setTimeout(100000)
for (const entry of ['portal', 'home']) {
  test(entry + ' storage cleanup', async ({ page }) => {
    if (entry === 'home') await page.setViewportSize({ width: 375, height: 740 })
    const date = '2026-01-01T00:00:00Z'
    const workspace = {
      id: '10000000-0000-4000-8000-000000000000',
      name: 'Studio',
      slug: 'studio',
      role: 'admin',
      personal: true,
      owner: true,
      createdAt: date,
      updatedAt: date
    }
    const other = '10000000-0000-4000-8000-000000000001'
    const mb = 1024 ** 2
    const rows = ['Draft', 'Cover', 'Read only'].map((name, i) => ({
      name,
      id: '20000000-0000-4000-8000-00000000000' + i,
      bytes: mb,
      currentBytes: mb / 2,
      releasable: mb,
      updated: date,
      canClean: i < 2,
      token: 'a'.repeat(64),
      trash: false
    }))
    const cleaned: string[] = []
    let attempts = 0

    await page.route(
      (url) => url.pathname.startsWith('/api/'),
      async (route) => {
        const req = route.request()
        const path = new URL(req.url()).pathname.split('/').at(-1)
        const body = req.postDataJSON() ?? {}
        let json: unknown = {}
        if (path === 'workspaces') json = { workspaces: [workspace] }
        if (path === 'storage-workspaces')
          json = {
            workspaces: [
              {
                id: workspace.id,
                name: workspace.name,
                committedBytes: rows.length * mb,
                reservedBytes: 0
              },
              { id: other, name: 'Archive', committedBytes: 0, reservedBytes: 0 }
            ]
          }
        if (path === 'organization') json = { folders: [], placements: [] }
        if (path === 'documents') json = { documents: [] }
        if (path === 'entitlements')
          json = {
            entitlements: {
              features: {
                links: true,
                guestView: false,
                guestEdit: false,
                guestPresence: false,
                collaboration: true,
                revisionHistory: true
              },
              limits: {
                maximumFileBytes: mb * 5,
                maximumStorageBytes: mb * 500,
                maximumParticipants: 10
              },
              usage: { committedStorageBytes: rows.length * mb, reservedStorageBytes: 0 }
            }
          }
        if (path === 'files')
          json = {
            canManageResources: true,
            items: body.resource
              ? cleaned.includes(body.resource)
                ? []
                : [
                    {
                      id: '40000000-0000-4000-8000-000000000000',
                      name: body.resource === 'image' ? 'image/png · 20a0' : 'Canvas · aabb',
                      bytes: 512,
                      releasable: 512,
                      updated: date,
                      token: 'b'.repeat(64),
                      canClean: true
                    }
                  ]
              : req.url().includes(other)
                ? []
                : rows.filter(
                    (r) =>
                      r.trash === body.trash &&
                      (!body.preview || body.preview.includes(r.id)) &&
                      (!body.search || r.name.includes(body.search))
                  ),
            next: null,
            imageBytes: 0
          }
        if (path === 'clean') {
          if (body.resource) {
            expect(body.trash).toBe(false)
            cleaned.push(body.resource)
            return route.fulfill({ status: 204 })
          }
          attempts++
          if (attempts === 2) return route.fulfill({ status: 409, json: {} })
          const index = rows.findIndex((r) => r.id === body.id)
          expect(index).toBeGreaterThanOrEqual(0)
          if (body.trash) rows.splice(index, 1)
          else rows[index]!.trash = true
          return route.fulfill({ status: 204 })
        }
        await route.fulfill({ json })
      }
    )
    await page.route('**/storage-check?*', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div id="app"></div><script type="module" src="/tests/e2e/storage-fixture.js"></script>'
      })
    )
    await page.goto('/storage-check?' + entry, { waitUntil: 'commit' })
    const button = (name: RegExp) => page.getByRole('button', { name })
    await button(/Manage storage|管理空间/i).click({ timeout: 75000 })
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Draft')).toBeVisible()
    await expect(dialog.getByText('管理空间', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('checkbox', { name: 'Read only' })).toBeDisabled()
    await expect(dialog.getByTitle('Draft')).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
    await dialog.getByTitle('Draft').click()
    await expect(dialog.locator('details[open]').getByText('历史与组件库版本')).toBeVisible()
    await expect(dialog.locator('details[open] dd').nth(1)).toHaveText('512 KB')
    await page.screenshot({
      path: test.info().outputPath('storage.png'),
      scale: 'css',
      animations: 'disabled'
    })
    const picker = dialog.getByRole('combobox', { name: '本工作区用量' })
    await dialog.getByRole('checkbox', { name: 'Draft' }).check()
    await picker.selectOption(other)
    await expect(dialog.getByText('暂无匹配文件')).toBeVisible()
    await expect(dialog.getByRole('button', { name: /预览清理/ })).toBeDisabled()
    await picker.selectOption(workspace.id)
    await expect(dialog.getByRole('checkbox', { name: 'Draft' })).not.toBeChecked()
    const search = dialog.getByRole('textbox')
    await search.fill('Cover')
    await search.press('Enter')
    await expect(dialog.getByText('Draft')).toHaveCount(0)
    await expect(dialog.getByText('Cover')).toBeVisible()
    await search.clear()
    await search.press('Enter')
    await expect(dialog.getByText('Draft')).toBeVisible()
    await dialog.getByRole('checkbox').first().check()
    const review = button(/Review cleanup|预览清理/i)
    await review.click()
    await expect(picker).toBeDisabled()
    await button(/Move to Trash|移入回收站/i).click()
    await expect(dialog.getByText(/Not confirmed|未确认/)).toBeVisible()
    await button(/Review failed files|重新核对失败项/i).click()
    await button(/Move to Trash|移入回收站/i).click()
    await expect(dialog.getByText('Read only')).toBeVisible()
    await button(/^Trash$|^回收站$/i).click()
    await expect(dialog.getByText('Cover')).toBeVisible()
    await dialog.getByRole('checkbox').first().check()
    await review.click()
    await button(/^Back$|^返回$/i).click()
    expect(attempts).toBe(3)
    await review.click()
    await button(/Delete permanently|永久删除/i).click()
    await expect(dialog.getByText(/No matching files|暂无匹配/)).toBeVisible()
    await expect(dialog).toContainText(/1(?:\.0)?\s*MB\s*\/\s*500/i)
    await expect(picker.locator('option:checked')).toContainText('Studio · 1.0 MB')
    expect(attempts).toBe(5)
    for (const label of ['闲置图片', '旧自动保存']) {
      await dialog.getByRole('button', { name: label, exact: true }).click()
      await expect(dialog.getByText(/仅列出超过 24/)).toBeVisible()
      await dialog.getByRole('checkbox').first().check()
      await review.click()
      await expect(dialog.getByRole('alert')).toContainText('512 B')
      await dialog.getByRole('button', { name: '永久删除' }).click()
      await expect(dialog.getByText('暂无匹配文件')).toBeVisible()
    }
    expect(cleaned).toEqual(['image', 'revision'])
  })
}

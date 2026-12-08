import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { downloadFile } from '@mobi/shared/utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACCOUNT_PROFILE_EXPORT_KIND,
  assignPostProfileId,
  buildAccountProfileExport,
  createAccountProfile,
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  deleteAccountProfile,
  describeAccountProfileImport,
  mergeImportedProfiles,
  migrateAccountProfiles,
  parseAccountProfileImport,
  pickPostAfterProfileDelete,
  pickPostForProfile,
  rankPresetsByRecent,
  rememberRecentBlockPreset,
  renameAccountProfile,
  resolveProfileId,
  snapshotEquals,
} from '../apps/web/src/utils/account-profile'

const legacyA = {
  theme: `default`,
  fontFamily: `"PingFang SC"`,
  fontSize: `14px`,
  primaryColor: `#0a0a0a`,
  primaryColorSource: `theme` as const,
  isCiteStatus: false,
  imgHost: `mp`,
  mpConfig: { proxyOrigin: ``, appID: `wxAAA`, appsecret: `secret-a` },
}

const legacyB = {
  ...legacyA,
  theme: `ink`,
  fontSize: `16px`,
  primaryColor: `#b93a26`,
  primaryColorSource: `manual` as const,
  isCiteStatus: true,
  mpConfig: { proxyOrigin: `http://127.0.0.1:8788`, appID: `wxBBB`, appsecret: `secret-b` },
}

describe(`我的号：迁移`, () => {
  it(`没有号记录时，老用户全局配置变成默认号，稿子挂上这个号`, () => {
    const result = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [{ id: `p1` }, { id: `p2`, profileId: `` }],
    })

    expect(result.profiles).toHaveLength(1)
    expect(result.profiles[0]).toMatchObject({
      id: DEFAULT_PROFILE_ID,
      name: DEFAULT_PROFILE_NAME,
      isDefault: true,
      config: legacyA,
    })
    expect(result.currentProfileId).toBe(DEFAULT_PROFILE_ID)
    expect(result.posts.map(post => post.profileId)).toEqual([DEFAULT_PROFILE_ID, DEFAULT_PROFILE_ID])
  })

  it(`已经有号时不再另造一份，只补孤儿稿`, () => {
    const existing = createAccountProfile([], `专栏号`, legacyB).profiles
    const result = migrateAccountProfiles({
      profiles: existing,
      currentProfileId: existing[0].id,
      legacy: legacyA,
      posts: [{ id: `p1` }, { id: `p2`, profileId: existing[0].id }],
    })

    expect(result.profiles).toHaveLength(1)
    expect(result.profiles[0].config.theme).toBe(`ink`)
    expect(result.currentProfileId).toBe(existing[0].id)
    expect(result.posts[0].profileId).toBe(existing[0].id)
    expect(result.posts[1].profileId).toBe(existing[0].id)
  })
})

describe(`我的号：切换与新建`, () => {
  it(`新建号克隆主题，不把图床密钥拷过去`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [],
    })
    const created = createAccountProfile(first.profiles, `第二个号`, legacyB)

    expect(created.profiles).toHaveLength(2)
    expect(created.profiles[0].config).toEqual(legacyA)
    expect(created.created.name).toBe(`第二个号`)
    expect(created.created.config.theme).toBe(`ink`)
    expect(created.created.config.imgHost).toBe(`default`)
    expect(created.created.config.mpConfig).toEqual({ proxyOrigin: ``, appID: ``, appsecret: `` })
    expect(created.created.id).not.toBe(DEFAULT_PROFILE_ID)
    expect(created.created.isDefault).toBe(false)
  })

  it(`切回第一个号时两套配置互不污染`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [],
    })
    const two = createAccountProfile(first.profiles, `第二个号`, legacyB)
    const back = two.profiles.find(profile => profile.id === DEFAULT_PROFILE_ID)!
    const other = two.profiles.find(profile => profile.id !== DEFAULT_PROFILE_ID)!

    expect(snapshotEquals(back.config, legacyA)).toBe(true)
    expect(other.config.theme).toBe(`ink`)
    expect(other.config.imgHost).toBe(`default`)
    expect(snapshotEquals(back.config, other.config)).toBe(false)
  })

  it(`新稿套当前号`, () => {
    expect(assignPostProfileId(`profile-2`)).toBe(`profile-2`)
  })
})

describe(`我的号：重命名与删除`, () => {
  it(`可以重命名，删号不删稿，孤儿落回默认号`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [{ id: `p1` }],
    })
    const two = createAccountProfile(first.profiles, `临时号`, legacyB)
    const extraId = two.created.id
    const renamed = renameAccountProfile(two.profiles, extraId, `晚间号`)
    expect(renamed.find(profile => profile.id === extraId)?.name).toBe(`晚间号`)

    const removed = deleteAccountProfile({
      profiles: renamed,
      currentProfileId: extraId,
      deleteId: extraId,
      posts: [{ id: `p1`, profileId: extraId }, { id: `p2`, profileId: DEFAULT_PROFILE_ID }],
    })

    expect(removed.profiles).toHaveLength(1)
    expect(removed.profiles[0].id).toBe(DEFAULT_PROFILE_ID)
    expect(removed.currentProfileId).toBe(DEFAULT_PROFILE_ID)
    expect(removed.posts.map(post => post.profileId)).toEqual([DEFAULT_PROFILE_ID, DEFAULT_PROFILE_ID])
    expect(removed.posts).toHaveLength(2)
  })

  it(`不能删除最后一个号`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [],
    })

    expect(() => deleteAccountProfile({
      profiles: first.profiles,
      currentProfileId: DEFAULT_PROFILE_ID,
      deleteId: DEFAULT_PROFILE_ID,
      posts: [],
    })).toThrow(/最后一个/)
  })

  it(`打开孤儿稿时落回默认号`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [],
    })
    expect(resolveProfileId(`ghost`, first.profiles)).toBe(DEFAULT_PROFILE_ID)
    expect(resolveProfileId(undefined, first.profiles)).toBe(DEFAULT_PROFILE_ID)
  })

  it(`删号后第一个号的配置必须仍是自己的，不能被第二个号的现场覆盖`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [{ id: `draft-a`, profileId: DEFAULT_PROFILE_ID }],
    })
    const two = createAccountProfile(first.profiles, `第二个号`, legacyB)
    const extraId = two.created.id
    const removed = deleteAccountProfile({
      profiles: two.profiles,
      currentProfileId: extraId,
      deleteId: extraId,
      posts: [
        { id: `draft-a`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-b`, profileId: extraId },
      ],
    })

    expect(removed.profiles[0].config).toEqual(legacyA)
    expect(snapshotEquals(removed.profiles[0].config, legacyB)).toBe(false)
  })

  it(`删掉正在看的第二个号时，应回到第一个号自己的稿，而不是把第二号的稿当成第一号`, () => {
    const extraId = `profile-second`
    expect(pickPostAfterProfileDelete({
      postsBefore: [
        { id: `draft-a`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-b`, profileId: extraId },
      ],
      currentPostId: `draft-b`,
      deleteId: extraId,
      fallbackProfileId: DEFAULT_PROFILE_ID,
    })).toBe(`draft-a`)
  })

  it(`第一个号有多篇稿时，删掉第二个号应回到离开前正在看的那篇`, () => {
    const extraId = `profile-second`
    expect(pickPostAfterProfileDelete({
      postsBefore: [
        { id: `draft-a1`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-a2`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-b`, profileId: extraId },
      ],
      currentPostId: `draft-b`,
      deleteId: extraId,
      fallbackProfileId: DEFAULT_PROFILE_ID,
      fallbackLastPostId: `draft-a2`,
    })).toBe(`draft-a2`)
  })

  it(`切到没有自己稿的号时，不能继续用另一号的稿`, () => {
    expect(pickPostForProfile(
      [{ id: `draft-a`, profileId: DEFAULT_PROFILE_ID }],
      `profile-second`,
      `draft-a`,
    )).toBeUndefined()
  })

  it(`切号只打开属于该号的稿，优先上次在看的那篇`, () => {
    expect(pickPostForProfile(
      [
        { id: `draft-a`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-b1`, profileId: `profile-second` },
        { id: `draft-b2`, profileId: `profile-second` },
      ],
      `profile-second`,
      `draft-a`,
      `draft-b2`,
    )).toBe(`draft-b2`)
    expect(pickPostForProfile(
      [
        { id: `draft-a`, profileId: DEFAULT_PROFILE_ID },
        { id: `draft-b`, profileId: `profile-second` },
      ],
      `profile-second`,
      `draft-a`,
      `draft-a`,
    )).toBe(`draft-b`)
  })
})

describe(`我的号：最近板块与导出导入`, () => {
  it(`最近用过的板块会顶到最前，最多记 8 个`, () => {
    expect(rememberRecentBlockPreset([`a`, `b`], `c`)).toEqual([`c`, `a`, `b`])
    expect(rememberRecentBlockPreset([`a`, `b`], `b`)).toEqual([`b`, `a`])
    expect(rememberRecentBlockPreset([`1`, `2`, `3`, `4`, `5`, `6`, `7`, `8`], `9`)).toEqual([
      `9`,
      `1`,
      `2`,
      `3`,
      `4`,
      `5`,
      `6`,
      `7`,
    ])
    expect(rankPresetsByRecent(
      [{ id: `a` }, { id: `b` }, { id: `c` }],
      [`c`, `a`],
    ).map(item => item.id)).toEqual([`c`, `a`, `b`])
  })

  it(`导出不含稿 id，导入按名字覆盖或新增`, () => {
    const first = migrateAccountProfiles({
      profiles: [],
      currentProfileId: ``,
      legacy: legacyA,
      posts: [{ id: `p1` }],
    }).profiles
    first[0].lastPostId = `p1`
    first[0].recentBlockPresets = [`heading-bar`]

    const payload = buildAccountProfileExport(first)
    expect(payload.kind).toBe(ACCOUNT_PROFILE_EXPORT_KIND)
    expect(JSON.stringify(payload)).not.toContain(`lastPostId`)
    expect(JSON.stringify(payload)).not.toContain(`"p1"`)
    expect(payload.profiles[0].recentBlockPresets).toEqual([`heading-bar`])

    const parsed = parseAccountProfileImport(JSON.stringify(payload))
    expect(parsed?.profiles[0].config.mpConfig.appID).toBe(`wxAAA`)

    const merged = mergeImportedProfiles(first, [
      { name: DEFAULT_PROFILE_NAME, config: legacyB, recentBlockPresets: [`quote-mark`] },
      { name: `活动号`, config: legacyA, recentBlockPresets: [] },
    ])
    expect(merged.updated).toBe(1)
    expect(merged.added).toBe(1)
    expect(merged.profiles).toHaveLength(2)
    expect(merged.profiles[0].config.theme).toBe(`ink`)
    expect(merged.profiles[0].recentBlockPresets).toEqual([`quote-mark`])
    expect(merged.profiles[1].name).toBe(`活动号`)
    expect(parseAccountProfileImport(`{"hello":1}`)).toBeNull()

    const asNew = mergeImportedProfiles(first, [
      { name: DEFAULT_PROFILE_NAME, config: legacyB, recentBlockPresets: [] },
    ], `add`)
    expect(asNew.updated).toBe(0)
    expect(asNew.added).toBe(1)
    expect(asNew.profiles).toHaveLength(2)
    expect(asNew.profiles[0].name).toBe(DEFAULT_PROFILE_NAME)
    expect(asNew.profiles[0].config.theme).toBe(`default`)
    expect(asNew.profiles[1].name).toBe(`${DEFAULT_PROFILE_NAME} 2`)
    expect(asNew.profiles[1].config.theme).toBe(`ink`)
    expect(describeAccountProfileImport({ added: 1, updated: 0 })).toContain(`可以切号`)
    expect(describeAccountProfileImport({ added: 0, updated: 1 })).toContain(`配置已覆盖`)
  })

  it(`号页接上了导出导入，板块库仍按最近排序`, () => {
    const profilePage = readFileSync(resolve(process.cwd(), `apps/web/src/components/library/ProfilePage.vue`), `utf8`)
    const workspace = readFileSync(resolve(process.cwd(), `apps/web/src/components/editor/HeadingBlockWorkspace.vue`), `utf8`)
    const menu = readFileSync(resolve(process.cwd(), `apps/web/src/components/editor/AccountProfileMenu.vue`), `utf8`)

    expect(profilePage).toContain(`导出号配置`)
    expect(profilePage).toContain(`导入号配置`)
    expect(profilePage).toContain(`switchProfile`)
    expect(profilePage).toContain(`AccountProfileImportDialog`)
    expect(menu).toContain(`管理号…`)
    expect(menu).not.toContain(`导出号配置`)
    expect(workspace).toContain(`rankPresetsByRecent`)
    expect(workspace).toContain(`rememberBlockPreset`)
    expect(profilePage).toContain(`class="library-column profile-page"`)
    expect(readFileSync(resolve(process.cwd(), `apps/web/src/components/editor/AccountProfileImportDialog.vue`), `utf8`)).toContain(`data-account-profile-import-dialog`)
  })
})

describe(`号配置下载`, () => {
  const originalCreateObjectURL = URL.createObjectURL.bind(URL)
  const originalRevokeObjectURL = URL.revokeObjectURL.bind(URL)
  const originalClick = HTMLAnchorElement.prototype.click

  afterEach(() => {
    vi.useRealTimers()
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    HTMLAnchorElement.prototype.click = originalClick
    document.querySelectorAll(`a[download]`).forEach(node => node.remove())
  })

  it(`点击带 download 的链接后当拍不摘节点、不 revoke，定时器后才清理 blob`, () => {
    vi.useFakeTimers()
    const revoked: string[] = []
    const clicked: Array<{ download: string | null, href: string, inDocument: boolean }> = []
    URL.createObjectURL = () => `blob:mobi-profile`
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url)
    }
    HTMLAnchorElement.prototype.click = function () {
      clicked.push({
        download: this.getAttribute(`download`),
        href: this.getAttribute(`href`) || this.href,
        inDocument: document.body.contains(this),
      })
    }

    downloadFile(`{"kind":"mobi-account-profiles"}`, `墨笔-号配置.json`, `application/json`)

    expect(clicked).toEqual([{
      download: `墨笔-号配置.json`,
      href: `blob:mobi-profile`,
      inDocument: true,
    }])
    expect(document.querySelector(`a[download="墨笔-号配置.json"]`)).not.toBeNull()
    expect(revoked).toEqual([])

    vi.runAllTimers()
    expect(document.querySelector(`a[download="墨笔-号配置.json"]`)).toBeNull()
    expect(revoked).toEqual([`blob:mobi-profile`])
  })

  it(`data URL 点击当拍也不摘节点，定时器后移除且不 revoke`, () => {
    vi.useFakeTimers()
    const revoked: string[] = []
    const clicked: Array<{ download: string | null, href: string, inDocument: boolean }> = []
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url)
    }
    HTMLAnchorElement.prototype.click = function () {
      clicked.push({
        download: this.getAttribute(`download`),
        href: this.getAttribute(`href`) || this.href,
        inDocument: document.body.contains(this),
      })
    }

    const dataUrl = `data:text/plain;charset=utf-8,hello`
    downloadFile(dataUrl, `note.txt`, `text/plain`)

    expect(clicked).toEqual([{
      download: `note.txt`,
      href: dataUrl,
      inDocument: true,
    }])
    expect(document.querySelector(`a[download="note.txt"]`)).not.toBeNull()
    expect(revoked).toEqual([])

    vi.runAllTimers()
    expect(document.querySelector(`a[download="note.txt"]`)).toBeNull()
    expect(revoked).toEqual([])
  })
})

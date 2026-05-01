import type { ChangedFile, Diff, DocsSource, FileChangeStatus } from './types.js'

const GITHUB_API = 'https://api.github.com'

interface GithubFetchOptions {
  token?: string
  apiBase?: string
  userAgent?: string
}

async function gh<T>(path: string, options: GithubFetchOptions): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': options.userAgent ?? 'devrelkit-docs-check',
  }
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  const res = await fetch(`${options.apiBase ?? GITHUB_API}${path}`, { headers })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`GitHub ${res.status} on ${path}: ${body.slice(0, 300)}`)
  }
  return (await res.json()) as T
}

interface GithubPullFile {
  filename: string
  status: string
  patch?: string
  previous_filename?: string
  additions?: number
  deletions?: number
}

interface GithubPull {
  title: string
  body: string | null
  html_url: string
  base: { ref: string }
  head: { ref: string }
}

export interface GithubDiffParams {
  owner: string
  repo: string
  prNumber: number
  token?: string
  apiBase?: string
}

export async function githubDiff(params: GithubDiffParams): Promise<Diff> {
  const { owner, repo, prNumber } = params
  const opts: GithubFetchOptions = { token: params.token, apiBase: params.apiBase }

  const [pr, files] = await Promise.all([
    gh<GithubPull>(`/repos/${owner}/${repo}/pulls/${prNumber}`, opts),
    fetchAllPages<GithubPullFile>(`/repos/${owner}/${repo}/pulls/${prNumber}/files`, opts),
  ])

  return {
    files: files.map(toChangedFile),
    prTitle: pr.title,
    prBody: pr.body ?? undefined,
    prUrl: pr.html_url,
    baseRef: pr.base.ref,
    headRef: pr.head.ref,
  }
}

function toChangedFile(f: GithubPullFile): ChangedFile {
  return {
    path: f.filename,
    status: normalizeStatus(f.status),
    patch: f.patch,
    previousPath: f.previous_filename,
    additions: f.additions,
    deletions: f.deletions,
  }
}

function normalizeStatus(s: string): FileChangeStatus {
  switch (s) {
    case 'added':
      return 'added'
    case 'removed':
      return 'removed'
    case 'renamed':
      return 'renamed'
    default:
      return 'modified'
  }
}

async function fetchAllPages<T>(path: string, opts: GithubFetchOptions): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page < 50; page++) {
    const url = `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`
    const batch = await gh<T[]>(url, opts)
    out.push(...batch)
    if (batch.length < 100) break
  }
  return out
}

export interface GithubDocsParams {
  owner: string
  repo: string
  branch?: string
  token?: string
  apiBase?: string
  pathPrefix?: string
}

interface GithubTreeEntry {
  path: string
  type: 'blob' | 'tree' | 'commit'
}

interface GithubTreeResponse {
  tree: GithubTreeEntry[]
  truncated: boolean
}

interface GithubContentResponse {
  content: string
  encoding: string
}

interface GithubRepo {
  default_branch: string
}

export function githubDocs(params: GithubDocsParams): DocsSource {
  const { owner, repo } = params
  const opts: GithubFetchOptions = { token: params.token, apiBase: params.apiBase }
  let resolvedBranch: string | undefined = params.branch
  let cachedFiles: string[] | undefined

  async function getBranch(): Promise<string> {
    if (resolvedBranch) return resolvedBranch
    const repoInfo = await gh<GithubRepo>(`/repos/${owner}/${repo}`, opts)
    resolvedBranch = repoInfo.default_branch
    return resolvedBranch
  }

  return {
    describe() {
      return `github:${owner}/${repo}${params.branch ? `@${params.branch}` : ''}`
    },

    async listFiles() {
      if (cachedFiles) return cachedFiles
      const branch = await getBranch()
      const tree = await gh<GithubTreeResponse>(
        `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        opts,
      )
      if (tree.truncated) {
        throw new Error(
          `docs-check: tree for ${owner}/${repo}@${branch} was truncated by GitHub (>100k entries). Use a tighter pathPrefix or split the docs.`,
        )
      }
      let files = tree.tree.filter((e) => e.type === 'blob').map((e) => e.path)
      if (params.pathPrefix) {
        const prefix = params.pathPrefix.replace(/\/$/, '') + '/'
        files = files.filter((p) => p.startsWith(prefix))
      }
      cachedFiles = files
      return files
    },

    async getFile(path) {
      const branch = await getBranch()
      try {
        const res = await gh<GithubContentResponse>(
          `/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(branch)}`,
          opts,
        )
        if (res.encoding === 'base64') {
          return Buffer.from(res.content, 'base64').toString('utf-8')
        }
        return res.content
      } catch (err) {
        const msg = (err as Error).message
        if (msg.includes('GitHub 404')) return null
        throw err
      }
    },
  }
}

function encodePath(path: string): string {
  return path
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

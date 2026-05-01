export type FileChangeStatus = 'added' | 'modified' | 'removed' | 'renamed'

export interface ChangedFile {
  path: string
  status: FileChangeStatus
  patch?: string
  previousPath?: string
  additions?: number
  deletions?: number
}

export interface Diff {
  files: ChangedFile[]
  prTitle?: string
  prBody?: string
  prUrl?: string
  baseRef?: string
  headRef?: string
}

export interface DocsSource {
  listFiles(): Promise<string[]>
  getFile(path: string): Promise<string | null>
  describe?(): string
}

export interface MappingRule {
  source: string | string[]
  docs: string | string[]
  description?: string
}

export type Severity = 'high' | 'low'

export interface Finding {
  docsFile: string
  summary: string
  severity: Severity
  suggestedPatch?: string
}

export type SkippedReason =
  | 'no-changed-files'
  | 'no-mapping-match'
  | 'no-matched-docs'

export interface DocsCheckResult {
  needsDocs: boolean
  findings: Finding[]
  changedFiles: string[]
  matchedSources: string[]
  matchedDocs: string[]
  skippedReason?: SkippedReason
  reasoning?: string
  usage?: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheCreationTokens: number
  }
}

export type SuggestMode = 'analysis' | 'patch'

export interface CheckDocsOptions {
  suggest?: SuggestMode
  model?: string
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  maxDocsFiles?: number
  systemPromptExtra?: string
}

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

/**
 * A find/replace edit. `find` must appear EXACTLY ONCE in the target file —
 * the engine rejects edits whose `find` matches zero or multiple times. Use
 * 1–3 lines of surrounding context inside `find` to disambiguate if needed.
 */
export interface SuggestedEdit {
  find: string
  replace: string
}

export interface Finding {
  docsFile: string
  summary: string
  severity: Severity
  /**
   * Unified diff (when `suggest: 'patch'`). Apply with `applyPatch` or any
   * unified-diff tool. Brittle to whitespace/context drift — prefer the
   * `suggestedEdits` field when available.
   */
  suggestedPatch?: string
  /**
   * Find/replace edits (when `suggest: 'replace'`). Apply with `applyEdits`.
   * More tolerant than unified diffs and recommended over `suggestedPatch`.
   */
  suggestedEdits?: SuggestedEdit[]
  /**
   * True when the engine validated the proposed edit/patch against the
   * current file content and it applied cleanly. False otherwise. Undefined
   * when validation didn't run (e.g. `suggest: 'analysis'`). Consumers can
   * use this to route auto-applicable findings to a PR and the rest to
   * manual review.
   */
  applied?: boolean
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

export type SuggestMode = 'analysis' | 'patch' | 'replace'

export interface DocsStyleSample {
  /** Path of the sample file (for the model's reference). */
  path: string
  /** Full file contents — frontmatter, MDX components, prose all included. */
  content: string
}

export interface OverlappingPR {
  number: number
  title: string
  url: string
}

/**
 * Extra context the engine passes to the LLM:
 * - `styleSamples`: representative docs files so the model knows house style
 *   (frontmatter shape, MDX components in use, voice). Used when generating
 *   patches so they don't get rejected on style.
 * - `existingOpenPRsByDoc`: docs files that already have open PRs against them
 *   in the docs repo. The model is told to skip flagging when a likely-overlap
 *   exists, so we don't recommend changes that conflict with in-flight work.
 */
export interface DocsContext {
  styleSamples?: DocsStyleSample[]
  existingOpenPRsByDoc?: Record<string, OverlappingPR[]>
}

export interface CheckDocsOptions {
  suggest?: SuggestMode
  model?: string
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  maxDocsFiles?: number
  systemPromptExtra?: string
  /** New in v0.2.0 — see DocsContext. */
  docsContext?: DocsContext
  /**
   * For `suggest: 'patch'` or `'replace'`: after the model proposes edits,
   * the engine validates them against the current file content. Findings
   * whose edits don't apply are sent back to the model with the failure
   * reason for a corrective retry. Default 2 retries; set 0 to disable.
   * Each retry is one additional model call.
   * (New in v0.3.0.)
   */
  maxApplyRetries?: number
}

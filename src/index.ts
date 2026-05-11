export { checkDocs } from './check.js'
export type { CheckDocsParams } from './check.js'
export { resolveMapping } from './mapping.js'
export type { ResolvedMapping } from './mapping.js'
export { renderMarkdownComment, renderIssueBody } from './render.js'
export type { RenderOptions } from './render.js'
export { githubDiff, githubDocs } from './github.js'
export type { GithubDiffParams, GithubDocsParams } from './github.js'
export { applyEdits, applyPatch } from './edits.js'
export type { ApplyResult } from './edits.js'
export type {
  ChangedFile,
  CheckDocsOptions,
  Diff,
  DocsCheckResult,
  DocsContext,
  DocsSource,
  DocsStyleSample,
  FileChangeStatus,
  Finding,
  MappingRule,
  OverlappingPR,
  Severity,
  SkippedReason,
  SuggestedEdit,
  SuggestMode,
} from './types.js'

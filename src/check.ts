import type Anthropic from '@anthropic-ai/sdk'
import { runAnalysis } from './llm.js'
import { resolveMapping } from './mapping.js'
import type {
  CheckDocsOptions,
  Diff,
  DocsCheckResult,
  DocsSource,
  MappingRule,
} from './types.js'

export interface CheckDocsParams {
  diff: Diff
  docs: DocsSource
  mapping: MappingRule[]
  anthropic: Anthropic
  options?: CheckDocsOptions
}

export async function checkDocs(params: CheckDocsParams): Promise<DocsCheckResult> {
  const { diff, docs, mapping, anthropic, options = {} } = params
  const changedFiles = diff.files

  if (changedFiles.length === 0) {
    return emptyResult({ skippedReason: 'no-changed-files' })
  }

  const docsFiles = await docs.listFiles()
  const resolved = resolveMapping(changedFiles, docsFiles, mapping)

  if (resolved.activeRules.length === 0) {
    return emptyResult({
      skippedReason: 'no-mapping-match',
      changedFiles: changedFiles.map((f) => f.path),
    })
  }

  if (resolved.matchedDocs.length === 0) {
    return emptyResult({
      skippedReason: 'no-matched-docs',
      changedFiles: changedFiles.map((f) => f.path),
      matchedSources: resolved.matchedSources,
    })
  }

  const maxDocsFiles = options.maxDocsFiles ?? 25
  const docPathsToFetch = resolved.matchedDocs.slice(0, maxDocsFiles)

  const docContents = await Promise.all(
    docPathsToFetch.map(async (path) => {
      const content = await docs.getFile(path)
      return content == null ? null : { path, content }
    }),
  )
  const fetchedDocs = docContents.filter((d): d is { path: string; content: string } => d !== null)

  const suggest = options.suggest ?? 'analysis'
  const analysis = await runAnalysis(
    anthropic,
    {
      diff,
      changedFiles,
      matchedSources: resolved.matchedSources,
      matchedDocs: fetchedDocs,
      activeRules: resolved.activeRules,
      suggest,
      docsContext: options.docsContext,
    },
    options,
  )

  return {
    needsDocs: analysis.findings.length > 0,
    findings: analysis.findings,
    changedFiles: changedFiles.map((f) => f.path),
    matchedSources: resolved.matchedSources,
    matchedDocs: fetchedDocs.map((d) => d.path),
    reasoning: analysis.reasoning,
    usage: analysis.usage,
  }
}

function emptyResult(partial: Partial<DocsCheckResult>): DocsCheckResult {
  return {
    needsDocs: false,
    findings: [],
    changedFiles: [],
    matchedSources: [],
    matchedDocs: [],
    ...partial,
  }
}

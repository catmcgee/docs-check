import type { DocsCheckResult } from './types.js'

export interface RenderOptions {
  docsRepoUrl?: string
  title?: string
  includeReasoning?: boolean
}

export function renderMarkdownComment(
  result: DocsCheckResult,
  options: RenderOptions = {},
): string {
  const title = options.title ?? 'Docs check'

  if (result.skippedReason) {
    return `### ${title}\n\n_No documentation review needed (${humanizeSkip(result.skippedReason)})._`
  }

  if (!result.needsDocs) {
    return `### ${title}\n\nNo documentation updates appear necessary for this change.`
  }

  const lines: string[] = [`### ${title}`, '']
  lines.push(
    `Found ${result.findings.length} doc file${result.findings.length === 1 ? '' : 's'} that may need updating:`,
    '',
  )

  for (const finding of result.findings) {
    const docLink = options.docsRepoUrl
      ? `[\`${finding.docsFile}\`](${stripTrailingSlash(options.docsRepoUrl)}/blob/main/${finding.docsFile})`
      : `\`${finding.docsFile}\``

    const sevBadge = finding.severity === 'high' ? '**high**' : '_low_'
    lines.push(`- ${docLink} (${sevBadge}) — ${finding.summary}`)
    if (finding.suggestedPatch) {
      lines.push('')
      lines.push('  <details><summary>Suggested patch</summary>', '', '  ```diff')
      for (const patchLine of finding.suggestedPatch.split('\n')) {
        lines.push(`  ${patchLine}`)
      }
      lines.push('  ```', '', '  </details>')
    }
  }

  if (options.includeReasoning && result.reasoning) {
    lines.push('', '<details><summary>Reasoning</summary>', '', result.reasoning, '', '</details>')
  }

  return lines.join('\n')
}

export function renderIssueBody(
  result: DocsCheckResult,
  options: { sourcePrUrl: string; sourceRepo: string; docsRepoUrl?: string },
): string {
  const lines: string[] = []
  lines.push(`Source PR: ${options.sourcePrUrl}`)
  lines.push(`Source repo: ${options.sourceRepo}`)
  lines.push('')
  lines.push('<!-- docs-check:source-pr-url=' + options.sourcePrUrl + ' -->')
  lines.push('')
  lines.push('## Files that may need updating')
  lines.push('')
  for (const finding of result.findings) {
    lines.push(`### \`${finding.docsFile}\` (${finding.severity})`)
    lines.push('')
    lines.push(finding.summary)
    lines.push('')
    if (finding.suggestedPatch) {
      lines.push('```diff')
      lines.push(finding.suggestedPatch)
      lines.push('```')
      lines.push('')
    }
  }
  return lines.join('\n')
}

function humanizeSkip(reason: NonNullable<DocsCheckResult['skippedReason']>): string {
  switch (reason) {
    case 'no-changed-files':
      return 'no changed files'
    case 'no-mapping-match':
      return 'no source files matched the mapping rules'
    case 'no-matched-docs':
      return 'no docs files matched the mapping rules'
  }
}

function stripTrailingSlash(s: string): string {
  return s.endsWith('/') ? s.slice(0, -1) : s
}

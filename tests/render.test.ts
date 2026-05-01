import { describe, expect, it } from 'vitest'
import { renderIssueBody, renderMarkdownComment } from '../src/render.js'
import type { DocsCheckResult } from '../src/types.js'

const baseResult: DocsCheckResult = {
  needsDocs: true,
  findings: [
    {
      docsFile: 'docs/rpc.md',
      summary: 'The retry timeout default changed from 30s to 60s; the example in the "Retries" section is now wrong.',
      severity: 'high',
    },
    {
      docsFile: 'docs/options.md',
      summary: 'New `maxBackoff` option exists but is not mentioned.',
      severity: 'low',
    },
  ],
  changedFiles: ['src/rpc/client.ts'],
  matchedSources: ['src/rpc/client.ts'],
  matchedDocs: ['docs/rpc.md', 'docs/options.md'],
}

describe('renderMarkdownComment', () => {
  it('renders a finding list with severities', () => {
    const md = renderMarkdownComment(baseResult)
    expect(md).toContain('Found 2 doc files')
    expect(md).toContain('docs/rpc.md')
    expect(md).toContain('**high**')
    expect(md).toContain('_low_')
  })

  it('links to the docs repo when provided', () => {
    const md = renderMarkdownComment(baseResult, {
      docsRepoUrl: 'https://github.com/solana-foundation/solana-com',
    })
    expect(md).toContain(
      '[`docs/rpc.md`](https://github.com/solana-foundation/solana-com/blob/main/docs/rpc.md)',
    )
  })

  it('renders an empty-state message when needsDocs is false', () => {
    const md = renderMarkdownComment({ ...baseResult, needsDocs: false, findings: [] })
    expect(md).toContain('No documentation updates appear necessary')
  })

  it('renders a skipped reason', () => {
    const md = renderMarkdownComment({
      ...baseResult,
      needsDocs: false,
      findings: [],
      skippedReason: 'no-mapping-match',
    })
    expect(md).toContain('No documentation review needed')
    expect(md).toContain('no source files matched the mapping rules')
  })
})

describe('renderIssueBody', () => {
  it('embeds a marker for dedup keyed on source PR url', () => {
    const body = renderIssueBody(baseResult, {
      sourcePrUrl: 'https://github.com/anza-xyz/kit/pull/123',
      sourceRepo: 'anza-xyz/kit',
    })
    expect(body).toContain(
      '<!-- docs-check:source-pr-url=https://github.com/anza-xyz/kit/pull/123 -->',
    )
    expect(body).toContain('docs/rpc.md')
  })
})

import { describe, expect, it } from 'vitest'
import { resolveMapping } from '../src/mapping.js'
import type { ChangedFile, MappingRule } from '../src/types.js'

const change = (path: string): ChangedFile => ({ path, status: 'modified' })

describe('resolveMapping', () => {
  it('activates rules whose source glob matches a changed file', () => {
    const changes: ChangedFile[] = [change('src/rpc/client.ts')]
    const docs = ['content/docs/clients/kit/rpc/index.mdx']
    const rules: MappingRule[] = [
      { source: 'src/rpc/**', docs: 'content/docs/clients/kit/rpc/**' },
    ]
    const r = resolveMapping(changes, docs, rules)
    expect(r.activeRules).toHaveLength(1)
    expect(r.matchedSources).toEqual(['src/rpc/client.ts'])
    expect(r.matchedDocs).toEqual(['content/docs/clients/kit/rpc/index.mdx'])
  })

  it('skips rules with no matching source files', () => {
    const changes: ChangedFile[] = [change('tests/rpc.test.ts')]
    const rules: MappingRule[] = [
      { source: 'src/rpc/**', docs: 'docs/rpc/**' },
    ]
    const r = resolveMapping(changes, ['docs/rpc/index.md'], rules)
    expect(r.activeRules).toHaveLength(0)
    expect(r.matchedSources).toEqual([])
    expect(r.matchedDocs).toEqual([])
  })

  it('dedupes docs matched by multiple rules', () => {
    const changes: ChangedFile[] = [
      change('src/rpc/client.ts'),
      change('src/rpc/types.ts'),
    ]
    const rules: MappingRule[] = [
      { source: 'src/rpc/client.ts', docs: 'docs/rpc/index.md' },
      { source: 'src/rpc/types.ts', docs: 'docs/rpc/index.md' },
    ]
    const r = resolveMapping(changes, ['docs/rpc/index.md'], rules)
    expect(r.matchedDocs).toEqual(['docs/rpc/index.md'])
    expect(r.matchedSources).toHaveLength(2)
  })

  it('supports array source and docs globs', () => {
    const changes: ChangedFile[] = [change('packages/kit/src/rpc/x.ts')]
    const rules: MappingRule[] = [
      {
        source: ['packages/kit/src/rpc/**', 'packages/kit/src/transactions/**'],
        docs: ['docs/kit/rpc/**', 'docs/kit/transactions/**'],
      },
    ]
    const docs = ['docs/kit/rpc/index.md', 'docs/kit/transactions/index.md', 'docs/other/x.md']
    const r = resolveMapping(changes, docs, rules)
    expect(r.matchedDocs).toEqual([
      'docs/kit/rpc/index.md',
      'docs/kit/transactions/index.md',
    ])
  })

  it('does not match nested-only globs against shallower paths', () => {
    const changes: ChangedFile[] = [change('src/rpc.ts')]
    const rules: MappingRule[] = [
      { source: 'src/rpc/**', docs: 'docs/**' },
    ]
    const r = resolveMapping(changes, ['docs/x.md'], rules)
    expect(r.activeRules).toHaveLength(0)
  })
})

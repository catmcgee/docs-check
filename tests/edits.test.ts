import { describe, expect, it } from 'vitest'
import { applyEdits, applyPatch } from '../src/edits.js'

describe('applyEdits', () => {
  it('applies a single find/replace cleanly', () => {
    const r = applyEdits('Hello world\n', [{ find: 'world', replace: 'there' }])
    expect(r.ok).toBe(true)
    expect(r.newContent).toBe('Hello there\n')
  })

  it('applies multiple edits in order', () => {
    const r = applyEdits('alpha beta gamma\n', [
      { find: 'alpha', replace: 'A' },
      { find: 'gamma', replace: 'G' },
    ])
    expect(r.ok).toBe(true)
    expect(r.newContent).toBe('A beta G\n')
  })

  it('rejects find with zero matches', () => {
    const r = applyEdits('hello\n', [{ find: 'world', replace: 'x' }])
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/find-not-found/)
  })

  it('rejects ambiguous find with multiple matches', () => {
    const r = applyEdits('foo bar foo\n', [{ find: 'foo', replace: 'x' }])
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/find-ambiguous/)
  })

  it('uses post-previous-edits content for subsequent matches', () => {
    // After replacing the first "foo" with something unique, the second
    // edit's find becomes unambiguous.
    const r = applyEdits('foo bar foo\n', [
      { find: 'foo bar', replace: 'qux bar' },
      { find: 'foo', replace: 'baz' },
    ])
    expect(r.ok).toBe(true)
    expect(r.newContent).toBe('qux bar baz\n')
  })

  it('rejects empty find', () => {
    const r = applyEdits('hello\n', [{ find: '', replace: 'x' }])
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/empty-find/)
  })

  it('rejects null original content', () => {
    const r = applyEdits(null, [{ find: 'x', replace: 'y' }])
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('original-file-not-found')
  })

  it('rejects empty edits array', () => {
    const r = applyEdits('hello\n', [])
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-edits')
  })

  it('rejects undefined edits', () => {
    const r = applyEdits('hello\n', undefined)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('no-edits')
  })

  it('preserves exact whitespace and newlines', () => {
    const r = applyEdits('  indented\n\tline\n', [{ find: '\tline', replace: '\treplaced' }])
    expect(r.ok).toBe(true)
    expect(r.newContent).toBe('  indented\n\treplaced\n')
  })
})

describe('applyPatch', () => {
  const original = ['line one', 'line two', 'line three', ''].join('\n')

  it('applies a valid unified diff', () => {
    const patch = [
      '--- a/file.md',
      '+++ b/file.md',
      '@@ -1,3 +1,3 @@',
      ' line one',
      '-line two',
      '+LINE TWO',
      ' line three',
      '',
    ].join('\n')
    const r = applyPatch(original, patch)
    expect(r.ok).toBe(true)
    expect(r.newContent).toContain('LINE TWO')
  })

  it('rejects a patch whose context does not match', () => {
    const patch = [
      '--- a/file.md',
      '+++ b/file.md',
      '@@ -1,3 +1,3 @@',
      ' line ONE',
      '-line two',
      '+LINE TWO',
      ' line three',
      '',
    ].join('\n')
    const r = applyPatch(original, patch)
    expect(r.ok).toBe(false)
    expect(r.reason).toMatch(/patch-did-not-apply|patch-error/)
  })

  it('rejects empty patch', () => {
    const r = applyPatch(original, '')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('empty-patch')
  })

  it('rejects null original content', () => {
    const r = applyPatch(null, 'whatever')
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('original-file-not-found')
  })
})

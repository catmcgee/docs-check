import { applyPatch as applyPatchDiff } from 'diff'
import type { SuggestedEdit } from './types.js'

export interface ApplyResult {
  ok: boolean
  newContent?: string
  reason?: string
}

/**
 * Apply a series of find/replace edits to a file's content, in order.
 *
 * Each `find` must occur EXACTLY ONCE in the (current, post-previous-edits)
 * content. Zero matches → reject (`reason: find-not-found`). Multiple
 * matches → reject (`reason: find-ambiguous`). This strictness is deliberate:
 * an LLM that has to pick a unique anchor produces dramatically more reliable
 * edits than one that emits unified diffs.
 *
 * Returns the new content on success. On any failure, returns `{ok: false}`
 * with a reason — callers should not partially apply.
 */
export function applyEdits(
  originalContent: string | null,
  edits: SuggestedEdit[] | undefined,
): ApplyResult {
  if (originalContent == null) {
    return { ok: false, reason: 'original-file-not-found' }
  }
  if (!edits || edits.length === 0) {
    return { ok: false, reason: 'no-edits' }
  }

  let content = originalContent
  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i]!
    if (typeof edit.find !== 'string' || edit.find.length === 0) {
      return { ok: false, reason: `edit[${i}]: empty-find` }
    }
    if (typeof edit.replace !== 'string') {
      return { ok: false, reason: `edit[${i}]: missing-replace` }
    }
    const firstIdx = content.indexOf(edit.find)
    if (firstIdx === -1) {
      return { ok: false, reason: `edit[${i}]: find-not-found` }
    }
    const secondIdx = content.indexOf(edit.find, firstIdx + 1)
    if (secondIdx !== -1) {
      return { ok: false, reason: `edit[${i}]: find-ambiguous` }
    }
    content = content.slice(0, firstIdx) + edit.replace + content.slice(firstIdx + edit.find.length)
  }
  return { ok: true, newContent: content }
}

/**
 * Apply a unified-diff patch to a file's current content, in memory.
 *
 * Strict unified-diff matching — context lines must match the file exactly.
 * LLM-generated diffs frequently fail this. Prefer the find/replace flow
 * (`applyEdits`) when possible.
 */
export function applyPatch(
  originalContent: string | null,
  patch: string | undefined,
): ApplyResult {
  if (originalContent == null) {
    return { ok: false, reason: 'original-file-not-found' }
  }
  if (!patch || patch.trim().length === 0) {
    return { ok: false, reason: 'empty-patch' }
  }
  try {
    const result = applyPatchDiff(originalContent, patch)
    if (result === false) {
      return { ok: false, reason: 'patch-did-not-apply' }
    }
    return { ok: true, newContent: result }
  } catch (err) {
    return { ok: false, reason: `patch-error: ${(err as Error).message}` }
  }
}

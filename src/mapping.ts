import picomatch from 'picomatch'
import type { ChangedFile, MappingRule } from './types.js'

const toArray = (v: string | string[]): string[] => (Array.isArray(v) ? v : [v])

export interface ResolvedMapping {
  matchedSources: string[]
  matchedDocs: string[]
  activeRules: MappingRule[]
}

export function resolveMapping(
  changedFiles: ChangedFile[],
  docsFiles: string[],
  rules: MappingRule[],
): ResolvedMapping {
  const matchedSources = new Set<string>()
  const matchedDocs = new Set<string>()
  const activeRules: MappingRule[] = []

  for (const rule of rules) {
    const sourceMatcher = picomatch(toArray(rule.source), { dot: true })
    const matchedForRule = changedFiles.filter((f) => sourceMatcher(f.path))
    if (matchedForRule.length === 0) continue

    activeRules.push(rule)
    for (const f of matchedForRule) matchedSources.add(f.path)

    const docsMatcher = picomatch(toArray(rule.docs), { dot: true })
    for (const docPath of docsFiles) {
      if (docsMatcher(docPath)) matchedDocs.add(docPath)
    }
  }

  return {
    matchedSources: [...matchedSources],
    matchedDocs: [...matchedDocs],
    activeRules,
  }
}

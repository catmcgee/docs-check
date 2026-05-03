import type Anthropic from '@anthropic-ai/sdk'
import type { Message } from '@anthropic-ai/sdk/resources/messages'
import type {
  ChangedFile,
  CheckDocsOptions,
  Diff,
  DocsContext,
  Finding,
  MappingRule,
  SuggestMode,
} from './types.js'

const DEFAULT_MODEL = 'claude-opus-4-7'
const DEFAULT_EFFORT = 'high'

interface AnalysisInput {
  diff: Diff
  changedFiles: ChangedFile[]
  matchedSources: string[]
  matchedDocs: Array<{ path: string; content: string }>
  activeRules: MappingRule[]
  suggest: SuggestMode
  docsContext?: DocsContext
}

interface AnalysisOutput {
  findings: Finding[]
  reasoning?: string
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheCreationTokens: number
  }
}

const SYSTEM_PROMPT = `You are reviewing a code pull request to determine whether documentation needs to be updated as a result of the change.

You will receive:
- A summary of the PR (title, body, changed files)
- The diff of source files affected by the change
- The current contents of documentation files that may be related, based on a path-mapping configuration the user has set up
- The mapping rules that linked these source paths to these doc paths
- (Optional) Sample docs files showing house style — frontmatter conventions, MDX components in use, voice. When suggesting patches, match these conventions exactly.
- (Optional) A list of docs files that already have OPEN PRs against them in the docs repo. If the change you would propose likely overlaps with the in-flight PR, return needsUpdate: false for that file — do not duplicate or conflict with work-in-progress.

Your job, for each docs file you are given, is to decide whether the code change actually makes that doc stale, incorrect, or incomplete.

Principles:
- Only flag a doc when the change meaningfully alters something the doc currently states. Internal refactors, renames of private helpers, test changes, formatting, or anything that does not affect documented behavior should NOT be flagged.
- A change to a public API surface, an exported function signature, a documented option, a config schema, an example output, or user-facing behavior IS worth flagging.
- Be specific. If you flag a doc, name the exact section, sentence, or example that is now wrong, and explain what should change.
- "high" severity = the doc is now factually incorrect or will mislead a user. "low" severity = the doc is still mostly correct but could be enriched (e.g. a new option exists that isn't mentioned).
- If none of the docs files need updating, return an empty findings array. Do not invent issues to look thorough.
- It is better to return zero findings than a noisy false positive.
- When generating patches (suggest mode = "patch"): produce a unified diff that applies cleanly with \`git apply\`. Use the exact filename in the diff header. Match the house style shown in the sample files — same frontmatter shape, same MDX components, same heading and prose conventions.`

function buildUserPrompt(input: AnalysisInput): string {
  const { diff, matchedSources, matchedDocs, activeRules, suggest, docsContext } = input

  const parts: string[] = []

  parts.push('# Pull request')
  if (diff.prTitle) parts.push(`Title: ${diff.prTitle}`)
  if (diff.prUrl) parts.push(`URL: ${diff.prUrl}`)
  if (diff.baseRef && diff.headRef) {
    parts.push(`Branch: ${diff.headRef} → ${diff.baseRef}`)
  }
  if (diff.prBody) {
    parts.push('', 'Description:', diff.prBody.trim())
  }

  parts.push('', '# Mapping rules that activated')
  for (const rule of activeRules) {
    const source = Array.isArray(rule.source) ? rule.source.join(', ') : rule.source
    const docs = Array.isArray(rule.docs) ? rule.docs.join(', ') : rule.docs
    const desc = rule.description ? ` — ${rule.description}` : ''
    parts.push(`- \`${source}\` → \`${docs}\`${desc}`)
  }

  parts.push('', '# Changed source files (matched by mapping)')
  const matchedSet = new Set(matchedSources)
  const relevantChanges = diff.files.filter((f) => matchedSet.has(f.path))
  for (const file of relevantChanges) {
    parts.push('', `## ${file.path}  (${file.status}${file.previousPath ? `, was ${file.previousPath}` : ''})`)
    if (file.patch) {
      parts.push('```diff', file.patch, '```')
    } else {
      parts.push('_(no patch available)_')
    }
  }

  // House-style samples — let the model learn frontmatter / components / voice
  // before producing analysis or patches. Stable across runs, so they sit
  // before the volatile per-PR content where prompt caching can hold them.
  if (docsContext?.styleSamples && docsContext.styleSamples.length > 0) {
    parts.push('', '# House style — sample docs files')
    parts.push(
      'When suggesting patches, match the conventions shown below ' +
        '(frontmatter shape, MDX components, heading style, voice).',
    )
    for (const sample of docsContext.styleSamples) {
      parts.push('', `## ${sample.path}`)
      parts.push('```', sample.content, '```')
    }
  }

  parts.push('', '# Current documentation (may be affected)')
  if (matchedDocs.length === 0) {
    parts.push('_(no docs files matched)_')
  } else {
    for (const doc of matchedDocs) {
      parts.push('', `## ${doc.path}`)
      parts.push('```', doc.content, '```')
    }
  }

  // Open-PR awareness — emitted only for docs that actually matched, so the
  // model sees this context inline with the docs it's evaluating.
  if (docsContext?.existingOpenPRsByDoc) {
    const overlaps = matchedDocs
      .map((d) => ({ path: d.path, prs: docsContext.existingOpenPRsByDoc?.[d.path] ?? [] }))
      .filter((entry) => entry.prs.length > 0)
    if (overlaps.length > 0) {
      parts.push('', '# Open PRs already touching these docs')
      parts.push(
        'Skip flagging a doc if your proposed change would meaningfully overlap with the open PR(s) below. ' +
          'Better to defer to in-flight human work than to suggest a duplicate or conflicting change.',
      )
      for (const entry of overlaps) {
        parts.push('', `**${entry.path}**`)
        for (const pr of entry.prs) {
          parts.push(`- ${pr.url} — ${pr.title}`)
        }
      }
    }
  }

  parts.push('', '# Task')
  parts.push(
    'For each documentation file above, decide whether the code changes make it stale.',
    suggest === 'patch'
      ? 'For each finding, also include a `suggestedPatch` containing a unified diff that updates the docs file. Use exact filenames in the diff header.'
      : 'Do not produce patches — analysis only. Leave `suggestedPatch` undefined.',
    'Return findings only for docs that actually need updating. If nothing needs updating, return an empty findings array.',
  )

  return parts.join('\n')
}

const findingSchema = {
  type: 'object',
  properties: {
    docsFile: { type: 'string', description: 'Path to the documentation file' },
    summary: {
      type: 'string',
      description:
        'One paragraph: which section of this doc is now stale and why, with reference to the specific code change',
    },
    severity: {
      type: 'string',
      enum: ['high', 'low'],
      description:
        'high = factually incorrect after this change; low = still correct but could be enriched',
    },
    suggestedPatch: {
      type: 'string',
      description: 'Optional unified diff updating this docs file. Omit if not requested.',
    },
  },
  required: ['docsFile', 'summary', 'severity'],
  additionalProperties: false,
}

const responseSchema = {
  type: 'object',
  properties: {
    reasoning: {
      type: 'string',
      description: 'Brief overall explanation of how you decided what to flag and what to skip',
    },
    findings: {
      type: 'array',
      items: findingSchema,
    },
  },
  required: ['findings'],
  additionalProperties: false,
}

export async function runAnalysis(
  anthropic: Anthropic,
  input: AnalysisInput,
  options: CheckDocsOptions,
): Promise<AnalysisOutput> {
  const model = options.model ?? DEFAULT_MODEL
  const effort = options.effort ?? DEFAULT_EFFORT

  const userPrompt = buildUserPrompt(input)

  const response = (await anthropic.messages.create({
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    output_config: {
      effort,
      format: { type: 'json_schema', schema: responseSchema },
    },
    system: [
      {
        type: 'text',
        text: SYSTEM_PROMPT + (options.systemPromptExtra ? `\n\n${options.systemPromptExtra}` : ''),
        cache_control: { type: 'ephemeral' },
      },
    ],
    messages: [{ role: 'user', content: userPrompt }],
  } as Parameters<typeof anthropic.messages.create>[0])) as Message

  const textBlock = response.content.find((b) => b.type === 'text')
  if (!textBlock || textBlock.type !== 'text') {
    throw new Error('docs-check: model returned no text block')
  }

  let parsed: { findings: Finding[]; reasoning?: string }
  try {
    parsed = JSON.parse(textBlock.text)
  } catch (err) {
    throw new Error(
      `docs-check: failed to parse model output as JSON: ${(err as Error).message}\n---\n${textBlock.text}`,
    )
  }

  const usage = response.usage
  return {
    findings: parsed.findings ?? [],
    reasoning: parsed.reasoning,
    usage: {
      inputTokens: usage.input_tokens ?? 0,
      outputTokens: usage.output_tokens ?? 0,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      cacheCreationTokens: usage.cache_creation_input_tokens ?? 0,
    },
  }
}

// Backend B: the direct Claude API. Used when cool-code isn't available. Sends the
// selection + candidate files to Claude with a strict JSON-schema output, then
// applies the returned edits itself. One automatic repair round on a bad match.

import Anthropic from "@anthropic-ai/sdk";
import type { Edit, FixRequest, FixResult } from "../types.js";
import { buildInstruction } from "./instruction.js";
import { gatherCandidates, candidateList, type Candidate } from "./candidates.js";
import { applyEdits, ApplyError } from "./apply.js";

const MODEL = "claude-opus-4-8";

const SYSTEM = `You are a surgical front-end code fixer. You are given one selected UI element (its \
rendered HTML, classes, matched CSS rules, and — when available — its source file), plus the full \
contents of the candidate source files, and a plain-language change request.

Return ONLY the minimal set of exact string replacements that implement the request. Rules:
- Prefer editing the rule or classes already styling the element.
- Match the project's existing idiom: Tailwind utility classes, CSS modules, or the component's \
own CSS. Don't invent a new styling system, and use existing theme tokens where present.
- Each old_string must be copied character-for-character (exact whitespace) and be UNIQUE in its file.
- Make the smallest edit that works; don't reformat unrelated code.
- file must be one of the candidate files provided.`;

const EDIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    edits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          file: { type: "string" },
          old_string: { type: "string" },
          new_string: { type: "string" },
          reason: { type: "string" },
        },
        required: ["file", "old_string", "new_string"],
      },
    },
    summary: { type: "string" },
  },
  required: ["edits", "summary"],
} as const;

interface EditResponse {
  edits: Edit[];
  summary: string;
}

export function anthropicAvailable(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export async function runAnthropic(req: FixRequest, sourceRoot: string): Promise<FixResult> {
  const searched = !req.anchor.file;
  const client = new Anthropic();
  const candidates = await gatherCandidates(sourceRoot, req.anchor);

  if (candidates.length === 0) {
    return fail("Couldn't find any source files to edit for that selection.", searched);
  }

  try {
    let result = await ask(client, req, candidates);
    try {
      const changed = await applyEdits(sourceRoot, result.edits);
      return { ok: true, backend: "anthropic", summary: result.summary, changedFiles: changed, searched };
    } catch (err) {
      if (!(err instanceof ApplyError)) throw err;
      // One repair round: tell Claude the match failed and ask again.
      result = await ask(client, req, candidates, err.message);
      const changed = await applyEdits(sourceRoot, result.edits);
      return { ok: true, backend: "anthropic", summary: result.summary, changedFiles: changed, searched };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return fail(message, searched);
  }
}

async function ask(
  client: Anthropic,
  req: FixRequest,
  candidates: Candidate[],
  repairNote?: string,
): Promise<EditResponse> {
  const filesBlock = candidates
    .map((c) => `--- FILE: ${c.path} ---\n${c.contents}`)
    .join("\n\n");

  const userText =
    buildInstruction(req.prompt, req.anchor) +
    `\n\nCandidate files (${candidateList(candidates)}):\n\n${filesBlock}` +
    (repairNote ? `\n\nYour previous edit failed to apply: ${repairNote}\nRe-emit a corrected, uniquely-matching old_string.` : "");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 4096,
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: EDIT_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: userText }],
  });

  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") throw new Error("Claude returned no edits.");
  return JSON.parse(text.text) as EditResponse;
}

function fail(message: string, searched: boolean): FixResult {
  return { ok: false, backend: "anthropic", summary: "", changedFiles: [], searched, error: message };
}

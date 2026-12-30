#!/usr/bin/env node
// Zero-dependency validator for docthin skills, manifests, invocation parity, call DAG, hooks, and agents.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectFiles, hashTree, realOrResolved } from './sync-repo-docs.mjs';

const REQUIRED_SECTIONS = ['Goal', 'Workflow', 'Rules', 'Verification'];
const BUNDLED_EXTERNAL_SKILLS = new Set(['repo-docs-intelligence-bootstrap']);
const WHEN_WINDOW = 150;
const WHEN_CUE = /(?:\buse (?:it |them )?(?:when|whenever|before|after|right after|for)|^(?:when|whenever|before|after)|\b(?:when|whenever|before))(?:[\s,]+[^\s,.;:]+){2}(?=[\s,.;:])/i;

export function parseFrontmatter(text) {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-z0-9-]+):\s*(.*)$/i);
    if (!kv) continue;
    let val = kv[2].trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    fm[kv[1]] = val;
  }
  return { fm, body: m[2] };
}

export function checkRepo(root = process.cwd()) {
  const problems = [];
  const fail = (file, msg) => problems.push(`${file}: ${msg}`);

  function listSkills() {
    const skillsDir = join(root, 'skills');
    if (!existsSync(skillsDir)) return [];
    const out = [];
    for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const rel = posix.join('skills', entry.name);
      const md = join(root, rel, 'SKILL.md');
      if (existsSync(md)) {
        out.push({ name: entry.name, rel, md, bundledExternal: BUNDLED_EXTERNAL_SKILLS.has(entry.name) });
      } else {
        fail(rel, 'skill directory missing SKILL.md (nested perspective folders are no longer used)');
      }
    }
    return out.sort((a, b) => a.rel.localeCompare(b.rel));
  }

  const skills = listSkills();
  if (skills.length === 0) fail('skills/', 'no skills found');

  const laneByName = new Map();
  const bodiesByName = new Map();

  for (const s of skills) {
    const mdRel = `${s.rel}/SKILL.md`;
    const text = readFileSync(s.md, 'utf8');
    const parsed = parseFrontmatter(text);
    if (!parsed) {
      fail(mdRel, 'missing or invalid YAML frontmatter');
      continue;
    }
    const { fm, body } = parsed;
    if (fm.name !== s.name) fail(mdRel, `frontmatter name "${fm.name}" does not match directory "${s.name}"`);
    if (!fm.description) fail(mdRel, 'missing description');

    const userOnly = fm['disable-model-invocation'] === 'true';
    laneByName.set(s.name, userOnly);
    bodiesByName.set(s.name, { mdRel, body });

    if (s.bundledExternal) {
      // Validate DocTology bundled skill runtime assets without altering upstream prose structure.
      for (const reqFile of [
        'scripts/repo_docs.py',
        'scripts/bootstrap_repo_docs.py',
        'scripts/validate_repo_docs_intelligence.py',
        'UPSTREAM.json',
      ]) {
        if (!existsSync(join(root, s.rel, reqFile))) {
          fail(s.rel, `bundled skill missing required file "${reqFile}"`);
        }
      }
      const upstreamPath = join(root, s.rel, 'UPSTREAM.json');
      if (existsSync(upstreamPath)) {
        try {
          const meta = JSON.parse(readFileSync(upstreamPath, 'utf8'));
          if (!meta.repository || !meta.tree_sha256 || !meta.file_count) {
            fail(`${s.rel}/UPSTREAM.json`, 'missing required sync metadata (repository, tree_sha256, file_count)');
          } else {
            const actualFiles = collectFiles(join(root, s.rel));
            const actualHash = hashTree(actualFiles);
            if (actualFiles.length !== meta.file_count) {
              fail(
                `${s.rel}/UPSTREAM.json`,
                `file_count mismatch: recorded ${meta.file_count}, actual ${actualFiles.length}`
              );
            }
            if (actualHash !== meta.tree_sha256) {
              fail(
                `${s.rel}/UPSTREAM.json`,
                `tree_sha256 mismatch: recorded ${meta.tree_sha256.slice(0, 12)}, actual ${actualHash.slice(0, 12)} (re-run npm run sync:repo-docs)`
              );
            }
          }
        } catch (err) {
          fail(`${s.rel}/UPSTREAM.json`, `invalid JSON: ${err.message}`);
        }
      }
      continue;
    }

    if (fm.description && fm.description.length > 800) {
      fail(mdRel, `description too long (${fm.description.length} > 800)`);
    }
    if (text.includes('\u2014')) fail(mdRel, 'contains em dash (U+2014)');

    if (!userOnly && fm.description) {
      const head = fm.description.slice(0, WHEN_WINDOW) + (fm.description.length > WHEN_WINDOW ? '' : ' ');
      if (!WHEN_CUE.test(head)) fail(mdRel, `model-invoked description missing trigger cue within first ${WHEN_WINDOW} chars`);
    }

    for (const sec of REQUIRED_SECTIONS) {
      if (!new RegExp(`^## ${sec}$`, 'm').test(body)) fail(mdRel, `missing "## ${sec}" section`);
    }

    const openaiRel = `${s.rel}/agents/openai.yaml`;
    const openaiPath = join(root, openaiRel);
    if (!existsSync(openaiPath)) {
      fail(openaiRel, 'missing Codex agents/openai.yaml');
    } else {
      const yml = readFileSync(openaiPath, 'utf8').replace(/\r\n/g, '\n');
      const yamlUserOnly = /allow_implicit_invocation:\s*false/.test(yml);
      if (yamlUserOnly !== userOnly) {
        fail(openaiRel, 'allow_implicit_invocation does not match disable-model-invocation in SKILL.md');
      }
    }
  }

  // Check Skill tool calls and DAG acyclicity
  const edges = new Map();
  const CALL_RE = /(?:\bcall(?:s|ing|ed)? the Skill tool|\bSkill tool calls?)\b[^.]*/gi;
  for (const [name, { mdRel, body }] of bodiesByName.entries()) {
    const targets = [];
    for (const m of body.matchAll(CALL_RE)) {
      for (const [, target] of m[0].matchAll(/"([a-z0-9-]+)"/g)) {
        if (!laneByName.has(target)) {
          fail(mdRel, `calls Skill tool with "${target}", which is not in docthin`);
        } else if (laneByName.get(target)) {
          fail(mdRel, `calls Skill tool with user-invoked skill "${target}"`);
        } else {
          targets.push(target);
        }
      }
    }
    edges.set(name, targets);
  }

  const visiting = new Set();
  const visited = new Set();
  function dfs(node, trail) {
    if (visiting.has(node)) {
      fail('skills/', `cycle detected: ${[...trail, node].join(' -> ')}`);
      return;
    }
    if (visited.has(node)) return;
    visiting.add(node);
    for (const next of edges.get(node) || []) dfs(next, [...trail, node]);
    visiting.delete(node);
    visited.add(node);
  }
  for (const name of edges.keys()) dfs(name, []);

  // Check manifest parity
  const expectedSet = new Set(skills.map((s) => `./${s.rel}`));
  for (const manifestRel of ['.claude-plugin/plugin.json', '.cursor-plugin/plugin.json']) {
    const p = join(root, manifestRel);
    if (!existsSync(p)) {
      fail(manifestRel, 'missing manifest');
      continue;
    }
    const data = JSON.parse(readFileSync(p, 'utf8'));
    const listed = new Set(data.skills || []);
    for (const e of expectedSet) if (!listed.has(e)) fail(manifestRel, `missing skill "${e}"`);
    for (const l of listed) if (!expectedSet.has(l)) fail(manifestRel, `unknown skill "${l}"`);
  }

  // Check Claude Code plugin hooks & agents
  const hooksPath = join(root, 'hooks/hooks.json');
  if (existsSync(hooksPath)) {
    try {
      const hooksData = JSON.parse(readFileSync(hooksPath, 'utf8'));
      if (!hooksData || typeof hooksData.hooks !== 'object' || Array.isArray(hooksData.hooks)) {
        fail('hooks/hooks.json', 'must wrap event map in top-level "hooks" object');
      } else {
        for (const [eventName, groups] of Object.entries(hooksData.hooks)) {
          if (!Array.isArray(groups)) {
            fail('hooks/hooks.json', `event "${eventName}" must map to an array`);
            continue;
          }
          for (const group of groups) {
            for (const h of group.hooks || []) {
              if (h.timeout !== undefined && (typeof h.timeout !== 'number' || !Number.isFinite(h.timeout) || h.timeout <= 0)) {
                fail('hooks/hooks.json', `event "${eventName}" hook has invalid timeout: ${h.timeout}`);
              }
              if (typeof h.command === 'string') {
                if (!h.command.includes('${CLAUDE_PLUGIN_ROOT}/hooks/run.mjs')) {
                  fail('hooks/hooks.json', `event "${eventName}" hook must invoke via "\${CLAUDE_PLUGIN_ROOT}/hooks/run.mjs"`);
                }
                for (const m of h.command.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([^\s"']+)/g)) {
                  if (!existsSync(join(root, m[1]))) {
                    fail('hooks/hooks.json', `referenced script "${m[1]}" does not exist`);
                  }
                }
              }
            }
          }
        }
      }
    } catch (err) {
      fail('hooks/hooks.json', `invalid JSON: ${err.message}`);
    }
  }

  const agentsDir = join(root, 'agents');
  if (existsSync(agentsDir)) {
    for (const entry of readdirSync(agentsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const rel = posix.join('agents', entry.name);
      const parsed = parseFrontmatter(readFileSync(join(root, rel), 'utf8'));
      if (!parsed || !parsed.fm.name || !parsed.fm.description) {
        fail(rel, 'agent markdown must have YAML frontmatter with name and description');
        continue;
      }
      if (entry.name === 'repo-docs-reviewer.md') {
        const disallowed = new Set(
          String(parsed.fm.disallowedTools || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean)
        );
        for (const reqTool of ['Edit', 'Write', 'NotebookEdit']) {
          if (!disallowed.has(reqTool)) {
            fail(rel, `read-only reviewer must block "${reqTool}" in disallowedTools`);
          }
        }
      }
    }
  }

  return { problems, skillCount: skills.length };
}

function main() {
  const { problems, skillCount } = checkRepo(process.cwd());
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    process.exit(1);
  }
  console.log(`docthin check ok: ${skillCount} skills, manifests synced, DAG acyclic.`);
}

if (process.argv[1] && realOrResolved(process.argv[1]) === realOrResolved(fileURLToPath(import.meta.url))) {
  main();
}

/**
 * Scope gate for per-cat git identity injection (W1: cats are Agents with identity).
 *
 * Background: the invocation runtime injects GIT_AUTHOR_NAME / GIT_COMMITTER_NAME into
 * every provider subprocess. That is correct while working inside `clowder-ai` itself, but
 * the same env leaks cat names into external projects, contradicting the project-boundary
 * rule (cat markers only inside clowder-ai; other projects use their own git identity).
 *
 * The gate is repository-name based: only inject when the working directory belongs to a
 * repository whose name appears in the configured allowlist. Worktrees resolve through
 * `git rev-parse --git-common-dir`, so a clowder-ai worktree still counts as `clowder-ai`
 * while an external worktree keeps its own repository name.
 */
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

/** Repositories that receive the per-cat git identity by default. */
export const DEFAULT_CAT_GIT_IDENTITY_REPOSITORIES: readonly string[] = ['clowder-ai'];

/** Env knob: comma-separated repository names; empty/unset falls back to the default. */
export const CAT_GIT_IDENTITY_REPOS_ENV = 'CAT_CAFE_GIT_IDENTITY_REPOS';

/**
 * Parse the comma-separated allowlist. Names are case-insensitive; blank segments are
 * ignored; an empty result falls back to {@link DEFAULT_CAT_GIT_IDENTITY_REPOSITORIES}.
 */
export function parseCatGitIdentityRepositories(raw: string | undefined): string[] {
  const parsed = (raw ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length > 0);
  return parsed.length > 0 ? Array.from(new Set(parsed)) : [...DEFAULT_CAT_GIT_IDENTITY_REPOSITORIES];
}

const repositoryNameCache = new Map<string, string | null>();

/**
 * Resolve the repository name that a directory belongs to, or null when it is not a git
 * repository. Uses `--git-common-dir` so linked worktrees report the main repository name.
 */
export function resolveRepositoryName(directory: string): string | null {
  const cwd = resolve(directory);
  const cached = repositoryNameCache.get(cwd);
  if (cached !== undefined) return cached;

  let name: string | null = null;
  try {
    const commonDir = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd,
      encoding: 'utf-8',
      timeout: 5000,
    }).trim();
    if (commonDir.length > 0) {
      const resolvedCommonDir = realpathSync(resolve(cwd, commonDir));
      name = basename(dirname(resolvedCommonDir)) || null;
    }
  } catch {
    name = null;
  }
  repositoryNameCache.set(cwd, name);
  return name;
}

/**
 * Decide whether this invocation may inject the per-cat git identity.
 *
 * When the thread has no project workspace the provider runs in the host process cwd, so
 * that directory is used for the repository-name check.
 */
export function shouldInjectCatGitIdentity(input: { workingDirectory?: string; rawRepositoryList?: string }): boolean {
  const allowlist = parseCatGitIdentityRepositories(input.rawRepositoryList ?? process.env[CAT_GIT_IDENTITY_REPOS_ENV]);
  const repository = resolveRepositoryName(input.workingDirectory ?? process.cwd());
  return repository !== null && allowlist.includes(repository.toLowerCase());
}

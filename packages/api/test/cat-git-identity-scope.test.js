import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const {
  DEFAULT_CAT_GIT_IDENTITY_REPOSITORIES,
  parseCatGitIdentityRepositories,
  resolveRepositoryName,
  shouldInjectCatGitIdentity,
} = await import('../dist/config/cat-git-identity-scope.js');

function initRepo(repoPath) {
  execFileSync('git', ['init', repoPath], { stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: repoPath });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repoPath });
  writeFileSync(join(repoPath, 'README.md'), '# test');
  execFileSync('git', ['add', '.'], { cwd: repoPath });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repoPath });
}

describe('cat-git-identity-scope', () => {
  let base;
  let clowderRepo;
  let clowderWorktree;
  let externalRepo;
  let nonGitDir;

  before(() => {
    base = mkdtempSync(join(tmpdir(), 'cat-git-scope-'));
    clowderRepo = join(base, 'clowder-ai');
    clowderWorktree = join(base, 'clowder-ai-wt');
    externalRepo = join(base, 'video-ai');
    nonGitDir = join(base, 'not-a-repo');
    initRepo(clowderRepo);
    execFileSync('git', ['worktree', 'add', clowderWorktree, '-b', 'wt-branch'], { cwd: clowderRepo });
    initRepo(externalRepo);
    mkdirSync(nonGitDir, { recursive: true });
  });

  after(() => {
    try {
      execFileSync('git', ['worktree', 'remove', clowderWorktree, '--force'], { cwd: clowderRepo });
    } catch {
      /* ignore */
    }
    rmSync(base, { recursive: true, force: true });
  });

  describe('parseCatGitIdentityRepositories', () => {
    it('defaults to clowder-ai when unset or empty', () => {
      assert.deepEqual(parseCatGitIdentityRepositories(undefined), [...DEFAULT_CAT_GIT_IDENTITY_REPOSITORIES]);
      assert.deepEqual(parseCatGitIdentityRepositories(''), ['clowder-ai']);
      assert.deepEqual(parseCatGitIdentityRepositories(' , , '), ['clowder-ai']);
    });

    it('parses a comma-separated list case-insensitively and de-duplicates', () => {
      assert.deepEqual(parseCatGitIdentityRepositories(' clowder-ai , Video-AI , '), ['clowder-ai', 'video-ai']);
      assert.deepEqual(parseCatGitIdentityRepositories('clowder-ai,clowder-ai'), ['clowder-ai']);
    });
  });

  describe('resolveRepositoryName', () => {
    it('resolves the main repository name', () => {
      assert.equal(resolveRepositoryName(clowderRepo), 'clowder-ai');
      assert.equal(resolveRepositoryName(externalRepo), 'video-ai');
    });

    it('resolves a linked worktree to its main repository name', () => {
      assert.equal(resolveRepositoryName(clowderWorktree), 'clowder-ai');
    });

    it('returns null for a non-git directory', () => {
      assert.equal(resolveRepositoryName(nonGitDir), null);
    });
  });

  describe('shouldInjectCatGitIdentity', () => {
    it('injects inside clowder-ai and its worktrees by default', () => {
      assert.equal(shouldInjectCatGitIdentity({ workingDirectory: clowderRepo, rawRepositoryList: '' }), true);
      assert.equal(shouldInjectCatGitIdentity({ workingDirectory: clowderWorktree, rawRepositoryList: '' }), true);
    });

    it('does not inject inside an external repository or a non-git directory', () => {
      assert.equal(shouldInjectCatGitIdentity({ workingDirectory: externalRepo, rawRepositoryList: '' }), false);
      assert.equal(shouldInjectCatGitIdentity({ workingDirectory: nonGitDir, rawRepositoryList: '' }), false);
    });

    it('honours the configured repository allowlist', () => {
      assert.equal(
        shouldInjectCatGitIdentity({ workingDirectory: externalRepo, rawRepositoryList: 'clowder-ai, video-ai' }),
        true,
      );
      assert.equal(shouldInjectCatGitIdentity({ workingDirectory: clowderRepo, rawRepositoryList: 'video-ai' }), false);
    });
  });
});

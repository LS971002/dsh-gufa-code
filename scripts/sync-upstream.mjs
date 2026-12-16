#!/usr/bin/env node
/**
 * 同步上游官方仓库到本 fork：
 *   1. 要求工作区干净；
 *   2. fetch upstream；
 *   3. 本地 main 快进到 upstream/main，并推送到 origin/main；
 *   4. 切到 custom 合并 main；无冲突时推送 origin/custom。
 *
 * 设计原则：只做快进和普通合并，永不 force push、永不覆盖个人改动。
 * 如果 custom 合并冲突，脚本停在 custom，用户解决冲突后提交并推送即可。
 *
 * 用法：
 *   npm run sync:upstream
 *   npm run sync:upstream -- --no-push
 *   npm run sync:upstream -- --branch custom
 */
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const noPush = argv.includes('--no-push')

function option(name, fallback) {
  const index = argv.indexOf(name)
  if (index === -1) return fallback
  const value = argv[index + 1]
  return typeof value === 'string' && value !== '' && !value.startsWith('--') ? value : fallback
}

const customBranch = option('--branch', 'custom')

function log(message) {
  console.log(`[sync] ${message}`)
}

function fail(message) {
  console.error(`[sync] ${message}`)
  process.exit(1)
}

/** @returns {{ ok: boolean, output: string }} */
function git(args, { capture = false, allowFailure = false } = {}) {
  try {
    const output = execFileSync('git', args, {
      cwd: repoRoot,
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
      encoding: 'utf8',
    })
    return { ok: true, output: capture ? String(output).trim() : '' }
  } catch (error) {
    if (allowFailure) {
      const stdout = error !== null && error !== undefined && typeof error.stdout === 'string' ? error.stdout : ''
      return { ok: false, output: stdout.trim() }
    }
    console.error(`[sync] 命令失败：git ${args.join(' ')}`)
    process.exit(1)
  }
}

function currentBranch() {
  const result = git(['branch', '--show-current'], { capture: true, allowFailure: true })
  return result.ok ? result.output : ''
}

function refExists(ref) {
  return git(['show-ref', '--verify', '--quiet', ref], { capture: true, allowFailure: true }).ok
}

function remoteExists(name) {
  return git(['remote', 'get-url', name], { capture: true, allowFailure: true }).ok
}

function main() {
  const topLevel = git(['rev-parse', '--show-toplevel'], { capture: true, allowFailure: true })
  if (!topLevel.ok) fail('当前目录不是 Git 仓库。')

  const status = git(['status', '--porcelain'], { capture: true })
  if (status.output !== '') {
    fail('工作区有未提交改动。请先 commit 或 stash，再运行同步；脚本不会丢弃你的修改。')
  }

  const startingBranch = currentBranch()
  const startingHead = git(['rev-parse', '--short', 'HEAD'], { capture: true }).output

  if (!refExists('refs/heads/main')) fail('找不到本地 main 分支。')
  if (!refExists(`refs/heads/${customBranch}`)) {
    fail(`找不到本地 ${customBranch} 分支。请先创建个人分支，或检查 --branch 参数。`)
  }
  if (!remoteExists('upstream')) {
    fail('缺少 upstream 远端。请先执行：git remote add upstream https://github.com/liujiangnanchenjbguo/dsh-gufa-code.git')
  }
  if (!noPush && !remoteExists('origin')) fail('缺少 origin 远端。')

  log(`当前分支：${startingBranch === '' ? '(detached)' : startingBranch} @ ${startingHead}`)
  log('拉取上游（upstream）...')
  const fetched = git(['fetch', 'upstream', '--prune'], { allowFailure: true })
  if (!fetched.ok) fail('拉取 upstream 失败。请检查网络或 Git 凭据；没有修改任何分支。')

  if (!refExists('refs/remotes/upstream/main')) fail('upstream/main 不存在，无法同步。')

  /* 关键安全检查：main 必须能快进到 upstream/main。
     main 若包含个人提交或与上游分叉，脚本不会强推覆盖。 */
  const canFastForward = git(['merge-base', '--is-ancestor', 'main', 'upstream/main'], {
    capture: true,
    allowFailure: true,
  }).ok
  if (!canFastForward) {
    fail(
      '本地 main 不能快进到 upstream/main（main 可能包含个人提交或与上游分叉）。\n' +
      '        本脚本不会强制覆盖。请先把 main 上独有的提交保存到 custom，' +
      '再执行：git branch -f main upstream/main',
    )
  }

  log('更新 main（只快进，不产生本地提交）...')
  git(['switch', 'main'])
  const mergedMain = git(['merge', '--ff-only', 'upstream/main'], { allowFailure: true })
  if (!mergedMain.ok) {
    fail('main 无法快进到 upstream/main；没有推送或覆盖任何远端分支。')
  }
  const mainSha = git(['rev-parse', '--short', 'main'], { capture: true }).output
  log(`main 现在位于 ${mainSha}`)

  if (!noPush) {
    log('推送 origin/main...')
    const pushedMain = git(['push', 'origin', 'refs/heads/main:refs/heads/main'], { allowFailure: true })
    if (!pushedMain.ok) {
      const back = git(['switch', customBranch], { capture: true, allowFailure: true })
      if (!back.ok) log('提示：未能自动切回 custom，请手动检查当前分支。')
      fail('推送 origin/main 失败（通常是被远端拒绝或网络问题）。没有强推；' +
        ' 本地 main 已更新，修复问题后重新运行本脚本即可。')
    }
  } else {
    log('已指定 --no-push：跳过推送 origin/main。')
  }

  log(`切换到 ${customBranch} 并合并 main...`)
  git(['switch', customBranch])
  const mergedCustom = git(['merge', '--no-edit', 'main'], { allowFailure: true })
  if (!mergedCustom.ok) {
    console.error('')
    console.error(`[sync] ${customBranch} 合并 main 时遇到冲突或失败。`)
    console.error('[sync] 请只在 custom 分支解决冲突，main 不包含任何个人改动：')
    console.error('        git status')
    console.error('        # 编辑冲突文件，解决后：')
    console.error('        git add <冲突文件>')
    console.error('        git commit')
    console.error(`        git push origin ${customBranch}`)
    console.error('[sync] 解决并提交后，再次运行 npm run sync:upstream 验证。')
    process.exit(1)
  }

  if (!noPush) {
    log(`推送 origin/${customBranch}...`)
    const pushedCustom = git(['push', 'origin', `refs/heads/${customBranch}:refs/heads/${customBranch}`], { allowFailure: true })
    if (!pushedCustom.ok) {
      fail(`推送 origin/${customBranch} 失败。本地合并已完成；修复 Git 凭据/网络后执行：git push origin ${customBranch}`)
    }
  } else {
    log(`已指定 --no-push：跳过推送 origin/${customBranch}。`)
  }

  if (startingBranch !== '' && startingBranch !== 'main' && startingBranch !== customBranch) {
    const back = git(['switch', startingBranch], { capture: true, allowFailure: true })
    if (back.ok) log(`已切回原分支 ${startingBranch}；注意其他分支需要自行合并 main/${customBranch}。`)
  }

  log(`完成：main = upstream/main @ ${mainSha}，${customBranch} 已包含上游新提交。`)
  if (!noPush) log(`远端已同步：origin/main、origin/${customBranch}。`)
}

main()

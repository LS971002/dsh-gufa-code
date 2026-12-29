/**
 * 58c-changed-files：把 DSH 右侧会话里的“已编辑 / 查看改动”卡片接入古法编辑器。
 *
 * DSH 0.4 的 ChangedFiles 卡片（[data-changed-files]）：
 * - 单文件卡片的头部按钮，以及多文件卡片里的每个文件行，都用 aria-describedby
 *   指向一个隐藏 span，里面是改动的绝对路径；
 * - 多文件卡片的头部按钮没有文件路径，它代表整组改动；
 * - 超过 4 个文件时列表会折叠，折叠按钮带 aria-expanded，点击后才会渲染全部行。
 *
 * 因此在古法编程右侧停靠的会话里，点击单文件按钮 / 文件行只打开对应文件；
 * 点击多文件卡片头部会先（必要时临时展开）收集全部路径，再把它们各开一个编辑标签。
 */
const GUFA_CHANGED_FILES_CARD = '[data-changed-files]'
const GUFA_CHANGED_FILES_DOCK = '[data-gufa-dock]'

/** 绝对路径规范化：统一斜杠并去掉末尾分隔符；盘符根（C:/）会留下 C:，比较时再补 /。 */
function gufaChangedNormalizePath(value) {
  let path = String(value ?? '').replace(/\\/g, '/')
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path
}

function gufaChangedIsWindowsPath(value) {
  return /^[A-Za-z]:(?:\/|$)/.test(value) || value.startsWith('//')
}

/**
 * 把官方改动卡片给出的绝对路径转换到古法项目根下的 POSIX 相对路径。
 * 项目外、空路径或试图用 .. 逃出项目根的路径返回空串。
 * @param {string} root 当前古法项目根
 * @param {string} filePath 官方 changes 卡片中的绝对路径
 * @returns {string}
 */
function gufaChangedProjectRelativePath(root, filePath) {
  const rootPath = gufaChangedNormalizePath(root)
  const file = gufaChangedNormalizePath(filePath)
  if (rootPath === '' || file === '') return ''
  const windows = gufaChangedIsWindowsPath(rootPath) || gufaChangedIsWindowsPath(file)
  const fold = (value) => (windows ? value.toLowerCase() : value)
  const rootKey = fold(rootPath)
  const fileKey = fold(file)
  if (fileKey === rootKey) return ''
  const prefix = rootKey.endsWith('/') ? rootKey : `${rootKey}/`
  if (!fileKey.startsWith(prefix)) return ''
  const rest = file.slice(prefix.length)
  const segments = []
  for (const segment of rest.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length === 0) return ''
      segments.pop()
      continue
    }
    segments.push(segment)
  }
  return segments.join('/')
}

function gufaChangedFindPathElement(card, id) {
  const owner = card !== null && card !== undefined ? card.ownerDocument : undefined
  if (owner !== null && owner !== undefined && typeof owner.getElementById === 'function') return owner.getElementById(id)
  if (typeof document !== 'undefined' && typeof document.getElementById === 'function') return document.getElementById(id)
  return null
}

/** 读取一个文件按钮的 aria-describedby 所指向的隐藏绝对路径。 */
function gufaChangedButtonPaths(button, card) {
  const text = button !== null && button !== undefined && typeof button.getAttribute === 'function'
    ? String(button.getAttribute('aria-describedby') ?? '')
    : ''
  if (text === '') return []
  const result = []
  for (const id of text.split(/\s+/)) {
    if (id === '') continue
    const node = gufaChangedFindPathElement(card, id)
    const path = String(node?.textContent ?? '').trim()
    if (path !== '' && !result.includes(path)) result.push(path)
  }
  return result
}

/**
 * 收集卡片当前 DOM 中所有文件按钮的绝对路径（按文件行顺序去重）。
 * 折叠状态时只包含当前渲染出来的行；需要完整列表请使用 collectAllPaths。
 */
function gufaChangedCollectPaths(card) {
  if (card === null || card === undefined || typeof card.querySelectorAll !== 'function') return []
  const result = []
  for (const button of Array.from(card.querySelectorAll('button[aria-describedby]'))) {
    for (const path of gufaChangedButtonPaths(button, card)) {
      if (!result.includes(path)) result.push(path)
    }
  }
  return result
}

function gufaChangedCardToggle(card) {
  if (card === null || card === undefined || typeof card.querySelector !== 'function') return null
  return card.querySelector('button[aria-expanded]')
}

function gufaChangedWaitFor(predicate, timeoutMs) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    const tick = () => {
      let done = false
      try {
        done = predicate() === true
      } catch {
        done = false
      }
      if (done || Date.now() >= deadline) {
        resolve(done)
        return
      }
      setTimeout(tick, 16)
    }
    tick()
  })
}

/**
 * 获取多文件卡片的完整路径列表；折叠时先临时展开，收集完再恢复折叠状态。
 * @returns {Promise<string[]>}
 */
async function gufaChangedCollectAllPaths(card) {
  const toggle = gufaChangedCardToggle(card)
  if (toggle === null || toggle.getAttribute('aria-expanded') !== 'false') return gufaChangedCollectPaths(card)
  const before = gufaChangedCollectPaths(card).length
  toggle.click()
  await gufaChangedWaitFor(() => {
    const next = gufaChangedCardToggle(card)
    return next !== null
      && next.getAttribute('aria-expanded') === 'true'
      && gufaChangedCollectPaths(card).length > before
  }, 900)
  const paths = gufaChangedCollectPaths(card)
  const reopened = gufaChangedCardToggle(card)
  if (reopened !== null && reopened.isConnected !== false && reopened.getAttribute('aria-expanded') === 'true') {
    reopened.click()
  }
  return paths
}

G.__changedFiles = {
  projectRelativePath: gufaChangedProjectRelativePath,
  collectPaths: gufaChangedCollectPaths,
  collectAllPaths: gufaChangedCollectAllPaths,
}

/**
 * 把会话卡片给出的绝对路径转换到当前项目并批量打开编辑器标签。
 * 改动卡片与已生成/交付文件卡片共用此入口。
 * @param {string[]} paths 绝对路径
 * @param {{ kind?: 'changed' | 'presented' }} [options]
 * @returns {boolean} 是否发出了打开事件
 */
G.openGufaFilesFromAbsolutePaths = function openGufaFilesFromAbsolutePaths(paths, options) {
  if (!Array.isArray(paths) || paths.length === 0) return false
  const root = typeof G.projectRoot === 'string' ? G.projectRoot : ''
  if (root === '') return false
  const relativePaths = []
  let skipped = 0
  for (const path of paths) {
    const relative = gufaChangedProjectRelativePath(root, path)
    if (relative === '') {
      skipped += 1
      continue
    }
    if (!relativePaths.includes(relative)) relativePaths.push(relative)
  }
  const label = options !== null && options !== undefined && options.kind === 'presented' ? '已生成文件' : '改动文件'
  if (relativePaths.length === 0) {
    G.refToast(`${label}不在当前古法工作区内，无法在编辑器中打开`, 'err')
    return false
  }
  try {
    G.bus.emit('editor:open-files', { paths: relativePaths, active: relativePaths[0] })
  } catch {
    /* 事件失败不影响 DSH 自身功能 */
    return false
  }
  if (skipped > 0) G.refToast(`已打开 ${relativePaths.length} 个${label}，跳过 ${skipped} 个不在当前工作区的文件`, 'err')
  return true
}

/**
 * 安装改动卡片点击桥接：仅在古法编程 IDE 模式且卡片位于右侧停靠的官方会话时生效，
 * 不改变经典 DSH 模式与其它面板的默认点击行为。
 * @returns {() => void} 卸载器
 */
G.installChangedFilesOpen = function installChangedFilesOpen() {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => {}
  let disposed = false

  const openPaths = (paths) => G.openGufaFilesFromAbsolutePaths(paths, { kind: 'changed' })

  const onClick = (event) => {
    if (disposed || event.defaultPrevented) return
    try {
      if (G.mode === undefined || G.mode === null || typeof G.mode.get !== 'function' || G.mode.get() !== true) return
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest('button')
      if (button === null) return
      const card = button.closest(GUFA_CHANGED_FILES_CARD)
      if (card === null || card.closest(GUFA_CHANGED_FILES_DOCK) === null) return
      /* 展开/收起按钮交回 DSH 自己处理。 */
      if (button.hasAttribute('aria-expanded')) return
      if (typeof G.bus !== 'object' || G.bus === null || typeof G.bus.emit !== 'function') return
      const root = typeof G.projectRoot === 'string' ? G.projectRoot : ''
      if (root === '') return

      const specificPaths = gufaChangedButtonPaths(button, card)
      if (specificPaths.length > 0) {
        event.preventDefault()
        event.stopPropagation()
        openPaths(specificPaths)
        return
      }

      /* 多文件卡片的头部按钮：收集整组文件，必要时临时展开折叠列表。 */
      const toggle = gufaChangedCardToggle(card)
      event.preventDefault()
      event.stopPropagation()
      if (toggle !== null && toggle.getAttribute('aria-expanded') === 'false') {
        void gufaChangedCollectAllPaths(card).then((paths) => {
          if (!disposed) openPaths(paths)
        }).catch(() => {
          /* 卡片在展开过程中被重绘/卸载时忽略 */
        })
      } else {
        openPaths(gufaChangedCollectPaths(card))
      }
    } catch {
      /* 官方卡片结构变化时不影响 DSH 自身功能 */
    }
  }

  document.addEventListener('click', onClick, true)
  return () => {
    disposed = true
    document.removeEventListener('click', onClick, true)
  }
}

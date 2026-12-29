/**
 * 58d-presented-files：把 DSH 右侧会话里的已生成/交付文件卡片接入古法编辑器。
 *
 * DSH 0.4 的 PresentedFileCard（[data-presented-file]）：
 * - 整张卡片上覆盖一个直接子按钮，它的 title 是 resolveWorkspacePath(cwd, file.path)
 *   得到的绝对路径，点击原本会打开 DSH 侧边栏预览；
 * - 卡片右侧的操作按钮嵌在 .actions 容器里，是独立按钮，不应被接管；
 * - 交付文件超过 4 个时的“全部 N 个文件”折叠按钮也不属于单张文件卡。
 *
 * 因此在古法编程右侧停靠的会话里，点击文件卡片主按钮会在中间编辑器打开对应标签；
 * 二进制等文本编辑器无法展示的格式仍会创建标签，并在编辑区内提示不支持打开此格式。
 */
const GUFA_PRESENTED_FILE_CARD = '[data-presented-file]'
const GUFA_PRESENTED_FILES_DOCK = '[data-gufa-dock]'

/** 只有卡片直接子按钮才是整卡预览按钮；操作菜单按钮是它的兄弟节点。 */
function gufaPresentedIsPreviewButton(card, button) {
  return card !== null && card !== undefined
    && button !== null && button !== undefined
    && button.parentElement === card
}

/** 读取预览按钮 title 里的绝对路径（DSH 用 title 提供完整文件地址）。 */
function gufaPresentedPreviewPath(card, button) {
  if (!gufaPresentedIsPreviewButton(card, button) || typeof button.getAttribute !== 'function') return ''
  return String(button.getAttribute('title') ?? '').trim()
}

/** 读取一张已生成文件卡片的路径；结构不匹配时返回空串。 */
function gufaPresentedCardPath(card) {
  if (card === null || card === undefined || typeof card.querySelectorAll !== 'function') return ''
  for (const button of Array.from(card.querySelectorAll('button'))) {
    if (gufaPresentedIsPreviewButton(card, button)) return gufaPresentedPreviewPath(card, button)
  }
  return ''
}

/** 收集容器内所有已生成文件卡片的绝对路径（测试与诊断用）。 */
function gufaPresentedCollectPaths(root) {
  if (root === null || root === undefined || typeof root.querySelectorAll !== 'function') return []
  const result = []
  for (const card of Array.from(root.querySelectorAll(GUFA_PRESENTED_FILE_CARD))) {
    const path = gufaPresentedCardPath(card)
    if (path !== '' && !result.includes(path)) result.push(path)
  }
  return result
}

G.__presentedFiles = {
  previewPath: gufaPresentedPreviewPath,
  cardPath: gufaPresentedCardPath,
  collectPaths: gufaPresentedCollectPaths,
}

/**
 * 安装已生成/交付文件卡片点击桥接：仅在古法编程 IDE 模式且卡片位于右侧停靠的官方会话时生效。
 * @returns {() => void} 卸载器
 */
G.installPresentedFilesOpen = function installPresentedFilesOpen() {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => {}
  let disposed = false

  const onClick = (event) => {
    if (disposed || event.defaultPrevented) return
    try {
      if (G.mode === undefined || G.mode === null || typeof G.mode.get !== 'function' || G.mode.get() !== true) return
      const target = event.target
      if (!(target instanceof Element)) return
      const button = target.closest('button')
      if (button === null) return
      const card = button.closest(GUFA_PRESENTED_FILE_CARD)
      if (card === null || card.closest(GUFA_PRESENTED_FILES_DOCK) === null) return
      if (!gufaPresentedIsPreviewButton(card, button)) return
      const absolute = gufaPresentedPreviewPath(card, button)
      if (absolute === '') return
      if (typeof G.openGufaFilesFromAbsolutePaths !== 'function') return
      const root = typeof G.projectRoot === 'string' ? G.projectRoot : ''
      if (root === '') return

      event.preventDefault()
      event.stopPropagation()
      G.openGufaFilesFromAbsolutePaths([absolute], { kind: 'presented' })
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

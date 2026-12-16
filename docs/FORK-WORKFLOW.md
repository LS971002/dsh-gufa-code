# Fork 分支与上游同步说明

本仓库 fork 自：

https://github.com/liujiangnanchenjbguo/dsh-gufa-code

远端约定：

- `origin`：你自己的 Fork（`LS971002/dsh-gufa-code`），可以写；
- `upstream`：原作者的仓库，只读（本仓库已把它的 push URL 设为 `no_push`，防止误推送）；
- `main`：上游官方 `main` 的镜像，**不包含个人改动**；
- `custom`：你的长期开发分支，所有个人改动都在这里。

当前 Fork 的 `main` 只是上游的提交历史；你之前推到 `main` 的那次个人提交已经完整保存在
`origin/custom`，没有丢失。

## 日常开发

```sh
git switch custom
# 改代码、测试、提交
git push origin custom
```

`custom` 已设置为跟踪 `origin/custom`，所以后续直接 `git push` / `git pull` 即可。

## 同步原作者的新代码

推荐使用脚本：

```sh
git switch custom
npm run sync:upstream
```

脚本执行顺序：

1. 要求工作区干净（未提交改动会阻止同步，不会丢弃）；
2. `git fetch upstream`；
3. 本地 `main` 快进到 `upstream/main`（`--ff-only`，不产生个人提交）；
4. 把 `main` 推到 `origin/main`；
5. 切到 `custom` 并合并 `main`；
6. 合并成功后把 `custom` 推到 `origin/custom`。

如果只想本地同步、暂时不推送：

```sh
npm run sync:upstream -- --no-push
```

## 发生冲突时

脚本只会在 `custom` 上合并上游。冲突时它会停下并保持 `custom` 的合并状态：

```sh
git status
# 编辑所有冲突文件，保留需要的内容
git add <解决后的文件>
git commit
git push origin custom
```

`main` 不会包含冲突解决结果或个人改动；以后每次同步都继续重复上面的流程。

## 手动等价操作

如果不想运行脚本，可以依次执行：

```sh
git fetch upstream
git switch main
git merge --ff-only upstream/main
git push origin main
git switch custom
git merge --no-edit main
git push origin custom
```

任何一步失败都不要使用 `git reset --hard`、`git push --force` 或
`gh repo sync --force` 处理；先把失败信息保留下来，确认自己的提交仍在 `custom` 上。

## 关于 GitHub 网页的「Sync fork」

- GitHub 网页的 **Sync fork → Update branch** 用于把 Fork 分支和上游同步。上游和你的分支
  若都有改动并发生冲突，GitHub 会提示创建 Pull Request 解决，而不是直接覆盖你的个人提交；
- 但 `gh repo sync --force` 或 `git push --force` 可以强制覆盖目标分支，不要对含个人提交的分支使用；
- 按本仓库的分工，`main` 是纯上游镜像，网页上 sync `main` 是安全的；`custom` 上保留个人改动，
  不要用网页 sync 去覆盖 `custom`，统一用 `npm run sync:upstream` 把上游变更合并进来。

## 防误提交

本机 Git 仓库安装了本地 `pre-commit` / `pre-merge-commit` 钩子：当前分支是 `main` 时拒绝提交，
避免再次把个人修改直接留在上游镜像分支。确实需要临时在 `main` 提交时，可显式设置
`GUFA_ALLOW_MAIN_COMMIT=1`，但不推荐。

## 不小心在 main 上提交了怎么办

先确认个人提交还在：

```sh
git log --oneline --decorate -5 main
```

把它移到 `custom` 并从 `main` 移除：

```sh
git switch custom
git cherry-pick <个人提交的SHA>
git switch main
git reset --hard upstream/main
git push --force-with-lease origin main
git switch custom
```

执行前先确保没有别的未保存工作；如果你不确定，先运行 `git status` 和 `git branch -vv` 留记录。

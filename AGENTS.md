# 前端发布

本工作区的 Vue 前端推送到 `https://github.com/evilak49-create/claude-qt` 的 `main` 分支。每次前端修改完成后，运行 `npm run build` 和 `node --test business-rules.test.js`。验证通过后提交并推送本次修改，并核对远程分支的提交。

`Admin/`、本地环境变量、依赖目录和构建产物保存在本地工作区。提交范围为前端源码、资源、前端配置、测试及相关前端文档。

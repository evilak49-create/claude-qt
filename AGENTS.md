# 自动发布

每次完成本项目的代码改动后，验证通过即提交、推送并部署到线上。用户已授权按此流程发布，无需逐次确认。若当次明确要求仅在本地预览，则等用户要求发布再执行。

- Vue 前端推送到 `https://github.com/evilak49-create/claude-qt` 的 `main`。提交前运行 `npm run build` 和 `node --test business-rules.test.js`。
- Laravel / Filament 后端是 `Admin/` 下的独立仓库，推送到 `https://github.com/evilak49-create/claude-ht` 的 `main`。提交前运行后端测试。
- 核对远程提交后，按改动范围部署前端、后端或两者。发布完成后核对线上版本和受影响的页面或接口。

两个仓库各自提交对应源码、资源、配置、测试和文档。本地环境变量、凭据、依赖目录和构建产物保留在本地。

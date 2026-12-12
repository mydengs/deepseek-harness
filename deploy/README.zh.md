# 部署：启动令牌门控与固化

本目录把 DSH 生产部署所用特性固化到仓库（源码真值见
`packages/host/authentication-token`）：

1. **启动令牌固化**（commit `ee15f6c4`）：`DSH_LAUNCH_TOKEN` 环境变量或
   `$DSH_HOME/launch-token.txt` 固定令牌，重启不变；无令牌首启会自动生成并
   回写文件（0600，尽力持久化）。
2. **令牌门控访问 + 404 遮蔽**（nginx）：首次访问必须带 `?token=***
   已持认证 cookie 的浏览器可裸域名直访；其余一律无品牌 404。
3. **长效 cookie**：`cookieMaxAgeDays`（默认 30 天）经 profile 的
   `cordis.patch.yml` 配置。

## 1. 启动令牌固化

`processLaunchToken()` 解析顺序：

1. `DSH_LAUNCH_TOKEN` 环境变量（须为 43 位 base64url）
2. `$DSH_HOME/launch-token.txt`（默认 `~/.dsh/launch-token.txt`）
3. 都没有 → 生成新令牌并**回写文件**（0600，尽力而为）

即：无令牌首启会自动固化（令牌落盘、重启不变）。要固定指定令牌，写文件或
用环境变量。

> **npm 注意**：已发布的 `@deepseek-ai/dsh` 0.2.2-rc.5 早于 `ee15f6c4`
> （bundle 每次启动随机换令牌）。二选一：从 ≥ `ee15f6c4` 源码构建，或对
> 已发布 bundle 应用 `deploy/patch-tokenpin.js`：
>
> ```sh
> node deploy/patch-tokenpin.js \
>   <prefix>/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-connection/lib/index.js
> ```
>
> 幂等；留 `.bak.tokenpin` 备份；机群自愈脚本可在 npm 升级冲掉后自动重放。

## 2. 令牌门控访问（nginx 404 门控）

以 `deploy/nginx-dsh-gate.vhost.conf` 为模板（替换占位符）。实测语义：

| 请求 | cookie | token 参数 | 结果 |
|---|---|---|---|
| 裸域名 | 无 | 无 | 404（门控） |
| `/?token=<正确>` | 无 | 有 | 303 → 种 cookie → 200 |
| 裸域名 | 有 | 无 | 200（回访浏览器） |
| `/?token=<错误>` | 无 | 无 | 401 → 遮蔽为 404 |

门控不暴露 DSH 的存在：无 token/cookie → 素 404 页。`sub_filter` 遮蔽
HTML/JS/JSON 中的产品串（默认 `DeepSeek Harness` → `System Console`）。

依赖：`http_sub_module`；http 上下文需有 `$connection_upgrade` map；ACME
webroot 必须在可穿越路径（勿放 700 权限安装根内，否则 LE 探测 403）。

## 3. 长效 cookie

`$DSH_HOME/profiles/web/cordis.patch.yml` —— patch **整体替换**目标行 config，
必须重述 `trustedHosts`：

```yaml
- id: "connection"
  config:
    trustedHosts: !!js ctx.webStartup.trustedHosts
    cookieMaxAgeDays: 3650
```

（行 id `connection` 由 `dsh-web-app` bundle 定义，不是包名。）

## 4. 自愈清单

- 服务存活、端口监听（仅环回，外部经 nginx）
- nginx include 存在、`nginx -t` 通过
- `launch-token.txt` 存在（重生成 = 访问 URL 变更）
- bundle 内 token 钉补丁标记存在（npm 升级会冲掉）
- TLS 证书有效（>30 天）、ACME webroot 可穿越

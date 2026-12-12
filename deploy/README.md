# Deployment: launch-token gating & persistence

This folder codifies the production deployment features of DSH (source of
truth: `packages/host/authentication-token`):

1. **Launch-token persistence** (commit `ee15f6c4`): the launch token is pinned
   across restarts via `DSH_LAUNCH_TOKEN` env or `$DSH_HOME/launch-token.txt`
   (generated once, written back with mode 0600).
2. **Token-gated access with 404 masking** (nginx): a first visit must carry
   `?token=***`; browsers holding the auth cookie may use the bare domain.
   Everything else gets a brandless 404.
3. **Long-lived cookies**: `cookieMaxAgeDays` via the profile's
   `cordis.patch.yml` (default 30 days).

## 1. Launch-token persistence

`processLaunchToken()` resolution order:

1. `DSH_LAUNCH_TOKEN` environment variable (43-char base64url)
2. `$DSH_HOME/launch-token.txt` (default `~/.dsh/launch-token.txt`)
3. otherwise: generate a fresh token and **write it back** to the file
   (0600, best-effort)

A tokenless first start therefore self-pins: the generated token lands in the
file and survives restarts. To pin a chosen token, write it to the file or set
the env var.

> **npm note**: published `@deepseek-ai/dsh` 0.2.2-rc.5 predates `ee15f6c4`
> (its bundle regenerates the token on every start). Either build from source
> at `ee15f6c4` or newer, or apply `deploy/patch-tokenpin.js` to the published
> bundle:
>
> ```sh
> node deploy/patch-tokenpin.js \
>   <prefix>/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-connection/lib/index.js
> ```
>
> Idempotent; keeps a `.bak.tokenpin` backup; fleet self-heal re-applies it if
> an npm upgrade wipes it.

## 2. Token-gated access (nginx 404 gate)

Use `deploy/nginx-dsh-gate.vhost.conf` as a template (replace placeholders).
Verified semantics:

| request | cookie | token arg | result |
|---|---|---|---|
| bare domain | - | - | 404 (gate) |
| `/?token=<correct>` | - | yes | 303 -> cookie set -> 200 |
| bare domain | yes | - | 200 (returning browser) |
| `/?token=<wrong>` | - | no | 401 -> masked 404 |

The gate never reveals that DSH exists: without token/cookie it is a plain
404 page. `sub_filter` masks product strings in HTML/JS/JSON (default
`DeepSeek Harness` -> `System Console`).

Requirements: `http_sub_module`; `$connection_upgrade` map defined in the
http context; the ACME webroot must sit on a traversable path (NOT under a
700-perm install root, or LE probes get 403).

## 3. Long-lived cookies

`$DSH_HOME/profiles/web/cordis.patch.yml` — a patch REPLACES the targeted
row's whole config, so `trustedHosts` must be restated:

```yaml
- id: "connection"
  config:
    trustedHosts: !!js ctx.webStartup.trustedHosts
    cookieMaxAgeDays: 3650
```

(The row id `connection` is defined by the `dsh-web-app` bundle; it is NOT the
package name.)

## 4. Self-heal checklist

- service alive, port listening (loopback-only behind nginx)
- nginx include present, `nginx -t` passes
- `launch-token.txt` exists (regenerating changes the access URL)
- token-pin patch marker present in the bundle (npm upgrades wipe it)
- TLS cert valid (>30 days), ACME webroot traversable

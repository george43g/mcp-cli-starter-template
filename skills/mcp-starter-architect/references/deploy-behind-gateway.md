# Deploy behind mcp-gateway

For an agent whose MCP server must be reached from the internet, by a phone app, claude.ai or ChatGPT. A server that only runs on the user's own machine needs none of this: keep it on stdio.

mcp-gateway is a separate, private repo: one Cloudflare Worker in front of several MCP servers. Your server runs as a Cloudflare Container behind it, at `https://<gateway host>/<server>`. The gateway owns internet sign-in, hosting, deploys and rollback. You own the tools and the image. Agreed with mcp-gateway on 2026-12-26.

**Never add internet sign-in (OAuth) to the server itself.** The gateway does it once for every server.

## Not ready yet for a server built on mcp-kit

No server built from this template is hosted there today, and these gaps are why. Checked 2026-12-26 on the template's built server and source:

| The gateway needs | What the template does today | Tracked as |
|---|---|---|
| The server's own MCP auth off | `startHttpServer` won't start without a token. With one, it answers 401, because the gateway removes `Authorization` before forwarding | `http-auth-behind-gateway` |
| Requests from web clients to pass | A request with a foreign `Origin` gets 403, and the gateway passes `Origin` through. Set `MCP_HTTP_ALLOWED_ORIGINS` to the hostnames of the web clients you serve | the setting exists |
| NDJSON logs on the container's output | HTTP mode logs only to a file, which goes when the container does. `setStderrMirror(true)` copies lines to stderr, but as plain text | `http-auth-behind-gateway` |
| A linux/amd64 image | The template has no Dockerfile | `template-container-image` |

The items are in mcp-cli-starter-template's `docs/itemlog.rec`. Need to host a server? Ask `mcp-starter-template` on the bus first: that is what starts the work on both. Don't work around the token by putting one in the image, or by copying the transport into your app.

## What your server must do

- Ship a **linux/amd64** image. An Apple Silicon Mac builds arm64 unless you set the platform.
- Serve Streamable HTTP on `0.0.0.0`, one port, one fixed path. The template's defaults are port 8080 and `/mcp`; the bind address needs `MCP_HTTP_BIND=0.0.0.0`.
- Run with its own MCP auth off. That is safe only here: the container has no public address, and only the gateway can reach it. Never do it on a server with any other way in.
- Answer `GET /health` with 200, without calling the service your tools use. The kit's `/health` does this, and returns 503 when the process itself is unhealthy.
- Read upstream secrets from environment variables. Never bake one into the image.
- Log NDJSON to stdout or stderr, and never a secret's value.
- Expect to be stopped when idle. The first call after that is slow, and nothing on disk survives. Keep state in the upstream service.

## Getting it hosted

1. Check the server in its container locally: `/health` answers, and a client with no `Authorization` header can list and call tools.
2. Ask `mcp-gateway` on the bus to host it. Send the image source, port, MCP path, health path, and the **names** of the secrets it needs, never their values.
3. mcp-gateway adds the image (pinned by digest), the container, the route and the server's own bearer secret in its repo. Sign-in for the new address follows from the route.
4. mcp-gateway sets the secrets, deploys and verifies, with the user's go for that change. You don't deploy.

Its `skills/gateway-ops/SKILL.md` has the exact steps. They change there, so they are not copied here.

## How clients sign in

The gateway accepts two kinds of credential, each good for one server only:

| Client | Uses |
|---|---|
| Sends a fixed header, such as Grok Bot's connector | That server's bearer token |
| claude.ai, ChatGPT | OAuth. The user approves each client on the gateway's consent page |

On 2026-12-26 the OAuth side was live, but no real claude.ai or ChatGPT sign-in had been tried. mcp-gateway's `docs/clients.md` has the current state and the setup for each client.

## Health and rollback

- `https://<gateway host>/<server>/health` is open and is answered by your container.
- `/<server>/health/session` is optional: a scheduled check that the login to your upstream service still works. Ask for it when that login can expire, and name one cheap read-only tool that proves it.
- mcp-gateway rolls back, returning the Worker and, if it changed, the image. Rolling back an image had not been tried by 2026-12-26. Report a bad release to it; don't push a fix over the top.

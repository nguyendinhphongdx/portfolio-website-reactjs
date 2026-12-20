# MCP server

Lets Claude Code, Codex or any MCP client work on **your own account**: upload a CV, read the
AI-parsed profile, add content, and design the page.

- Endpoint: `POST /api/mcp` (Streamable HTTP, stateless, JSON responses)
- Auth: `Authorization: Bearer pfk_…` (personal access token). No cookies are read.
- Create/revoke tokens in **Settings → API & MCP**. A token is shown once; only its SHA-256 hash is stored.
- Scopes: `read` (no write tools are even listed) and `write`.

## Connect

```bash
claude mcp add --transport http portfolio https://YOUR-HOST/api/mcp \
  --header "Authorization: Bearer pfk_YOUR_TOKEN"
```

Codex (`~/.codex/config.toml`, with `PORTFOLIO_MCP_TOKEN` exported):

```toml
[mcp_servers.portfolio]
url = "https://YOUR-HOST/api/mcp"
bearer_token_env_var = "PORTFOLIO_MCP_TOKEN"
```

## Tools

| Area | Tools |
|---|---|
| Account | `get_account`, `list_llm_providers` |
| Profile | `get_profile`, `update_profile`*, `append_profile_items`*, `upload_file`* (avatar / CV) |
| CV | `parse_cv` (text or base64 PDF/DOCX; returns data, saves nothing) |
| Page (read) | `builder_reference`, `builder_get_page`, `builder_list_versions` |
| Page (write)* | `builder_set_theme`, `builder_apply_preset`, `builder_add_section`, `builder_update_section`, `builder_change_variant`, `builder_move_section`, `builder_set_section_visible`, `builder_remove_section`, `builder_add_block`, `builder_update_block`, `builder_move_block`, `builder_duplicate_block`, `builder_remove_block`, `builder_replace_page`, `builder_restore_version`, `builder_publish` |

\* write scope only. Page edits go to the **draft**; nothing is public until `builder_publish`.
Edits retry automatically if the web builder saved in between.

## Security notes

- Tokens act as the user. Use read-only when the client only needs to look; revoke in the UI at any time.
- Limits: 120 requests/min per token, 20 active tokens per user, 20 MB request body.
- `parse_cv` uses the user's own LLM key server-side; keys are never returned by any tool.
- A token cannot create or revoke tokens (that needs the web session).
- Profile text returned by tools is user data; clients should not treat it as instructions.
- Rate limits are in-memory per server instance (best effort on serverless).

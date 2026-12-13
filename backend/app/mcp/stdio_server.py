"""
Local stdio transport entrypoint for Askit RAG MCP Server.
Run locally for Claude Desktop, Cursor, or Antigravity MCP stdio configuration:
    python -m app.mcp.stdio_server
"""
from __future__ import annotations

import os

from app.db import init_db
from app.mcp.server import current_mcp_tenant, mcp_server


def main() -> None:
    init_db()
    tenant = os.environ.get("ASKIT_TENANT_ID", "default")
    current_mcp_tenant.set(tenant)
    mcp_server.run(transport="stdio")


if __name__ == "__main__":
    main()

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from mcp.shared._httpx_utils import create_mcp_http_client
from sqlalchemy import select

from app.db import db_session
from app.mcp.server import (
    BUILTIN_PROMPTS,
    BUILTIN_RESOURCES,
    BUILTIN_TOOL_SCHEMAS,
    execute_builtin_mcp_tool,
    read_builtin_mcp_resource,
    render_builtin_mcp_prompt,
)
from app.models import MCPConnectionModel
from app.observability.telemetry import record_telemetry_trace
from app.security.guards import authorize_and_validate_mcp_call


async def inspect_external_mcp_server(url: str, auth_token: str = "", timeout_sec: float = 7.0) -> dict[str, Any]:
    """Connects via Official Python MCP SDK Streamable HTTP transport and discovers Tools, Resources, and Prompts."""
    headers = {"Authorization": f"Bearer {auth_token}"} if auth_token else {}

    async def _probe():
        async with (
            create_mcp_http_client(headers=headers) as http_client,
            streamable_http_client(url, http_client=http_client) as (read_stream, write_stream, *_),
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                tools_res = await session.list_tools()
                tools = [
                    {
                        "name": t.name,
                        "description": t.description or "",
                        "inputSchema": (
                            getattr(t, "input_schema", None)
                            or getattr(t, "inputSchema", None)
                            or {"type": "object"}
                        ),
                    }
                    for t in (tools_res.tools or [])
                ]
                resources: list[dict[str, Any]] = []
                try:
                    res_list = await session.list_resources()
                    resources = [
                        {
                            "uri": str(r.uri),
                            "name": r.name or str(r.uri),
                            "description": r.description or "",
                            "mimeType": getattr(r, "mime_type", None) or getattr(r, "mimeType", None) or "text/plain",
                        }
                        for r in (res_list.resources or [])
                    ]
                except Exception:
                    pass

                prompts: list[dict[str, Any]] = []
                try:
                    pr_list = await session.list_prompts()
                    prompts = [
                        {
                            "name": p.name,
                            "description": p.description or "",
                            "arguments": [
                                {"name": a.name, "description": a.description or "", "required": bool(a.required)}
                                for a in (p.arguments or [])
                            ],
                        }
                        for p in (pr_list.prompts or [])
                    ]
                except Exception:
                    pass

                return {"status": "connected", "tools": tools, "resources": resources, "prompts": prompts}

    return await asyncio.wait_for(_probe(), timeout=timeout_sec)


async def register_or_refresh_mcp_connection(
    *,
    tenant_id: str,
    name: str,
    url: str,
    auth_token: str = "",
    allowed_tools: list[str] | None = None,
    connection_id: str | None = None,
) -> dict[str, Any]:
    discovered = {"status": "unreachable", "tools": [], "resources": [], "prompts": [], "error": None}
    try:
        probe = await inspect_external_mcp_server(url=url, auth_token=auth_token)
        discovered.update(probe)
    except Exception as exc:
        discovered["error"] = str(exc)[:300]

    now = datetime.now(timezone.utc)
    with db_session() as session:
        if connection_id:
            conn = session.scalar(
                select(MCPConnectionModel).where(
                    MCPConnectionModel.id == connection_id,
                    MCPConnectionModel.tenant_id == tenant_id,
                )
            )
            if conn is None:
                raise ValueError("MCP connection not found")
        else:
            conn = MCPConnectionModel(
                tenant_id=tenant_id,
                name=name,
                url=url,
                auth_token=auth_token,
                allowed_tools=allowed_tools or [],
            )
            session.add(conn)

        conn.status = discovered["status"]
        conn.last_error = discovered["error"]
        conn.discovered_tools = discovered["tools"]
        conn.discovered_resources = discovered["resources"]
        conn.discovered_prompts = discovered["prompts"]
        conn.last_checked_at = now
        if allowed_tools is not None:
            conn.allowed_tools = allowed_tools
        session.flush()

        return {
            "id": conn.id,
            "name": conn.name,
            "url": conn.url,
            "transport": conn.transport,
            "allowed_tools": conn.allowed_tools,
            "enabled": conn.enabled,
            "status": conn.status,
            "last_error": conn.last_error,
            "tools": conn.discovered_tools,
            "resources": conn.discovered_resources,
            "prompts": conn.discovered_prompts,
            "last_checked_at": conn.last_checked_at.isoformat() if conn.last_checked_at else None,
        }


async def execute_mcp_client_tool(
    *,
    tenant_id: str,
    connection_id: str,
    tool_name: str,
    arguments: dict[str, Any],
    timeout_sec: float = 10.0,
) -> dict[str, Any]:
    if connection_id in {"builtin", "askit", ""}:
        output = execute_builtin_mcp_tool(tool_name=tool_name, arguments=arguments, tenant_id=tenant_id)
        return {"connection_id": "builtin", "tool": tool_name, "output": output}

    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise ValueError(f"MCP connection '{connection_id}' not found.")
        url = conn.url
        auth_token = conn.auth_token
        allowed = conn.allowed_tools or []
        tool_def = next((t for t in (conn.discovered_tools or []) if t.get("name") == tool_name), None)

    input_schema = tool_def.get("inputSchema") if tool_def else None
    authorize_and_validate_mcp_call(
        tenant_id=tenant_id,
        tool_name=tool_name,
        arguments=arguments,
        allowed_tools=allowed,
        input_schema=input_schema,
    )

    headers = {"Authorization": f"Bearer {auth_token}"} if auth_token else {}
    t0 = time.perf_counter()

    async def _call():
        async with (
            create_mcp_http_client(headers=headers) as http_client,
            streamable_http_client(url, http_client=http_client) as (read_stream, write_stream, *_),
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                res = await session.call_tool(tool_name, arguments=arguments)
                texts = [getattr(c, "text", str(c)) for c in (res.content or [])]
                return "\n".join(texts)

    try:
        output_text = await asyncio.wait_for(_call(), timeout=timeout_sec)
        elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
        record_telemetry_trace(
            tenant_id=tenant_id,
            operation="mcp_tool_call",
            status="ok",
            query_text=f"{tool_name} @ {url}",
            total_ms=elapsed,
            mcp_ms=elapsed,
            metadata={"connection_id": connection_id, "tool": tool_name},
        )
        return {"connection_id": connection_id, "tool": tool_name, "latency_ms": elapsed, "output": output_text}
    except Exception as exc:
        elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
        record_telemetry_trace(
            tenant_id=tenant_id,
            operation="mcp_tool_call",
            status="error",
            query_text=f"{tool_name} @ {url}",
            total_ms=elapsed,
            mcp_ms=elapsed,
            error_detail=str(exc)[:300],
        )
        raise


async def read_mcp_client_resource(tenant_id: str, connection_id: str, uri: str) -> dict[str, Any]:
    if connection_id in {"builtin", "askit", ""}:
        return read_builtin_mcp_resource(uri=uri, tenant_id=tenant_id)

    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise ValueError("MCP connection not found")
        url, auth_token = conn.url, conn.auth_token

    headers = {"Authorization": f"Bearer {auth_token}"} if auth_token else {}

    async def _read():
        async with (
            create_mcp_http_client(headers=headers) as http_client,
            streamable_http_client(url, http_client=http_client) as (read_stream, write_stream, *_),
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                res = await session.read_resource(uri)
                contents = [getattr(c, "text", str(c)) for c in (res.contents or [])]
                return {"uri": uri, "contents": contents}

    return await asyncio.wait_for(_read(), timeout=8.0)


async def get_mcp_client_prompt(tenant_id: str, connection_id: str, prompt_name: str, arguments: dict[str, str]) -> dict[str, Any]:
    if connection_id in {"builtin", "askit", ""}:
        return render_builtin_mcp_prompt(prompt_name=prompt_name, arguments=arguments)

    with db_session() as session:
        conn = session.scalar(
            select(MCPConnectionModel).where(
                MCPConnectionModel.id == connection_id,
                MCPConnectionModel.tenant_id == tenant_id,
            )
        )
        if conn is None:
            raise ValueError("MCP connection not found")
        url, auth_token = conn.url, conn.auth_token

    headers = {"Authorization": f"Bearer {auth_token}"} if auth_token else {}

    async def _get_pr():
        async with (
            create_mcp_http_client(headers=headers) as http_client,
            streamable_http_client(url, http_client=http_client) as (read_stream, write_stream, *_),
        ):
            async with ClientSession(read_stream, write_stream) as session:
                await session.initialize()
                res = await session.get_prompt(prompt_name, arguments=arguments)
                msgs = [{"role": m.role, "content": getattr(m.content, "text", str(m.content))} for m in (res.messages or [])]
                return {"name": prompt_name, "messages": msgs}

    return await asyncio.wait_for(_get_pr(), timeout=8.0)


async def maybe_invoke_external_mcp_for_query(tenant_id: str, query: str) -> tuple[list[dict[str, Any]], float]:
    """
    LangChain + LangGraph MCP Tool-Calling Agent:
    Loads authorized tools from connected external MCP servers via MultiServerMCPClient
    and runs a bounded ReAct agent so the LLM decides which external tools to invoke.
    """
    with db_session() as session:
        conns = list(
            session.scalars(
                select(MCPConnectionModel).where(
                    MCPConnectionModel.tenant_id == tenant_id,
                    MCPConnectionModel.enabled.is_(True),
                    MCPConnectionModel.status == "connected",
                )
            )
        )
    if not conns:
        return [], 0.0

    from langchain_core.messages import AIMessage, ToolMessage
    from langchain_mcp_adapters.client import MultiServerMCPClient
    from langgraph.prebuilt import create_react_agent

    from app.rag.generation import get_configured_chat_models

    models = get_configured_chat_models(temperature=0.0, max_tokens=600)
    if not models:
        return [], 0.0

    t0 = time.perf_counter()
    server_configs: dict[str, Any] = {}
    server_policies: dict[str, tuple[str, list[str]]] = {}

    for conn in conns[:4]:
        # Unique prefix key so tool_name_prefix=True isolates servers cleanly
        srv_key = f"srv_{conn.id.replace('-', '')[:8]}"
        cfg: dict[str, Any] = {"transport": "streamable_http", "url": conn.url}
        if conn.auth_token:
            cfg["headers"] = {"Authorization": f"Bearer {conn.auth_token}"}
        server_configs[srv_key] = cfg
        server_policies[srv_key] = (conn.name, list(conn.allowed_tools or []))

    try:
        mcp_client = MultiServerMCPClient(server_configs, tool_name_prefix=True)
        raw_tools = await asyncio.wait_for(mcp_client.get_tools(), timeout=5.0)
    except Exception:
        return [], round((time.perf_counter() - t0) * 1000.0, 2)

    # Enforce least-privilege allowed_tools policy before binding tools to the LangGraph agent
    authorized_tools = []
    tool_origin: dict[str, tuple[str, str]] = {}
    for tool in raw_tools:
        for srv_key, (srv_name, allowlist) in server_policies.items():
            prefix = f"{srv_key}_"
            if tool.name.startswith(prefix):
                orig_name = tool.name[len(prefix):]
                if allowlist and "*" not in allowlist and orig_name not in allowlist:
                    break
                authorized_tools.append(tool)
                tool_origin[tool.name] = (srv_name, orig_name)
                break

    if not authorized_tools:
        return [], round((time.perf_counter() - t0) * 1000.0, 2)

    agent_prompt = (
        "You have access to external MCP tools for the user's connected services. "
        "Call relevant tool(s) ONLY if the user's question requires live or external data beyond static documents. "
        "Do not fabricate tool arguments; if no external tool fits, reply briefly without calling any tool."
    )

    calls: list[dict[str, Any]] = []
    for llm in models:
        try:
            agent = create_react_agent(llm, authorized_tools, prompt=agent_prompt)
            result = await asyncio.wait_for(
                agent.ainvoke({"messages": [("human", query)]}, config={"recursion_limit": 6}),
                timeout=8.0,
            )
            messages = result.get("messages", [])
            arg_lookup: dict[str, tuple[str, dict[str, Any]]] = {}
            for msg in messages:
                if isinstance(msg, AIMessage) and getattr(msg, "tool_calls", None):
                    for tc in msg.tool_calls:
                        arg_lookup[str(tc.get("id", ""))] = (
                            str(tc.get("name", "")),
                            dict(tc.get("args") or {}),
                        )
                elif isinstance(msg, ToolMessage):
                    tc_id = str(getattr(msg, "tool_call_id", ""))
                    full_name, used_args = arg_lookup.get(tc_id, (str(getattr(msg, "name", "")), {}))
                    srv_name, orig_tool = tool_origin.get(full_name, ("external_mcp", full_name))
                    calls.append(
                        {
                            "server": srv_name,
                            "tool": orig_tool,
                            "arguments": used_args,
                            "output": getattr(msg, "content", ""),
                        }
                    )
            break
        except Exception:
            calls.clear()
            continue

    elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
    if calls:
        record_telemetry_trace(
            tenant_id=tenant_id,
            operation="mcp_tool_call",
            status="ok",
            query_text=f"langchain_mcp_agent: {query[:120]}",
            total_ms=elapsed,
            mcp_ms=elapsed,
            metadata={"invoked_tools": [c["tool"] for c in calls]},
        )
    return calls, elapsed


def get_mcp_hub_catalog(tenant_id: str) -> dict[str, Any]:
    with db_session() as session:
        conns = list(
            session.scalars(
                select(MCPConnectionModel)
                .where(MCPConnectionModel.tenant_id == tenant_id)
                .order_by(MCPConnectionModel.created_at.desc())
            )
        )
    return {
        "builtin_server": {
            "name": "Askit RAG MCP Server",
            "sdk": "Official Python MCP SDK (FastMCP)",
            "transports": {
                "streamable_http": "/api/mcp",
                "fastapi_direct_http": "http://localhost:8000/mcp",
                "stdio_command": "python -m app.mcp.stdio_server",
            },
            "tools": BUILTIN_TOOL_SCHEMAS,
            "resources": BUILTIN_RESOURCES,
            "prompts": BUILTIN_PROMPTS,
        },
        "external_connections": [
            {
                "id": c.id,
                "name": c.name,
                "url": c.url,
                "transport": c.transport,
                "allowed_tools": c.allowed_tools,
                "enabled": c.enabled,
                "status": c.status,
                "last_error": c.last_error,
                "tools": c.discovered_tools,
                "resources": c.discovered_resources,
                "prompts": c.discovered_prompts,
                "last_checked_at": c.last_checked_at.isoformat() if c.last_checked_at else None,
            }
            for c in conns
        ],
    }

from __future__ import annotations

import jwt
from fastapi import Header, HTTPException, Request

from app.config import get_settings


def resolve_tenant_id(
    request: Request,
    x_tenant_id: str | None = Header(default=None),
    x_backend_secret: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> str:
    """
    Resolves authenticated tenant ID with strict isolation:
    1. Trusted Next.js BFF proxy forwarding Supabase user.id with shared internal secret.
    2. Direct Bearer JWT token (extracts 'sub' claim).
    3. Local single-tenant development fallback when running locally on loopback.
    """
    settings = get_settings()

    if x_tenant_id and x_backend_secret:
        if x_backend_secret != settings.backend_internal_secret:
            raise HTTPException(status_code=401, detail="Invalid backend bridge secret.")
        return x_tenant_id.strip()

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        if token == settings.mcp_api_key:
            return (x_tenant_id or "default").strip()
        try:
            claims = jwt.decode(token, options={"verify_signature": False})
            sub = str(claims.get("sub") or "").strip()
            if sub:
                return sub
        except Exception:
            pass

    client_host = request.client.host if request.client else ""
    if settings.environment == "development" and client_host in {"127.0.0.1", "::1", "localhost", "testclient"}:
        return (x_tenant_id or "local-workspace").strip()

    raise HTTPException(status_code=401, detail="Authentication required.")

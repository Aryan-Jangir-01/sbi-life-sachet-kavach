"""Configuration settings for SBI Life Sachet Kavach backend."""

from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote_plus, unquote

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
FRONTEND_DIST_DIR = REPO_ROOT / "frontend" / "dist"

# Load root .env first, then backend/.env overrides if present
load_dotenv(REPO_ROOT / ".env", override=False)
load_dotenv(BACKEND_DIR / ".env", override=True)

_PLACEHOLDERS = {
    "",
    "your_gemini_api_key_here",
    "your_mongodb_atlas_uri_here",
    "your_supabase_project_url_here",
    "your_supabase_service_role_or_anon_key_here",
}


def _clean_secret(value: str | None) -> str:
    cleaned = (value or "").strip()
    return "" if cleaned in _PLACEHOLDERS else cleaned


def normalize_mongodb_uri(uri: str | None) -> str:
    """Ensure username/password in mongodb:// or mongodb+srv:// URIs are RFC 3986 escaped."""
    cleaned = _clean_secret(uri)
    if not cleaned.startswith(("mongodb://", "mongodb+srv://")):
        return cleaned

    try:
        from pymongo.uri_parser import parse_uri

        parse_uri(cleaned)
        return cleaned
    except Exception:
        pass

    scheme, rest = cleaned.split("://", 1)
    if "/" in rest:
        authority, tail = rest.split("/", 1)
        suffix = f"/{tail}"
    elif "?" in rest:
        authority, tail = rest.split("?", 1)
        suffix = f"?{tail}"
    else:
        authority, suffix = rest, ""

    if "@" not in authority:
        return cleaned

    creds, host = authority.rsplit("@", 1)
    if ":" not in creds:
        return f"{scheme}://{quote_plus(unquote(creds))}@{host}{suffix}"

    raw_user, raw_pass = creds.split(":", 1)
    safe_user = quote_plus(unquote(raw_user))
    safe_pass = quote_plus(unquote(raw_pass))
    return f"{scheme}://{safe_user}:{safe_pass}@{host}{suffix}"


@dataclass(frozen=True)
class Settings:
    gemini_api_key: str
    mongodb_uri: str
    mongodb_db_name: str
    supabase_url: str
    supabase_key: str
    sqlite_path: Path
    uploads_dir: Path
    cors_origins: list[str]
    frontend_dist_dir: Path = FRONTEND_DIST_DIR

    @property
    def mongodb_enabled(self) -> bool:
        return bool(self.mongodb_uri.startswith(("mongodb://", "mongodb+srv://")))

    @property
    def supabase_enabled(self) -> bool:
        return bool(
            self.supabase_url.startswith(("https://", "http://"))
            and self.supabase_key
        )

    @property
    def gemini_enabled(self) -> bool:
        return bool(self.gemini_api_key)


@lru_cache
def get_settings(
    db_path: Path | str | None = None,
    uploads_dir: Path | str | None = None,
    frontend_dist_dir: Path | str | None = None,
) -> Settings:
    raw_cors = os.getenv("CORS_ORIGINS", "*")
    cors_origins = [origin.strip() for origin in raw_cors.split(",") if origin.strip()] or ["*"]

    is_serverless = bool(os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
    default_db_path = (
        Path(tempfile.gettempdir()) / "sachet_kavach.db"
        if is_serverless
        else BACKEND_DIR / "data" / "sachet_kavach.db"
    )
    default_uploads_dir = (
        Path(tempfile.gettempdir()) / "sachet_uploads"
        if is_serverless
        else BACKEND_DIR / "uploads"
    )

    resolved_db = (
        Path(db_path)
        if db_path
        else Path(os.getenv("SQLITE_DB_PATH") or default_db_path)
    )
    resolved_uploads = Path(uploads_dir) if uploads_dir else default_uploads_dir
    resolved_frontend_dist = (
        Path(frontend_dist_dir)
        if frontend_dist_dir
        else Path(os.getenv("FRONTEND_DIST_DIR") or FRONTEND_DIST_DIR)
    )

    supabase_key = _clean_secret(
        os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    )
    mongodb_db_name = (os.getenv("MONGODB_DB_NAME") or "sbi_sachet_kavach").strip() or "sbi_sachet_kavach"

    return Settings(
        gemini_api_key=_clean_secret(os.getenv("GEMINI_API_KEY")),
        mongodb_uri=normalize_mongodb_uri(os.getenv("MONGODB_URI")),
        mongodb_db_name=mongodb_db_name,
        supabase_url=_clean_secret(os.getenv("SUPABASE_URL")),
        supabase_key=supabase_key,
        sqlite_path=resolved_db,
        uploads_dir=resolved_uploads,
        cors_origins=cors_origins,
        frontend_dist_dir=resolved_frontend_dist,
    )

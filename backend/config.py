"""Centralized configuration for ScarTrace backend."""

from __future__ import annotations

import os
from pathlib import Path
import certifi
from pydantic_settings import BaseSettings, SettingsConfigDict

# Ensure aiohttp/hindsight-client on macOS Python.org builds finds Mozilla CA certs
os.environ.setdefault("SSL_CERT_FILE", certifi.where())
os.environ.setdefault("REQUESTS_CA_BUNDLE", certifi.where())

ROOT_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    hindsight_api_key: str = ""
    hindsight_base_url: str = "https://api.hindsight.ai"
    hindsight_bank_id: str = "scartrace-prod"
    hindsight_timeout_secs: float = 12.0

    groq_api_key: str = ""
    groq_primary_model: str = "openai/gpt-oss-120b"
    groq_fallback_model: str = "openai/gpt-oss-20b"
    groq_timeout_secs: float = 15.0

    band_bin: str = "/Users/bhargav_29/.local/bin/band"
    band_profile: str = "default"
    band_room_id: str = "5d7dc434-cdd7-4339-ad11-49f3db046e7d"

    scartrace_db_path: str = str(ROOT_DIR / "backend" / "scartrace.db")
    scartrace_api_port: int = 8000


def get_settings() -> Settings:
    return Settings()

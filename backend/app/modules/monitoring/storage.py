"""Адаптер IObjectStorage: локальний каталог (за замовчуванням), S3-сумісне сховище або пам’ять у тестах.

Фото не роздаються напряму, лише через API власнику (NFR-06)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings


class IObjectStorage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...
    def get(self, key: str) -> bytes: ...
    def delete(self, key: str) -> None: ...


class MemoryStorage:
    def __init__(self) -> None:
        self._d: dict[str, bytes] = {}

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self._d[key] = data

    def get(self, key: str) -> bytes:
        return self._d[key]

    def delete(self, key: str) -> None:
        self._d.pop(key, None)


class FileStorage:
    def __init__(self, root: str) -> None:
        self.root = Path(root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        p = (self.root / key).resolve()
        if self.root not in p.parents:
            raise ValueError("invalid key")
        return p

    def put(self, key: str, data: bytes, content_type: str) -> None:
        p = self._path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def get(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class S3Storage:
    def __init__(self) -> None:
        import boto3
        from botocore.config import Config

        s = get_settings()
        self.bucket = s.s3_bucket
        self.c = boto3.client("s3", endpoint_url=s.s3_endpoint, aws_access_key_id=s.s3_access_key,
                              aws_secret_access_key=s.s3_secret_key, region_name="us-east-1",
                              config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))
        self._ensured = False

    def _ensure(self) -> None:
        if self._ensured:
            return
        try:
            self.c.head_bucket(Bucket=self.bucket)
        except Exception:  # noqa: BLE001
            self.c.create_bucket(Bucket=self.bucket)
        self._ensured = True

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self._ensure()
        self.c.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get(self, key: str) -> bytes:
        return self.c.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        try:
            self.c.delete_object(Bucket=self.bucket, Key=key)
        except Exception:  # noqa: BLE001
            pass


@lru_cache
def get_storage() -> IObjectStorage:
    s = get_settings()
    if s.storage_backend == "memory":
        return MemoryStorage()
    if s.storage_backend == "s3":
        return S3Storage()
    return FileStorage(s.storage_dir)

"""Адаптер IObjectStorage: MinIO/S3 у робочому режимі, пам’ять – у тестах (NFR-06: приватний бакет)."""
from __future__ import annotations

from functools import lru_cache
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
    return MemoryStorage() if get_settings().storage_backend == "memory" else S3Storage()

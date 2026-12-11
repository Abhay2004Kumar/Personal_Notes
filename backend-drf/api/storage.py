from abc import ABC, abstractmethod
from dataclasses import dataclass
import logging
from pathlib import Path
import re
import time
from urllib.parse import unquote, urlparse
import uuid

import cloudinary
import cloudinary.uploader
from django.conf import settings

from .exceptions import AppError

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_MIMES = {
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
}

MIME_EXTENSION_MAP = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
}


@dataclass
class UploadedImageInput:
    data: bytes
    original_name: str
    mime_type: str
    size: int


@dataclass
class StoredImageResult:
    url: str
    filename: str
    mime_type: str
    size: int
    storage_provider: str
    public_id: str | None = None

    def to_dict(self) -> dict:
        payload = {
            'url': self.url,
            'filename': self.filename,
            'mimeType': self.mime_type,
            'size': self.size,
            'storageProvider': self.storage_provider,
        }
        if self.public_id is not None:
            payload['publicId'] = self.public_id
        return payload


@dataclass
class ImageAssetRef:
    url: str | None = None
    public_id: str | None = None


class StorageAdapter(ABC):
    """
    Abstract storage contract mirroring StorageAdapter.ts so Local disk
    and Cloudinary storage can be swapped via STORAGE_PROVIDER.
    """

    provider_name: str

    @abstractmethod
    def save_image(self, file: UploadedImageInput) -> StoredImageResult:
        raise NotImplementedError

    @abstractmethod
    def delete_image(self, filename_or_public_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def delete_image_by_url(self, url: str, public_id: str | None = None) -> bool:
        raise NotImplementedError


class LocalStorageAdapter(StorageAdapter):
    """Saves uploaded images to local disk under UPLOAD_DIR."""

    provider_name = 'local'

    def __init__(self, upload_dir: str | Path):
        self.upload_dir = Path(upload_dir)

    def _resolve_extension(self, file: UploadedImageInput) -> str:
        mapped = MIME_EXTENSION_MAP.get(file.mime_type.lower())
        if mapped:
            return mapped

        ext = Path(file.original_name).suffix.lower()
        if ext in {'.png', '.jpg', '.jpeg', '.webp', '.gif'}:
            return '.jpg' if ext == '.jpeg' else ext
        return '.bin'

    def save_image(self, file: UploadedImageInput) -> StoredImageResult:
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        ext = self._resolve_extension(file)
        filename = f'{int(time.time() * 1000)}-{uuid.uuid4()}{ext}'
        destination = self.upload_dir / filename
        destination.write_bytes(file.data)

        return StoredImageResult(
            url=f'/uploads/{filename}',
            filename=filename,
            mime_type=file.mime_type,
            size=file.size,
            storage_provider=self.provider_name,
        )

    def delete_image(self, filename_or_public_id: str) -> None:
        safe_name = Path(filename_or_public_id).name
        if not safe_name:
            return
        target_path = self.upload_dir / safe_name
        target_path.unlink(missing_ok=True)

    def delete_image_by_url(self, url: str, public_id: str | None = None) -> bool:
        if not url.startswith('/uploads/') and '/uploads/' not in url:
            return False
        clean_url = url.split('?', 1)[0]
        filename = Path(clean_url).name
        if not filename:
            return False
        self.delete_image(filename)
        return True


def extract_cloudinary_public_id(url: str) -> str | None:
    """Extract Cloudinary public_id from a standard delivery URL."""
    try:
        parsed = urlparse(url)
        if not parsed.hostname or not parsed.hostname.endswith('cloudinary.com'):
            return None
        marker = '/upload/'
        idx = parsed.path.find(marker)
        if idx == -1:
            return None

        remainder = parsed.path[idx + len(marker) :]
        remainder = re.sub(r'^v\d+/', '', remainder)
        without_ext = re.sub(r'\.[^/.]+$', '', remainder)
        return unquote(without_ext) if without_ext else None
    except Exception:
        return None


class CloudinaryStorageAdapter(StorageAdapter):
    """Uploads and deletes images using Cloudinary."""

    provider_name = 'cloudinary'

    def __init__(
        self,
        cloudinary_url: str = '',
        cloud_name: str = '',
        api_key: str = '',
        api_secret: str = '',
        folder: str = 'personal-notion',
    ):
        self.folder = folder
        creds = self._parse_credentials(cloudinary_url, cloud_name, api_key, api_secret)
        self.configured = creds is not None
        if creds:
            cloudinary.config(
                cloud_name=creds[0],
                api_key=creds[1],
                api_secret=creds[2],
                secure=True,
            )

    @staticmethod
    def _parse_credentials(
        cloudinary_url: str,
        cloud_name: str,
        api_key: str,
        api_secret: str,
    ) -> tuple[str, str, str] | None:
        if cloudinary_url:
            try:
                parsed = urlparse(cloudinary_url)
                if (
                    parsed.scheme == 'cloudinary'
                    and parsed.hostname
                    and parsed.username
                    and parsed.password
                ):
                    return (
                        parsed.hostname,
                        unquote(parsed.username),
                        unquote(parsed.password),
                    )
            except Exception:
                return None

        if cloud_name and api_key and api_secret:
            return (cloud_name, api_key, api_secret)
        return None

    def _assert_configured(self) -> None:
        if not self.configured:
            raise AppError(
                500,
                'CLOUDINARY_NOT_CONFIGURED',
                'Cloudinary storage requires CLOUDINARY_URL (or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET) in .env',
            )

    def save_image(self, file: UploadedImageInput) -> StoredImageResult:
        self._assert_configured()
        try:
            result = cloudinary.uploader.upload(
                file.data,
                folder=self.folder,
                resource_type='image',
                use_filename=True,
                unique_filename=True,
            )
        except Exception as exc:
            raw_msg = str(exc) or 'Cloudinary upload failed'
            if '403' in raw_msg:
                raw_msg = (
                    'Cloudinary returned 403 Forbidden: verify the API key in CLOUDINARY_URL '
                    'has upload/create permissions enabled, or set STORAGE_PROVIDER=local in .env.'
                )
            raise AppError(502, 'CLOUDINARY_UPLOAD_FAILED', raw_msg) from exc

        return StoredImageResult(
            url=result['secure_url'],
            filename=result.get('original_filename') or file.original_name,
            public_id=result.get('public_id'),
            mime_type=file.mime_type,
            size=result.get('bytes') or file.size,
            storage_provider=self.provider_name,
        )

    def delete_image(self, filename_or_public_id: str) -> None:
        self._assert_configured()
        cloudinary.uploader.destroy(
            filename_or_public_id,
            resource_type='image',
            invalidate=True,
        )

    def delete_image_by_url(self, url: str, public_id: str | None = None) -> bool:
        resolved_id = public_id or extract_cloudinary_public_id(url)
        if not resolved_id:
            return False
        self.delete_image(resolved_id)
        return True


def get_storage_adapter() -> StorageAdapter:
    """Return the configured StorageAdapter (Local or Cloudinary)."""
    provider = getattr(settings, 'STORAGE_PROVIDER', 'local').lower()
    if provider in {'cloudinary', 'cloud'}:
        return CloudinaryStorageAdapter(
            cloudinary_url=getattr(settings, 'CLOUDINARY_URL', ''),
            cloud_name=getattr(settings, 'CLOUDINARY_CLOUD_NAME', ''),
            api_key=getattr(settings, 'CLOUDINARY_API_KEY', ''),
            api_secret=getattr(settings, 'CLOUDINARY_API_SECRET', ''),
            folder=getattr(settings, 'CLOUDINARY_FOLDER', 'personal-notion'),
        )
    return LocalStorageAdapter(settings.UPLOAD_DIR)


def cleanup_orphaned_images(candidates: list[ImageAssetRef]) -> list[str]:
    """
    Deletes stored image assets only when no remaining Block or Page
    in PostgreSQL still references that URL.
    """
    from .models import Block, Page

    unique_by_url: dict[str, ImageAssetRef] = {}
    for item in candidates:
        if item.url and item.url.strip() and item.url not in unique_by_url:
            unique_by_url[item.url] = item

    if not unique_by_url:
        return []

    storage = get_storage_adapter()
    deleted_urls: list[str] = []

    for url, ref in unique_by_url.items():
        try:
            if Block.objects.filter(properties__url=url).exists():
                continue
            if Page.objects.filter(cover_url=url).exists():
                continue
            if storage.delete_image_by_url(url, ref.public_id):
                deleted_urls.append(url)
        except Exception as exc:
            logger.warning('[ImageCleanup] Failed to delete asset %s: %s', url, exc)

    return deleted_urls

"""Локальное хранилище загруженных файлов (фото сотрудников)."""

import os

# В проде смонтировано как docker volume (см. docker-compose.yml).
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_PHOTO_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

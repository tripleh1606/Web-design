import logging
from datetime import datetime, timedelta, timezone
from io import BytesIO
from uuid import uuid4

from botocore.exceptions import BotoCoreError, ClientError
from PIL import Image as PillowImage
from PIL import ImageOps, UnidentifiedImageError
from sqlalchemy import delete, select, update

from app.database import Session
from app.models.image import Image
from app.services.image_storage import storage

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
MIME_TYPE = 'image/webp'
UNATTACHED_TTL = timedelta(hours=24)
logger = logging.getLogger(__name__)


class InvalidImage(ValueError):
    pass


class ImageTooLarge(ValueError):
    pass


def normalize_image(source):
    try:
        with PillowImage.open(source, formats=('JPEG', 'PNG')) as image:
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise ImageTooLarge('Ảnh vượt quá 16 triệu pixel.')
            if getattr(image, 'n_frames', 1) != 1:
                raise InvalidImage('Hãy chọn ảnh tĩnh JPEG hoặc PNG.')
            image.load()
            normalized = ImageOps.exif_transpose(image).convert('RGBA' if image.has_transparency_data else 'RGB')
            normalized.info.clear()
            output = BytesIO()
            normalized.save(output, format='WEBP', quality=85)
            width, height = normalized.size
    except PillowImage.DecompressionBombError as exc:
        raise ImageTooLarge('Ảnh vượt quá 16 triệu pixel.') from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        if isinstance(exc, (InvalidImage, ImageTooLarge)):
            raise
        raise InvalidImage('File phải là ảnh JPEG hoặc PNG hợp lệ.') from exc
    if output.tell() > MAX_IMAGE_BYTES:
        raise ImageTooLarge('Ảnh sau khi xử lý vượt quá 5 MiB.')
    return output.getvalue(), width, height


def store_image(source):
    payload, width, height = normalize_image(source)
    client, bucket = storage()
    image_id = str(uuid4())
    key = f'week10/chat/{image_id}.webp'

    # Record the key first so cleanup can recover after an interrupted upload.
    with Session() as db:
        db.add(Image(id=image_id, storage_key=key, mime_type=MIME_TYPE, width=width, height=height, status='uploading'))
        db.commit()

    client.put_object(Bucket=bucket, Key=key, Body=payload, ContentType=MIME_TYPE)
    with Session.begin() as db:
        db.execute(update(Image).where(Image.id == image_id).values(status='unattached'))
    return image_id


def cleanup_images():
    client, bucket = storage()
    cutoff = datetime.now(timezone.utc) - UNATTACHED_TTL
    expired = Image.status.in_(('uploading', 'unattached')) & (Image.created_at <= cutoff)
    with Session() as db:
        candidates = db.execute(
            select(Image.id, Image.storage_key).where(expired | (Image.status == 'deleting'))
        ).all()

    removed = failed = 0
    for image_id, key in candidates:
        # A concurrent message can attach the image before this claim.
        with Session.begin() as db:
            claimed = db.execute(
                update(Image)
                .where(Image.id == image_id, expired | (Image.status == 'deleting'))
                .values(status='deleting')
            ).rowcount
        if not claimed:
            continue
        try:
            client.delete_object(Bucket=bucket, Key=key)
        except (BotoCoreError, ClientError):
            logger.exception('Could not clean up image %s', image_id)
            failed += 1
            continue
        with Session.begin() as db:
            removed += db.execute(delete(Image).where(Image.id == image_id, Image.status == 'deleting')).rowcount
    return removed, failed


if __name__ == '__main__':
    removed, failed = cleanup_images()
    print(f'Removed {removed} image(s), failed {failed}.')
    raise SystemExit(bool(failed))

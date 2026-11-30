import logging
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from python_multipart.exceptions import MultipartParseError
from sqlalchemy.exc import SQLAlchemyError
from starlette.datastructures import UploadFile

from app.database import Session
from app.models.image import Image
from app.services.image_storage import StorageNotConfigured, storage
from app.services.images import MAX_IMAGE_BYTES, ImageTooLarge, InvalidImage, store_image

router = APIRouter()
logger = logging.getLogger(__name__)
MAX_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024


class UploadResponse(BaseModel):
    imageId: str


@router.post('/images', status_code=201, response_model=UploadResponse)
async def upload_image(request: Request):
    if request.headers.get('content-type', '').partition(';')[0].strip().lower() != 'multipart/form-data':
        raise HTTPException(415, 'Hãy gửi ảnh qua multipart/form-data.')

    # Bound the actual body even when Content-Length is absent or incorrect.
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            raise HTTPException(413, 'Dung lượng ảnh tối đa là 5 MiB.')
        body.extend(chunk)

    async def receive():
        return {'type': 'http.request', 'body': bytes(body), 'more_body': False}

    try:
        async with Request(request.scope, receive).form(max_files=1, max_fields=0) as form:
            file = form.get('file')
            if not isinstance(file, UploadFile):
                raise HTTPException(400, 'Hãy chọn đúng một ảnh.')
            if file.size is not None and file.size > MAX_IMAGE_BYTES:
                raise HTTPException(413, 'Dung lượng ảnh tối đa là 5 MiB.')
            return {'imageId': await run_in_threadpool(store_image, file.file)}
    except MultipartParseError as exc:
        raise HTTPException(400, 'Dữ liệu multipart không hợp lệ.') from exc
    except InvalidImage as exc:
        raise HTTPException(415, str(exc)) from exc
    except ImageTooLarge as exc:
        raise HTTPException(413, str(exc)) from exc
    except (StorageNotConfigured, BotoCoreError, ClientError, SQLAlchemyError) as exc:
        logger.exception('Image upload failed')
        raise HTTPException(503, 'Chưa lưu được ảnh. Hãy thử lại.') from exc


@router.get('/uploads/{image_id}')
def read_image(image_id: UUID):
    with Session() as db:
        image = db.get(Image, str(image_id))
        if image is None or image.status != 'attached':
            raise HTTPException(404, 'Không tìm thấy ảnh.')

    try:
        client, bucket = storage()
        item = client.get_object(Bucket=bucket, Key=image.storage_key)
    except ClientError as exc:
        if exc.response.get('Error', {}).get('Code') in ('NoSuchKey', '404', 'NotFound'):
            raise HTTPException(404, 'Không tìm thấy ảnh.') from exc
        logger.exception('Could not read image %s', image_id)
        raise HTTPException(503, 'Chưa tải được ảnh.') from exc
    except (StorageNotConfigured, BotoCoreError) as exc:
        logger.exception('Could not read image %s', image_id)
        raise HTTPException(503, 'Chưa tải được ảnh.') from exc

    def content():
        stream = item['Body']
        with stream:
            yield from stream.iter_chunks(chunk_size=64 * 1024)

    return StreamingResponse(content(), media_type=image.mime_type, headers={
        'Content-Length': str(item['ContentLength']),
        'X-Content-Type-Options': 'nosniff',
    })

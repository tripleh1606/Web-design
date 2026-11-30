import os
from functools import lru_cache

import boto3
from botocore.config import Config


class StorageNotConfigured(RuntimeError):
    pass


@lru_cache(maxsize=1)
def storage():
    endpoint, bucket, access_key, secret_key = (
        os.getenv(name) for name in ('S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY')
    )
    if not all((endpoint, bucket, access_key, secret_key)):
        raise StorageNotConfigured('Set the SeaweedFS S3 endpoint, bucket and credentials in the backend environment.')
    client = boto3.client(
        's3',
        endpoint_url=endpoint,
        region_name=os.getenv('S3_REGION', 'us-east-1'),
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(
            s3={'addressing_style': 'path'},
            connect_timeout=3,
            read_timeout=10,
            retries={'total_max_attempts': 2},
            request_checksum_calculation='when_required',
            response_checksum_validation='when_required',
        ),
    )
    return client, bucket

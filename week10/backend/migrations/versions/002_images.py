import sqlalchemy as sa
from alembic import op

revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'images',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('storage_key', sa.String(100), nullable=False, unique=True),
        sa.Column('mime_type', sa.String(30), nullable=False),
        sa.Column('width', sa.Integer(), nullable=False),
        sa.Column('height', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(12), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("status IN ('uploading', 'unattached', 'attached', 'deleting')", name='ck_images_status'),
    )
    op.create_index('ix_images_status_created_at', 'images', ['status', 'created_at'])
    with op.batch_alter_table('messages') as batch:
        batch.add_column(sa.Column('image_id', sa.String(36), nullable=True))
        batch.create_foreign_key('fk_messages_image_id', 'images', ['image_id'], ['id'])
        batch.create_unique_constraint('uq_messages_image_id', ['image_id'])


def downgrade():
    with op.batch_alter_table('messages') as batch:
        batch.drop_constraint('uq_messages_image_id', type_='unique')
        batch.drop_constraint('fk_messages_image_id', type_='foreignkey')
        batch.drop_column('image_id')
    op.drop_index('ix_images_status_created_at', table_name='images')
    op.drop_table('images')

from alembic import op
import sqlalchemy as sa

revision = '001'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('rooms', sa.Column('id', sa.String(100), primary_key=True), sa.Column('name', sa.String(200), nullable=False))
    op.create_table('messages', sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
                    sa.Column('room_id', sa.String(100), sa.ForeignKey('rooms.id'), nullable=False),
                    sa.Column('client_message_id', sa.String(200), nullable=False, unique=True),
                    sa.Column('display_name', sa.String(200), nullable=False),
                    sa.Column('content_html', sa.Text(), nullable=False),
                    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False))
    op.create_index('ix_messages_room_id', 'messages', ['room_id'])
    rooms = sa.table('rooms', sa.column('id', sa.String), sa.column('name', sa.String))
    op.bulk_insert(rooms, [{'id': 'chung', 'name': 'Chung'}, {'id': 'web', 'name': 'Web'}])


def downgrade():
    op.drop_index('ix_messages_room_id', table_name='messages')
    op.drop_table('messages')
    op.drop_table('rooms')

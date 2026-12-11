from rest_framework import serializers

from .models import Block, BlockType, Page, ShareMode, User


class UserSerializer(serializers.ModelSerializer):
    """Formats User model instances for JSON responses (mirrors serializeUser in Express)."""

    _id = serializers.UUIDField(source='id', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = User
        fields = ['_id', 'email', 'name', 'createdAt']


class RegisterSerializer(serializers.Serializer):
    """Validates POST /api/auth/register payload (mirrors Zod registerSchema)."""

    email = serializers.EmailField(max_length=320, trim_whitespace=True)
    password = serializers.CharField(
        min_length=6,
        max_length=128,
        write_only=True,
        trim_whitespace=False,
    )
    name = serializers.CharField(
        min_length=1,
        max_length=120,
        required=False,
        allow_blank=False,
        trim_whitespace=True,
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class LoginSerializer(serializers.Serializer):
    """Validates POST /api/auth/login payload (mirrors Zod loginSchema)."""

    email = serializers.EmailField(max_length=320, trim_whitespace=True)
    password = serializers.CharField(
        min_length=1,
        max_length=128,
        write_only=True,
        trim_whitespace=False,
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class PageSerializer(serializers.ModelSerializer):
    """Formats Page instances into Express-compatible JSON (camelCase + _id)."""

    _id = serializers.UUIDField(source='id', read_only=True)
    userId = serializers.UUIDField(source='user_id', read_only=True)
    coverUrl = serializers.CharField(source='cover_url', allow_null=True, read_only=True)
    parentPageId = serializers.UUIDField(source='parent_page_id', allow_null=True, read_only=True)
    isArchived = serializers.BooleanField(source='is_archived', read_only=True)
    shareMode = serializers.CharField(source='share_mode', read_only=True)
    shareToken = serializers.CharField(source='share_token', allow_null=True, read_only=True)
    sharedWith = serializers.SerializerMethodField()
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)

    class Meta:
        model = Page
        fields = [
            '_id',
            'userId',
            'title',
            'icon',
            'coverUrl',
            'parentPageId',
            'isArchived',
            'shareMode',
            'shareToken',
            'sharedWith',
            'createdAt',
            'updatedAt',
        ]

    def get_sharedWith(self, obj: Page) -> list[str]:
        return [str(uid) for uid in obj.shared_with.values_list('id', flat=True)]


class ListPagesQuerySerializer(serializers.Serializer):
    """Validates GET /api/pages query params (mirrors listPagesQuerySchema)."""

    includeArchived = serializers.ChoiceField(
        choices=['true', 'false'],
        required=False,
        default='false',
    )
    search = serializers.CharField(
        max_length=200,
        required=False,
        allow_blank=True,
        trim_whitespace=True,
    )


class CreatePageSerializer(serializers.Serializer):
    """Validates POST /api/pages payload (mirrors createPageSchema)."""

    title = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        default='Untitled',
    )
    icon = serializers.CharField(
        max_length=64,
        required=False,
        allow_null=True,
        allow_blank=True,
        default='📄',
    )
    coverUrl = serializers.CharField(
        max_length=2048,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    parentPageId = serializers.UUIDField(
        required=False,
        allow_null=True,
        default=None,
    )


class UpdatePageSerializer(serializers.Serializer):
    """Validates PATCH /api/pages/:id payload (mirrors updatePageSchema)."""

    title = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )
    icon = serializers.CharField(
        max_length=64,
        required=False,
        allow_null=True,
        allow_blank=True,
    )
    coverUrl = serializers.CharField(
        max_length=2048,
        required=False,
        allow_null=True,
        allow_blank=True,
    )
    parentPageId = serializers.UUIDField(
        required=False,
        allow_null=True,
    )
    isArchived = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                'At least one field must be provided for update'
            )
        return attrs


class DeletePageQuerySerializer(serializers.Serializer):
    """Validates DELETE /api/pages/:id?permanent=true|false (mirrors deletePageQuerySchema)."""

    permanent = serializers.ChoiceField(
        choices=['true', 'false'],
        required=False,
        default='false',
    )


def validate_block_properties(value):
    """
    Validate known block property fields while preserving unknown keys
    (mirrors blockPropertiesSchema.passthrough() in backend/src/validation/schemas.ts).
    """
    if not isinstance(value, dict):
        raise serializers.ValidationError('properties must be an object')

    str_limits = {
        'text': 100_000,
        'language': 64,
        'url': 2048,
        'publicId': 512,
        'alt': 500,
        'caption': 2000,
        'targetPageId': 128,
    }
    for key, max_len in str_limits.items():
        if key in value and value[key] is not None:
            if not isinstance(value[key], str):
                raise serializers.ValidationError({key: ['Must be a string']})
            if len(value[key]) > max_len:
                raise serializers.ValidationError({key: [f'Must be at most {max_len} characters']})

    if 'checked' in value and value['checked'] is not None:
        if not isinstance(value['checked'], bool):
            raise serializers.ValidationError({'checked': ['Must be a boolean']})

    if 'width' in value and value['width'] is not None:
        w = value['width']
        if isinstance(w, bool) or not isinstance(w, (int, float)):
            raise serializers.ValidationError({'width': ['Must be a number']})
        if w < 10 or w > 2000:
            raise serializers.ValidationError({'width': ['Must be between 10 and 2000']})

    return value


class BlockSerializer(serializers.ModelSerializer):
    """Formats Block model instances for JSON responses."""

    _id = serializers.CharField(source='id', read_only=True)
    userId = serializers.UUIDField(source='user_id', read_only=True)
    pageId = serializers.UUIDField(source='page_id', read_only=True)
    parentId = serializers.CharField(source='parent_id', allow_null=True, read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)

    class Meta:
        model = Block
        fields = [
            '_id',
            'userId',
            'pageId',
            'parentId',
            'type',
            'properties',
            'children',
            'order',
            'createdAt',
            'updatedAt',
        ]


class BatchBlockUpsertSerializer(serializers.Serializer):
    """Validates each upsert item in POST /api/blocks/batch (mirrors batchBlockUpsertSchema)."""

    _id = serializers.CharField(min_length=1, max_length=128)
    parentId = serializers.CharField(
        min_length=1,
        max_length=128,
        required=False,
        allow_null=True,
        default=None,
    )
    type = serializers.ChoiceField(choices=BlockType.values)
    properties = serializers.DictField(
        required=False,
        default=lambda: {'text': ''},
    )
    children = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=128),
        required=False,
        default=list,
    )
    order = serializers.IntegerField(min_value=0)

    def validate_properties(self, value):
        return validate_block_properties(value)


class BatchBlocksSerializer(serializers.Serializer):
    """Validates POST /api/blocks/batch payload (mirrors batchBlocksSchema)."""

    pageId = serializers.UUIDField()
    upserts = serializers.ListField(
        child=BatchBlockUpsertSerializer(),
        max_length=500,
        required=False,
        default=list,
    )
    deletes = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=128),
        max_length=500,
        required=False,
        default=list,
    )


class UpdateBlockSerializer(serializers.Serializer):
    """Validates PATCH /api/blocks/:id payload (mirrors updateBlockSchema)."""

    parentId = serializers.CharField(
        min_length=1,
        max_length=128,
        required=False,
        allow_null=True,
    )
    type = serializers.ChoiceField(choices=BlockType.values, required=False)
    properties = serializers.DictField(required=False)
    children = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=128),
        required=False,
    )
    order = serializers.IntegerField(min_value=0, required=False)

    def validate_properties(self, value):
        return validate_block_properties(value)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                'At least one field must be provided for update'
            )
        return attrs


class UserSummarySerializer(serializers.ModelSerializer):
    """Minimal user info returned in share settings and shared page responses."""

    _id = serializers.UUIDField(source='id', read_only=True)

    class Meta:
        model = User
        fields = ['_id', 'email', 'name']


class SharedPageSummarySerializer(serializers.ModelSerializer):
    """Public/shared page metadata without internal parentPageId/isArchived/sharedWith."""

    _id = serializers.UUIDField(source='id', read_only=True)
    coverUrl = serializers.CharField(source='cover_url', allow_null=True, read_only=True)
    shareMode = serializers.CharField(source='share_mode', read_only=True)
    shareToken = serializers.CharField(source='share_token', allow_null=True, read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)

    class Meta:
        model = Page
        fields = [
            '_id',
            'title',
            'icon',
            'coverUrl',
            'shareMode',
            'shareToken',
            'updatedAt',
            'createdAt',
        ]


class SharedBlockSerializer(serializers.ModelSerializer):
    """Shared block representation omitting userId (mirrors .select('-userId') in Express)."""

    _id = serializers.CharField(source='id', read_only=True)
    pageId = serializers.UUIDField(source='page_id', read_only=True)
    parentId = serializers.CharField(source='parent_id', allow_null=True, read_only=True)
    createdAt = serializers.DateTimeField(source='created_at', read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)

    class Meta:
        model = Block
        fields = [
            '_id',
            'pageId',
            'parentId',
            'type',
            'properties',
            'children',
            'order',
            'createdAt',
            'updatedAt',
        ]


class UpdatePageShareSerializer(serializers.Serializer):
    """Validates PATCH /api/pages/:id/share payload (mirrors updatePageShareSchema)."""

    shareMode = serializers.ChoiceField(choices=ShareMode.values, required=False)
    addRecipient = serializers.CharField(
        min_length=1,
        max_length=320,
        required=False,
        trim_whitespace=True,
    )
    removeUserId = serializers.UUIDField(required=False)
    regenerateToken = serializers.BooleanField(required=False)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError(
                'At least one share update field must be provided'
            )
        return attrs

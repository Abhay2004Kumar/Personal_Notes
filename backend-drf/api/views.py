from collections import deque
from datetime import datetime, timezone
import secrets
import uuid

from django.conf import settings
from django.db import OperationalError, connection, transaction
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .authentication import OptionalJWTAuthentication, sign_access_token
from .exceptions import AppError
from .models import Block, BlockType, Page, ShareMode, User
from .storage import (
    ALLOWED_IMAGE_MIMES,
    ImageAssetRef,
    UploadedImageInput,
    cleanup_orphaned_images,
    get_storage_adapter,
)
from .serializers import (
    BatchBlocksSerializer,
    BlockSerializer,
    CreatePageSerializer,
    DeletePageQuerySerializer,
    ListPagesQuerySerializer,
    LoginSerializer,
    PageSerializer,
    RegisterSerializer,
    SharedBlockSerializer,
    SharedPageSummarySerializer,
    UpdateBlockSerializer,
    UpdatePageSerializer,
    UpdatePageShareSerializer,
    UserSerializer,
    UserSummarySerializer,
)


def get_database_status() -> str:
    """Check if PostgreSQL is reachable (mirrors getDatabaseStatus() in Express)."""
    try:
        connection.ensure_connection()
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
        return 'connected'
    except OperationalError:
        return 'disconnected'


def parse_uuid(value: str, field_name: str = 'id') -> uuid.UUID:
    """Parse a UUID route/query param or raise a 400 VALIDATION_ERROR."""
    try:
        return uuid.UUID(str(value))
    except ValueError as exc:
        raise ValidationError({field_name: ['Invalid UUID']}) from exc


def collect_descendant_page_ids(user: User, root_id: uuid.UUID) -> list[uuid.UUID]:
    """BFS over child pages (mirrors collectDescendantPageIds() in Express pageController.ts)."""
    visited: set[uuid.UUID] = {root_id}
    queue: list[uuid.UUID] = [root_id]
    result: list[uuid.UUID] = [root_id]

    while queue:
        batch = queue[:]
        queue.clear()
        child_ids = Page.objects.filter(user=user, parent_page_id__in=batch).values_list(
            'id', flat=True
        )
        for child_id in child_ids:
            if child_id not in visited:
                visited.add(child_id)
                result.append(child_id)
                queue.append(child_id)

    return result


def create_initial_block_for_page(page: Page) -> list[dict]:
    """Create the default empty paragraph block for a newly created page."""
    initial_block = Block.objects.create(
        user=page.user,
        page=page,
        parent_id=None,
        type=BlockType.PARAGRAPH,
        properties={'text': ''},
        children=[],
        order=0,
    )
    return [BlockSerializer(initial_block).data]


def seed_starter_page_for_user(user: User) -> None:
    """Seeds a welcome Page + starter Blocks for newly registered users."""
    page = Page.objects.create(
        user=user,
        title=f'Welcome, {user.name}',
        icon='👋',
    )
    Block.objects.bulk_create(
        [
            Block(
                user=user,
                page=page,
                parent_id=None,
                type=BlockType.H1,
                properties={'text': 'Your Personal Workspace'},
                children=[],
                order=0,
            ),
            Block(
                user=user,
                page=page,
                parent_id=None,
                type=BlockType.PARAGRAPH,
                properties={
                    'text': 'Type "/" to insert headings, lists, to-dos, code blocks, or images. Press Tab to nest blocks.'
                },
                children=[],
                order=1,
            ),
        ]
    )


def expand_subtree_block_ids(
    user: User,
    page_id: uuid.UUID,
    seed_ids: list[str],
) -> list[str]:
    """BFS over block parent_id and children links (mirrors expandSubtreeBlockIds)."""
    if not seed_ids:
        return []

    page_blocks = Block.objects.filter(user=user, page_id=page_id).values(
        'id', 'parent_id', 'children'
    )
    children_by_parent: dict[str, list[str]] = {}
    for b in page_blocks:
        if b['parent_id']:
            children_by_parent.setdefault(b['parent_id'], []).append(b['id'])
        if isinstance(b['children'], list) and b['children']:
            children_by_parent.setdefault(b['id'], []).extend(b['children'])

    visited: list[str] = []
    seen: set[str] = set()
    queue = deque(seed_ids)

    while queue:
        current = queue.popleft()
        if current in seen:
            continue
        seen.add(current)
        visited.append(current)

        for child_id in children_by_parent.get(current, []):
            if child_id not in seen:
                queue.append(child_id)

    return visited


class HealthCheckView(APIView):
    """GET /api/health - Public health check endpoint."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, _request):
        db_status = get_database_status()
        return Response(
            {
                'status': 'ok',
                'database': db_status,
                'timestamp': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
            },
            status=status.HTTP_200_OK,
        )


class RegisterView(APIView):
    """POST /api/auth/register - Mirrors register() in authController.ts."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email']
        password = serializer.validated_data['password']
        name = serializer.validated_data.get('name')

        if User.objects.filter(email=email).exists():
            raise AppError(
                409,
                'EMAIL_ALREADY_EXISTS',
                'An account with this email already exists',
            )

        user = User.objects.create_user(email=email, password=password, name=name)
        seed_starter_page_for_user(user)

        token = sign_access_token(user)
        return Response(
            {
                'token': token,
                'user': UserSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    """POST /api/auth/login - Mirrors login() in authController.ts."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email']
        password = serializer.validated_data['password']

        user = User.objects.filter(email=email).first()
        if not user or not user.check_password(password):
            raise AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')

        token = sign_access_token(user)
        return Response(
            {
                'token': token,
                'user': UserSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """GET /api/auth/me - Mirrors getCurrentUser() in authController.ts."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(
            {
                'user': UserSerializer(request.user).data,
            },
            status=status.HTTP_200_OK,
        )


class PageListCreateView(APIView):
    """
    GET /api/pages   - Mirrors listPages() in pageController.ts
    POST /api/pages  - Mirrors createPage() in pageController.ts
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        query_serializer = ListPagesQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)

        include_archived = query_serializer.validated_data['includeArchived'] == 'true'
        search = query_serializer.validated_data.get('search', '')

        queryset = Page.objects.filter(user=request.user).prefetch_related('shared_with')
        if not include_archived:
            queryset = queryset.filter(is_archived=False)
        if search:
            queryset = queryset.filter(title__icontains=search)

        pages = queryset.order_by('-updated_at', '-created_at')
        return Response(
            {'pages': PageSerializer(pages, many=True).data},
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = CreatePageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        parent_page_id = data.get('parentPageId')
        if parent_page_id is not None:
            if not Page.objects.filter(id=parent_page_id, user=request.user).exists():
                raise AppError(404, 'PARENT_PAGE_NOT_FOUND', 'Parent page does not exist')

        page = Page.objects.create(
            user=request.user,
            title=data['title'],
            icon=data['icon'],
            cover_url=data['coverUrl'],
            parent_page_id=parent_page_id,
            is_archived=False,
        )
        blocks = create_initial_block_for_page(page)

        return Response(
            {
                'page': PageSerializer(page).data,
                'blocks': blocks,
            },
            status=status.HTTP_201_CREATED,
        )


class PageDetailView(APIView):
    """
    PATCH /api/pages/:id   - Mirrors updatePage() in pageController.ts
    DELETE /api/pages/:id  - Mirrors deletePage() in pageController.ts
    """

    permission_classes = [IsAuthenticated]

    def patch(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        serializer = UpdatePageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if 'parentPageId' in data and data['parentPageId'] is not None:
            parent_page_id = data['parentPageId']
            if parent_page_id == page_uuid:
                raise AppError(
                    400,
                    'INVALID_PARENT_PAGE',
                    'A page cannot be its own parent',
                )
            if not Page.objects.filter(id=parent_page_id, user=request.user).exists():
                raise AppError(404, 'PARENT_PAGE_NOT_FOUND', 'Parent page does not exist')

        page = Page.objects.filter(id=page_uuid, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        old_cover_url = page.cover_url

        if 'title' in data:
            page.title = data['title']
        if 'icon' in data:
            page.icon = data['icon']
        if 'coverUrl' in data:
            page.cover_url = data['coverUrl']
        if 'parentPageId' in data:
            page.parent_page_id = data['parentPageId']
        if 'isArchived' in data:
            page.is_archived = data['isArchived']

        page.save()

        if 'coverUrl' in data and old_cover_url and old_cover_url != page.cover_url:
            cleanup_orphaned_images([ImageAssetRef(url=old_cover_url)])

        return Response({'page': PageSerializer(page).data}, status=status.HTTP_200_OK)

    def delete(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        query_serializer = DeletePageQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)
        permanent = query_serializer.validated_data['permanent'] == 'true'

        page = Page.objects.filter(id=page_uuid, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        target_ids = collect_descendant_page_ids(request.user, page.id)

        if permanent:
            pages_to_delete = Page.objects.filter(user=request.user, id__in=target_ids).values(
                'cover_url'
            )
            blocks_to_delete = Block.objects.filter(
                user=request.user, page_id__in=target_ids
            ).values('properties')

            image_candidates: list[ImageAssetRef] = []
            for p in pages_to_delete:
                if p['cover_url']:
                    image_candidates.append(ImageAssetRef(url=p['cover_url']))
            for b in blocks_to_delete:
                props = b.get('properties') or {}
                if isinstance(props, dict) and props.get('url'):
                    image_candidates.append(
                        ImageAssetRef(url=props.get('url'), public_id=props.get('publicId'))
                    )

            with transaction.atomic():
                Block.objects.filter(user=request.user, page_id__in=target_ids).delete()
                Page.objects.filter(user=request.user, id__in=target_ids).delete()

            deleted_assets = cleanup_orphaned_images(image_candidates)
            return Response(
                {
                    'deleted': True,
                    'deletedPageIds': [str(pid) for pid in target_ids],
                    'deletedAssets': deleted_assets,
                },
                status=status.HTTP_200_OK,
            )

        Page.objects.filter(user=request.user, id__in=target_ids).update(is_archived=True)
        page.refresh_from_db()

        return Response(
            {
                'deleted': False,
                'page': PageSerializer(page).data,
                'archivedPageIds': [str(pid) for pid in target_ids],
            },
            status=status.HTTP_200_OK,
        )


class PageBlocksView(APIView):
    """GET /api/pages/:id/blocks - Mirrors getPageBlocks() in blockController.ts."""

    permission_classes = [IsAuthenticated]

    def get(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        page = Page.objects.filter(id=page_uuid, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        blocks = Block.objects.filter(user=request.user, page=page).order_by(
            'order', 'created_at'
        )
        return Response(
            {
                'page': PageSerializer(page).data,
                'blocks': BlockSerializer(blocks, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class BlockBatchSyncView(APIView):
    """POST /api/blocks/batch - Mirrors batchSyncBlocks() in blockController.ts."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = BatchBlocksSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        page_id = data['pageId']
        upserts = data['upserts']
        deletes = data['deletes']

        page = Page.objects.filter(id=page_id, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        image_candidates: list[ImageAssetRef] = []

        with transaction.atomic():
            if deletes:
                all_delete_ids = expand_subtree_block_ids(request.user, page.id, deletes)
                if all_delete_ids:
                    delete_set = set(all_delete_ids)
                    deleted_blocks = Block.objects.filter(
                        user=request.user, page=page, id__in=all_delete_ids
                    ).values('properties')
                    for blk in deleted_blocks:
                        props = blk.get('properties') or {}
                        if isinstance(props, dict) and props.get('url'):
                            image_candidates.append(
                                ImageAssetRef(
                                    url=props.get('url'),
                                    public_id=props.get('publicId'),
                                )
                            )

                    Block.objects.filter(
                        user=request.user, page=page, id__in=all_delete_ids
                    ).delete()

                    remaining = Block.objects.filter(user=request.user, page=page)
                    to_pull: list[Block] = []
                    for blk in remaining:
                        if isinstance(blk.children, list) and any(
                            cid in delete_set for cid in blk.children
                        ):
                            blk.children = [
                                cid for cid in blk.children if cid not in delete_set
                            ]
                            to_pull.append(blk)
                    if to_pull:
                        Block.objects.bulk_update(to_pull, ['children'])

            if upserts:
                deduped_upserts = {item['_id']: item for item in upserts}
                upsert_ids = list(deduped_upserts.keys())

                foreign_collision = (
                    Block.objects.filter(id__in=upsert_ids)
                    .exclude(user=request.user, page=page)
                    .exists()
                )
                if foreign_collision:
                    raise AppError(
                        403,
                        'BLOCK_OWNERSHIP_CONFLICT',
                        'One or more block IDs belong to another page or user',
                    )

                existing_by_id = {
                    blk.id: blk
                    for blk in Block.objects.filter(
                        user=request.user, page=page, id__in=upsert_ids
                    )
                }

                to_create: list[Block] = []
                to_update: list[Block] = []
                now = datetime.now(timezone.utc)

                for block_id, item in deduped_upserts.items():
                    existing = existing_by_id.get(block_id)
                    if existing:
                        prev_props = existing.properties or {}
                        prev_url = prev_props.get('url') if isinstance(prev_props, dict) else None
                        if prev_url:
                            next_url = (
                                item['properties'].get('url')
                                if item['type'] == BlockType.IMAGE
                                else None
                            )
                            if prev_url != next_url:
                                image_candidates.append(
                                    ImageAssetRef(
                                        url=prev_url,
                                        public_id=prev_props.get('publicId'),
                                    )
                                )

                        existing.parent_id = item.get('parentId')
                        existing.type = item['type']
                        existing.properties = item['properties']
                        existing.children = item['children']
                        existing.order = item['order']
                        existing.updated_at = now
                        to_update.append(existing)
                    else:
                        to_create.append(
                            Block(
                                id=block_id,
                                user=request.user,
                                page=page,
                                parent_id=item.get('parentId'),
                                type=item['type'],
                                properties=item['properties'],
                                children=item['children'],
                                order=item['order'],
                            )
                        )

                if to_update:
                    Block.objects.bulk_update(
                        to_update,
                        ['parent_id', 'type', 'properties', 'children', 'order', 'updated_at'],
                    )
                if to_create:
                    Block.objects.bulk_create(to_create)

            page.save(update_fields=['updated_at'])

        deleted_assets = cleanup_orphaned_images(image_candidates)

        blocks = Block.objects.filter(user=request.user, page=page).order_by(
            'order', 'created_at'
        )
        return Response(
            {
                'blocks': BlockSerializer(blocks, many=True).data,
                'deletedAssets': deleted_assets,
                'syncedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
            },
            status=status.HTTP_200_OK,
        )


class BlockDetailView(APIView):
    """
    PATCH /api/blocks/:id   - Mirrors updateBlock() in blockController.ts
    DELETE /api/blocks/:id  - Mirrors deleteBlock() in blockController.ts
    """

    permission_classes = [IsAuthenticated]

    def _validate_block_id(self, block_id: str) -> str:
        if not block_id or len(block_id) > 128:
            raise ValidationError({'id': ['Block id must be between 1 and 128 characters']})
        return block_id

    def patch(self, request, block_id: str):
        block_id = self._validate_block_id(block_id)
        serializer = UpdateBlockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        block = Block.objects.filter(id=block_id, user=request.user).select_related('page').first()
        if not block:
            raise AppError(404, 'BLOCK_NOT_FOUND', 'Block not found')

        prev_props = block.properties or {}
        prev_url = prev_props.get('url') if isinstance(prev_props, dict) else None
        prev_public_id = prev_props.get('publicId') if isinstance(prev_props, dict) else None

        if 'parentId' in data:
            block.parent_id = data['parentId']
        if 'type' in data:
            block.type = data['type']
        if 'children' in data:
            block.children = data['children']
        if 'order' in data:
            block.order = data['order']
        if 'properties' in data:
            block.properties = {**prev_props, **data['properties']}

        block.save()
        block.page.save(update_fields=['updated_at'])

        if prev_url:
            next_url = (
                (block.properties or {}).get('url')
                if block.type == BlockType.IMAGE
                else None
            )
            if prev_url != next_url:
                cleanup_orphaned_images(
                    [ImageAssetRef(url=prev_url, public_id=prev_public_id)]
                )

        return Response({'block': BlockSerializer(block).data}, status=status.HTTP_200_OK)

    def delete(self, request, block_id: str):
        block_id = self._validate_block_id(block_id)
        block = Block.objects.filter(id=block_id, user=request.user).select_related('page').first()
        if not block:
            raise AppError(404, 'BLOCK_NOT_FOUND', 'Block not found')

        page = block.page
        deleted_ids = expand_subtree_block_ids(request.user, page.id, [block.id])

        blocks_to_delete = Block.objects.filter(
            user=request.user, page=page, id__in=deleted_ids
        ).values('properties')
        image_candidates: list[ImageAssetRef] = []
        for blk in blocks_to_delete:
            props = blk.get('properties') or {}
            if isinstance(props, dict) and props.get('url'):
                image_candidates.append(
                    ImageAssetRef(url=props.get('url'), public_id=props.get('publicId'))
                )

        with transaction.atomic():
            if block.parent_id:
                parent = Block.objects.filter(
                    id=block.parent_id, user=request.user, page=page
                ).first()
                if parent and isinstance(parent.children, list) and block.id in parent.children:
                    parent.children = [cid for cid in parent.children if cid != block.id]
                    parent.save(update_fields=['children', 'updated_at'])

            Block.objects.filter(
                user=request.user, page=page, id__in=deleted_ids
            ).delete()
            page.save(update_fields=['updated_at'])

        deleted_assets = cleanup_orphaned_images(image_candidates)

        return Response(
            {
                'deletedIds': deleted_ids,
                'deletedAssets': deleted_assets,
            },
            status=status.HTTP_200_OK,
        )


def _format_share_settings(page: Page) -> dict:
    recipients = page.shared_with.all().order_by('email')
    return {
        'shareMode': page.share_mode or ShareMode.PRIVATE,
        'shareToken': page.share_token,
        'sharedWith': UserSummarySerializer(recipients, many=True).data,
    }


def _resolve_recipient(identifier: str) -> User | None:
    try:
        uid = uuid.UUID(identifier)
        return User.objects.filter(id=uid).first()
    except ValueError:
        return User.objects.filter(email=identifier.lower()).first()


class PageShareSettingsView(APIView):
    """
    GET /api/pages/:id/share   - Mirrors getPageShareSettings() in shareController.ts
    PATCH /api/pages/:id/share - Mirrors updatePageShareSettings() in shareController.ts
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        page = Page.objects.filter(id=page_uuid, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        return Response(_format_share_settings(page), status=status.HTTP_200_OK)

    def patch(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        serializer = UpdatePageShareSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        page = Page.objects.filter(id=page_uuid, user=request.user).first()
        if not page:
            raise AppError(404, 'PAGE_NOT_FOUND', 'Page not found')

        if 'addRecipient' in data:
            recipient = _resolve_recipient(data['addRecipient'])
            if not recipient:
                raise AppError(
                    404,
                    'RECIPIENT_NOT_FOUND',
                    'No user account found with that email or User ID',
                )
            if recipient.id == request.user.id:
                raise AppError(
                    400,
                    'CANNOT_SHARE_WITH_SELF',
                    'You already own this page',
                )

            page.shared_with.add(recipient)

            # Automatically promote private pages to restricted when adding a recipient
            if page.share_mode == ShareMode.PRIVATE and 'shareMode' not in data:
                page.share_mode = ShareMode.RESTRICTED

        if 'removeUserId' in data:
            page.shared_with.remove(data['removeUserId'])

        if 'shareMode' in data:
            page.share_mode = data['shareMode']

        if data.get('regenerateToken'):
            page.share_token = secrets.token_hex(16)
        elif page.share_mode != ShareMode.PRIVATE and not page.share_token:
            page.share_token = secrets.token_hex(16)

        page.save()
        return Response(_format_share_settings(page), status=status.HTTP_200_OK)


class SharedWithMeView(APIView):
    """GET /api/shared-with-me - Mirrors listSharedWithMe() in shareController.ts."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        shared_pages = (
            Page.objects.filter(
                shared_with=request.user,
                is_archived=False,
                share_mode__in=[ShareMode.RESTRICTED, ShareMode.PUBLIC],
            )
            .select_related('user')
            .order_by('-updated_at')
        )

        pages_payload = []
        for p in shared_pages:
            item = SharedPageSummarySerializer(p).data
            item['owner'] = UserSummarySerializer(p.user).data if p.user else None
            pages_payload.append(item)

        return Response({'pages': pages_payload}, status=status.HTTP_200_OK)


class SharedPageBlocksView(APIView):
    """GET /api/shared-pages/:id/blocks - Mirrors getSharedPageBlocksById()."""

    permission_classes = [IsAuthenticated]

    def get(self, request, page_id: str):
        page_uuid = parse_uuid(page_id)
        page = (
            Page.objects.filter(id=page_uuid, is_archived=False)
            .select_related('user')
            .first()
        )
        if not page:
            raise AppError(404, 'SHARED_PAGE_NOT_FOUND', 'Shared page not found')

        is_owner = page.user_id == request.user.id
        is_invited = page.shared_with.filter(id=request.user.id).exists()

        if not is_owner and (not is_invited or page.share_mode == ShareMode.PRIVATE):
            raise AppError(
                403,
                'SHARED_ACCESS_DENIED',
                'You do not have view access to this note',
            )

        blocks = Block.objects.filter(page=page).order_by('order', 'created_at')
        return Response(
            {
                'page': SharedPageSummarySerializer(page).data,
                'blocks': SharedBlockSerializer(blocks, many=True).data,
                'owner': UserSummarySerializer(page.user).data if page.user else None,
                'permission': 'owner' if is_owner else 'view',
            },
            status=status.HTTP_200_OK,
        )


class SharedPageByTokenView(APIView):
    """GET /api/share/:token - Mirrors getSharedPageByToken() with optionalAuth."""

    authentication_classes = [OptionalJWTAuthentication]
    permission_classes = [AllowAny]

    def get(self, request, token: str):
        clean_token = token.strip()
        if len(clean_token) < 8 or len(clean_token) > 128:
            raise ValidationError({'token': ['Token must be between 8 and 128 characters']})

        page = (
            Page.objects.filter(share_token=clean_token, is_archived=False)
            .select_related('user')
            .first()
        )
        if not page or page.share_mode == ShareMode.PRIVATE:
            raise AppError(
                404,
                'SHARED_PAGE_NOT_FOUND',
                'Shared note link is invalid or sharing has been disabled',
            )

        is_authenticated = bool(request.user and request.user.is_authenticated)
        is_owner = False

        if page.share_mode == ShareMode.RESTRICTED:
            if not is_authenticated:
                raise AppError(
                    401,
                    'AUTH_REQUIRED_FOR_SHARED_PAGE',
                    'Sign in with an invited account to view this shared note',
                )
            is_owner = page.user_id == request.user.id
            is_invited = page.shared_with.filter(id=request.user.id).exists()
            if not is_owner and not is_invited:
                raise AppError(
                    403,
                    'SHARED_ACCESS_DENIED',
                    'Your account does not have view access to this shared note',
                )
        elif is_authenticated:
            is_owner = page.user_id == request.user.id

        blocks = Block.objects.filter(page=page).order_by('order', 'created_at')
        return Response(
            {
                'page': SharedPageSummarySerializer(page).data,
                'blocks': SharedBlockSerializer(blocks, many=True).data,
                'owner': UserSummarySerializer(page.user).data if page.user else None,
                'permission': 'owner' if is_owner else 'view',
            },
            status=status.HTTP_200_OK,
        )


class ImageUploadView(APIView):
    """POST /api/uploads/image - Mirrors uploadImage() + multer middleware."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            raise AppError(
                400,
                'NO_FILE_UPLOADED',
                'Multipart field "file" is required',
            )

        mime_type = (uploaded_file.content_type or '').lower()
        if mime_type not in ALLOWED_IMAGE_MIMES:
            raise AppError(
                400,
                'INVALID_IMAGE_TYPE',
                f'Unsupported image type "{uploaded_file.content_type}". Allowed: PNG, JPEG, WEBP, GIF.',
            )

        max_bytes = round(settings.MAX_IMAGE_SIZE_MB * 1024 * 1024)
        if uploaded_file.size > max_bytes:
            raise AppError(
                400,
                'UPLOAD_ERROR',
                'Uploaded image exceeds maximum allowed size',
            )

        storage = get_storage_adapter()
        result = storage.save_image(
            UploadedImageInput(
                data=uploaded_file.read(),
                original_name=uploaded_file.name,
                mime_type=uploaded_file.content_type,
                size=uploaded_file.size,
            )
        )
        return Response(result.to_dict(), status=status.HTTP_201_CREATED)

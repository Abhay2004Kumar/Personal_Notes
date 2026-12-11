import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models


class UserManager(BaseUserManager):
    """Custom manager for email-based User accounts (replaces Mongoose User static helpers)."""

    def create_user(self, email: str, password: str | None = None, name: str | None = None, **extra_fields):
        if not email:
            raise ValueError('Email address is required')

        normalized_email = email.strip().lower()
        derived_name = (name or '').strip() or normalized_email.split('@')[0] or 'User'

        user = self.model(
            email=normalized_email,
            name=derived_name,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str | None = None, name: str | None = None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self.create_user(email=email, password=password, name=name, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """
    PostgreSQL User model mirroring backend/src/models/User.ts.

    Note: AbstractBaseUser already provides `password` (hashed) and `last_login`.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(max_length=320, unique=True, db_index=True)
    name = models.CharField(max_length=120)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['name']

    class Meta:
        db_table = 'users'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return self.email


class ShareMode(models.TextChoices):
    PRIVATE = 'private', 'Private'
    RESTRICTED = 'restricted', 'Restricted'
    PUBLIC = 'public', 'Public'


class Page(models.Model):
    """
    PostgreSQL Page model mirroring backend/src/models/Page.ts.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='pages',
        db_index=True,
    )
    title = models.CharField(max_length=500, default='Untitled', blank=True)
    icon = models.CharField(max_length=64, null=True, blank=True, default='📄')
    cover_url = models.CharField(max_length=2048, null=True, blank=True, default=None)
    parent_page = models.ForeignKey(
        'self',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='child_pages',
        db_index=True,
    )
    is_archived = models.BooleanField(default=False, db_index=True)

    # Sharing fields (endpoints will be wired up in Step 5)
    share_mode = models.CharField(
        max_length=16,
        choices=ShareMode.choices,
        default=ShareMode.PRIVATE,
        db_index=True,
    )
    share_token = models.CharField(max_length=128, null=True, blank=True, unique=True)
    shared_with = models.ManyToManyField(
        User,
        related_name='shared_pages',
        blank=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'pages'
        ordering = ['-updated_at', '-created_at']
        indexes = [
            models.Index(fields=['user', 'is_archived', '-updated_at']),
            models.Index(fields=['user', 'parent_page', 'is_archived']),
            models.Index(fields=['is_archived', 'share_mode']),
        ]

    def __str__(self) -> str:
        return f'{self.title} ({self.id})'


def generate_uuid_str() -> str:
    return str(uuid.uuid4())


def default_block_properties() -> dict:
    return {'text': ''}


class BlockType(models.TextChoices):
    PAGE = 'page', 'Page'
    PARAGRAPH = 'paragraph', 'Paragraph'
    H1 = 'h1', 'Heading 1'
    H2 = 'h2', 'Heading 2'
    H3 = 'h3', 'Heading 3'
    BULLETED_LIST = 'bulleted_list', 'Bulleted List'
    NUMBERED_LIST = 'numbered_list', 'Numbered List'
    TO_DO = 'to_do', 'To-Do'
    CODE = 'code', 'Code'
    QUOTE = 'quote', 'Quote'
    DIVIDER = 'divider', 'Divider'
    IMAGE = 'image', 'Image'


class Block(models.Model):
    """
    PostgreSQL Block model mirroring backend/src/models/Block.ts.

    Uses JSONField (PostgreSQL JSONB) for flexible block `properties` and ordered
    `children` IDs while keeping relational foreign keys to `User` and `Page`.
    """

    id = models.CharField(
        primary_key=True,
        max_length=128,
        default=generate_uuid_str,
        editable=False,
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='blocks',
        db_index=True,
    )
    page = models.ForeignKey(
        Page,
        on_delete=models.CASCADE,
        related_name='blocks',
        db_index=True,
    )
    parent_id = models.CharField(
        max_length=128,
        null=True,
        blank=True,
        default=None,
        db_index=True,
    )
    type = models.CharField(
        max_length=32,
        choices=BlockType.choices,
        default=BlockType.PARAGRAPH,
    )
    properties = models.JSONField(default=default_block_properties)
    children = models.JSONField(default=list)
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'blocks'
        ordering = ['order', 'created_at']
        indexes = [
            models.Index(fields=['user', 'page', 'parent_id', 'order']),
        ]

    def __str__(self) -> str:
        return f'{self.type} ({self.id})'

from django.contrib import admin

from .models import Block, Page, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ('email', 'name', 'is_staff', 'created_at')
    search_fields = ('email', 'name')
    ordering = ('-created_at',)


@admin.register(Page)
class PageAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'is_archived', 'share_mode', 'updated_at')
    list_filter = ('is_archived', 'share_mode')
    search_fields = ('title', 'user__email')
    ordering = ('-updated_at',)


@admin.register(Block)
class BlockAdmin(admin.ModelAdmin):
    list_display = ('id', 'type', 'page', 'order', 'updated_at')
    list_filter = ('type',)
    search_fields = ('id', 'page__title')
    ordering = ('page', 'order')

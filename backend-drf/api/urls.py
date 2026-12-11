from django.urls import path

from .views import (
    BlockBatchSyncView,
    BlockDetailView,
    CurrentUserView,
    HealthCheckView,
    ImageUploadView,
    LoginView,
    PageBlocksView,
    PageDetailView,
    PageListCreateView,
    PageShareSettingsView,
    RegisterView,
    SharedPageBlocksView,
    SharedPageByTokenView,
    SharedWithMeView,
)

# Mirrors createApiRouter() in backend/src/routes/index.ts
urlpatterns = [
    # Public & optional-auth routes
    path('health', HealthCheckView.as_view(), name='health'),
    path('auth/register', RegisterView.as_view(), name='auth-register'),
    path('auth/login', LoginView.as_view(), name='auth-login'),
    path('share/<str:token>', SharedPageByTokenView.as_view(), name='share-by-token'),

    # Authenticated routes
    path('auth/me', CurrentUserView.as_view(), name='auth-me'),
    path('pages', PageListCreateView.as_view(), name='page-list-create'),
    path('pages/<str:page_id>', PageDetailView.as_view(), name='page-detail'),
    path('pages/<str:page_id>/blocks', PageBlocksView.as_view(), name='page-blocks'),
    path('pages/<str:page_id>/share', PageShareSettingsView.as_view(), name='page-share'),
    path('shared-with-me', SharedWithMeView.as_view(), name='shared-with-me'),
    path(
        'shared-pages/<str:page_id>/blocks',
        SharedPageBlocksView.as_view(),
        name='shared-page-blocks',
    ),
    path('blocks/batch', BlockBatchSyncView.as_view(), name='blocks-batch'),
    path('blocks/<str:block_id>', BlockDetailView.as_view(), name='block-detail'),
    path('uploads/image', ImageUploadView.as_view(), name='upload-image'),
]

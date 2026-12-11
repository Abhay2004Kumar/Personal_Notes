"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve


def serve_upload(request, path: str):
    return serve(request, path, document_root=settings.UPLOAD_DIR)


urlpatterns = [
    path('admin/', admin.site.urls),
    # Mirrors app.use('/api', createApiRouter()) in backend/src/app.ts
    path('api/', include('api.urls')),
    # Mirrors app.use('/uploads', express.static(env.UPLOAD_DIR)) in backend/src/app.ts
    re_path(r'^uploads/(?P<path>.*)$', serve_upload),
]

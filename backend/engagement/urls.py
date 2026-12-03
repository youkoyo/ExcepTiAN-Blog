"""Route requests about the authenticated user through one API namespace."""

from django.urls import path

from . import views
from .public_profiles import PublicAuthorResource

# me 表示服务端从会话确定用户。清单详情只接收内容 ID，无需让浏览器提交用户 ID。
urlpatterns = [
    path("authors/<uuid:public_id>", PublicAuthorResource.as_view()),
    path("me/profile", views.ProfileResource.as_view()),
    path("me/preferences", views.PreferencesResource.as_view()),
    path("me/interests", views.InterestsResource.as_view()),
    path("me/interests/search", views.SearchInterestsResource.as_view()),
    path("me/library", views.LibraryResource.as_view()),
    path("me/library/<int:content_id>", views.LibraryEntry.as_view()),
    path("me/recommendations", views.RecommendationResource.as_view()),
]

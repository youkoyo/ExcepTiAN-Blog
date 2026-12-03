"""Keep content API routes scoped to their domain."""

from django.urls import path

from . import comment_notifications, image_views, views

# blog.urls 把本模块挂到 /api/v1/ 下，此处只写省略前缀后的子路径。
# as_view() 把类转换成 Django 可调用的视图，再按 HTTP 方法分发到 get、post 等方法。
urlpatterns = [
    path("contents", views.ContentList.as_view()),
    path("contents/<slug:slug>", views.ContentDetail.as_view()),
    path("contents/<slug:slug>/comments", views.CommentList.as_view()),
    path("comments/<int:pk>", views.CommentDetail.as_view()),
    path("me/comment-replies", comment_notifications.ReplyInbox.as_view()),
    path(
        "me/comment-replies/<int:pk>",
        comment_notifications.ReadReplyNotification.as_view(),
    ),
    path("tags", views.TagsView.as_view()),
    path("studio/contents", views.StudioList.as_view()),
    path("studio/contents/<int:pk>", views.StudioDetail.as_view()),
    path("studio/contents/<int:pk>/transitions", views.StudioTransition.as_view()),
    path("studio/preview", views.StudioPreview.as_view()),
    path("studio/images", image_views.StudioImage.as_view()),
    path("media/<uuid:image_id>", image_views.media_image),
]

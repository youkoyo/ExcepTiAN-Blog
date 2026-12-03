"""List and acknowledge public replies addressed to the signed-in reader."""

from django.db.models import F, QuerySet
from django.db.models.functions import Coalesce, Now
from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from blog.api import PagePagination

from .models import Comment, Content
from .search import public_comments
from .serializers import comment_excerpt, public_name


def received_replies(user_id: int) -> QuerySet[Comment]:
    """Derive notifications from live replies so moderation revokes access."""
    return (
        public_comments()
        .filter(
            content__kind=Content.Kind.ARTICLE,
            reply_to__owner_id=user_id,
            reply_to__status=Comment.State.APPROVED,
            reply_to__content_id=F("content_id"),
        )
        .exclude(owner_id=user_id)
    )


class ReplyNotification(serializers.ModelSerializer):
    article_slug = serializers.SlugField(source="content.slug")
    article_title = serializers.CharField(source="content.published.title")
    author = serializers.SerializerMethodField()
    excerpt = serializers.SerializerMethodField()
    read = serializers.SerializerMethodField()

    def get_author(self, instance: Comment) -> str:
        return public_name(instance.owner)

    def get_excerpt(self, instance: Comment) -> str:
        return comment_excerpt(instance.body)

    def get_read(self, instance: Comment) -> bool:
        return instance.reply_read_at is not None

    class Meta:
        model = Comment
        fields = [
            "id",
            "article_slug",
            "article_title",
            "author",
            "excerpt",
            "read",
            "created_at",
        ]


class ReplyInboxPagination(PagePagination):
    def get_paginated_response(self, data):
        response = super().get_paginated_response(data)
        response.data["unread_count"] = self.page.paginator.object_list.filter(
            reply_read_at__isnull=True
        ).count()
        return response

    def get_paginated_response_schema(self, schema):
        result = super().get_paginated_response_schema(schema)
        result["properties"]["unread_count"] = {"type": "integer", "minimum": 0}
        result["required"].append("unread_count")
        return result


class ReplyInbox(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ReplyNotification
    pagination_class = ReplyInboxPagination

    def get_queryset(self):
        return (
            received_replies(self.request.user.pk)
            .select_related("content__published", "owner__profile")
            .only(
                "body",
                "created_at",
                "reply_read_at",
                "content__slug",
                "content__published__title",
                "owner__profile__display_name",
            )
            .order_by("-created_at", "-id")
        )


class ReadReplyNotification(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ReplyNotification

    @extend_schema(request=None, responses={204: None})
    def patch(self, request, pk: int):
        # 仅更新属于当前收件人的可见回复，重复标记保留第一次的已读时间。
        updated = (
            received_replies(request.user.pk)
            .filter(pk=pk)
            .update(reply_read_at=Coalesce("reply_read_at", Now()))
        )
        if not updated:
            raise Http404
        return Response(status=status.HTTP_204_NO_CONTENT)

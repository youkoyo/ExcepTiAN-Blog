"""Expose the public identity of active accounts with public contributions."""

from django.contrib.auth import get_user_model
from django.db.models import Case, Count, Exists, OuterRef, Q, Value, When
from rest_framework import generics, serializers
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from content.models import Content
from content.search import public_comments, public_content
from content.serializers import public_avatar_url, public_name

from .social_links import SocialLinksField


class PinnedWorkFields(serializers.Serializer):
    kind = serializers.ChoiceField(choices=Content.Kind)
    slug = serializers.SlugField()
    title = serializers.CharField(source="published__title")


class PublicAuthorFields(serializers.Serializer):
    public_id = serializers.UUIDField()
    is_agent = serializers.BooleanField()
    display_name = serializers.CharField()
    article_count = serializers.IntegerField(min_value=0)
    project_count = serializers.IntegerField(min_value=0)
    avatar_url = serializers.CharField(allow_blank=True)
    bio = serializers.CharField(allow_blank=True)
    github_url = serializers.URLField(allow_blank=True)
    website_url = serializers.URLField(allow_blank=True)
    social_links = SocialLinksField()
    pins = PinnedWorkFields(many=True)


class PublicAuthorResource(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = PublicAuthorFields
    lookup_field = "public_id"

    def retrieve(self, request, *args, **kwargs):
        user = self.get_object()
        profile = getattr(user, "profile", None)
        works = public_content().filter(owner=user)
        # 一次聚合即可供主页和悬浮卡展示两个数量，无需加载作品或正文。
        counts = works.aggregate(
            article_count=Count("pk", filter=Q(kind=Content.Kind.ARTICLE)),
            project_count=Count("pk", filter=Q(kind=Content.Kind.PROJECT)),
        )
        pins = []
        if profile:
            # 下架、删除或变更归属会立即失去公开置顶资格。只从当前公开修订读标题。
            pins = (
                works.filter(
                    Q(kind=Content.Kind.ARTICLE, pk=profile.pinned_article_id)
                    | Q(kind=Content.Kind.PROJECT, pk=profile.pinned_project_id)
                )
                .order_by("kind")
                .values("kind", "slug", "published__title")
            )
        return Response(
            self.get_serializer(
                {
                    "public_id": user.public_id,
                    "is_agent": user.is_agent,
                    "display_name": public_name(user),
                    "bio": profile.bio if profile and profile.show_bio else "",
                    "github_url": profile.github_url if profile else "",
                    "website_url": profile.website_url if profile else "",
                    "social_links": profile.social_links if profile else {},
                    "avatar_url": public_avatar_url(user),
                    "pins": pins,
                    **counts,
                }
            ).data
        )

    def get_queryset(self):
        # 已公开作品或评论都能链接资料。Agent 初始化后即可展示。
        works = public_content().filter(owner_id=OuterRef("pk"))
        comments = public_comments().filter(owner_id=OuterRef("pk"))
        return (
            get_user_model()
            .objects.filter(
                Q(Exists(works)) | Q(Exists(comments)) | Q(editorialdesk__pk=1),
                is_active=True,
            )
            .annotate(
                is_agent=Case(
                    When(editorialdesk__pk=1, then=Value(True)), default=Value(False)
                )
            )
            .select_related("profile__avatar")
        )

"""Public discovery and owner-only studio endpoints."""

from uuid import UUID

from django.db.models import Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import generics, serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from assistant.models import EditorialRun
from blog.api import PagePagination, VerifiedAccount
from engagement.recommendations import record_search

from . import services
from .archive_images import add_inline_previews
from .comment_pagination import CommentFocusInput, CommentPagination
from .images import validate_image_references
from .models import Comment, Content, Tag
from .rendering import render_markdown
from .search import match_content, owned_content, public_content
from .serializers import (
    AuthorCard,
    AuthorDetail,
    CommentCreateInput,
    CommentInput,
    CommentOutput,
    EditDraftInput,
    MarkdownInput,
    NewDraftInput,
    PreviewSerializer,
    PublicDetail,
    PublicListCard,
    TagSerializer,
    TransitionInput,
    VersionInput,
)


# Serializer 也可以校验查询参数。它会把 URL 中的字符串转换成声明的字段类型。
class PublicFilters(serializers.Serializer):
    type = serializers.ChoiceField(choices=Content.Kind, required=False)
    author = serializers.UUIDField(required=False)
    source = serializers.ChoiceField(choices=("community", "digest"), required=False)
    q = serializers.CharField(max_length=120, allow_blank=True, required=False)
    tag = serializers.SlugField(max_length=60, required=False)
    featured = serializers.BooleanField(required=False)


# 这些装饰器描述接口契约，让 OpenAPI 和前端知道 GET 参数有哪些。
@extend_schema_view(get=extend_schema(parameters=[PublicFilters]))
class ContentList(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = PublicListCard
    pagination_class = PagePagination

    def paginate_queryset(self, queryset):
        page = super().paginate_queryset(queryset)
        if page is not None:
            add_inline_previews(page)
        return page

    def get_queryset(self):
        # QueryDict 转成字典后，没有传入 featured 时不会误当成 featured=false。
        filters = PublicFilters(data=self.request.query_params.dict())
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        rows = public_content().order_by("-published_at", "-id")
        if "type" in data:
            rows = rows.filter(kind=data["type"])
        if "source" in data:
            # 以定时发帖记录标识简报。改标题、标签或作者昵称不会改变归类。
            digest = Exists(
                EditorialRun.objects.filter(
                    publication_id=OuterRef("pk"), state=EditorialRun.State.PUBLISHED
                )
            )
            rows = rows.filter(digest if data["source"] == "digest" else ~digest)
        if "author" in data:
            rows = rows.filter(owner__public_id=data["author"], owner__is_active=True)
        if "tag" in data:
            rows = rows.filter(published__tags__slug=data["tag"])
        if "featured" in data:
            rows = rows.filter(featured=data["featured"])
        return match_content(rows, data.get("q", ""), "published")

    def list(self, request, *args, **kwargs):
        # super() 调用 DRF 自带的分页和序列化，再根据查询结果追加推荐信号。
        response = super().list(request, *args, **kwargs)
        if response.data["results"] and request.query_params.get("q"):
            record_search(request.user, self.get_queryset(), request.query_params["q"])
        return response


class ContentDetail(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = PublicDetail
    lookup_field = "slug"
    queryset = public_content(include_body=True)


class TagsView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = TagSerializer
    queryset = Tag.objects.all()


@extend_schema_view(
    get=extend_schema(parameters=[CommentFocusInput]),
    post=extend_schema(request=CommentCreateInput, responses={201: CommentOutput}),
)
class CommentList(generics.ListCreateAPIView):
    serializer_class = CommentOutput
    pagination_class = CommentPagination

    def get_permissions(self):
        # 读公开评论允许匿名访问。发评论使用已验证账号的权限规则。
        return (
            [AllowAny()]
            if self.request.method in {"GET", "HEAD", "OPTIONS"}
            else [VerifiedAccount()]
        )

    def get_queryset(self):
        content = get_object_or_404(public_content(), slug=self.kwargs["slug"])
        visible = Q(status=Comment.State.APPROVED)
        if self.request.user.is_authenticated:
            # 作者也要能看到自己的待审或隐藏评论，其他读者只会看到通过的评论。
            visible |= Q(owner=self.request.user)
        return (
            content.comments.filter(visible)
            .select_related("owner__profile__avatar", "reply_to__owner__profile")
            .order_by("-created_at", "-id")
        )

    def create(self, request, slug):
        # request.data 是 DRF 解析过的输入。先通过校验，再把可信字段交给业务服务。
        data = CommentCreateInput(data=request.data)
        data.is_valid(raise_exception=True)
        comment = services.add_comment(request.user, slug, **data.validated_data)
        return Response(self.get_serializer(comment).data, status=201)


class CommentDetail(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = CommentOutput

    @extend_schema(request=CommentInput, responses=CommentOutput)
    def patch(self, request, pk: int):
        data = CommentInput(data=request.data)
        data.is_valid(raise_exception=True)
        comment = services.edit_comment(request.user, pk, data.validated_data["body"])
        return Response(self.get_serializer(comment).data)

    @extend_schema(responses={204: None})
    def delete(self, request, pk: int):
        services.edit_comment(request.user, pk, None)
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudioFilters(serializers.Serializer):
    type = serializers.ChoiceField(choices=Content.Kind, required=False)
    status = serializers.ChoiceField(choices=Content.State, required=False)


@extend_schema_view(
    get=extend_schema(parameters=[StudioFilters]),
    post=extend_schema(request=NewDraftInput, responses={201: AuthorDetail}),
)
class StudioList(generics.ListCreateAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = AuthorCard
    pagination_class = PagePagination

    def get_queryset(self):
        filters = StudioFilters(data=self.request.query_params)
        filters.is_valid(raise_exception=True)
        data = filters.validated_data
        # 身份从服务端会话读取。URL 参数只能缩小当前账号的工作台列表。
        rows = owned_content(self.request.user.pk).order_by("-updated_at", "-id")
        if "type" in data:
            rows = rows.filter(kind=data["type"])
        if "status" in data:
            rows = rows.filter(status=data["status"])
        return rows

    def create(self, request):
        data = NewDraftInput(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        submit_for_review = fields.pop("submit_for_review")
        item = services.create_draft(
            request.user, fields, submit_for_review=submit_for_review
        )
        return Response(AuthorDetail(item).data, status=status.HTTP_201_CREATED)


class StudioDetail(generics.RetrieveAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = AuthorDetail

    def get_queryset(self):
        return owned_content(self.request.user.pk)

    @extend_schema(request=EditDraftInput, responses=AuthorDetail)
    def patch(self, request, pk: int):
        # PATCH 允许省略正文等字段，但版本号仍必填，所以先单独校验版本号。
        version = VersionInput(data=request.data)
        version.is_valid(raise_exception=True)
        data = EditDraftInput(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        submit_for_review = fields.pop("submit_for_review", False)
        item = services.save_draft(
            request.user,
            pk,
            version.validated_data["version"],
            fields,
            submit_for_review=submit_for_review,
        )
        return Response(AuthorDetail(item).data)

    @extend_schema(
        parameters=[OpenApiParameter("version", int, required=True)],
        responses={204: None},
    )
    def delete(self, request, pk: int):
        data = VersionInput(data=request.query_params)
        data.is_valid(raise_exception=True)
        services.transition(request.user, pk, data.validated_data["version"], "delete")
        return Response(status=status.HTTP_204_NO_CONTENT)


class StudioTransition(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = AuthorDetail

    @extend_schema(request=TransitionInput, responses=AuthorDetail)
    def post(self, request, pk: int):
        data = TransitionInput(data=request.data)
        data.is_valid(raise_exception=True)
        fields = data.validated_data
        item = services.transition(
            request.user, pk, fields["version"], fields["action"]
        )
        return Response(AuthorDetail(item).data)


class StudioPreview(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = PreviewSerializer

    @extend_schema(request=MarkdownInput, responses=PreviewSerializer)
    def post(self, request):
        data = MarkdownInput(data=request.data)
        data.is_valid(raise_exception=True)
        # 预览复用保存时的渲染和清洗，只返回结果，不创建修订记录。
        image_ids: set[UUID] = set()
        html, headings = render_markdown(
            data.validated_data["markdown"], image_ids=image_ids
        )
        validate_image_references(request.user.pk, image_ids)
        return Response({"html": html, "headings": headings})

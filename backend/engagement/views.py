"""Read and update preferences, bookmarks, and recommendations for the session owner."""

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers
from rest_framework.response import Response

from blog.api import PagePagination, VerifiedAccount
from content.search import public_content
from content.serializers import ContentCard

from .models import LibraryItem, Profile, UserInterest
from .profile_settings import ProfileFields
from .recommendations import SEARCH_RESULT_LIMIT, recommend, record_search_matches


class PreferencesFields(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ["personalized"]


class ProfileResource(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = ProfileFields

    def get(self, request):
        # Profile() 只是内存对象。用户还没保存过资料时，可以返回默认值而不写数据库。
        profile = Profile.objects.filter(user=request.user).first() or Profile(
            user=request.user
        )
        return Response(self.get_serializer(profile).data)

    @transaction.atomic
    def patch(self, request):
        # 偏好更新和兴趣记录、清空共用 Profile 行锁，避免同一用户的操作交叉执行。
        instance, _ = Profile.objects.select_for_update().get_or_create(
            user=request.user
        )
        data = self.get_serializer(instance, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)


class PreferencesResource(ProfileResource):
    # 复用父类的读取和部分更新流程，只替换允许读写的字段。
    serializer_class = PreferencesFields


class InterestsResource(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]

    @extend_schema(responses={204: None})
    @transaction.atomic
    def delete(self, request):
        # 清空兴趣只删除主题权重，个性化开关仍由设置页单独控制。
        Profile.objects.select_for_update().get_or_create(user=request.user)
        UserInterest.objects.filter(user=request.user).delete()
        return Response(status=204)


class SearchInterestInput(serializers.Serializer):
    # Shiro 只发实际展示的公开内容 ID，筛选词不会随着这个写请求提交。
    content_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=2**63 - 1),
        min_length=1,
        max_length=SEARCH_RESULT_LIMIT,
    )


class SearchInterestsResource(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = SearchInterestInput

    @extend_schema(responses={204: None})
    def post(self, request):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        # 重新校验公开性。下架或私有稿件的 ID 即使被伪造，也不能形成兴趣。
        matches = public_content().filter(pk__in=data.validated_data["content_ids"])
        record_search_matches(request.user, matches)
        return Response(status=204)


class LibraryFields(serializers.ModelSerializer):
    class Meta:
        model = LibraryItem
        fields = ["bookmarked", "reading"]


class LibraryRow(LibraryFields):
    content = ContentCard()

    class Meta(LibraryFields.Meta):
        fields = [*LibraryFields.Meta.fields, "content"]


class LibraryResource(generics.ListAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = LibraryRow
    pagination_class = PagePagination

    @extend_schema(
        parameters=[OpenApiParameter("view", str, enum=["bookmarks", "reading"])]
    )
    def get(self, request):
        return super().get(request)

    def get_queryset(self):
        mode = self.request.query_params.get("view", "bookmarks")
        # data 层复用公开内容查询作为子查询，让下架内容自动从清单结果里消失。
        rows = (
            LibraryItem.objects.filter(
                user=self.request.user, content_id__in=public_content().values("id")
            )
            .select_related("content__published", "content__owner__profile")
            .prefetch_related("content__published__tags")
            # 列表序列化只用摘要和标签，避免将每篇正文和检索向量一并载入内存。
            .defer(
                "content__published__markdown",
                "content__published__html",
                "content__published__headings",
                "content__published__search_vector",
                "content__owner__password",
            )
        )
        if mode == "bookmarks":
            rows = rows.filter(bookmarked=True)
        elif mode == "reading":
            rows = rows.exclude(reading="")
        else:
            raise serializers.ValidationError({"view": "未知的清单类型。"})
        return rows.order_by("-updated_at", "-id")


class LibraryEntry(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = LibraryFields

    def get(self, request, content_id: int):
        # 尚未收藏时返回默认空状态，不需要预先为每位读者创建一条记录。
        get_object_or_404(public_content(), pk=content_id)
        value = LibraryItem.objects.filter(
            user=request.user, content_id=content_id
        ).first()
        return Response(self.get_serializer(value or LibraryItem()).data)

    @transaction.atomic
    def patch(self, request, content_id: int):
        get_object_or_404(public_content(), pk=content_id)
        instance, _ = LibraryItem.objects.select_for_update().get_or_create(
            user=request.user, content_id=content_id
        )
        # partial=True 只更新提交的字段，切换收藏时保持原来的阅读状态。
        payload = self.get_serializer(instance, data=request.data, partial=True)
        payload.is_valid(raise_exception=True)
        payload.save()
        return Response(payload.data)


class Recommendation(serializers.Serializer):
    content = ContentCard()
    reason = serializers.CharField()
    topics = serializers.ListField(child=serializers.CharField())


class RecommendationResource(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    serializer_class = Recommendation

    @extend_schema(responses=Recommendation(many=True))
    def get(self, request):
        rows = recommend(request.user.pk)
        return Response(self.get_serializer(rows, many=True).data)

"""Locate a visible comment's page using the same ordering as the list."""

from django.db.models import Q
from rest_framework import serializers

from blog.api import PagePagination


class CommentFocusInput(serializers.Serializer):
    focus = serializers.IntegerField(min_value=1, max_value=2**53 - 1, required=False)


class CommentPagination(PagePagination):
    def get_page_number(self, request, paginator):
        data = CommentFocusInput(data=request.query_params)
        data.is_valid(raise_exception=True)
        focus = data.validated_data.get("focus")
        if focus is None:
            return super().get_page_number(request, paginator)
        visible = paginator.object_list
        target = visible.filter(pk=focus).values_list("created_at", flat=True).first()
        if target is None:
            return 1
        # 时间相同用主键确定顺序，与列表排序一致，查询始终在可见范围内。
        newer = visible.filter(
            Q(created_at__gt=target) | Q(created_at=target, pk__gt=focus)
        ).count()
        return newer // paginator.per_page + 1

    def get_paginated_response(self, data):
        response = super().get_paginated_response(data)
        response.data["page"] = self.page.number
        return response

    def get_paginated_response_schema(self, schema):
        result = super().get_paginated_response_schema(schema)
        result["properties"]["page"] = {"type": "integer", "minimum": 1}
        result["required"].append("page")
        return result

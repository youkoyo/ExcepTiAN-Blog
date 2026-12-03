"""Expose a verified upload endpoint and permission-checked image reads."""

from uuid import UUID

from django.http import Http404, HttpRequest, HttpResponse
from django.views.decorators.http import require_safe
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema, extend_schema_field
from rest_framework import generics, serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from blog.api import VerifiedAccount

from .image_paths import image_url
from .images import MAX_UPLOAD_BYTES, can_read_image, save_image
from .models import ImageAsset


@extend_schema_field(OpenApiTypes.BINARY)
class UploadFileField(serializers.FileField):
    """Describe the multipart input as binary in the OpenAPI request."""


class ImageInput(serializers.Serializer):
    file = UploadFileField()


class ImageOutput(serializers.Serializer):
    id = serializers.UUIDField()
    url = serializers.CharField()


class StudioImage(generics.GenericAPIView):
    permission_classes = [VerifiedAccount]
    parser_classes = [MultiPartParser]
    serializer_class = ImageInput

    @extend_schema(request=ImageInput, responses={201: ImageOutput})
    def post(self, request):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        asset = save_image(request.user, data.validated_data["file"])
        return Response(
            {"id": str(asset.pk), "url": image_url(asset.pk)},
            status=status.HTTP_201_CREATED,
        )


@require_safe
def media_image(request: HttpRequest, image_id: UUID) -> HttpResponse:
    """Open a file only after checking the requested publication and viewer."""
    asset = ImageAsset.objects.filter(pk=image_id).first()
    if asset is None or not can_read_image(request.user, asset):
        raise Http404
    try:
        # 单个文件已限制在 5 MB 内。同步视图读取有限字节，避免 ASGI 缓冲同步流迭代器。
        with asset.file.open("rb") as stored:
            data = stored.read(MAX_UPLOAD_BYTES + 1)
    except FileNotFoundError as exc:
        raise Http404 from exc
    if len(data) > MAX_UPLOAD_BYTES:
        raise Http404
    response = HttpResponse(data, content_type="image/webp")
    response["X-Content-Type-Options"] = "nosniff"
    return response

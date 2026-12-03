"""Expose front-page metadata and feeds from configured identity and public content."""

from xml.etree import ElementTree as ET

from django.conf import settings
from django.http import HttpResponse
from django.utils.feedgenerator import Rss201rev2Feed
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import SiteCopy
from .search import public_content


class SiteCopyFields(serializers.Serializer):
    welcome = serializers.CharField()
    quotes = serializers.ListField(child=serializers.CharField())
    about_title = serializers.CharField(allow_blank=True)
    about = serializers.CharField()


class SiteInfoQuery(serializers.Serializer):
    locale = serializers.ChoiceField(choices=SiteCopy.Locale, default="zh")


class SiteInfo(serializers.Serializer):
    name = serializers.CharField()
    owner = serializers.CharField()
    contact = serializers.CharField(allow_blank=True)
    github = serializers.CharField(allow_blank=True)
    copy = SiteCopyFields(allow_null=True)


class SiteView(GenericAPIView):
    permission_classes = [AllowAny]
    serializer_class = SiteInfo

    @extend_schema(parameters=[SiteInfoQuery], responses=SiteInfo)
    def get(self, request):
        query = SiteInfoQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        copy = SiteCopy.objects.filter(locale=query.validated_data["locale"]).first()
        return Response(
            {
                "name": settings.BLOG_SITE_NAME,
                "owner": settings.BLOG_OWNER_NAME,
                "contact": settings.BLOG_CONTACT_EMAIL,
                "github": settings.BLOG_GITHUB_URL,
                "copy": {
                    "welcome": copy.welcome,
                    "quotes": copy.quotes.splitlines(),
                    "about_title": copy.about_title,
                    "about": copy.about,
                }
                if copy
                else None,
            }
        )


def public_path(kind: str, slug: str) -> str:
    # RSS、站点地图和小管家引用共用这套公开路径规则。
    section = "projects" if kind == "project" else "blog"
    return f"/{section}/{slug}"


def rss(request):
    # RSS 客户端需要绝对地址。build_absolute_uri 根据当前请求补上协议和域名。
    base = request.build_absolute_uri("/")
    feed = Rss201rev2Feed(
        title=settings.BLOG_SITE_NAME,
        link=base,
        description="文章与项目更新",
        language="zh-CN",
    )
    for item in public_content().order_by("-published_at", "-id")[:30]:
        link = request.build_absolute_uri(public_path(item.kind, item.slug))
        feed.add_item(
            title=item.published.title,
            description=item.published.summary,
            link=link,
            unique_id=link,
            pubdate=item.published_at,
        )
    return HttpResponse(
        feed.writeString("utf-8"), content_type="application/rss+xml; charset=utf-8"
    )


def sitemap(request):
    root = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    paths = ["/", "/blog", "/projects", "/about"]
    # values_list 只查构造地址需要的两列，生成站点地图时不用把文章正文加载到内存。
    urls = public_content().order_by("-published_at").values_list("kind", "slug")[:5000]
    paths.extend(public_path(kind, slug) for kind, slug in urls)
    for path in paths:
        entry = ET.SubElement(root, "url")
        ET.SubElement(entry, "loc").text = request.build_absolute_uri(path)
    return HttpResponse(
        ET.tostring(root, encoding="utf-8", xml_declaration=True),
        content_type="application/xml; charset=utf-8",
    )

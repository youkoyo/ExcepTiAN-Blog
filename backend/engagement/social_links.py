"""Validate and display only recognized profile links on their platform hosts."""

from urllib.parse import urlsplit

from rest_framework import serializers

# 精确匹配域名，避免一个带平台图标的链接指向仿冒域名。
SOCIAL_HOSTS = {
    "bilibili": {"space.bilibili.com", "www.bilibili.com", "bilibili.com"},
    "x": {"x.com", "www.x.com", "twitter.com", "www.twitter.com"},
    "weibo": {"weibo.com", "www.weibo.com", "m.weibo.cn", "weibo.cn"},
    "gitee": {"gitee.com", "www.gitee.com"},
    "linkedin": {"linkedin.com", "www.linkedin.com", "cn.linkedin.com"},
    "juejin": {"juejin.cn", "www.juejin.cn"},
    "zhihu": {"zhihu.com", "www.zhihu.com", "zhuanlan.zhihu.com"},
    "csdn": {"blog.csdn.net", "www.csdn.net", "csdn.net"},
}


def is_platform_url(platform: str, link: str) -> bool:
    """Match an HTTPS URL with an exact hostname and no added credentials or port."""
    try:
        url = urlsplit(link)
        return url.scheme == "https" and url.netloc.lower() in SOCIAL_HOSTS[platform]
    except ValueError:
        return False


class SocialLinksField(serializers.DictField):
    """Treat the submitted links as one replacement, omitting cleared platforms."""

    child = serializers.URLField(max_length=200, allow_blank=True)

    def to_internal_value(self, data):
        values = super().to_internal_value(data)
        if values.keys() - SOCIAL_HOSTS.keys():
            raise serializers.ValidationError("提交了未支持的社交平台。")
        if any(
            link and not is_platform_url(platform, link)
            for platform, link in values.items()
        ):
            raise serializers.ValidationError("请填写对应平台的 HTTPS 链接。")
        return {platform: link for platform, link in values.items() if link}

    def to_representation(self, value):
        # 编辑页和公开页共用校验，旧版本或管理员写入的无效链接也不会被点亮。
        return (
            {
                platform: link
                for platform, link in value.items()
                if platform in SOCIAL_HOSTS
                and isinstance(link, str)
                and is_platform_url(platform, link)
            }
            if isinstance(value, dict)
            else {}
        )

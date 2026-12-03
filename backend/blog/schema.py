"""Limit the OpenAPI document to versioned JSON business endpoints."""


def business_endpoints(endpoints):
    # DRF Spectacular 传入的是端点元组，第一项是路径。只为业务 API 生成前端契约。
    return [endpoint for endpoint in endpoints if endpoint[0].startswith("/api/v1/")]

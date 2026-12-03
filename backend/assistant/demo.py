"""Deterministic local upstream for demonstrating the same tools without external calls."""

import asyncio
import json
import re
from collections.abc import AsyncIterator

from .external import InvalidExternalLink, external_url
from .pricing import ModelCost
from .stream import (
    TOOL_FAILURES,
    TOOL_PROGRESS,
    ChatRequest,
    StreamEvent,
    StreamUsage,
    execute,
)


def demo_tool(message: str) -> tuple[str, dict]:
    # Explicit IDs are supported for repeatable local editing and moderation exercises.
    target = re.search(r"#(\d+)", message)
    if target:
        # 正则的第一个捕获组是 # 后面的数字。显式 ID 便于在本地重复验收同一个操作。
        content_id = int(target[1])
        for words, operation in [
            (("删除", "移除"), "delete"),
            (("下架",), "archive"),
            (("投稿", "提交", "发表"), "submit"),
            (("修改", "更新", "改写"), "edit"),
        ]:
            if any(word in message for word in words):
                args = {"content_id": content_id, "operation": operation}
                if operation == "edit":
                    suffix = re.split(r"[：:]", message, maxsplit=1)
                    if len(suffix) > 1 and suffix[1].strip():
                        args["markdown"] = suffix[1].strip()
                return "propose_change", args
        return "read_mine", {"content_id": content_id}
    if "推荐" in message:
        return "recommend", {}
    if any(word in message for word in ("写一篇", "新建", "创建", "起草")):
        title = re.sub(
            r"^(?:请|帮我|给我|小管家[，, ]*)*(?:写一篇|新建|创建|起草)\s*", "", message
        ).strip()[:75]
        title = title or "新的学习笔记"
        return "propose_create", {
            "title": title,
            "summary": f"整理{title}的实践步骤和验证结果。"[:180],
            "markdown": f"## 背景\n\n记录{title}的实践过程。\n\n## 实现步骤\n\n1. 明确输入和预期输出。\n2. 用最小样本验证正常路径。\n3. 记录失败条件和复现步骤。\n\n## 回顾\n\n补充实际结果和可以复用的做法。",
        }
    query = re.sub(
        r"^(?:请|帮我|给我)*(?:站内)?(?:搜索|查找|搜一下|搜|找)\s*", "", message
    ).strip(" 。？?：:")[:120]
    if "我的" in query or "本人" in query:
        query = query.replace("我的", "", 1).replace("本人", "", 1).strip()
        return "search_mine", {"query": query or "草稿"}
    return "search_public", {"query": query or "Django"}


async def demo_events(
    user_id: int, request: ChatRequest, usage: StreamUsage
) -> AsyncIterator[StreamEvent]:
    usage.complete = (
        True  # This mode has no external token charges, including before cancellation.
    )
    usage.cost = ModelCost()
    try:
        link = external_url(request.message)
    except InvalidExternalLink:
        yield "delta", {"text": "请每次提供一条可公开访问的 HTTP 或 HTTPS 网页链接。"}
        return
    if link:
        yield "delta", {"text": "演示模式不会访问外部网页。可粘贴要整理的正文。"}
        return
    # 本地规则只替代模型选工具的部分。实际查库、权限检查和生成操作卡复用正式工具。
    tool, args = demo_tool(request.message)
    yield "progress", {"step": TOOL_PROGRESS[tool]}
    try:
        result, name, payload = await execute(user_id, request, tool, json.dumps(args))
    except TOOL_FAILURES:
        note = "找不到可操作的本人内容，或未授权读取私人内容。可以在工作台查看内容 ID。"
        if (
            tool == "propose_change"
            and args.get("operation") == "edit"
            and "markdown" not in args
        ):
            note = "请提供改写后的正文，例如「修改 #12：这里是新正文」。"
        yield "delta", {"text": note}
        return
    if name and payload is not None:
        yield name, payload
    if name == "action_proposal":
        response = "我准备好了这项操作。请核对目标与预览，确认后才会保存到站内。"
    elif tool == "read_mine":
        response = (
            f"找到你的内容「{result['title']}」：\n\n{result.get('markdown', '')}"
        )
    elif tool == "search_mine":
        choices = result["results"]
        response = (
            "\n".join(f"#{item['id']} · {item['title']}" for item in choices)
            or "没有匹配的本人内容。"
        )
    else:
        choices = result["results"]
        response = (
            "找到以下站内内容，可从引用列表打开：\n"
            + "\n".join(f"• {item['title']}" for item in choices)
            if choices
            else "没有匹配的公开内容，可以换一个更短的主题词。"
        )
    # range 的第三个参数是步长。分段发送让本地也能验证流式显示和取消。
    yield "progress", {"step": "answer"}
    for start in range(0, len(response), 14):
        await asyncio.sleep(0.02)
        yield "delta", {"text": response[start : start + 14]}

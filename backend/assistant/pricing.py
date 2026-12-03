"""Estimate public DeepSeek model tariffs from complete usage metadata."""

from dataclasses import dataclass
from decimal import Decimal

from openai.types.completion_usage import CompletionUsage

# 官网人民币峰时价，每百万 Token，顺序为缓存命中输入、未命中输入、输出。
# https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
# 2026-12-01 核对：闲时价是峰时价的一半，账单金额由上游账户管理。
_FLASH = (Decimal("0.04"), Decimal("2"), Decimal("8"))
_PEAK_PER_MILLION = {
    "deepseek-flash": _FLASH,
    "deepseek-v4-flash": _FLASH,
    "deepseek-v4-flash-vision-exp": _FLASH,
    "deepseek-v4-pro": (Decimal("0.30"), Decimal("9"), Decimal("27")),
}
_MILLION = Decimal(1_000_000)


@dataclass(frozen=True)
class ModelCost:
    """Keep both estimates in CNY without rounding away tiny charges."""

    minimum: Decimal = Decimal(0)
    maximum: Decimal = Decimal(0)

    def __add__(self, other: "ModelCost") -> "ModelCost":
        return ModelCost(self.minimum + other.minimum, self.maximum + other.maximum)


def estimate_model_cost(model: str, usage: CompletionUsage) -> ModelCost | None:
    """Return the published off-peak to peak range for one upstream call."""
    rates = _PEAK_PER_MILLION.get(model)
    if rates is None:
        return None

    # DeepSeek 的缓存字段是 OpenAI SDK 的扩展字段，SDK 会保留在 model_extra 中。
    extra = usage.model_extra or {}
    hit = extra.get("prompt_cache_hit_tokens")
    miss = extra.get("prompt_cache_miss_tokens")
    if hit is None and usage.prompt_tokens_details is not None:
        hit = usage.prompt_tokens_details.cached_tokens
    if type(hit) is not int or not 0 <= hit <= usage.prompt_tokens:
        return None
    if miss is None:
        miss = usage.prompt_tokens - hit
    if (
        type(miss) is not int
        or miss < 0
        or hit + miss != usage.prompt_tokens
        or usage.completion_tokens < 0
        or usage.total_tokens != usage.prompt_tokens + usage.completion_tokens
    ):
        return None

    peak = (
        hit * rates[0] + miss * rates[1] + usage.completion_tokens * rates[2]
    ) / _MILLION
    # 峰闲时段受法定节假日影响。展示官方区间即可，不猜测本次上游实际扣款档位。
    return ModelCost(peak / 2, peak)

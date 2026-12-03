"""Read an on-demand snapshot of the host-visible Linux metrics."""

import os
import platform
import shutil
from pathlib import Path
from typing import TypedDict

from django.conf import settings


class CpuCounters(TypedDict):
    total: int
    idle: int


class Memory(TypedDict):
    total: int
    available: int
    swap_total: int
    swap_used: int


class Disk(TypedDict):
    total: int
    used: int
    free: int


class ServerMetrics(TypedDict):
    source: str
    cpu: CpuCounters | None
    cores: int | None
    load: tuple[float, float, float] | None
    memory: Memory | None
    uptime: int | None
    root_disk: Disk | None
    media_disk: Disk | None
    media_shares_root: bool | None


def _cpu_counters(path: Path) -> CpuCounters | None:
    try:
        with path.open(encoding="ascii") as stat:
            row = stat.readline().split()
        if not row or row[0] != "cpu" or len(row) < 5:
            return None
        # guest 和 guest_nice 已包含在 user 和 nice 中，不能重复求和。
        counters = [int(value) for value in row[1:9]]
        return {"total": sum(counters), "idle": sum(counters[3:5])}
    except (OSError, ValueError):
        return None


def _memory(path: Path) -> Memory | None:
    fields = {"MemTotal", "MemAvailable", "SwapTotal", "SwapFree"}
    try:
        values: dict[str, int] = {}
        for line in path.read_text(encoding="ascii").splitlines():
            label, _, value = line.partition(":")
            if label in fields:
                amount, unit = value.split()
                if unit != "kB":
                    return None
                values[label] = int(amount) * 1024
        if values.keys() != fields or values["MemTotal"] <= 0:
            return None
        return {
            "total": values["MemTotal"],
            "available": min(values["MemAvailable"], values["MemTotal"]),
            "swap_total": values["SwapTotal"],
            "swap_used": max(0, values["SwapTotal"] - values["SwapFree"]),
        }
    except (OSError, ValueError):
        return None


def _uptime(path: Path) -> int | None:
    try:
        return int(float(path.read_text(encoding="ascii").split()[0]))
    except (OSError, ValueError, IndexError, OverflowError):
        return None


def _load() -> tuple[float, float, float] | None:
    try:
        return os.getloadavg()
    except OSError:
        return None


def _disk(path: Path) -> Disk | None:
    try:
        usage = shutil.disk_usage(path)
    except OSError:
        return None
    return {"total": usage.total, "used": usage.used, "free": usage.free}


def _media_filesystem(path: Path, root: Path) -> tuple[Disk | None, bool | None]:
    # 首次部署时上传目录可能还没创建，此时查看最近的父目录。
    try:
        directory = next(
            candidate for candidate in (path, *path.parents) if candidate.is_dir()
        )
        if root.stat().st_dev == directory.stat().st_dev:
            return None, True
        return _disk(directory), False
    except (OSError, StopIteration):
        return None, None


def collect_server_metrics() -> ServerMetrics:
    """Return snapshots for Linux and an explicit unsupported state elsewhere."""
    metrics: ServerMetrics = {
        "source": "unsupported",
        "cpu": None,
        "cores": None,
        "load": None,
        "memory": None,
        "uptime": None,
        "root_disk": None,
        "media_disk": None,
        "media_shares_root": None,
    }
    if platform.system() != "Linux":
        return metrics

    root = Path("/")
    proc = root / "proc"
    # 常见容器会提供标记文件。无标记时使用 Linux 视图标签。
    container = (root / ".dockerenv").exists() or (root / "run/.containerenv").exists()
    media_disk, media_shares_root = _media_filesystem(
        Path(settings.MEDIA_ROOT).absolute(), root
    )
    metrics.update(
        source="container" if container else "linux",
        cpu=_cpu_counters(proc / "stat"),
        cores=os.cpu_count(),
        load=_load(),
        memory=_memory(proc / "meminfo"),
        uptime=_uptime(proc / "uptime"),
        root_disk=_disk(root),
        media_disk=media_disk,
        media_shares_root=media_shares_root,
    )
    return metrics

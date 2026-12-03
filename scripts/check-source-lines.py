"""Enforce the project's physical line limit on source and infrastructure files."""

import sys
from pathlib import Path

MAX_LINES = 500
SOURCE_SUFFIXES = {
    ".css",
    ".html",
    ".js",
    ".jsx",
    ".mjs",
    ".ps1",
    ".py",
    ".sh",
    ".sql",
    ".toml",
    ".ts",
    ".tsx",
    ".yaml",
    ".yml",
}
GENERATED_DIRECTORIES = {
    ".git",
    ".local",
    ".next",
    ".pytest_cache",
    ".ruff_cache",
    ".turbo",
    ".venv",
    "__pycache__",
    "coverage",
    "dist",
    "node_modules",
    "playwright-report",
    "test-results",
}
# pnpm 依赖锁是安装器生成的元数据，其余 YAML 与生成的源码仍参加检查。
DEPENDENCY_LOCKFILES = {"pnpm-lock.yaml"}


def check_source_lengths(root: Path) -> int:
    """Report all oversized source files and return a CI-friendly exit status."""
    exceeded = []
    checked = 0
    for directory, subdirectories, filenames in root.walk():
        # 修改原列表内容会让 walk 跳过这些目录。仅给变量重新赋值不会改变遍历范围。
        subdirectories[:] = [
            name for name in subdirectories if name not in GENERATED_DIRECTORIES
        ]
        for name in sorted(filenames):
            path = directory / name
            if (
                name in DEPENDENCY_LOCKFILES
                or path.suffix.lower() not in SOURCE_SUFFIXES
            ):
                continue
            checked += 1
            with path.open(encoding="utf-8") as source:
                # 文件对象按物理行迭代。空行和注释都计数。
                count = sum(1 for _ in source)
            if count > MAX_LINES:
                exceeded.append(f"{path.relative_to(root)}: {count} lines")

    if exceeded:
        for message in exceeded:
            print(message, file=sys.stderr)
        return 1

    print(f"{checked} source files checked; all are within {MAX_LINES} lines.")
    return 0


if __name__ == "__main__":
    # 将检查结果作为进程退出码传给 CI。0 表示成功，1 表示存在超长文件。
    raise SystemExit(check_source_lengths(Path(__file__).resolve().parents[1]))

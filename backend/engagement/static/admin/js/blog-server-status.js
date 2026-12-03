/* Render server snapshots and keep the last ten minutes in this page's memory. */
(() => {
    'use strict';

    const page = document.querySelector('#server-status');
    if (!page) return;

    const interval = 10_000;
    const windowLength = 10 * 60_000;
    const fields = new Map(
        [...page.querySelectorAll('[data-field]')].map((element) => [element.dataset.field, element]),
    );
    const refresh = page.querySelector('[data-refresh]');
    const sampledAt = fields.get('sampled-at');
    const clock = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium' });
    const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
    const unavailable = '—';
    let samples = [];
    let previous = null;
    let request = null;
    let timer = null;
    let signedOut = false;

    function setField(name, value) {
        const element = fields.get(name);
        if (element.textContent !== value) element.textContent = value;
    }

    function percent(value, total) {
        if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) return null;
        return Math.max(0, Math.min(100, (value / total) * 100));
    }

    function bytes(value) {
        if (!Number.isFinite(value)) return unavailable;
        const unit = value >= 1024 ** 3 ? ['GiB', 1024 ** 3] : ['MiB', 1024 ** 2];
        return `${number.format(value / unit[1])} ${unit[0]}`;
    }

    function duration(seconds) {
        if (!Number.isFinite(seconds)) return unavailable;
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor(seconds / 3600) % 24;
        const minutes = Math.floor(seconds / 60) % 60;
        return `${days ? `${days} 天 ` : ''}${hours} 小时 ${minutes} 分钟`;
    }

    function capacity(key, reading, fallback = unavailable) {
        const meter = page.querySelector(`[data-meter="${key}"]`);
        const used = reading ? percent(reading.used, reading.total) : null;
        setField(`${key}-summary`, used === null ? fallback :
            `已用 ${bytes(reading.used)} · 可用 ${bytes(reading.free)} · 总量 ${bytes(reading.total)}`);
        meter.hidden = used === null;
        if (used !== null) meter.value = used;
    }

    function cpuUsage(current, prior) {
        if (!current?.cpu || !prior?.cpu) return null;
        const total = current.cpu.total - prior.cpu.total;
        const idle = current.cpu.idle - prior.cpu.idle;
        // Counters can reset when the machine restarts, or slightly roll back due to iowait.
        if (idle < 0 || idle > total) return null;
        return percent(total - idle, total);
    }

    function drawSeries(key, now, available) {
        const line = page.querySelector(`[data-series="${key}"]`);
        let path = '';
        let last = null;
        let hasSegment = false;
        for (const point of samples) {
            if (point[key] === null) {
                last = null;
                continue;
            }
            // Leave a visible gap when monitoring was paused or network access was lost.
            const connected = last !== null && point.time - last <= interval * 1.6;
            const x = 300 * (1 - (now - point.time) / windowLength);
            const y = 82 - point[key] * 0.8;
            path += `${connected ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
            hasSegment ||= connected;
            last = point.time;
        }
        line.setAttribute('d', path);
        setField(`${key}-trend`, hasSegment ? '' :
            available ? '收集到两次连续读数后绘制趋势' : '当前无可用的系统读数');
    }

    function render(snapshot) {
        const time = Date.parse(snapshot.sampled_at);
        if (!Number.isFinite(time)) throw new Error('Invalid snapshot timestamp');
        if (previous && (
            snapshot.source !== previous.source ||
            time < Date.parse(previous.sampled_at) ||
            (Number.isFinite(snapshot.uptime) && Number.isFinite(previous.uptime) &&
                snapshot.uptime < previous.uptime)
        )) {
            samples = [];
            previous = null;
        }
        const recent = previous && time - Date.parse(previous.sampled_at) <= interval * 1.6;
        const cpu = cpuUsage(snapshot, recent ? previous : null);
        const memory = snapshot.memory;
        samples = samples.filter((point) => point.time >= time - windowLength && point.time < time);
        samples.push({ time, cpu, memory: memory ? percent(memory.available, memory.total) : null });
        // Manual refreshes must not grow the chart without a bound.
        if (samples.length > 120) samples = samples.slice(-120);
        previous = snapshot;

        const sourceLabels = {
            linux: 'Linux 系统视图 · 直接部署到 ECS 时为主机指标',
            container: '容器内可见指标 · CPU 和内存可能反映主机视图，磁盘以容器挂载为准',
            unsupported: '系统资源采集仅支持 Linux；当前仍可查看服务连通状态',
        };
        setField('source', sourceLabels[snapshot.source] ?? '采集环境未知');
        setField('cpu', cpu === null ? unavailable : `${number.format(cpu)}%`);
        setField('cores', snapshot.cores?.toString() ?? unavailable);
        setField('load', snapshot.load?.map((value) => value.toFixed(2)).join(' / ') ?? unavailable);
        setField('available-memory', bytes(memory?.available));
        setField('total-memory', bytes(memory?.total));
        setField('used-memory', bytes(memory ? memory.total - memory.available : null));
        capacity('root', snapshot.root_disk);
        capacity('media', snapshot.media_disk,
            snapshot.media_shares_root ? '与系统盘共用空间' : unavailable);
        capacity('swap', memory ? {
            used: memory.swap_used,
            total: memory.swap_total,
            free: memory.swap_total - memory.swap_used,
        } : null, memory?.swap_total === 0 ? '未配置 Swap' : unavailable);
        setField('uptime', duration(snapshot.uptime));
        setField('django', '可达');
        setField('database', snapshot.database_ready ? '可达' : '连接失败');
        sampledAt.dateTime = snapshot.sampled_at;
        setField('sampled-at', clock.format(time));
        drawSeries('cpu', time, snapshot.cpu !== null);
        drawSeries('memory', time, memory !== null);
        setField('status', '每 10 秒刷新 · 页面隐藏时暂停');
    }

    function stop() {
        window.clearTimeout(timer);
        const activeRequest = request;
        request = null;
        activeRequest?.abort();
        refresh.disabled = signedOut;
    }

    async function poll() {
        if (document.hidden || request || signedOut) return;
        window.clearTimeout(timer);
        const controller = new AbortController();
        request = controller;
        refresh.disabled = true;
        const timeout = window.setTimeout(() => controller.abort(), 8_000);

        try {
            const response = await fetch(page.dataset.snapshotUrl, {
                cache: 'no-store',
                signal: controller.signal,
                headers: { Accept: 'application/json' },
            });
            if (request !== controller) return;
            if (response.redirected || response.status === 403) {
                signedOut = true;
                setField('status', '登录已失效或权限已变更，请重新打开后台');
                setField('django', unavailable);
                setField('database', unavailable);
                return;
            }
            if (!response.ok) throw new Error('Snapshot unavailable');
            const snapshot = await response.json();
            if (request === controller) render(snapshot);
        } catch {
            if (request !== controller) return;
            setField('status', previous ? '刷新失败，当前显示上次采集的数据' : '暂时无法获取数据，稍后重试');
            setField('django', '暂不可达');
            setField('database', '未知');
        } finally {
            window.clearTimeout(timeout);
            if (request === controller) {
                request = null;
                refresh.disabled = signedOut;
                if (!document.hidden && !signedOut) timer = window.setTimeout(poll, interval);
            }
        }
    }

    refresh.addEventListener('click', poll);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stop();
        else poll();
    });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) poll();
    });
    poll();
})();

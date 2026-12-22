import shutil
from datetime import datetime, timezone
from pathlib import Path

from progress import log
from database.health import metrics
from workers.supervisor import workers


def snapshot():
    names = workers()
    queued, running, age, expired, overdue, heartbeat, ok, lag = metrics(names)
    low_disk = shutil.disk_usage(Path(__file__).parent).free < 1024**3
    reasons = [reason for reason, active in (
        ("low_disk", low_disk), ("expired_jobs", expired), ("cleanup_overdue", overdue),
        ("workers_unhealthy", ok != len(names)), ("export_lag", lag), ("export_disabled", "export" not in names)
    ) if active]
    if reasons:
        log.warning("HEALTH degraded reasons=%s healthy_workers=%d/%d", ",".join(reasons), ok, len(names))
    return dict(status="degraded" if reasons else "healthy", observed_at=datetime.now(timezone.utc),
                worker_heartbeat=heartbeat.astimezone(timezone.utc) if heartbeat else None, queued_jobs=queued, running_jobs=running,
                oldest_pending_seconds=max(0, age) if age is not None else None, overdue_cleanups=overdue)

from fastapi import APIRouter, Header

from controllers.health import health

router = APIRouter(prefix="/internal/v1")


@router.get("/health")
def worker_health(authorization: str = Header(default="")):
    return health(authorization)

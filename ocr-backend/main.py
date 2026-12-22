"""Private Server B application. Start with python run.py serve."""
from fastapi import FastAPI

from routes.health import router
from workers.supervisor import lifespan

app = FastAPI(lifespan=lifespan, openapi_url=None, docs_url=None, redoc_url=None)
app.include_router(router)


def serve():
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)


if __name__ == "__main__":
    serve()

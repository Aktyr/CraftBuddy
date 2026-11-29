from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import SessionLocal, create_all
from .parsers.ingest import seed_if_empty
from .routers import auth, beers, checkins, me, reviews, sync


@asynccontextmanager
async def lifespan(_: FastAPI):
    create_all()
    # Первый запуск: лента отзывов наполняется из коммитимых снапшотов
    with SessionLocal() as db:
        seed_if_empty(db)
    yield


app = FastAPI(title="CraftBuddy API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(me.router)
app.include_router(checkins.router)
app.include_router(sync.router)
app.include_router(beers.router)
app.include_router(reviews.router)


@app.get("/health", tags=["service"])
def health() -> dict[str, str]:
    return {"status": "ok"}

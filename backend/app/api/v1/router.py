from fastapi import APIRouter

from app.api.v1 import board, health, tour

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health.router)
api_v1_router.include_router(tour.router)
api_v1_router.include_router(board.router)

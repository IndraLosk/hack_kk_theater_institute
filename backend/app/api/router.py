from fastapi import APIRouter

from app.api.routes import dashboard, dataset, documents, health, rows, tickets

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(dataset.router)
api_router.include_router(documents.router)
api_router.include_router(rows.router)
api_router.include_router(dashboard.router)
api_router.include_router(tickets.router)

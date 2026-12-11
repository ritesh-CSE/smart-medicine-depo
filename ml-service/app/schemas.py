from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field, field_validator


class HistoryDay(BaseModel):
    date: date
    closing_stock: int = Field(ge=0)
    units_demanded: int = Field(ge=0)
    units_sold: int = Field(ge=0)
    restock_quantity: int = Field(default=0, ge=0)
    search_count: int = Field(default=0, ge=0)
    stockout: bool = False


class PredictRequest(BaseModel):
    key: str | None = Field(default=None, max_length=64, description="Caller's identifier, echoed back")
    history: list[HistoryDay] = Field(min_length=14, max_length=400)
    is_rare: bool = False
    requires_prescription: bool = False
    low_stock_threshold: int = Field(default=10, ge=0)
    current_stock: int | None = Field(default=None, ge=0, description="Live inventory count; replaces the last day's closing stock")

    @field_validator("history")
    @classmethod
    def unique_dates(cls, v: list[HistoryDay]) -> list[HistoryDay]:
        if len({d.date for d in v}) != len(v):
            raise ValueError("history dates must be unique")
        return v


class BatchRequest(BaseModel):
    items: list[PredictRequest] = Field(min_length=1, max_length=500)


class SimilarRequest(BaseModel):
    demand: list[float] = Field(min_length=28, max_length=400, description="Daily demand, oldest first")
    k: int = Field(default=5, ge=1, le=20)
    exclude_pharmacy_id: int | None = None
    exclude_medicine_id: int | None = None

    @field_validator("demand")
    @classmethod
    def non_negative(cls, v: list[float]) -> list[float]:
        if any(x < 0 for x in v):
            raise ValueError("demand values must be non-negative")
        return v

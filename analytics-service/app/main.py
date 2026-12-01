from decimal import Decimal, ROUND_HALF_EVEN
from statistics import median
from typing import Annotated

from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="FinCore Analytics", version="1.0")
Money = Annotated[Decimal, Field(ge=0, max_digits=16, decimal_places=2)]
Rate = Annotated[Decimal, Field(ge=0, le=1, decimal_places=6)]
CENT = Decimal("0.01")


def rounded(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_EVEN)


class Pricing(BaseModel):
    principal: Money
    fee_rate: Rate
    annual_rate: Rate
    days: Annotated[int, Field(ge=0, le=366)]


class Statement(BaseModel):
    opening: Money
    credits: Annotated[list[Money], Field(max_length=10_000)]
    debits: Annotated[list[Money], Field(max_length=10_000)]


class Reconciliation(BaseModel):
    expected: Money
    observed: Money


class RiskInput(BaseModel):
    amount: Money
    amounts_last_hour: Annotated[list[Money], Field(max_length=1000)]
    historical_amounts: Annotated[list[Money], Field(max_length=1000)]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/v1/pricing")
def pricing(data: Pricing):
    return {
        "fee": str(rounded(data.principal * data.fee_rate)),
        "interest": str(rounded(data.principal * data.annual_rate * data.days / 365)),
    }


@app.post("/v1/statement")
def statement(data: Statement):
    credits = sum(data.credits, Decimal(0))
    debits = sum(data.debits, Decimal(0))
    return {
        "credits": str(rounded(credits)),
        "debits": str(rounded(debits)),
        "closing": str(rounded(data.opening + credits - debits)),
    }


@app.post("/v1/reconciliation")
def reconcile(data: Reconciliation):
    variance = rounded(data.observed - data.expected)
    return {"matched": variance == 0, "variance": str(variance)}


@app.post("/v1/risk")
def risk(data: RiskInput):
    flags = []
    if len(data.amounts_last_hour) >= 5:
        flags.append("high_velocity")
    if len(data.historical_amounts) >= 3:
        baseline = median(data.historical_amounts)
        if data.amount > max(Decimal("100"), baseline * 3):
            flags.append("unusual_amount")
    return {"score": len(flags) * 40, "flags": flags, "purpose": "Decision support"}


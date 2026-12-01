from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_half_even_pricing():
    response = client.post("/v1/pricing", json={
        "principal": "1.00", "fee_rate": "0.005", "annual_rate": "0.015", "days": 365
    })
    assert response.status_code == 200
    assert response.json() == {"fee": "0.00", "interest": "0.02"}


def test_statement_and_reconciliation():
    response = client.post("/v1/statement", json={
        "opening": "20.00", "credits": ["0.10", "0.20"], "debits": ["10.30"]
    })
    assert response.json()["closing"] == "10.00"
    response = client.post("/v1/reconciliation", json={"expected": "20.00", "observed": "19.99"})
    assert response.json() == {"matched": False, "variance": "-0.01"}


def test_risk_flags_and_validation():
    payload = {"amount": "1000.00", "amounts_last_hour": ["1.00"] * 5,
               "historical_amounts": ["1.00", "3.00", "2.00"]}
    response = client.post("/v1/risk", json=payload)
    assert response.json()["flags"] == ["high_velocity", "unusual_amount"]
    assert client.post("/v1/risk", json={**payload, "amount": "-1"}).status_code == 422


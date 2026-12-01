from time import perf_counter

from app.main import Pricing, RiskInput, pricing, risk

requests = 10_000
price = Pricing(principal="1000.00", fee_rate="0.005", annual_rate="0.073", days=30)
sample = RiskInput(amount="500.00", amounts_last_hour=["20.00"] * 5,
                   historical_amounts=["15.00", "20.00", "30.00"])
started = perf_counter()
for _ in range(requests):
    assert pricing(price) == {"fee": "5.00", "interest": "6.00"}
    assert risk(sample)["flags"] == ["high_velocity", "unusual_amount"]
elapsed = perf_counter() - started
print(f"{requests:,} in-process pricing and risk pairs, all matched expected values, {elapsed:.3f}s")


"""Independent reference for the engine golden cases (M2). Run: python3 -I golden_amortization.py"""
from decimal import Decimal as D, getcontext, ROUND_HALF_UP
getcontext().prec = 50

def payment(principal_cents, rate_pct, months):
    r = D(rate_pct) / 100 / 12
    return (D(principal_cents) * r / (1 - (1 + r) ** (-months))).quantize(D(1), ROUND_HALF_UP)

print("200000 @3.5 %, 240 m:", payment(20000000, "3.5", 240))   # 115992
print("150000 @4 %, 300 m:", payment(15000000, "4", 300))       # 79176
r = D("3.5") / 100 / 12
print("effective rate of 3.5 % nominal:", ((1 + r) ** 12 - 1) * 100)  # 3.5567

---
name: ratify-domain-rules
description: Apply Ratify's pricing, credit, balance, and exemption rules when implementing or reviewing domain logic, database calculations, or payment behavior.
---

# Ratify domain rules

## Credit calculation

- Store payment amounts and unit prices as integer cents. Never calculate with floating-point currency.
- Calculate credited months as `ROUND(amount_cents / unit_price_cents, 4)` using decimal-safe arithmetic.
- For a payment, select the latest `plan_pricing` row where `effective_from <= paid_at`. Pricing changes create a new effective row; never rewrite a historical price.
- A member payment earns credit immediately. Submissions start as `confirmed`; Admin edits recalculate the credit against the applicable price, and reversals are soft (`reverted` with a reason).

## Balance

- `credit_balance_months = total_months_credited - months_due`.
- `full_months_balance` is the nonnegative whole-month portion of the balance.
- `residual_cents` is the remaining value after full months, calculated from the fractional month and the applicable unit price, then rounded to cents.
- `paid_until_month` advances by full credited months according to the application's billing-month convention. Keep that convention consistent in queries and UI.
- Exempt members do not accrue months due while their exemption applies; retain their payment history and credits.

## Numeric vectors at R$ 6.81 (`681` cents)

| Amount | Months credited | Balance decomposition |
| ---: | ---: | --- |
| `681` cents | `1.0000` | 1 month, 0 residual cents |
| `2043` cents | `3.0000` | 3 months, 0 residual cents |
| `1000` cents | `1.4684` | 1 full month + 319 residual cents |


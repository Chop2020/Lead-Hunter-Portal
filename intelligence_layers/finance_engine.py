TRANSPORT_BUFFER = 1200
PSI_FEE = 150


def _calculate_fees(price, source):
    if source == "hibid":
        buyer_premium = price * 0.15
    elif source == "cars_and_bids":
        buyer_premium = max(250, min(price * 0.05, 7500))
    elif source == "wholesale":
        if price < 5000:
            buyer_premium = 500
        elif price < 15000:
            buyer_premium = 750
        else:
            buyer_premium = 950
    else:
        buyer_premium = 0

    return buyer_premium


def calculate_max_bid(market_value, source, target_profit=2000):
    fees = _calculate_fees(market_value, source)
    total_costs = fees + TRANSPORT_BUFFER + PSI_FEE + target_profit
    max_bid = market_value - total_costs

    return {
        "market_value": market_value,
        "source": source,
        "buyer_premium": round(fees, 2),
        "transport_buffer": TRANSPORT_BUFFER,
        "psi_fee": PSI_FEE,
        "target_profit": target_profit,
        "total_deductions": round(total_costs, 2),
        "max_bid": round(max(max_bid, 0), 2),
    }


def get_fee_breakdown(hammer_price, source):
    buyer_premium = _calculate_fees(hammer_price, source)
    total_fees = buyer_premium + TRANSPORT_BUFFER + PSI_FEE
    total_out_of_pocket = hammer_price + total_fees

    return {
        "hammer_price": hammer_price,
        "source": source,
        "buyer_premium": round(buyer_premium, 2),
        "buyer_premium_rate": (
            "15%" if source == "hibid"
            else "5% (min $250, max $7,500)" if source == "cars_and_bids"
            else "Tiered flat fee" if source == "wholesale"
            else "None"
        ),
        "transport_buffer": TRANSPORT_BUFFER,
        "psi_fee": PSI_FEE,
        "total_fees": round(total_fees, 2),
        "total_out_of_pocket": round(total_out_of_pocket, 2),
    }

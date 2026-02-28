TRANSPORT_BUFFER = 1200
PSI_FEE = 150

FL_STATE_TAX_RATE = 0.06
POLK_COUNTY_SURTAX_RATE = 0.01
POLK_SURTAX_CAP = 5000
TITLE_TRANSFER_FEE = 75.75
DEFAULT_DEALER_TX_FEE = 300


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


def calculate_acquisition_costs(purchase_price, is_dealer_rep=False, dealer_transaction_fee=None):
    if dealer_transaction_fee is None:
        dealer_transaction_fee = DEFAULT_DEALER_TX_FEE

    if is_dealer_rep:
        sales_tax = 0.0
        state_tax = 0.0
        county_surtax = 0.0
        title_fee = 0.0
        tx_fee = round(float(dealer_transaction_fee), 2)
        mode = "dealer"
    else:
        state_tax = round(purchase_price * FL_STATE_TAX_RATE, 2)
        surtax_base = min(purchase_price, POLK_SURTAX_CAP)
        county_surtax = round(surtax_base * POLK_COUNTY_SURTAX_RATE, 2)
        sales_tax = round(state_tax + county_surtax, 2)
        title_fee = TITLE_TRANSFER_FEE
        tx_fee = 0.0
        mode = "private"

    total_acquisition = round(purchase_price + sales_tax + title_fee + tx_fee, 2)

    return {
        "mode": mode,
        "is_dealer_rep": is_dealer_rep,
        "purchase_price": round(purchase_price, 2),
        "state_tax_rate": f"{FL_STATE_TAX_RATE * 100}%",
        "state_tax": state_tax,
        "county_surtax_rate": f"{POLK_COUNTY_SURTAX_RATE * 100}%",
        "county_surtax_cap": POLK_SURTAX_CAP,
        "county_surtax": county_surtax,
        "sales_tax": sales_tax,
        "title_transfer_fee": title_fee,
        "dealer_transaction_fee": tx_fee,
        "total_acquisition_cost": total_acquisition,
    }


def get_acquisition_costs(hammer_price, mode="private", rep_fee=None):
    if rep_fee is None:
        rep_fee = DEFAULT_DEALER_TX_FEE

    if mode == "dealer":
        return round(float(rep_fee), 2)

    state_tax = round(hammer_price * FL_STATE_TAX_RATE, 2)
    surtax_base = min(hammer_price, POLK_SURTAX_CAP)
    county_surtax = round(surtax_base * POLK_COUNTY_SURTAX_RATE, 2)
    title_fee = TITLE_TRANSFER_FEE
    return round(state_tax + county_surtax + title_fee, 2)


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

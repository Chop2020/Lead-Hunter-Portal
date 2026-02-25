import os
import requests


def fetch_market_context(vin: str) -> dict:
    result = {
        "vin": vin,
        "days_on_market": None,
        "price_history": [],
        "wholesale_clean": None,
        "stale_inventory_penalty": 0.0,
        "buy_score_adjustment": 0.0,
        "errors": [],
    }

    result = _fetch_marketcheck_data(vin, result)
    result = _fetch_blackbook_data(vin, result)
    result = _apply_stale_inventory_penalty(result)

    return result


def _fetch_marketcheck_data(vin: str, result: dict) -> dict:
    try:
        api_key = os.environ.get("MARKETCHECK_API_KEY")
        if not api_key:
            result["errors"].append("MARKETCHECK_API_KEY not configured")
            return result

        base_url = "https://mc-api.marketcheck.com/v2"
        headers = {"Accept": "application/json"}
        params = {"api_key": api_key}

        listing_resp = requests.get(
            f"{base_url}/search/car/active",
            params={**params, "vin": vin, "rows": 10},
            headers=headers,
            timeout=15,
        )
        listing_resp.raise_for_status()
        listing_data = listing_resp.json()

        listings = listing_data.get("listings", [])
        if listings:
            dom_values = [
                l.get("dom", 0) for l in listings if l.get("dom") is not None
            ]
            if dom_values:
                result["days_on_market"] = round(sum(dom_values) / len(dom_values))

        history_resp = requests.get(
            f"{base_url}/history/car/{vin}/price",
            params=params,
            headers=headers,
            timeout=15,
        )
        history_resp.raise_for_status()
        history_data = history_resp.json()

        price_entries = history_data.get("price_history", [])
        result["price_history"] = [
            {
                "date": entry.get("date"),
                "price": entry.get("price"),
                "source": entry.get("source"),
            }
            for entry in price_entries[:20]
        ]

    except requests.exceptions.RequestException as e:
        result["errors"].append(f"MarketCheck API error: {str(e)}")
    except (KeyError, ValueError, TypeError) as e:
        result["errors"].append(f"MarketCheck data parsing error: {str(e)}")

    return result


def _fetch_blackbook_data(vin: str, result: dict) -> dict:
    try:
        api_key = os.environ.get("BLACKBOOK_API_KEY")
        if not api_key:
            result["errors"].append("BLACKBOOK_API_KEY not configured")
            return result

        base_url = "https://service.blackbookcloud.com/UsedCarWS/UsedCarWS"
        headers = {
            "Authorization": f"Basic {api_key}",
            "Accept": "application/json",
        }

        resp = requests.get(
            f"{base_url}/UsedVehicle/VIN/{vin}",
            headers=headers,
            timeout=15,
        )
        resp.raise_for_status()
        data = resp.json()

        vehicles = (
            data.get("used_vehicles", {})
            .get("used_vehicle_list", [])
        )
        if vehicles:
            vehicle = vehicles[0]
            adjusted_values = vehicle.get("adjusted_whole_clean", None)
            if adjusted_values is None:
                adjusted_values = vehicle.get("base_whole_clean", None)
            if adjusted_values is not None:
                result["wholesale_clean"] = float(adjusted_values)

    except requests.exceptions.RequestException as e:
        result["errors"].append(f"Black Book API error: {str(e)}")
    except (KeyError, ValueError, TypeError) as e:
        result["errors"].append(f"Black Book data parsing error: {str(e)}")

    return result


def _apply_stale_inventory_penalty(result: dict) -> dict:
    dom = result.get("days_on_market")
    if dom is not None and dom > 60:
        result["stale_inventory_penalty"] = 0.10
        result["buy_score_adjustment"] = -0.10
    else:
        result["stale_inventory_penalty"] = 0.0
        result["buy_score_adjustment"] = 0.0

    return result

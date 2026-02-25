import os
import requests


class MarketCheckClient:
    BASE_URL = "https://mc-api.marketcheck.com/v2"

    def __init__(self, api_key: str = None):
        self.api_key = api_key or os.environ.get("MARKETCHECK_API_KEY", "")
        if not self.api_key:
            raise ValueError(
                "MarketCheck API key is required. "
                "Pass it directly or set the MARKETCHECK_API_KEY environment variable."
            )
        self.session = requests.Session()
        self.session.headers.update({"Accept": "application/json"})

    def search_auctions(self, query_params: dict = None) -> dict:
        params = {
            "api_key": self.api_key,
            "source_type": "auction",
            "car_type": "used",
        }
        if query_params:
            query_params.pop("source_type", None)
            query_params.pop("car_type", None)
            params.update(query_params)

        try:
            resp = self.session.get(
                f"{self.BASE_URL}/search/car/active",
                params=params,
                timeout=20,
            )
            resp.raise_for_status()
            data = resp.json()

            return {
                "success": True,
                "total": data.get("num_found", 0),
                "listings": data.get("listings", []),
            }

        except requests.exceptions.HTTPError as e:
            return {
                "success": False,
                "error": f"HTTP {e.response.status_code}: {e.response.text[:200]}",
                "listings": [],
            }
        except requests.exceptions.RequestException as e:
            return {
                "success": False,
                "error": f"Request failed: {str(e)}",
                "listings": [],
            }

    def get_vin_history(self, vin: str) -> dict:
        try:
            resp = self.session.get(
                f"{self.BASE_URL}/history/car/{vin}",
                params={"api_key": self.api_key},
                timeout=20,
            )
            resp.raise_for_status()
            data = resp.json()

            history_entries = data.get("history", data.get("listings", []))
            auction_events = [
                entry for entry in history_entries
                if (entry.get("source_type", "") or "").lower() == "auction"
            ]

            return {
                "success": True,
                "vin": vin,
                "total_history_records": len(history_entries),
                "auction_flip_count": len(auction_events),
                "history": history_entries,
                "auction_events": auction_events,
            }

        except requests.exceptions.HTTPError as e:
            return {
                "success": False,
                "vin": vin,
                "error": f"HTTP {e.response.status_code}: {e.response.text[:200]}",
                "total_history_records": 0,
                "auction_flip_count": 0,
                "history": [],
                "auction_events": [],
            }
        except requests.exceptions.RequestException as e:
            return {
                "success": False,
                "vin": vin,
                "error": f"Request failed: {str(e)}",
                "total_history_records": 0,
                "auction_flip_count": 0,
                "history": [],
                "auction_events": [],
            }

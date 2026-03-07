import json
import sys
import requests


NHTSA_BASE = "https://vpic.nhtsa.dot.gov/api/vehicles"


def decode_vin_nhtsa(vin: str) -> dict:
    cleaned = vin.strip().upper().replace(" ", "").replace("-", "")

    result = {
        "vin": cleaned,
        "make": None,
        "model": None,
        "year": None,
        "trim": None,
        "bodyClass": None,
        "driveType": None,
        "engineCylinders": None,
        "engineModel": None,
        "displacementL": None,
        "fuelType": None,
        "transmission": None,
        "doors": None,
        "gvwr": None,
        "plantCountry": None,
        "vehicleType": None,
        "basePrice": None,
        "steeringLocation": None,
        "series": None,
        "engineBrakeHP": None,
        "is_analog_era": False,
        "msrp_search_string": None,
        "error": None,
        "raw": None,
    }

    try:
        url = f"{NHTSA_BASE}/DecodeVinValuesExtended/{cleaned}?format=json"
        resp = requests.get(url, headers={
            "User-Agent": "LeadHunter/1.0",
            "Accept": "application/json",
        }, timeout=15)
        resp.raise_for_status()

        payload = resp.json()
        if not payload.get("Results") or len(payload["Results"]) == 0:
            result["error"] = "No results from NHTSA"
            return result

        data = payload["Results"][0]
        result["raw"] = data

        def pick(val):
            if val and str(val).strip() and str(val).strip() != "0":
                return str(val).strip()
            return None

        result["make"] = pick(data.get("Make"))
        result["model"] = pick(data.get("Model"))
        result["year"] = pick(data.get("ModelYear"))
        result["trim"] = pick(data.get("Trim"))
        result["bodyClass"] = pick(data.get("BodyClass"))
        result["driveType"] = pick(data.get("DriveType"))
        result["engineCylinders"] = pick(data.get("EngineCylinders"))
        result["engineModel"] = pick(data.get("EngineModel"))
        result["displacementL"] = pick(data.get("DisplacementL"))
        result["fuelType"] = pick(data.get("FuelTypePrimary"))
        result["transmission"] = pick(data.get("TransmissionStyle"))
        result["doors"] = pick(data.get("Doors"))
        result["gvwr"] = pick(data.get("GVWR"))
        result["plantCountry"] = pick(data.get("PlantCountry"))
        result["vehicleType"] = pick(data.get("VehicleType"))
        result["basePrice"] = pick(data.get("BasePrice"))
        result["steeringLocation"] = pick(data.get("SteeringLocation"))
        result["series"] = pick(data.get("Series"))
        result["engineBrakeHP"] = pick(data.get("EngineHP") or data.get("EngineBrakeHP"))

        year_int = None
        if result["year"]:
            try:
                year_int = int(result["year"])
            except (ValueError, TypeError):
                pass

        if year_int and 1995 <= year_int <= 2012:
            result["is_analog_era"] = True

        parts = []
        if result["year"]:
            parts.append(result["year"])
        if result["make"]:
            parts.append(result["make"])
        if result["model"]:
            parts.append(result["model"])
        if result["trim"]:
            parts.append(result["trim"])
        if result["bodyClass"]:
            body = result["bodyClass"]
            body_lower = body.lower()
            simplified = body
            if "sport utility" in body_lower or "suv" in body_lower:
                simplified = "SUV"
            elif "pickup" in body_lower:
                simplified = "Truck"
            elif "sedan" in body_lower:
                simplified = "Sedan"
            elif "coupe" in body_lower:
                simplified = "Coupe"
            elif "convertible" in body_lower:
                simplified = "Convertible"
            elif "wagon" in body_lower:
                simplified = "Wagon"
            elif "van" in body_lower or "minivan" in body_lower:
                simplified = "Van"
            elif "hatchback" in body_lower:
                simplified = "Hatchback"
            parts.append(simplified)

        result["msrp_search_string"] = " ".join(parts) if parts else None

    except requests.exceptions.RequestException as e:
        result["error"] = f"NHTSA API request failed: {str(e)}"
    except Exception as e:
        result["error"] = f"VIN decode error: {str(e)}"

    return result


if __name__ == "__main__":
    if len(sys.argv) >= 2:
        vin = sys.argv[1]
        out = decode_vin_nhtsa(vin)
        out_clean = {k: v for k, v in out.items() if k != "raw"}
        print(json.dumps(out_clean, indent=2))
    else:
        print(json.dumps({"error": "Usage: python vin_decoder.py <VIN>"}))

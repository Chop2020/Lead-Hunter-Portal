import os
import json
from openai import OpenAI

client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

SYSTEM_PROMPT = (
    "You are an expert auto auction inspector. Analyze these car photos and identify: "
    "1. Body damage (dents/scratches), "
    "2. Interior wear (rips/stains), "
    "3. Tire tread depth, and "
    "4. Dashboard warning lights. "
    "Return a JSON object with the following structure: "
    '{"body_damage": {"score": 1-5, "details": "..."}, '
    '"interior_wear": {"score": 1-5, "details": "..."}, '
    '"tire_condition": {"score": 1-5, "details": "..."}, '
    '"dashboard_lights": {"score": 1-5, "details": "...", "warning_lights_detected": ["list of lights seen"]}}. '
    "Score 1 = severe issues, 5 = excellent/no issues. "
    "For dashboard_lights, list any warning lights visible (e.g. 'Check Engine', 'Airbag', 'ABS', 'TPMS'). "
    "If no dashboard is visible, score 3 and note 'not visible'. "
    "Respond ONLY with valid JSON, no markdown."
)

CRITICAL_LIGHTS = {"check engine", "airbag", "srs"}


def analyze_vehicle_photos(photo_urls):
    if not photo_urls:
        return {
            "error": "No photo URLs provided",
            "predicted_autograde": 0.0,
            "critical_flag": False,
        }

    content = [{"type": "text", "text": "Inspect these vehicle photos and provide your assessment."}]
    for url in photo_urls:
        content.append({
            "type": "image_url",
            "image_url": {"url": url, "detail": "high"},
        })

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": content},
        ],
        max_tokens=1000,
        temperature=0.2,
    )

    raw = response.choices[0].message.content.strip()
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[1].rsplit("```", 1)[0].strip()

    findings = json.loads(raw)

    scores = [
        findings.get("body_damage", {}).get("score", 3),
        findings.get("interior_wear", {}).get("score", 3),
        findings.get("tire_condition", {}).get("score", 3),
        findings.get("dashboard_lights", {}).get("score", 3),
    ]
    predicted_autograde = round(sum(scores) / len(scores), 1)

    detected_lights = [
        light.lower()
        for light in findings.get("dashboard_lights", {}).get("warning_lights_detected", [])
    ]
    critical_flag = any(
        any(crit in light for crit in CRITICAL_LIGHTS)
        for light in detected_lights
    )

    return {
        "findings": findings,
        "predicted_autograde": predicted_autograde,
        "critical_flag": critical_flag,
        "detected_warning_lights": detected_lights,
        "photo_count": len(photo_urls),
    }

import argparse
import json
import time
import urllib.request
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
WEATHER_URL = (
    "https://api.met.no/weatherapi/locationforecast/2.0/compact"
    "?lat=49.232&lon=28.468"
)
WEATHER_USER_AGENT = "v3exx1in-personal-site/1.0"
WEATHER_CACHE_SECONDS = 3 * 60 * 60
_weather_cache: Optional[Tuple[float, Dict[str, Any]]] = None
_weather_lock = Lock()


class WeatherUnavailable(Exception):
    pass


def get_weather() -> Dict[str, Any]:
    global _weather_cache

    with _weather_lock:
        now = time.monotonic()
        if _weather_cache is not None and now < _weather_cache[0]:
            return _weather_cache[1]

        request = urllib.request.Request(
            WEATHER_URL,
            headers={"User-Agent": WEATHER_USER_AGENT, "Accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                forecast = json.loads(response.read())

            current = forecast["properties"]["timeseries"][0]
            details = current["data"]["instant"]["details"]
            symbol = None
            for period_name in ("next_1_hours", "next_6_hours", "next_12_hours"):
                period = current["data"].get(period_name)
                if period:
                    symbol = period["summary"]["symbol_code"]
                    break

            temperature = details["air_temperature"]
            if not isinstance(temperature, (int, float)) or not isinstance(symbol, str):
                raise WeatherUnavailable("Forecast response is missing current conditions.")

            wind_speed = details.get("wind_speed")
            if not isinstance(wind_speed, (int, float)):
                wind_speed = None

            result = {
                "temperature": temperature,
                "symbol": symbol,
                "windSpeed": wind_speed,
                "time": current["time"],
            }
        except (OSError, ValueError, KeyError, IndexError, TypeError) as error:
            raise WeatherUnavailable("Could not retrieve the forecast.") from error

        _weather_cache = (time.monotonic() + WEATHER_CACHE_SECONDS, result)
        return result


class ProfileHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self) -> None:
        if urlsplit(self.path).path != "/api/weather":
            super().do_GET()
            return

        try:
            payload = get_weather()
            status = HTTPStatus.OK
        except WeatherUnavailable as error:
            self.log_error("Weather request failed: %s", error.__cause__ or error)
            payload = {"error": "Weather data is temporarily unavailable."}
            status = HTTPStatus.BAD_GATEWAY

        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the profile website locally.")
    parser.add_argument("--port", type=int, default=5501)
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), ProfileHandler)
    print(f"Serving the site at http://127.0.0.1:{args.port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

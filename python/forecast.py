
import json
import sys
import math
from datetime import date, timedelta

from statsmodels.tsa.holtwinters import ExponentialSmoothing


def detect_iqr_outliers(values):
    if not values:
        raise ValueError("Cannot detect outliers from empty sales data.")

    sorted_values = sorted(float(value) for value in values)

    def percentile(data, percentile_value):
        position = (len(data) - 1) * percentile_value
        lower = math.floor(position)
        upper = math.ceil(position)

        if lower == upper:
            return data[lower]

        return (
            data[lower] * (upper - position)
            + data[upper] * (position - lower)
        )

    q1 = percentile(sorted_values, 0.25)
    q3 = percentile(sorted_values, 0.75)

    iqr = q3 - q1
    lower_bound = q1 - 1.5 * iqr
    upper_bound = q3 + 1.5 * iqr

    outliers = []

    for index, value in enumerate(values):
        if value < lower_bound or value > upper_bound:
            outliers.append({
                "index": index,
                "value": value,
                "type": "low" if value < lower_bound else "high"
            })

    return {
        "q1": q1,
        "q3": q3,
        "iqr": iqr,
        "lower_bound": lower_bound,
        "upper_bound": upper_bound,
        "outlier_count": len(outliers),
        "outliers": outliers
    }


def forecast_sales(data):
    dates = data["dates"]
    values = data["values"]
    horizon = data.get("horizon", 28)
    training_window_days = data.get("training_window_days")
    seasonal_periods = data.get("seasonal_periods", 7)

    if not isinstance(dates, list) or not isinstance(values, list):
        raise ValueError("Dates and values must be lists.")

    if len(dates) != len(values):
        raise ValueError("Dates and values must have equal lengths.")

    if isinstance(horizon, bool) or not isinstance(horizon, int):
        raise ValueError("Horizon must be an integer.")

    if horizon < 1 or horizon > 28:
        raise ValueError("Horizon must be between 1 and 28 days.")

    if seasonal_periods not in (7, 365):
        raise ValueError("Seasonal period must be either 7 or 365.")

    if training_window_days is not None:
        if isinstance(training_window_days, bool):
            raise ValueError("Invalid training window.")

        if not isinstance(training_window_days, int):
            raise ValueError("Training window must be an integer.")

        if training_window_days < 14:
            raise ValueError("Training window must contain at least 14 days.")

        if training_window_days > len(values):
            raise ValueError("Not enough observations for the training window.")

    parsed_dates = []

    for value in dates:
        try:
            parsed_dates.append(date.fromisoformat(value))
        except (ValueError, TypeError):
            raise ValueError("Invalid date format. Use YYYY-MM-DD.")

    for i in range(1, len(parsed_dates)):
        expected = parsed_dates[i - 1] + timedelta(days=1)

        if parsed_dates[i] != expected:
            raise ValueError("Sales dates must be consecutive.")

    for value in values:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError("Sales quantities must be numbers.")

        if not math.isfinite(value) or value < 0:
            raise ValueError("Sales quantities must be finite and non-negative.")

    if training_window_days is not None:
        training_values = values[-training_window_days:]
    else:
        training_values = values

    minimum_observations = seasonal_periods * 2
    
    if len(training_values) < minimum_observations:
        raise ValueError(
            f"At least {minimum_observations} observations are required "
            f"for seasonal period {seasonal_periods}."
        )

    # Handle entirely zero-demand training periods.
    if not any(training_values):
        return {
            "model": f"holt_winters_{seasonal_periods}",
            "seasonal_periods": seasonal_periods,
            "training_window_days": training_window_days,
            "predictions": [0.0] * horizon
        }

    # Fit additive Holt-Winters.
    model = ExponentialSmoothing(
        training_values,
        trend="add",
        seasonal="add",
        seasonal_periods=seasonal_periods,
        initialization_method=(
            "heuristic" if seasonal_periods == 365
            else "estimated"
        )
    )

    fitted = model.fit(optimized=True)
    predictions = fitted.forecast(horizon)

    # Reject invalid numerical predictions.
    if not all(math.isfinite(float(value)) for value in predictions):
        raise ValueError(
            "Holt-Winters produced non-finite predictions."
        )

    return {
        "model": f"holt_winters_{seasonal_periods}",
        "seasonal_periods": seasonal_periods,
        "training_window_days": training_window_days,
        "predictions": [
            max(0.0, float(value))
            for value in predictions
        ]
    }


def main():
    try:
        data = json.load(sys.stdin)

        # Handle multiple forecasting requests.
        if "requests" in data:
            results = []

            for request in data["requests"]:
                results.append(forecast_sales(request))

            print(json.dumps({
                "success": True,
                "results": results
            }))

        # Preserve support for individual requests.
        else:
            result = forecast_sales(data)

            print(json.dumps({
                "success": True,
                "result": result
            }))

    except Exception as error:
        print(json.dumps({
            "success": False,
            "error": str(error)
        }))
        sys.exit(1)


if __name__ == "__main__":
    main()

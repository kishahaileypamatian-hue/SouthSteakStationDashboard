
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
            raise ValueError(
                "Training window must contain at least 14 days."
            )

        if training_window_days > len(values):
            raise ValueError(
                "Not enough observations for the training window."
            )

    parsed_dates = []

    for value in dates:
        try:
            parsed_dates.append(date.fromisoformat(value))
        except (ValueError, TypeError):
            raise ValueError(
                "Invalid date format. Use YYYY-MM-DD."
            )

    for i in range(1, len(parsed_dates)):
        expected = parsed_dates[i - 1] + timedelta(days=1)

        if parsed_dates[i] != expected:
            raise ValueError("Sales dates must be consecutive.")

    for value in values:
        if isinstance(value, bool) or not isinstance(
            value, (int, float)
        ):
            raise ValueError("Sales quantities must be numbers.")

        if not math.isfinite(value) or value < 0:
            raise ValueError(
                "Sales quantities must be finite and non-negative."
            )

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

    # Enable mathematical computation tracing only when requested.
    include_trace = data.get("include_trace", False) is True

    # Handle entirely zero-demand training periods.
    if not any(training_values):
        return {
            "model": f"holt_winters_{seasonal_periods}",
            "seasonal_periods": seasonal_periods,
            "training_window_days": training_window_days,
            "predictions": [0.0] * horizon,
            **({
                "computation": {
                    "zero_demand_shortcut": True,
                    "formula": "y_hat = 0 (all training demand is zero)",
                    "daily": [
                        {
                            "h": h,
                            "raw_prediction": 0.0,
                            "prediction": 0.0
                        }
                        for h in range(1, horizon + 1)
                    ]
                }
            } if include_trace else {})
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

    # Actual model fitting.
    fitted = model.fit(optimized=True)

    # Generate the actual forecast.
    predictions = fitted.forecast(horizon)

    # Reject invalid numerical predictions.
    if not all(
        math.isfinite(float(value))
        for value in predictions
    ):
        raise ValueError(
            "Holt-Winters produced non-finite predictions."
        )

    computation = {}

    if include_trace:

        # Extract the actual states from the same fitted model.
        # No separate model fitting is performed.

        level = float(fitted.level[-1])
        trend = float(fitted.trend[-1])

        season = [
            float(v)
            for v in fitted.season[-seasonal_periods:]
        ]

        params = fitted.params

        def finite_or_none(v):
            return (
                float(v)
                if v is not None and math.isfinite(float(v))
                else None
            )

        daily = []

        # Mathematical computation for every forecast day.
        for h, raw in enumerate(predictions, 1):

            seasonal = season[
                (h - 1) % seasonal_periods
            ]

            # Actual Holt-Winters forecast equation:
            # y_hat(t+h) = L + h*B + S_h

            reconstructed = (
                level
                + h * trend
                + seasonal
            )

            # Verify that the numerical substitution reproduces
            # the prediction generated by Statsmodels.
            if not math.isclose(
                reconstructed,
                float(raw),
                rel_tol=1e-8,
                abs_tol=1e-8
            ):
                raise ValueError(
                    "Holt-Winters trace does not reproduce the forecast."
                )

            daily.append({
                "h": h,
                "L": level,
                "B": trend,
                "S_h": seasonal,

                "substitution": (
                    f"{level:.17g} + "
                    f"{h} * {trend:.17g} + "
                    f"({seasonal:.17g})"
                ),

                "raw_prediction": float(raw),

                "prediction": max(
                    0.0,
                    float(raw)
                )
            })

        computation = {

            # General mathematical equation.
            "formula": (
                "y_hat(t+h) = max(0, L + h*B + S_h)"
            ),

            # Definitions of all mathematical symbols.
            "symbols": {
                "t": "last training day",
                "h": "forecast step (days)",
                "L": "final level (kg)",
                "B": "final trend (kg/day)",
                "S_h": "aligned seasonal component (kg)",
                "m": "seasonal period (days)",
                "alpha": "level smoothing",
                "beta": "trend smoothing",
                "gamma": "seasonal smoothing",
                "y_hat": "predicted demand (kg)"
            },

            # Actual fitted numerical parameters.
            "fitted_parameters": {

                "alpha": finite_or_none(
                    params["smoothing_level"]
                ),

                "beta": finite_or_none(
                    params["smoothing_trend"]
                ),

                "gamma": finite_or_none(
                    params["smoothing_seasonal"]
                ),

                "initial_level": finite_or_none(
                    params["initial_level"]
                ),

                "initial_trend": finite_or_none(
                    params["initial_trend"]
                ),

                "initial_seasons": [
                    float(v)
                    for v in params["initial_seasons"]
                ],

                "L": level,

                "B": trend,

                "final_seasons": season
            },

            # Manually specified model settings.
            "fixed_parameters": {
                "m": seasonal_periods
            },

            # Numerical computations for all forecast days.
            "daily": daily
        }

    return {

        **({
            "computation": computation
        } if include_trace else {}),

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
                results.append(
                    forecast_sales(request)
                )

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

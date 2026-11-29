
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Tooltip,
    Legend
} from 'chart.js';
import { Bar } from 'react-chartjs-2';

ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Tooltip,
    Legend
);

const sentiments = [
    { key: 'positive', label: 'Positive', color: '#16a34a' },
    { key: 'neutral', label: 'Neutral', color: '#dca008' },
    { key: 'negative', label: 'Negative', color: '#dc2626' }
];

function chartData(labels, records) {
    return {
        labels,
        datasets: sentiments.map(item => ({
            label: item.label,
            data: records.map(record =>
                record?.[item.key] ?? 0
            ),
            backgroundColor: item.color,
            borderRadius: 4,
            maxBarThickness: 40
        }))
    };
}

const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            position: 'top',
            labels: {
                font: {
                    family: 'DM Sans'
                }
            }
        },
        tooltip: {
            mode: 'index',
            intersect: false
        }
    },
    scales: {
        x: {
            grid: {
                display: false
            },
            ticks: {
                font: {
                    family: 'DM Sans'
                }
            }
        },
        y: {
            beginAtZero: true,
            ticks: {
                precision: 0,
                font: {
                    family: 'DM Sans'
                }
            },
            title: {
                display: true,
                text: 'Number of Reviews',
                font: {
                    family: 'DM Sans'
                }
            }
        }
    }
};

export default function SentimentCharts({ historical }) {
    const yearly = historical?.yearly ?? [];
    const years = yearly.map(record => record.year);

    if (!yearly.length) {
        return (
            <section className="sentiment-history-section">
                <h2>Historical Sentiment Analysis</h2>
                <p>No feedback available for the selected filters.</p>
            </section>
        );
    }

    return (
        <section className="sentiment-history-section">
            <h2>Historical Sentiment Analysis</h2>

            <div className="sentiment-history-panel">
                <h3>Yearly Sentiment Distribution</h3>

                <p>
                    Number of customer feedback entries
                    classified by sentiment each year.
                </p>

                <div className="sentiment-history-chart">
                    <Bar
                        data={chartData(
                            years.map(String),
                            yearly
                        )}
                        options={chartOptions}
                    />
                </div>
            </div>

            <p className="sentiment-history-note">
                The chart follows the selected date, product,
                search and verification filters. Clicking
                a sentiment face only filters the feedback
                table. Zero recorded reviews do not indicate
                neutral sentiment.
            </p>
        </section>
    );
}

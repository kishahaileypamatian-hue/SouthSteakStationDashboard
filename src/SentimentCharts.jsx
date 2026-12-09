
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Tooltip,
    Legend
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import InterpretationGuide from './InterpretationGuide';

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

                <div className="sentiment-history-chart">
                    <Bar
                        data={chartData(
                            years.map(String),
                            yearly
                        )}
                        options={chartOptions}
                    />
                </div>

                {/* Visualization Interpretation Guide */}

                <InterpretationGuide
                    title="How to interpret this chart"
                    purpose="Monitor changes in recorded customer feedback over time."
                >
                    <p>
                        This chart compares the number of positive,
                        neutral, and negative customer reviews
                        across years.
                    </p>

                    <p>
                        Higher bars indicate more recorded reviews
                        in the corresponding sentiment category.
                        Differences in feedback volume should be
                        considered when comparing years.
                    </p>
                </InterpretationGuide>

            </div>
        </section>
    );
}

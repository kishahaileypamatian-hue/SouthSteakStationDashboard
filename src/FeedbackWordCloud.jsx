
import { useEffect, useRef, useState } from 'react';

const WIDTH = 1000;
const HEIGHT = 440;

const SENTIMENT_COLORS = {
  positive: [
    '#166534',
    '#15803d',
    '#287d46',
    '#388e3c',
    '#4d7c0f',
    '#3f7954',
    '#56853b'
  ],

  neutral: [
    '#854d0e',
    '#a16207',
    '#92702d',
    '#a47723',
    '#795548',
    '#96713c',
    '#806044'
  ],

  negative: [
    '#991b1b',
    '#b91c1c',
    '#b93434',
    '#9f1239',
    '#be4545',
    '#881337',
    '#a83246'
  ]
};

function generateLayout(words, colors) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) return [];

  const placed = [];
  const padding = 5;

  for (const item of words) {
    const fontSize = Number(item.fontSize);

    if (!Number.isFinite(fontSize) || fontSize <= 0) {
      continue;
    }

    ctx.font = `700 ${fontSize}px "DM Sans", Arial, sans-serif`;

    const metrics = ctx.measureText(item.word);
    const width = metrics.width + padding * 2;
    const height = fontSize * 1.4 + padding * 2;

    // Search for an available position along a spiral.
    for (let i = 0; i < 4000; i++) {
      const angle = i * 0.24;
      const radius = 2.2 * Math.sqrt(i) * 2.5;

      const x =
        WIDTH / 2 + radius * 2.7 * Math.cos(angle);

      const y =
        HEIGHT / 2 + radius * 1.2 * Math.sin(angle);

      const box = {
        left: x - width / 2,
        right: x + width / 2,
        top: y - height / 2,
        bottom: y + height / 2
      };

      // Keep the word inside the visualization.
      const inside =
        box.left >= 12 &&
        box.right <= WIDTH - 12 &&
        box.top >= 12 &&
        box.bottom <= HEIGHT - 12;

      if (!inside) continue;

      // Prevent words from overlapping.
      const overlaps = placed.some(previous =>
        box.left < previous.box.right &&
        box.right > previous.box.left &&
        box.top < previous.box.bottom &&
        box.bottom > previous.box.top
      );

      if (overlaps) continue;

      placed.push({
        ...item,
        x,
        y,
        box,
        color: colors[placed.length % colors.length]
      });

      break;
    }
  }

  return placed;
}

export default function FeedbackWordCloud({
  data,
  sentiment = 'positive',
  title = 'Positive Feedback Word Cloud'
}) {
  const [layout, setLayout] = useState([]);
  const [selected, setSelected] = useState(null);
  const [showFrequency, setShowFrequency] = useState(false);

  const svgRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    function arrangeWords() {
      if (cancelled) return;

      setLayout(
  generateLayout(
    data?.words || [],
    SENTIMENT_COLORS[sentiment] ||
      SENTIMENT_COLORS.positive
  )
);
      setSelected(null);
    }

    if (document.fonts?.ready) {
      document.fonts.ready.then(arrangeWords);
    } else {
      arrangeWords();
    }

    return () => {
      cancelled = true;
    };
  }, [data, sentiment]);

  if (!data) return null;

  const words = data.words || [];

  return (
    <section
    className={`feedback-wordcloud wordcloud-${sentiment}`}
    aria-labelledby={`feedback-wordcloud-title-${sentiment}`}
    >

      <div className="wordcloud-header">
        <div>
            <h2 id={`feedback-wordcloud-title-${sentiment}`}>
            {title}
            </h2>

            <p>
            Frequently occurring words from
            customer feedback classified as {sentiment}.
            </p>
        </div>

        <button
          type="button"
          className="wordcloud-toggle"
          aria-expanded={showFrequency}
          onClick={() =>
            setShowFrequency(previous => !previous)
          }
        >
          {showFrequency
            ? 'Hide Word Frequencies'
            : 'View Word Frequencies'}
        </button>
      </div>

      <div className="wordcloud-statistics">

        <div>
          <span>Reviews Analyzed</span>
          <strong>
            {data.reviewCount.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>Processed Words</span>
          <strong>
            {data.tokenCount.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>Unique Words</span>
          <strong>
            {data.uniqueWordCount.toLocaleString()}
          </strong>
        </div>

        <div>
          <span>Displayed Words</span>
          <strong>
            {layout.length.toLocaleString()}
          </strong>
        </div>

      </div>

      {words.length === 0 ? (

    <div className="wordcloud-empty">
    {data.reviewCount === 0
        ? `No ${sentiment} feedback available.`
        : `No meaningful words were found in the ${sentiment} feedback.`}
    </div>

      ) : (

        <div className="wordcloud-visual">

          <svg
            ref={svgRef}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="group"
            aria-label={`${sentiment} customer feedback word cloud`}
          >

            {layout.map(item => (

              <text
                key={item.word}
                x={item.x}
                y={item.y}
                fontSize={item.fontSize}
                fontWeight="700"
                fontFamily="DM Sans, Arial, sans-serif"
                fill={item.color}
                textAnchor="middle"
                dominantBaseline="central"
                tabIndex={0}
                role="button"
                aria-label={`${item.word}: ${item.count} occurrences`}
                aria-pressed={selected?.word === item.word}
                className="wordcloud-word"
                onClick={() => setSelected(item)}
                onKeyDown={event => {
                  if (
                    event.key === 'Enter' ||
                    event.key === ' '
                  ) {
                    event.preventDefault();
                    setSelected(item);
                  }
                }}
              >

                <title>
                  {item.word}: {item.count} occurrences
                </title>

                {item.word}

              </text>

            ))}

          </svg>

        </div>

      )}

      {selected && (

        <div className="wordcloud-selected">

          <strong>{selected.word}</strong>

          <span>
            Frequency: {selected.count}
          </span>

          <span>
            Font size: {selected.fontSize.toFixed(2)} px
          </span>

          <button
            type="button"
            onClick={() => setSelected(null)}
          >
            Clear
          </button>

        </div>

      )}

        <p className="wordcloud-note">
        Larger words represent higher frequencies
        within this sentiment category.
        Colors identify the review category,
        not the sentiment of individual words.
        Business and product names are excluded.
        </p>

      {showFrequency && (

        <div className="wordcloud-frequency">

          <h3>Word Frequency Computations</h3>

          <div className="wordcloud-formula">
            <strong>Font Size Formula</strong>

            <p>
              S(w) = 9 + 46 × [f(w) / fmax]
            </p>

            <p>
              Maximum word frequency:
              {' '}
              <strong>
                {data.maximumFrequency}
              </strong>
            </p>
          </div>

          <div className="feedback-scroll">

            <table>

              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Word</th>
                  <th>Frequency</th>
                  <th>Numerical Computation</th>
                  <th>Font Size</th>
                </tr>
              </thead>

              <tbody>

                {words.map((item, index) => (

                  <tr key={item.word}>

                    <td>{index + 1}</td>

                    <td>{item.word}</td>

                    <td>{item.count}</td>

                    <td>
                      9 + 46 × (
                      {item.count} / {data.maximumFrequency}
                      )
                    </td>

                    <td>
                      {item.fontSize.toFixed(2)} px
                    </td>

                  </tr>

                ))}

                {!words.length && (
                  <tr>
                    <td colSpan="5">
                      No word frequencies available.
                    </td>
                  </tr>
                )}

              </tbody>

            </table>

          </div>

        </div>

      )}

    </section>
  );
}

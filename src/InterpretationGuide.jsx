
import './interpretationGuide.css';

export default function InterpretationGuide({
  children,
  purpose,
  title = 'How to interpret'
}) {
  return (
    <details className="interpretation-guide">
      <summary>
        <span className="interpretation-icon">i</span>
        <span>{title}</span>
      </summary>

      <div className="interpretation-content">
        {children}

        {purpose && (
          <p>
            <strong>Business use: </strong>
            {purpose}
          </p>
        )}
      </div>
    </details>
  );
}

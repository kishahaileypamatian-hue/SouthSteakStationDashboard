import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import ReportToolbar from './ReportToolbar';
import { RECOMMENDATION_PRODUCTS, RECOMMENDATION_RANGE, loadRecommendationData, selectRecommendations } from './data/recommendationData';
import './report.css';
import './recommendation.css';

function ProductSymbol({ label, tone = 'red' }) {
  return <div className="recommendation-product"><div className={`steak-symbol ${tone}`}><svg viewBox="0 0 64 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 23c1-9 12-6 20-11 10-6 20-9 27 0 8 10 8 18-4 23-15 7-35 6-42-2-3-3-3-7-1-10Z"/><path d="M6 23c8 12 33 12 48 1M9 22l13 10m-5-15 17 15m-5-21 17 17m-5-21 12 13M6 28c10 11 35 12 50-1"/></svg></div><strong>{label}</strong></div>;
}

function Direction({ direction = 'increase', tone }) {
  return <span className={`recommendation-arrow ${direction} ${tone || ''}`} role="img" aria-label={direction === 'increase' ? 'Increase' : direction === 'decrease' ? 'Decrease' : 'No change'}/>;
}

function RecommendationSection({ title, children, subtitle }) {
  return <section className="report-panel recommendation-section" aria-label={title}><header><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</header><div className="recommendation-products">{children}</div></section>;
}

export default function RecommendationPage() {
  const { onLogout } = useOutletContext();
  const [data, setData] = useState(loadRecommendationData);
  const [product, setProduct] = useState('all');
  const [range, setRange] = useState(RECOMMENDATION_RANGE);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const report = selectRecommendations(data, product, range);
  const month = report.date && new Date(`${report.date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  async function refresh() {
    setRefreshing(true); setNotice('Refreshing recommendations…');
    await new Promise(resolve => setTimeout(resolve, 500));
    setData(loadRecommendationData()); setProduct('all'); setRange(RECOMMENDATION_RANGE); setRefreshing(false); setNotice('Original mock recommendations and filters restored.');
  }
  return <div className="weekly-report recommendation-page"><ReportToolbar title="Recommendation Report" products={RECOMMENDATION_PRODUCTS} product={product} onProduct={setProduct} range={range} onRange={setRange} onRefresh={refresh} refreshing={refreshing} onLogout={onLogout} refreshLabel="Refresh recommendations"/>
    {(range.start !== RECOMMENDATION_RANGE.start || range.end !== RECOMMENDATION_RANGE.end) && <p className="range-summary">{range.start} – {range.end}</p>}<p className="report-status" role="status">{notice}</p>
    {!report.products.length ? <section className="report-panel recommendation-empty"><p>No recommendation data in this date range.</p></section> : <>
      <RecommendationSection title="Inventory Status by Product">{report.products.map(item => <article key={item.product} className="recommendation-item" aria-label={`${item.label} inventory`}><ProductSymbol label={item.label} tone={item.status.tone}/><div className="inventory-details"><div className="actual-percentage"><Direction direction="decrease" tone={item.status.tone}/><strong>{Math.round(item.percentage)}% of actual stock</strong></div><p className="available-stock">{item.available.toLocaleString()}kg In Stock</p><p className={`inventory-status ${item.status.tone}`}>{item.status.label}</p></div></article>)}</RecommendationSection>
      <RecommendationSection title="Suggested Stock Levels">{report.products.map(item => <article key={item.product} className="recommendation-item" aria-label={`${item.label} suggested stock`}><ProductSymbol label={item.label}/><Direction direction={item.direction}/><strong className="suggested-percentage">{Math.round(item.suggestedPercentage)}% of total forecasted<br/> demand</strong></article>)}</RecommendationSection>
      <RecommendationSection title="Replenishment Recommendation" subtitle={`Forecasted Demand for ${month}: ${report.totalForecast.toLocaleString()}kg`}>{report.products.map(item => <article key={item.product} className="recommendation-item" aria-label={`${item.label} replenishment`}><ProductSymbol label={item.label}/><Direction direction={item.replenishment > 0 ? 'increase' : 'steady'}/><strong className="replenishment-quantity">{item.replenishment.toLocaleString()}kg</strong></article>)}</RecommendationSection>
    </>}
  </div>;
}

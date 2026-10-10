import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { init, use, type EChartsType } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

use([LineChart, GridComponent, TooltipComponent, AriaComponent, SVGRenderer]);

export type DailyChartPoint = { date: string; views: number };
const dateLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

/** Shared ECharts presentation uses the nearest theme, including live previews. */
export function TimeSeriesChart({ points, label }: { points: readonly DailyChartPoint[]; label: string }) {
  const host = useRef<HTMLDivElement>(null), chart = useRef<EChartsType | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const helpId = useId();
  useEffect(() => {
    const node = host.current;
    if (!node || !points.length) return;
    const instance = init(node, undefined, { renderer: 'svg' });
    chart.current = instance;
    setSelected(null);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const render = () => {
      const style = getComputedStyle(node);
      const token = (name: string) => style.getPropertyValue(name).trim();
      const ink = token('--foreground'), muted = token('--muted-ink'), primary = token('--main');
      instance.setOption({
        animation: !motion.matches, animationDuration: 160, animationDurationUpdate: 160,
        textStyle: { fontFamily: token('--font-body'), color: ink },
        aria: { enabled: true, label: { description: `${label}. ${points.length} daily values in UTC. Use the arrow keys or the data table for exact counts.` } },
        grid: { left: 8, right: 16, top: 20, bottom: 16, containLabel: true },
        tooltip: { trigger: 'axis', renderMode: 'richText', backgroundColor: token('--surface'), borderColor: token('--border'), textStyle: { color: ink }, confine: true },
        xAxis: { type: 'category', boundaryGap: points.length === 1, data: points.map(point => point.date),
          axisLabel: { color: muted, hideOverlap: true, formatter: (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' }) },
          axisTick: { show: false }, axisLine: { lineStyle: { color: muted } } },
        yAxis: { type: 'value', min: 0, minInterval: 1, max: points.every(point => point.views === 0) ? 1 : undefined,
          axisLabel: { color: muted }, splitLine: { lineStyle: { color: muted, opacity: .18 } } },
        series: [{ type: 'line', name: 'Views', data: points.map(point => point.views), smooth: false,
          showSymbol: points.length === 1, symbolSize: 7, lineStyle: { color: primary, width: 3 }, itemStyle: { color: primary }, areaStyle: { color: primary, opacity: .08 } }],
      }, { notMerge: true });
    };
    render();
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(node);
    // Observe ancestors only: observing generated SVG attributes would cause a render loop.
    const theme = new MutationObserver(render);
    for (let ancestor = node.parentElement; ancestor; ancestor = ancestor.parentElement)
      theme.observe(ancestor, { attributes: true, attributeFilter: ['data-ossie-theme', 'data-ossie-font-pair', 'class', 'style'] });
    motion.addEventListener('change', render);
    return () => { resize.disconnect(); theme.disconnect(); motion.removeEventListener('change', render); instance.dispose(); chart.current = null; };
  }, [points, label]);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!points.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1
      : selected === null ? (event.key === 'ArrowLeft' ? points.length - 1 : 0)
      : Math.max(0, Math.min(points.length - 1, selected + (event.key === 'ArrowRight' ? 1 : -1)));
    setSelected(next);
    chart.current?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: next });
  };
  const point = selected === null ? undefined : points[selected];
  return <div role="group" aria-label={label}>
    <p id={helpId} className="sr-only">Use Left and Right arrow keys to inspect dates, or Home and End to reach the first and last date. Dates use UTC.</p>
    <div tabIndex={points.length ? 0 : undefined} role="group" aria-label="Daily views chart" aria-describedby={helpId}
      onKeyDown={move} onBlur={() => chart.current?.dispatchAction({ type: 'hideTip' })}
      style={{ borderRadius: 'var(--radius)' }} className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]">
      <div ref={host} style={{ width: '100%', height: 260 }} />
    </div>
    <p aria-live="polite" aria-atomic="true" style={{ minHeight: '1.5em', color: 'var(--muted-ink)', fontSize: 13 }}>
      {point ? `${dateLabel(point.date)} (UTC): ${point.views.toLocaleString()} ${point.views === 1 ? 'view' : 'views'}` : 'Hover or use the arrow keys for daily counts.'}
    </p>
  </div>;
}

import { Resvg } from '@resvg/resvg-js';

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function svgToPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 900 },
    background: '#ffffff',
  });
  return resvg.render().asPng();
}

export interface BarSeries {
  name: string;
  color: string;
  values: number[];
}

export function renderGroupedBarChart(title: string, labels: string[], series: BarSeries[]): Buffer {
  const width = 820;
  const height = 400;
  const padL = 65;
  const padR = 30;
  const padT = 65;
  const padB = 75;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = series.flatMap(s => s.values);
  const maxVal = Math.max(10, ...allVals) * 1.15;

  const groupW = plotW / Math.max(1, labels.length);
  const barW = Math.min(28, (groupW * 0.72) / Math.max(1, series.length));
  const groupContentW = barW * series.length + (series.length - 1) * 3;

  // Gridlines
  let grid = '';
  for (let i = 0; i <= 5; i++) {
    const val = Math.round((maxVal * i) / 5);
    const y = padT + plotH - (plotH * i) / 5;
    grid += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />`;
    grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" font-family="Arial, sans-serif">${val}</text>`;
  }

  // Bars + X labels
  let bars = '';
  labels.forEach((lbl, idx) => {
    const gx = padL + idx * groupW + (groupW - groupContentW) / 2;
    series.forEach((s, sIdx) => {
      const val = s.values[idx] || 0;
      const bh = (val / maxVal) * plotH;
      const x = gx + sIdx * (barW + 3);
      const y = padT + plotH - bh;
      bars += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="3" fill="${s.color}" />`;
      if (val > 0) {
        bars += `<text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="bold" fill="#334155" font-family="Arial, sans-serif">${val}</text>`;
      }
    });
    const lx = padL + idx * groupW + groupW / 2;
    bars += `<text x="${lx}" y="${padT + plotH + 20}" text-anchor="middle" font-size="11" font-weight="bold" fill="#1e293b" font-family="Arial, sans-serif">${escapeXml(lbl.slice(0, 14))}</text>`;
  });

  // Legend
  let legend = '';
  let lx = padL;
  series.forEach(s => {
    legend += `<rect x="${lx}" y="36" width="12" height="12" rx="2" fill="${s.color}" />`;
    legend += `<text x="${lx + 17}" y="46" font-size="11" fill="#334155" font-family="Arial, sans-serif">${escapeXml(s.name)}</text>`;
    lx += 110;
  });

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="#ffffff" />
      <text x="${padL}" y="24" font-size="15" font-weight="bold" fill="#0f172a" font-family="Arial, sans-serif">${escapeXml(title)}</text>
      ${legend}
      ${grid}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5" />
      ${bars}
    </svg>
  `;
  return svgToPng(svg);
}

export function renderParetoChart(
  title: string,
  items: { label: string; count: number; cumulativePct: number }[]
): Buffer {
  const width = 820;
  const height = 400;
  const padL = 65;
  const padR = 55;
  const padT = 60;
  const padB = 85;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxCount = Math.max(5, ...items.map(i => i.count)) * 1.15;
  const groupW = plotW / Math.max(1, items.length);
  const barW = Math.min(44, groupW * 0.6);

  let grid = '';
  for (let i = 0; i <= 5; i++) {
    const val = Math.round((maxCount * i) / 5);
    const pct = i * 20;
    const y = padT + plotH - (plotH * i) / 5;
    grid += `<line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />`;
    grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b" font-family="Arial, sans-serif">${val}</text>`;
    grid += `<text x="${width - padR + 8}" y="${y + 4}" text-anchor="start" font-size="11" fill="#6366f1" font-family="Arial, sans-serif">${pct}%</text>`;
  }

  // 80% line
  const y80 = padT + plotH - plotH * 0.8;
  grid += `<line x1="${padL}" y1="${y80}" x2="${width - padR}" y2="${y80}" stroke="#6366f1" stroke-dasharray="5,5" stroke-width="1.2" />`;
  grid += `<text x="${width - padR - 4}" y="${y80 - 5}" text-anchor="end" font-size="10" font-weight="bold" fill="#6366f1" font-family="Arial, sans-serif">Seuil 80%</text>`;

  let bars = '';
  const linePoints: string[] = [];

  items.forEach((item, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const bh = (item.count / maxCount) * plotH;
    const x = cx - barW / 2;
    const y = padT + plotH - bh;

    bars += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="3" fill="#ef4444" />`;
    bars += `<text x="${cx}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="bold" fill="#991b1b" font-family="Arial, sans-serif">${item.count}</text>`;

    const py = padT + plotH - (Math.min(100, item.cumulativePct) / 100) * plotH;
    linePoints.push(`${cx},${py}`);

    bars += `<text x="${cx}" y="${padT + plotH + 18}" text-anchor="middle" font-size="10" font-weight="bold" fill="#1e293b" font-family="Arial, sans-serif">${escapeXml(item.label.slice(0, 14))}</text>`;
  });

  const polyline = linePoints.length > 0
    ? `<polyline fill="none" stroke="#6366f1" stroke-width="2.5" points="${linePoints.join(' ')}" />`
    : '';

  const dots = linePoints.map(pt => {
    const [cx, cy] = pt.split(',');
    return `<circle cx="${cx}" cy="${cy}" r="4" fill="#6366f1" stroke="#ffffff" stroke-width="1.5" />`;
  }).join('');

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="#ffffff" />
      <text x="${padL}" y="24" font-size="15" font-weight="bold" fill="#0f172a" font-family="Arial, sans-serif">${escapeXml(title)}</text>
      <rect x="${padL}" y="34" width="12" height="12" rx="2" fill="#ef4444" />
      <text x="${padL + 17}" y="44" font-size="11" fill="#334155" font-family="Arial, sans-serif">Quantité défauts</text>
      <line x1="${padL + 130}" y1="40" x2="${padL + 150}" y2="40" stroke="#6366f1" stroke-width="2.5" />
      <text x="${padL + 155}" y="44" font-size="11" fill="#334155" font-family="Arial, sans-serif">Cumul %</text>
      ${grid}
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5" />
      <line x1="${padL}" y1="${padT + plotH}" x2="${width - padR}" y2="${padT + plotH}" stroke="#94a3b8" stroke-width="1.5" />
      ${bars}
      ${polyline}
      ${dots}
    </svg>
  `;
  return svgToPng(svg);
}

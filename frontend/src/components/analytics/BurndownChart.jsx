import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const getEvenlySpacedTicks = (points, maxTicks = 7) => {
  if (!points || points.length === 0) return [];
  const n = points.length;
  if (n <= maxTicks) return points.map((p) => p.label);

  const step = Math.ceil((n - 1) / (maxTicks - 1));
  const selected = [];
  for (let i = 0; i < n - 1; i += step) {
    selected.push(points[i].label);
  }
  const lastLabel = points[n - 1].label;
  if (selected[selected.length - 1] !== lastLabel) {
    selected.push(lastLabel);
  }
  return selected;
};

export default function BurndownChart({ data = [], message = '' }) {
  if (!data || data.length === 0) {
    return (
      <div className="h-[400px] flex flex-col items-center justify-center text-center px-6 text-on-surface-variant/70 font-medium gap-3">
        <span className="material-symbols-outlined text-4xl text-primary/40">monitoring</span>
        <p className="max-w-md text-sm font-semibold">
          {message || 'Không có dữ liệu để vẽ biểu đồ Burndown cho Sprint này'}
        </p>
      </div>
    );
  }

  const xTicks = getEvenlySpacedTicks(data);

  return (
    <div className="w-full h-[420px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 20, right: 30, left: 20, bottom: 28 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e0e0e0" />
          <XAxis
            dataKey="label"
            ticks={xTicks}
            interval={0}
            padding={{ left: 12, right: 12 }}
            tick={{ fontSize: 11, fill: '#666' }}
            label={{
              value: 'Ngày',
              position: 'insideBottom',
              offset: -12,
              style: { fill: '#475569', fontSize: 12, fontWeight: 600 }
            }}
          />
          <YAxis
            tick={{ fontSize: 12, fill: '#666' }}
            label={{
              value: 'Giờ còn lại (h)',
              angle: -90,
              position: 'insideLeft',
              style: { textAnchor: 'middle', fill: '#475569', fontSize: 12, fontWeight: 600 }
            }}
          />
          <Tooltip
            contentStyle={{
              borderRadius: '12px',
              border: 'none',
              boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
            }}
            formatter={(value, name) => [
              value !== null && value !== undefined ? `${value} h` : 'Chưa có dữ liệu',
              name
            ]}
            labelFormatter={(label, payload) => {
              const date = payload?.[0]?.payload?.date;
              return date ? `Ngày ${label} (${date})` : `Ngày ${label}`;
            }}
          />
          <Legend verticalAlign="top" height={36} />
          <Line
            type="monotone"
            dataKey="ideal"
            stroke="#94a3b8"
            strokeDasharray="5 5"
            name="Lý tưởng"
            dot={{ r: 3, fill: '#94a3b8' }}
            strokeWidth={2}
          />
          <Line
            type="monotone"
            dataKey="actual"
            stroke="#006494"
            strokeWidth={3}
            name="Thực tế"
            dot={{ r: 4, fill: '#006494' }}
            activeDot={{ r: 6 }}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

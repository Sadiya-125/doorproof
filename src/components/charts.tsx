"use client";
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";

const C = { GREEN: "#33a44c", AMBER: "#f59e0b", RED: "#dc2626" };
const tip = { contentStyle: { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 } };

export function RiskDonut({ data }: { data: { name: "GREEN" | "AMBER" | "RED"; value: number }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="relative h-56">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={2} stroke="none">
            {data.map((d) => <Cell key={d.name} fill={C[d.name]} />)}
          </Pie>
          <Tooltip {...tip} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div><div className="font-display text-2xl font-semibold">{total}</div><div className="text-xs text-slate-500">attempts</div></div>
      </div>
    </div>
  );
}

export function ActivityChart({ data, fill = false }: { data: { day: string; GREEN: number; AMBER: number; RED: number }[]; fill?: boolean }) {
  return (
    <div className={fill ? "absolute inset-x-5 bottom-5 top-0" : "h-64"}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip {...tip} cursor={{ fill: "#f1f5f9" }} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="GREEN" stackId="a" fill={C.GREEN} />
          <Bar dataKey="AMBER" stackId="a" fill={C.AMBER} />
          <Bar dataKey="RED" stackId="a" fill={C.RED} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiderChart({ data, fill = false }: { data: { rider: string; GREEN: number; AMBER: number; RED: number }[]; fill?: boolean }) {
  return (
    <div className={fill ? "absolute inset-x-5 bottom-5 top-0" : "h-64"}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 10, right: 12 }}>
          <CartesianGrid horizontal={false} stroke="#eef2f7" />
          <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="rider" width={96} tickLine={false} axisLine={false} fontSize={11} />
          <Tooltip {...tip} cursor={{ fill: "#f1f5f9" }} />
          <Bar dataKey="GREEN" stackId="a" fill={C.GREEN} />
          <Bar dataKey="AMBER" stackId="a" fill={C.AMBER} />
          <Bar dataKey="RED" stackId="a" fill={C.RED} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ScoreBars({ data, fill = false }: { data: { name: string; score: number }[]; fill?: boolean }) {
  return (
    <div className={fill ? "absolute inset-x-5 bottom-5 top-0" : "h-64"}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
          <YAxis domain={[0, 100]} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip {...tip} cursor={{ fill: "#f1f5f9" }} />
          <Bar dataKey="score" radius={[4, 4, 0, 0]}>
            {data.map((d) => <Cell key={d.name} fill={d.score >= 60 ? C.RED : d.score >= 30 ? C.AMBER : C.GREEN} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

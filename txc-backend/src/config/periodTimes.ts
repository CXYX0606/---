// config/periodTimes.ts —— 节次到时间的默认映射（可配置）
// PDF 课表常以「第 1-2 节」标注，本表用于换算成具体起止时间。
// 如需适配学校作息，只改这一处；前端说明页会通过 /api/campus/areas 同步展示。

export interface PeriodTime {
  period: number;
  start: string;
  end: string;
}

export const PERIOD_TIMES: PeriodTime[] = [
  { period: 1, start: "08:00", end: "08:45" },
  { period: 2, start: "08:55", end: "09:40" },
  { period: 3, start: "10:00", end: "10:45" },
  { period: 4, start: "10:55", end: "11:40" },
  { period: 5, start: "14:00", end: "14:45" },
  { period: 6, start: "14:55", end: "15:40" },
  { period: 7, start: "16:00", end: "16:45" },
  { period: 8, start: "16:55", end: "17:40" },
  { period: 9, start: "19:00", end: "19:45" },
  { period: 10, start: "19:55", end: "20:40" },
  { period: 11, start: "20:50", end: "21:35" },
  { period: 12, start: "21:45", end: "22:30" },
];

export function periodRange(start: number, end: number): { startTime: string; endTime: string } | null {
  const first = PERIOD_TIMES.find((item) => item.period === start);
  const last = PERIOD_TIMES.find((item) => item.period === end);
  if (!first || !last || end < start) return null;
  return { startTime: first.start, endTime: last.end };
}

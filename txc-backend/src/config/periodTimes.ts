// config/periodTimes.ts —— 节次到时间的默认映射（可配置）
// 学校确认：12 节、每节 40 分钟；第 9 节 17:55 结束，第 10 节 17:55 开始（17:55 当刻算第 10 节）。
// PDF 课表常以「第 1-2 节」标注，本表用于换算成具体起止时间。
// 如需适配学校作息，只改这一处；前端说明页会通过 /api/campus/areas 同步展示。

export interface PeriodTime {
  period: number;
  start: string;
  end: string;
}

export const PERIOD_TIMES: PeriodTime[] = [
  { period: 1, start: "08:30", end: "09:10" },
  { period: 2, start: "09:15", end: "09:55" },
  { period: 3, start: "10:15", end: "10:55" },
  { period: 4, start: "11:00", end: "11:40" },
  { period: 5, start: "14:00", end: "14:40" },
  { period: 6, start: "14:45", end: "15:25" },
  { period: 7, start: "15:40", end: "16:20" },
  { period: 8, start: "16:25", end: "17:05" },
  { period: 9, start: "17:15", end: "17:55" },
  { period: 10, start: "17:55", end: "18:35" },
  { period: 11, start: "19:10", end: "19:50" },
  { period: 12, start: "20:00", end: "20:40" },
];

export function periodRange(start: number, end: number): { startTime: string; endTime: string } | null {
  const first = PERIOD_TIMES.find((item) => item.period === start);
  const last = PERIOD_TIMES.find((item) => item.period === end);
  if (!first || !last || end < start) return null;
  return { startTime: first.start, endTime: last.end };
}

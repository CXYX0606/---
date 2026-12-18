// config/campusAreas.ts —— 校园区域配置（后端权威数据源，前端通过 GET /api/campus/areas 获取）
// 区域编码保持稳定：前端展示与数据库存储都使用 code，中文名仅用于展示。
// 距离规则：同区域=0，同大区/相邻大区=1，跨区域=2；相邻关系可直接改 ADJACENT_GROUP_PAIRS。

import { PERIOD_TIMES } from "./periodTimes.js";

export interface CampusArea {
  code: string;
  name: string;
}

export interface CampusAreaGroup {
  id: string;
  name: string;
  areas: CampusArea[];
}

export const CAMPUS_AREA_GROUPS: CampusAreaGroup[] = [
  {
    id: "dorm",
    name: "宿舍区",
    areas: Array.from({ length: 14 }, (_, i) => {
      const code = `C${i + 1}`;
      return { code, name: `${code}栋` };
    }),
  },
  {
    id: "teach",
    name: "教学楼区",
    areas: Array.from({ length: 9 }, (_, i) => {
      const code = `A${i + 1}`;
      return { code, name: `${code}教学楼` };
    }),
  },
  {
    id: "canteen",
    name: "食堂区",
    areas: [
      { code: "CT-E", name: "东区食堂" },
      { code: "CT-W", name: "西区食堂" },
    ],
  },
  {
    id: "sports",
    name: "运动场区",
    areas: [
      { code: "SP-E", name: "东区运动场" },
      { code: "SP-W", name: "西区运动场" },
    ],
  },
  {
    id: "gate",
    name: "校门口",
    areas: [
      { code: "GATE-MAIN", name: "正门" },
      { code: "GATE-SOUTH", name: "南门" },
      { code: "GATE-NORTH", name: "北门" },
      { code: "GATE-EAST", name: "东门" },
    ],
  },
];

// 大区相邻关系（双向）：宿舍↔食堂/运动场/校门，教学楼↔食堂/校门，食堂↔运动场
export const ADJACENT_GROUP_PAIRS: Array<[string, string]> = [
  ["dorm", "canteen"],
  ["dorm", "sports"],
  ["dorm", "gate"],
  ["teach", "canteen"],
  ["teach", "gate"],
  ["canteen", "sports"],
];

const AREA_GROUP = new Map<string, string>();
const AREA_NAME = new Map<string, string>();
const GROUP_NAME = new Map<string, string>();
for (const group of CAMPUS_AREA_GROUPS) {
  GROUP_NAME.set(group.id, group.name);
  for (const area of group.areas) {
    AREA_GROUP.set(area.code, group.id);
    AREA_NAME.set(area.code, area.name);
  }
}

const ADJACENT_SET = new Set<string>();
for (const [a, b] of ADJACENT_GROUP_PAIRS) {
  ADJACENT_SET.add(`${a}|${b}`);
  ADJACENT_SET.add(`${b}|${a}`);
}

export function isCampusArea(code: unknown): boolean {
  return typeof code === "string" && AREA_GROUP.has(code);
}

export function areaName(code: string): string {
  return AREA_NAME.get(code) ?? "";
}

export function areaGroup(code: string): string {
  return AREA_GROUP.get(code) ?? "";
}

export function groupName(groupId: string): string {
  return GROUP_NAME.get(groupId) ?? "";
}

// 0=同区域，1=同大区或相邻大区，2=跨区域
export function areaDistance(from: string | null | undefined, to: string | null | undefined): number {
  if (!from || !to) return 2;
  if (from === to) return 0;
  const ga = AREA_GROUP.get(from);
  const gb = AREA_GROUP.get(to);
  if (!ga || !gb) return 2;
  if (ga === gb) return 1;
  return ADJACENT_SET.has(`${ga}|${gb}`) ? 1 : 2;
}

// 从自由文本中匹配区域编码（CSV/ICS 导入用）：支持 code、中文名、A3-201 这类简写
export function matchCampusArea(text: string | null | undefined): string {
  const raw = String(text ?? "").trim();
  if (!raw) return "";
  const compact = raw.replace(/\s+/g, "");
  for (const group of CAMPUS_AREA_GROUPS) {
    for (const area of group.areas) {
      if (compact === area.code || compact === area.name || compact.includes(area.name)) {
        return area.code;
      }
    }
  }
  for (const group of CAMPUS_AREA_GROUPS) {
    for (const area of group.areas) {
      const escaped = area.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^A-Za-z0-9])${escaped}([^0-9]|$)`, "i");
      if (re.test(compact)) return area.code;
    }
  }
  return "";
}

export const CAMPUS_AREA_CONFIG = {
  version: "1.0",
  groups: CAMPUS_AREA_GROUPS,
  adjacentGroupPairs: ADJACENT_GROUP_PAIRS,
  distanceRule: { same: 0, adjacent: 1, cross: 2 },
  periodTimes: PERIOD_TIMES,
};

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const outputDirectory = path.join(root, "assets", "flows");
const checkOnly = process.argv.includes("--check");
const fontFamily =
  "'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', ui-monospace, monospace";

const palette = {
  paper: "#f2e4bd",
  paperLight: "#fbf3dc",
  paperEdge: "#e5d19e",
  navy: "#17313b",
  navyLight: "#214350",
  teal: "#4f7773",
  tealDark: "#3f615e",
  orange: "#c55c2f",
  orangeDark: "#a84a22",
  olive: "#6f7453",
  inkSoft: "#3a525a",
};

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const skillFlows = [
  {
    slug: "test",
    index: "15",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 测试设计与独立验收",
    subtitle: "批准要求 → 可观察测试或验收证据",
    stages: [
      ["查证", "原始要求"],
      ["锁定", "行为预期"],
      ["设计场景", "或验收目标"],
      ["关键反例", "与运行证据"],
      ["测试设计", "或验收结论"],
    ],
  },
  {
    slug: "research",
    index: "14",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 产品研究",
    subtitle: "产品机会 → 有证据的投入决定",
    stages: [
      ["用户任务", "与约束"],
      ["竞品", "与替代"],
      ["证据", "与反证"],
      ["假设", "与验证"],
      ["研究结论", "或需求交接"],
    ],
  },
  {
    slug: "discovery",
    index: "01",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 需求澄清",
    subtitle: "从 0 到 1 → 已批准产品契约",
    stages: [
      ["用户", "问题"],
      ["MVP", "边界"],
      ["需求", "与指标"],
      ["批准", "PRD"],
      ["任务单", "或项目图"],
    ],
  },
  {
    slug: "uiux",
    index: "02",
    layer: "条件设计",
    layerColor: palette.orange,
    title: "SCD 体验设计",
    subtitle: "产品意图 → 可交付体验",
    stages: [
      ["产品", "核心"],
      ["用户旅程", "与状态"],
      ["视觉包", "与原型"],
      ["契约", "统一"],
      ["确认就绪", "交付"],
    ],
  },
  {
    slug: "architecture",
    index: "03",
    layer: "条件设计",
    layerColor: palette.orange,
    title: "SCD 架构设计",
    subtitle: "产品规则 → 机器契约",
    stages: [
      ["仓库", "事实"],
      ["设计", "切片"],
      ["领域", "边界"],
      ["机器", "契约"],
      ["就绪", "交付"],
    ],
  },
  {
    slug: "project",
    index: "04",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 项目拆解",
    subtitle: "批准产品契约 → 可执行任务图",
    stages: [
      ["PRD", "基线"],
      ["交付", "切片"],
      ["依赖", "图"],
      ["就绪", "校验"],
      ["任务单", "集合"],
    ],
  },
  {
    slug: "execute",
    index: "05",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 项目执行",
    subtitle: "已批准任务图 → 安全交付波次",
    stages: [
      ["项目图", "复核"],
      ["就绪波次", "选择"],
      ["隔离任务", "并行"],
      ["逐个合并", "重算"],
      ["集成", "验收"],
    ],
  },
  {
    slug: "quickdev",
    index: "06",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 快速开发",
    subtitle: "任务单 → 验证并合并的代码",
    stages: [
      ["中文任务单", "默认继续"],
      ["诊断实现", "工程检查"],
      ["完成审计", "页面验收"],
      ["独立验收", "通过门"],
      ["合并复核", "关闭任务单"],
    ],
  },
  {
    slug: "knowledge",
    index: "07",
    layer: "主动治理",
    layerColor: palette.olive,
    title: "SCD 知识沉淀",
    subtitle: "已证实经验 → 可用知识",
    stages: [
      ["显式", "请求"],
      ["定位", "存储"],
      ["证据", "与范围"],
      ["确认", "变更"],
      ["写入", "或检索"],
    ],
  },
  {
    slug: "maintenance",
    index: "08",
    layer: "主动治理",
    layerColor: palette.olive,
    title: "SCD 仓库维护",
    subtitle: "仓库信号 → 有边界的修复",
    stages: [
      ["选择", "范围"],
      ["收集", "信号"],
      ["核实", "问题"],
      ["有界", "修复"],
      ["复核", "证据"],
    ],
  },
  {
    slug: "evolve",
    index: "09",
    layer: "主动治理",
    layerColor: palette.olive,
    title: "SCD 技能演进",
    subtitle: "已观察失败 → 可回滚试验",
    stages: [
      ["可见", "证据"],
      ["原因", "归因"],
      ["识别", "候选"],
      ["人工", "批准"],
      ["试验", "或回滚"],
    ],
  },
  {
    slug: "reengineering",
    index: "10",
    layer: "条件设计 · 再工程",
    layerColor: palette.orange,
    title: "SCD 项目再工程",
    subtitle: "旧系统 → 可验证的新实现",
    stages: [
      ["固定", "上游"],
      ["行为", "基线"],
      ["兼容", "边界"],
      ["任务图", "执行"],
      ["集成", "验收"],
    ],
  },
  {
    slug: "next",
    index: "11",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 下一步导航",
    subtitle: "实时项目状态 → 唯一下一步",
    stages: [
      ["选择", "范围"],
      ["读取", "实时证据"],
      ["分类", "当前状态"],
      ["判断", "唯一下一步"],
      ["交接", "责任技能"],
    ],
  },
  {
    slug: "understand",
    index: "17",
    layer: "核心交付",
    layerColor: palette.teal,
    title: "SCD 子系统理解",
    subtitle: "陌生子系统 → onboarding 级讲解与可选批判",
    stages: [
      ["解析问题", "判定复杂度"],
      ["并行探索", "不重叠角度"],
      ["合成讲解", "五段结构"],
      ["六棱镜批判", "仅显式要求"],
      ["四桶裁决", "证据分级"],
    ],
  },
  {
    slug: "interview",
    index: "12",
    layer: "个人能力",
    layerColor: palette.olive,
    title: "SCD 面试题沉淀",
    subtitle: "对话技术内容 → 可复习的面试题",
    stages: [
      ["显式", "请求"],
      ["回顾", "对话"],
      ["提炼", "候选题目"],
      ["确认", "草稿"],
      ["写入", "或检索"],
    ],
  },
  {
    slug: "agents-rules",
    index: "16",
    layer: "主动治理",
    layerColor: palette.olive,
    title: "SCD AGENTS.md 规则",
    subtitle: "对话证据 → 全局生效的仓库规则",
    stages: [
      ["显式", "请求"],
      ["提炼", "候选规则"],
      ["全局", "准入门"],
      ["确认", "精确 diff"],
      ["写入标记块", "并 git add"],
    ],
  },
  {
    slug: "ui-polish",
    index: "13",
    layer: "条件设计",
    layerColor: palette.orange,
    title: "SCD 页面优化",
    subtitle: "已有页面 → 有证据的视觉改善",
    stages: [
      ["页面", "基线"],
      ["视觉", "增量"],
      ["QuickDev", "实施"],
      ["八维", "复查"],
      ["前后", "对比"],
    ],
  },
];

function svgFrame({
  title,
  subtitle,
  index,
  layer,
  layerColor,
  body,
  height = 296,
}) {
  const ticks = Array.from({ length: 23 }, (_, i) => {
    const x = 48 + i * 50;
    const h = i % 4 === 0 ? 7 : 4;
    return `<line x1="${x}" y1="${height - 16}" x2="${x}" y2="${height - 16 - h}" stroke="${palette.navy}" stroke-width="1" opacity="0.28"/>`;
  }).join("");

  const layerPill = layer
    ? (() => {
        const w = Math.max(82, layer.length * 14 + 28);
        const x = 1152 - w;
        return `<rect x="${x}" y="27" width="${w}" height="24" rx="12" fill="${layerColor}" opacity="0.14" stroke="${layerColor}" stroke-width="1.2"/>
  <circle cx="${x + 13}" cy="39" r="3.2" fill="${layerColor}"/>
  <text x="${x + w / 2 + 5}" y="43" fill="${palette.navy}" text-anchor="middle" font-family="${fontFamily}" font-size="11.5" font-weight="700" letter-spacing="0.6">${escapeXml(layer)}</text>`;
      })()
    : "";

  const subtitleY = layer ? 68 : 49;
  const subtitleAnchorX = 1152;
  const subtitleBlock = layer
    ? `<text x="${subtitleAnchorX}" y="${subtitleY}" fill="${palette.teal}" text-anchor="end" font-family="${fontFamily}" font-size="12.5" font-weight="700" letter-spacing="0.9">${escapeXml(subtitle)}</text>`
    : `<text x="${subtitleAnchorX}" y="${subtitleY}" fill="${palette.teal}" text-anchor="end" font-family="${fontFamily}" font-size="13" font-weight="700" letter-spacing="1.4">${escapeXml(subtitle)}</text>`;

  const ruleY = layer ? 83 : 76;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(title)}</title>
  <desc id="desc">${escapeXml(subtitle)}</desc>
  <defs>
    <radialGradient id="paperVignette" cx="50%" cy="46%" r="68%">
      <stop offset="0%" stop-color="${palette.paperLight}"/>
      <stop offset="72%" stop-color="${palette.paper}"/>
      <stop offset="100%" stop-color="${palette.paperEdge}"/>
    </radialGradient>
    <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="${palette.navy}" stroke-width="0.55" opacity="0.08"/>
    </pattern>
    <pattern id="gridMajor" width="96" height="96" patternUnits="userSpaceOnUse">
      <path d="M 96 0 L 0 0 0 96" fill="none" stroke="${palette.navy}" stroke-width="0.9" opacity="0.1"/>
    </pattern>
    <filter id="paperNoise" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" seed="11"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="table" tableValues="0 0.065"/></feComponentTransfer>
    </filter>
    <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 L 2.2 5 z" fill="${palette.orange}"/>
    </marker>
    <marker id="arrowTeal" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 L 2.2 5 z" fill="${palette.teal}"/>
    </marker>
  </defs>
  <rect width="1200" height="${height}" rx="18" fill="url(#paperVignette)"/>
  <rect width="1200" height="${height}" rx="18" fill="url(#grid)"/>
  <rect width="1200" height="${height}" rx="18" fill="url(#gridMajor)"/>
  <rect width="1200" height="${height}" rx="18" filter="url(#paperNoise)" opacity="0.85"/>
  <rect x="11" y="11" width="1178" height="${height - 22}" rx="12" fill="none" stroke="${palette.navy}" stroke-width="2"/>
  <rect x="16" y="16" width="1168" height="${height - 32}" rx="9" fill="none" stroke="${palette.navy}" stroke-width="0.75" opacity="0.35"/>
  <g stroke="${palette.orange}" stroke-width="1.8" opacity="0.9">
    <path d="M 18 46 H 30 M 24 40 V 52"/>
    <path d="M 1170 46 H 1182 M 1176 40 V 52"/>
    <path d="M 18 ${height - 36} H 30 M 24 ${height - 42} V ${height - 30}"/>
    <path d="M 1170 ${height - 36} H 1182 M 1176 ${height - 42} V ${height - 30}"/>
  </g>
  <rect x="36" y="29" width="88" height="30" rx="15" fill="${palette.navy}"/>
  <circle cx="50" cy="44" r="3.5" fill="${palette.orange}"/>
  <text x="84" y="49" fill="${palette.paperLight}" text-anchor="middle" font-family="${fontFamily}" font-size="13" font-weight="700">${escapeXml(index)}</text>
  <text x="138" y="51" fill="${palette.navy}" font-family="${fontFamily}" font-size="25" font-weight="800" letter-spacing="1.1">${escapeXml(title)}</text>
  ${layerPill}
  ${subtitleBlock}
  <line x1="36" y1="${ruleY}" x2="1164" y2="${ruleY}" stroke="${palette.navy}" stroke-width="1.5" opacity="0.5"/>
  <line x1="36" y1="${ruleY + 3.5}" x2="220" y2="${ruleY + 3.5}" stroke="${palette.orange}" stroke-width="2" opacity="0.85"/>
  ${body}
  ${ticks}
</svg>
`;
}

function renderSkillFlow(flow) {
  const nodeWidth = 178;
  const nodeHeight = 92;
  const gap = 50;
  const startX = 55;
  const y = 122;
  const railY = 246;

  const nodes = flow.stages
    .map((stage, stageIndex) => {
      const x = startX + stageIndex * (nodeWidth + gap);
      const cx = x + nodeWidth / 2;
      const number = String(stageIndex + 1).padStart(2, "0");
      const isLast = stageIndex === flow.stages.length - 1;
      const fill = isLast
        ? palette.orange
        : stageIndex % 2 === 0
          ? palette.navy
          : palette.teal;
      const innerStroke = isLast ? palette.paperLight : palette.paperLight;
      const connector = isLast
        ? ""
        : `<g>
      <circle cx="${x + nodeWidth + 5}" cy="${y + nodeHeight / 2}" r="3.5" fill="${palette.paperLight}" stroke="${palette.orange}" stroke-width="2"/>
      <path d="M ${x + nodeWidth + 9} ${y + nodeHeight / 2} H ${x + nodeWidth + gap - 10}" fill="none" stroke="${palette.navy}" stroke-width="4.5" opacity="0.16"/>
      <path d="M ${x + nodeWidth + 9} ${y + nodeHeight / 2} H ${x + nodeWidth + gap - 10}" fill="none" stroke="${palette.orange}" stroke-width="2.6" marker-end="url(#arrow)"/>
    </g>`;

      const railMarker = `<g>
      <line x1="${cx}" y1="${y + nodeHeight + 3}" x2="${cx}" y2="${railY - 5}" stroke="${palette.navy}" stroke-width="1" stroke-dasharray="3 3" opacity="0.35"/>
      <circle cx="${cx}" cy="${railY}" r="${isLast ? 7 : 5}" fill="${isLast ? palette.orange : palette.paperLight}" stroke="${palette.navy}" stroke-width="1.8"/>
      ${isLast ? `<circle cx="${cx}" cy="${railY}" r="2.6" fill="${palette.paperLight}"/>` : ""}
    </g>`;

      return `${connector}
    <g>
      <rect x="${x + 3}" y="${y + 4}" width="${nodeWidth}" height="${nodeHeight}" rx="10" fill="${palette.navy}" opacity="0.18"/>
      <rect x="${x}" y="${y}" width="${nodeWidth}" height="${nodeHeight}" rx="10" fill="${fill}" stroke="${palette.navy}" stroke-width="2"/>
      <rect x="${x + 4}" y="${y + 4}" width="${nodeWidth - 8}" height="${nodeHeight - 8}" rx="7" fill="none" stroke="${innerStroke}" stroke-width="0.9" opacity="0.24"/>
      <circle cx="${x + 24}" cy="${y + 23}" r="12.5" fill="${palette.paperLight}" stroke="${isLast ? palette.navy : palette.orange}" stroke-width="1.8"/>
      <text x="${x + 24}" y="${y + 27.5}" fill="${palette.navy}" text-anchor="middle" font-family="${fontFamily}" font-size="11" font-weight="800">${number}</text>
      <text x="${cx}" y="${y + 49}" fill="${palette.paperLight}" text-anchor="middle" font-family="${fontFamily}" font-size="15.5" font-weight="800" letter-spacing="0.7">
        <tspan x="${cx}" dy="0">${escapeXml(stage[0])}</tspan>
        <tspan x="${cx}" dy="22">${escapeXml(stage[1])}</tspan>
      </text>
    </g>
    ${railMarker}`;
    })
    .join("\n");

  return svgFrame({
    title: flow.title,
    subtitle: flow.subtitle,
    index: `流程 ${flow.index}`,
    layer: flow.layer,
    layerColor: flow.layerColor,
    height: 296,
    body: `
  <path d="M 55 ${railY} H 1145" stroke="${palette.olive}" stroke-width="1.8" stroke-dasharray="5 7" opacity="0.65"/>
  <circle cx="55" cy="${railY}" r="4.5" fill="${palette.navy}"/>
  <circle cx="1145" cy="${railY}" r="4.5" fill="${palette.orange}"/>
  <text x="55" y="${railY + 20}" fill="${palette.inkSoft}" font-family="${fontFamily}" font-size="10.5" font-weight="700" letter-spacing="0.8">START · 入口</text>
  <text x="1145" y="${railY + 20}" fill="${palette.orange}" text-anchor="end" font-family="${fontFamily}" font-size="10.5" font-weight="700" letter-spacing="0.8">VERIFIED OUTPUT · 产出</text>
  ${nodes}`,
  });
}

function overviewNode({ x, y, width, label, step, tone = "navy" }) {
  const [first, second] = label;
  const fill =
    tone === "orange"
      ? palette.orange
      : tone === "teal"
        ? palette.teal
        : palette.navy;
  return `<g>
    <rect x="${x + 3}" y="${y + 4}" width="${width}" height="78" rx="9" fill="${palette.navy}" opacity="0.18"/>
    <rect x="${x}" y="${y}" width="${width}" height="78" rx="9" fill="${fill}" stroke="${palette.navy}" stroke-width="2"/>
    <rect x="${x + 4}" y="${y + 4}" width="${width - 8}" height="70" rx="6" fill="none" stroke="${palette.paperLight}" stroke-width="0.9" opacity="0.24"/>
    <rect x="${x + width / 2 - 14}" y="${y - 10}" width="28" height="18" rx="9" fill="${palette.paperLight}" stroke="${tone === "orange" ? palette.orange : palette.navy}" stroke-width="1.5"/>
    <text x="${x + width / 2}" y="${y + 3}" fill="${palette.navy}" text-anchor="middle" font-family="${fontFamily}" font-size="9.5" font-weight="800">${step}</text>
    <text x="${x + width / 2}" y="${y + 36}" fill="${palette.paperLight}" text-anchor="middle" font-family="${fontFamily}" font-size="14.5" font-weight="800" letter-spacing="0.6">
      <tspan x="${x + width / 2}">${escapeXml(first)}</tspan>
      <tspan x="${x + width / 2}" dy="21">${escapeXml(second)}</tspan>
    </text>
  </g>`;
}

function governanceCard({ x, y, width, title, desc, dotColor, iconPath }) {
  return `<g>
    <rect x="${x + 3}" y="${y + 4}" width="${width}" height="74" rx="37" fill="${palette.navy}" opacity="0.12"/>
    <rect x="${x}" y="${y}" width="${width}" height="74" rx="37" fill="${palette.paperLight}" stroke="${palette.navy}" stroke-width="1.8"/>
    <rect x="${x + 5}" y="${y + 5}" width="${width - 10}" height="64" rx="32" fill="none" stroke="${palette.olive}" stroke-width="0.9" stroke-dasharray="4 4" opacity="0.65"/>
    <circle cx="${x + 38}" cy="${y + 37}" r="21" fill="${dotColor}" stroke="${palette.navy}" stroke-width="1.4"/>
    <g transform="translate(${x + 26}, ${y + 25})" fill="none" stroke="${palette.paperLight}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      ${iconPath}
    </g>
    <text x="${x + 70}" y="${y + 33}" fill="${palette.navy}" font-family="${fontFamily}" font-size="14.5" font-weight="800">${escapeXml(title)}</text>
    <text x="${x + 70}" y="${y + 53}" fill="${palette.teal}" font-family="${fontFamily}" font-size="11.5" font-weight="700">${escapeXml(desc)}</text>
  </g>`;
}

function renderOverview() {
  const mainY = 132;
  const nodes = [
    { x: 30, width: 96, step: "01", label: ["请求", "到达"], tone: "navy" },
    { x: 152, width: 112, step: "02", label: ["澄清", "或 PRD"], tone: "teal" },
    {
      x: 290,
      width: 136,
      step: "03",
      label: ["按需体验", "或架构设计"],
      tone: "teal",
    },
    {
      x: 452,
      width: 108,
      step: "04",
      label: ["按需项目", "拆解"],
      tone: "teal",
    },
    {
      x: 586,
      width: 108,
      step: "05",
      label: ["就绪波次", "执行"],
      tone: "navy",
    },
    {
      x: 720,
      width: 110,
      step: "06",
      label: ["QUICKDEV", "交付"],
      tone: "navy",
    },
    {
      x: 856,
      width: 106,
      step: "07",
      label: ["独立", "验收"],
      tone: "navy",
    },
    {
      x: 988,
      width: 182,
      step: "08",
      label: ["合并主分支", "关闭任务单"],
      tone: "orange",
    },
  ];
  const body = nodes
    .map((node, nodeIndex) => {
      const connector =
        nodeIndex === nodes.length - 1
          ? ""
          : `<path d="M ${node.x + node.width + 4} ${mainY + 39} H ${nodes[nodeIndex + 1].x - 5}" fill="none" stroke="${palette.orange}" stroke-width="2.6" marker-end="url(#arrow)"/>`;
      return `${connector}${overviewNode({ ...node, y: mainY })}`;
    })
    .join("\n");

  return svgFrame({
    title: "THINLOOP 开发闭环",
    subtitle: "深入理解 → 验证交付",
    index: "闭环",
    height: 432,
    body: `
  <rect x="142" y="102" width="428" height="122" rx="14" fill="${palette.teal}" opacity="0.06" stroke="${palette.teal}" stroke-width="1.3" stroke-dasharray="5 5"/>
  <rect x="278" y="92" width="156" height="20" rx="10" fill="${palette.paperLight}" stroke="${palette.teal}" stroke-width="1.1"/>
  <text x="356" y="106" fill="${palette.tealDark}" text-anchor="middle" font-family="${fontFamily}" font-size="10.5" font-weight="800" letter-spacing="0.6">复杂任务按需启用 · 可跳过</text>
  ${body}
  <path d="M 1079 216 V 262 Q 1079 278 1063 278 H 94 Q 78 278 78 262 V 219" fill="none" stroke="${palette.teal}" stroke-width="2.3" stroke-dasharray="7 6" marker-end="url(#arrowTeal)"/>
  <rect x="520" y="266" width="160" height="24" rx="12" fill="${palette.paperLight}" stroke="${palette.teal}" stroke-width="1.3"/>
  <text x="600" y="282" fill="${palette.tealDark}" text-anchor="middle" font-family="${fontFamily}" font-size="11.5" font-weight="800" letter-spacing="1.0">↻ 证据回流闭环</text>
  ${governanceCard({
    x: 120,
    y: 312,
    width: 280,
    title: "知识沉淀",
    desc: "明确写入 / 按需检索",
    dotColor: palette.olive,
    iconPath:
      '<path d="M4 5h12a2 2 0 0 1 2 2v12H6a2 2 0 0 1-2-2V5z"/><path d="M8 9h6M8 13h4"/>',
  })}
  ${governanceCard({
    x: 460,
    y: 312,
    width: 280,
    title: "仓库维护",
    desc: "审计 / 有界修复",
    dotColor: palette.orange,
    iconPath:
      '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  })}
  ${governanceCard({
    x: 800,
    y: 312,
    width: 280,
    title: "技能演进",
    desc: "批准后进行可回滚试验",
    dotColor: palette.navy,
    iconPath:
      '<path d="M4 16l5-5 4 4 7-7"/><path d="M15 8h5v5"/>',
  })}`,
  });
}

const outputs = new Map([
  ["thinloop-overview.svg", renderOverview()],
  ...skillFlows.map((flow) => [`scd-${flow.slug}.svg`, renderSkillFlow(flow)]),
]);

if (!checkOnly) {
  fs.mkdirSync(outputDirectory, { recursive: true });
}

const mismatches = [];
for (const [fileName, expected] of outputs) {
  const target = path.join(outputDirectory, fileName);
  if (checkOnly) {
    const actual = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
    if (actual !== expected) {
      mismatches.push(path.relative(root, target));
    }
  } else {
    fs.writeFileSync(target, expected);
    process.stdout.write(`${path.relative(root, target)}\n`);
  }
}

if (mismatches.length > 0) {
  process.stderr.write(
    `README diagrams are missing or stale:\n${mismatches.map((file) => `- ${file}`).join("\n")}\n`,
  );
  process.exitCode = 1;
}

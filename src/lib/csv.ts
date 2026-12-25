export interface ExcelSheet {
  name: string;
  headers: string[];
  rows: Array<Array<unknown>>;
}

export interface WbsImportRow {
  rowNumber: number;
  wbsCode: string;
  parentWbsCode: string | null;
  title: string;
  type: "PHASE" | "TASK" | "MILESTONE";
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  startDate: string | null;
  endDate: string | null;
  estimatedHours: number;
  progress: number;
  assigneeEmail: string | null;
  description: string | null;
}

export interface WbsImportParseResult {
  rows: WbsImportRow[];
  errors: Array<{ rowNumber: number; message: string }>;
  warnings: string[];
}

const MAX_WBS_IMPORT_ROWS = 500;

export function neutralizeFormulaCell(text: string): string {
  if (!text) return text;
  if (/^[=+@\t\r]/.test(text)) {
    return `'${text}`;
  }
  if (text.startsWith("-") && !/^-\d+(?:\.\d+)?$/.test(text)) {
    return `'${text}`;
  }
  return text;
}

function normalizeCellValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  return neutralizeFormulaCell(String(value));
}

export function escapeCsvCell(value: unknown): string {
  const str = normalizeCellValue(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function stringifyCsv(
  headers: string[],
  rows: Array<Array<unknown>>,
  options?: { bom?: boolean }
): string {
  const bom = options?.bom ?? true;
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }
  return `${bom ? "\uFEFF" : ""}${lines.join("\r\n")}\r\n`;
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
      if (text[i + 1] === "\n") i += 1;
    } else if (ch === "\n") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    currentRow.push(currentField);
    rows.push(currentRow);
  } else if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Trim trailing completely empty rows
  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell.trim() === "")) {
    rows.pop();
  }

  return rows;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Sheet";
  let candidate = cleaned;
  let seq = 2;
  while (used.has(candidate)) {
    const suffix = ` (${seq})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    seq += 1;
  }
  used.add(candidate);
  return candidate;
}

function renderXmlCell(value: unknown, styleId?: string): string {
  const styleAttr = styleId ? ` ss:StyleID="${styleId}"` : "";
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<Cell${styleAttr}><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  const str = normalizeCellValue(value);
  return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(str)}</Data></Cell>`;
}

export function buildExcelXmlWorkbook(sheets: ExcelSheet[]): string {
  const usedNames = new Set<string>();
  const worksheets = sheets
    .map((sheet) => {
      const safeName = escapeXml(sanitizeSheetName(sheet.name, usedNames));
      const headerCells = sheet.headers.map((h) => renderXmlCell(h, "Header")).join("");
      const dataRows = sheet.rows
        .map((row) => `<Row>${row.map((cell) => renderXmlCell(cell)).join("")}</Row>`)
        .join("");

      return [
        `<Worksheet ss:Name="${safeName}">`,
        `<Table>`,
        `<Row>${headerCells}</Row>`,
        dataRows,
        `</Table>`,
        `</Worksheet>`,
      ].join("");
    })
    .join("");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<?mso-application progid="Excel.Sheet"?>`,
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"`,
    ` xmlns:o="urn:schemas-microsoft-com:office:office"`,
    ` xmlns:x="urn:schemas-microsoft-com:office:excel"`,
    ` xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">`,
    `<Styles>`,
    `<Style ss:ID="Default" ss:Name="Normal"><Font ss:FontName="Calibri" ss:Size="11"/></Style>`,
    `<Style ss:ID="Header"><Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#0F172A"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>`,
    `</Styles>`,
    worksheets,
    `</Workbook>`,
  ].join("");
}

export const WBS_IMPORT_TEMPLATE_CSV = stringifyCsv(
  [
    "WBS编号",
    "任务名称",
    "节点类型",
    "状态",
    "优先级",
    "开始日期",
    "结束日期",
    "预估工时",
    "进度",
    "负责人邮箱",
    "描述",
  ],
  [
    ["1", "导入阶段：上线前专项验收", "PHASE", "TODO", "HIGH", "2027-01-05", "2027-01-20", 40, 0, "", "父级阶段节点"],
    ["1.1", "完成安全扫描与渗透复测", "TASK", "IN_PROGRESS", "URGENT", "2027-01-05", "2027-01-12", 24, 30, "dev@orbitplan.local", "高危漏洞清零"],
    ["1.2", "性能压测与容量验收", "TASK", "TODO", "HIGH", "2027-01-13", "2027-01-19", 16, 0, "pm@orbitplan.local", "峰值 2x 压测通过"],
    ["1.3", "正式割接评审里程碑", "MILESTONE", "TODO", "HIGH", "2027-01-20", "2027-01-20", 0, 0, "pmo@orbitplan.local", "Go/No-Go 评审"],
  ],
  { bom: true }
);

type HeaderKey =
  | "wbsCode"
  | "title"
  | "type"
  | "status"
  | "priority"
  | "startDate"
  | "endDate"
  | "estimatedHours"
  | "progress"
  | "assigneeEmail"
  | "description";

const HEADER_ALIASES: Record<string, HeaderKey> = {
  wbs编号: "wbsCode",
  wbs: "wbsCode",
  wbscode: "wbsCode",
  编号: "wbsCode",
  任务名称: "title",
  名称: "title",
  title: "title",
  节点类型: "type",
  类型: "type",
  type: "type",
  状态: "status",
  status: "status",
  优先级: "priority",
  priority: "priority",
  开始日期: "startDate",
  startdate: "startDate",
  结束日期: "endDate",
  enddate: "endDate",
  预估工时: "estimatedHours",
  工时: "estimatedHours",
  estimatedhours: "estimatedHours",
  进度: "progress",
  完成度: "progress",
  progress: "progress",
  负责人邮箱: "assigneeEmail",
  负责人: "assigneeEmail",
  assigneeemail: "assigneeEmail",
  描述: "description",
  说明: "description",
  description: "description",
};

const TYPE_MAP: Record<string, WbsImportRow["type"]> = {
  phase: "PHASE",
  阶段: "PHASE",
  task: "TASK",
  任务: "TASK",
  milestone: "MILESTONE",
  里程碑: "MILESTONE",
};

const STATUS_MAP: Record<string, WbsImportRow["status"]> = {
  todo: "TODO",
  待办: "TODO",
  未开始: "TODO",
  in_progress: "IN_PROGRESS",
  inprogress: "IN_PROGRESS",
  进行中: "IN_PROGRESS",
  in_review: "IN_REVIEW",
  inreview: "IN_REVIEW",
  待评审: "IN_REVIEW",
  评审中: "IN_REVIEW",
  done: "DONE",
  已完成: "DONE",
  完成: "DONE",
};

const PRIORITY_MAP: Record<string, WbsImportRow["priority"]> = {
  urgent: "URGENT",
  紧急: "URGENT",
  high: "HIGH",
  高: "HIGH",
  medium: "MEDIUM",
  中: "MEDIUM",
  low: "LOW",
  低: "LOW",
};

function normalizeHeaderName(raw: string): string {
  return raw.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function normalizeDateString(raw: string): string | null | "INVALID" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const dt = new Date(`${trimmed}T00:00:00.000Z`);
    return Number.isNaN(dt.getTime()) ? "INVALID" : trimmed;
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return "INVALID";
  return dt.toISOString().slice(0, 10);
}

export function deriveParentWbsCode(wbsCode: string): string | null {
  const parts = wbsCode.split(".").filter(Boolean);
  if (parts.length <= 1) return null;
  return parts.slice(0, -1).join(".");
}

export function parseWbsImportCsv(csvText: string): WbsImportParseResult {
  const grid = parseCsv(csvText);
  const errors: Array<{ rowNumber: number; message: string }> = [];
  const warnings: string[] = [];
  const rows: WbsImportRow[] = [];

  if (grid.length < 2) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "CSV 至少需要包含表头行和 1 行数据" }],
      warnings: [],
    };
  }

  const headerRow = grid[0];
  const colIndex = new Map<HeaderKey, number>();
  headerRow.forEach((cell, idx) => {
    const key = HEADER_ALIASES[normalizeHeaderName(cell)];
    if (key && !colIndex.has(key)) {
      colIndex.set(key, idx);
    }
  });

  if (!colIndex.has("title")) {
    return {
      rows: [],
      errors: [{ rowNumber: 1, message: "缺少必填列「任务名称 / title」" }],
      warnings: [],
    };
  }

  const dataRows = grid.slice(1);
  if (dataRows.length > MAX_WBS_IMPORT_ROWS) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message: `单次最多导入 ${MAX_WBS_IMPORT_ROWS} 行任务，当前文件共 ${dataRows.length} 行`,
        },
      ],
      warnings: [],
    };
  }

  const seenCodes = new Set<string>();
  const get = (row: string[], key: HeaderKey): string => {
    const idx = colIndex.get(key);
    return idx === undefined ? "" : (row[idx] ?? "").trim();
  };

  dataRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    if (rawRow.every((c) => c.trim() === "")) return;

    const title = get(rawRow, "title");
    if (!title) {
      errors.push({ rowNumber, message: "任务名称不能为空" });
      return;
    }

    const rawCode = get(rawRow, "wbsCode") || String(rows.length + 1);
    const wbsCode = rawCode.replace(/\s+/g, "");
    if (!/^\d+(?:\.\d+)*$/.test(wbsCode)) {
      errors.push({
        rowNumber,
        message: `WBS 编号「${rawCode}」格式无效，应为数字层级如 1、1.1、1.1.2`,
      });
      return;
    }
    if (seenCodes.has(wbsCode)) {
      errors.push({ rowNumber, message: `WBS 编号「${wbsCode}」重复` });
      return;
    }
    seenCodes.add(wbsCode);

    const rawType = get(rawRow, "type").toLowerCase();
    const type = rawType ? TYPE_MAP[rawType] : "TASK";
    if (!type) {
      errors.push({ rowNumber, message: `节点类型「${get(rawRow, "type")}」无法识别` });
      return;
    }

    const rawStatus = get(rawRow, "status").toLowerCase();
    const status = rawStatus ? STATUS_MAP[rawStatus] : "TODO";
    if (!status) {
      errors.push({ rowNumber, message: `状态「${get(rawRow, "status")}」无法识别` });
      return;
    }

    const rawPriority = get(rawRow, "priority").toLowerCase();
    const priority = rawPriority ? PRIORITY_MAP[rawPriority] : "MEDIUM";
    if (!priority) {
      errors.push({ rowNumber, message: `优先级「${get(rawRow, "priority")}」无法识别` });
      return;
    }

    const startDate = normalizeDateString(get(rawRow, "startDate"));
    if (startDate === "INVALID") {
      errors.push({ rowNumber, message: `开始日期「${get(rawRow, "startDate")}」无效` });
      return;
    }
    const endDate = normalizeDateString(get(rawRow, "endDate"));
    if (endDate === "INVALID") {
      errors.push({ rowNumber, message: `结束日期「${get(rawRow, "endDate")}」无效` });
      return;
    }

    const hoursRaw = get(rawRow, "estimatedHours");
    let estimatedHours = type === "MILESTONE" ? 0 : 8;
    if (hoursRaw) {
      const parsed = Number.parseFloat(hoursRaw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 5000) {
        errors.push({ rowNumber, message: `预估工时「${hoursRaw}」须为 0~5000 之间的数字` });
        return;
      }
      estimatedHours = parsed;
    }

    const progressRaw = get(rawRow, "progress").replace(/%$/, "");
    let progress = status === "DONE" ? 100 : 0;
    if (progressRaw) {
      const parsed = Number.parseInt(progressRaw, 10);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        errors.push({ rowNumber, message: `进度「${progressRaw}」须为 0~100 之间的整数` });
        return;
      }
      progress = parsed;
    }

    const assigneeEmail = get(rawRow, "assigneeEmail").toLowerCase() || null;
    const description = get(rawRow, "description") || null;

    rows.push({
      rowNumber,
      wbsCode,
      parentWbsCode: deriveParentWbsCode(wbsCode),
      title: title.slice(0, 200),
      type,
      status,
      priority,
      startDate,
      endDate: type === "MILESTONE" ? startDate : endDate,
      estimatedHours,
      progress,
      assigneeEmail,
      description: description ? description.slice(0, 2000) : null,
    });
  });

  // Sort parent-first by WBS depth then numeric code order
  rows.sort((a, b) => {
    const ap = a.wbsCode.split(".").map((n) => Number.parseInt(n, 10));
    const bp = b.wbsCode.split(".").map((n) => Number.parseInt(n, 10));
    if (ap.length !== bp.length) return ap.length - bp.length;
    for (let i = 0; i < ap.length; i += 1) {
      if (ap[i] !== bp[i]) return ap[i] - bp[i];
    }
    return 0;
  });

  const codeSet = new Set(rows.map((r) => r.wbsCode));
  for (const row of rows) {
    if (row.parentWbsCode && !codeSet.has(row.parentWbsCode)) {
      warnings.push(
        `第 ${row.rowNumber} 行（${row.wbsCode}）未找到父级编号 ${row.parentWbsCode}，将作为根级节点导入`
      );
    }
  }

  return { rows, errors, warnings };
}

import { describe, expect, it } from "vitest";
import {
  WBS_IMPORT_TEMPLATE_CSV,
  buildExcelXmlWorkbook,
  neutralizeFormulaCell,
  parseCsv,
  parseWbsImportCsv,
  stringifyCsv,
} from "@/lib/csv";

describe("csv and excel engine", () => {
  it("neutralizes dangerous formula prefixes while preserving negative numbers", () => {
    expect(neutralizeFormulaCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(neutralizeFormulaCell("+1+2")).toBe("'+1+2");
    expect(neutralizeFormulaCell("@SUM(A1:A5)")).toBe("'@SUM(A1:A5)");
    expect(neutralizeFormulaCell("-SUM(A1:A2)")).toBe("'-SUM(A1:A2)");
    expect(neutralizeFormulaCell("-145000")).toBe("-145000");
    expect(neutralizeFormulaCell("-12.5")).toBe("-12.5");
    expect(neutralizeFormulaCell("正常中文文本")).toBe("正常中文文本");
  });

  it("round-trips UTF-8 BOM CSV with commas, quotes, and multiline content", () => {
    const csv = stringifyCsv(
      ["编号", "名称", "说明", "金额"],
      [
        ["PRJ-1", '核心, "重构"', "第一行\n第二行", -145000],
        ["PRJ-2", "=SUM(A1:A2)", "普通备注", 5000],
      ]
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);

    const parsed = parseCsv(csv);
    expect(parsed).toEqual([
      ["编号", "名称", "说明", "金额"],
      ["PRJ-1", '核心, "重构"', "第一行\n第二行", "-145000"],
      ["PRJ-2", "'=SUM(A1:A2)", "普通备注", "5000"],
    ]);
  });

  it("builds valid multi-sheet SpreadsheetML Excel XML with escaping and sheet sanitization", () => {
    const xml = buildExcelXmlWorkbook([
      {
        name: "WBS:任务/清单*超过三十一个字符限制测试示例名称ABCDE",
        headers: ["编号", "金额"],
        rows: [["1.1", 12000], ["1.2", "<tag> & \"quote\""]],
      },
      {
        name: "RAID台账",
        headers: ["编号", "描述"],
        rows: [["RSK-001", "=HYPERLINK(\"http://evil\")"]],
      },
    ]);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('progid="Excel.Sheet"');
    expect((xml.match(/<Worksheet /g) ?? []).length).toBe(2);
    expect(xml).toContain('<Data ss:Type="Number">12000</Data>');
    expect(xml).toContain("&lt;tag&gt; &amp; &quot;quote&quot;");
    expect(xml).toContain("&apos;=HYPERLINK(&quot;http://evil&quot;)");
    expect(xml).not.toContain("WBS:任务/清单*");
  });

  it("parses WBS template CSV with parent derivation and reports invalid rows", () => {
    const tplResult = parseWbsImportCsv(WBS_IMPORT_TEMPLATE_CSV);
    expect(tplResult.errors).toHaveLength(0);
    expect(tplResult.rows).toHaveLength(4);
    expect(tplResult.rows[0]?.wbsCode).toBe("1");
    expect(tplResult.rows[0]?.parentWbsCode).toBeNull();
    expect(tplResult.rows[1]?.parentWbsCode).toBe("1");
    expect(tplResult.rows[3]?.type).toBe("MILESTONE");

    const mixed = parseWbsImportCsv(
      [
        "wbsCode,title,type,status,priority,estimatedHours,progress",
        "1,Phase A,阶段,进行中,高,24,40",
        "1.1.1,Deep Task,任务,已完成,紧急,8,100",
        "bad-code,Invalid Code,TASK,TODO,LOW,4,0",
        "2,,TASK,TODO,LOW,4,0",
      ].join("\n")
    );
    expect(mixed.errors).toHaveLength(2);
    expect(mixed.rows).toHaveLength(2);
    expect(mixed.rows[0]?.type).toBe("PHASE");
    expect(mixed.rows[0]?.status).toBe("IN_PROGRESS");
    expect(mixed.rows[1]?.parentWbsCode).toBe("1.1");
    expect(mixed.warnings.length).toBe(1);
  });
});

"use client";

import { jsPDF } from "jspdf";
import type { ModuleNumber } from "@/config/subject";
import type { ModuleAnalysisResult, PyqAnalysisOutput } from "@/lib/pyq/types";
import { formatQLabel } from "@/lib/pyq/analysis";

function drawAnalysisDocument(
  doc: jsPDF,
  output: PyqAnalysisOutput,
  modulesToRender: ModuleAnalysisResult[],
  titleSuffix: string
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const maxWidth = pageWidth - margin * 2;
  let y = 18;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(26, 28, 28);
  doc.text(`BCS515B Study Coach — PYQ Analysis (${titleSuffix})`, margin, y);
  y += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(70, 72, 74);
  doc.text(
    `Based on ${output.examPaperCount} exam paper${output.examPaperCount === 1 ? "" : "s"} and ${output.modelPaperCount} model paper${output.modelPaperCount === 1 ? "" : "s"}`,
    margin,
    y
  );
  y += 5;

  doc.setFontSize(8.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    "Note: Questions are copied verbatim from uploaded PDFs. Past frequency does not guarantee future exam questions.",
    margin,
    y
  );
  y += 6;

  doc.setDrawColor(210, 205, 209);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  for (const modResult of modulesToRender) {
    ensureSpace(18);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(40, 40, 45);
    doc.text(modResult.title, margin, y);
    y += 7;

    if (modResult.groups.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9.5);
      doc.setTextColor(110, 110, 110);
      doc.text("No questions extracted for this module.", margin, y);
      y += 8;
      continue;
    }

    for (const group of modResult.groups) {
      ensureSpace(22);

      // Rank + Exam count badge line
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(63, 63, 63);
      const countLabel =
        group.examCount > 0
          ? `Asked in ${group.examCount} exam paper${group.examCount === 1 ? "" : "s"}`
          : "Model paper only";
      const modelSuffix =
        group.modelCount > 0 && group.examCount > 0
          ? ` + ${group.modelCount} model`
          : "";
      const aiSuffix = group.aiClassifiedAny ? " · AI-classified" : "";
      doc.text(
        `#${group.rank} · ${countLabel}${modelSuffix} · Total ${group.totalMarks} marks${aiSuffix}`,
        margin,
        y
      );
      y += 5;

      // Verbatim primary wording
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(26, 28, 28);
      const textLines = doc.splitTextToSize(group.primaryText, maxWidth);
      for (const line of textLines) {
        ensureSpace(5.5);
        doc.text(line, margin, y);
        y += 4.8;
      }
      y += 1.5;

      // Asked in citations
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(80, 82, 84);
      const askedInText =
        "Asked in: " +
        group.askedIn
          .map(
            (a) =>
              `${a.session} (${formatQLabel(a.qNo, a.subPart)}, ${a.marks}M${a.isModel ? ", Model" : ""})`
          )
          .join(" | ");
      const askedLines = doc.splitTextToSize(askedInText, maxWidth);
      for (const line of askedLines) {
        ensureSpace(5);
        doc.text(line, margin + 2, y);
        y += 4.2;
      }

      // Other wordings
      if (group.otherWordings.length > 0) {
        for (const ow of group.otherWordings) {
          const owText = `Other wording (${ow.session}, ${ow.qLabel}): "${ow.textVerbatim}"`;
          const owLines = doc.splitTextToSize(owText, maxWidth - 4);
          for (const line of owLines) {
            ensureSpace(5);
            doc.setTextColor(100, 100, 105);
            doc.text(line, margin + 3, y);
            y += 4.2;
          }
        }
      }

      // See also
      if (group.seeAlso.length > 0) {
        const seeAlsoText =
          "See also: " +
          group.seeAlso
            .map((s) => `${s.textVerbatim.slice(0, 80)}${s.textVerbatim.length > 80 ? "..." : ""}`)
            .join(" ; ");
        const saLines = doc.splitTextToSize(seeAlsoText, maxWidth - 4);
        for (const line of saLines) {
          ensureSpace(5);
          doc.setTextColor(96, 93, 100);
          doc.text(line, margin + 3, y);
          y += 4.2;
        }
      }

      y += 4;
    }

    y += 3;
  }
}

export function exportCombinedOrSelectedPdf(
  output: PyqAnalysisOutput,
  moduleIds: ModuleNumber[]
) {
  const chosen = output.modules.filter((m) => moduleIds.includes(m.module));
  if (chosen.length === 0) return;

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const isAll = chosen.length === output.modules.length;
  const suffix = isAll
    ? "Combined"
    : `Modules ${chosen.map((m) => m.module).join(", ")}`;

  drawAnalysisDocument(doc, output, chosen, suffix);

  const fileSlug = isAll
    ? "BCS515B_PYQ_Analysis_Combined.pdf"
    : `BCS515B_PYQ_Analysis_M${chosen.map((m) => m.module).join("_")}.pdf`;
  doc.save(fileSlug);
}

export function exportOnePdfPerModule(
  output: PyqAnalysisOutput,
  moduleIds: ModuleNumber[]
) {
  const chosen = output.modules.filter((m) => moduleIds.includes(m.module));
  for (const modResult of chosen) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    drawAnalysisDocument(doc, output, [modResult], `Module ${modResult.module}`);
    doc.save(`BCS515B_PYQ_Module_${modResult.module}.pdf`);
  }
}

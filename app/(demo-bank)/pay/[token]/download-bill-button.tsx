"use client";

import { useState } from "react";

import { useT } from "@/components/i18n-provider";
import { elementToPng } from "@/lib/paint-element";

/** ปุ่มดาวน์โหลดบิลหลังจ่าย — บันทึกใบเสร็จที่แสดงอยู่ใต้ปุ่ม (`.receipt-doc`) เป็นรูป PNG ลงเครื่อง */
export function DownloadBillButton({ fileName }: { fileName: string }) {
  const { t } = useT();
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");

  async function download() {
    setStatus("saving");

    try {
      const receipt = document.querySelector<HTMLElement>(".receipt-doc");
      if (!receipt) {
        throw new Error("receipt not on page");
      }

      const url = URL.createObjectURL(await elementToPng(receipt));
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      // เบราว์เซอร์มือถืออ่านไฟล์หลัง click() คืนค่าแล้ว — ลบทันทีได้ไฟล์ว่าง
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus("idle");
    } catch (error) {
      console.error(error);
      setStatus("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={download}
        disabled={status === "saving"}
        className="btn btn-primary btn-block mt-2"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14" />
        </svg>
        {t(status === "saving" ? "demobank.savingBill" : "demobank.downloadBill")}
      </button>
      {status === "failed" ? (
        <p role="alert" className="alert w-full">
          {t("demobank.downloadFailed")}
        </p>
      ) : null}
    </>
  );
}

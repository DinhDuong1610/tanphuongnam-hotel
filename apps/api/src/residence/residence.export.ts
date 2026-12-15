import ExcelJS from "exceljs";
import type { ResidenceRow } from "@tpn/contracts";
import { addExcelHeader } from "../reports/reports.export";
import { dateTime } from "../print/print.helpers";

const common = [
  ["roomNumber", "Phòng"],
  ["arrivalAt", "Giờ đến"],
  ["departureAt", "Ngày dự kiến đi"],
  ["checkedOutAt", "Ngày đi thực tế"],
] as const;
const vietnamese = [
  ["fullName", "Họ tên"],
  ["dob", "Ngày sinh"],
  ["gender", "Giới tính"],
  ["idNumber", "CCCD / Định danh"],
  ["province", "Tỉnh"],
  ["ward", "Xã"],
  ["addressLine", "Địa chỉ chi tiết"],
  ...common,
] as const;
const foreign = [
  ["fullName", "Họ tên"],
  ["gender", "Giới tính"],
  ["dob", "Ngày sinh"],
  ["nationalityIso3", "Quốc tịch"],
  ["idNumber", "Số hộ chiếu"],
  ["visaType", "Loại thị thực"],
  ["visaNumber", "Số thị thực"],
  ["entryDate", "Ngày nhập cảnh"],
  ["entryPort", "Cửa khẩu nhập cảnh"],
  ["entryPurpose", "Mục đích"],
  ...common,
] as const;

export async function residenceExcel(
  rows: ResidenceRow[],
  header: {
    hotelName: string;
    date: string;
    generatedAt: string;
    generatedByName: string;
  },
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.creator = header.generatedByName;
  for (const vn of [true, false]) {
    const columns = vn ? vietnamese : foreign;
    const sheet = book.addWorksheet(vn ? "Người Việt Nam" : "Người nước ngoài");
    sheet.columns = [{ width: 8 }, ...columns.map(() => ({ width: 24 }))];
    addExcelHeader(
      sheet,
      [
        header.hotelName,
        "Khai báo lưu trú",
        header.date.split("-").reverse().join("/"),
        `Lập lúc ${dateTime(new Date(header.generatedAt))} · ${header.generatedByName}`,
      ],
      columns.length + 1,
    );
    sheet.addRow(["STT", ...columns.map(([, label]) => label)]).font = {
      bold: true,
    };
    let index = 0;
    for (const row of rows.filter(
      (r) => (r.nationalityIso3 === "VNM") === vn,
    )) {
      sheet.addRow([
        ++index,
        ...columns.map(([key]) => {
          const value = row[key];
          if (!value) return "";
          if (key === "gender") return value === "MALE" ? "Nam" : "Nữ";
          if (key.endsWith("At")) return dateTime(new Date(value));
          if (key === "dob" || key === "entryDate")
            return value.split("-").reverse().join("/");
          return value;
        }),
      ]);
    }
    sheet.views = [{ state: "frozen", ySplit: 5 }];
    sheet.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        cell.alignment = { vertical: "top", wrapText: true };
      }),
    );
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

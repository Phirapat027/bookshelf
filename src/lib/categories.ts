export const BOOK_CATEGORIES = [
  "นิยายรัก",
  "นิยายรักดรามา",
  "นิยายชีวิต/ดรามา",
  "นิยายรักวัยรุ่น",
  "นิยายรักสำหรับผู้ใหญ่",
  "แฟนตาซี",
  "Sci-fi",
  "สืบสวน",
  "ผจญภัย",
  "สยองขวัญ",
  "สะท้อนสังคม",
  "วรรณกรรม",
] as const;

export type BookCategory = (typeof BOOK_CATEGORIES)[number];
